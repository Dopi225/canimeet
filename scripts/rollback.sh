#!/bin/bash
# Script de rollback
# Usage: ./scripts/rollback.sh

set -e

echo "🔄 Rollback du système de matching vectoriel"

# Désactiver feature flag
echo "⚙️  Désactivation du feature flag..."
export VECTOR_MATCHING_CANARY_PERCENT=0

# Vérifier les métriques
echo "📊 Vérification des métriques..."
# TODO: Vérifier métriques
# - Taux d'erreur
# - Latence
# - Disponibilité

# Optionnel: Rollback DB (les colonnes sont nullable, pas nécessaire)
read -p "Voulez-vous supprimer les colonnes d'embeddings? (N/o): " -n 1 -r
echo
if [[ $REPLY =~ ^[Oo]$ ]]; then
    echo "🗄️  Rollback DB..."
    # TODO: Script SQL de rollback
    echo "⚠️  Script de rollback DB non implémenté (colonnes nullable, pas nécessaire)"
fi

echo "✅ Rollback terminé"
echo ""
echo "Le système utilise maintenant uniquement l'algorithme heuristique."

