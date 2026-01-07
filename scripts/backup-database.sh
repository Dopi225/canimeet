#!/bin/bash
# Script de backup automatique de la base de données
# Usage: ./backup-database.sh
# À exécuter via cron quotidiennement: 0 2 * * * /path/to/backup-database.sh

# Configuration
DB_HOST="${DB_HOST:-localhost}"
DB_USER="${DB_USER:-root}"
DB_NAME="${DB_NAME:-mattingmatch}"
BACKUP_DIR="${BACKUP_DIR:-./backups/database}"
RETENTION_DAYS=30

# Créer le dossier de backup s'il n'existe pas
mkdir -p "$BACKUP_DIR"

# Nom du fichier de backup avec timestamp
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="$BACKUP_DIR/backup_${DB_NAME}_${TIMESTAMP}.sql.gz"

# Exécuter le backup
echo "Démarrage du backup de la base de données $DB_NAME..."
mysqldump -h "$DB_HOST" -u "$DB_USER" -p"$DB_PASS" "$DB_NAME" | gzip > "$BACKUP_FILE"

if [ $? -eq 0 ]; then
    echo "Backup réussi: $BACKUP_FILE"
    
    # Vérifier la taille du backup
    SIZE=$(du -h "$BACKUP_FILE" | cut -f1)
    echo "Taille du backup: $SIZE"
    
    # Nettoyer les anciens backups (garder 30 jours)
    echo "Nettoyage des backups de plus de $RETENTION_DAYS jours..."
    find "$BACKUP_DIR" -name "backup_*.sql.gz" -mtime +$RETENTION_DAYS -delete
    
    # Envoyer une notification si configuré
    if [ -n "$BACKUP_NOTIFICATION_EMAIL" ]; then
        echo "Backup réussi: $BACKUP_FILE (Taille: $SIZE)" | mail -s "Backup DB réussi - $DB_NAME" "$BACKUP_NOTIFICATION_EMAIL"
    fi
    
    exit 0
else
    echo "ERREUR: Le backup a échoué!"
    
    # Envoyer une alerte si configuré
    if [ -n "$BACKUP_NOTIFICATION_EMAIL" ]; then
        echo "ERREUR: Le backup de la base de données $DB_NAME a échoué le $(date)" | mail -s "ALERTE: Backup DB échoué" "$BACKUP_NOTIFICATION_EMAIL"
    fi
    
    exit 1
fi

