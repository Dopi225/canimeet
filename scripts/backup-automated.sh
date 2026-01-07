#!/bin/bash
# Script de backup automatique de la base de données
# À exécuter via cron quotidiennement: 0 2 * * * /path/to/backup-automated.sh

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
BACKUP_DIR="$PROJECT_DIR/backups/database"
RETENTION_DAYS=30
LOG_FILE="$PROJECT_DIR/logs/backup.log"

# Créer les dossiers nécessaires
mkdir -p "$BACKUP_DIR"
mkdir -p "$(dirname "$LOG_FILE")" 

# Charger la configuration
source "$PROJECT_DIR/backend/config/load_env.sh" 2>/dev/null || true

# Variables de base de données depuis l'environnement 
DB_HOST="${DB_HOST:-localhost}"
DB_USER="${DB_USER:-root}"
DB_PASS="${DB_PASS:-}"
DB_NAME="${DB_NAME:-mattingmatch}"

# Timestamp pour le nom du fichier
TIMESTAMP=$(date +%Y-%m-%d_%H-%M-%S)
BACKUP_FILE="$BACKUP_DIR/backup_${DB_NAME}_${TIMESTAMP}.sql.gz"

# Fonction de logging
log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

# Vérifier que mysqldump est disponible
if ! command -v mysqldump &> /dev/null; then
    log "ERREUR: mysqldump n'est pas installé"
    exit 1
fi

# Vérifier que gzip est disponible
if ! command -v gzip &> /dev/null; then
    log "ERREUR: gzip n'est pas installé"
    exit 1
fi

log "Début du backup de la base de données: $DB_NAME"

# Effectuer le backup
if mysqldump -h "$DB_HOST" -u "$DB_USER" -p"$DB_PASS" "$DB_NAME" | gzip > "$BACKUP_FILE"; then
    SIZE=$(du -h "$BACKUP_FILE" | cut -f1)
    log "Backup réussi: $BACKUP_FILE ($SIZE)"
    
    # Nettoyer les anciens backups
    log "Nettoyage des backups de plus de $RETENTION_DAYS jours..."
    find "$BACKUP_DIR" -name "backup_*.sql.gz" -type f -mtime +$RETENTION_DAYS -delete
    DELETED_COUNT=$(find "$BACKUP_DIR" -name "backup_*.sql.gz" -type f -mtime +$RETENTION_DAYS | wc -l)
    if [ "$DELETED_COUNT" -gt 0 ]; then
        log "$DELETED_COUNT ancien(s) backup(s) supprimé(s)"
    fi
    
    # Vérifier l'intégrité du backup
    if gzip -t "$BACKUP_FILE" 2>/dev/null; then
        log "Vérification de l'intégrité: OK"
        exit 0
    else
        log "ERREUR: Le backup est corrompu"
        rm -f "$BACKUP_FILE"
        exit 1
    fi
else
    log "ERREUR: Échec du backup"
    exit 1
fi

