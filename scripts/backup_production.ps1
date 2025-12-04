# Script de backup complet pour production (PowerShell)
# Usage: .\scripts\backup_production.ps1

$ErrorActionPreference = "Stop"

$Timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$BackupDir = "backups\prod_$Timestamp"
$LogFile = "backups\backup_$Timestamp.log"

# Créer les dossiers
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
New-Item -ItemType Directory -Force -Path "backups" | Out-Null

function Write-Log {
    param($Message)
    $LogMessage = "[$(Get-Date -Format 'HH:mm:ss')] $Message"
    Write-Host $LogMessage
    Add-Content -Path $LogFile -Value $LogMessage
}

Write-Log "========================================="
Write-Log "BACKUP PRODUCTION - $(Get-Date)"
Write-Log "========================================="

# 1. Backup MySQL
Write-Log "Début backup MySQL..."
$DBHost = $env:DB_HOST
if ([string]::IsNullOrEmpty($DBHost)) { $DBHost = "localhost" }

$DBName = $env:DB_NAME
if ([string]::IsNullOrEmpty($DBName)) { $DBName = "u403742144_mattingmatch" }

$DBUser = $env:DB_USER
if ([string]::IsNullOrEmpty($DBUser)) { $DBUser = "u403742144_dev" }

$DBPass = $env:DB_PASS
if ([string]::IsNullOrEmpty($DBPass)) {
    Write-Log "ERREUR: DB_PASS non défini"
    exit 1
}

$MySQLBackup = "$BackupDir\mysql_backup_$Timestamp.sql.gz"

# Utiliser mysqldump (nécessite MySQL client installé)
$MySQLDumpPath = "C:\xampp\mysql\bin\mysqldump.exe"
if (-not (Test-Path $MySQLDumpPath)) {
    $MySQLDumpPath = "mysqldump"
}

try {
    & $MySQLDumpPath -h $DBHost -u $DBUser -p"$DBPass" $DBName | Out-File -FilePath "$BackupDir\mysql_backup_$Timestamp.sql" -Encoding UTF8
    Compress-Archive -Path "$BackupDir\mysql_backup_$Timestamp.sql" -DestinationPath $MySQLBackup -Force
    Remove-Item "$BackupDir\mysql_backup_$Timestamp.sql"
    
    $Size = (Get-Item $MySQLBackup).Length / 1MB
    Write-Log "✓ Backup MySQL réussi: $([math]::Round($Size, 2)) MB"
} catch {
    Write-Log "✗ ERREUR: Backup MySQL échoué - $($_.Exception.Message)"
    exit 1
}

# 2. Backup du dossier backend
Write-Log "Début backup backend..."
$BackendBackup = "$BackupDir\backend_$Timestamp.zip"
try {
    Compress-Archive -Path "backend\*" -DestinationPath $BackendBackup -Force -Exclude "node_modules", "vendor", "*.log"
    $Size = (Get-Item $BackendBackup).Length / 1MB
    Write-Log "✓ Backup backend réussi: $([math]::Round($Size, 2)) MB"
} catch {
    Write-Log "✗ ERREUR: Backup backend échoué - $($_.Exception.Message)"
    exit 1
}

# 3. Backup du dossier uploads
Write-Log "Début backup uploads..."
$UploadsBackup = "$BackupDir\uploads_$Timestamp.zip"
if (Test-Path "uploads") {
    try {
        Compress-Archive -Path "uploads\*" -DestinationPath $UploadsBackup -Force
        $Size = (Get-Item $UploadsBackup).Length / 1MB
        Write-Log "✓ Backup uploads réussi: $([math]::Round($Size, 2)) MB"
    } catch {
        Write-Log "✗ ERREUR: Backup uploads échoué - $($_.Exception.Message)"
    }
} else {
    Write-Log "⚠ Dossier uploads non trouvé"
}

# 4. Export des variables d'environnement (sans secrets)
Write-Log "Export variables d'environnement..."
$EnvBackup = "$BackupDir\env_$Timestamp.txt"
Get-ChildItem Env: | Where-Object { $_.Name -match "^(DB_|JWT_|APP_|CORS_|EMAIL_|FRONTEND_)" } | 
    ForEach-Object { "$($_.Name)=***REDACTED***" } | 
    Out-File -FilePath $EnvBackup -Encoding UTF8
Write-Log "✓ Variables d'environnement exportées"

# 5. Vérification de l'intégrité
Write-Log "Vérification intégrité..."
if ((Test-Path $MySQLBackup) -and ((Get-Item $MySQLBackup).Length -gt 0)) {
    Write-Log "✓ MySQL backup valide"
} else {
    Write-Log "✗ MySQL backup invalide ou vide"
    exit 1
}

if ((Test-Path $BackendBackup) -and ((Get-Item $BackendBackup).Length -gt 0)) {
    Write-Log "✓ Backend backup valide"
} else {
    Write-Log "✗ Backend backup invalide ou vide"
    exit 1
}

# 6. Créer un manifest
$Manifest = "$BackupDir\manifest.txt"
$ManifestContent = @"
BACKUP PRODUCTION - $Timestamp
Date: $(Get-Date)
Hostname: $env:COMPUTERNAME
User: $env:USERNAME

Fichiers:
- MySQL: mysql_backup_$Timestamp.sql.gz
- Backend: backend_$Timestamp.zip
- Uploads: uploads_$Timestamp.zip
- Env: env_$Timestamp.txt

Tailles:
- MySQL: $([math]::Round((Get-Item $MySQLBackup).Length / 1MB, 2)) MB
- Backend: $([math]::Round((Get-Item $BackendBackup).Length / 1MB, 2)) MB
- Uploads: $(if (Test-Path $UploadsBackup) { [math]::Round((Get-Item $UploadsBackup).Length / 1MB, 2) } else { "N/A" }) MB
"@
Set-Content -Path $Manifest -Value $ManifestContent -Encoding UTF8

Write-Log "✓ Manifest créé"

Write-Log "========================================="
Write-Log "BACKUP TERMINÉ AVEC SUCCÈS"
Write-Log "Dossier: $BackupDir"
Write-Log "========================================="

