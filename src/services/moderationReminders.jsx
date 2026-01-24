/**
 * Service de rappels automatiques de modération
 * Affiche des rappels contextuels selon les actions de l'utilisateur
 */

/**
 * Service de rappels automatiques de modération
 * Affiche des rappels contextuels selon les actions de l'utilisateur
 */

import React from 'react'

export const moderationReminders = {
  /**
   * Vérifie si l'utilisateur a désactivé tous les rappels de modération
   */
  areAllRemindersDisabled: () => {
    return localStorage.getItem('moderationRemindersDisabled') === 'true'
  },

  /**
   * Désactive tous les rappels de modération
   */
  disableAllReminders: () => {
    localStorage.setItem('moderationRemindersDisabled', 'true')
  },

  /**
   * Réactive tous les rappels de modération
   */
  enableAllReminders: () => {
    localStorage.removeItem('moderationRemindersDisabled')
  },

  /**
   * Vérifie si un rappel spécifique a été désactivé
   */
  isReminderDisabled: (reminderKey) => {
    return localStorage.getItem(`moderationReminder_${reminderKey}_disabled`) === 'true'
  },

  /**
   * Désactive un rappel spécifique
   */
  disableReminder: (reminderKey) => {
    localStorage.setItem(`moderationReminder_${reminderKey}_disabled`, 'true')
  },

  /**
   * Rappels prédéfinis
   */
  reminders: {
    chatMessage: {
      type: 'info',
      message: '💬 Rappel : Respectez les autres utilisateurs dans vos conversations. Les messages inappropriés sont automatiquement détectés et peuvent entraîner des sanctions.',
      link: '/legal/moderation',
      linkText: 'Voir les règles',
      key: 'chatMessage'
    },
    createActivity: {
      type: 'warning',
      message: '⚠️ Important : Les rencontres entre animaux doivent être supervisées par un adulte responsable. Assurez-vous que tous les participants sont à jour de leurs vaccinations.',
      link: '/legal/animal-rules',
      linkText: 'Consulter les règles animales',
      key: 'createActivity'
    },
    createBreedingAnnouncement: {
      type: 'warning',
      message: "🐾 Rappel : Pour toute saillie, consultez un vétérinaire, vérifiez l'état de santé des animaux et établissez un accord écrit avec le propriétaire.",
      link: '/legal/animal-rules',
      linkText: 'Voir les règles de reproduction',
      key: 'createBreedingAnnouncement'
    }, 
    updatePetProfile: {
      type: 'info',
      message: "📋 Assurez-vous que toutes les informations sont exactes, notamment l'état de santé et les vaccinations. Les faux profils peuvent entraîner des sanctions.",
      link: '/legal/animal-rules',
      linkText: 'Règles animales',
      key: 'updatePetProfile'
    }
  },

  /**
   * Affiche un rappel via toast avec possibilité de fermeture
   * @param {Object} reminder - L'objet rappel à afficher
   * @param {Function} toast - La fonction toast (react-hot-toast)
   * @param {Function} navigate - Fonction de navigation (optionnelle, utilise window.location si absente)
   */
  showReminder: (reminder, toast, navigate = null) => {
    if (!reminder || !toast) return

    // Ne pas afficher si tous les rappels sont désactivés
    if (moderationReminders.areAllRemindersDisabled()) return

    // Ne pas afficher si ce rappel spécifique est désactivé
    if (reminder.key && moderationReminders.isReminderDisabled(reminder.key)) return

    const toastOptions = {
      duration: 3000, // Fermeture automatique après 3 secondes
      position: 'top-right',
      icon: reminder.type === 'warning' ? '⚠️' : 'ℹ️',
      style: { cursor: 'default', maxWidth: '400px' }
    }

    const toastId = toast((t) => (
      <div style={{ position: 'relative', paddingRight: '28px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ lineHeight: '1.4' }}>{reminder.message}</div>
        {reminder.link && (
          <a
            href={reminder.link}
            onClick={(e) => {
              e.preventDefault()
              if (navigate) navigate(reminder.link)
              else window.location.href = reminder.link
              toast.dismiss(t.id)
            }}
            style={{ color: '#1a73e8', textDecoration: 'underline', fontSize: '0.9rem' }}
          >
            👉 {reminder.linkText}
          </a>
        )}
        <button
          onClick={(e) => {
            e.stopPropagation()
            if (reminder.key) moderationReminders.disableReminder(reminder.key)
            toast.dismiss(t.id)
          }}
          style={{
            position: 'absolute',
            top: '4px',
            right: '4px',
            background: 'none',
            border: 'none',
            fontSize: '16px',
            cursor: 'pointer',
            color: '#666',
            padding: '2px 4px',
          }}
          onMouseEnter={(e) => e.target.style.color = '#333'}
          onMouseLeave={(e) => e.target.style.color = '#666'}
          title="Ne plus afficher ce rappel"
          aria-label="Ne plus afficher ce rappel"
        >
          ❌
        </button>
      </div>
    ), toastOptions)

    return toastId
  }
}
