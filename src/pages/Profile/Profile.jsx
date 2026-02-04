import { useState, useMemo } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { userApi, petApi, activityApi, authApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { getImageUrl } from '@/lib/imageUtils'
import { suggestCities } from '@/lib/geocoding'
import { debounce } from '@/lib/utils.js'
import LazyImage from '@/components/LazyImage/LazyImage'
import { useInstantSync } from '@/hooks/useInstantSync'
import { usePageSync } from '@/hooks/usePageSync'
import toast from 'react-hot-toast'
import './Profile.scss'

export default function Profile() {
  // 🔥 INSTANTANÉ : Synchronisation automatique avec le cache React Query
  useInstantSync()
  
  // 🔥 INSTANTANÉ : Écouter les changements dans le cache pour mise à jour immédiate
  usePageSync(['profile', 'user-profile', 'user-settings'])
  
  const [searchParams] = useSearchParams()
  const userIdParam = searchParams.get('user_id')
  const activityPetIdParam = searchParams.get('activity_pet_id')
  const activityIdParam = searchParams.get('activity_id')
  const hasUserIdParam = userIdParam !== null && userIdParam !== undefined
  const parsedUserId = hasUserIdParam ? Number(userIdParam) : null
  const targetUserId = hasUserIdParam && Number.isFinite(parsedUserId) ? parsedUserId : null
  const { user, updateUser } = useAuthStore()
  const queryClient = useQueryClient()
  const [isEditing, setIsEditing] = useState(false)
  const [isUploadingPicture, setIsUploadingPicture] = useState(false)
  const [citySuggestions, setCitySuggestions] = useState([])
  const [isSuggestingCity, setIsSuggestingCity] = useState(false)
  const [formData, setFormData] = useState({
    first_name: user?.first_name || '',
    last_name: user?.last_name || '',
    phone_number: user?.phone_number || '',
    city: user?.city || '',
  })

  const debouncedCitySuggest = useMemo(
    () =>
      debounce(async (value) => {
        const trimmed = value?.trim()
        if (!trimmed || trimmed.length < 2) {
          setCitySuggestions([])
          setIsSuggestingCity(false)
          return
        }
        setIsSuggestingCity(true)
        const results = await suggestCities(trimmed, 'FR', 6)
        setCitySuggestions(results)
        setIsSuggestingCity(false)
      }, 300),
    []
  )

  const activityPetId = activityPetIdParam ? Number(activityPetIdParam) : null
  const activityId = activityIdParam ? Number(activityIdParam) : null
  const isViewingOtherProfile = targetUserId !== null && targetUserId !== user?.id

  // Charger les chiens de l'utilisateur si on regarde un autre profil
  const { data: petsData, error: petsError } = useQuery({
    queryKey: ['pets', { user_id: targetUserId }],
    queryFn: () => petApi.getAll({ user_id: targetUserId }),
    enabled: !!isViewingOtherProfile && !!targetUserId,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchOnMount: 'always',
    retry: 1,
    useErrorBoundary: false,
    throwOnError: false,
    gcTime: 2 * 60 * 1000,
  })

  // Charger les données de l'activité si activity_id est fourni
  const { data: activityData, error: activityError } = useQuery({
    queryKey: ['activity', activityId],
    queryFn: async () => {
      if (!activityId || !Number.isFinite(activityId)) {
        throw new Error('Invalid activity ID')
      }
      return activityApi.getOne(activityId)
    },
    enabled: !!activityId && Number.isFinite(activityId) && !!isViewingOtherProfile && !!targetUserId,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: 'always',
    retry: 1,
    useErrorBoundary: false,
    throwOnError: false,
    gcTime: 2 * 60 * 1000,
  })

  // Filtrer les chiens selon le contexte
  const displayedPets = useMemo(() => {
    try {
      const pets = petsData?.data
      if (!pets || !Array.isArray(pets)) return []
      
      // Si on a un activity_pet_id, ne montrer que ce chien spécifique
      if (activityPetId && Number.isFinite(activityPetId)) {
        const filtered = pets.filter(pet => pet.id === activityPetId)
        return filtered
      }
      
      // Si on a un activity_id, filtrer pour ne montrer que les chiens participants
      if (activityId && Number.isFinite(activityId) && activityData?.data) {
        const activity = activityData.data
        const participants = activity.participants || []
        
        // Récupérer tous les pet_id des participants acceptés pour cet utilisateur
        const participatingPetIds = participants
          .filter(p => p.user_id === targetUserId && p.status === 'accepted')
          .map(p => p.pet_id)
          .filter(id => id !== null && id !== undefined)
        
        // Si on a des chiens participants, ne montrer que ceux-là
        if (participatingPetIds.length > 0) {
          return pets.filter(pet => participatingPetIds.includes(pet.id))
        }
        
        // Si aucun chien participant trouvé, retourner un tableau vide
        return []
      }
      
      // Sinon, montrer tous les chiens
      return pets
    } catch (error) {
      // 🔥 FIX P2 : Utiliser logger au lieu de console.error
      import('@/lib/logger').then(({ default: logger }) => {
        logger.error('Erreur lors du filtrage des chiens:', error)
      }).catch(() => {
        // Logger déjà géré dans le then, pas besoin de fallback
      })
      // En cas d'erreur, retourner un tableau vide pour éviter de casser l'UI
      return []
    }
  }, [petsData, activityPetId, activityId, activityData, targetUserId])

  const { data: profileData, isLoading: isLoadingProfile, error: profileError } = useQuery({
    queryKey: ['user', targetUserId ?? 'current'],
    queryFn: () => userApi.getProfile(targetUserId || undefined),
    enabled: !!user && (!hasUserIdParam || targetUserId !== null), // Si param invalide, ne pas requêter
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
    useErrorBoundary: false,
    throwOnError: false,
    gcTime: 2 * 60 * 1000,
  })

  const { data: statsData } = useQuery({
    queryKey: ['user-stats', targetUserId],
    queryFn: () => userApi.getStats(),
    enabled: !!user && !isViewingOtherProfile, // Pas de stats pour les autres profils
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
    gcTime: 2 * 60 * 1000,
  })

  const updateMutation = useMutation({
    mutationFn: async (data) => {
      return await userApi.updateProfile(data)
    },
    onMutate: async (data) => {
      await queryClient.cancelQueries({ queryKey: ['user'] })
      const previousProfile = queryClient.getQueryData(['user'])
      queryClient.setQueryData(['user'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: { ...oldData.data, ...data }
        }
      })
      updateUser({ ...user, ...data })
      return { previousProfile }
    },
    onSuccess: (response) => {
      if (response.success && response.data) {
        updateUser(response.data)
        // CRITIQUE : Invalider toutes les queries concernées pour synchroniser toutes les pages
        queryClient.invalidateQueries({ queryKey: ['user'], refetchType: 'active', exact: false })
        queryClient.invalidateQueries({ queryKey: ['profile'], refetchType: 'active', exact: false })
        queryClient.invalidateQueries({ queryKey: ['user-profile'], refetchType: 'active', exact: false })
        queryClient.invalidateQueries({ queryKey: ['matches'], refetchType: 'active', exact: false })
        toast.success('Profil mis à jour', { duration: 2000 })
        setIsEditing(false)
      } else {
        toast.error('Réponse inattendue du serveur')
      }
    },
    onError: (error, variables, context) => {
      if (context?.previousProfile) {
        queryClient.setQueryData(['user'], context.previousProfile)
      }
      if (user) {
        updateUser(user)
      }
      toast.error(error.response?.data?.error || error.message || 'Erreur lors de la mise à jour')
    },
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    updateMutation.mutate(formData)
  }

  const pictureMutation = useMutation({
    mutationFn: async (file) => {
      setIsUploadingPicture(true)
      const response = await userApi.updateProfilePicture(file)
      setIsUploadingPicture(false)
      return response
    },
    onMutate: async (file) => {
      await queryClient.cancelQueries({ queryKey: ['user'] })
      const previousProfile = queryClient.getQueryData(['user'])
      const tempUrl = URL.createObjectURL(file)
      queryClient.setQueryData(['user'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: { ...oldData.data, profile_picture_url: tempUrl }
        }
      })
      updateUser({ ...user, profile_picture_url: tempUrl })
      return { previousProfile, tempUrl }
    },
    onSuccess: (response) => {
      if (response.success && response.data) {
        // Récupérer l'URL complète depuis la réponse
        const profilePictureUrl = response.data.profile_picture_url || response.data.profile_picture_url
        
        // Ajouter un timestamp pour forcer le rechargement de l'image
        const imageUrl = profilePictureUrl 
          ? `${profilePictureUrl}?v=${Date.now()}`
          : null
        
        const updatedUser = {
          ...user,
          ...response.data,
          profile_picture_url: imageUrl
        }
        
        // Mettre à jour le store immédiatement
        updateUser(updatedUser)
        
        // Mettre à jour le cache avec la nouvelle URL versionnée
        queryClient.setQueryData(['user'], (oldData) => {
          if (!oldData?.data) return { data: updatedUser }
          return {
            ...oldData,
            data: { ...oldData.data, ...updatedUser }
          }
        })
        
        // Invalider toutes les queries qui utilisent l'utilisateur
        queryClient.invalidateQueries({ queryKey: ['user'] })
        queryClient.invalidateQueries({ queryKey: ['pets'] })
        queryClient.invalidateQueries({ refetchType: 'active' })
        
        toast.success('Photo de profil mise à jour')
      } else {
        toast.error('Réponse inattendue du serveur pour la photo de profil')
      }
    },
    onError: (error, variables, context) => {
      setIsUploadingPicture(false)
      if (context?.previousProfile) {
        queryClient.setQueryData(['user'], context.previousProfile)
      }
      if (context?.tempUrl) {
        URL.revokeObjectURL(context.tempUrl)
      }
      if (user) {
        updateUser(user)
      }
      toast.error(error.response?.data?.error || error.message || 'Erreur lors du téléversement')
    },
  })

  const handleProfilePictureChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith('image/')) {
      toast.error('Le fichier sélectionné doit être une image')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('L’image est trop volumineuse (max 15 Mo)')
      return
    }

    pictureMutation.mutate(file)
  }

  const sendVerificationMutation = useMutation({
    mutationFn: () => authApi.sendVerificationEmail(),
    onSuccess: (res) => {
      toast.success(res?.message || 'Un email de vérification a été envoyé. Consultez votre boîte de réception.')
      queryClient.invalidateQueries({ queryKey: ['profile', 'user-profile'] })
      if (user) updateUser({ ...user, is_verified: 0 })
    },
    onError: (err) => {
      toast.error(err.response?.data?.error || err.message || 'Impossible d\'envoyer l\'email.')
    },
  })

  const profile = profileData?.data || (isViewingOtherProfile ? null : user)
  const stats = statsData?.data
  const isVerified =
    profile?.is_verified === true ||
    profile?.is_verified === 1 ||
    profile?.is_verified === '1'

  // ID invalide dans l'URL
  if (hasUserIdParam && targetUserId === null) {
    return (
      <div className="profile-page">
        <div className="container">
          <div className="empty-state">
            <h2>Profil introuvable</h2>
            <p>Identifiant utilisateur invalide.</p>
          </div>
        </div>
      </div>
    )
  }

  // 🔥 FEEDBACK INSTANTANÉ : Gestion d'erreur avec retry
  if (profileError || petsError || activityError) {
    // 🔥 FIX P2 : Utiliser logger au lieu de console.error
    import('@/lib/logger').then(({ default: logger }) => {
      if (profileError) {
        logger.error('Profile error:', profileError)
      }
      if (petsError) {
        logger.error('Pets error:', petsError)
      }
      if (activityError) {
        logger.error('Activity error:', activityError)
      }
    }).catch(() => {
      // Logger déjà géré dans le then, pas besoin de fallback
    })
    
    const errMsg = profileError?.response?.data?.error || profileError?.message
      || petsError?.response?.data?.error || petsError?.message
      || activityError?.response?.data?.error || activityError?.message
      || 'Impossible de charger le profil'
    return (
      <div className="profile-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">⚠️</div>
            <h2>Erreur de chargement</h2>
            <p style={{ marginBottom: '1rem', color: '#6B7280' }}>{errMsg}</p>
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
                window.location.reload()
              }}
              className="btn btn-primary"
              aria-label="Réessayer de charger le profil"
            >
              🔄 Réessayer
            </button>
            {import.meta.env.DEV && (
              <details style={{ marginTop: '1rem', textAlign: 'left' }}>
                <summary>Détails (dev uniquement)</summary>
                <pre style={{ fontSize: '0.75rem', overflow: 'auto' }}>
                  {JSON.stringify({ profileError, petsError, activityError }, null, 2)}
                </pre>
              </details>
            )}
          </div>
        </div>
      </div>
    )
  }

  // 🔥 FEEDBACK INSTANTANÉ : État de chargement avec skeleton
  if (isLoadingProfile && isViewingOtherProfile) {
    return (
      <div className="profile-page">
        <div className="container">
          <div className="loading-state" style={{ textAlign: 'center', padding: '3rem 0' }}>
            <div className="spinner-large" style={{ margin: '0 auto' }}></div>
            <p style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#1F2937' }}>Chargement du profil...</p>
            <small style={{ opacity: 0.7, color: '#6B7280' }}>Cela ne prend que quelques instants</small>
          </div>
        </div>
      </div>
    )
  }

  if (isViewingOtherProfile && !profile && !isLoadingProfile) {
    return (
      <div className="profile-page">
        <div className="container">
          <div className="empty-state">
            <h2>Profil introuvable</h2>
            <p>L'utilisateur demandé n'existe pas ou n'est plus accessible.</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="profile-page">
      <div className="container">
        <header className="profile-page-header">
          <h1>Mon profil</h1>
          <p className="profile-page-subtitle">
            Gérez vos informations publiques, votre photo et visualisez les chiens associés à votre compte.
            Ces éléments sont utilisés dans le matching, les activités et les messages.
          </p>
        </header>

        {!isViewingOtherProfile && !profile?.profile_picture_url && (
          <div className="card profile-warning-card">
            <div className="card-body">
              <h3>Ajoutez une photo de profil</h3>
              <p>
                Une photo claire de vous aide les autres propriétaires à vous identifier et renforce la confiance.
              </p>
            </div>
          </div>
        )}

        {!isViewingOtherProfile && !isVerified && (
          <div className="card profile-verification-card">
            <div className="card-body">
              <h3>Vérification du compte</h3>
              <p>
                En demandant la vérification, vous recevrez un email avec un lien pour confirmer votre adresse. Cela renforce la confiance sur votre profil.
              </p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={sendVerificationMutation.isPending}
                onClick={() => sendVerificationMutation.mutate()}
              >
                {sendVerificationMutation.isPending ? 'Envoi...' : 'Demander un email de vérification'}
              </button>
            </div>
          </div>
        )}

        <div className="profile-header">
          <div className="profile-avatar">
            {getImageUrl(profile?.profile_picture_url) ? (
              <LazyImage 
                src={getImageUrl(profile.profile_picture_url)} 
                alt={profile.first_name}
                className="profile-picture"
                placeholder={`${profile?.first_name?.[0] || ''}${profile?.last_name?.[0] || ''}`}
                key={profile?.profile_picture_url} // Force le re-render si l'URL change
              />
            ) : null}
            {!getImageUrl(profile?.profile_picture_url) && (
              <div className="avatar-placeholder">
                {profile?.first_name?.[0]}{profile?.last_name?.[0]}
              </div>
            )}
          </div>
          <div className="profile-info">
            <h1>
              {profile?.first_name} {profile?.last_name}
              <span className={`verification-badge ${isVerified ? 'is-verified' : 'is-unverified'}`}>
                {isVerified ? '✔ Vérifié' : 'Non vérifié'}
              </span>
            </h1>
            <p className="profile-email">{profile?.email}</p>
            <p className="profile-city">{profile?.city || 'Ville non renseignée'}</p>
            {!isViewingOtherProfile && (
            <div className="profile-picture-upload">
              <label className="btn btn-outline btn-sm">
                {profile?.profile_picture_url ? 'Changer la photo' : 'Ajouter une photo'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleProfilePictureChange}
                  disabled={isUploadingPicture || pictureMutation.isPending}
                  style={{ display: 'none' }}
                />
              </label>
              {isUploadingPicture && <span className="upload-hint">Téléversement en cours...</span>}
            </div>
            )}
          </div>
          {!isViewingOtherProfile && (
          <button
            onClick={() => {
              if (!isEditing && profile) {
                // Remplir le formulaire lorsqu'on entre en mode édition
                setFormData({
                  first_name: profile.first_name || '',
                  last_name: profile.last_name || '',
                  phone_number: profile.phone_number || '',
                  city: profile.city || '',
                })
              }
              setIsEditing(!isEditing)
            }}
            className="btn btn-outline"
          >
            {isEditing ? 'Annuler' : 'Modifier'}
          </button>
          )}
        </div>

        {!isViewingOtherProfile && isEditing ? (
          <div className="card">
            <form onSubmit={handleSubmit} className="profile-form">
              <div className="form-group">
                <label>Prénom</label>
                <input
                  type="text"
                  value={formData.first_name}
                  onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Nom</label>
                <input
                  type="text"
                  value={formData.last_name}
                  onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Téléphone (optionnel)</label>
                <input
                  type="tel"
                  value={formData.phone_number}
                  onChange={(e) => setFormData({ ...formData, phone_number: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Ville (obligatoire pour le matching)</label>
                <input
                  type="text"
                  value={formData.city}
                  onChange={(e) => {
                    const nextValue = e.target.value
                    setFormData({ ...formData, city: nextValue })
                    debouncedCitySuggest(nextValue)
                  }}
                  list="profile-city-suggestions"
                />
                <datalist id="profile-city-suggestions">
                  {citySuggestions.map((suggestion) => (
                    <option key={`${suggestion.city}-${suggestion.postalCode}`} value={suggestion.city} label={suggestion.label} />
                  ))}
                </datalist>
                <small>
                  {isSuggestingCity
                    ? 'Recherche de suggestions…'
                    : 'Commencez à taper pour voir des suggestions de ville.'}
                </small>
                <small>La ville est requise pour accéder au matching.</small>
              </div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={updateMutation.isPending}
              >
                {updateMutation.isPending ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </form>
          </div>
        ) : (
          <div className="card">
            <div className="card-body">
              <h3>Informations personnelles</h3>
              <div className="info-row">
                <span className="info-label">Email:</span>
                <span>{profile?.email}</span>
              </div>
              <div className="info-row">
                <span className="info-label">Téléphone:</span>
                <span>{profile?.phone_number || 'Non renseigné'}</span>
              </div>
              <div className="info-row">
                <span className="info-label">Ville:</span>
                <span>{profile?.city || 'Non renseignée'}</span>
              </div>
              <div className="info-row">
                <span className="info-label">Type de compte:</span>
                <span>{profile?.user_type || 'owner'}</span>
              </div>
            </div>
          </div>
        )}

        {stats && (
          <div className="card profile-stats">
            <div className="card-body">
              <h3>Statistiques de profil</h3>
              <div className="stats-grid">
                <div className="stat-item">
                  <span className="stat-value">{stats.profile_views}</span>
                  <span className="stat-label"> Vues de profil</span>
                </div>
                <div className="stat-item">
                  <span className="stat-value">{stats.likes_received}</span>
                  <span className="stat-label"> Likes reçus</span>
                </div>
                <div className="stat-item">
                  <span className="stat-value">{stats.active_matches}</span>
                  <span className="stat-label"> Matches actifs</span>
                </div>
                <div className="stat-item">
                  <span className="stat-value">{stats.messages_sent}</span>
                  <span className="stat-label"> Messages envoyés</span>
                </div>
                <div className="stat-item">
                  <span className="stat-value">{stats.messages_received}</span>
                  <span className="stat-label"> Messages reçus</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Mise en avant des avantages Premium depuis le profil */}
        {!isViewingOtherProfile && (
          <div className="card profile-premium-advantages">
            <div className="card-body">
              <h3>Avantages Premium</h3>
              <p className="premium-intro">
                Premium est pensé pour augmenter la visibilité de vos profils, vos chances de match
                et le confort d’utilisation au quotidien.
              </p>
              <div className="premium-advantages-grid">
                <div className="advantage-item">
                  <span className="advantage-icon">💎</span>
                  <div>
                    <h4>Plus de visibilité</h4>
                    <p>Badge Premium, mise en avant régulière et priorité dans le matching.</p>
                  </div>
                </div>
                <div className="advantage-item">
                  <span className="advantage-icon">💕</span>
                  <div>
                    <h4>Plus de matches</h4>
                    <p>Swipes illimités, filtres avancés et accès à “Qui m’a liké ?”.</p>
                  </div>
                </div>
                <div className="advantage-item">
                  <span className="advantage-icon">🐶</span>
                  <div>
                    <h4>Plus de chiens & activités</h4>
                    <p>Plus d’animaux, plus de photos et davantage d’activités par mois.</p>
                  </div>
                </div>
              </div>
              <div className="premium-cta-row">
                <Link to="/subscription" className="btn btn-primary">
                  Découvrir Premium
                </Link>
                <Link to="/tarifs" className="btn btn-ghost btn-sm">
                  Comparer Gratuit vs Premium
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* Afficher les chiens de l'utilisateur si on regarde un autre profil */}
        {isViewingOtherProfile && (
          <div className="card profile-pets">
            <div className="card-body">
              <h3>
                {activityPetId 
                  ? 'Chien de l\'activité' 
                  : activityId 
                    ? displayedPets.length > 1 
                      ? `Chiens participants (${displayedPets.length})` 
                      : displayedPets.length === 1
                        ? 'Chien participant'
                        : 'Chiens participants'
                    : 'Ses chiens'}
              </h3>
              {displayedPets.length === 0 ? (
                <div className="empty-state small">
                  <p>
                    {activityId 
                      ? 'Aucun chien participant trouvé pour cette activité.' 
                      : "Aucun profil animal à afficher pour cet utilisateur."}
                  </p>
                </div>
              ) : (
                <>
                  <div className="pets-grid">
                    {displayedPets
                      .filter(pet => pet && pet.id && Number.isFinite(pet.id))
                      .map((pet) => (
                        <Link
                          key={pet.id}
                          to={`/pets/${pet.id}`}
                          className="pet-card-link"
                        >
                          <div className="pet-card">
                            {pet.profile_picture_url ? (
                              <LazyImage
                                src={getImageUrl(pet.profile_picture_url)}
                                alt={pet.name || 'Chien'}
                                className="pet-card-image"
                                placeholder="🐾"
                              />
                            ) : (
                              <div className="pet-card-placeholder">🐾</div>
                            )}
                            <div className="pet-card-info">
                              <h4>{pet.name || 'Sans nom'}</h4>
                              {pet.breed && <p className="pet-breed">{pet.breed}</p>}
                              {pet.age && <p className="pet-age">{pet.age} ans</p>}
                              {activityId && (
                                <p className="pet-activity-badge">✓ Participant</p>
                              )}
                            </div>
                          </div>
                        </Link>
                      ))}
                  </div>
                  {!activityPetId && !activityId && (
                    <div style={{ marginTop: '1rem', textAlign: 'center' }}>
                      <Link to={`/pets?user_id=${targetUserId}`} className="btn btn-outline btn-sm">
                        Voir tous les chiens
                      </Link>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

