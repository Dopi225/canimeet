# Script PowerShell de nettoyage des fichiers inutiles
# Supprime les fichiers d'audit, logs et fichiers obsolètes

Write-Host "🧹 Nettoyage des fichiers inutiles..." -ForegroundColor Yellow

# Liste des fichiers à supprimer
$filesToDelete = @(
    "AUDIT_*.md",
    "CORRECTIONS_*.md",
    "FIX_*.md",
    "PLAN_*.md",
    "RESUME_*.md",
    "SYNTHESE_*.md",
    "TRANSFORMATION_*.md",
    "AMELIORATIONS_*.md",
    "CHANGEMENTS_*.md",
    "ELIMINATION_*.md",
    "IMPLEMENTATION_*.md",
    "REFACTORISATION_*.md",
    "VISION_*.md",
    "HIERARCHIE_*.md",
    "NORMALISATION_*.md",
    "REGLES_*.md",
    "DEMARRAGE_*.md",
    "INTEGRATION_*.md",
    "DIAGNOSTIC_*.md",
    "CLEANUP_*.md",
    "VERIFICATION_*.md",
    "MONETISATION_*.md",
    "STRIPE_*.md",
    "TODO_*.md",
    "GOD_MODE_*.md",
    "CHECKLIST_*.md",
    "EXECUTION_PLAN.md",
    "audit_report.md",
    "*.html",
    "*.log",
    "Spec_Technique_Complete_App_Rencontre_Animaux.pdf",
    "SPECIFICATIONS_TECHNIQUES_CANIMEET.pdf"
)

# Fichiers à conserver
$filesToKeep = @(
    "README.md",
    "PRODUCTION_READY_SUMMARY.md",
    "README_VECTOR_MATCHING.md"
)

$deletedCount = 0
$keptCount = 0

foreach ($pattern in $filesToDelete) {
    $files = Get-ChildItem -File -Filter $pattern -ErrorAction SilentlyContinue
    foreach ($file in $files) {
        $shouldKeep = $false
        foreach ($keep in $filesToKeep) {
            if ($file.Name -eq $keep) {
                $shouldKeep = $true
                $keptCount++
                break
            }
        }
        if (-not $shouldKeep) {
            try {
                Remove-Item $file.FullName -Force
                Write-Host "  ✓ Supprimé: $($file.Name)" -ForegroundColor Green
                $deletedCount++
            } catch {
                Write-Host "  ✗ Erreur lors de la suppression de $($file.Name): $_" -ForegroundColor Red
            }
        }
    }
}

# Supprimer les migrations obsolètes (garder seulement le fichier complet)
$migrationFiles = Get-ChildItem -Path "database" -Filter "migration_*.sql" -ErrorAction SilentlyContinue
foreach ($file in $migrationFiles) {
    try {
        Remove-Item $file.FullName -Force
        Write-Host "  ✓ Supprimé: $($file.Name)" -ForegroundColor Green
        $deletedCount++
    } catch {
        Write-Host "  ✗ Erreur lors de la suppression de $($file.Name): $_" -ForegroundColor Red
    }
}

Write-Host "`n✅ Nettoyage terminé !" -ForegroundColor Green
Write-Host "  - Fichiers supprimés: $deletedCount" -ForegroundColor Cyan
Write-Host "  - Fichiers conservés: $keptCount" -ForegroundColor Cyan

