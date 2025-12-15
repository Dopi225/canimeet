import { useState } from 'react'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import PremiumFeatureLock from '@/components/PremiumFeatureLock/PremiumFeatureLock'
import UpgradeModal from '@/components/Subscription/UpgradeModal'
import './PremiumPages.scss'

export default function PremiumFilters() {
  const { isPremium, upgradeModal, setUpgradeModal } = useSubscriptionLimits()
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

  const handleFilterChange = (key, value) => {
    if (!isPremium) {
      setUpgradeModal({
        error: {
          message: 'Filtres avancés réservés aux Premium',
          upgrade_message: 'Passez Premium pour débloquer tous les filtres',
        },
        upgradeAction: 'upgrade_to_premium',
      })
      return
    }
    setFilters(prev => ({ ...prev, [key]: value }))
  }

  return (
    <div className="premium-page">
      <div className="container">
        <h1>Filtres Avancés</h1>
        <p className="page-subtitle">
          Affinez votre recherche avec des critères précis
        </p>

        {!isPremium && (
          <div className="premium-info-banner">
            <div className="info-icon">🔍</div>
            <div className="info-content">
              <h3>Fonctionnalité Premium</h3>
              <p>Passez Premium pour accéder à tous les filtres avancés et trouver le match parfait !</p>
            </div>
          </div>
        )}

        <div className="premium-filters-container">
          <div className="filters-grid">
            <div className="filter-group">
              <label>Âge minimum</label>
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
              <label>Âge maximum</label>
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
              <label>Race</label>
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
              <label>Taille</label>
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
              <label>Niveau d'énergie</label>
              <select
                value={filters.energy}
                onChange={(e) => handleFilterChange('energy', e.target.value)}
                disabled={!isPremium}
                className={!isPremium ? 'disabled' : ''}
              >
                <option value="">Tous</option>
                <option value="low">Calme</option>
                <option value="medium">Modéré</option>
                <option value="high">Énergique</option>
              </select>
              {!isPremium && (
                <span className="premium-tooltip">🔒 Premium</span>
              )}
            </div>

            <div className="filter-group">
              <label>Sociabilité</label>
              <select
                value={filters.sociability}
                onChange={(e) => handleFilterChange('sociability', e.target.value)}
                disabled={!isPremium}
                className={!isPremium ? 'disabled' : ''}
              >
                <option value="">Tous</option>
                <option value="very_social">Très sociable</option>
                <option value="social">Sociable</option>
                <option value="reserved">Réservé</option>
              </select>
              {!isPremium && (
                <span className="premium-tooltip">🔒 Premium</span>
              )}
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
              <p>Débloquez tous les filtres avec Premium</p>
              <button
                className="btn btn-primary"
                onClick={() => setUpgradeModal({
                  error: {
                    message: 'Filtres avancés réservés aux Premium',
                    upgrade_message: 'Passez Premium pour débloquer tous les filtres',
                  },
                  upgradeAction: 'upgrade_to_premium',
                })}
              >
                Passer Premium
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

