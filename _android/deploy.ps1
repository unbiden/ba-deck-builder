# 把 APK 装到手机并启动、截图
#
# 用法：
#   powershell -ExecutionPolicy Bypass -File _android\deploy.ps1 -WaitAuth 300
#   powershell -ExecutionPolicy Bypass -File _android\deploy.ps1 -Shot
#   powershell -ExecutionPolicy Bypass -File _android\deploy.ps1 -Reinstall
#
# 两个环境坑（已在本脚本里规避）：
#   1. adb 会往 %TEMP% 写日志，某些沙箱下不可写 -> 把 TEMP 指到 _android\.tmp
#   2. 在 PowerShell 里直接 `& adb ...` 捕获输出会挂起 -> 一律用 Start-Process + 文件重定向

param(
    [int]$WaitAuth = 0,
    [string]$ApkFile = "",
    [switch]$Shot,
    [switch]$Reinstall
)

$ErrorActionPreference = 'Continue'
$here = $PSScriptRoot
$sdk  = Join-Path $here 'tools\sdk'
if (-not (Test-Path -LiteralPath $sdk -PathType Container) -and $env:ANDROID_HOME) {
    $sdk = $env:ANDROID_HOME
}
$adb  = Join-Path $sdk 'platform-tools\adb.exe'
$tmp  = Join-Path $here '.tmp'
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$env:TEMP = $tmp
$env:TMP  = $tmp

$PKG = 'com.ba.deckeditor'
$ACT = 'com.ba.deckeditor/.MainActivity'
if ($ApkFile -eq '') {
    $manifestXml = [xml](Get-Content -LiteralPath (Join-Path $here 'app\AndroidManifest.xml') -Raw)
    $appVersion = $manifestXml.manifest.GetAttribute('versionName', 'http://schemas.android.com/apk/res/android')
    if ($appVersion -notmatch '^[0-9]+(\.[0-9]+)*$') { throw 'Manifest versionName must be numeric' }
    $ApkFile = Join-Path $here ('build\BADeck-' + $appVersion + '.apk')
}

function Step($m) { Write-Host "  $m" -ForegroundColor Cyan }
function Warn($m) { Write-Host "  $m" -ForegroundColor Yellow }
function Fail($m) { Write-Host "  [失败] $m" -ForegroundColor Red; exit 1 }

if (-not (Test-Path $adb)) { Fail "找不到 adb: $adb" }

function Adb {
    param([int]$TimeoutSec = 60, [string[]]$Cmd)
    $o = Join-Path $tmp ('adb_' + [guid]::NewGuid().ToString('N') + '.out')
    $e = $o + '.err'
    $all = @('-H', '127.0.0.1', '-P', '5037') + $Cmd
    $p = Start-Process -FilePath $adb -ArgumentList $all -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput $o -RedirectStandardError $e
    if (-not $p.WaitForExit($TimeoutSec * 1000)) {
        try { $p.Kill() } catch { }
        $res = @('__TIMEOUT__')
    } else {
        $res = @()
        if (Test-Path $o) { $res += @(Get-Content $o) }
        if (Test-Path $e) { $res += @(Get-Content $e) }
    }
    Remove-Item $o, $e -Force -ErrorAction SilentlyContinue
    return $res
}

# ---------------- 确保 server ----------------
$alive = (Get-NetTCPConnection -LocalPort 5037 -State Listen -ErrorAction SilentlyContinue | Measure-Object).Count -gt 0
if (-not $alive) {
    Step '启动 adb server'
    Get-Process adb -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 500
    Start-Process -FilePath $adb -ArgumentList 'nodaemon', 'server' -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $tmp 'srv.out') -RedirectStandardError (Join-Path $tmp 'srv.err') | Out-Null
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 500
        if ((Get-NetTCPConnection -LocalPort 5037 -State Listen -ErrorAction SilentlyContinue | Measure-Object).Count -gt 0) { break }
    }
}

# ---------------- 等授权 ----------------
$deadline = (Get-Date).AddSeconds($WaitAuth)
$saidAuth = $false
$saidNone = $false
$serial = ''
while ($true) {
    $lines = Adb -TimeoutSec 20 -Cmd @('devices')
    if ($lines -contains '__TIMEOUT__') { Fail 'adb devices 超时' }
    $rows = @($lines | Where-Object { $_ -match "`t" })
    $ready = @($rows | Where-Object { $_ -match 'device$' })
    $unauth = @($rows | Where-Object { $_ -match 'unauthorized' })

    if ($ready.Count -gt 0) { $serial = ($ready[0] -split '\s+')[0]; break }
    if ($unauth.Count -gt 0 -and -not $saidAuth) {
        Warn '手机已连接，但还没授权这台电脑。'
        Warn '请在手机上点「允许 USB 调试」，勾选「一律允许」，保持连线。'
        Warn ("最多等 {0} 秒…" -f $WaitAuth)
        $saidAuth = $true
    }
    if ($rows.Count -eq 0 -and -not $saidNone) {
        Warn '没有检测到设备：确认 USB 已连接、已开启「开发者选项 → USB 调试」。'
        $saidNone = $true
    }
    if ($WaitAuth -le 0 -or (Get-Date) -gt $deadline) {
        Write-Host ''
        if ($unauth.Count -gt 0) { Fail '设备处于 unauthorized 状态，请授权后重跑。' }
        Fail '没有可用设备。'
    }
    Start-Sleep -Seconds 2
}

Step "设备: $serial"
(Adb -Cmd @('-s', $serial, 'shell', 'getprop', 'ro.product.model')) | Where-Object { $_ } | ForEach-Object { "    型号: $_" }
(Adb -Cmd @('-s', $serial, 'shell', 'getprop', 'ro.build.version.release')) | Where-Object { $_ } | ForEach-Object { "    Android: $_" }

# ---------------- 安装 ----------------
if ($Reinstall) {
    Step '卸载旧版本'
    (Adb -Cmd @('-s', $serial, 'uninstall', $PKG)) | ForEach-Object { "    $_" }
}

if (-not (Test-Path $ApkFile)) { Fail "找不到 APK: $ApkFile" }
Step ("安装 {0}（{1:N1} MB）" -f [System.IO.Path]::GetFileName($ApkFile), ((Get-Item $ApkFile).Length / 1MB))
$inst = Adb -TimeoutSec 240 -Cmd @('-s', $serial, 'install', '-r', '-d', $ApkFile)
$inst | ForEach-Object { "    $_" }
if (($inst -join "`n") -notmatch 'Success') { Fail '安装失败' }

# ---------------- 启动 ----------------
Step '启动'
Adb -Cmd @('-s', $serial, 'shell', 'am', 'force-stop', $PKG) | Out-Null
(Adb -Cmd @('-s', $serial, 'shell', 'am', 'start', '-n', $ACT)) | ForEach-Object { "    $_" }

# ---------------- 截图 ----------------
if ($Shot) {
    Start-Sleep -Seconds 4
    $remote = '/sdcard/ba_shot.png'
    $local = Join-Path $here 'build\shot.png'
    Step '截图'
    Adb -Cmd @('-s', $serial, 'shell', 'screencap', '-p', $remote) | Out-Null
    (Adb -TimeoutSec 60 -Cmd @('-s', $serial, 'pull', $remote, $local)) | ForEach-Object { "    $_" }
    Adb -Cmd @('-s', $serial, 'shell', 'rm', '-f', $remote) | Out-Null
    if (Test-Path $local) {
        Write-Host ("    已保存 {0}（{1:N0} KB）" -f $local, ((Get-Item $local).Length / 1KB)) -ForegroundColor Green
    }
}

Write-Host ''
Write-Host '  完成。' -ForegroundColor Green
