/**
 * Service de rappels automatiques de modération
 * Affiche des rappels contextuels selon les actions de l'utilisateur
 */

export const moderationReminders = {
  /**
   * Rappel pour les messages privés
   */
  chatMessage: () => {
    return {
      type: 'info',
      message: '💬 Rappel : Respectez les autres utilisateurs dans vos conversations. Les messages inappropriés sont automatiquement détectés et peuvent entraîner des sanctions.',
      link: '/legal/moderation',
      linkText: 'Voir les règles'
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
      linkText: 'Consulter les règles animales'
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
      linkText: 'Voir les règles de reproduction'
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
      linkText: 'Règles animales'
    }
  },

  /**
   * Affiche un rappel via toast
   */
  showReminder: (reminder, toast) => {
    if (!reminder || !toast) return

    const toastOptions = {
      duration: 8000,
      position: 'top-right',
      icon: reminder.type === 'warning' ? '⚠️' : 'ℹ️',
    }

    // Afficher le message avec un lien dans le texte
    if (reminder.link) {
      const fullMessage = `${reminder.message}\n\n👉 Cliquez pour voir : ${reminder.linkText}`
      const toastId = toast(fullMessage, {
        ...toastOptions,
        onClick: () => {
          window.location.href = reminder.link
          toast.dismiss(toastId)
        },
        style: {
          cursor: 'pointer'
        }
      })
    } else {
      toast(reminder.message, toastOptions)
    }
  }
}

