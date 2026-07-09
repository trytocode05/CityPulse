# Kill orphan mvn/java/node processes from previous CityPulse runs to free memory
$ErrorActionPreference = "SilentlyContinue"

$targets = @("mvn", "java", "node")
$killed = @()

foreach ($name in $targets) {
  $procs = Get-Process -Name $name -ErrorAction SilentlyContinue
  foreach ($p in $procs) {
    try {
      Stop-Process -Id $p.Id -Force -ErrorAction Stop
      $killed += "$name (PID $($p.Id))"
    } catch {}
  }
}

if ($killed.Count -gt 0) {
  Write-Host "[ok] Killed orphan processes: $($killed -join ', ')"
} else {
  Write-Host "[ok] No orphan processes to clean"
}
