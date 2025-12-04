/**
 * Service de gestion du captcha invisible
 */

let captchaChallenge = null;
let captchaExpiresAt = null;

/**
 * Génère un challenge captcha
 */
export async function generateCaptchaChallenge() {
  try {
    const response = await fetch('/api/captcha/challenge', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    });
    
    if (response.ok) {
      const data = await response.json();
      captchaChallenge = data.challenge;
      captchaExpiresAt = Date.now() + (5 * 60 * 1000); // 5 minutes
      return captchaChallenge;
    }
  } catch (error) {
    // Import logger dynamiquement pour éviter les dépendances circulaires
    import('./logger.js').then(({ default: logger }) => {
      logger.error('Erreur génération captcha:', error);
    });
  }
  
  return null;
}

/**
 * Récupère le challenge actuel ou en génère un nouveau
 */
export async function getCaptchaChallenge() {
  // Vérifier si le challenge est encore valide
  if (captchaChallenge && captchaExpiresAt && Date.now() < captchaExpiresAt) {
    return captchaChallenge;
  }
  
  // Générer un nouveau challenge
  return await generateCaptchaChallenge();
}

/**
 * Vérifie si un captcha est requis pour une action
 */
export async function requiresCaptcha(action) {
  try {
    const response = await fetch(`/api/captcha/check?action=${action}`, {
      method: 'GET',
      credentials: 'include',
    });
    
    if (response.ok) {
      const data = await response.json();
      return data.requires_captcha || false;
    }
  } catch (error) {
    // Import logger dynamiquement pour éviter les dépendances circulaires
    import('./logger.js').then(({ default: logger }) => {
      logger.error('Erreur vérification captcha:', error);
    });
  }
  
  // En cas d'erreur, supposer qu'un captcha est requis pour sécurité
  return true;
}

/**
 * Réinitialise le challenge
 */
export function resetCaptcha() {
  captchaChallenge = null;
  captchaExpiresAt = null;
}

