import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { walkHistoryApi } from '@/services/api'
import logger from '@/lib/logger'
import './WalkFeedbackModal.scss'

/**
 * Modal de feedback post-balade
 * 🎯 VISION PRODUIT : Popup SIMPLE post-balade (Oui/Non uniquement)
 */
export default function WalkFeedbackModal({ isOpen, onClose, walkHistoryId }) {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const queryClient = useQueryClient()

  const submitFeedbackMutation = useMutation({
    mutationFn: async (data) => {
      if (!walkHistoryId) {
        // Si pas d'ID, on simule juste le succès (pour les tests)
        return { success: true }
      }
      return await walkHistoryApi.submitFeedback(walkHistoryId, data)
    },
    onSuccess: () => {
      // 🎯 VISION PRODUIT : Feedback simple, pas de célébration
      queryClient.invalidateQueries({ queryKey: ['walk-history'] })
      queryClient.refetchQueries({ queryKey: ['walk-history'] }).catch(() => {})
      onClose()
    }, 
    onError: (error) => {
      // 🎯 VISION PRODUIT : Erreur silencieuse (pas de toast, logger uniquement)
      logger.warn('[WalkFeedbackModal] Erreur lors de la soumission du feedback:', error)
      onClose()
    },
  })

  // 🎯 VISION PRODUIT : Pas de handleSubmit, les boutons Oui/Non gèrent directement 

  if (!isOpen) return null

  // 🎯 VISION PRODUIT : Popup SIMPLE post-balade (Oui/Non uniquement)
  return (
    <div className="modal-overlay walk-feedback-overlay" onClick={onClose}>
      <div className="modal-content walk-feedback-modal" onClick={(e) => e.stopPropagation()}>
        <h2>As-tu croisé quelqu'un ? 🐾</h2>
        
        <div className="modal-actions" style={{ 
          display: 'flex', 
          gap: '1rem', 
          marginTop: '2rem',
          justifyContent: 'center'
        }}>
          <button
            className="btn btn-primary"
            onClick={async () => {
              setIsSubmitting(true)
              try {
                await submitFeedbackMutation.mutateAsync({
                  feedback_rating: 'met_someone',
                  feedback_message: null,
                })
              } finally {
                setIsSubmitting(false)
              }
            }}
            disabled={isSubmitting}
            style={{
              padding: '1rem 2rem',
              fontSize: '1.125rem',
              fontWeight: 600
            }}
          >
            {isSubmitting ? '...' : 'Oui'}
          </button>
          <button
            className="btn btn-secondary"
            onClick={async () => {
              setIsSubmitting(true)
              try {
                await submitFeedbackMutation.mutateAsync({
                  feedback_rating: 'good',
                  feedback_message: null,
                })
              } finally {
                setIsSubmitting(false)
              }
            }}
            disabled={isSubmitting}
            style={{
              padding: '1rem 2rem',
              fontSize: '1.125rem',
              fontWeight: 600
            }}
          >
            {isSubmitting ? '...' : 'Non'}
          </button>
        </div>
      </div>

      {/* 🎯 VISION PRODUIT : Célébration simplifiée (supprimée - pas de note, pas d'avis, pas de texte long) */}
    </div>
  )
}

