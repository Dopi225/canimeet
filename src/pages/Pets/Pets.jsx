import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState, useCallback, useRef } from 'react'
import { petApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'
import { useSetActiveDog } from '@/hooks/useSetActiveDog'
import { useInstantSync } from '@/hooks/useInstantSync'
import { usePageSync } from '@/hooks/usePageSync'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import UpgradeModal from '@/components/Subscription/UpgradeModal'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import ActivePetBadge from '@/components/ActivePetBadge/ActivePetBadge'
import ContextualHelp from '@/components/ContextualHelp/ContextualHelp'
import LightLoader from '@/components/LightLoader/LightLoader'
import Tooltip from '@/components/Tooltip/Tooltip'
import logger from '@/lib/logger.js'
import './Pets.scss'

export default function Pets() {
  const { user } = useAuthStore()
  const { setActivePet, clearActivePet, activePetId } = useActivePetStore()
  const setActiveMutation = useSetActiveDog() 
  const { limits, isPremium, upgradeModal, setUpgradeModal } = useSubscriptionLimits()
  
  // 🔥 INSTANTANÉ : Synchronisation automatique avec le cache React Query
  useInstantSync()
  
  // 🔥 INSTANTANÉ : Écouter les changements dans le cache pour mise à jour immédiate
  usePageSync(['pets'])
  
  // État local pour empêcher les clics multiples
  const [processingPetId, setProcessingPetId] = useState(null)

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: async () => {
      if (!user?.id) {
        // Ne pas throw pour éviter l'ErrorBoundary, retourner une erreur gérée
        logger.warn('User ID not available in Pets query')
        return { data: [], success: false }
      }
      const response = await petApi.getAll({ user_id: user.id })
      return response
    },
    enabled: !!user && !!user?.id,
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
    refetchInterval: false,
    gcTime: 2 * 60 * 1000,
  })

  const handleSetActive = useCallback((petId, isActive) => {
    // Protection renforcée contre les clics multiples et les race conditions
    if (setActiveMutation.isPending || processingPetId === petId || !petId) {
      return
    }
    
    // Désactiver immédiatement le bouton pour ce pet
    setProcessingPetId(petId)
    
    // Mettre à jour le store INSTANTANÉMENT avant l'appel API
    // Cela garantit que l'UI se met à jour immédiatement
    if (isActive) {
      const petsData = data?.data || []
      const activePet = petsData.find(p => p.id === petId)
      if (activePet) {
        // Mise à jour INSTANTANÉE du store (l'UI se met à jour immédiatement)
        // setActivePet normalisera automatiquement les données
        setActivePet(petId, activePet)
        // Enregistrer le pet activé et le timestamp pour éviter qu'il réapparaisse
        lastActivatedPetIdRef.current = petId
        lastActivationTimeRef.current = Date.now()
      } else {
        // Si le pet n'est pas dans les données, créer un objet minimal
        setActivePet(petId, { id: petId, is_matching_active: true })
        lastActivatedPetIdRef.current = petId
        lastActivationTimeRef.current = Date.now()
      }
    } else {
      clearActivePet()
      lastActivatedPetIdRef.current = null
      lastActivationTimeRef.current = 0
    }
    
    // HOTFIX 2025-12-11: Désactiver le bouton pendant 200-500ms pour éviter les double-clics
    // Lancer la mutation (qui fera aussi une mise à jour optimiste)
    setActiveMutation.mutate(
      { petId, isActive },
      {
        onSettled: () => {
          // HOTFIX: Réactiver le bouton après 300ms (entre 200-500ms) pour éviter les race conditions
          setTimeout(() => {
            setProcessingPetId(null)
          }, 300) // 300ms = compromis entre réactivité et protection contre double-clics
        }
      }
    )
  }, [setActiveMutation, processingPetId, data?.data, setActivePet, clearActivePet])

  // Ref pour suivre le dernier pet activé pour éviter qu'il réapparaisse
  const lastActivatedPetIdRef = useRef(null)
  const lastActivationTimeRef = useRef(0)
  
  // Synchroniser le store avec les données React Query au chargement
  // MAIS ne pas écraser si on vient de faire une mise à jour optimiste
  useEffect(() => {
    // Ne pas synchroniser si une mutation est en cours (pour éviter d'écraser la mise à jour optimiste)
    if (setActiveMutation.isPending || processingPetId) {
      return
    }
    
    // Ne pas synchroniser si on vient de faire une activation récente (dans les 3 dernières secondes)
    // Cela évite qu'un refetch remette l'ancien chien actif (augmenté à 3s pour plus de sécurité)
    const timeSinceLastActivation = Date.now() - lastActivationTimeRef.current
    if (timeSinceLastActivation < 3000 && lastActivatedPetIdRef.current === activePetId) {
      return
    }
    
    if (data?.data && Array.isArray(data.data) && data.data.length > 0) {
      const activePet = data.data.find(pet => pet.is_matching_active === true)
      if (activePet) {
        // Ne mettre à jour que si le store n'a pas déjà ce pet comme actif
        // ET que ce n'est pas le pet qu'on vient d'activer récemment
        if (activePetId !== activePet.id && activePet.id !== lastActivatedPetIdRef.current) {
          setActivePet(activePet.id, activePet)
          // Mettre à jour les refs pour éviter les conflits futurs (après setActivePet)
          setTimeout(() => {
            lastActivatedPetIdRef.current = activePet.id
            lastActivationTimeRef.current = Date.now()
          }, 0)
        }
      } else if (activePetId && !data.data.find(p => p.id === activePetId)) {
        // Si le chien actif du store n'existe plus dans les données, le réinitialiser
        // SAUF si c'est celui qu'on vient d'activer récemment
        if (activePetId !== lastActivatedPetIdRef.current || timeSinceLastActivation > 3000) {
          clearActivePet()
          requestAnimationFrame(() => {
            lastActivatedPetIdRef.current = null
            lastActivationTimeRef.current = 0
          })
        }
      }
    }
  }, [data, setActivePet, clearActivePet, activePetId, setActiveMutation.isPending, processingPetId])

  // 🔥 OPTIMISATION : Utiliser le store pour l'affichage INSTANTANÉ du chien actif
  // Le store est mis à jour immédiatement dans handleSetActive, donc l'UI est instantanée
  // IMPORTANT : Ce hook doit être appelé AVANT les early returns
  const pets = useMemo(() => {
    const petsData = data?.data || []
    if (!Array.isArray(petsData) || petsData.length === 0) return []
    
    // Priorité absolue au store pour mise à jour INSTANTANÉE
    // Le store est mis à jour AVANT l'appel API dans handleSetActive
    // CRITIQUE : Utiliser activePetId du store pour forcer la mise à jour immédiate
    if (activePetId) {
      return petsData.map(pet => {
        // Si c'est le chien actif du store, forcer is_matching_active à true INSTANTANÉMENT
        // Cela garantit que l'UI se met à jour immédiatement même si le cache React Query n'est pas encore à jour
        if (pet.id === activePetId) {
          return { ...pet, is_matching_active: true }
        }
        // Sinon, s'assurer que les autres ne sont pas actifs
        // Si un autre pet avait is_matching_active dans les données, on le désactive
        return { ...pet, is_matching_active: false }
      })
    }
    
    // Si pas de chien actif dans le store, utiliser les données du cache
    // Mais s'assurer qu'un seul pet est actif (au cas où)
    const activePets = petsData.filter(pet => pet.is_matching_active === true)
    if (activePets.length > 1) {
      // Si plusieurs pets sont actifs, ne garder que le premier
      return petsData.map((pet) => {
        if (pet.id === activePets[0].id) {
          return { ...pet, is_matching_active: true }
        }
        return { ...pet, is_matching_active: false }
      })
    }
    
    return petsData
  }, [data?.data, activePetId])

  // 🔥 FEEDBACK INSTANTANÉ : État de chargement avec skeleton
  if (isLoading) {
    return (
      <div className="pets-page">
        <div className="container">
          <div className="loading-state" style={{ textAlign: 'center', padding: '3rem 0' }}>
            <div className="spinner-large" style={{ margin: '0 auto' }}></div>
            <p style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#1F2937' }}>Chargement de vos animaux...</p>
            <small style={{ opacity: 0.7, color: '#6B7280' }}>Cela ne prend que quelques instants</small>
          </div>
        </div>
      </div>
    )
  }

  // 🔥 FEEDBACK INSTANTANÉ : Gestion d'erreur avec retry
  if (error && !data?.data) {
    logger.error('Erreur lors du chargement des animaux:', error)
    return (
      <div className="pets-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">⚠️</div>
            <h2>Erreur lors du chargement</h2>
            <p style={{ marginBottom: '1rem', color: '#6B7280' }}>
              {error.response?.data?.error || error.message || 'Impossible de charger vos animaux'}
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
              aria-label="Réessayer de charger les animaux"
            >
              🔄 Réessayer
            </button>
          </div>
        </div>
      </div>
    )
  }

  // 🔥 LIMITE D'ANIMAUX : utiliser les limites backend plutôt qu'un nombre en dur
  const currentPetsLimit = limits?.limits?.pets_per_account ?? 2
  const premiumPetsLimit = limits?.plans?.premium?.pets_per_account ?? 4
  const hasMaxPets = pets.length >= currentPetsLimit
  
  // Helper: évaluer rapidement si un profil animal est "prêt" (UX uniquement)
  const getPetReadiness = (pet) => {
    const hasPhoto = !!getImageUrl(pet?.profile_picture_url)
    const hasDescription = !!(pet?.description && String(pet.description).trim().length >= 20)
    const hasPreferences = !!(pet?.preferences || pet?.preferred_type || pet?.preferred_size || pet?.preferred_gender) // fallback souple
    const isActiveForMatching = !!pet?.is_matching_active
    const score = [hasPhoto, hasDescription, hasPreferences, isActiveForMatching].filter(Boolean).length
    return { hasPhoto, hasDescription, hasPreferences, isActiveForMatching, score }
  }

  return (
    <div className="pets-page">
      <div className="container">
        <div className="pets-header">
          <h1>Mes Animaux</h1>
          <p className="pets-subtitle">
            Gérez les profils de vos animaux et choisissez celui qui sera actif pour le matching.
            Un seul animal peut être actif à la fois pour des rencontres plus claires.
          </p>
          
          {/* 🎨 UX POLISH : Afficher le chien actif en haut de la page */}
          {activePetId && pets.length > 0 && (
            <div className="pets-active-pet-display">
              <ActivePetBadge 
                variant="banner" 
                showLabel={true}
                showGender={true}
                showAge={true}
                showActiveBadge={true}
              />
            </div>
          )}
          
          {/* 🎨 UX POLISH : Encadré d'aide contextuel pour guider l'utilisateur */}
          {pets.length > 0 && !activePetId && (
            <ContextualHelp
              title="Chien actif requis"
              content="Pour utiliser le matching et la carte, vous devez d'abord activer un chien. Cliquez sur 'Activer' sous le chien de votre choix."
              icon="💡"
              variant="info"
              dismissible={true}
            />
          )}
          
          {hasMaxPets ? (
            <div
              className="pets-limit-message"
              title={`Limite de ${currentPetsLimit} ${currentPetsLimit > 1 ? 'animaux' : 'animal'} atteinte`}
            >
              <span className="limit-icon">⚠️</span>
              <span className="limit-text">
                Limite de {currentPetsLimit} {currentPetsLimit > 1 ? 'animaux' : 'animal'} atteinte
              </span>
            </div>
          ) : (
            <Link to="/pets/new" className="btn btn-primary">
              + Ajouter un animal
            </Link>
          )}
        </div>

        {pets.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">🐾</div>
            <h2>Aucun animal enregistré</h2>
            <p>Commencez par créer un profil pour votre animal</p>
            <Link to="/pets/new" className="btn btn-primary">
              Créer un profil
            </Link>
          </div>
        ) : hasMaxPets ? (
          <div className="pets-limit-info">
            {!isPremium && limits && (
              <div style={{
                background: '#fff3cd',
                border: '1px solid #ffc107',
                borderRadius: '8px',
                padding: '1rem',
                marginBottom: '1rem',
                textAlign: 'center'
              }}>
                <p style={{ margin: '0 0 0.5rem 0', fontWeight: 600, color: '#856404' }}>
                  Limite de {currentPetsLimit} {currentPetsLimit > 1 ? 'animaux' : 'animal'} atteinte.
                </p>
                <p style={{ margin: '0 0 1rem 0', color: '#856404' }}>
                  Premium permet de gérer jusqu'à {premiumPetsLimit} animaux.
                </p>
                <Link to="/subscription" className="btn btn-primary">
                  Découvrir Premium
                </Link>
              </div>
            )}
            <div className="limit-info-icon">ℹ️</div>
            <p className="limit-info-text">
              Vous avez atteint la limite de{' '}
              <strong>
                {currentPetsLimit} {currentPetsLimit > 1 ? 'animaux' : 'animal'}
              </strong>. 
              Supprimez un animal existant pour en ajouter un nouveau.
            </p>
          </div>
        ) : null}
        
        {pets.length > 0 && (
          <div className="pets-grid">
            {pets.map((pet) => (
              <div key={pet.id} className="pet-card">
                {(() => {
                  const readiness = getPetReadiness(pet)
                  const readyLabel = readiness.score >= 3 ? 'Prêt' : 'À compléter'
                  return (
                    <>
                      <Link to={`/pets/${pet.id}`} className="pet-card-link">
                        <div className="pet-image">
                          {getImageUrl(pet.profile_picture_url) ? (
                            <LazyImage src={getImageUrl(pet.profile_picture_url)} alt={pet.name} placeholder="🐾" />
                          ) : (
                            <div className="pet-placeholder">🐾</div>
                          )}
                          {pet.is_matching_active && (
                            <div className="active-badge" title="Animal actif pour le matching">
                              ⭐ Actif
                            </div>
                          )}
                        </div>
                        <div className="pet-info">
                          <h3>{pet.name}</h3>
                          <p className="pet-type">{pet.type} - {pet.breed || 'Race non spécifiée'}</p>
                          <p className="pet-age">{pet.age || 'Âge non spécifié'}</p>
                          
                          <div className="pet-readiness">
                            <span className={`pet-readiness-badge ${readiness.score >= 3 ? 'ok' : 'todo'}`}>
                              {readiness.score >= 3 ? '✅' : '📝'} {readyLabel} ({readiness.score}/4)
                            </span>
                            <div className="pet-readiness-items">
                              <span className={readiness.hasPhoto ? 'ok' : 'todo'}>📷 Photo</span>
                              <span className={readiness.hasDescription ? 'ok' : 'todo'}>✍️ Description</span>
                              <span className={readiness.hasPreferences ? 'ok' : 'todo'}>🎯 Préférences</span>
                              <span className={readiness.isActiveForMatching ? 'ok' : 'todo'}>⭐ Actif</span>
                            </div>
                          </div>
                        </div>
                      </Link>

                      <div className="pet-actions">
                        <div className="pet-actions-row">
                          <Tooltip 
                            content={pet.is_matching_active 
                              ? 'Ce chien est actif pour le matching. Désactivez-le pour activer un autre chien.' 
                              : 'Activer ce chien pour le matching. Un seul chien peut être actif à la fois.'}
                            position="top"
                          >
                            <button
                              className={`btn btn-sm ${pet.is_matching_active ? 'btn-primary' : 'btn-outline'} ${processingPetId === pet.id ? 'active-pet-change' : ''}`}
                              onClick={() => handleSetActive(pet.id, !pet.is_matching_active)}
                              disabled={setActiveMutation.isPending || processingPetId === pet.id}
                              title={pet.is_matching_active ? 'Désactiver pour le matching' : 'Activer pour le matching'}
                            >
                              {(setActiveMutation.isPending && processingPetId === pet.id) ? (
                                <>
                                  <LightLoader size="small" variant="inline" />
                                  <span>Chargement...</span>
                                </>
                              ) : (
                                pet.is_matching_active ? '⭐ Actif' : 'Activer'
                              )}
                            </button>
                          </Tooltip>

                          {!readiness.hasPhoto && (
                            <Link to={`/pets/${pet.id}`} className="btn btn-sm btn-ghost" title="Ajouter une photo">
                              Ajouter photo
                            </Link>
                          )}
                          {!readiness.hasPreferences && (
                            <Link to={`/pets/${pet.id}/preferences`} className="btn btn-sm btn-ghost" title="Ajuster les préférences">
                              Préférences
                            </Link>
                          )}
                          {!readiness.hasDescription && (
                            <Link to={`/pets/${pet.id}/edit`} className="btn btn-sm btn-ghost" title="Compléter la description">
                              Description
                            </Link>
                          )}
                        </div>
                      </div>
                    </>
                  )
                })()}
              </div>
            ))}
          </div>
        )}
      </div>
      
      {/* Modal d'upgrade */}
      <UpgradeModal
        isOpen={!!upgradeModal}
        onClose={() => setUpgradeModal(null)}
        error={upgradeModal?.error}
        upgradeAction={upgradeModal?.upgradeAction}
      />
    </div>
  )
}

