import { useState, useMemo, useCallback, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { matchApi, likeApi, petApi, locationApi, userApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { getImageUrl } from '@/lib/imageUtils'
import LegalDisclaimer from '@/components/LegalDisclaimer/LegalDisclaimer'
import LazyImage from '@/components/LazyImage/LazyImage'
import { usePassedPets } from '@/hooks/usePassedPets'
import { useLikedPets } from '@/hooks/useLikedPets'
import toast from 'react-hot-toast'
import './Matching.scss'

export default function Matching() {
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const [currentIndex, setCurrentIndex] = useState(0)
  const queryClient = useQueryClient()
  const { addPassedPet, filterPassedPets } = usePassedPets()
  const { addLikedPet, isLiked } = useLikedPets()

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
    staleTime: 0, // Données immédiatement périmées pour permettre temps réel
    gcTime: 1 * 60 * 1000, // Cache conservé 1 minute (réduit pour temps réel)
    refetchOnMount: 'always', // Toujours refetch pour temps réel
    refetchOnWindowFocus: false,
  })

  const { data: myPetsData, isLoading: isLoadingPets } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user?.id,
    staleTime: 0, // Données immédiatement périmées pour permettre temps réel
    gcTime: 2 * 60 * 1000, // Cache conservé 2 minutes
    refetchOnMount: 'always',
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
    onMutate: async (variables) => {
      // CRITIQUE : Capturer l'ID du pet depuis les variables AVANT d'annuler les queries
      const currentPetId = variables._currentPetId || variables.to_pet_id;
      const isPass = variables.is_liked === false;
      
      // Si c'est un pass, l'ajouter immédiatement à la liste des passes de session
      if (isPass && currentPetId) {
        addPassedPet(currentPetId);
      }
      
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['potential-matches'] });
      await queryClient.cancelQueries({ queryKey: ['conversations'] });
      await queryClient.cancelQueries({ queryKey: ['matches'] });
      await queryClient.cancelQueries({ queryKey: ['sent-likes'] });
      
      // Snapshot de la valeur précédente
      const previousMatches = queryClient.getQueryData(['potential-matches', cityFilter, distanceFilter]);
      const previousSentLikes = queryClient.getQueryData(['sent-likes']);
      
      // MISE À JOUR OPTIMISTE IMMÉDIATE : Retirer le profil actuel et passer au suivant
      queryClient.setQueryData(['potential-matches', cityFilter, distanceFilter], (oldData) => {
        if (!oldData) return oldData
        
        const petsList = oldData.data?.data || oldData.data || []
        // Retirer le profil actuel
        const filteredPets = petsList.filter(pet => pet.id !== currentPetId)
        
        // Si on a encore des profils, on prend le suivant (index 0 après filtrage)
        const newData = oldData.data?.data ? {
          ...oldData,
          data: {
            data: filteredPets,
            metadata: oldData.data.metadata || { total_found: filteredPets.length }
          }
        } : {
          ...oldData,
          data: filteredPets,
          metadata: oldData.metadata || { total_found: filteredPets.length }
        }
        
        return newData
      })
      
      // CRITIQUE : Si c'est un like, ajouter immédiatement à "mes likes" pour affichage instantané
      // ET à la session pour éviter de liker deux fois
      if (!isPass && currentPetId) {
        // Ajouter à la session
        addLikedPet(currentPetId)
        
        const petData = queryClient.getQueryData(['potential-matches', cityFilter, distanceFilter])
        const petsList = petData?.data?.data || petData?.data || previousMatches?.data?.data || previousMatches?.data || []
        const likedPet = petsList.find(p => p.id === currentPetId)
        
        if (likedPet) {
          queryClient.setQueryData(['sent-likes'], (oldData) => {
            if (!oldData?.data) {
              oldData = { data: [] }
            }
            
            // Vérifier si le like n'existe pas déjà
            const exists = oldData.data.some(like => like.pet_id === currentPetId)
            if (exists) return oldData
            
            const newLike = {
              id: Date.now(), // ID temporaire
              pet_id: currentPetId,
              pet_name: likedPet.name,
              pet_picture: likedPet.profile_picture_url,
              type: likedPet.type,
              breed: likedPet.breed,
              age: likedPet.age,
              owner_city: likedPet.owner_city,
              first_name: likedPet.owner_first_name,
              last_name: likedPet.owner_last_name,
              created_at: new Date().toISOString()
            }
            return {
              ...oldData,
              data: [newLike, ...oldData.data]
            }
          })
        }
      }
      
      // CRITIQUE : Réinitialiser l'index immédiatement pour voir le prochain profil
      setCurrentIndex(0)
      
      return { previousMatches, previousSentLikes, currentPetId, isPass };
    },
    onSuccess: (response, variables, context) => {
      // La réponse de likeApi.like() retourne response.data qui est { success: true, data: {...} }
      // Donc response est déjà { success: true, data: {...} }
      const responseData = response?.data || response
      const currentPetId = context?.currentPetId
      
      if (!responseData) {
        console.error('No response data received', response)
        return
      }
      
      // Gérer les matches
      if (responseData.match) {
        toast.success('🎉 Match ! Vous pouvez maintenant discuter', {
          duration: 5000,
          icon: '❤️',
        })
        
        // CRITIQUE : Forcer le refetch immédiat des conversations et matches
        queryClient.invalidateQueries({ queryKey: ['conversations'] })
        queryClient.invalidateQueries({ queryKey: ['matches'] })
        
        // Refetch immédiat pour voir la conversation tout de suite (avec plusieurs tentatives)
        const refetchConversations = async () => {
          try {
            await queryClient.refetchQueries({ queryKey: ['conversations'], exact: false })
          } catch (error) {
            console.error('Erreur lors du refetch des conversations:', error)
          }
        }
        
        // Refetch immédiat
        refetchConversations()
        
        // Refetch après un court délai pour s'assurer que la conversation est créée côté serveur
        setTimeout(() => {
          refetchConversations()
        }, 300)
        
        // Refetch après un délai plus long pour être sûr
        setTimeout(() => {
          refetchConversations()
        }, 1000)
        
        // CRITIQUE : Refetch immédiat pour toutes les vues
        // Toujours montrer les données actualisées, actuelles dans la base de données et réelles
        queryClient.invalidateQueries({ queryKey: ['matches'] })
        queryClient.invalidateQueries({ queryKey: ['sent-likes'] })
        queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
        queryClient.refetchQueries({ queryKey: ['matches'], exact: false })
        queryClient.refetchQueries({ queryKey: ['sent-likes'], exact: false })
        queryClient.refetchQueries({ queryKey: ['potential-matches'], exact: false })
        
        // Navigation automatique vers la conversation si conversation_id disponible
        if (responseData.conversation_id) {
          setTimeout(() => {
            navigate(`/chat/${responseData.conversation_id}`)
          }, 500)
        }
        return // Ne pas continuer si c'est un match
      } else {
        toast.success(responseData.action === 'like' ? 'Like enregistré' : 'Pass enregistré', {
          duration: 2000,
        })
        // CRITIQUE : Refetch immédiat des potential-matches pour afficher le suivant instantanément
        queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
        queryClient.refetchQueries({ queryKey: ['potential-matches'], exact: false })
        
        // CRITIQUE : Si c'est un like (pas un pass), refetch immédiat des sent-likes pour synchroniser avec la base
        // (La mise à jour optimiste a déjà été faite dans onMutate)
        if (responseData.action === 'like' || variables.is_liked !== false) {
          // CRITIQUE : Invalider et refetch une seule fois pour synchroniser avec la base de données
          // Toujours montrer les données actualisées, actuelles dans la base de données et réelles
          queryClient.invalidateQueries({ queryKey: ['sent-likes'] })
          queryClient.invalidateQueries({ queryKey: ['matches'] })
          queryClient.invalidateQueries({ queryKey: ['conversations'] })
          queryClient.refetchQueries({ queryKey: ['sent-likes'], exact: false })
          queryClient.refetchQueries({ queryKey: ['matches'], exact: false })
          queryClient.refetchQueries({ queryKey: ['conversations'], exact: false })
        }
      }

      // CRITIQUE : S'assurer que le profil liké/passé est bien retiré de la liste
      // (déjà fait dans onMutate, mais on vérifie ici aussi pour être sûr)
      // Si on a un next_profile du serveur, l'ajouter
      if (responseData.next_profile && responseData.next_profile.id !== currentPetId) {
        queryClient.setQueryData(['potential-matches', cityFilter, distanceFilter], (oldData) => {
          if (!oldData) {
            return {
              data: {
                data: [responseData.next_profile],
                metadata: { total_found: 1 }
              }
            }
          }
          
          const petsList = oldData.data?.data || oldData.data || []
          // Vérifier que le nouveau profil n'est pas déjà dans la liste
          const exists = petsList.some(pet => pet.id === responseData.next_profile.id)
          if (!exists) {
            const newPets = [responseData.next_profile, ...petsList]
            
            if (oldData.data?.data) {
              return {
                ...oldData,
                data: {
                  data: newPets,
                  metadata: oldData.data.metadata || { total_found: newPets.length }
                }
              }
            } else {
              return {
                ...oldData,
                data: newPets,
                metadata: oldData.metadata || { total_found: newPets.length }
              }
            }
          }
          return oldData
        })
      }
      
      // CRITIQUE : Réinitialiser l'index immédiatement pour voir le prochain profil tout de suite
      setCurrentIndex(0)
      
      // Si plus de profils et pas de next_profile, forcer un refetch une seule fois
      if ((responseData.empty || !responseData.has_more) && !responseData.next_profile) {
        const updatedData = queryClient.getQueryData(['potential-matches', cityFilter, distanceFilter])
        const remainingPets = updatedData?.data?.data || updatedData?.data || []
        
        if (remainingPets.length === 0) {
          // Refetch une seule fois après un court délai
          setTimeout(() => {
            refetch().then(() => {
              setCurrentIndex(0)
            }).catch(() => {})
          }, 500)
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
        queryClient.setQueryData(['potential-matches', cityFilter, distanceFilter], context.previousMatches);
        // Revenir au profil précédent
        if (currentIndex > 0) {
          setCurrentIndex(currentIndex - 1);
        }
      }
      
      // Restaurer les likes si c'était un like qui a échoué
      if (!context?.isPass && context?.previousSentLikes) {
        queryClient.setQueryData(['sent-likes'], context.previousSentLikes);
      }
      
      // Retirer le pass de la liste si c'était un pass qui a échoué
      if (context?.isPass && context?.currentPetId) {
        // Note: on ne peut pas facilement retirer de sessionStorage, mais ce n'est pas critique
        // car le serveur n'a pas enregistré le pass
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
  // CRITIQUE : Filtrer les passes de la session actuelle
  const pets = useMemo(() => {
    // Gérer la nouvelle structure avec métadonnées
    let allPets = []
    if (potentialData?.data?.data) {
      allPets = potentialData.data.data
    } else if (potentialData?.data) {
      allPets = Array.isArray(potentialData.data) ? potentialData.data : []
    }
    
    // Filtrer les passes de la session actuelle
    return filterPassedPets(allPets)
  }, [potentialData?.data, filterPassedPets])
  const currentPet = useMemo(() => pets[currentIndex], [pets, currentIndex])
  const matchingMetadata = useMemo(() => potentialData?.data?.metadata || null, [potentialData?.data])

  // Mémoïsation des callbacks pour éviter les re-renders
  // Protection contre les race conditions (double clic rapide)
  const handleLike = useCallback(() => {
    if (currentPet && !likeMutation.isPending) {
      // CRITIQUE : Passer l'ID du pet directement pour qu'il soit disponible dans onMutate
      likeMutation.mutate({ 
        to_pet_id: currentPet.id, 
        is_liked: true,
        _currentPetId: currentPet.id // ID pour l'optimistic update
      })
    }
  }, [currentPet, likeMutation])

  const handlePass = useCallback(() => {
    if (currentPet && !likeMutation.isPending) {
      // CRITIQUE : Passer l'ID du pet directement pour qu'il soit disponible dans onMutate
      likeMutation.mutate({ 
        to_pet_id: currentPet.id, 
        is_liked: false,
        _currentPetId: currentPet.id // ID pour l'optimistic update
      })
    }
  }, [currentPet, likeMutation])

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

