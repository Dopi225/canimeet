# Script PowerShell de vérification de la séparation des environnements
# Vérifie que local et production sont bien séparés

Write-Host "🔍 Vérification de la séparation des environnements" -ForegroundColor Cyan
Write-Host ""

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $ScriptDir

$Errors = 0
$Warnings = 0

# Vérifier que .env.dev existe (pour local)
$EnvDev = Join-Path $ProjectRoot "backend\config\.env.dev"
if (Test-Path $EnvDev) {
    Write-Host "✅ .env.dev trouvé : $EnvDev" -ForegroundColor Green
    
    # Vérifier qu'il contient APP_ENV=development
    $content = Get-Content $EnvDev -Raw
    if ($content -match "APP_ENV\s*=\s*development") {
        Write-Host "   ✅ APP_ENV=development configuré" -ForegroundColor Green
    } else {
        Write-Host "   ❌ APP_ENV n'est pas 'development'" -ForegroundColor Red
        $Errors++
    }
} else {
    Write-Host "⚠️  .env.dev non trouvé (normal si pas encore créé)" -ForegroundColor Yellow
    $Warnings++
}

# Vérifier que .env n'est pas commité dans Git
$envFiles = @(
    Join-Path $ProjectRoot ".env",
    Join-Path $ProjectRoot "backend\.env",
    Join-Path $ProjectRoot "backend\config\.env"
)

$envInGit = $false
foreach ($file in $envFiles) {
    if (Test-Path $file) {
        try {
            $gitStatus = git ls-files --error-unmatch $file 2>&1
            if ($LASTEXITCODE -eq 0) {
                Write-Host "❌ $file est dans Git (ne devrait pas l'être)" -ForegroundColor Red
                $envInGit = $true
                $Errors++
            }
        } catch {
            # Fichier pas dans Git, c'est bon
        }
    }
}

if (-not $envInGit) {
    Write-Host "✅ .env n'est pas dans Git" -ForegroundColor Green
}

# Vérifier que .env.dev n'est pas commité dans Git
$envDevFiles = @(
    Join-Path $ProjectRoot ".env.dev",
    Join-Path $ProjectRoot "backend\.env.dev",
    Join-Path $ProjectRoot "backend\config\.env.dev"
)

$envDevInGit = $false
foreach ($file in $envDevFiles) {
    if (Test-Path $file) {
        try {
            $gitStatus = git ls-files --error-unmatch $file 2>&1
            if ($LASTEXITCODE -eq 0) {
                Write-Host "❌ $file est dans Git (ne devrait pas l'être)" -ForegroundColor Red
                $envDevInGit = $true
                $Errors++
            }
        } catch {
            # Fichier pas dans Git, c'est bon
        }
    }
}

if (-not $envDevInGit) {
    Write-Host "✅ .env.dev n'est pas dans Git" -ForegroundColor Green
}

# Vérifier .gitignore
$Gitignore = Join-Path $ProjectRoot ".gitignore"
if (Test-Path $Gitignore) {
    $content = Get-Content $Gitignore -Raw
    if ($content -match "\.env" -and $content -match "\.env\.dev") {
        Write-Host "✅ .gitignore protège .env et .env.dev" -ForegroundColor Green
    } else {
        Write-Host "⚠️  .gitignore ne protège pas tous les fichiers .env" -ForegroundColor Yellow
        $Warnings++
    }
} else {
    Write-Host "❌ .gitignore introuvable" -ForegroundColor Red
    $Errors++
}

# Vérifier load_env.php
$LoadEnv = Join-Path $ProjectRoot "backend\config\load_env.php"
if (Test-Path $LoadEnv) {
    $content = Get-Content $LoadEnv -Raw
    if ($content -match "\.env\.dev") {
        Write-Host "✅ load_env.php gère .env.dev" -ForegroundColor Green
    } else {
        Write-Host "❌ load_env.php ne gère pas .env.dev" -ForegroundColor Red
        $Errors++
    }
} else {
    Write-Host "❌ load_env.php introuvable" -ForegroundColor Red
    $Errors++
}

# Résumé
Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
if ($Errors -eq 0 -and $Warnings -eq 0) {
    Write-Host "✅ Tout est correct !" -ForegroundColor Green
    exit 0
} elseif ($Errors -eq 0) {
    Write-Host "⚠️  $Warnings avertissement(s)" -ForegroundColor Yellow
    exit 0
} else {
    Write-Host "❌ $Errors erreur(s), $Warnings avertissement(s)" -ForegroundColor Red
    exit 1
}

