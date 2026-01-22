/**
 * Utilitaires pour messages contextuels dynamiques
 * Rend l'interface plus personnalisée et engageante
 */

/**
 * Retourne un message de salutation selon l'heure
 */
export const getGreeting = () => {
  const hour = new Date().getHours()
  
  if (hour < 6) return '🌙 Bonne nuit'
  if (hour < 12) return '☀️ Bonjour'
  if (hour < 18) return '🌤️ Bon après-midi'
  if (hour < 22) return '🌆 Bonsoir'
  return '🌙 Bonne soirée'
}

/**
 * Retourne un message contextuel selon l'état de l'utilisateur
 */
export const getContextualMessage = ({
  isWalking = false,
  walkDuration = null,
  nearbyCount = 0,
  recentWalksCount = 0,
  lastWalkDate = null,
  weatherCondition = null
}) => {
  // Priorité 1 : En balade actuellement
  if (isWalking && walkDuration) {
    return `🚶 En balade depuis ${walkDuration}`
  }
  
  // Priorité 2 : Personnes en balade à proximité
  if (nearbyCount > 0) {
    if (nearbyCount === 1) {
      return '🌟 1 personne en balade près de vous'
    }
    return `🌟 ${nearbyCount} personnes en balade près de vous`
  }
  
  // Priorité 3 : Activité récente de l'utilisateur
  if (recentWalksCount > 0) {
    if (recentWalksCount === 1) {
      return '🎉 1 balade cette semaine !'
    }
    return `🎉 ${recentWalksCount} balades cette semaine !`
  }
  
  // Priorité 4 : Encouragement basé sur la dernière balade
  if (lastWalkDate) {
    const daysSinceLastWalk = Math.floor(
      (new Date() - new Date(lastWalkDate)) / (1000 * 60 * 60 * 24)
    )
    
    if (daysSinceLastWalk === 0) {
      return '✨ Déjà une balade aujourd\'hui ! Bravo !'
    }
    if (daysSinceLastWalk === 1) {
      return '🐾 Prêt pour une nouvelle balade ?'
    }
    if (daysSinceLastWalk > 3) {
      return '💕 Ça fait un moment ! Une petite sortie ?'
    }
  }
  
  // Priorité 5 : Message selon la météo (si disponible)
  if (weatherCondition) {
    if (weatherCondition === 'sunny') {
      return '☀️ Magnifique journée pour une balade !'
    }
    if (weatherCondition === 'cloudy') {
      return '⛅ Temps idéal pour sortir !'
    }
    if (weatherCondition === 'rainy') {
      return '🌧️ Un peu de pluie n\'arrête pas les vrais !'
    }
  }
  
  // Message par défaut selon l'heure
  const hour = new Date().getHours()
  if (hour < 12) {
    return '☀️ Belle journée pour une balade !'
  }
  if (hour < 18) {
    return '🌤️ Parfait pour une sortie !'
  }
  return '🌙 Une petite balade du soir ?'
}

/**
 * Formate une durée en format lisible
 */
export const formatDuration = (startTime) => {
  if (!startTime) return null
  
  const start = new Date(startTime)
  const now = new Date()
  const diffMs = now - start
  
  const minutes = Math.floor(diffMs / (1000 * 60))
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  
  if (hours > 0) {
    if (remainingMinutes > 0) {
      return `${hours}h${remainingMinutes}min`
    }
    return `${hours}h`
  }
  
  if (minutes < 1) {
    return 'quelques secondes'
  }
  
  return `${minutes}min`
}

/**
 * Retourne un message d'encouragement après une balade
 */
export const getWalkCompletionMessage = (duration, distance = null) => {
  const messages = [
    '🎉 Bravo ! Belle balade !',
    '✨ Superbe sortie !',
    '🌟 Excellent travail !',
    '💪 Vous assurez !',
    '🐾 Magnifique balade !',
    '❤️ Votre chien est ravi !',
    '🏆 Mission accomplie !',
    '🎊 Félicitations !'
  ]
  
  // Message spécial pour longues balades
  if (duration && duration > 60) {
    return '🏆 Wow ! Quelle longue balade ! Bravo !'
  }
  
  // Message spécial pour longues distances
  if (distance && distance > 5) {
    return '🚀 Incroyable distance parcourue ! Champion !'
  }
  
  // Message aléatoire
  return messages[Math.floor(Math.random() * messages.length)]
}

/**
 * Retourne un message pour encourager l'installation PWA
 */
export const getPWAInstallMessage = (walkCount = 0) => {
  if (walkCount >= 3) {
    return 'Installez CaniMeet pour démarrer une balade en 1 clic depuis votre écran d\'accueil ! 📱'
  }
  if (walkCount >= 2) {
    return 'Vous aimez CaniMeet ? Installez l\'app pour un accès encore plus rapide ! ⚡'
  }
  return 'Ajoutez CaniMeet à votre écran d\'accueil pour un accès instantané ! 🚀'
}

/**
 * Retourne un message pour encourager les notifications
 */
export const getPushNotificationMessage = () => {
  const messages = [
    'Soyez alerté quand quelqu\'un est en balade près de chez vous ! 🔔',
    'Recevez des notifications quand vos amis sortent en balade ! 💬',
    'Ne manquez plus aucune opportunité de rencontre ! 🐾',
    'Activez les notifications pour rester connecté ! 📱'
  ]
  
  return messages[Math.floor(Math.random() * messages.length)]
}

/**
 * Retourne un message d'encouragement pour première balade
 */
export const getFirstWalkEncouragement = () => {
  return '🎉 Prêt pour votre première balade avec CaniMeet ? C\'est parti !'
}

/**
 * Retourne un message pour célébrer un milestone
 */
export const getMilestoneMessage = (walkCount) => {
  if (walkCount === 1) {
    return '🎊 Première balade ! Bienvenue dans la communauté !'
  }
  if (walkCount === 5) {
    return '🌟 5 balades ! Vous prenez le rythme !'
  }
  if (walkCount === 10) {
    return '🏆 10 balades ! Vous êtes un habitué !'
  }
  if (walkCount === 25) {
    return '💎 25 balades ! Membre actif de la communauté !'
  }
  if (walkCount === 50) {
    return '👑 50 balades ! Vous êtes une légende !'
  }
  if (walkCount === 100) {
    return '🚀 100 balades ! Champion absolu !'
  }
  
  // Multiples de 10
  if (walkCount % 10 === 0) {
    return `🎯 ${walkCount} balades ! Continue comme ça !`
  }
  
  return null
}

/**
 * Retourne un message contextuel pour la carte vivante
 */
export const getLiveMapMessage = (nearbyCount = 0, activeCount = 0) => {
  if (nearbyCount === 0 && activeCount === 0) {
    return '🗺️ Soyez le premier à sortir en balade !'
  }
  
  if (nearbyCount > 0) {
    return `🌟 ${nearbyCount} personne${nearbyCount > 1 ? 's' : ''} en balade près de vous`
  }
  
  if (activeCount > 0) {
    return `🚶 ${activeCount} personne${activeCount > 1 ? 's' : ''} en balade actuellement`
  }
  
  return '🗺️ Découvrez qui est en balade autour de vous'
}

/**
 * Retourne un message pour le matching
 */
export const getMatchingMessage = (matchCount = 0, newMatchesToday = 0) => {
  if (newMatchesToday > 0) {
    return `💕 ${newMatchesToday} nouveau${newMatchesToday > 1 ? 'x' : ''} match${newMatchesToday > 1 ? 's' : ''} aujourd'hui !`
  }
  
  if (matchCount === 0) {
    return '💕 Découvrez des compagnons de balade compatibles !'
  }
  
  if (matchCount === 1) {
    return '❤️ Vous avez 1 match ! Commencez à discuter !'
  }
  
  return `❤️ ${matchCount} matches ! Organisez une balade ensemble !`
}

/**
 * Retourne un emoji selon la météo
 */
export const getWeatherEmoji = (condition) => {
  const emojiMap = {
    'sunny': '☀️',
    'cloudy': '⛅',
    'rainy': '🌧️',
    'stormy': '⛈️',
    'snowy': '❄️',
    'foggy': '🌫️',
    'windy': '💨'
  }
  
  return emojiMap[condition] || '🌤️'
}

/**
 * Retourne un message selon le jour de la semaine
 */
export const getDayMessage = () => {
  const day = new Date().getDay()
  const messages = {
    0: '🌞 Bon dimanche ! Profitez de cette journée !',
    1: '💪 Bon lundi ! Commencez la semaine en beauté !',
    2: '🚀 Bon mardi ! Gardez le rythme !',
    3: '🌟 Bon mercredi ! Mi-semaine déjà !',
    4: '🎯 Bon jeudi ! Bientôt le week-end !',
    5: '🎉 Bon vendredi ! Le week-end approche !',
    6: '🌈 Bon samedi ! Profitez bien !'
  }
  
  return messages[day]
}
