import { useEffect, useMemo, useState } from 'react'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import PremiumFeatureLock from '@/components/PremiumFeatureLock/PremiumFeatureLock'
import UpgradeModal from '@/components/Subscription/UpgradeModal'
import { useActivePetStore } from '@/store/activePetStore'
import {
  clearPremiumMatchingFilters,
  getPremiumMatchingFilters,
  hasActivePremiumFilters,
  normalizePremiumFilters,
  setPremiumMatchingFilters,
} from '@/lib/premiumMatchingFilters'
import './PremiumPages.scss'

export default function PremiumFilters() {
  const { isPremium, upgradeModal, setUpgradeModal } = useSubscriptionLimits()
  const { activePetId } = useActivePetStore()
  const [filters, setFilters] = useState({
    ageMin: '',
    ageMax: '', 
    breed: '',
    sterilized: false,
    vaccinated: false,
    dominant: false,
    size: '',
    energy: '',
    sociability: '',
  })

  // Charger les filtres persistés (par animal actif) si Premium.
  useEffect(() => {
    if (!isPremium) return
    const stored = getPremiumMatchingFilters(activePetId)
    if (!stored) return
    // Éviter un setState synchrone dans un effect (prévention cascading renders)
    setTimeout(() => {
      setFilters(normalizePremiumFilters(stored))
    }, 0)
  }, [activePetId, isPremium])

  const hasFilters = useMemo(() => hasActivePremiumFilters(filters), [filters])

  const handleFilterChange = (key, value) => {
    if (!isPremium) {
      setUpgradeModal({
        error: {
          message: 'Filtres avancés réservés aux Premium',
          upgrade_message: 'Premium permet d’affiner la recherche avec tous les filtres avancés.',
        },
        upgradeAction: 'upgrade_to_premium',
      })
      return
    }

    setFilters(prev => {
      const next = { ...prev, [key]: value }
      // Persist best-effort
      setPremiumMatchingFilters(activePetId, next)
      return next
    })
  }

  const handleReset = () => {
    if (!isPremium) return
    const empty = normalizePremiumFilters(null)
    setFilters(empty)
    clearPremiumMatchingFilters(activePetId)
  }

  return (
    <div className="premium-page">
      <div className="container">
        <h1>Filtres Avancés</h1>
        <p className="page-subtitle">
          Affinez votre recherche avec des critères précis. Ces filtres s’appliquent au matching.
        </p>

        {!isPremium && (
          <div className="premium-info-banner">
            <div className="info-icon">🔍</div>
            <div className="info-content">
              <h3>Fonctionnalité Premium</h3>
              <p>Premium ajoute des filtres avancés pour affiner la recherche plus rapidement.</p>
            </div>
          </div>
        )}

        {isPremium && (
          <div className="premium-info-banner">
            <div className="info-icon">✅</div>
            <div className="info-content">
              <h3>Filtres actifs</h3>
              <p>
                {hasFilters
                  ? 'Vos filtres sont enregistrés et appliqués au matching.'
                  : 'Aucun filtre actif pour le moment (matching non restreint).'}
              </p>
            </div>
          </div>
        )}

        <div className="premium-filters-container">
          <div className="filters-grid">
            <div className="filter-group">
              <label>Âge minimum (ans)</label>
              <input
                type="number"
                value={filters.ageMin}
                onChange={(e) => handleFilterChange('ageMin', e.target.value)}
                disabled={!isPremium}
                className={!isPremium ? 'disabled' : ''}
                placeholder="Ex: 1"
              />
              {!isPremium && (
                <span className="premium-tooltip">🔒 Premium</span>
              )}
            </div>

            <div className="filter-group">
              <label>Âge maximum (ans)</label>
              <input
                type="number"
                value={filters.ageMax}
                onChange={(e) => handleFilterChange('ageMax', e.target.value)}
                disabled={!isPremium}
                className={!isPremium ? 'disabled' : ''}
                placeholder="Ex: 10"
              />
              {!isPremium && (
                <span className="premium-tooltip">🔒 Premium</span>
              )}
            </div>

            <div className="filter-group">
              <label>Race (optionnel)</label>
              <input
                type="text"
                value={filters.breed}
                onChange={(e) => handleFilterChange('breed', e.target.value)}
                disabled={!isPremium}
                className={!isPremium ? 'disabled' : ''}
                placeholder="Ex: Labrador"
              />
              {!isPremium && (
                <span className="premium-tooltip">🔒 Premium</span>
              )}
            </div>

            <div className="filter-group">
              <label>Taille (optionnel)</label>
              <select
                value={filters.size}
                onChange={(e) => handleFilterChange('size', e.target.value)}
                disabled={!isPremium}
                className={!isPremium ? 'disabled' : ''}
              >
                <option value="">Toutes</option>
                <option value="small">Petite</option>
                <option value="medium">Moyenne</option>
                <option value="large">Grande</option>
              </select>
              {!isPremium && (
                <span className="premium-tooltip">🔒 Premium</span>
              )}
            </div>

            <div className="filter-group">
              <label>Niveau d'énergie (auto)</label>
              <select
                value={filters.energy}
                onChange={(e) => handleFilterChange('energy', e.target.value)}
                disabled={true}
                className="disabled"
              >
                <option value="">Tous</option>
                <option value="low">Calme</option>
                <option value="medium">Modéré</option>
                <option value="high">Énergique</option>
              </select>
              <span className="premium-tooltip">⏳ Selon les infos de profil</span>
            </div>

            <div className="filter-group">
              <label>Sociabilité (auto)</label>
              <select
                value={filters.sociability}
                onChange={(e) => handleFilterChange('sociability', e.target.value)}
                disabled={true}
                className="disabled"
              >
                <option value="">Tous</option>
                <option value="very_social">Très sociable</option>
                <option value="social">Sociable</option>
                <option value="reserved">Réservé</option>
              </select>
              <span className="premium-tooltip">⏳ Selon les infos de profil</span>
            </div>
          </div>

          <div className="filter-checkboxes">
            <label className={`checkbox-label ${!isPremium ? 'disabled' : ''}`}>
              <input
                type="checkbox"
                checked={filters.sterilized}
                onChange={(e) => handleFilterChange('sterilized', e.target.checked)}
                disabled={!isPremium}
              />
              <span>Stérilisé(e)</span>
              {!isPremium && <span className="premium-tooltip">🔒 Premium</span>}
            </label>

            <label className={`checkbox-label ${!isPremium ? 'disabled' : ''}`}>
              <input
                type="checkbox"
                checked={filters.vaccinated}
                onChange={(e) => handleFilterChange('vaccinated', e.target.checked)}
                disabled={!isPremium}
              />
              <span>Vacciné(e)</span>
              {!isPremium && <span className="premium-tooltip">🔒 Premium</span>}
            </label>

            <label className={`checkbox-label ${!isPremium ? 'disabled' : ''}`}>
              <input
                type="checkbox"
                checked={filters.dominant}
                onChange={(e) => handleFilterChange('dominant', e.target.checked)}
                disabled={!isPremium}
              />
              <span>Dominant(e)</span>
              {!isPremium && <span className="premium-tooltip">🔒 Premium</span>}
            </label>
          </div>

          {!isPremium && (
            <div className="premium-cta-section">
              <p>Premium permet d’activer l’ensemble des filtres avancés</p>
              <button
                className="btn btn-primary"
                onClick={() => setUpgradeModal({
                  error: {
                    message: 'Filtres avancés réservés aux Premium',
                    upgrade_message: 'Premium permet d’affiner la recherche avec tous les filtres avancés.',
                  },
                  upgradeAction: 'upgrade_to_premium',
                })}
              >
                Voir Premium
              </button>
            </div>
          )}

          {isPremium && hasFilters && (
            <div className="premium-cta-section">
              <p>Besoin de repartir de zéro ?</p>
              <button className="btn btn-outline" onClick={handleReset}>
                Réinitialiser les filtres
              </button>
            </div>
          )}
        </div>
      </div>
      
      <UpgradeModal
        isOpen={!!upgradeModal}
        onClose={() => setUpgradeModal(null)}
        error={upgradeModal?.error}
        upgradeAction={upgradeModal?.upgradeAction}
      />
    </div>
  )
}

