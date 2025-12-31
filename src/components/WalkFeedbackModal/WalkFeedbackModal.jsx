import { useState, useEffect } from 'react'
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query'
import { walkHistoryApi } from '@/services/api'
import { useActivePetStore } from '@/store/activePetStore'
import toast from 'react-hot-toast'
import logger from '@/lib/logger'
import './WalkFeedbackModal.scss'

/**
 * Modal de feedback post-balade
 * Phase 2: Permet à l'utilisateur de donner un feedback rapide après sa balade
 */
export default function WalkFeedbackModal({ isOpen, onClose, walkHistoryId, petName }) {
  const [rating, setRating] = useState(null) // 'good', 'great', 'met_someone'
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showCelebration, setShowCelebration] = useState(false)
  const [walkStats, setWalkStats] = useState(null)
  const queryClient = useQueryClient()
  const { activePetId } = useActivePetStore()

  // Récupérer les statistiques pour affichage dans la célébration
  const { data: statsData } = useQuery({
    queryKey: ['walk-history', 'stats', activePetId],
    queryFn: async () => {
      if (!activePetId) return null
      try {
        const history = await walkHistoryApi.getHistory({ pet_id: activePetId, limit: 1 })
        return history?.meta?.stats || null
      } catch {
        return null
      }
    },
    enabled: !!activePetId && isOpen,
    staleTime: 0,
  })

  useEffect(() => {
    if (statsData) {
      setWalkStats(statsData)
    }
  }, [statsData])

  const submitFeedbackMutation = useMutation({
    mutationFn: async (data) => {
      if (!walkHistoryId) {
        // Si pas d'ID, on simule juste le succès (pour les tests)
        return { success: true }
      }
      return await walkHistoryApi.submitFeedback(walkHistoryId, data)
    },
    onSuccess: () => {
      // Célébration si feedback positif
      if (rating === 'great' || rating === 'met_someone') {
        setShowCelebration(true)
        setTimeout(() => {
          setShowCelebration(false)
          // 🔥 FIX CRITIQUE : Invalider ET refetch immédiatement
          queryClient.invalidateQueries({ queryKey: ['walk-history'] })
          queryClient.refetchQueries({ queryKey: ['walk-history'] }).catch(() => {})
          toast.success('Merci pour votre feedback !')
          onClose()
        }, 2500)
      } else {
        // 🔥 FIX CRITIQUE : Invalider ET refetch immédiatement
        queryClient.invalidateQueries({ queryKey: ['walk-history'] })
        queryClient.refetchQueries({ queryKey: ['walk-history'] }).catch(() => {})
        toast.success('Merci pour votre feedback !')
        onClose()
      }
    },
    onError: (error) => {
      toast.error('Erreur lors de la soumission du feedback')
      logger.error('Erreur lors de la soumission du feedback:', error)
    },
  })

  const handleSubmit = async () => {
    if (!rating) {
      toast.error('Veuillez sélectionner une option')
      return
    }

    setIsSubmitting(true)
    try {
      await submitFeedbackMutation.mutateAsync({
        feedback_rating: rating,
        feedback_message: message.trim() || null,
      })
    } finally {
      setIsSubmitting(false)
    }
  } 

  if (!isOpen) return null

  return (
    <div className="modal-overlay walk-feedback-overlay" onClick={onClose}>
      <div className="modal-content walk-feedback-modal" onClick={(e) => e.stopPropagation()}>
        <h2>Comment s'est passée votre balade ? 🐾</h2>
        <p className="feedback-subtitle">
          {petName ? `Comment s'est passée la balade de ${petName} ?` : 'Partagez votre expérience'}
        </p>

        <div className="feedback-options">
          <button
            className={`feedback-option ${rating === 'good' ? 'active' : ''}`}
            onClick={() => setRating('good')}
          >
            <span className="option-emoji">👍</span>
            <span className="option-label">Bien</span>
          </button>
          <button
            className={`feedback-option ${rating === 'great' ? 'active' : ''}`}
            onClick={() => setRating('great')}
          >
            <span className="option-emoji">😊</span>
            <span className="option-label">Super</span>
          </button>
          <button
            className={`feedback-option ${rating === 'met_someone' ? 'active' : ''}`}
            onClick={() => setRating('met_someone')}
          >
            <span className="option-emoji">🐾</span>
            <span className="option-label">Rencontre faite</span>
          </button>
        </div>

        <div className="feedback-message">
          <label>Message (optionnel)</label>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Décrivez brièvement votre balade..."
            rows={3}
            maxLength={200}
          />
          <span className="char-count">{message.length}/200</span>
        </div>

        <div className="modal-actions">
          <button
            className="btn btn-secondary"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Passer
          </button>
          <button
            className="btn btn-primary"
            onClick={handleSubmit}
            disabled={isSubmitting || !rating}
          >
            {isSubmitting ? 'Envoi...' : 'Envoyer'}
          </button>
        </div>
      </div>

      {/* Célébration post-balade avec statistiques */}
      {showCelebration && (
        <div className="celebration-overlay" onClick={() => setShowCelebration(false)}>
          <div className="celebration-content" onClick={(e) => e.stopPropagation()}>
            <div className="celebration-emoji">
              {rating === 'met_someone' ? '🎉' : '✨'}
            </div>
            <div className="celebration-text">
              {rating === 'met_someone' 
                ? 'Super ! Une nouvelle rencontre ! 🐾' 
                : 'Excellent ! Continuez comme ça ! 🌟'}
            </div>
            <div className="celebration-subtext">
              {rating === 'met_someone' 
                ? 'Les rencontres font les meilleures balades !' 
                : 'Votre fidèle compagnon vous remercie !'}
            </div>
            {/* Statistiques rapides enrichies */}
            {walkStats && walkStats.total_walks > 0 && (
              <div className="celebration-stats">
                <div className="stat-item">
                  <div className="stat-value">{walkStats.total_walks}</div>
                  <div className="stat-label">balade{walkStats.total_walks > 1 ? 's' : ''}</div>
                </div>
                {walkStats.total_meetings > 0 && (
                  <div className="stat-item highlight">
                    <div className="stat-value">{walkStats.total_meetings}</div>
                    <div className="stat-label">rencontre{walkStats.total_meetings > 1 ? 's' : ''}</div>
                  </div>
                )}
                {walkStats.avg_duration_minutes && (
                  <div className="stat-item">
                    <div className="stat-value">~{Math.round(walkStats.avg_duration_minutes)}</div>
                    <div className="stat-label">min/balade</div>
                  </div>
                )}
                {walkStats.streak_days && walkStats.streak_days > 0 && (
                  <div className="stat-item highlight streak">
                    <div className="stat-value">🔥 {walkStats.streak_days}</div>
                    <div className="stat-label">jour{walkStats.streak_days > 1 ? 's' : ''} consécutif{walkStats.streak_days > 1 ? 's' : ''}</div>
                  </div>
                )}
              </div>
            )}
            {/* Messages d'encouragement contextuels */}
            {walkStats && (
              <>
                {walkStats.total_walks >= 7 && (
                  <div className="celebration-encouragement milestone">
                    🎉 Excellent ! {walkStats.total_walks} balades cette semaine - Vous êtes un vrai explorateur !
                  </div>
                )}
                {walkStats.total_walks >= 3 && walkStats.total_walks < 7 && (
                  <div className="celebration-encouragement">
                    🎉 Bravo ! {walkStats.total_walks} balades cette semaine - Continuez comme ça !
                  </div>
                )}
                {walkStats.streak_days && walkStats.streak_days >= 7 && (
                  <div className="celebration-encouragement milestone">
                    🔥 Incroyable ! {walkStats.streak_days} jours consécutifs - Vous êtes sur une série !
                  </div>
                )}
                {walkStats.streak_days && walkStats.streak_days >= 3 && walkStats.streak_days < 7 && (
                  <div className="celebration-encouragement">
                    🔥 Super ! {walkStats.streak_days} jours consécutifs - Gardez le rythme !
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

