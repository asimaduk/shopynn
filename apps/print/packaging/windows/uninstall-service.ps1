param(
  [string]$InstallDir = $PSScriptRoot
)

$ErrorActionPreference = "SilentlyContinue"
$node = Join-Path $InstallDir "runtime\node.exe"
$app = Join-Path $InstallDir "app"
$daemon = Join-Path $app "daemon"
$serviceNames = @("shopynnprintservice.exe", "shopynnprintservice")

foreach ($name in $serviceNames) {
  sc.exe stop $name | Out-Null
}
if ((Test-Path $node) -and (Test-Path (Join-Path $app "uninstall-service.js"))) {
  Set-Location $app
  & $node "uninstall-service.js"
}
foreach ($name in $serviceNames) {
  sc.exe delete $name | Out-Null
}
if (Test-Path $daemon) {
  foreach ($file in @("shopynnprintservice.exe", "shopynnprintservice.exe.config", "shopynnprintservice.xml")) {
    $leftover = Join-Path $daemon $file
    if (Test-Path $leftover) { Remove-Item $leftover -Force }
  }
}
Write-Host "Shopynn Print service removed (if it existed)."
