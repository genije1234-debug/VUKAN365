# VUKAN365 - pokretanje skupljaca bet365 golova
#
# Postavlja promenljive koje MORAJU biti postavljene i startuje server.
# Bez ENABLE_NETWORK_CAPTURE=true presretanje se nikad ne ukljuci
# i server stoji prazan.

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

# Ocisti zaostale vrednosti iz ranijih pokretanja
foreach ($v in 'ATTACH_CDP','AUTO_LAUNCH_CHROME','NAVIGATE_ON_ATTACH','CDP_ENDPOINT',
                'CHROME_USER_DATA_DIR','CHROME_ARGS','CHROME_PATH','TARGET_URL',
                'HEADLESS','PLAYWRIGHT_BROWSERS_PATH','ENABLE_NETWORK_CAPTURE',
                'WEBSOCKET_ONLY','PORT') {
  Remove-Item "env:$v" -ErrorAction SilentlyContinue
}

# Presretanje mreze - obavezno
$env:ENABLE_NETWORK_CAPTURE = "true"
$env:WEBSOCKET_ONLY         = "true"

# Pravi Chrome, vidljiv prozor, Playwright se kaci preko CDP
$env:HEADLESS            = "false"
$env:ATTACH_CDP          = "true"
$env:AUTO_LAUNCH_CHROME  = "true"
$env:NAVIGATE_ON_ATTACH  = "true"
$env:CHROME_ARGS         = "--start-maximized"

# Port i stranica (odkomentarisi da promenis)
# $env:PORT       = "4001"
# $env:TARGET_URL = "https://www.bet365.rs/#/IP/"

if (-not (Test-Path "node_modules\playwright")) {
  Write-Host "Nedostaje playwright. Pokrecem instalaciju..."
  npm install
  if ($LASTEXITCODE -ne 0) { Write-Error "npm install nije uspeo."; exit 1 }
  npx playwright install chromium
  if ($LASTEXITCODE -ne 0) { Write-Error "playwright install nije uspeo."; exit 1 }
}

$port = if ($env:PORT) { $env:PORT } else { "4001" }
Write-Host ""
Write-Host "Skupljac: http://localhost:$port"
Write-Host "JSON:     http://localhost:$port/state"
Write-Host ""
Write-Host "Otvorice se prozor Chrome-a na bet365. OSTAVI GA OTVORENOG."
Write-Host ""

node server.js
