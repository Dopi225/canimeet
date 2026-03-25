import { useQuery } from '@tanstack/react-query'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import PremiumFeatureLock from '@/components/PremiumFeatureLock/PremiumFeatureLock'
import UpgradeModal from '@/components/Subscription/UpgradeModal'
import { userApi } from '@/services/api'
import { PHASE_1 } from '@/config/phase1'
import './PremiumPages.scss'

export default function PremiumStats() {
  const { isPremium, upgradeModal, setUpgradeModal } = useSubscriptionLimits()
  
  const { data, isLoading } = useQuery({
    queryKey: ['user-stats'],
    queryFn: () => userApi.getStats(),
    enabled: isPremium, // Seulement charger si premium
  })
  
  const stats = data?.data || {
    total_views: 0,
    total_likes_received: 0,
    total_likes_sent: 0,
    total_matches: 0,
    match_rate: 0,
  }

  return (
    <div className="premium-page">
      <div className="container">
        <h1>Statistiques avancées</h1>
        <p className="page-subtitle">
          Suis en detail tes performances : vues cumulees, likes, matches et taux de match.
          Les statistiques de base restent visibles dans « Mon profil ».
        </p>

        {PHASE_1 && (
          <div className="premium-info-banner">
            <div className="info-icon">Stats</div>
            <div className="info-content">
              <h3>Stats claires</h3>
              <p>On affiche l’essentiel (vues, likes, matches) pour t’aider a progresser simplement.</p>
            </div>
          </div>
        )}

        {!isPremium && (
          <div className="premium-info-banner">
            <div className="info-icon">Stats</div>
            <div className="info-content">
              <h3>Fonctionnalité Premium</h3>
              <p>Premium débloque une vue plus détaillée pour mieux comprendre ce qui fonctionne.</p>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="loading-state">Chargement...</div>
        ) : (
          <PremiumFeatureLock
            feature="stats"
            message="Premium permet de voir tes statistiques"
            showBlur={!isPremium}
          >
            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-icon">Vues</div>
                <div className="stat-value">{isPremium ? stats.total_views : '---'}</div>
                <div className="stat-label">Vues de profil</div>
              </div>

              <div className="stat-card">
                <div className="stat-icon">Likes</div>
                <div className="stat-value">{isPremium ? stats.total_likes_received : '---'}</div>
                <div className="stat-label">Likes reçus</div>
              </div>

              <div className="stat-card">
                <div className="stat-icon">Envoyes</div>
                <div className="stat-value">{isPremium ? stats.total_likes_sent : '---'}</div>
                <div className="stat-label">Likes envoyés</div>
              </div>

              <div className="stat-card">
                <div className="stat-icon">Matches</div>
                <div className="stat-value">{isPremium ? stats.total_matches : '---'}</div>
                <div className="stat-label">Matches</div>
              </div>

              <div className="stat-card stat-card-large">
                <div className="stat-icon">Taux</div>
                <div className="stat-value">{isPremium ? `${stats.match_rate || 0}%` : '---'}</div>
                <div className="stat-label">Taux de match</div>
              </div>
            </div>

            {isPremium && (
              <div className="stats-chart-placeholder">
                <p>Graphiques détaillés à venir</p>
              </div>
            )}
          </PremiumFeatureLock>
        )}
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

