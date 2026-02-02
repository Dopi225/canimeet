import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { feedbackApi } from '@/services/api'
import format from 'date-fns/format'
import fr from 'date-fns/locale/fr'
import FeedbackModal from '@/components/FeedbackModal/FeedbackModal'
import { getErrorMessage } from '@/lib/errorUtils'
import './Feedback.scss'
 
const getFeedbackTypeLabel = (type) => {
  const labels = {
    bug: '🐛 Bug',
    feature: '✨ Fonctionnalité',
    improvement: '💡 Amélioration',
    other: '💬 Autre',
  }
  return labels[type] || type
}

const getFeedbackStatusLabel = (status) => {
  const labels = {
    pending: 'En attente',
    in_progress: 'En cours',
    resolved: 'Résolu',
    rejected: 'Rejeté',
  }
  return labels[status] || status
}

export default function Feedback() {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [filters, setFilters] = useState({
    status: '',
    type: '',
    page: 1,
    limit: 20,
  })

  const {
    data: feedbackResponse,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['user-feedback', filters],
    queryFn: () => feedbackApi.getAll(filters),
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
  })

  const feedbacks = feedbackResponse?.data || []
  const pagination = feedbackResponse?.pagination || { total: 0, page: 1, limit: 20 }

  if (error) {
    const errorMessage = getErrorMessage(error, 'Erreur lors du chargement des feedbacks')
    return (
      <div className="feedback-page">
        <div className="container">
          <div className="error-state">
            <h2>Erreur</h2>
            <p>{errorMessage}</p>
            <button className="btn btn-primary" onClick={() => refetch()}>
              Réessayer
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="feedback-page">
      <div className="container">
        <div className="feedback-header">
          <h1>Mes feedbacks</h1>
          <button
            className="btn btn-primary"
            onClick={() => setIsModalOpen(true)}
          >
            + Nouveau feedback
          </button>
        </div>

        <div className="feedback-filters">
          <select
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}
          >
            <option value="">Tous les statuts</option>
            <option value="pending">En attente</option>
            <option value="in_progress">En cours</option>
            <option value="resolved">Résolu</option>
            <option value="rejected">Rejeté</option>
          </select>
          <select
            value={filters.type}
            onChange={(e) => setFilters({ ...filters, type: e.target.value, page: 1 })}
          >
            <option value="">Tous les types</option>
            <option value="bug">Bug</option>
            <option value="feature">Fonctionnalité</option>
            <option value="improvement">Amélioration</option>
            <option value="other">Autre</option>
          </select>
        </div>

        {isLoading && (
          <div className="loading-state">
            <div className="spinner"></div>
            <p>Chargement de vos feedbacks...</p>
          </div>
        )}

        {!isLoading && feedbacks.length === 0 && (
          <div className="empty-state">
            <div className="empty-icon">📝</div>
            <h2>Aucun feedback</h2>
            <p>
              {filters.status || filters.type
                ? 'Aucun feedback ne correspond à vos filtres.'
                : "Vous n'avez pas encore envoyé de feedback. Partagez vos idées, signalez des bugs ou proposez des améliorations !"}
            </p>
            {!filters.status && !filters.type && (
              <button
                className="btn btn-primary"
                onClick={() => setIsModalOpen(true)}
              >
                Envoyer mon premier feedback
              </button>
            )}
          </div>
        )}

        {!isLoading && feedbacks.length > 0 && (
          <div className="feedback-list">
            {feedbacks.map((feedback) => (
              <div key={feedback.id} className="feedback-card">
                <div className="feedback-card-header">
                  <div className="feedback-meta">
                    <span className="feedback-type">{getFeedbackTypeLabel(feedback.type)}</span>
                    <span className="feedback-date">
                      {format(new Date(feedback.created_at), 'dd/MM/yyyy à HH:mm', { locale: fr })}
                    </span>
                  </div>
                  <span
                    className={`feedback-status feedback-status-${feedback.status}`}
                  >
                    {getFeedbackStatusLabel(feedback.status)}
                  </span>
                </div>
                <h3 className="feedback-title">{feedback.title}</h3>
                <p className="feedback-description">{feedback.description}</p>
                {feedback.admin_response && (
                  <div className="feedback-response">
                    <strong>Réponse de l'équipe :</strong>
                    <p>{feedback.admin_response}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {pagination.total > pagination.limit && (
          <div className="feedback-pagination">
            <button
              className="btn btn-outline"
              disabled={pagination.page === 1}
              onClick={() => setFilters({ ...filters, page: pagination.page - 1 })}
            >
              Précédent
            </button>
            <span>
              Page {pagination.page} sur {Math.ceil(pagination.total / pagination.limit)}
            </span>
            <button
              className="btn btn-outline"
              disabled={pagination.page >= Math.ceil(pagination.total / pagination.limit)}
              onClick={() => setFilters({ ...filters, page: pagination.page + 1 })}
            >
              Suivant
            </button>
          </div>
        )}

        <FeedbackModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false)
            refetch()
          }}
        />
      </div>
    </div>
  )
}

