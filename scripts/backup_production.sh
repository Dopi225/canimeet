#!/bin/bash
# Script de backup complet pour production
# Usage: ./scripts/backup_production.sh

set -e  # Arrêter en cas d'erreur

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="backups/prod_${TIMESTAMP}"
LOG_FILE="backups/backup_${TIMESTAMP}.log"

# Créer le dossier de backup
mkdir -p "$BACKUP_DIR"
mkdir -p backups

echo "=========================================" | tee -a "$LOG_FILE"
echo "BACKUP PRODUCTION - $(date)" | tee -a "$LOG_FILE"
echo "=========================================" | tee -a "$LOG_FILE"

# 1. Backup MySQL
echo "[$(date +%H:%M:%S)] Début backup MySQL..." | tee -a "$LOG_FILE"
DB_HOST="${DB_HOST:-localhost}"
DB_NAME="${DB_NAME:-u403742144_mattingmatch}"
DB_USER="${DB_USER:-u403742144_dev}"
DB_PASS="${DB_PASS}"

if [ -z "$DB_PASS" ]; then
    echo "ERREUR: DB_PASS non défini" | tee -a "$LOG_FILE"
    exit 1
fi

MYSQL_BACKUP="$BACKUP_DIR/mysql_backup_${TIMESTAMP}.sql.gz"
mysqldump -h "$DB_HOST" -u "$DB_USER" -p"$DB_PASS" "$DB_NAME" | gzip > "$MYSQL_BACKUP"

if [ $? -eq 0 ]; then
    echo "[$(date +%H:%M:%S)] ✓ Backup MySQL réussi: $(du -h "$MYSQL_BACKUP" | cut -f1)" | tee -a "$LOG_FILE"
else
    echo "[$(date +%H:%M:%S)] ✗ ERREUR: Backup MySQL échoué" | tee -a "$LOG_FILE"
    exit 1
fi

# 2. Backup du dossier backend
echo "[$(date +%H:%M:%S)] Début backup backend..." | tee -a "$LOG_FILE"
BACKEND_BACKUP="$BACKUP_DIR/backend_${TIMESTAMP}.tar.gz"
tar -czf "$BACKEND_BACKUP" --exclude='node_modules' --exclude='vendor' --exclude='*.log' backend/

if [ $? -eq 0 ]; then
    echo "[$(date +%H:%M:%S)] ✓ Backup backend réussi: $(du -h "$BACKEND_BACKUP" | cut -f1)" | tee -a "$LOG_FILE"
else
    echo "[$(date +%H:%M:%S)] ✗ ERREUR: Backup backend échoué" | tee -a "$LOG_FILE"
    exit 1
fi

# 3. Backup du dossier uploads
echo "[$(date +%H:%M:%S)] Début backup uploads..." | tee -a "$LOG_FILE"
UPLOADS_BACKUP="$BACKUP_DIR/uploads_${TIMESTAMP}.tar.gz"
if [ -d "uploads" ]; then
    tar -czf "$UPLOADS_BACKUP" uploads/
    if [ $? -eq 0 ]; then
        echo "[$(date +%H:%M:%S)] ✓ Backup uploads réussi: $(du -h "$UPLOADS_BACKUP" | cut -f1)" | tee -a "$LOG_FILE"
    else
        echo "[$(date +%H:%M:%S)] ✗ ERREUR: Backup uploads échoué" | tee -a "$LOG_FILE"
    fi
else
    echo "[$(date +%H:%M:%S)] ⚠ Dossier uploads non trouvé" | tee -a "$LOG_FILE"
fi

# 4. Export des variables d'environnement (sans secrets)
echo "[$(date +%H:%M:%S)] Export variables d'environnement..." | tee -a "$LOG_FILE"
ENV_BACKUP="$BACKUP_DIR/env_${TIMESTAMP}.txt"
env | grep -E "^(DB_|JWT_|APP_|CORS_|EMAIL_|FRONTEND_)" | sed 's/=.*/=***REDACTED***/' > "$ENV_BACKUP"
echo "[$(date +%H:%M:%S)] ✓ Variables d'environnement exportées" | tee -a "$LOG_FILE"

# 5. Vérification de l'intégrité
echo "[$(date +%H:%M:%S)] Vérification intégrité..." | tee -a "$LOG_FILE"
if [ -f "$MYSQL_BACKUP" ] && [ -s "$MYSQL_BACKUP" ]; then
    echo "[$(date +%H:%M:%S)] ✓ MySQL backup valide" | tee -a "$LOG_FILE"
else
    echo "[$(date +%H:%M:%S)] ✗ MySQL backup invalide ou vide" | tee -a "$LOG_FILE"
    exit 1
fi

if [ -f "$BACKEND_BACKUP" ] && [ -s "$BACKEND_BACKUP" ]; then
    echo "[$(date +%H:%M:%S)] ✓ Backend backup valide" | tee -a "$LOG_FILE"
else
    echo "[$(date +%H:%M:%S)] ✗ Backend backup invalide ou vide" | tee -a "$LOG_FILE"
    exit 1
fi

# 6. Créer un manifest
MANIFEST="$BACKUP_DIR/manifest.txt"
cat > "$MANIFEST" << EOF
BACKUP PRODUCTION - $TIMESTAMP
Date: $(date)
Hostname: $(hostname)
User: $(whoami)

Fichiers:
- MySQL: mysql_backup_${TIMESTAMP}.sql.gz
- Backend: backend_${TIMESTAMP}.tar.gz
- Uploads: uploads_${TIMESTAMP}.tar.gz
- Env: env_${TIMESTAMP}.txt

Tailles:
- MySQL: $(du -h "$MYSQL_BACKUP" | cut -f1)
- Backend: $(du -h "$BACKEND_BACKUP" | cut -f1)
- Uploads: $(if [ -f "$UPLOADS_BACKUP" ]; then du -h "$UPLOADS_BACKUP" | cut -f1; else echo "N/A"; fi)
EOF

echo "[$(date +%H:%M:%S)] ✓ Manifest créé" | tee -a "$LOG_FILE"

echo "=========================================" | tee -a "$LOG_FILE"
echo "BACKUP TERMINÉ AVEC SUCCÈS" | tee -a "$LOG_FILE"
echo "Dossier: $BACKUP_DIR" | tee -a "$LOG_FILE"
echo "=========================================" | tee -a "$LOG_FILE"

