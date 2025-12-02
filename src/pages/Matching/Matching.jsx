import { useState, useMemo, useCallback, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { matchApi, likeApi, petApi, locationApi, userApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { getImageUrl } from '@/lib/imageUtils'
import LegalDisclaimer from '@/components/LegalDisclaimer/LegalDisclaimer'
import LazyImage from '@/components/LazyImage/LazyImage'
import toast from 'react-hot-toast'
import './Matching.scss'

export default function Matching() {
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const [currentIndex, setCurrentIndex] = useState(0)
  const queryClient = useQueryClient()

  const [cityFilter, setCityFilter] = useState(null)
  const [distanceFilter, setDistanceFilter] = useState(null)
  const [lightboxImage, setLightboxImage] = useState(null)

  const {
    data: potentialData,
    isLoading: isLoadingMatches,
    error: matchesError,
    refetch,
  } = useQuery({
    queryKey: ['potential-matches', cityFilter, distanceFilter],
    queryFn: () => matchApi.getPotentialMatches({ 
      limit: 10,
      city: cityFilter || undefined,
      max_distance: distanceFilter || undefined,
    }),
    staleTime: 30000, // Considérer comme frais pendant 30s (évite les requêtes inutiles)
    cacheTime: 300000, // Garder en cache 5 minutes
    refetchOnWindowFocus: false, // Ne pas refetch automatiquement au focus
  })

  const { data: myPetsData, isLoading: isLoadingPets } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user?.id,
    staleTime: 60000, // Considérer comme frais pendant 1 minute
    cacheTime: 300000, // Garder en cache 5 minutes
    refetchOnWindowFocus: false,
  })

  const { data: locationData, isLoading: isLoadingLocation } = useQuery({
    queryKey: ['location'],
    queryFn: () => locationApi.getLocation(),
    staleTime: 300000, // Considérer comme frais pendant 5 minutes (localisation change peu)
    cacheTime: 600000, // Garder en cache 10 minutes
    refetchOnWindowFocus: false,
  })

  const { data: settingsData, isLoading: isLoadingSettings } = useQuery({
    queryKey: ['user-settings'],
    queryFn: () => userApi.getSettings(),
    enabled: !!user,
    staleTime: 300000, // Considérer comme frais pendant 5 minutes
    cacheTime: 600000, // Garder en cache 10 minutes
    refetchOnWindowFocus: false,
  })

  // Initialiser le filtre de distance avec les paramètres utilisateur
  useEffect(() => {
    if (settingsData?.data?.max_distance && !distanceFilter) {
      setDistanceFilter(settingsData.data.max_distance)
    }
  }, [settingsData, distanceFilter])

  const likeMutation = useMutation({
    mutationFn: async (data) => {
      try {
        return await likeApi.like(data)
      } catch (error) {
        // Si erreur offline, mettre en queue
        if (error.isOffline || !navigator.onLine) {
          const { queueOfflineAction } = await import('@/lib/offlineQueue')
          queueOfflineAction({
            type: 'LIKE',
            data
          })
          // Retourner une réponse simulée pour l'UI optimiste
          return {
            success: true,
            data: {
              action: data.is_liked ? 'like' : 'pass',
              is_queued: true
            }
          }
        }
        throw error
      }
    },
    onMutate: async () => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['potential-matches'] });
      await queryClient.cancelQueries({ queryKey: ['conversations'] });
      await queryClient.cancelQueries({ queryKey: ['matches'] });
      
      // Snapshot de la valeur précédente
      const previousMatches = queryClient.getQueryData(['potential-matches']);
      
      // Mise à jour optimiste : retirer le profil actuel
      const currentPetId = currentPet?.id;
      if (currentPetId) {
        queryClient.setQueryData(['potential-matches'], (oldData) => {
          if (!oldData) return oldData;
          
          // Gérer la structure avec métadonnées
          const petsList = oldData.data?.data || oldData.data || [];
          const filteredPets = petsList.filter(pet => pet.id !== currentPetId);
          
          // Reconstruire la structure correcte
          if (oldData.data?.data) {
            // Structure avec métadonnées imbriquées
            return {
              ...oldData,
              data: {
                data: filteredPets,
                metadata: oldData.data.metadata || { total_found: filteredPets.length }
              }
            }
          } else {
            // Structure simple
            return {
              ...oldData,
              data: filteredPets,
              metadata: oldData.metadata || { total_found: filteredPets.length }
            }
          }
        });
        
        // Passer au profil suivant IMMÉDIATEMENT
        if (currentIndex < pets.length - 1) {
          setCurrentIndex(currentIndex + 1);
        } else if (pets.length > 1) {
          setCurrentIndex(0);
        }
      }
      
      return { previousMatches };
    },
    onSuccess: (response) => {
      if (response.success && response.data) {
        const data = response.data
        
        // Gérer les matches
        if (data.match) {
          toast.success('🎉 Match ! Vous pouvez maintenant discuter', {
            duration: 5000,
            icon: '❤️',
          })
          
          // CRITIQUE : Forcer le refetch immédiat des conversations et matches
          queryClient.invalidateQueries({ queryKey: ['conversations'] })
          queryClient.invalidateQueries({ queryKey: ['matches'] })
          
          // Refetch immédiat pour voir la conversation tout de suite
          queryClient.refetchQueries({ queryKey: ['conversations'] })
          queryClient.refetchQueries({ queryKey: ['matches'] })
          
          // Navigation automatique vers la conversation si conversation_id disponible
          if (data.conversation_id) {
            // Petit délai pour laisser le temps au refetch de se terminer
            setTimeout(() => {
              navigate(`/chat/${data.conversation_id}`)
            }, 500)
          }
        } else {
          toast.success(data.action === 'like' ? 'Like enregistré' : 'Pass enregistré', {
            duration: 2000,
          })
        }

        // Mise à jour immédiate : utiliser le prochain profil renvoyé par le backend
        // CRITIQUE : Capturer l'ID AVANT toute mise à jour du cache
        const currentPetId = currentPet?.id
        
        // CRITIQUE : Vérifier si le next_profile n'est pas le même que l'animal actuel
        // Si c'est le cas, on passe au suivant dans la liste locale au lieu d'utiliser next_profile
        if (data.next_profile && data.next_profile.id === currentPetId) {
          // Le backend a renvoyé le même animal, passer au suivant dans la liste locale
          const petsList = potentialData?.data?.data || potentialData?.data || []
          const filteredPets = petsList.filter(pet => pet.id !== currentPetId)
          
          if (filteredPets.length > 0) {
            // Il reste des animaux dans la liste, passer au suivant
            queryClient.setQueryData(['potential-matches'], (oldData) => {
              if (!oldData) return oldData
              
              const currentPetsList = oldData.data?.data || oldData.data || []
              const updatedPets = currentPetsList.filter(pet => pet.id !== currentPetId)
              
              if (oldData.data?.data) {
                return {
                  ...oldData,
                  data: {
                    data: updatedPets,
                    metadata: oldData.data.metadata || { total_found: updatedPets.length }
                  }
                }
              } else {
                return {
                  ...oldData,
                  data: updatedPets,
                  metadata: oldData.metadata || { total_found: updatedPets.length }
                }
              }
            })
            setCurrentIndex(0)
          } else {
            // Plus d'animaux dans la liste, forcer un refetch
            refetch().then(() => {
              setCurrentIndex(0)
            }).catch(() => {})
          }
          
          // Invalider le cache pour forcer un refresh en arrière-plan
          queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
        } else if (data.next_profile) {
          // Mettre à jour le state local avec le nouveau profil IMMÉDIATEMENT
          queryClient.setQueryData(['potential-matches'], (oldData) => {
            if (!oldData) {
              // Si pas de données, créer une nouvelle structure
              return { 
                data: [data.next_profile],
                metadata: { total_found: 1 }
              }
            }
            
            // Gérer la structure avec métadonnées
            // La structure est : { data: { data: [...], metadata: {...} } } ou { data: [...] }
            const petsList = oldData.data?.data || oldData.data || []
            
            // Retirer le profil actuel de la liste et ajouter le nouveau au début
            const filteredPets = petsList.filter(pet => pet.id !== currentPetId)
            
            // Vérifier que le nouveau profil n'est pas déjà dans la liste
            const exists = filteredPets.some(pet => pet.id === data.next_profile.id)
            const newPets = exists ? filteredPets : [data.next_profile, ...filteredPets]
            
            // Reconstruire la structure correcte
            if (oldData.data?.data) {
              // Structure avec métadonnées imbriquées
              return {
                ...oldData,
                data: {
                  data: newPets,
                  metadata: oldData.data.metadata || { total_found: newPets.length }
                }
              }
            } else {
              // Structure simple
              return {
                ...oldData,
                data: newPets,
                metadata: oldData.metadata || { total_found: newPets.length }
              }
            }
          })
          
          // Réinitialiser l'index pour afficher le nouveau profil IMMÉDIATEMENT
          setCurrentIndex(0)
          
          // Invalider le cache pour forcer un refresh en arrière-plan
          queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
        } else if (data.empty || !data.has_more) {
          // Plus de profils disponibles - retirer le profil actuel
          queryClient.setQueryData(['potential-matches'], (oldData) => {
            if (!oldData) return { data: { data: [], metadata: { total_found: 0 } } }
            
            // Gérer la structure avec métadonnées
            const petsList = oldData.data?.data || oldData.data || [];
            const filteredPets = petsList.filter(pet => pet.id !== currentPetId);
            
            // Reconstruire la structure correcte
            if (oldData.data?.data) {
              return {
                ...oldData,
                data: {
                  data: filteredPets,
                  metadata: oldData.data.metadata || { total_found: filteredPets.length }
                }
              }
            } else {
              return {
                ...oldData,
                data: filteredPets,
                metadata: oldData.metadata || { total_found: filteredPets.length }
              }
            }
          })
          
          // Vérifier s'il reste des profils après suppression
          const updatedData = queryClient.getQueryData(['potential-matches'])
          const remainingPets = updatedData?.data?.data || updatedData?.data || []
          
          if (remainingPets.length > 0) {
            // Il reste des profils, passer au suivant (index 0 car on a retiré le premier)
            setCurrentIndex(0)
          } else {
            // Plus de profils, forcer un refetch pour vérifier s'il y en a de nouveaux
            refetch().then(() => {
              setCurrentIndex(0)
            }).catch(() => {
              // En cas d'erreur, on reste sur le dernier index
            })
          }
        } else {
          // Fallback : retirer l'animal actuel et passer au suivant dans la liste locale
          queryClient.setQueryData(['potential-matches'], (oldData) => {
            if (!oldData) return oldData
            
            const petsList = oldData.data?.data || oldData.data || []
            const filteredPets = petsList.filter(pet => pet.id !== currentPetId)
            
            if (oldData.data?.data) {
              return {
                ...oldData,
                data: {
                  data: filteredPets,
                  metadata: oldData.data.metadata || { total_found: filteredPets.length }
                }
              }
            } else {
              return {
                ...oldData,
                data: filteredPets,
                metadata: oldData.metadata || { total_found: filteredPets.length }
              }
            }
          })
          
          // Vérifier s'il reste des profils après suppression
          const updatedData = queryClient.getQueryData(['potential-matches'])
          const remainingPets = updatedData?.data?.data || updatedData?.data || []
          
          if (remainingPets.length > 0) {
            // Il reste des profils, passer au suivant (index 0 car on a retiré le premier)
            setCurrentIndex(0)
          } else {
            // Plus de profils, forcer un refetch
            refetch().then(() => {
              setCurrentIndex(0)
            }).catch(() => {})
          }
          
          // Invalider le cache pour forcer un refresh en arrière-plan
          queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
        }
      }
    },
    onError: (error, variables, context) => {
      // Si erreur offline, ne pas restaurer (l'action est en queue)
      if (error.isOffline) {
        toast.success('Action mise en queue. Elle sera synchronisée dès que la connexion reviendra.', {
          icon: '📤',
          duration: 3000
        })
        return
      }
      
      // Restaurer la valeur précédente en cas d'erreur
      if (context?.previousMatches) {
        queryClient.setQueryData(['potential-matches'], context.previousMatches);
        // Revenir au profil précédent
        if (currentIndex > 0) {
          setCurrentIndex(currentIndex - 1);
        }
      }
      
      // Gérer spécifiquement les erreurs 429 (Too Many Requests)
      if (error.response?.status === 429) {
        const retryAfter = error.response.data?.retry_after || 60
        toast.error(`Trop de requêtes. Veuillez ralentir et réessayer dans ${retryAfter} secondes.`, {
          duration: 5000,
        })
      } else {
        toast.error(error.response?.data?.error || 'Erreur lors de l\'action')
      }
    },
  })

  // Mémoïsation : éviter les recalculs inutiles
  const pets = useMemo(() => {
    // Gérer la nouvelle structure avec métadonnées
    if (potentialData?.data?.data) {
      return potentialData.data.data
    }
    return potentialData?.data || []
  }, [potentialData?.data])
  const currentPet = useMemo(() => pets[currentIndex], [pets, currentIndex])
  const matchingMetadata = useMemo(() => potentialData?.data?.metadata || null, [potentialData?.data])

  // Mémoïsation des callbacks pour éviter les re-renders
  // Protection contre les race conditions (double clic rapide)
  const handleLike = useCallback(() => {
    if (currentPet && !likeMutation.isPending) {
      likeMutation.mutate({ to_pet_id: currentPet.id, is_liked: true })
    }
  }, [currentPet, likeMutation])

  const handlePass = useCallback(() => {
    if (currentPet && !likeMutation.isPending) {
      likeMutation.mutate({ to_pet_id: currentPet.id, is_liked: false })
    }
  }, [currentPet, likeMutation])

  const nextPet = useCallback(() => {
    if (currentIndex < pets.length - 1) {
      setCurrentIndex(currentIndex + 1)
    } else {
      // Seulement refetch quand on arrive vraiment au bout (pas à chaque like)
      // Cela évite les requêtes inutiles
      refetch().then(() => {
        setCurrentIndex(0)
      }).catch(() => {
        // En cas d'erreur, on reste sur le dernier index
        toast.error('Impossible de charger plus de profils pour le moment')
      })
    }
  }, [currentIndex, pets.length, refetch])

  // États de chargement globaux
  if (isLoadingMatches || isLoadingPets || isLoadingLocation || isLoadingSettings) {
    return (
      <div className="matching-page">
        <div className="container">
          <div className="loading-state">Chargement des profils...</div>
        </div>
      </div>
    )
  }

  const myPets = myPetsData?.data || []
  const mainPet = myPets[0]
  const userLocation = locationData?.data

  // Gestion des prérequis côté UI pour un parcours logique
  if (!myPets.length) {
    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">🐾</div>
            <h2>Ajoutez un animal pour commencer</h2>
            <p>Le matching nécessite au moins un profil animal complet.</p>
            <Link to="/pets/new" className="btn btn-primary">
              Créer mon premier animal
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (!mainPet.preferences) {
    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">✨</div>
            <h2>Définissez les préférences de votre animal</h2>
            <p>
              Pour proposer des profils pertinents, MattingMatch a besoin des préférences de{' '}
              {mainPet.name}.
            </p>
            <Link to={`/pets/${mainPet.id}/preferences`} className="btn btn-primary">
              Définir mes préférences
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (!userLocation || !userLocation.latitude || !userLocation.longitude) {
    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">🧭</div>
            <h2>Activez votre localisation</h2>
            <p>
              Le matching tient compte de la distance. Configurez votre localisation pour voir les
              animaux proches de vous.
            </p>
            <Link to="/location" className="btn btn-primary">
              Activer ma localisation
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // Erreurs renvoyées par l’API de matching (ex: aucun animal configuré côté serveur)
  if (matchesError) {
    const message =
      matchesError.response?.data?.error ||
      'Impossible de charger les profils à matcher pour le moment.'

    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">⚠️</div>
            <h2>Matching indisponible</h2>
            <p>{message}</p>
            <Link to="/pets" className="btn btn-outline">
              Vérifier mes animaux
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // Gestion du cas "plus de profils"
  if (!currentPet || pets.length === 0) {
    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">🐾</div>
            <h2>Aucun profil à proposer pour le moment</h2>
            <p>
              Vous avez vu tous les profils disponibles dans votre secteur.
              Revenez plus tard pour découvrir de nouveaux profils !
            </p>
            <div className="empty-state-actions">
              <button
                onClick={() => {
                  queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
                  refetch().then(() => {
                    setCurrentIndex(0)
                  })
                }}
                className="btn btn-primary"
              >
                Actualiser
              </button>
              <Link to="/pets" className="btn btn-outline">
                Gérer mes animaux
              </Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="matching-page">
      <div className="container">
        <h1>Découvrir</h1>

        <LegalDisclaimer type="matching" />

        {/* Message informatif si fallback vers rayon (pas de résultats dans la ville) */}
        {matchingMetadata?.fallback_to_radius && cityFilter && (
          <div className="matching-info-banner">
            <span className="info-icon">ℹ️</span>
            <p>
              Aucun animal trouvé dans <strong>{cityFilter}</strong>. 
              Voici d'autres animaux disponibles dans votre secteur :
            </p>
          </div>
        )}

        {mainPet && (
          <div className="matching-filters-card">
            <div className="matching-filters-header">
              <span className="label">Matching pour </span>
              <span className="value">{mainPet.name}</span>
              {mainPet.is_matching_active && (
                <span className="active-indicator" title="Animal actif pour le matching">⭐</span>
              )}
            </div>
            <div className="matching-filters-body">
              <p>
                Ajustez les filtres pour affiner les profils proposés pour {mainPet.name}.
              </p>

              <div className="matching-filters-controls">
                <div className="filter-group">
                  <label htmlFor="city-filter">Ville</label>
                  <input
                    id="city-filter"
                    type="text"
                    value={cityFilter || ''}
                    onChange={(e) => {
                      const value = e.target.value.trim() || null
                      setCityFilter(value)
                    }}
                    placeholder={userLocation?.city || "Toutes les villes"}
                    className="filter-input"
                  />
                </div>

                <div className="filter-group">
                  <label htmlFor="distance-filter">Distance max (km)</label>
                  <input
                    id="distance-filter"
                    type="number"
                    value={distanceFilter || settingsData?.data?.max_distance || 50}
                    onChange={(e) => {
                      const value = parseInt(e.target.value) || null
                      setDistanceFilter(value)
                    }}
                    min="1"
                    max="200"
                    className="filter-input"
                  />
                </div>

                {(cityFilter || distanceFilter !== (settingsData?.data?.max_distance || 50)) && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setCityFilter(null)
                      setDistanceFilter(settingsData?.data?.max_distance || 50)
                    }}
                  >
                    Réinitialiser les filtres
                  </button>
                )}
              </div>

              <div className="matching-filters-actions">
                <Link
                  to={`/pets/${mainPet.id}/preferences`}
                  className="btn btn-outline btn-sm"
                >
                  Préférences de matching
                </Link>
                <Link
                  to="/settings"
                  className="btn btn-outline btn-sm"
                >
                  Paramètres complets
                </Link>
                <Link
                  to="/pets"
                  className="btn btn-outline btn-sm"
                >
                  Changer d'animal actif
                </Link>
              </div>
            </div>
          </div>
        )}

        <div className="matching-card">
          <div className="pet-image-container">
            <div
              onClick={() => {
                const imageUrl = getImageUrl(currentPet.profile_picture_url) ||
                  (currentPet.images && currentPet.images.length > 0
                    ? getImageUrl(currentPet.images[0].image_url)
                    : null)
                if (imageUrl) {
                  setLightboxImage(imageUrl)
                }
              }}
              style={{ cursor: 'pointer' }}
            >
              <LazyImage
                src={
                  getImageUrl(currentPet.profile_picture_url) ||
                  (currentPet.images && currentPet.images.length > 0
                    ? getImageUrl(currentPet.images[0].image_url)
                    : null)
                }
                alt={currentPet.name}
                className="pet-image"
                placeholder="🐾"
              />
            </div>
            {currentPet.compatibility_score && (
              <div className="compatibility-badge">
                <span className="compatibility-score">{currentPet.compatibility_score}%</span>
                <span className="compatibility-label">compatibilité</span>
              </div>
            )}
          </div>

          <div className="pet-info">
            <h2>{currentPet.name}</h2>
            <div className="pet-details">
              <span>{currentPet.type}</span>
              {currentPet.breed && <span>• {currentPet.breed}</span>}
              {currentPet.age && <span>• {currentPet.age}</span>}
            </div>
            {currentPet.description && (
              <p className="pet-description">{currentPet.description}</p>
            )}
            <div className="pet-attributes">
              {currentPet.is_sterilized && <span className="badge">Stérilisé</span>}
              {currentPet.has_vaccines && <span className="badge">Vacciné</span>}
              {currentPet.is_dominant && <span className="badge">Dominant</span>}
            </div>
            <div className="pet-actions-secondary">
              <Link
                to={`/pets/${currentPet.id}`}
                state={{ from: 'matching' }}
                className="btn btn-outline btn-sm"
              >
                Voir le profil complet
              </Link>
            </div>
          </div>

          <div className="matching-actions">
            <button
              onClick={handlePass}
              className="btn btn-pass btn-lg"
              disabled={likeMutation.isPending}
              aria-label="Passer ce profil"
            >
              ✕ Passer
            </button>
            <button
              onClick={handleLike}
              className="btn btn-like btn-lg"
              disabled={likeMutation.isPending}
              aria-label="Like ce profil"
            >
              ❤️ Like
            </button>
          </div>
        </div>
      </div>

      {/* Lightbox pour les images */}
      {lightboxImage && (
        <div 
          className="lightbox-overlay"
          onClick={() => setLightboxImage(null)}
        >
          <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
            <button 
              className="lightbox-close"
              onClick={() => setLightboxImage(null)}
              aria-label="Fermer"
            >
              ×
            </button>
            <img src={lightboxImage} alt={currentPet?.name || 'Image'} className="lightbox-image" />
          </div>
        </div>
      )}
    </div>
  )
}

