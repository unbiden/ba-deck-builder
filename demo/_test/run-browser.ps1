# 真实浏览器交互测试（Edge headless + --dump-dom）
#
# 为什么需要：Node 里的无头 DOM 垫片把 querySelectorAll 变成空数组，
# 事件绑定全被跳过，点击、冒泡、重绘后元素失效这些路径根本测不到。
# 默认运行当前 browser-v2.html；browser.html 仅用于历史版本。
#
# 用法：powershell -ExecutionPolicy Bypass -File demo/_test/run-browser.ps1
# 历史：powershell -ExecutionPolicy Bypass -File demo/_test/run-browser.ps1 -Page browser.html

param(
    [ValidateSet('browser-v2.html', 'browser.html')]
    [string]$Page = 'browser-v2.html'
)

$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = $OutputEncoding
[Console]::InputEncoding = $OutputEncoding

$demo = Split-Path -Parent $PSScriptRoot
$base = 'file:///' + ($demo -replace '\\', '/')
$url = "$base/_test/$Page"

$edge = @(
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $edge) { Write-Host '找不到 Edge/Chrome，跳过浏览器测试'; exit 0 }

$testTempRoot = [IO.Path]::GetFullPath($env:TEMP).TrimEnd('\', '/')
$profileDir = [IO.Path]::GetFullPath((Join-Path $testTempRoot ('ba_btest_' + [guid]::NewGuid().ToString('N'))))
$tmp = Join-Path $env:TEMP ('ba_btest_out_' + [guid]::NewGuid().ToString('N') + '.html')

# Edge 会往 stderr 写一堆噪声，合并落盘后再从 <!DOCTYPE 处截取 DOM
& $edge '--headless=new' '--no-sandbox' '--disable-gpu' '--no-first-run' '--no-default-browser-check' "--user-data-dir=$profileDir" '--virtual-time-budget=9000' '--dump-dom' $url 2>&1 | Out-File -FilePath $tmp -Encoding utf8
if (-not $profileDir.StartsWith($testTempRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Refusing to remove a browser profile outside the temporary directory'
}
Remove-Item -LiteralPath $profileDir -Recurse -Force -ErrorAction SilentlyContinue

$raw = Get-Content $tmp -Raw -Encoding UTF8
Remove-Item $tmp -Force -ErrorAction SilentlyContinue

$idx = $raw.IndexOf('<!DOCTYPE')
if ($idx -lt 0) { Write-Host '浏览器没有输出 DOM'; exit 1 }
$html = $raw.Substring($idx)

$m = [regex]::Match($html, '(?s)<pre id="result">(.*?)</pre>')
if (-not $m.Success) { Write-Host '浏览器测试没有产出结果（页面可能没跑起来）'; exit 1 }

$text = $m.Groups[1].Value
$text = $text -replace '<[^>]+>', ''
$text = $text -replace '&lt;', '<'
$text = $text -replace '&gt;', '>'
$text = $text -replace '&amp;', '&'
$text = $text -replace '&quot;', '"'
Write-Host $text

$fails = ([regex]::Matches($text, '(?m)^\s*FAIL')).Count
if ($fails -gt 0) { exit 1 }
if ($text -notmatch 'TOTAL') { exit 1 }
exit 0
