#!/bin/bash
# Script de nettoyage des fichiers inutiles
# Supprime les fichiers d'audit, logs et fichiers obsolètes

echo "🧹 Nettoyage des fichiers inutiles..."

# Supprimer les fichiers d'audit obsolètes
echo "Suppression des fichiers d'audit..."
rm -f AUDIT_*.md
rm -f CORRECTIONS_*.md
rm -f FIX_*.md
rm -f PLAN_*.md
rm -f RESUME_*.md
rm -f SYNTHESE_*.md
rm -f TRANSFORMATION_*.md
rm -f AMELIORATIONS_*.md
rm -f CHANGEMENTS_*.md
rm -f ELIMINATION_*.md
rm -f IMPLEMENTATION_*.md
rm -f REFACTORISATION_*.md
rm -f VISION_*.md
rm -f HIERARCHIE_*.md
rm -f NORMALISATION_*.md
rm -f REGLES_*.md
rm -f DEMARRAGE_*.md
rm -f INTEGRATION_*.md
rm -f DIAGNOSTIC_*.md
rm -f CLEANUP_*.md
rm -f VERIFICATION_*.md
rm -f MONETISATION_*.md
rm -f STRIPE_*.md
rm -f TODO_*.md
rm -f GOD_MODE_*.md
rm -f CHECKLIST_*.md
rm -f EXECUTION_PLAN.md
rm -f audit_report.md

# Supprimer les fichiers HTML obsolètes
echo "Suppression des fichiers HTML obsolètes..."
rm -f *.html

# Supprimer les logs
echo "Suppression des logs..."
rm -f *.log

# Supprimer les fichiers PDF obsolètes (on garde seulement les nouveaux)
echo "Suppression des anciens PDFs..."
rm -f Spec_Technique_Complete_App_Rencontre_Animaux.pdf
rm -f SPECIFICATIONS_TECHNIQUES_CANIMEET.pdf

# Supprimer les fichiers de migration obsolètes (on garde le fichier complet)
echo "Nettoyage des migrations obsolètes..."
rm -f database/migration_*.sql

# Garder seulement les fichiers essentiels
echo "✅ Nettoyage terminé !"
echo "Fichiers conservés :"
echo "  - README.md"
echo "  - database/CANIMEET_DATABASE_COMPLETE_2025.sql"
echo "  - database/REINITIALISATION_COMPLETE.sql"
echo "  - docs/ (dossier documentation)"

