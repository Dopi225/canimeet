import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { walkStatusApi } from '@/services/api'
import { useActivePetStore } from '@/store/activePetStore'
import { useAuthStore } from '@/store/authStore'
import toast from 'react-hot-toast'
import logger from '@/lib/logger'
import './WalkQuickActions.scss'

/**
 * Centre de commande balade - Actions rapides depuis Home
 * Réutilise STRICTEMENT la logique de StartWalk.jsx
 */
export default function WalkQuickActions({ onWalkStarted }) {
  const { user } = useAuthStore()
  const { activePetId, pets } = useActivePetStore()
  const queryClient = useQueryClient()
  const [planModalOpen, setPlanModalOpen] = useState(false)

  // Mutation pour démarrer une balade - RÉUTILISE StartWalk.jsx
  const startWalkMutation = useMutation({
    mutationFn: async () => {
      // Vérifications identiques à StartWalk
      if (!user) {
        throw new Error('Utilisateur non connecté')
      }

      if (!pets || pets.length === 0) {
        throw new Error('Aucun animal')
      }

      if (!activePetId && pets.length > 1) {
        throw new Error('Sélectionnez un animal')
      }

      const petId = activePetId || pets[0].id

      // Récupération GPS identique à StartWalk
      let locationData = {}
      if (navigator.geolocation) {
        try {
          const position = await new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 5000 })
          })
          locationData = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          }
        } catch (error) {
          logger.warn('[WalkQuickActions] Impossible de récupérer la position GPS:', error)
          // Continue sans GPS comme dans StartWalk
        }
      }

      return await walkStatusApi.updateStatus({
        pet_id: petId,
        status: 'walking_now',
        ...locationData,
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['walk-status'] })
      toast.success('Balade démarrée ! 🚶')
      if (onWalkStarted) onWalkStarted()
    },
    onError: (error) => {
      logger.error('[WalkQuickActions] Erreur démarrage balade:', error)
      toast.error(error.message || 'Erreur lors du démarrage de la balade')
    },
  })

  // Mutation pour planifier une balade
  const planWalkMutation = useMutation({
    mutationFn: async (plannedTime) => {
      if (!activePetId) {
        throw new Error('Sélectionnez un animal')
      }

      return await walkStatusApi.updateStatus({
        pet_id: activePetId,
        status: 'planned',
        planned_walk_time: plannedTime,
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['walk-status'] })
      toast.success('Balade planifiée ! 📅')
      setPlanModalOpen(false)
    },
    onError: (error) => {
      logger.error('[WalkQuickActions] Erreur planification:', error)
      toast.error('Erreur lors de la planification')
    },
  })

  const handleStartNow = () => {
    startWalkMutation.mutate()
  }

  const handlePlanWalk = (timeString) => {
    planWalkMutation.mutate(timeString)
  }

  // Ne pas afficher si pas d'utilisateur ou pas d'animaux
  if (!user || !pets || pets.length === 0) {
    return null
  }

  return (
    <div className="walk-quick-actions">
      <div className="walk-actions-buttons">
        <button
          className="btn-walk-now"
          onClick={handleStartNow}
          disabled={startWalkMutation.isPending}
        >
          {startWalkMutation.isPending ? '⏳ Démarrage...' : '🚶 Je sors maintenant'}
        </button>

        <button
          className="btn-walk-later"
          onClick={() => setPlanModalOpen(true)}
          disabled={!activePetId && pets.length > 1}
        >
          📅 Je sors plus tard
        </button>
      </div>

      {/* Modal de planification simple */}
      {planModalOpen && (
        <WalkPlanModal
          onClose={() => setPlanModalOpen(false)}
          onPlan={handlePlanWalk}
          isPlanning={planWalkMutation.isPending}
        />
      )}
    </div>
  )
}

/**
 * Modal simple de planification de balade
 */
function WalkPlanModal({ onClose, onPlan, isPlanning }) {
//   const [selectedTime, setSelectedTime] = useState('')
  const [customTime, setCustomTime] = useState('')

  const handleQuickPlan = (minutes) => {
    const time = new Date()
    time.setMinutes(time.getMinutes() + minutes)
    const timeString = time.toISOString().slice(0, 16) // Format datetime-local
    onPlan(timeString)
  }

  const handleCustomPlan = () => {
    if (customTime) {
      onPlan(customTime)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content walk-plan-modal" onClick={(e) => e.stopPropagation()}>
        <h3>Quand partez-vous en balade ? 🐾</h3>

        <div className="plan-options">
          <button
            className="plan-option"
            onClick={() => handleQuickPlan(30)}
            disabled={isPlanning}
          >
            <div className="option-icon">⏰</div>
            <div className="option-label">Dans 30 min</div>
          </button>

          <button
            className="plan-option"
            onClick={() => handleQuickPlan(60)}
            disabled={isPlanning}
          >
            <div className="option-icon">🕐</div>
            <div className="option-label">Dans 1 heure</div>
          </button>

          <button
            className="plan-option"
            onClick={() => handleQuickPlan(120)}
            disabled={isPlanning}
          >
            <div className="option-icon">🕑</div>
            <div className="option-label">Dans 2 heures</div>
          </button>
        </div>

        <div className="custom-time-section">
          <label htmlFor="custom-walk-time">Ou choisissez une heure précise :</label>
          <input
            id="custom-walk-time"
            type="datetime-local"
            value={customTime}
            onChange={(e) => setCustomTime(e.target.value)}
            min={new Date().toISOString().slice(0, 16)}
          />
          <button
            className="btn-custom-plan"
            onClick={handleCustomPlan}
            disabled={!customTime || isPlanning}
          >
            {isPlanning ? 'Planification...' : 'Planifier'}
          </button>
        </div>

        <div className="modal-actions">
          <button
            className="btn-secondary"
            onClick={onClose}
            disabled={isPlanning}
          >
            Annuler
          </button>
        </div>
      </div>
    </div>
  )
}
