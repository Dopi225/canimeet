/**
 * Service de gestion des tokens CSRF
 */

let csrfToken = null;

/**
 * Récupère le token CSRF depuis le serveur
 */
export async function getCsrfToken() {
  if (csrfToken) {
    return csrfToken;
  }

  try {
    const { getApiPathPrefix } = await import('@/config/env.js');
    const prefix = getApiPathPrefix();
    const response = await fetch(`${prefix}/csrf/token`, {
      method: 'GET',
      credentials: 'include',
    });

    if (response.ok) {
      const data = await response.json();
      csrfToken = data.token;
      sessionStorage.setItem('csrf_token', csrfToken);
      return csrfToken;
    }
  } catch (error) {
    // Import logger dynamiquement pour éviter les dépendances circulaires
    import('./logger.js').then(({ default: logger }) => {
      logger.error('Erreur récupération CSRF token:', error);
    });
  }

  return null;
}

/**
 * Réinitialise le token CSRF
 */
export function resetCsrfToken() {
  csrfToken = null;
  sessionStorage.removeItem('csrf_token');
}

/**
 * Initialise le token CSRF au chargement de l'application
 */
export function initCsrf() {
  // Récupérer le token depuis le sessionStorage si disponible
  const stored = sessionStorage.getItem('csrf_token');

  // 🔒 Sécurisation : ne jamais réutiliser une valeur invalide
  // (anciennes sessions où "undefined" ou "null" ont pu être stockés par erreur)
  if (stored && stored !== 'undefined' && stored !== 'null') {
    csrfToken = stored;
  } else if (stored) {
    // Nettoyer les anciennes valeurs invalides
    sessionStorage.removeItem('csrf_token');
    csrfToken = null;
  }

  // Si aucun token valide en cache, le récupérer du serveur (best‑effort)
  if (!csrfToken) {
    getCsrfToken();
  }
}

