import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { chatApi } from '@/services/api'
import { getImageUrl } from '@/lib/imageUtils'
import './Chat.scss'

export default function Chat() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['conversations'],
    queryFn: () => chatApi.getConversations(),
    refetchInterval: 5000, // Polling toutes les 5 secondes
    refetchOnWindowFocus: true, // Rafraîchir au focus
    staleTime: 3000, // Considérer comme frais pendant 3s
    cacheTime: 60000, // Garder en cache 60s
  })

  if (isLoading) {
    return (
      <div className="chat-page">
        <div className="container">
          <div className="loading-state">Chargement des conversations...</div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="chat-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">⚠️</div>
            <h2>Erreur lors du chargement</h2>
            <p>{error.response?.data?.error || 'Impossible de charger les conversations'}</p>
          </div>
        </div>
      </div>
    )
  }

  // Gérer la réponse paginée ou simple
  const conversations = data?.data || (Array.isArray(data) ? data : [])

  return (
    <div className="chat-page">
      <div className="container">
        <h1>Messages</h1>

        {conversations.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">💬</div>
            <h2>Aucune conversation</h2>
            <p>Commencez à matcher pour discuter avec d'autres propriétaires</p>
            <Link to="/matching" className="btn btn-primary">
              Découvrir des profils
            </Link>
          </div>
        ) : (
          <div className="conversations-list">
            {conversations.map((conversation) => (
              <Link
                key={conversation.id}
                to={`/chat/${conversation.id}${conversation.conversation_type === 'activity' ? '?type=activity' : ''}`}
                className="conversation-item"
              >
                <div className="conversation-avatar">
                  {conversation.conversation_type === 'activity' ? (
                    <div className="avatar-placeholder">📅</div>
                  ) : getImageUrl(conversation.other_pet_picture) ? (
                    <img src={getImageUrl(conversation.other_pet_picture)} alt="Pet" />
                  ) : (
                    <div className="avatar-placeholder">🐾</div>
                  )}
                </div>
                <div className="conversation-content">
                  <div className="conversation-header">
                    <h3>
                      {conversation.conversation_type === 'activity' 
                        ? `📅 ${conversation.activity_title || 'Activité'}`
                        : `${conversation.other_user_first_name} ${conversation.other_user_last_name}`
                      }
                    </h3>
                    {conversation.last_message_at && (
                      <span className="conversation-time">
                        {new Date(conversation.last_message_at).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  <p className="conversation-preview">
                    {conversation.last_message || 'Aucun message'}
                  </p>
                </div>
                {conversation.unread_count > 0 && (
                  <div className="unread-badge">{conversation.unread_count}</div>
                )}
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

