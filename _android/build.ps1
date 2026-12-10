# 构建断箭配卡台 APK（不依赖 Gradle / Android Studio）
#
# 流程：aapt2 编译资源 -> aapt2 link（含 assets）-> javac -> d8 -> 打包 dex
#       -> zipalign -> apksigner
#
# 用法：
#   powershell -ExecutionPolicy Bypass -File _android\build.ps1
#   powershell -ExecutionPolicy Bypass -File _android\build.ps1 -Install
#   powershell -ExecutionPolicy Bypass -File _android\build.ps1 -Install -Serial 1234567890
#   powershell -ExecutionPolicy Bypass -File _android\build.ps1 -BuildDirectory _checks\android-build

param(
    [switch]$Install,
    [string]$Serial = "",
    [switch]$SkipAssets,
    [string]$BuildDirectory = ""
)

$ErrorActionPreference = 'Continue'   # 原生工具会把正常输出写到 stderr，用 LASTEXITCODE 判断成败
$here    = $PSScriptRoot
$repo    = Split-Path -Parent $here
$demo    = Join-Path $repo 'demo'
$app     = Join-Path $here 'app'
$tools   = Join-Path $here 'tools'
$defaultBuild = Join-Path $here 'build'
if ($BuildDirectory -eq '') {
    $build = $defaultBuild
} elseif ([IO.Path]::IsPathRooted($BuildDirectory)) {
    $build = [IO.Path]::GetFullPath($BuildDirectory)
} else {
    # Relative output paths are relative to the project, not the calling shell.
    $build = [IO.Path]::GetFullPath((Join-Path $repo $BuildDirectory))
}
$build = $build.TrimEnd([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar)
$assets  = Join-Path $build 'assets'
$gen     = Join-Path $build 'gen'
$classes = Join-Path $build 'classes'
$dex     = Join-Path $build 'dex'

function Step($msg) { Write-Host "  $msg" -ForegroundColor Cyan }
function Fail($msg) { Write-Host "  [失败] $msg" -ForegroundColor Red; exit 1 }

function Assert-NoReparseTree([string]$path) {
    if (-not (Test-Path -LiteralPath $path)) { return }
    $pending = New-Object 'System.Collections.Generic.Stack[string]'
    $pending.Push($path)
    while ($pending.Count -gt 0) {
        $item = Get-Item -LiteralPath $pending.Pop() -Force -ErrorAction Stop
        if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
            Fail "构建输出包含重解析点：$($item.FullName)"
        }
        if ($item.PSIsContainer) {
            foreach ($child in @(Get-ChildItem -LiteralPath $item.FullName -Force -ErrorAction Stop)) {
                $pending.Push($child.FullName)
            }
        }
    }
}

function Assert-BuildDirectory {
    $projectPrefix = [IO.Path]::GetFullPath($repo).TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
    $checksPrefix = [IO.Path]::GetFullPath((Join-Path $repo '_checks')).TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
    if (-not $build.StartsWith($projectPrefix, [StringComparison]::OrdinalIgnoreCase)) {
        Fail "构建输出必须位于开发项目内：$build"
    }
    # Only known output locations are accepted; source and tool directories are excluded.
    if (-not $build.Equals($defaultBuild, [StringComparison]::OrdinalIgnoreCase) -and
        -not $build.StartsWith($checksPrefix, [StringComparison]::OrdinalIgnoreCase)) {
        Fail '构建输出只允许 _android\build 或 _checks 下的子目录'
    }
    $ancestor = $build
    while ($ancestor) {
        if (Test-Path -LiteralPath $ancestor) {
            $item = Get-Item -LiteralPath $ancestor -Force -ErrorAction Stop
            if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
                Fail "构建输出路径经过重解析点：$ancestor"
            }
        }
        $ancestor = Split-Path -Parent $ancestor
    }
    Assert-NoReparseTree $build
}

function Reset-BuildSubdirectory([string]$path) {
    $full = [IO.Path]::GetFullPath($path)
    if ($full -notin @($assets, $gen, $classes, $dex) -or
        -not $full.StartsWith($build + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
        Fail "拒绝清理非构建子目录：$full"
    }
    Assert-BuildDirectory
    if (Test-Path -LiteralPath $full) {
        Remove-Item -LiteralPath $full -Recurse -Force -ErrorAction Stop
    }
    New-Item -ItemType Directory -Force -Path $full -ErrorAction Stop | Out-Null
}

Assert-BuildDirectory

# ---------------- 1. 定位工具链 ----------------
Step '定位工具链'

$jdkHome = Join-Path $tools 'jdk'
if (-not (Test-Path (Join-Path $jdkHome 'bin\javac.exe'))) {
    $j = Get-ChildItem -Path $tools -Directory -Filter 'jdk*' -ErrorAction SilentlyContinue |
         Where-Object { Test-Path (Join-Path $_.FullName 'bin\javac.exe') } | Select-Object -First 1
    if ($j) { $jdkHome = $j.FullName }
}
if (-not (Test-Path (Join-Path $jdkHome 'bin\javac.exe')) -and $env:JAVA_HOME) {
    $jdkHome = $env:JAVA_HOME
}
if (-not (Test-Path (Join-Path $jdkHome 'bin\javac.exe'))) { Fail '找不到 JDK 17，请设置 JAVA_HOME 或将 JDK 放入 _android\tools\jdk。' }
$java  = Join-Path $jdkHome 'bin\java.exe'
$javac = Join-Path $jdkHome 'bin\javac.exe'
$jar   = Join-Path $jdkHome 'bin\jar.exe'
$keytool = Join-Path $jdkHome 'bin\keytool.exe'
$env:JAVA_HOME = $jdkHome
$env:PATH = (Join-Path $jdkHome 'bin') + ';' + $env:PATH

$sdk = Join-Path $tools 'sdk'
if (-not (Test-Path -LiteralPath $sdk -PathType Container) -and $env:ANDROID_HOME) {
    $sdk = $env:ANDROID_HOME
}
$androidJar = Join-Path $sdk 'platforms\android-34\android.jar'
$buildTools = Join-Path $sdk 'build-tools\34.0.0'
$aapt2      = Join-Path $buildTools 'aapt2.exe'
$zipalign   = Join-Path $buildTools 'zipalign.exe'
$apksigner  = Join-Path $buildTools 'apksigner.bat'
$d8         = Join-Path $buildTools 'd8.bat'
foreach ($p in @($androidJar, $aapt2, $zipalign, $apksigner, $d8)) {
    if (-not (Test-Path -LiteralPath $p)) { Fail "缺少 SDK 组件：$p。请检查 ANDROID_HOME 或 _android\tools\sdk 的 Android 34 平台和 Build Tools 34.0.0。" }
}
Step "JDK  : $jdkHome"
Step "SDK  : $sdk"

# ---------------- 2. 准备目录与 assets ----------------
Step '准备构建目录'
if ($SkipAssets -and -not (Test-Path -LiteralPath $assets -PathType Container)) {
    Fail 'assets 不存在，且指定了 -SkipAssets'
}
New-Item -ItemType Directory -Force -Path $build -ErrorAction Stop | Out-Null
foreach ($d in @($gen, $classes, $dex)) {
    Reset-BuildSubdirectory $d
}

if (-not $SkipAssets) {
    Step '拷贝 web 资源到 assets'
    Reset-BuildSubdirectory $assets
    $items = @('index.html', 'ui.css', 'loadout.css', 'app.js', 'dev.js', 'data.js', 'my_decks.js', 'photo_credits.json',
               'core', 'imgart', 'modicons', 'wepicons', 'fonts')
    foreach ($it in $items) {
        $src = Join-Path $demo $it
        if (-not (Test-Path $src)) { Write-Host "  跳过（不存在）$it" -ForegroundColor Yellow; continue }
        Copy-Item $src -Destination $assets -Recurse -Force
    }
    $size = (Get-ChildItem $assets -Recurse -File | Measure-Object Length -Sum).Sum
    Step ("assets {0:N1} MB / {1} 个文件" -f ($size / 1MB), (Get-ChildItem $assets -Recurse -File).Count)
}

# ---------------- 3. 资源编译 ----------------
Step 'aapt2 compile'
$resZip = Join-Path $build 'res.zip'
& $aapt2 compile --dir (Join-Path $app 'res') -o $resZip
if ($LASTEXITCODE -ne 0) { Fail 'aapt2 compile 失败' }

Step 'aapt2 link（含 assets）'
$unsigned = Join-Path $build 'app-unsigned.apk'
# 注意：这里故意不用 aapt2 的 -A 打包 assets。
# Windows 上 aapt2 会把路径写成 assets\core\rules.js（反斜杠），
# 而 AssetManager.open('core/rules.js') 永远找不到，表现为所有子目录资源 404。
# 所以 assets 全部由下面一步自己写进 zip，统一用正斜杠。
& $aapt2 link -o $unsigned -I $androidJar --manifest (Join-Path $app 'AndroidManifest.xml') `
    --java $gen --auto-add-overlay -R $resZip
if ($LASTEXITCODE -ne 0) { Fail 'aapt2 link 失败' }

# ---------------- 4. 编译 Java ----------------
Step 'javac'
$sources = @(Get-ChildItem (Join-Path $app 'src') -Recurse -Filter *.java | ForEach-Object { $_.FullName })
$sources += @(Get-ChildItem $gen -Recurse -Filter *.java | ForEach-Object { $_.FullName })
& $javac -source 8 -target 8 -encoding UTF-8 -nowarn -classpath $androidJar -d $classes $sources 2>&1 |
    Where-Object { $_ -notmatch 'bootstrap class path' -and $_ -notmatch '^Note:' } | ForEach-Object { "    $_" }
if ($LASTEXITCODE -ne 0) { Fail 'javac 失败' }

# ---------------- 5. d8 -> dex ----------------
Step 'd8 -> classes.dex'
$classJar = Join-Path $build 'classes.jar'
Push-Location $classes
& $jar cf $classJar .
Pop-Location
& $d8 --lib $androidJar --min-api 24 --release --output $dex $classJar
if ($LASTEXITCODE -ne 0) { Fail 'd8 失败' }
$dexFile = Join-Path $dex 'classes.dex'
if (-not (Test-Path $dexFile)) { Fail '没有产出 classes.dex' }

# ---------------- 6. 打包 assets（正斜杠）+ classes.dex ----------------
Step '打包 assets 与 classes.dex'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($unsigned, 'Update')
$nAsset = 0
foreach ($file in (Get-ChildItem $assets -Recurse -File)) {
    $rel = $file.FullName.Substring($assets.Length + 1).Replace('\', '/')
    $entryName = 'assets/' + $rel
    $old = $zip.GetEntry($entryName)
    if ($old) { $old.Delete() }
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, $entryName,
        [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
    $nAsset++
}
$old = $zip.GetEntry('classes.dex')
if ($old) { $old.Delete() }
[System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $dexFile, 'classes.dex',
    [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
$zip.Dispose()
Step ("assets {0} 个文件（路径已规范化为正斜杠）" -f $nAsset)

# ---------------- 7. 对齐 + 签名 ----------------
Step 'zipalign'
$aligned = Join-Path $build 'app-aligned.apk'
& $zipalign -f -p 4 $unsigned $aligned
if ($LASTEXITCODE -ne 0) { Fail 'zipalign 失败' }

$ks = Join-Path $here 'debug.keystore'
if (-not (Test-Path $ks)) {
    Step '生成签名用 keystore（debug.keystore）'
    & $keytool -genkeypair -keystore $ks -alias androiddebugkey -keyalg RSA -keysize 2048 `
        -validity 10000 -storepass android -keypass android `
        -dname 'CN=BA Deck Editor, OU=Dev, O=BA, L=NA, ST=NA, C=CN' 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $ks -PathType Leaf)) { Fail 'keytool 生成 keystore 失败' }
}

Step 'apksigner sign'
$manifestXml = [xml](Get-Content -LiteralPath (Join-Path $app 'AndroidManifest.xml') -Raw)
$appVersion = $manifestXml.manifest.GetAttribute('versionName', 'http://schemas.android.com/apk/res/android')
if ($appVersion -notmatch '^[0-9]+(\.[0-9]+)*$') { Fail 'Manifest versionName must be numeric' }
$final = Join-Path $build ('BADeck-' + $appVersion + '.apk')
if (Test-Path $final) { Remove-Item $final -Force }
& $apksigner sign --ks $ks --ks-pass pass:android --key-pass pass:android `
    --ks-key-alias androiddebugkey --v1-signing-enabled true --v2-signing-enabled true `
    --out $final $aligned
if ($LASTEXITCODE -ne 0) { Fail 'apksigner 失败' }

Step 'apksigner verify'
& $apksigner verify --print-certs $final 2>&1 | Select-Object -First 3 | ForEach-Object { "    $_" }
if ($LASTEXITCODE -ne 0) { Fail 'apksigner verify 失败' }

$mb = (Get-Item $final).Length / 1MB
Write-Host ''
Write-Host ("  APK 就绪: {0}  ({1:N1} MB)" -f $final, $mb) -ForegroundColor Green

# ---------------- 8. 装到设备 ----------------
if ($Install) {
    $adb = Join-Path $sdk 'platform-tools\adb.exe'
    if (-not (Test-Path $adb)) { Fail "找不到 adb：$adb" }
    $target = @()
    if ($Serial -ne '') { $target = @('-s', $Serial) }
    Step '安装到设备'
    & $adb @target install -r -d $final 2>&1 | ForEach-Object { "    $_" }
    if ($LASTEXITCODE -ne 0) { Fail 'adb install 失败' }
    Step '启动'
    & $adb @target shell am force-stop com.ba.deckeditor
    & $adb @target shell am start -n com.ba.deckeditor/.MainActivity 2>&1 | ForEach-Object { "    $_" }
}
