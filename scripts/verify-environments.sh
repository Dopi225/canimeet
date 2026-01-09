#!/bin/bash
# Script de vérification de la séparation des environnements
# Vérifie que local et production sont bien séparés

set -e

echo "🔍 Vérification de la séparation des environnements"
echo ""

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

ERRORS=0
WARNINGS=0

# Vérifier que .env.dev existe (pour local)
ENV_DEV="$PROJECT_ROOT/backend/config/.env.dev"
if [ -f "$ENV_DEV" ]; then
    echo "✅ .env.dev trouvé : $ENV_DEV"
    
    # Vérifier qu'il contient APP_ENV=development
    if grep -q "APP_ENV=development" "$ENV_DEV"; then
        echo "   ✅ APP_ENV=development configuré"
    else
        echo "   ❌ APP_ENV n'est pas 'development'"
        ((ERRORS++))
    fi
else
    echo "⚠️  .env.dev non trouvé (normal si pas encore créé)"
    ((WARNINGS++))
fi

# Vérifier que .env n'est pas commité dans Git
if git ls-files --error-unmatch "$PROJECT_ROOT/.env" "$PROJECT_ROOT/backend/.env" "$PROJECT_ROOT/backend/config/.env" 2>/dev/null; then
    echo "❌ .env est dans Git (ne devrait pas l'être)"
    ((ERRORS++))
else
    echo "✅ .env n'est pas dans Git"
fi

# Vérifier que .env.dev n'est pas commité dans Git
if git ls-files --error-unmatch "$PROJECT_ROOT/.env.dev" "$PROJECT_ROOT/backend/.env.dev" "$PROJECT_ROOT/backend/config/.env.dev" 2>/dev/null; then
    echo "❌ .env.dev est dans Git (ne devrait pas l'être)"
    ((ERRORS++))
else
    echo "✅ .env.dev n'est pas dans Git"
fi

# Vérifier .gitignore
GITIGNORE="$PROJECT_ROOT/.gitignore"
if [ -f "$GITIGNORE" ]; then
    if grep -q "\.env" "$GITIGNORE" && grep -q "\.env\.dev" "$GITIGNORE"; then
        echo "✅ .gitignore protège .env et .env.dev"
    else
        echo "⚠️  .gitignore ne protège pas tous les fichiers .env"
        ((WARNINGS++))
    fi
else
    echo "❌ .gitignore introuvable"
    ((ERRORS++))
fi

# Vérifier load_env.php
LOAD_ENV="$PROJECT_ROOT/backend/config/load_env.php"
if [ -f "$LOAD_ENV" ]; then
    if grep -q "\.env\.dev" "$LOAD_ENV"; then
        echo "✅ load_env.php gère .env.dev"
    else
        echo "❌ load_env.php ne gère pas .env.dev"
        ((ERRORS++))
    fi
else
    echo "❌ load_env.php introuvable"
    ((ERRORS++))
fi

# Résumé
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
if [ $ERRORS -eq 0 ] && [ $WARNINGS -eq 0 ]; then
    echo "✅ Tout est correct !"
    exit 0
elif [ $ERRORS -eq 0 ]; then
    echo "⚠️  $WARNINGS avertissement(s)"
    exit 0
else
    echo "❌ $ERRORS erreur(s), $WARNINGS avertissement(s)"
    exit 1
fi

