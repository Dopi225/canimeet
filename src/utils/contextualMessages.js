/**
 * Utilitaires pour messages contextuels dynamiques
 * Rend l'interface plus personnalisée et engageante
 */

/**
 * Retourne un message de salutation selon l'heure
 */
export const getGreeting = () => {
  const hour = new Date().getHours()
  
  if (hour < 6) return 'Bonne nuit'
  if (hour < 12) return 'Bonjour'
  if (hour < 18) return 'Bon après-midi'
  if (hour < 22) return 'Bonsoir'
  return 'Bonne soirée'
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
    return `En balade depuis ${walkDuration}`
  }
  
  // Priorité 2 : Personnes en balade à proximité
  if (nearbyCount > 0) {
    if (nearbyCount === 1) {
      return '1 personne est en balade près de toi'
    }
    return `${nearbyCount} personnes sont en balade près de toi`
  }
  
  // Priorité 3 : Activité récente de l'utilisateur
  if (recentWalksCount > 0) {
    if (recentWalksCount === 1) {
      return '1 balade cette semaine, bien joué'
    }
    return `${recentWalksCount} balades cette semaine, super rythme`
  }
  
  // Priorité 4 : Encouragement basé sur la dernière balade
  if (lastWalkDate) {
    const daysSinceLastWalk = Math.floor(
      (new Date() - new Date(lastWalkDate)) / (1000 * 60 * 60 * 24)
    )
    
    if (daysSinceLastWalk === 0) {
      return 'Tu as deja fait une balade aujourd\'hui, bravo'
    }
    if (daysSinceLastWalk === 1) {
      return 'Pret pour une nouvelle balade ?'
    }
    if (daysSinceLastWalk > 3) {
      return 'Ca fait un moment, une petite sortie ?'
    }
  }
  
  // Priorité 5 : Message selon la météo (si disponible)
  if (weatherCondition) {
    if (weatherCondition === 'sunny') {
      return 'Magnifique journee pour une balade'
    }
    if (weatherCondition === 'cloudy') {
      return 'Temps ideal pour sortir'
    }
    if (weatherCondition === 'rainy') {
      return 'Un peu de pluie n\'arrete pas les motivés'
    }
  }
  
  // Message par défaut selon l'heure
  const hour = new Date().getHours()
  if (hour < 12) {
    return 'Belle journee pour une balade'
  }
  if (hour < 18) {
    return 'Parfait pour une sortie'
  }
  return 'Une petite balade du soir ?'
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
    'Bravo, belle balade',
    'Superbe sortie',
    'Excellent rythme',
    'Tu assures',
    'Magnifique balade',
    'Ton chien a adore',
    'Mission accomplie',
    'Felicitations'
  ]
  
  // Message spécial pour longues balades
  if (duration && duration > 60) {
    return 'Quelle longue balade, bravo'
  }
  
  // Message spécial pour longues distances
  if (distance && distance > 5) {
    return 'Distance impressionnante, tu geres'
  }
  
  // Message aléatoire
  return messages[Math.floor(Math.random() * messages.length)]
}

/**
 * Retourne un message pour encourager l'installation PWA
 */
export const getPWAInstallMessage = (walkCount = 0) => {
  if (walkCount >= 3) {
  return 'Installe INWOOF pour rencontrer des copains en un clic depuis ton ecran d\'accueil.'
  }
  if (walkCount >= 2) {
  return 'Tu aimes INWOOF ? Installe l\'app pour un acces encore plus rapide.'
  }
  return 'Ajoute INWOOF a ton ecran d\'accueil pour un acces instantane.'
}

/**
 * Retourne un message pour encourager les notifications
 */
export const getPushNotificationMessage = () => {
  const messages = [
    'Reste alerte quand quelqu\'un s\'interesse a ton chien pres de chez toi.',
    'Ne rate plus aucune opportunite de rencontre.',
    'Active les notifications pour rester connecte.'
  ]
  
  return messages[Math.floor(Math.random() * messages.length)]
}

/**
 * Retourne un message d'encouragement pour première balade
 */
export const getFirstWalkEncouragement = () => {
  return 'Pret pour ta premiere rencontre avec INWOOF ? C\'est parti.'
}

/**
 * Retourne un message pour célébrer un milestone
 */
export const getMilestoneMessage = (walkCount) => {
  if (walkCount === 1) {
    return 'Premiere balade, bienvenue dans la communaute.'
  }
  if (walkCount === 5) {
    return '5 rencontres, tu prends le rythme.'
  }
  if (walkCount === 10) {
    return '10 balades, tu deviens un habitue.'
  }
  if (walkCount === 25) {
    return '25 balades, membre actif de la communaute.'
  }
  if (walkCount === 50) {
    return '50 balades, tu es une legende.'
  }
  if (walkCount === 100) {
    return '100 balades, niveau champion.'
  }
  
  // Multiples de 10
  if (walkCount % 10 === 0) {
    return `${walkCount} balades, continue comme ca.`
  }
  
  return null
}

/**
 * Retourne un message contextuel pour la carte vivante
 */
export const getLiveMapMessage = (nearbyCount = 0, activeCount = 0) => {
  if (nearbyCount === 0 && activeCount === 0) {
    return 'Sois le premier a sortir en balade.'
  }
  
  if (nearbyCount > 0) {
    return `${nearbyCount} personne${nearbyCount > 1 ? 's' : ''} en balade pres de toi`
  }
  
  if (activeCount > 0) {
    return `${activeCount} personne${activeCount > 1 ? 's' : ''} en balade actuellement`
  }
  
  return 'Decouvre qui est en balade autour de toi'
}

/**
 * Retourne un message pour le matching
 */
export const getMatchingMessage = (matchCount = 0, newMatchesToday = 0) => {
  if (newMatchesToday > 0) {
    return `${newMatchesToday} nouveau${newMatchesToday > 1 ? 'x' : ''} match${newMatchesToday > 1 ? 's' : ''} aujourd'hui`
  }
  
  if (matchCount === 0) {
    return 'Decouvre des compagnons de balade compatibles'
  }
  
  if (matchCount === 1) {
    return 'Tu as 1 match, commence la discussion'
  }
  
  return `${matchCount} matches, organise une balade ensemble`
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
    0: 'Bon dimanche, profite bien de ta journee.',
    1: 'Bon lundi, lance bien ta semaine.',
    2: 'Bon mardi, garde le rythme.',
    3: 'Bon mercredi, la semaine avance bien.',
    4: 'Bon jeudi, le week-end approche.',
    5: 'Bon vendredi, profite de ta soiree.',
    6: 'Bon samedi, belle journee a toi.'
  }
  
  return messages[day]
}
