param(
  [string]$Project = "$HOME\Desktop\jobanim-core",
  [string]$Port    = "8080",
  [string]$DbUrl   = "postgres://postgres:Celeste06@localhost:5432/jobanim",
  [string]$BaseUrl = "http://localhost:8080"
)

function Info($msg){ Write-Host "• $msg" -ForegroundColor Cyan }
function Ok($msg){ Write-Host "✔ $msg" -ForegroundColor Green }
function Warn($msg){ Write-Host "⚠ $msg" -ForegroundColor Yellow }
function Err($msg){ Write-Host "✖ $msg" -ForegroundColor Red }

$ErrorActionPreference = "Stop"

Info "Dossier projet: $Project"
if (-not (Test-Path $Project)) { Err "Le dossier projet est introuvable"; exit 1 }
Set-Location $Project

# Fichiers requis
$apiJs = Join-Path $Project "api.js"
$pubCv = Join-Path $Project "public\page-cvs.html"
$pubDepotCv = Join-Path $Project "public\page-depot-cv.html"
$pubDepotOffre = Join-Path $Project "public\page-depot-offre.html"

if (-not (Test-Path $apiJs)) { Err "api.js introuvable: $apiJs"; exit 1 }
if (-not (Test-Path $pubCv)) { Warn "public\page-cvs.html manquant" }
if (-not (Test-Path $pubDepotCv)) { Warn "public\page-depot-cv.html manquant" }
if (-not (Test-Path $pubDepotOffre)) { Warn "public\page-depot-offre.html manquant" }

Ok "Fichiers OK"

# Env
$env:PORT = $Port
$env:DATABASE_URL = $DbUrl
$env:PUBLIC_BASE_URL = $BaseUrl

# Test DB
Info "Test connexion Postgres…"
try{
  node -e "import('pg').then(async m=>{const p=new m.Pool({connectionString:process.env.DATABASE_URL});try{console.log('DB OK:',(await p.query('select 1')).rows)}catch(e){console.error('DB FAIL:',e.message);process.exit(1)}finally{await p.end();}})" | Out-Null
  Ok "DB OK"
}catch{
  Err "La base est inaccessible. Vérifie Postgres/mot de passe."; exit 1
}

# Libère le port
Info "Libération du port $Port si occupé…"
$pidLine = (netstat -ano | findstr ":$Port" | Select-Object -First 1)
if ($pidLine) {
  $pid = ($pidLine -split '\s+')[-1]
  if ($pid) { Stop-Process -Id $pid -Force; Warn "Processus sur $Port tué (PID $pid)" }
}else{
  Ok "Port $Port libre"
}

# Démarrage en arrière-plan avec logs séparés
$logOut = Join-Path $Project "last-api.out"
$logErr = Join-Path $Project "last-api.err"
if (Test-Path $logOut) { Remove-Item $logOut -Force -ErrorAction SilentlyContinue }
if (Test-Path $logErr) { Remove-Item $logErr -Force -ErrorAction SilentlyContinue }

Info "Démarrage API (node api.js)…"
$proc = Start-Process -FilePath "node" `
  -ArgumentList ".\api.js" `
  -WorkingDirectory $Project `
  -PassThru -WindowStyle Hidden `
  -RedirectStandardOutput $logOut `
  -RedirectStandardError $logErr

Start-Sleep -Milliseconds 900

# Ping /health (retries)
$ok = $false
for ($i=1; $i -le 20; $i++) {
  try {
    $r = Invoke-RestMethod "$BaseUrl/health" -TimeoutSec 2
    if ($r -eq "ok") { $ok = $true; break }
  } catch {}
  Start-Sleep -Milliseconds 500
}

if ($ok) {
  Ok "API prête sur $BaseUrl"
  Write-Host ""
  Info "Debug rapide:"
  try { Invoke-RestMethod "$BaseUrl/debug/where" | Format-List | Out-String | Write-Host } catch {}
  exit 0
} else {
  Err "L'API ne répond pas sur /health"
  Warn "Logs récents :"

  Write-Host "`n--- STDOUT (last) ---"
  if (Test-Path $logOut) { Get-Content $logOut -Tail 60 | Write-Host } else { Write-Host "(vide)" }

  Write-Host "`n--- STDERR (last) ---"
  if (Test-Path $logErr) { Get-Content $logErr -Tail 60 | Write-Host } else { Write-Host "(vide)" }

  Warn "Lance en premier-plan pour voir l'erreur directe :"
  Write-Host "    node .\api.js"
  exit 2
}
