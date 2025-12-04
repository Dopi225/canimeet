import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'
import { petApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'
import { useSetActiveDog } from '@/hooks/useSetActiveDog'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import PetCard from '@/components/PetCard/PetCard'
import logger from '@/lib/logger.js'
import './Pets.scss'

export default function Pets() {
  const { user } = useAuthStore()
  const { setActivePet, clearActivePet, activePetId } = useActivePetStore()
  const setActiveMutation = useSetActiveDog()

  const { data, isLoading, error } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: async () => {
      if (!user?.id) {
        throw new Error('User ID not available')
      }
      const response = await petApi.getAll({ user_id: user.id })
      return response
    },
    enabled: !!user && !!user?.id,
    staleTime: 10 * 1000, // 10 secondes - pets changent peu
    refetchOnWindowFocus: false, // Géré par realtime
    refetchOnReconnect: true,
    refetchOnMount: false, // Utiliser le cache si disponible
    retry: 1,
    refetchInterval: false,
    gcTime: 2 * 60 * 1000,
  })

  const handleSetActive = (petId, isActive) => {
    // Protection contre les double-clicks
    if (setActiveMutation.isPending) return
    setActiveMutation.mutate({ petId, isActive })
  }

  // Synchroniser le store avec les données React Query au chargement
  useEffect(() => {
    if (data?.data && data.data.length > 0) {
      const activePet = data.data.find(pet => pet.is_matching_active === true)
      if (activePet) {
        setActivePet(activePet.id, activePet)
      } else if (activePetId && !data.data.find(p => p.id === activePetId)) {
        // Si le chien actif du store n'existe plus dans les données, le réinitialiser
        clearActivePet()
      }
    }
  }, [data, setActivePet, clearActivePet, activePetId])

  if (isLoading) {
    return (
      <div className="pets-page">
        <div className="container">
          <div className="loading-state">Chargement...</div>
        </div>
      </div>
    )
  }

  if (error) {
    logger.error('Erreur lors du chargement des animaux:', error)
  }

  // 🔥 OPTIMISATION : Utiliser le store pour l'affichage instantané du chien actif
  // Le cache React Query est mis à jour optimistement, mais on utilise aussi le store
  // pour garantir un affichage instantané même si le cache n'est pas encore à jour
  const pets = useMemo(() => {
    const petsData = data?.data || []
    // Si on a un chien actif dans le store, mettre à jour is_matching_active instantanément
    if (activePetId && petsData.length > 0) {
      return petsData.map(pet => {
        // Si c'est le chien actif du store, forcer is_matching_active à true
        if (pet.id === activePetId) {
          return { ...pet, is_matching_active: true }
        }
        // Sinon, s'assurer que les autres ne sont pas actifs
        return { ...pet, is_matching_active: false }
      })
    }
    return petsData
  }, [data?.data, activePetId])

  return (
    <div className="pets-page">
      <div className="container">
        <div className="pets-header">
          <h1>Mes Animaux</h1>
          <Link to="/pets/new" className="btn btn-primary">
            + Ajouter un animal
          </Link>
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
        ) : (
          <div className="pets-grid">
            {pets.map((pet) => (
              <div key={pet.id} className="pet-card">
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
                  </div>
                </Link>
                <div className="pet-actions">
                  <button
                    className={`btn btn-sm ${pet.is_matching_active ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => handleSetActive(pet.id, !pet.is_matching_active)}
                    disabled={setActiveMutation.isPending}
                    title={pet.is_matching_active ? 'Désactiver pour le matching' : 'Activer pour le matching'}
                  >
                    {setActiveMutation.isPending ? (
                      <>
                        <span className="spinner-small"></span>
                        <span>Chargement...</span>
                      </>
                    ) : (
                      pet.is_matching_active ? '⭐ Actif' : 'Activer pour matching'
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

