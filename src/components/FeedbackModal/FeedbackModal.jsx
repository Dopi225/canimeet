import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { feedbackApi } from '@/services/api'
import toast from 'react-hot-toast'
import './FeedbackModal.scss'

export default function FeedbackModal({ isOpen, onClose }) {
  const queryClient = useQueryClient()
  const [formData, setFormData] = useState({
    type: 'bug',
    title: '',
    description: '',
  })

  const createMutation = useMutation({
    mutationFn: feedbackApi.create,
    onSuccess: (response) => {
      if (response.success) {
        toast.success('Merci pour votre feedback ! Nous l\'examinerons rapidement.')
        setFormData({ type: 'bug', title: '', description: '' })
        // Invalider les queries pour rafraîchir la liste des feedbacks
        queryClient.invalidateQueries({ queryKey: ['user-feedback'], refetchType: 'active' })
        queryClient.invalidateQueries({ queryKey: ['admin-feedback'], refetchType: 'active' })
        onClose()
      }
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Erreur lors de l\'envoi du feedback')
    },
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!formData.title.trim() || !formData.description.trim()) {
      toast.error('Veuillez remplir tous les champs')
      return
    }
    createMutation.mutate(formData)
  }

  if (!isOpen) return null

  return (
    <div className="feedback-modal-overlay" onClick={onClose}>
      <div className="feedback-modal-content" onClick={(e) => e.stopPropagation()}>
        <button className="feedback-modal-close" onClick={onClose} aria-label="Fermer">
          ×
        </button>
        <h2>Envoyer un feedback</h2>
        <p className="feedback-modal-subtitle">
          Signalez un bug, proposez une amélioration ou partagez votre avis !
        </p>

        <form onSubmit={handleSubmit} className="feedback-form">
          <div className="form-group">
            <label htmlFor="type">Type</label>
            <select
              id="type"
              value={formData.type}
              onChange={(e) => setFormData({ ...formData, type: e.target.value })}
              disabled={createMutation.isPending}
            >
              <option value="bug">🐛 Bug</option>
              <option value="feature">✨ Nouvelle fonctionnalité</option>
              <option value="improvement">💡 Amélioration</option>
              <option value="other">💬 Autre</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="title">Titre</label>
            <input
              type="text"
              id="title"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              required
              disabled={createMutation.isPending}
              placeholder="Résumé en quelques mots"
              maxLength={255}
            />
          </div>

          <div className="form-group">
            <label htmlFor="description">Description</label>
            <textarea
              id="description"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              required
              disabled={createMutation.isPending}
              placeholder="Décrivez en détail..."
              rows={6}
            />
          </div>

          <div className="form-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onClose}
              disabled={createMutation.isPending}
            >
              Annuler
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={createMutation.isPending}
            >
              {createMutation.isPending ? 'Envoi...' : 'Envoyer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

