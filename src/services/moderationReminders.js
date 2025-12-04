/**
 * Service de rappels automatiques de modération
 * Affiche des rappels contextuels selon les actions de l'utilisateur
 */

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
   * Rappel pour les messages privés
   */
  chatMessage: () => {
    return {
      type: 'info',
      message: '💬 Rappel : Respectez les autres utilisateurs dans vos conversations. Les messages inappropriés sont automatiquement détectés et peuvent entraîner des sanctions.',
      link: '/legal/moderation',
      linkText: 'Voir les règles',
      key: 'chatMessage'
    }
  },

  /**
   * Rappel pour la création d'activité
   */
  createActivity: () => {
    return {
      type: 'warning',
      message: '⚠️ Important : Les rencontres entre animaux doivent être supervisées par un adulte responsable. Assurez-vous que tous les participants sont à jour de leurs vaccinations.',
      link: '/legal/animal-rules',
      linkText: 'Consulter les règles animales',
      key: 'createActivity'
    }
  },

  /**
   * Rappel pour la création d'annonce de saillie
   */
  createBreedingAnnouncement: () => {
    return {
      type: 'warning',
      message: '🐾 Rappel : Pour toute saillie, consultez un vétérinaire, vérifiez l\'état de santé des animaux et établissez un accord écrit avec le propriétaire.',
      link: '/legal/animal-rules',
      linkText: 'Voir les règles de reproduction',
      key: 'createBreedingAnnouncement'
    }
  },

  /**
   * Rappel pour la modification du profil animal
   */
  updatePetProfile: () => {
    return {
      type: 'info',
      message: '📋 Assurez-vous que toutes les informations sont exactes, notamment l\'état de santé et les vaccinations. Les faux profils peuvent entraîner des sanctions.',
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
    if (moderationReminders.areAllRemindersDisabled()) {
      return
    }

    // Ne pas afficher si ce rappel spécifique est désactivé
    if (reminder.key && moderationReminders.isReminderDisabled(reminder.key)) {
      return
    }

    const toastOptions = {
      duration: 8000,
      position: 'top-right',
      icon: reminder.type === 'warning' ? '⚠️' : 'ℹ️',
    }

    // Afficher le message avec un lien dans le texte et un bouton de fermeture
    if (reminder.link) {
      const fullMessage = `${reminder.message}\n\n👉 ${reminder.linkText}`
      const toastId = toast(fullMessage, {
        ...toastOptions,
        action: {
          label: 'Ne plus afficher',
          onClick: () => {
            if (reminder.key) {
              moderationReminders.disableReminder(reminder.key)
            }
            toast.dismiss(toastId)
          }
        },
        onClick: () => {
          // Utiliser navigate si disponible (pas de reload), sinon window.location
          if (navigate && typeof navigate === 'function') {
            navigate(reminder.link)
          } else {
            // Fallback : utiliser window.location mais sans reload forcé
            window.location.href = reminder.link
          }
          toast.dismiss(toastId)
        },
        style: {
          cursor: 'pointer'
        }
      })
    } else {
      const toastId = toast(reminder.message, {
        ...toastOptions,
        action: {
          label: 'Ne plus afficher',
          onClick: () => {
            if (reminder.key) {
              moderationReminders.disableReminder(reminder.key)
            }
            toast.dismiss(toastId)
          }
        }
      })
    }
  }
}

