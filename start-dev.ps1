# Script de démarrage automatique pour le développement local
# Démarre le serveur PHP et le serveur Vite

Write-Host "🚀 Démarrage de l'environnement de développement..." -ForegroundColor Cyan
Write-Host ""

# Vérifier que nous sommes dans le bon répertoire
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptDir

# Vérifier que PHP est disponible
$phpPath = Get-Command php -ErrorAction SilentlyContinue
if (-not $phpPath) {
    Write-Host "ERREUR : PHP n'est pas trouve dans le PATH" -ForegroundColor Red
    Write-Host "   Assurez-vous que XAMPP est installe et PHP est dans le PATH" -ForegroundColor Yellow
    exit 1
}

# Vérifier que npm est disponible
$npmPath = Get-Command npm -ErrorAction SilentlyContinue
if (-not $npmPath) {
    Write-Host "ERREUR : npm n'est pas trouve dans le PATH" -ForegroundColor Red
    Write-Host "   Assurez-vous que Node.js est installe" -ForegroundColor Yellow
    exit 1
}

# Vérifier que le port 8000 est libre
$port8000 = Get-NetTCPConnection -LocalPort 8000 -ErrorAction SilentlyContinue
if ($port8000) {
    Write-Host "ATTENTION : Le port 8000 est deja utilise" -ForegroundColor Yellow
    Write-Host "   Arret du processus existant..." -ForegroundColor Yellow
    $process = Get-Process -Id $port8000.OwningProcess -ErrorAction SilentlyContinue
    if ($process) {
        Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
        Start-Sleep -Seconds 1
    }
}

# Vérifier que le port 5173 est libre
$port5173 = Get-NetTCPConnection -LocalPort 5173 -ErrorAction SilentlyContinue
if ($port5173) {
    Write-Host "ATTENTION : Le port 5173 est deja utilise" -ForegroundColor Yellow
    Write-Host "   Arret du processus existant..." -ForegroundColor Yellow
    $process = Get-Process -Id $port5173.OwningProcess -ErrorAction SilentlyContinue
    if ($process) {
        Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
        Start-Sleep -Seconds 1
    }
}

Write-Host "OK : Demarrage du serveur PHP (port 8000)..." -ForegroundColor Green
# Démarrer le serveur PHP dans une nouvelle fenêtre
$phpCommand = "cd '$scriptDir'; Write-Host 'Serveur PHP Backend (port 8000)' -ForegroundColor Cyan; Write-Host ''; php -S localhost:8000 -t backend/public backend/public/router.php"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $phpCommand

# Attendre que le serveur PHP démarre
Start-Sleep -Seconds 2

Write-Host "OK : Demarrage du serveur Vite (port 5173)..." -ForegroundColor Green
Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Environnement de developpement demarre !" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "URLs disponibles :" -ForegroundColor Yellow
Write-Host "   Frontend : http://localhost:5173" -ForegroundColor White
Write-Host "   Backend  : http://localhost:8000" -ForegroundColor White
Write-Host ""
Write-Host "Ne fermez pas les fenetres PowerShell !" -ForegroundColor Yellow
Write-Host "   Appuyez sur Ctrl+C pour arreter les serveurs" -ForegroundColor Yellow
Write-Host ""

# Démarrer le serveur Vite (bloquant)
npm run dev

