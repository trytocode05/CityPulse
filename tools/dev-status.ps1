$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$runtimeDir = Join-Path $PSScriptRoot ".citypulse-dev"

function Get-PortStatus {
  param(
    [int]$Port,
    [string]$Name,
    [string]$Url
  )

  $listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
    Select-Object -First 1

  if (-not $listener) {
    [pscustomobject]@{
      Service = $Name
      Port    = $Port
      Status  = "stopped"
      Url     = $Url
      Pid     = ""
    }
    return
  }

  [pscustomobject]@{
    Service = $Name
    Port    = $Port
    Status  = "running"
    Url     = $Url
    Pid     = $listener.OwningProcess
  }
}

Write-Host "== CityPulse dev status =="

$rows = @(
  Get-PortStatus -Port 3000 -Name "frontend" -Url "http://localhost:3000"
  Get-PortStatus -Port 8080 -Name "backend" -Url "http://localhost:8080/actuator/health"
  Get-PortStatus -Port 8090 -Name "ai-service" -Url "http://localhost:8090/health"
  Get-PortStatus -Port 8081 -Name "mobile" -Url "http://localhost:8081"
)

$rows | Format-Table -AutoSize

if (Test-Path $runtimeDir) {
  Write-Host ""
  Write-Host "Log files:"
  Get-ChildItem -Path $runtimeDir -Filter "*.log" | Select-Object Name, Length, LastWriteTime | Format-Table -AutoSize
}
