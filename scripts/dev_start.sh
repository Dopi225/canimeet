#!/bin/bash
# Script de démarrage environnement de développement
# Usage: ./scripts/dev_start.sh

set -e

echo "🚀 Démarrage de l'environnement de développement"

# Vérifier les prérequis
echo "📋 Vérification des prérequis..."

if ! command -v php &> /dev/null; then
    echo "❌ PHP n'est pas installé"
    exit 1
fi

if ! command -v mysql &> /dev/null && ! command -v mariadb &> /dev/null; then
    echo "⚠️  MySQL/MariaDB n'est pas installé (optionnel pour tests)"
fi

# Créer les dossiers nécessaires
echo "📁 Création des dossiers..."
mkdir -p backend/logs
mkdir -p uploads/pets
mkdir -p uploads/profiles
mkdir -p uploads/messages

# Vérifier la configuration
echo "⚙️  Vérification de la configuration..."
if [ ! -f "backend/config/config.php" ]; then
    if [ -f "backend/config/config.php.example" ]; then
        echo "📝 Copie de config.php.example vers config.php"
        cp backend/config/config.php.example backend/config/config.php
        echo "⚠️  IMPORTANT: Modifiez backend/config/config.php avec vos paramètres"
    else
        echo "❌ Fichier de configuration introuvable"
        exit 1
    fi
fi

# Exécuter les migrations
echo "🗄️  Exécution des migrations..."
if [ -f "database/migrate_all.php" ]; then
    php database/migrate_all.php
else
    echo "⚠️  Script de migration introuvable, skip"
fi

# Vérifier les services
echo "🔍 Vérification des services..."

# MySQL
if command -v mysql &> /dev/null; then
    echo "✅ MySQL disponible"
else
    echo "⚠️  MySQL non disponible"
fi

# PHP extensions
echo "📦 Vérification des extensions PHP..."
php -m | grep -q pdo_mysql && echo "✅ PDO MySQL" || echo "⚠️  PDO MySQL manquant"
php -m | grep -q json && echo "✅ JSON" || echo "⚠️  JSON manquant"

# Backfill embeddings (optionnel)
read -p "Voulez-vous lancer le backfill des embeddings? (o/N): " -n 1 -r
echo
if [[ $REPLY =~ ^[Oo]$ ]]; then
    if [ -f "database/scripts/backfill_embeddings.php" ]; then
        echo "🔄 Lancement du backfill embeddings..."
        php database/scripts/backfill_embeddings.php --batch-size=50 --limit=100
    else
        echo "⚠️  Script de backfill introuvable"
    fi
fi

echo ""
echo "✅ Environnement de développement prêt!"
echo ""
echo "📝 Prochaines étapes:"
echo "   1. Vérifier backend/config/config.php"
echo "   2. Lancer le serveur PHP: php -S localhost:8000 -t backend/public"
echo "   3. Lancer le frontend: npm run dev"
echo ""

