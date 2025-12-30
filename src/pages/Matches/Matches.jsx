import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { matchApi } from '@/services/api'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import VirtualizedList from '@/components/VirtualizedList/VirtualizedList'
import React, { useMemo } from 'react'
import { useInstantSync } from '@/hooks/useInstantSync'
import { usePageSync } from '@/hooks/usePageSync'
import './Matches.scss'
 
// Composant MatchCard mémorisé pour éviter les re-renders inutiles
const MatchCard = React.memo(({ match }) => (
  <Link
    to={`/chat/${match.id}`}
    className="match-card"
    state={{ matchId: match.id }}
  > 
    <div className="match-pets">
      <div className="pet-avatar">
        {getImageUrl(match.pet1_picture) ? (
          <LazyImage
            src={getImageUrl(match.pet1_picture)}
            alt={match.pet1_name}
            srcSet={`
              ${getImageUrl(match.pet1_picture)}?w=200 200w,
              ${getImageUrl(match.pet1_picture)}?w=400 400w,
              ${getImageUrl(match.pet1_picture)}?w=800 800w
            `}
            sizes="(max-width: 400px) 200px, (max-width: 800px) 400px, 800px"
            aspectRatio="1/1"
            placeholder="🐾"
          />
        ) : (
          <div className="avatar-placeholder">🐾</div>
        )}
      </div>
      <div className="match-heart">❤️</div>
      <div className="pet-avatar">
        {getImageUrl(match.pet2_picture) ? (
          <LazyImage
            src={getImageUrl(match.pet2_picture)}
            alt={match.pet2_name}
            srcSet={`
              ${getImageUrl(match.pet2_picture)}?w=200 200w,
              ${getImageUrl(match.pet2_picture)}?w=400 400w,
              ${getImageUrl(match.pet2_picture)}?w=800 800w
            `}
            sizes="(max-width: 400px) 200px, (max-width: 800px) 400px, 800px"
            aspectRatio="1/1"
            placeholder="🐾"
          />
        ) : (
          <div className="avatar-placeholder">🐾</div>
        )}
      </div>
    </div>
    <div className="match-info">
      <h3>{match.pet1_name} & {match.pet2_name}</h3>
      <p className="match-users">
        {match.user1_first_name} {match.user1_last_name} & {match.user2_first_name} {match.user2_last_name}
      </p>
      {match.compatibility_score && (
        <div className="compatibility-score">
          {match.compatibility_score}% de compatibilité
        </div>
      )}
    </div>
  </Link>
), (prevProps, nextProps) => {
  // Comparaison complète pour détecter tous les changements
  const prev = prevProps.match
  const next = nextProps.match
  return (
    prev.id === next.id &&
    prev.pet1_name === next.pet1_name &&
    prev.pet2_name === next.pet2_name &&
    prev.pet1_picture === next.pet1_picture &&
    prev.pet2_picture === next.pet2_picture &&
    prev.user1_first_name === next.user1_first_name &&
    prev.user1_last_name === next.user1_last_name &&
    prev.user2_first_name === next.user2_first_name &&
    prev.user2_last_name === next.user2_last_name &&
    prev.compatibility_score === next.compatibility_score
  )
})

MatchCard.displayName = 'MatchCard'

function Matches() {
  // 🔥 INSTANTANÉ : Synchronisation automatique avec le cache React Query
  useInstantSync()
  
  // 🔥 INSTANTANÉ : Écouter les changements dans le cache pour mise à jour immédiate
  usePageSync(['matches', 'conversations'])
  
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['matches'],
    queryFn: () => matchApi.getMatches(),
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true, // Refetch à la reconnexion (important)
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
    gcTime: 5 * 60 * 1000, // 5 minutes - augmenté pour meilleure performance
  })

  // Calculer la hauteur de la liste AVANT les early returns (règle des hooks)
  const listHeight = useMemo(() => {
    // Calculer la hauteur dynamique selon le viewport
    if (typeof window === 'undefined') return 600
    return Math.min(window.innerHeight - 200, 800)
  }, [])

  // 🔥 FEEDBACK INSTANTANÉ : État de chargement avec skeleton
  if (isLoading) { 
    return (
      <div className="matches-page">
        <div className="container">
          <div className="loading-state" style={{ textAlign: 'center', padding: '3rem 0' }}>
            <div className="spinner-large" style={{ margin: '0 auto' }}></div>
            <p style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#1F2937' }}>Chargement de vos matches...</p>
            <small style={{ opacity: 0.7, color: '#6B7280' }}>Cela ne prend que quelques instants</small>
          </div>
        </div>
      </div>
    )
  }

  // 🔥 FEEDBACK INSTANTANÉ : Gestion d'erreur avec retry
  if (error) {
    return (
      <div className="matches-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">⚠️</div>
            <h2>Erreur lors du chargement</h2>
            <p style={{ marginBottom: '1rem', color: '#6B7280' }}>
              {error.response?.data?.error || 'Impossible de charger les matchs'}
            </p>
            <div style={{ 
              marginBottom: '1.5rem', 
              padding: '0.75rem', 
              backgroundColor: '#f0f9ff', 
              borderRadius: '8px',
              border: '1px solid #bae6fd'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#0369a1', lineHeight: '1.5' }}>
                💡 <strong>Pas de panique !</strong> Vérifiez votre connexion internet et réessayez.
              </p>
            </div>
            <button 
              onClick={() => {
                // 🔥 FEEDBACK INSTANTANÉ : Retry avec feedback visuel
                if ('vibrate' in navigator) {
                  navigator.vibrate(30)
                }
                refetch()
              }}
              className="btn btn-primary"
              aria-label="Réessayer de charger les matches"
            >
              🔄 Réessayer
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Gérer la réponse paginée ou simple
  const matches = data?.data || (Array.isArray(data) ? data : [])

  // AUDIT 2025 : Virtualisation pour listes > 20 items
  const useVirtualization = matches.length > 20

  return (
    <div className="matches-page">
      <div className="container">
        <h1>Mes Matches</h1>

        {matches.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">💔</div>
            <h2>Pas encore de match</h2>
            <p>Chaque match vient d’un like mutuel. Une bonne description et 2–3 photos aident vraiment.</p>
            <p style={{ marginTop: '1rem', fontSize: '0.9rem', color: '#666', fontStyle: 'italic' }}>
              💡 Astuce : élargissez légèrement votre distance si vous voyez toujours la même sélection.
            </p>
            <Link to="/matching" className="btn btn-primary">
              Découvrir des profils
            </Link>
          </div>
        ) : useVirtualization ? (
          // AUDIT 2025 : Liste virtualisée pour performance
          <VirtualizedList
            items={matches}
            itemHeight={220}
            height={listHeight}
            renderItem={({ item: match, style }) => (
              <div style={style} className="match-card-wrapper">
                <MatchCard match={match} />
              </div>
            )}
          />
        ) : (
          <div className="matches-grid">
            {matches.map((match) => (
              <MatchCard key={match.id} match={match} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default React.memo(Matches)

