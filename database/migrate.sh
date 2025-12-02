#!/bin/bash

# Script de migration pour MattingMatch
# Usage: bash database/migrate.sh [DATABASE_NAME] [USER] [PASSWORD] [HOST]
# Exemple: bash database/migrate.sh mattingmatch_test root root 127.0.0.1

# Paramètres par défaut
DB_NAME="${1:-mattingmatch}"
DB_USER="${2:-root}"
DB_PASS="${3:-root}"
DB_HOST="${4:-127.0.0.1}"

# Chemin du script
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SQL_FILE="$SCRIPT_DIR/migration.sql"

# Vérifier que le fichier SQL existe
if [ ! -f "$SQL_FILE" ]; then
    echo "❌ Erreur: Fichier SQL introuvable: $SQL_FILE"
    exit 1
fi

echo "🔄 Démarrage de la migration..."
echo "📦 Base de données: $DB_NAME"
echo "👤 Utilisateur: $DB_USER"
echo "🌐 Hôte: $DB_HOST"
echo ""

# Créer la base de données si elle n'existe pas
echo "📝 Création de la base de données si nécessaire..."
mysql -h "$DB_HOST" -u "$DB_USER" -p"$DB_PASS" -e "CREATE DATABASE IF NOT EXISTS \`$DB_NAME\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;" 2>/dev/null

if [ $? -ne 0 ]; then
    echo "❌ Erreur: Impossible de créer/se connecter à la base de données"
    exit 1
fi

echo "✅ Base de données prête"
echo ""

# Exécuter la migration
echo "🔄 Exécution de la migration SQL..."
mysql -h "$DB_HOST" -u "$DB_USER" -p"$DB_PASS" "$DB_NAME" < "$SQL_FILE"

if [ $? -eq 0 ]; then
    echo ""
    echo "✅ Migration terminée avec succès !"
    exit 0
else
    echo ""
    echo "❌ Erreur lors de la migration"
    exit 1
fi

