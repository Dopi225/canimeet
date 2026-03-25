import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate, Link, useLocation, Navigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { activityApi, petApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivityParticipationStore } from '@/store/activityParticipationStore'
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet'
import { defaultMapOptions, tileLayerOptions, osmTileUrl, createInwoofIcon } from '@/lib/leafletConfig'
import 'leaflet/dist/leaflet.css'
import { useActivityActions } from '@/hooks/useActivityActions'
import toast from 'react-hot-toast'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import { buildActivityShareMessage, copyToClipboard, getAbsoluteUrl, openFacebookShare, tryNativeShare } from '@/lib/share'
import { decodeHtmlEntities } from '@/lib/utils.js'
import { getPublicActivityUrl } from '@/config/env'
import QRCode from 'qrcode'
import './Activities.scss'

// Point d'attention 2025-02 :
// La suppression définitive d'une activité doit rester exceptionnelle (admin / outils internes).
// Côté front public, on NE PROPOSE PLUS de bouton de suppression, uniquement l'annulation (soft cancel).
const ENABLE_ACTIVITY_HARD_DELETE = false

export default function ActivityDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  const [selectedPetId, setSelectedPetId] = useState(null) // Peut être un ID unique ou un tableau d'IDs
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('')
  const { joinActivity, leaveActivity, isJoining, isLeaving } = useActivityActions()
  const petSelectRef = useRef(null)
  const joinSectionRef = useRef(null)
  const [petProfileId, setPetProfileId] = useState(null)
  const cameFromCreate = location.state?.from === 'create'
  
  // CORRECTION UX : Détecter si on vient de la liste avec l'intention de participer
  const shouldAutoFocusJoin = location.state?.action === 'join'
  
  // CRITIQUE : Vérifier si on est toujours sur une route d'activité
  // Si l'URL change vers une autre page, retourner null immédiatement pour éviter
  // que le composant reste visible pendant la transition
  // IMPORTANT : Cette vérification doit être APRÈS tous les hooks React
  const isOnActivityRoute = location.pathname.startsWith('/activities/') && id && location.pathname.split('/')[2] === id
 
  const { data: activityData, isLoading, isFetching } = useQuery({
    queryKey: ['activity', id],
    queryFn: () => activityApi.getOne(id),
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
    refetchInterval: false,
    gcTime: 2 * 60 * 1000,
  })

  const { data: petsData } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user,
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
    refetchInterval: false,
    gcTime: 2 * 60 * 1000,
  })

  // Utiliser en priorité les données déjà mises à jour dans la liste des activités
  // (optimistic updates) pour avoir un détail immédiatement à jour après join/leave,
  // même si l'utilisateur vient de la liste avec un filtre (queryKey: ['activities', filter, cityFilter], etc.).
  const activitiesQueries = queryClient.getQueriesData({ queryKey: ['activities'] })
  const activityFromList = (() => {
    for (const [, value] of activitiesQueries) {
      if (!value) continue
      const list =
        (Array.isArray(value.data) && value.data) ||
        (Array.isArray(value.data?.data) && value.data.data) ||
        []
      const found = list.find((a) => String(a.id) === String(id))
      if (found) return found
    }
    return null
  })()

  // CRITIQUE : Vérifier aussi le cache spécifique de l'activité qui peut être mis à jour par useActivityActions
  const cachedActivityDetail = queryClient.getQueryData(['activity', id])
  const activityFromDetailCache = cachedActivityDetail?.data
  
  // Priorité : activityFromList > activityFromDetailCache > activityData (API)
  // Cela garantit qu'on utilise toujours les données optimistes les plus récentes
  const rawActivity = activityFromList || activityFromDetailCache || activityData?.data
  
  // CRITIQUE : Vérifier que l'activité correspond bien à l'ID dans l'URL
  // Si l'URL change mais que les données de l'ancienne activité sont encore en cache,
  // on ne doit PAS les afficher (évite le bug où l'écran reste figé sur ActivityDetail)
  const activity = rawActivity && String(rawActivity.id) === String(id) ? rawActivity : null

  useEffect(() => {
    if (!activity?.id) return undefined

    let isCancelled = false
    // Canonique : même URL que partage / landing publique /a/:id
    const shortUrl = getPublicActivityUrl(activity.id)
    QRCode.toDataURL(shortUrl, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#111827',
        light: '#FFFFFF',
      },
    })
      .then((dataUrl) => {
        if (!isCancelled) setQrCodeDataUrl(dataUrl)
      })
      .catch(() => {
        if (!isCancelled) setQrCodeDataUrl('')
      })

    return () => {
      isCancelled = true
    }
  }, [activity?.id, id])
  
  // CRITIQUE : Afficher un skeleton pendant le refetch si on a déjà des données
  // pour éviter d'afficher des données obsolètes
  const isRefreshing = isFetching && !isLoading && activity
  
  const myPets = petsData?.data || []
  const isOwner = activity?.user_id === user?.id
  const participants = activity?.participants || []
  const acceptedParticipants = participants.filter(p => p.status === 'accepted')
  
  // Utiliser le store pour une mise à jour instantanée
  const { isParticipating: storeIsParticipating } = useActivityParticipationStore()
  const storeParticipation = storeIsParticipating(Number(id))
  
  // CORRECTION UX : Vérifier isParticipating en excluant les participants avec status 'cancelled'
  // et en excluant le créateur (le créateur ne peut pas participer à sa propre activité)
  // Priorité aux données serveur (plus fiable), puis au store (mise à jour instantanée)
  // CRITIQUE : Si on est le créateur, on ne peut jamais participer
  // CORRECTION : Vérifier d'abord dans les données serveur, puis dans le store
  const serverParticipation = participants.some(p => p.user_id === user?.id && p.status === 'accepted')
  const isParticipating = !isOwner && (serverParticipation || storeParticipation)
  
  // Trouver le participant actuel (pour le bouton de désinscription)
  const currentParticipant = participants.find(
    p => p.user_id === user?.id && p.status === 'accepted'
  )

  // Chargement léger du profil chien à afficher dans une modale depuis l'activité
  const {
    data: petProfileData,
    isLoading: isLoadingPetProfile,
    error: petProfileError,
  } = useQuery({
    queryKey: ['activity-participant-pet', petProfileId],
    queryFn: () => petProfileId ? petApi.getOne(Number(petProfileId)) : null,
    enabled: !!petProfileId,
    staleTime: 60 * 1000,
  })
  
  // CORRECTION UX : Auto-focus sur le select du chien si on vient de la liste avec action='join'
  useEffect(() => {
    // Ne rien faire si on n'est plus sur cette route
    if (!isOnActivityRoute) {
      return
    }
    
    let scrollAndFocusTimer
    let focusTimer
    let clearStateTimer

    // Attendre que l'activité soit chargée et que les conditions soient remplies
    if (shouldAutoFocusJoin && activity && !isOwner && !isParticipating && myPets.length > 0 && !isLoading) {
      // Attendre que le DOM soit prêt
      scrollAndFocusTimer = setTimeout(() => {
        // Vérifier à nouveau que l'URL n'a pas changé pendant le délai
        const stillOnRoute = location.pathname.startsWith('/activities/') && location.pathname.split('/')[2] === id
        if (!stillOnRoute) return

        // Scroll vers la section de participation
        if (joinSectionRef.current) {
          joinSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
        // Focus sur le select après un petit délai pour permettre le scroll
        focusTimer = setTimeout(() => {
          // Vérifier à nouveau que l'URL n'a pas changé pendant le délai
          const stillOnRoute2 = location.pathname.startsWith('/activities/') && location.pathname.split('/')[2] === id
          if (!stillOnRoute2) return

          if (petSelectRef.current) {
            petSelectRef.current.focus()
            // Sur mobile, le focus peut ouvrir le select automatiquement
          }
        }, 500)
        
        // Nettoyer l'état pour éviter de refocus à chaque re-render
        clearStateTimer = setTimeout(() => {
          // Vérifier à nouveau que l'URL n'a pas changé pendant le délai
          const stillOnRoute3 = location.pathname.startsWith('/activities/') && location.pathname.split('/')[2] === id
          if (!stillOnRoute3) return

          if (location.state?.action) {
            navigate(location.pathname, { replace: true, state: {} })
          }
        }, 1000)
      }, 300)
    }

    // CRITIQUE : annuler TOUS les timers pour éviter une navigation tardive
    // vers une ancienne ActivityDetail après avoir changé d'écran.
    return () => {
      if (scrollAndFocusTimer) clearTimeout(scrollAndFocusTimer)
      if (focusTimer) clearTimeout(focusTimer)
      if (clearStateTimer) clearTimeout(clearStateTimer)
    }
  }, [shouldAutoFocusJoin, activity, isOwner, isParticipating, myPets.length, isLoading, location.state, location.pathname, navigate, isOnActivityRoute, id])

  const deleteMutation = useMutation({
    mutationFn: (id) => activityApi.delete(id),
    onMutate: async (activityId) => {
      const normalizedActivityId = Number(activityId)
      if (!normalizedActivityId || Number.isNaN(normalizedActivityId)) {
        return { previousQueries: null, previousActivity: null }
      }

      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['activity', normalizedActivityId] })
      await queryClient.cancelQueries({ queryKey: ['activities'], exact: false })
      
      // Snapshot de toutes les valeurs précédentes (toutes les variantes de queryKey)
      const previousQueries = queryClient.getQueriesData({ queryKey: ['activities'], exact: false })
      const previousActivity = queryClient.getQueryData(['activity', normalizedActivityId])
      
      // CRITIQUE : Mise à jour optimiste : retirer l'activité du cache pour TOUTES les variantes
      queryClient.setQueriesData(
        { queryKey: ['activities'], exact: false },
        (oldData) => {
          if (!oldData) return oldData

          // Cas 1: oldData = array
          if (Array.isArray(oldData)) {
            return oldData.filter(a => Number(a?.id) !== normalizedActivityId)
          }

          // Cas 2: oldData = { data: [...] } (Response::paginated)
          if (Array.isArray(oldData?.data)) {
            return {
              ...oldData,
              data: oldData.data.filter(a => Number(a?.id) !== normalizedActivityId)
            }
          }

          // Cas 3: oldData = { data: { data: [...] } } (certaines queries legacy)
          if (Array.isArray(oldData?.data?.data)) {
            return {
              ...oldData,
              data: {
                ...oldData.data,
                data: oldData.data.data.filter(a => Number(a?.id) !== normalizedActivityId)
              }
            }
          }

          return oldData
        }
      )
      
      queryClient.removeQueries({ queryKey: ['activity', normalizedActivityId] })
      
      return { previousQueries, previousActivity }
    },
    onSuccess: () => {
      toast.success('Activité supprimée')
      // Invalider en arrière-plan (sans bloquer l'UI) - seulement pour synchronisation finale
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['activities'], exact: false, refetchType: 'active' })
      }, 500)
      // Forcer un refetch au retour sur /activities (en plus de refetchOnMount) pour éliminer toute latence perçue
      navigate('/activities', { state: { forceActivitiesRefetch: true, t: Date.now() } })
    },
    onError: (error, variables, context) => {
      // Restaurer les valeurs précédentes en cas d'erreur
      if (context?.previousQueries) {
        context.previousQueries.forEach(([queryKey, data]) => {
          queryClient.setQueryData(queryKey, data)
        })
      }
      if (context?.previousActivity) {
        queryClient.setQueryData(['activity', id], context.previousActivity)
      }
      
      const errorMessage = error.response?.data?.error || 
                          error.response?.data?.message || 
                          error.message || 
                          'Erreur lors de la suppression'
      toast.error(errorMessage, {
        duration: 5000,
      })
    },
  })

  const handleJoin = () => {
    // CORRECTION UX : Vérifier qu'on n'est pas le créateur
    if (isOwner) {
      toast.error('En tant que createur, tu ne peux pas participer a ta propre activite')
      return
    }
    
    // Gérer la sélection multiple ou unique
    const petIds = Array.isArray(selectedPetId) ? selectedPetId : selectedPetId ? [selectedPetId] : []
    
    if (petIds.length === 0) {
      toast.error('Veuillez sélectionner au moins un animal')
      return
    }
    
    // Vérifier qu'il reste assez de places pour tous les chiens sélectionnés
    // Exclure les chiens déjà participants de l'utilisateur du calcul
    const userParticipatingPetIds = acceptedParticipants
      .filter(p => p.user_id === user?.id)
      .map(p => p.pet_id)
    const newPetIds = petIds.filter(id => !userParticipatingPetIds.includes(id))
    
    if (newPetIds.length === 0) {
      toast.error('Tous les chiens sélectionnés participent déjà à cette activité')
      return
    }
    
    const remainingSpots = activity.max_participants - acceptedParticipants.length
    if (newPetIds.length > remainingSpots) {
      toast.error(`Il ne reste que ${remainingSpots} place${remainingSpots > 1 ? 's' : ''} disponible${remainingSpots > 1 ? 's' : ''}`)
      return
    }
    
    // CORRECTION : S'assurer que id est bien un nombre
    const activityId = Number(id)
    if (isNaN(activityId)) {
      toast.error('Erreur: identifiant d\'activité invalide')
      return
    }
    
    // Participer avec les nouveaux chiens uniquement (exclure ceux déjà participants)
    const joinWithPets = async () => {
      for (let i = 0; i < newPetIds.length; i++) {
        const petId = Number(newPetIds[i])
        if (isNaN(petId)) {
          toast.error(`Erreur: identifiant de chien invalide pour ${newPetIds[i]}`)
          continue
        }
        
        try {
          await joinActivity({ activityId, petId })
          if (i < newPetIds.length - 1) {
            // Attendre un peu entre chaque participation pour éviter les conflits
            await new Promise(resolve => setTimeout(resolve, 500))
          }
        } catch (err) {
          toast.error(`Erreur lors de la participation avec le chien ${newPetIds[i]}: ${err.message || 'Erreur inconnue'}`)
        }
      }
    }
    
    joinWithPets()
  }

  const handleLeave = () => {
    // CORRECTION UX : Utiliser currentParticipant calculé plus haut
    if (!currentParticipant) {
      toast.error('Tu ne participes pas a cette activite')
      return
    }
    
    // CORRECTION UX : Vérifier qu'on n'est pas le créateur (le créateur ne peut pas se désinscrire)
    if (isOwner) {
      toast.error('En tant que créateur, Tu ne pouvez pas Tu désinscrire. Supprimez l\'activité si nécessaire.')
      return
    }
    
    leaveActivity({ activityId: id, petId: currentParticipant.pet_id })
  }

  const handleDelete = () => {
    const confirmed = window.confirm(
      'Êtes-Tu sûr de vouloir supprimer définitivement cette activité ?\n\nCette action est irréversible et supprimera toutes les données associées.'
    )
    if (confirmed) {
      deleteMutation.mutate(id)
    }
  }

  const handleShare = async () => {
    if (!activity?.id) return

    const shortUrl = getPublicActivityUrl(activity.id)
    const ogUrl = getAbsoluteUrl(`/api/share/activity/${activity.id}`)
    const title = activity?.title ? `INWOOF — ${activity.title}` : 'INWOOF — Activité'
    const text = buildActivityShareMessage(activity, shortUrl)

    // 1) Mobile / PWA: API native (WhatsApp, SMS, etc.)
    const didShare = await tryNativeShare({ title, text, url: shortUrl })
    if (didShare) return

    // 2) Fallback: copier le lien court + proposer Facebook (OG pour aperçu riche)
    try {
      await copyToClipboard(shortUrl)
      toast('Lien copié. Partager sur Facebook ?', {
        duration: 6000,
        action: {
          label: 'Facebook',
          onClick: () => openFacebookShare(ogUrl),
        },
      })
    } catch {
      // 3) Dernier recours: ouvrir directement le share Facebook
      openFacebookShare(ogUrl)
      toast('Ouverture du partage Facebook…', { duration: 3000 })
    }
  }

  const getActivityTypeLabel = (type) => {
    const labels = {
      walk: 'Promenade',
      breeding: 'Saillie',
      meetup: 'Rencontre',
      other: 'Autre',
    }
    return labels[type] || type
  }

  // CRITIQUE : Si on n'est plus sur une route d'activité, ne rien afficher
  // Cela évite que le composant reste visible après navigation
  if (!isOnActivityRoute) {
    return null
  }

  // CRITIQUE : Si on est en train de charger OU si l'activité ne correspond pas à l'ID de l'URL,
  // afficher un skeleton pour éviter d'afficher les données d'une ancienne activité
  if (isLoading || !activity) {
    // Afficher un skeleton pendant le chargement
    return (
      <div className="activities-page">
        <div className="container">
          <div className="activity-detail-skeleton">
            <div className="skeleton-header">
              <div className="skeleton-back-button"></div>
            </div>
            <div className="skeleton-title"></div>
            <div className="skeleton-badge"></div>
            <div className="skeleton-description"></div>
            <div className="skeleton-info-grid">
              <div className="skeleton-info-item"></div>
              <div className="skeleton-info-item"></div>
              <div className="skeleton-info-item"></div>
              <div className="skeleton-info-item"></div>
            </div>
            <div className="skeleton-map"></div>
            <div className="skeleton-actions">
              <div className="skeleton-button-large"></div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // Si l'activité n'existe pas après le chargement (et qu'on est toujours sur la route)
  if (!activity && !isLoading) {
    return (
      <div className="activities-page">
        <div className="container">
          <div className="empty-state">
            <h2>Activité introuvable</h2>
            <Link to="/activities" className="btn btn-primary">
              Retour aux activités
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="activities-page">
      <div className="container">
        {isRefreshing && (
          <div className="refreshing-indicator">
            <span className="spinner-small"></span>
            <span>Mise à jour...</span>
          </div>
        )}
        <div className="activity-detail-header">
          <button
            onClick={() => {
              // Si on vient directement d'une création, retour clair vers la liste
              if (cameFromCreate) {
                navigate('/activities', { replace: true })
                return
              }

              // Sinon, utiliser l'historique réel, avec fallback vers la liste
              if (window.history.length > 1) {
                navigate(-1)
                return
              }

              navigate('/activities')
            }}
            className="back-link"
          >
            Retour
          </button>

          <div className="activity-detail-header-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={handleShare}>
              Partager
            </button>
          </div>

          {isOwner && (
            <div className="activity-owner-actions">
              {/* Bouton de suppression (soft UX, hard delete côté backend) */}
              <button
                onClick={handleDelete}
                className="btn btn-warning"
                disabled={deleteMutation.isPending}
                title="Supprimer l'activité (ne sera plus visible pour les participants)"
              >
                {deleteMutation.isPending ? '⏳ Suppression...' : '❌ Supprimer l\'activité'}
              </button>
              <Link
                to={`/activities/${id}/edit`}
                className="btn btn-outline"
                title="Modifier les détails de l'activité"
              >
                ✏️ Modifier
              </Link>
              {ENABLE_ACTIVITY_HARD_DELETE && (
                <button
                  onClick={handleDelete}
                  className="btn btn-danger"
                  disabled={deleteMutation.isPending}
                  title="Supprimer définitivement cette activité (irréversible)"
                >
                  {deleteMutation.isPending ? 'Suppression...' : 'Supprimer définitivement'}
                </button>
              )}
            </div>
          )}
        </div>

        {activity?.id && (
          <div className="activity-qr-share" aria-live="polite">
            <div className="activity-qr-share__media">
              {qrCodeDataUrl ? (
                <img
                  src={qrCodeDataUrl}
                  alt="QR code de partage de l'activité"
                  width="140"
                  height="140"
                />
              ) : (
                <div className="activity-qr-share__loading">QR...</div>
              )}
            </div>
            <div className="activity-qr-share__content">
              <h3>Montre ça au parc</h3>
              <p>Scanne pour rejoindre direct depuis mobile.</p>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={async () => {
                  try {
                    await copyToClipboard(getPublicActivityUrl(activity.id))
                    toast.success('Lien court copié')
                  } catch {
                    toast.error('Copie impossible')
                  }
                }}
              >
                Copier le lien court
              </button>
            </div>
          </div>
        )}

        <div className="activity-detail-card">
          <div className="activity-header">
            <h1>{activity.title}</h1>
            <div className="activity-badges">
              <span className="activity-type">{getActivityTypeLabel(activity.activity_type)}</span>
              {/* 🔥 NOUVEAU : Badge de statut de l'activité */}
              {activity.status === 'cancelled' && (
                <span className="activity-status cancelled" title="Cette activité a été annulée par l'organisateur">
                  ❌ Annulée
                </span>
              )}
              {activity.status === 'completed' && (
                <span className="activity-status completed" title="Cette activité est terminée">
                  ✅ Terminée
                </span>
              )}
              {activity.status === 'scheduled' && (
                <span className="activity-status scheduled" title="Cette activité est planifiée">
                  Planifiée
                </span>
              )}
            </div>
          </div>

          {activity.description && (
            <div className="activity-description-section">
              <h3>Description</h3>
              <p>{activity.description}</p>
            </div>
          )}

          <div className="activity-info-grid">
            <div className="info-item">
              <strong>Date et heure:</strong>
              <span>{new Date(activity.activity_date).toLocaleString('fr-FR')}</span>
            </div>
            {activity.duration_minutes && (
              <div className="info-item">
                <strong>Durée:</strong>
                <span>{activity.duration_minutes} minutes</span>
              </div>
            )}
            {activity.location_name && (
              <div className="info-item">
                <strong>Lieu:</strong>
                <span>{activity.location_name}</span>
              </div>
            )}
            <div className="info-item">
              <strong>Participants:</strong>
              <span>{acceptedParticipants.length} / {activity.max_participants}</span>
            </div>
          </div>

          {activity.location_latitude && activity.location_longitude && (() => {
            const lat = Number(activity.location_latitude)
            const lon = Number(activity.location_longitude)
            // Vérifier que les coordonnées sont valides
            if (isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
              return null
            }
            return (
              <div className="activity-map-section">
                <h3>Localisation</h3>
                {activity.location_name && (
                  <p className="location-name">{activity.location_name}</p>
                )}
                <MapContainer
                  key={`activity-map-${activity.id}-${lat}-${lon}`}
                  center={[lat, lon]}
                  zoom={13}
                  style={{ height: '300px', width: '100%', borderRadius: '12px' }}
                  {...defaultMapOptions}
                >
                  <TileLayer
                    url={osmTileUrl}
                    {...tileLayerOptions}
                    errorTileUrl="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='256' height='256'%3E%3Crect fill='%23ddd' width='256' height='256'/%3E%3Ctext x='50%25' y='50%25' text-anchor='middle' dy='.3em' fill='%23999'%3ETuile non disponible%3C/text%3E%3C/svg%3E"
                  />
                  <Marker
                    position={[lat, lon]}
                    icon={createInwoofIcon('#E46A4E')}
                  >
                    <Popup>
                      <strong>{activity.title}</strong>
                      {activity.location_name && (
                        <>
                          <br />
                          {activity.location_name}
                        </>
                      )}
                      {activity.location_address && (
                        <>
                          <br />
                          <small>{activity.location_address}</small>
                        </>
                      )}
                    </Popup>
                  </Marker>
                </MapContainer>
              </div>
            )
          })()}

          <div className="activity-owner-section">
            <h3>Organisateur</h3>
            <div className="owner-info">
              {activity.owner_picture && (
                <LazyImage
                  src={getImageUrl(activity.owner_picture)}
                  alt={`${activity.owner_first_name} ${activity.owner_last_name}`}
                  className="owner-avatar"
                  placeholder={`${activity.owner_first_name?.[0] || ''}${activity.owner_last_name?.[0] || ''}`}
                />
              )}
              <div>
                <p className="owner-name">
                  {activity.owner_first_name} {activity.owner_last_name}
                </p>
                {/* Afficher tous les chiens organisateurs (participants du créateur) */}
                {/* {(() => {
                  const ownerPets = acceptedParticipants.filter(
                    p => p.user_id === activity.user_id && p.status === 'accepted'
                  )
                  if (ownerPets.length > 0) {
                    return (
                      <div className="owner-pets">
                        {ownerPets.map((pet) => (
                          <Link
                            key={pet.pet_id}
                            to={`/pets/${pet.pet_id}`}
                            className="btn btn-ghost btn-sm"
                            style={{ marginRight: '0.5rem', marginTop: '0.5rem' }}
                          >
                            {pet.pet_picture && (
                              <LazyImage
                                src={getImageUrl(pet.pet_picture)}
                                alt={pet.pet_name}
                                className="pet-avatar-tiny"
                                placeholder="🐾"
                                style={{ width: '20px', height: '20px', borderRadius: '50%', marginRight: '0.25rem', display: 'inline-block', verticalAlign: 'middle' }}
                              />
                            )}
                            {pet.pet_name || 'Voir le chien'}
                          </Link>
                        ))}
                      </div>
                    )
                  } else if (!isOwner && activity?.pet_id) {
                    // Fallback : afficher le pet_id principal si aucun participant trouvé
                    return (
                      <Link
                        to={`/pets/${activity.pet_id}`}
                        className="btn btn-ghost btn-sm"
                      >
                        Voir le chien
                      </Link>
                    )
                  }
                  return null
                })()} */}
              </div>
            </div>
          </div>

          {acceptedParticipants.length > 0 && (
            <div className="participants-section">
              <h3>Participants ({acceptedParticipants.length})</h3>
              <div className="participants-list">
                {acceptedParticipants.map((participant) => (
                  <div
                    key={participant.id}
                    className="participant-card"
                  >
                    <div className="participant-header">
                      {participant.profile_picture_url && (
                        <LazyImage
                          src={getImageUrl(participant.profile_picture_url)}
                          alt={`${participant.first_name} ${participant.last_name}`}
                          className="participant-avatar"
                          placeholder={`${participant.first_name?.[0] || ''}${participant.last_name?.[0] || ''}`}
                        />
                      )}
                      <div className="participant-info"> 
                        <p className="participant-name">
                          {participant.first_name} {participant.last_name}
                        </p>
                        {participant.pet_picture && (
                          <div className="participant-pet">
                            <LazyImage
                              src={getImageUrl(participant.pet_picture)}
                              alt={participant.pet_name}
                              className="pet-avatar-small"
                              placeholder="🐾"
                            />
                            <span>{participant.pet_name}</span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="participant-actions">
                      {/* Bouton pour voir le chien participant - navigation directe comme dans la version qui marche */}
                      {participant.pet_id && (
                        <Link
                          to={`/pets/${participant.pet_id}`}
                          className="btn btn-outline btn-sm"
                        >
                          Voir le chien
                        </Link>
                      )}
                      {/* Actions réservées à l'organisateur */}
                      {isOwner && (() => {
                        // Trouver la conversation avec ce participant
                        const conversation = activity?.conversations?.find(
                          c => c.participant_user_id === participant.user_id
                        )
                        return conversation ? (
                          <Link
                            to={`/chat/${conversation.id}?type=activity`}
                            className="btn btn-primary btn-sm"
                          >
                            Discuter
                          </Link>
                        ) : null
                      })()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* CORRECTION UX : Section participation - seulement si on n'est pas le créateur */}
          {!isOwner && (
            <div className="activity-participation-section">
              {isParticipating && currentParticipant ? (
                <div className="already-participating">
                  <div className="participation-status">
                    <div className="status-icon">✅</div>
                    <div className="status-content">
                      <h3>Tu participes a cette activite</h3>
                      <p>Tu es inscrit avec {currentParticipant.pet_name || 'ton animal'}</p>
                    </div>
                  </div>
                  <div className="participation-actions">
                    {activity?.conversation_id && (
                      <Link
                        to={`/chat/${activity.conversation_id}?type=activity`}
                        className="btn btn-primary"
                      >
                        <span className="btn-icon">Chat</span>
                        <span>Discuter avec l'organisateur</span>
                      </Link>
                    )}
                    <button
                      onClick={handleLeave}
                      className={`btn btn-outline btn-danger ${isLeaving ? 'processing' : ''}`}
                      disabled={isLeaving || isJoining}
                    >
                      {isLeaving ? (
                        <>
                          <span className="spinner-small"></span>
                          <span>Annulation...</span>
                        </>
                      ) : (
                        <>
                          <span className="btn-icon">❌</span>
                          <span>Annuler ma participation</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="join-section" ref={joinSectionRef}>
                  <div className="join-header">
                    <h3>Participer à cette activité</h3>
                    <p className="join-subtitle">
                      {acceptedParticipants.length >= activity.max_participants ? (
                        <span className="full-activity">
                          <span className="full-icon">🔒</span>
                          Cette activité est complète
                        </span>
                      ) : (
                        <span className="spots-available">
                          <span className="spots-icon">📍</span>
                          Il reste {activity.max_participants - acceptedParticipants.length} place{activity.max_participants - acceptedParticipants.length > 1 ? 's' : ''}
                        </span>
                      )}
                    </p>
                  </div>
                  {myPets.length > 0 ? (
                    <div className="join-form">
                      <div className="form-group">
                        <label>
                          <span className="label-icon">🐾</span>
                          Animaux participants (obligatoire)
                        </label>
                        <div className="pets-selection">
                          {myPets.map((pet) => {
                            const isSelected = selectedPetId === pet.id || (Array.isArray(selectedPetId) && selectedPetId.includes(pet.id))
                            // Vérifier si ce chien participe déjà
                            const isAlreadyParticipating = acceptedParticipants.some(
                              p => p.user_id === user?.id && p.pet_id === pet.id && p.status === 'accepted'
                            )
                            const isDisabled = acceptedParticipants.length >= activity.max_participants || isJoining || isAlreadyParticipating
                            return (
                              <label 
                                key={pet.id} 
                                className={`pet-checkbox-label ${isSelected ? 'selected' : ''} ${isAlreadyParticipating ? 'already-participating' : ''}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      // Ajouter le chien à la sélection (éviter les doublons)
                                      const currentIds = Array.isArray(selectedPetId) 
                                        ? selectedPetId 
                                        : selectedPetId 
                                          ? [selectedPetId] 
                                          : []
                                      // Ne pas ajouter si déjà présent
                                      if (!currentIds.includes(pet.id)) {
                                        setSelectedPetId([...currentIds, pet.id])
                                      }
                                    } else {
                                      // Retirer le chien de la sélection
                                      const currentIds = Array.isArray(selectedPetId)
                                        ? selectedPetId
                                        : selectedPetId
                                          ? [selectedPetId]
                                          : []
                                      const newSelection = currentIds.filter(id => id !== pet.id)
                                      // Retourner null si vide, sinon le tableau ou l'ID unique
                                      setSelectedPetId(newSelection.length === 0 ? null : newSelection.length === 1 ? newSelection[0] : newSelection)
                                    }
                                  }}
                                  disabled={isDisabled}
                                />
                                <div className="pet-checkbox-content">
                                  {pet.profile_picture_url ? (
                                    <div className="pet-checkbox-avatar">
                                      <LazyImage
                                        src={getImageUrl(pet.profile_picture_url)}
                                        alt={pet.name}
                                        placeholder="🐾"
                                      />
                                    </div>
                                  ) : (
                                    <div className="pet-checkbox-avatar" style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      backgroundColor: '#f0f0f0',
                                      fontSize: '2rem'
                                    }}>
                                      Pet
                                    </div>
                                  )}
                                  <span className="pet-checkbox-text">{pet.name}</span>
                                </div>
                              </label>
                            )
                          })}
                        </div>
                        <small style={{ color: '#666', fontSize: '0.875rem', display: 'block', marginTop: '0.5rem' }}>
                          Tu peux selectionner plusieurs animaux pour participer a cette activite.
                        </small>
                      </div>
                      <button
                        onClick={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          handleJoin()
                        }}
                        className={`btn btn-primary btn-large ${isJoining ? 'processing' : ''} ${acceptedParticipants.length >= activity.max_participants ? 'btn-disabled' : ''}`}
                        disabled={isJoining || isLeaving || (!selectedPetId && (!Array.isArray(selectedPetId) || selectedPetId.length === 0)) || acceptedParticipants.length >= activity.max_participants || serverParticipation}
                        title={(!selectedPetId && (!Array.isArray(selectedPetId) || selectedPetId.length === 0)) ? 'Veuillez sélectionner au moins un animal' : acceptedParticipants.length >= activity.max_participants ? 'Activité complète' : serverParticipation ? 'Tu participez déjà' : ''}
                      >
                        {isJoining ? (
                          <>
                            <span className="spinner-small"></span>
                            <span>Participation en cours...</span>
                          </>
                        ) : acceptedParticipants.length >= activity.max_participants ? (
                          <>
                            <span className="btn-icon">🔒</span>
                            <span>Activité complète</span>
                          </>
                        ) : (
                          <>
                            <span className="btn-icon">✓</span>
                            <span>Je participe</span>
                          </>
                        )}
                      </button>
                    </div>
                  ) : (
                    <div className="no-pets-message">
            <div className="no-pets-icon">Pet</div>
                      <p>Tu dois avoir au moins un animal pour participer a une activite.</p>
                      <Link to="/pets/new" className="btn btn-primary">
                        Créer un animal
                      </Link>
                    </div>
                  )}
                </div> 
              )}
            </div>
          )}
        </div>
      </div>
        {/* Modale légère pour afficher le profil d'un chien participant.
            IMPORTANT : plus d'overlay plein écran pour ne jamais bloquer la navigation globale. */}
        {/* CRITIQUE : Ne pas afficher la modale si on n'est plus sur cette route */}
        {petProfileId && isOnActivityRoute && (
          <div className="pet-profile-modal-container">
            <div className="pet-profile-modal">
              <div className="pet-profile-modal-header">
                <h3>Profil du chien</h3>
                <button
                  type="button"
                  className="pet-profile-modal-close"
                  onClick={() => setPetProfileId(null)}
                  aria-label="Fermer"
                >
                  ✕
                </button>
              </div>
              <div className="pet-profile-modal-content">
                {isLoadingPetProfile && (
                  <p>Chargement du profil...</p>
                )}
                {petProfileError && (
                  <p style={{ color: '#b91c1c' }}>
                    Impossible de charger ce profil.
                  </p>
                )}
                {petProfileData?.data && !isLoadingPetProfile && !petProfileError && (
                  <>
                    <div className="pet-profile-modal-main">
                      {petProfileData.data.profile_picture_url && (
                        <LazyImage
                          src={getImageUrl(petProfileData.data.profile_picture_url)}
                          alt={petProfileData.data.name}
                          className="pet-profile-modal-avatar"
                          placeholder="🐾"
                        />
                      )}
                      <div className="pet-profile-modal-info">
                        <h4>{petProfileData.data.name}</h4>
                        <p>
                          {petProfileData.data.breed || 'Race non précisée'} ·{' '}
                          {petProfileData.data.age || 'Âge non précisé'}
                        </p>
                        {petProfileData.data.owner_city && (
                          <p style={{ fontSize: '0.9rem', color: '#4b5563' }}>
                            Ville : {petProfileData.data.owner_city}
                          </p>
                        )}
                      </div>
                    </div>
                    {petProfileData.data.description && (
                      <p className="pet-profile-modal-description">
                        {decodeHtmlEntities(petProfileData.data.description)}
                      </p>
                    )}
                  </>
                )}
              </div>
              <div className="pet-profile-modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setPetProfileId(null)}
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        )}
    </div>
  )
}


