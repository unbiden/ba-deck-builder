# 一次性搭建免安装 Android 工具链（无需管理员权限、不装 Android Studio）
#
#   _android/tools/jdk17.zip          便携 JDK 17（Adoptium）
#   _android/tools/cmdline-tools.zip  Android 官方命令行工具
#   -> _android/tools/jdk              解压后的 JDK
#   -> _android/tools/sdk              SDK 根目录（含 platform-tools / build-tools / platforms）
#
# 用法：powershell -ExecutionPolicy Bypass -File _android\setup-tools.ps1

$ErrorActionPreference = 'Continue'   # 原生工具会把正常输出写到 stderr，用 LASTEXITCODE 判断成败
$here   = $PSScriptRoot
$tools  = Join-Path $here 'tools'
$jdkDir = Join-Path $tools 'jdk'
$sdk    = Join-Path $tools 'sdk'

function Step($m) { Write-Host "  $m" -ForegroundColor Cyan }
function Fail($m) { Write-Host "  [失败] $m" -ForegroundColor Red; exit 1 }
function Unzip($zip, $dest) {
    if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $dest | Out-Null
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::ExtractToDirectory($zip, $dest)
}

# ---------------- JDK ----------------
if (Test-Path (Join-Path $jdkDir 'bin\javac.exe')) {
    Step "JDK 已就绪: $jdkDir"
} else {
    $zip = Join-Path $tools 'jdk17.zip'
    if (-not (Test-Path $zip)) { Fail "缺少 $zip（先下载 Adoptium JDK17 到该路径）" }
    Step '解压 JDK...'
    Unzip $zip $jdkDir
    # zip 里通常套一层 jdk-17.0.x+y 目录
    $inner = Get-ChildItem $jdkDir -Directory | Where-Object { Test-Path (Join-Path $_.FullName 'bin\javac.exe') } | Select-Object -First 1
    if ($inner) {
        Get-ChildItem $inner.FullName -Force | Move-Item -Destination $jdkDir -Force
        if ((Get-ChildItem $inner.FullName -Force | Measure-Object).Count -eq 0) { Remove-Item $inner.FullName -Force }
    }
    if (-not (Test-Path (Join-Path $jdkDir 'bin\javac.exe'))) { Fail 'JDK 解压后仍找不到 javac.exe' }
    Step "JDK 就绪: $jdkDir"
}
$env:JAVA_HOME = $jdkDir
$env:PATH = (Join-Path $jdkDir 'bin') + ';' + $env:PATH
& (Join-Path $jdkDir 'bin\java.exe') -version 2>&1 | ForEach-Object { "    $_" }

# ---------------- cmdline-tools ----------------
$sdkManager = Join-Path $sdk 'cmdline-tools\latest\bin\sdkmanager.bat'
if (Test-Path $sdkManager) {
    Step 'sdkmgr 已就绪'
} else {
    $zip = Join-Path $tools 'cmdline-tools.zip'
    if (-not (Test-Path $zip)) { Fail "缺少 $zip" }
    Step '解压 cmdline-tools...'
    $tmp = Join-Path $tools '_unzip_ct'
    Unzip $zip $tmp
    $inner = Join-Path $tmp 'cmdline-tools'
    if (-not (Test-Path $inner)) { Fail 'cmdline-tools 压缩包结构异常' }
    New-Item -ItemType Directory -Force -Path (Join-Path $sdk 'cmdline-tools') | Out-Null
    if (Test-Path (Join-Path $sdk 'cmdline-tools\latest')) { Remove-Item (Join-Path $sdk 'cmdline-tools\latest') -Recurse -Force }
    Move-Item $inner (Join-Path $sdk 'cmdline-tools\latest')
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
    Step "cmdline-tools 就绪: $sdk"
}

# ---------------- 安装 SDK 组件 ----------------
function SdkHas($rel) { Test-Path (Join-Path $sdk $rel) }

$need = @()
if (-not (SdkHas 'platform-tools\adb.exe'))    { $need += 'platform-tools' }
if (-not (SdkHas 'build-tools\34.0.0\aapt2.exe')) { $need += 'build-tools;34.0.0' }
if (-not (SdkHas 'platforms\android-34\android.jar')) { $need += 'platforms;android-34' }

if ($need.Count -gt 0) {
    Step ("安装 SDK 组件: " + ($need -join ', '))
    # 先接受许可
    $yes = (1..30 | ForEach-Object { 'y' }) -join "`n"
    $yes | & $sdkManager --sdk_root="$sdk" --licenses 2>&1 | Select-Object -Last 2 | ForEach-Object { "    $_" }
    & $sdkManager --sdk_root="$sdk" @need 2>&1 | Select-Object -Last 12 | ForEach-Object { "    $_" }
} else {
    Step 'SDK 组件齐全'
}

# ---------------- 校验 ----------------
$checks = @(
    @{ p = 'platform-tools\adb.exe';            n = 'adb' },
    @{ p = 'build-tools\34.0.0\aapt2.exe';      n = 'aapt2' },
    @{ p = 'build-tools\34.0.0\d8.bat';         n = 'd8' },
    @{ p = 'build-tools\34.0.0\zipalign.exe';   n = 'zipalign' },
    @{ p = 'build-tools\34.0.0\apksigner.bat';  n = 'apksigner' },
    @{ p = 'platforms\android-34\android.jar';  n = 'android-34' }
)
$bad = @()
foreach ($c in $checks) {
    $ok = Test-Path (Join-Path $sdk $c.p)
    if (-not $ok) { $bad += $c.n }
    Write-Host ("    {0,-12} {1}" -f $c.n, $(if ($ok) { 'OK' } else { '缺失' }))
}
if ($bad.Count -gt 0) { Fail ("缺少: " + ($bad -join ', ')) }

Write-Host ''
Write-Host '  工具链就绪，下一步: powershell -ExecutionPolicy Bypass -File _android\build.ps1' -ForegroundColor Green
