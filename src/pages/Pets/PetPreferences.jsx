import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { petApi } from '@/services/api'
import { useActivePetStore } from '@/store/activePetStore'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import UpgradeModal from '@/components/Subscription/UpgradeModal'
import toast from 'react-hot-toast'
import './PetPreferences.scss'

export default function PetPreferences() {
  const { id } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { activePetId, updateActivePet } = useActivePetStore()
  const { isPremium, upgradeModal, setUpgradeModal } = useSubscriptionLimits()

  const { data: petData } = useQuery({
    queryKey: ['pet', id],
    queryFn: () => petApi.getOne(Number(id)),
  }) 

  const [formData, setFormData] = useState({
    preferred_size: 'any',
    preferred_type: 'any',
    preferred_gender: 'any',
    preferred_age_min: 0,
    preferred_age_max: 20,
    preferred_breeds: [],
    preferred_activities: [],
  })

  const hasHydratedRef = useRef(false)

  useEffect(() => {
    hasHydratedRef.current = false
  }, [id])

  useEffect(() => {
    if (hasHydratedRef.current || !petData?.data || Number(id) !== Number(petData.data.id)) return
    hasHydratedRef.current = true
    const prefs = petData.data.preferences
    if (!prefs) return
    const next = {
      preferred_size: prefs.preferred_size || 'any',
      preferred_type: prefs.preferred_type || 'any',
      preferred_gender: prefs.preferred_gender || 'any',
      preferred_age_min: prefs.preferred_age_min ?? 0,
      preferred_age_max: prefs.preferred_age_max ?? 20,
      preferred_breeds: prefs.preferred_breeds
        ? (typeof prefs.preferred_breeds === 'string'
          ? JSON.parse(prefs.preferred_breeds)
          : prefs.preferred_breeds)
        : [],
      preferred_activities: prefs.preferred_activities
        ? (typeof prefs.preferred_activities === 'string'
          ? JSON.parse(prefs.preferred_activities)
          : prefs.preferred_activities)
        : [],
    }
    queueMicrotask(() => setFormData(next))
  }, [id, petData])

  const updateMutation = useMutation({
    mutationFn: (data) => petApi.updatePreferences(Number(id), data),
    onMutate: async (newPreferences) => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['pet', id] })
      await queryClient.cancelQueries({ queryKey: ['pets'] })
      
      // Snapshot des valeurs précédentes
      const previousPet = queryClient.getQueryData(['pet', id])
      const previousPets = queryClient.getQueryData(['pets'])
      
      // CRITIQUE : Mise à jour optimiste IMMÉDIATE pour feedback instantané
      queryClient.setQueryData(['pet', id], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: {
            ...oldData.data,
            preferences: {
              ...oldData.data.preferences,
              ...newPreferences
            }
          }
        }
      })
      
      queryClient.setQueriesData(
        { queryKey: ['pets'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: oldData.data.map(p => 
              p.id === Number(id) 
                ? { ...p, preferences: { ...p.preferences, ...newPreferences } }
                : p
            )
          }
        }
      )
      
      return { previousPet, previousPets }
    },
    onSuccess: (_data, variables) => {
      toast.success('Préférences mises à jour', { duration: 2000 })
      // Synchroniser le store actif pour persistance instantanée (reload / réseau lent)
      if (activePetId === Number(id)) {
        const petData = queryClient.getQueryData(['pet', id])
        if (petData?.data) {
          updateActivePet({ ...petData.data, preferences: { ...petData.data.preferences, ...variables } })
        }
      }
      queryClient.invalidateQueries({ queryKey: ['pet', id], refetchType: 'active' })
      queryClient.invalidateQueries({ queryKey: ['pets'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['matching'], refetchType: 'active', exact: false })
      setTimeout(() => {
        navigate(`/pets/${id}`)
      }, 100)
    },
    onError: (error, variables, context) => {
      if (context?.previousPet) {
        queryClient.setQueryData(['pet', id], context.previousPet)
      }
      if (context?.previousPets) {
        queryClient.setQueryData(['pets'], context.previousPets)
      }
      const message = error.response?.data?.error ?? error.response?.data?.message ?? error.message ?? 'Erreur lors de la mise à jour'
      toast.error(message)
    },
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!isPremium) {
      setUpgradeModal({
        error: {
          message: 'Préférences avancées réservées aux Premium',
          upgrade_message: 'Fonctionnalité Premium : affinez les préférences de recherche (taille, âge, activités).',
        },
        upgradeAction: 'upgrade_to_premium',
      })
      return
    }
    updateMutation.mutate(formData)
  }

  const pet = petData?.data

  const activitiesOptions = [
    { value: 'group_walk', label: 'Promenade en groupe' },
    { value: 'playmate', label: 'Compagnon de jeu' },
    { value: 'breeding', label: 'Reproduction' },
    { value: 'social', label: 'Socialisation' },
    { value: 'sport', label: 'Activités sportives' },
    { value: 'owner_meet', label: 'Rencontre de propriétaires' },
    { value: 'training', label: 'Éducation / renforcement comportemental' },
  ]

  const toggleActivity = (value) => {
    setFormData((prev) => {
      const exists = prev.preferred_activities.includes(value)
      return {
        ...prev,
        preferred_activities: exists
          ? prev.preferred_activities.filter((v) => v !== value)
          : [...prev.preferred_activities, value],
      }
    })
  }

  return (
    <div className="pet-preferences-page">
      <div className="container">
        <h1>Préférences de {pet?.name}</h1>
        <p className="page-subtitle">
          Ajustez les critères pour affiner les suggestions. Vous pouvez revenir ici à tout moment.
        </p>

        {!isPremium && (
          <div className="premium-info-banner" style={{ marginBottom: '1.5rem' }}>
            <div className="info-icon">🔒</div>
            <div className="info-content">
              <h3>Fonctionnalité Premium</h3>
              <p>Les préférences avancées (taille, âge, activités, etc.) sont réservées aux abonnés Premium.</p>
              <button
                type="button"
                className="btn btn-primary"
                style={{ marginTop: '0.75rem' }}
                onClick={() => setUpgradeModal({
                  error: {
                    message: 'Préférences avancées réservées aux Premium',
                    upgrade_message: 'Fonctionnalité Premium : affinez les préférences de recherche (taille, âge, activités).',
                  },
                  upgradeAction: 'upgrade_to_premium',
                })}
              >
                Passer Premium
              </button>
            </div>
          </div>
        )}

        <div className="card">
          <form onSubmit={handleSubmit} className="preferences-form">
            <div className="form-group">
              <label>Taille préférée (optionnel)</label>
              <select
                value={formData.preferred_size}
                onChange={(e) => setFormData({ ...formData, preferred_size: e.target.value })}
                disabled={!isPremium}
                className={!isPremium ? 'disabled' : ''}
              >
                <option value="any">Toutes</option>
                <option value="small">Petite</option>
                <option value="medium">Moyenne</option>
                <option value="large">Grande</option>
              </select>
            </div>

            <div className="form-group">
              <label>Type préféré (optionnel)</label>
              <select
                value={formData.preferred_type}
                onChange={(e) => setFormData({ ...formData, preferred_type: e.target.value })}
                disabled={!isPremium}
                className={!isPremium ? 'disabled' : ''}
              >
                <option value="any">Tous</option>
                <option value="dog">Chien</option>
                <option value="cat">Chat</option>
                <option value="other">Autre</option>
              </select>
            </div>

            <div className="form-group">
              <label>Sexe préféré (optionnel)</label>
              <select
                value={formData.preferred_gender}
                onChange={(e) => setFormData({ ...formData, preferred_gender: e.target.value })}
              >
                <option value="any">Tous</option>
                <option value="male">Mâle</option>
                <option value="female">Femelle</option>
              </select>
              <small>Utile si vous cherchez un compagnon de jeu, une balade… ou un profil compatible pour la reproduction.</small>
            </div>

            <div className="form-group">
              <label>Activités recherchées (optionnel)</label>
              <div className="activities-checkboxes">
                {activitiesOptions.map((activity) => (
                  <label key={activity.value} className={`checkbox-label ${!isPremium ? 'disabled' : ''}`}>
                    <input
                      type="checkbox"
                      checked={formData.preferred_activities.includes(activity.value)}
                      onChange={() => toggleActivity(activity.value)}
                      disabled={!isPremium}
                    />
                    <span>{activity.label}</span>
                  </label>
                ))}
              </div>
              <small>
                Ces activités sont utilisées pour proposer des profils et événements pertinents (matching intelligent).
              </small>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>Âge minimum (ans, optionnel)</label>
                <input
                  type="number"
                  min="0"
                  max="30"
                  value={formData.preferred_age_min}
                  onChange={(e) => setFormData({ ...formData, preferred_age_min: parseInt(e.target.value) || 0 })}
                  disabled={!isPremium}
                  className={!isPremium ? 'disabled' : ''}
                />
              </div>

              <div className="form-group">
                <label>Âge maximum (ans, optionnel)</label>
                <input
                  type="number"
                  min="0"
                  max="30"
                  value={formData.preferred_age_max}
                  onChange={(e) => setFormData({ ...formData, preferred_age_max: parseInt(e.target.value) || 20 })}
                  disabled={!isPremium}
                  className={!isPremium ? 'disabled' : ''}
                />
              </div>
            </div>

            <div className="form-actions">
              <button
                type="button"
                onClick={() => navigate(`/pets/${id}`)}
                className="btn btn-ghost"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={updateMutation.isPending}
              >
                {updateMutation.isPending ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </form>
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

