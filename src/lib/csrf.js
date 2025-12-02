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
    const response = await fetch('/api/csrf/token', {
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
    console.error('Erreur récupération CSRF token:', error);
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
  if (stored) {
    csrfToken = stored;
  } else {
    // Sinon, le récupérer du serveur
    getCsrfToken();
  }
}

