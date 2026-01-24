import { useState, useEffect, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { petApi } from '@/services/api'
import toast from 'react-hot-toast'
import './PetHeatPeriod.scss'

export default function PetHeatPeriod() {
  const { id } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const { data: petData } = useQuery({
    queryKey: ['pet', id],
    queryFn: () => petApi.getOne(Number(id)),
  })

  // Calculer les valeurs initiales avec useMemo pour éviter les rendus en cascade
  const initialFormData = useMemo(() => {
    const pet = petData?.data
    if (pet?.heat_period) {
      const heat = pet.heat_period
      return {
        is_tracking: heat.is_tracking ?? false,
        last_heat_period: heat.last_heat_period || '',
        next_heat_period: heat.next_heat_period || '',
        cycle_length: heat.cycle_length || 21,
      }
    }
    return {
      is_tracking: false,
      last_heat_period: '',
      next_heat_period: '',
      cycle_length: 21,
    }
  }, [petData]) 

  const [formData, setFormData] = useState(initialFormData)

  // Mettre à jour l'état uniquement si les données initiales changent
  useEffect(() => {
    setFormData(initialFormData)
  }, [initialFormData])

  // Vérification du genre dans un effet séparé
  useEffect(() => {
    const pet = petData?.data
    // Sécurité UX : si l'animal n'est pas une femelle, on ne permet pas l'accès à cet écran
    if (pet && pet.gender !== 'female') {
      toast.error("Le suivi des périodes de chaleurs n'est disponible que pour les femelles")
      navigate(`/pets/${id}`)
    }
  }, [petData, navigate, id])

  const updateMutation = useMutation({
    mutationFn: (data) => petApi.updateHeatPeriod(Number(id), data),
    onMutate: async (newHeatPeriod) => {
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
            heat_period: {
              ...oldData.data.heat_period,
              ...newHeatPeriod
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
                ? { 
                    ...p, 
                    heat_period: { 
                      ...p.heat_period, 
                      ...newHeatPeriod 
                    } 
                  }
                : p
            )
          }
        }
      )
      
      return { previousPet, previousPets }
    },
    onSuccess: () => {
      toast.success('Période de chaleur mise à jour', { duration: 2000 })
      // Invalider pour synchroniser avec le backend
      queryClient.invalidateQueries({ queryKey: ['pet', id], refetchType: 'active' })
      queryClient.invalidateQueries({ queryKey: ['pets'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['matching'], refetchType: 'active', exact: false })
      // Navigation après un court délai pour laisser le temps au toast de s'afficher
      setTimeout(() => {
        navigate(`/pets/${id}`)
      }, 100)
    },
    onError: (error, variables, context) => {
      // Rollback en cas d'erreur
      if (context?.previousPet) {
        queryClient.setQueryData(['pet', id], context.previousPet)
      }
      if (context?.previousPets) {
        queryClient.setQueryData(['pets'], context.previousPets)
      }
      toast.error(error.response?.data?.error || 'Erreur lors de la mise à jour')
    },
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    // On laisse le backend appliquer la logique biologique (femelle uniquement + calcul de la prochaine période)
    const payload = {
      is_tracking: formData.is_tracking,
      last_heat_period: formData.last_heat_period || null,
      cycle_length: formData.cycle_length,
    }
    updateMutation.mutate(payload)
  }

  const calculateNextHeat = () => {
    if (formData.last_heat_period && formData.cycle_length) {
      const lastDate = new Date(formData.last_heat_period)
      const nextDate = new Date(lastDate)
      nextDate.setDate(nextDate.getDate() + formData.cycle_length)
      setFormData({
        ...formData,
        next_heat_period: nextDate.toISOString().split('T')[0],
      })
    }
  }

  const pet = petData?.data

  return (
    <div className="pet-heat-period-page">
      <div className="container">
        <h1>Périodes de chaleurs - {pet?.name}</h1>
        <p className="page-subtitle">
          Activez le suivi pour mieux planifier les rencontres et éviter les surprises.
        </p>

        <div className="card">
          <form onSubmit={handleSubmit} className="heat-period-form">
            <div className="form-group">
              <label>Sexe de l'animal</label>
              <div className="static-field">
                <span>Femelle</span>
              </div>
              <small>
                Par sécurité, seules les femelles peuvent activer et modifier les périodes de chaleurs. Ce champ
                est géré automatiquement.
              </small>
            </div>

            <div className="form-group">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={formData.is_tracking}
                  onChange={(e) => setFormData({ ...formData, is_tracking: e.target.checked })}
                />
                <span>Activer le suivi des périodes de chaleur</span>
              </label>
            </div>

            {formData.is_tracking && (
              <>
                <div className="form-group">
              <label>Dernière période de chaleur (optionnel)</label>
                  <input
                    type="date"
                    value={formData.last_heat_period}
                    onChange={(e) => setFormData({ ...formData, last_heat_period: e.target.value })}
                  />
                </div>

                <div className="form-group">
              <label>Longueur du cycle (jours, optionnel)</label>
                  <input
                    type="number"
                    min="15"
                    max="30"
                    value={formData.cycle_length}
                    onChange={(e) => setFormData({ ...formData, cycle_length: parseInt(e.target.value) || 21 })}
                  />
                  <small>Généralement 21 jours pour les chiens, 14-21 pour les chats</small>
                </div>

                <button
                  type="button"
                  onClick={calculateNextHeat}
                  className="btn btn-outline"
                  disabled={!formData.last_heat_period}
                >
                  Calculer la prochaine période
                </button>

                <div className="form-group">
              <label>Prochaine période de chaleur (prévue, optionnel)</label>
                  <input
                    type="date"
                    value={formData.next_heat_period}
                    onChange={(e) => setFormData({ ...formData, next_heat_period: e.target.value })}
                  />
                </div>
              </>
            )}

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
    </div>
  )
}

