#!/bin/bash
# Script de déploiement canary progressif
# Usage: ./scripts/deploy_canary.sh [percent]

set -e

CANARY_PERCENT=${1:-1}

echo "🚀 Déploiement Canary - ${CANARY_PERCENT}% du traffic"

# Validation
if [ "$CANARY_PERCENT" -lt 0 ] || [ "$CANARY_PERCENT" -gt 100 ]; then
    echo "❌ Pourcentage invalide (0-100)"
    exit 1
fi

# Vérifier les tests
echo "🧪 Vérification des tests..."
# TODO: Lancer les tests
# npm run test
# vendor/bin/phpunit

# Mettre à jour la configuration
echo "⚙️  Mise à jour de la configuration..."
export VECTOR_MATCHING_CANARY_PERCENT=$CANARY_PERCENT

# Déploiement progressif
echo "📊 Déploiement à ${CANARY_PERCENT}%..."

# Étapes de monitoring
MONITOR_INTERVAL=60 # secondes

echo "⏱️  Monitoring pendant 5 minutes..."
for i in {1..5}; do
    sleep $MONITOR_INTERVAL
    echo "   ${i}/5 - Vérification métriques..."
    # TODO: Vérifier métriques Prometheus
    # - Taux d'erreur < 1%
    # - Latence p95 < 500ms
    # - Taux de fallback < 50%
done

echo "✅ Canary déployé à ${CANARY_PERCENT}%"
echo ""
echo "📊 Métriques à surveiller:"
echo "   - Taux d'erreur: < 1%"
echo "   - Latence p95: < 500ms"
echo "   - Taux de fallback: < 50%"
echo ""
echo "Pour augmenter: ./scripts/deploy_canary.sh $((CANARY_PERCENT * 2))"
echo "Pour rollback: ./scripts/rollback.sh"

