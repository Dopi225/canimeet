#!/bin/bash
# Script de rollback production
# Usage: ./scripts/rollback_production.sh <backup_timestamp>
# Exemple: ./scripts/rollback_production.sh 20251203_153000

set -e

if [ -z "$1" ]; then
    echo "Usage: $0 <backup_timestamp>"
    echo "Exemple: $0 20251203_153000"
    exit 1
fi

BACKUP_TIMESTAMP=$1
BACKUP_DIR="backups/prod_${BACKUP_TIMESTAMP}"

if [ ! -d "$BACKUP_DIR" ]; then
    echo "ERREUR: Dossier de backup non trouvé: $BACKUP_DIR"
    exit 1
fi

echo "========================================="
echo "ROLLBACK PRODUCTION - $(date)"
echo "Backup: $BACKUP_TIMESTAMP"
echo "========================================="

# Confirmation
read -p "Êtes-vous sûr de vouloir restaurer ce backup? (yes/no): " confirm
if [ "$confirm" != "yes" ]; then
    echo "Rollback annulé"
    exit 0
fi

# 1. Créer un backup de l'état actuel avant rollback
echo "[$(date +%H:%M:%S)] Création backup pré-rollback..."
CURRENT_BACKUP="backups/pre_rollback_$(date +%Y%m%d_%H%M%S)"
mkdir -p "$CURRENT_BACKUP"

# Backup DB actuelle
if [ -f "$BACKUP_DIR/mysql_backup_${BACKUP_TIMESTAMP}.sql.gz" ]; then
    DB_HOST="${DB_HOST:-localhost}"
    DB_NAME="${DB_NAME:-u403742144_mattingmatch}"
    DB_USER="${DB_USER:-u403742144_dev}"
    DB_PASS="${DB_PASS}"
    
    if [ ! -z "$DB_PASS" ]; then
        mysqldump -h "$DB_HOST" -u "$DB_USER" -p"$DB_PASS" "$DB_NAME" | gzip > "$CURRENT_BACKUP/mysql_pre_rollback.sql.gz"
        echo "[$(date +%H:%M:%S)] ✓ Backup DB actuelle créé"
    fi
fi

# 2. Restaurer MySQL
echo "[$(date +%H:%M:%S)] Restauration MySQL..."
if [ -f "$BACKUP_DIR/mysql_backup_${BACKUP_TIMESTAMP}.sql.gz" ]; then
    gunzip -c "$BACKUP_DIR/mysql_backup_${BACKUP_TIMESTAMP}.sql.gz" | mysql -h "$DB_HOST" -u "$DB_USER" -p"$DB_PASS" "$DB_NAME"
    echo "[$(date +%H:%M:%S)] ✓ MySQL restauré"
else
    echo "[$(date +%H:%M:%S)] ⚠ Backup MySQL non trouvé"
fi

# 3. Restaurer backend
echo "[$(date +%H:%M:%S)] Restauration backend..."
if [ -f "$BACKUP_DIR/backend_${BACKUP_TIMESTAMP}.tar.gz" ]; then
    # Sauvegarder l'état actuel
    tar -czf "$CURRENT_BACKUP/backend_pre_rollback.tar.gz" backend/
    
    # Restaurer
    tar -xzf "$BACKUP_DIR/backend_${BACKUP_TIMESTAMP}.tar.gz" -C .
    echo "[$(date +%H:%M:%S)] ✓ Backend restauré"
else
    echo "[$(date +%H:%M:%S)] ⚠ Backup backend non trouvé"
fi

# 4. Restaurer uploads
echo "[$(date +%H:%M:%S)] Restauration uploads..."
if [ -f "$BACKUP_DIR/uploads_${BACKUP_TIMESTAMP}.tar.gz" ]; then
    # Sauvegarder l'état actuel
    if [ -d "uploads" ]; then
        tar -czf "$CURRENT_BACKUP/uploads_pre_rollback.tar.gz" uploads/
    fi
    
    # Restaurer
    tar -xzf "$BACKUP_DIR/uploads_${BACKUP_TIMESTAMP}.tar.gz"
    echo "[$(date +%H:%M:%S)] ✓ Uploads restaurés"
else
    echo "[$(date +%H:%M:%S)] ⚠ Backup uploads non trouvé"
fi

echo "========================================="
echo "ROLLBACK TERMINÉ"
echo "Backup pré-rollback: $CURRENT_BACKUP"
echo "========================================="

