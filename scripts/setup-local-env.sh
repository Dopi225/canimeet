#!/bin/bash
# Script de configuration de l'environnement local
# Crée le fichier .env.dev à partir du template

set -e

echo "🔧 Configuration de l'environnement LOCAL (Développement)"
echo ""

# Déterminer le répertoire du script
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
ENV_DEV_TEMPLATE="$PROJECT_ROOT/ENV_DEV_EXAMPLE.md"
ENV_DEV_FILE="$PROJECT_ROOT/backend/config/.env.dev"

# Vérifier si le template existe
if [ ! -f "$ENV_DEV_TEMPLATE" ]; then
    echo "❌ Erreur : Template $ENV_DEV_TEMPLATE introuvable"
    exit 1
fi

# Vérifier si .env.dev existe déjà
if [ -f "$ENV_DEV_FILE" ]; then
    echo "⚠️  Le fichier $ENV_DEV_FILE existe déjà"
    read -p "Voulez-vous le remplacer ? (o/N) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Oo]$ ]]; then
        echo "❌ Annulé"
        exit 0
    fi
    rm "$ENV_DEV_FILE"
fi

# Extraire le contenu du template (entre les ```bash)
echo "📋 Extraction du template..."
TEMPLATE_CONTENT=$(sed -n '/^```bash$/,/^```$/p' "$ENV_DEV_TEMPLATE" | sed '1d;$d')

# Créer le répertoire si nécessaire
mkdir -p "$(dirname "$ENV_DEV_FILE")"

# Écrire le fichier .env.dev
echo "$TEMPLATE_CONTENT" > "$ENV_DEV_FILE"

echo "✅ Fichier créé : $ENV_DEV_FILE"
echo ""
echo "📝 Prochaines étapes :"
echo "   1. Éditez $ENV_DEV_FILE avec vos valeurs locales"
echo "   2. Configurez votre base de données locale (XAMPP)"
echo "   3. Testez avec : php backend/public/check-env.php"
echo ""

