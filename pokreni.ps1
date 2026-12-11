# VUKAN365 - skupljac bet365 e-fudbal GOLOVA (Match Goals)
#
# Vrednosti ispod su one sa kojima ovo radi. Ne menjaj ih napamet.
# Posebno: bez ENABLE_NETWORK_CAPTURE presretanje se nikad ne ukljuci,
# a bez klikni-goals.mjs market golova nikad ne stigne.

Set-Location $PSScriptRoot

# Zaustavi stari proces na portu 4002
$pids = Get-NetTCPConnection -LocalPort 4002 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
foreach ($p in $pids) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 1

# Zavisnosti
if (-not (Test-Path "node_modules\playwright")) {
  Write-Host "Nedostaje playwright. Instaliram..."
  npm install
  if ($LASTEXITCODE -ne 0) { Write-Error "npm install nije uspeo."; exit 1 }
  npx playwright install chromium
  if ($LASTEXITCODE -ne 0) { Write-Error "playwright install nije uspeo."; exit 1 }
}

$env:PORT                   = "4002"
$env:TARGET_URL             = "https://www.bet365.rs/#/IP/B1"
$env:ATTACH_CDP             = "true"
$env:CDP_ENDPOINT           = "http://localhost:9228"
$env:AUTO_LAUNCH_CHROME     = "true"
$env:CHROME_USER_DATA_DIR   = "$PSScriptRoot\chrome-golovi"
$env:NAVIGATE_ON_ATTACH     = "true"
$env:ENABLE_NETWORK_CAPTURE = "true"
$env:WEBSOCKET_ONLY         = "true"
$env:FORCE_NETWORK_ONLY     = "true"
$env:EXCLUDE_ESOCCER        = "true"
$env:POLL_INTERVAL_MS       = "3000"

# Posle 15s automatski klikni "Match Goals" na stranici.
# BEZ OVOGA bet365 nikad ne posalje F|CL za market golova i goalOdds ostaje prazan.
$cmd = "Start-Sleep 15; Set-Location '$PSScriptRoot'; node klikni-goals.mjs"
Start-Process powershell -WindowStyle Hidden -ArgumentList "-Command", $cmd

Write-Host ""
Write-Host "Skupljac golova: http://localhost:4002"
Write-Host "JSON:            http://localhost:4002/state"
Write-Host ""
Write-Host "Otvorice se Chrome na bet365. OSTAVI GA OTVORENOG."
Write-Host "Posle ~15s sam klikne Match Goals. Kvote stizu tek posle toga."
Write-Host ""

node server.js
