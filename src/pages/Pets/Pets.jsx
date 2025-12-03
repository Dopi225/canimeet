import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { petApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { getImageUrl } from '@/lib/imageUtils'
import toast from 'react-hot-toast'
import './Pets.scss'

export default function Pets() {
  const { user } = useAuthStore()
  const queryClient = useQueryClient()

  // Désactiver le polling si SSE est connecté
  const isRealtimeConnected = typeof window !== 'undefined' && window.__realtimeConnected === true
  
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
    refetchInterval: !isRealtimeConnected ? 15000 : false, // Polling seulement si SSE non connecté
    refetchOnWindowFocus: !isRealtimeConnected, // Rafraîchir au focus seulement si pas SSE
    staleTime: 10000, // Considérer comme frais pendant 10s
    cacheTime: 120000, // Garder en cache 2 minutes
  })

  const setActiveMutation = useMutation({
    mutationFn: ({ petId, isActive }) => petApi.patch(petId, { is_matching_active: isActive }),
    onMutate: async ({ petId, isActive }) => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['pets'] })
      await queryClient.cancelQueries({ queryKey: ['potential-matches'] })
      
      // Snapshot des valeurs précédentes
      const previousPets = queryClient.getQueryData(['pets', { user_id: user?.id }])
      
      // MISE À JOUR OPTIMISTE IMMÉDIATE : Mettre à jour le statut actif du pet
      queryClient.setQueriesData(
        { queryKey: ['pets'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: oldData.data.map(pet => 
              pet.id === petId ? { ...pet, is_matching_active: isActive } : pet
            )
          }
        }
      )
      
      return { previousPets }
    },
    onSuccess: () => {
      toast.success('Animal actif pour le matching mis à jour')
      
      // CRITIQUE : Invalider et refetch immédiatement pour toutes les vues
      queryClient.invalidateQueries({ queryKey: ['pets'] })
      queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
      
      // Refetch immédiat avec plusieurs tentatives pour garantir la mise à jour
      const refetchAll = async () => {
        try {
          await queryClient.refetchQueries({ queryKey: ['pets'], exact: false })
          await queryClient.refetchQueries({ queryKey: ['potential-matches'], exact: false })
        } catch (error) {
          console.error('Erreur lors du refetch:', error)
        }
      }
      
      refetchAll()
      setTimeout(() => refetchAll(), 200)
      setTimeout(() => refetchAll(), 500)
    },
    onError: (error, variables, context) => {
      // Restaurer la valeur précédente en cas d'erreur
      if (context?.previousPets) {
        queryClient.setQueryData(['pets', { user_id: user?.id }], context.previousPets)
      }
      toast.error(error.response?.data?.error || 'Erreur lors de la mise à jour')
    },
  })

  const handleSetActive = (petId, isActive) => {
    setActiveMutation.mutate({ petId, isActive })
  }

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
    console.error('Erreur lors du chargement des animaux:', error)
  }

  const pets = data?.data || []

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
                      <img src={getImageUrl(pet.profile_picture_url)} alt={pet.name} />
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
                    {pet.is_matching_active ? '⭐ Actif' : 'Activer pour matching'}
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

