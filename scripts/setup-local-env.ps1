# Script PowerShell de configuration de l'environnement local
# Crée le fichier .env.dev à partir du template

Write-Host "🔧 Configuration de l'environnement LOCAL (Développement)" -ForegroundColor Cyan
Write-Host ""

# Déterminer le répertoire du script
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $ScriptDir
$EnvDevTemplate = Join-Path $ProjectRoot "ENV_DEV_EXAMPLE.md"
$EnvDevFile = Join-Path $ProjectRoot "backend\config\.env.dev"

# Vérifier si le template existe
if (-not (Test-Path $EnvDevTemplate)) {
    Write-Host "❌ Erreur : Template $EnvDevTemplate introuvable" -ForegroundColor Red
    exit 1
}

# Vérifier si .env.dev existe déjà
if (Test-Path $EnvDevFile) {
    Write-Host "⚠️  Le fichier $EnvDevFile existe déjà" -ForegroundColor Yellow
    $response = Read-Host "Voulez-vous le remplacer ? (O/N)"
    if ($response -ne "O" -and $response -ne "o") {
        Write-Host "❌ Annulé" -ForegroundColor Red
        exit 0
    }
    Remove-Item $EnvDevFile -Force
}

# Extraire le contenu du template (entre les ```bash)
Write-Host "📋 Extraction du template..." -ForegroundColor Cyan
$templateContent = Get-Content $EnvDevTemplate -Raw
$templateContent = $templateContent -replace '(?s).*?```bash\s*\r?\n', ''
$templateContent = $templateContent -replace '(?s)\r?\n```.*', ''

# Créer le répertoire si nécessaire
$envDir = Split-Path -Parent $EnvDevFile
if (-not (Test-Path $envDir)) {
    New-Item -ItemType Directory -Path $envDir -Force | Out-Null
}

# Écrire le fichier .env.dev
$templateContent | Out-File -FilePath $EnvDevFile -Encoding UTF8 -NoNewline

Write-Host "✅ Fichier créé : $EnvDevFile" -ForegroundColor Green
Write-Host ""
Write-Host "📝 Prochaines étapes :" -ForegroundColor Cyan
Write-Host "   1. Éditez $EnvDevFile avec vos valeurs locales"
Write-Host "   2. Configurez votre base de données locale (XAMPP)"
Write-Host "   3. Testez avec : php backend/public/check-env.php"
Write-Host ""

