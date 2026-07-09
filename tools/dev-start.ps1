param(
  [switch]$WithMobile
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$runtimeDir = Join-Path $PSScriptRoot ".citypulse-dev"
$backendDir = Join-Path $root "backend"
$frontendDir = Join-Path $root "citypulse-app"
$mobileDir = Join-Path $root "citypulse-mobile"
$mavenCmd = Join-Path $PSScriptRoot "apache-maven-3.9.9\bin\mvn.cmd"

New-Item -ItemType Directory -Force -Path $runtimeDir | Out-Null

function Test-PortListening {
  param([int]$Port)

  $listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
    Select-Object -First 1
  return $null -ne $listener
}

function Test-DockerAvailable {
  try {
    $null = & docker version --format "{{.Server.Version}}" 2>$null
    return $true
  } catch {
    return $false
  }
}

function Find-JavaHome {
  if ($env:JAVA_HOME -and (Test-Path (Join-Path $env:JAVA_HOME "bin\java.exe"))) {
    return $env:JAVA_HOME
  }
  $fallback = Get-ChildItem -Path "C:\Program Files\Java" -Directory -ErrorAction SilentlyContinue |
    Where-Object { Test-Path (Join-Path $_.FullName "bin\java.exe") } |
    Sort-Object Name -Descending | Select-Object -First 1
  if ($fallback) { return $fallback.FullName }
  $eb = Get-ChildItem -Path "C:\Program Files\Eclipse Adoptium" -Directory -ErrorAction SilentlyContinue |
    Where-Object { Test-Path (Join-Path $_.FullName "bin\java.exe") } |
    Sort-Object Name -Descending | Select-Object -First 1
  if ($eb) { return $eb.FullName }
  return $null
}

function Find-NodeDir {
  $candidates = @(
    "C:\Program Files\nodejs",
    "C:\nodejs",
    "$env:LOCALAPPDATA\Programs\nodejs"
  )
  foreach ($c in $candidates) {
    if (Test-Path (Join-Path $c "node.exe")) { return $c }
  }
  return $null
}

function ConvertTo-CmdEnvironmentPrefix {
  param([hashtable]$Environment)

  if (-not $Environment -or $Environment.Count -eq 0) {
    return ""
  }

  $parts = foreach ($entry in $Environment.GetEnumerator()) {
    $escapedValue = ($entry.Value -replace '"', '\"')
    "set `"$($entry.Key)=$escapedValue`""
  }

  return (($parts -join " && ") + " && ")
}

function Start-ServiceProcess {
  param(
    [string]$Name,
    [string]$Command,
    [string]$WorkingDirectory,
    [hashtable]$Environment,
    [string]$StdOutLog,
    [string]$StdErrLog
  )

  $envPrefix = ConvertTo-CmdEnvironmentPrefix -Environment $Environment
  $fullCommand = $envPrefix + $Command
  $launcher = "start /B /MIN cmd.exe /c $fullCommand"

  $process = Start-Process `
    -FilePath "cmd.exe" `
    -ArgumentList @("/c", $launcher) `
    -WorkingDirectory $WorkingDirectory `
    -RedirectStandardOutput $StdOutLog `
    -RedirectStandardError $StdErrLog `
    -WindowStyle Hidden `
    -PassThru

  Set-Content -Path (Join-Path $runtimeDir "$Name.pid") -Value $process.Id -Encoding ascii
  Write-Host "[ok] Da khoi dong $Name (PID $($process.Id))"
}

Write-Host "== CityPulse dev start =="

# Clean up orphan mvn/java/node processes from previous runs to reclaim RAM
$cleanupScript = Join-Path $PSScriptRoot "dev-cleanup.ps1"
if (Test-Path $cleanupScript) {
  & $cleanupScript
}

$postgresReady = Test-PortListening -Port 5432
$aiReady = Test-PortListening -Port 8090

$javaHome = Find-JavaHome
$nodeDir = Find-NodeDir
if ($javaHome) {
  Write-Host "[env] JAVA_HOME = $javaHome"
} else {
  Write-Host "[env] WARNING: JAVA_HOME not detected, backend will likely fail"
}
if ($nodeDir) {
  Write-Host "[env] Node.js dir = $nodeDir"
} else {
  Write-Host "[env] WARNING: Node.js not detected, frontend will likely fail"
}

if ($postgresReady -and $aiReady) {
  Write-Host "[1/4] Postgres va AI service da dang chay san"
} else {
  Write-Host "[1/4] Khoi dong postgres va AI service bang Docker..."

  if (-not (Test-DockerAvailable)) {
    throw @"
Docker Desktop chua san sang.

Ban hay:
1. Mo Docker Desktop
2. Cho Docker chay xong hoan toan
3. Chay lai:
   powershell -ExecutionPolicy Bypass -File .\tools\dev-start.ps1

Neu ban khong dung Docker, thi can tu tu chay:
- Postgres o cong 5432
- AI service o cong 8090
"@
  }

  & docker compose -f (Join-Path $backendDir "compose.yaml") up -d postgres ai-service
}

# Minimal PATH that is guaranteed to exist on Windows + Node + Maven
$winBasePath = "C:\Windows\system32;C:\Windows;C:\Windows\System32\Wbem;C:\Windows\System32\WindowsPowerShell\v1.0\"

if (-not (Test-PortListening -Port 8080)) {
  Write-Host "[2/4] Khoi dong backend Spring Boot..."
  $backendEnv = @{
    "ADMIN_EMAIL"              = "admin@citypulse.local"
    "ADMIN_PASSWORD"           = "Admin12345!"
    "ADMIN_FULL_NAME"          = "CityPulse Admin"
    "AI_DETECTION_SERVICE_URL" = "http://localhost:8090"
    "DATABASE_URL"             = "jdbc:postgresql://127.0.0.1:5432/citypulse"
    "CORS_ALLOWED_ORIGINS"     = "http://localhost:3000,http://127.0.0.1:3000,http://localhost:3001,http://127.0.0.1:3001"
    "MAVEN_OPTS"               = "-Xmx512m -Xms128m -XX:MaxRAMPercentage=70.0"
  }
  if ($javaHome) { $backendEnv["JAVA_HOME"] = $javaHome }
  $pathValue = $winBasePath
  if ($nodeDir) { $pathValue = "$nodeDir;$pathValue" }
  $backendEnv["PATH"] = $pathValue
  Start-ServiceProcess `
    -Name "backend" `
    -Command "`"$mavenCmd`" spring-boot:run" `
    -WorkingDirectory $backendDir `
    -Environment $backendEnv `
    -StdOutLog (Join-Path $runtimeDir "backend.out.log") `
    -StdErrLog (Join-Path $runtimeDir "backend.err.log")
} else {
  Write-Host "[2/4] Backend da dang chay tren cong 8080"
}

if (-not (Test-PortListening -Port 3000)) {
  Write-Host "[3/4] Khoi dong frontend Next.js..."
  $frontendEnv = @{
    "NODE_OPTIONS" = "--max-old-space-size=512"
  }
  $pathValue = $winBasePath
  if ($nodeDir) { $pathValue = "$nodeDir;$pathValue" }
  $frontendEnv["PATH"] = $pathValue
  Start-ServiceProcess `
    -Name "frontend" `
    -Command "npm run dev" `
    -WorkingDirectory $frontendDir `
    -Environment $frontendEnv `
    -StdOutLog (Join-Path $runtimeDir "frontend.out.log") `
    -StdErrLog (Join-Path $runtimeDir "frontend.err.log")
} else {
  Write-Host "[3/4] Frontend da dang chay tren cong 3000"
}

if ($WithMobile) {
  if (-not (Test-PortListening -Port 8081)) {
    Write-Host "[4/4] Khoi dong Expo mobile..."
    $pathValue = $winBasePath
    if ($nodeDir) { $pathValue = "$nodeDir;$pathValue" }
    Start-ServiceProcess `
      -Name "mobile" `
      -Command "npm run start" `
      -WorkingDirectory $mobileDir `
      -Environment @{ "PATH" = $pathValue } `
      -StdOutLog (Join-Path $runtimeDir "mobile.out.log") `
      -StdErrLog (Join-Path $runtimeDir "mobile.err.log")
  } else {
    Write-Host "[4/4] Expo da dang chay tren cong 8081"
  }
} else {
  Write-Host "[4/4] Bo qua mobile. Dung -WithMobile neu muon mo Expo."
}

Write-Host ""
Write-Host "Frontend : http://localhost:3000"
Write-Host "Backend  : http://localhost:8080/actuator/health"
Write-Host "AI       : http://localhost:8090/health"
if ($WithMobile) {
  Write-Host "Mobile   : Expo dev server http://localhost:8081"
}
Write-Host ""
Write-Host "Admin dev:"
Write-Host "  Email    admin@citypulse.local"
Write-Host "  Password Admin12345!"
Write-Host ""
Write-Host "Xem trang thai bang:"
Write-Host "  powershell -ExecutionPolicy Bypass -File .\tools\dev-status.ps1"
