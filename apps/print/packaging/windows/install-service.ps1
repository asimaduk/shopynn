param(
  [Parameter(Mandatory = $true)]
  [string]$InstallDir
)

$ErrorActionPreference = "Stop"
$log = Join-Path $InstallDir "install-service.log"
$node = Join-Path $InstallDir "runtime\node.exe"
$app = Join-Path $InstallDir "app"
$daemon = Join-Path $app "daemon"
$serviceNames = @("shopynnprintservice.exe", "shopynnprintservice")

function Write-Log([string]$Message) {
  $line = "$(Get-Date -Format o) $Message"
  Add-Content -Path $log -Value $line
}

function Get-PrintServiceName {
  foreach ($name in $serviceNames) {
    sc.exe query $name *> $null
    if ($LASTEXITCODE -eq 0) { return $name }
  }
  return $null
}

function Remove-LeftoverWrapper {
  if (-not (Test-Path $daemon)) { return }
  foreach ($name in @("shopynnprintservice.exe", "shopynnprintservice.exe.config", "shopynnprintservice.xml")) {
    $leftover = Join-Path $daemon $name
    if (Test-Path $leftover) {
      Remove-Item $leftover -Force
      Write-Log "Removed leftover $leftover"
    }
  }
}

Set-Content -Path $log -Value "$(Get-Date -Format o) Installing Shopynn Print service from $InstallDir"

if (-not (Test-Path $node)) { throw "Bundled node.exe was not found at $node" }
if (-not (Test-Path (Join-Path $app "service.js"))) { throw "service.js was not found in $app" }
if (-not (Test-Path (Join-Path $app "index.js"))) { throw "index.js was not found in $app" }

# A previous uninstall can delete the Windows service and leave the WinSW files in app\daemon.
# The next install then thinks the service already exists and skips registration.
if (-not (Get-PrintServiceName)) {
  Remove-LeftoverWrapper
}

Set-Location $app
$output = & $node "service.js" 2>&1
$exitCode = $LASTEXITCODE
foreach ($line in @($output)) {
  Write-Log "$line"
  Write-Host "$line"
}
if ($exitCode -ne 0) {
  throw "service.js failed with exit $exitCode. See $log"
}

$registered = $null
for ($i = 0; $i -lt 15; $i++) {
  $registered = Get-PrintServiceName
  if ($registered) { break }
  Start-Sleep -Seconds 1
}
if (-not $registered) {
  throw "Shopynn Print Service was not registered. See $log"
}

Write-Log "Shopynn Print Service installed as $registered."
Write-Host "Shopynn Print Windows service installed."
