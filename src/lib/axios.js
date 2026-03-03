import axios from 'axios';
import { getCaptchaChallenge, requiresCaptcha } from './captcha.js';
import logger from './logger.js';
import { retryWithBackoff } from './utils.js';

const api = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true, // Important pour envoyer les cookies HTTP-only
  timeout: 25000, // 25 secondes (augmenté pour routes lentes : création pet, géocodage location)
});
 
// Routes sensibles à masquer dans la console
const SENSITIVE_ROUTES = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/users/profile',
  '/users/settings',
  '/users/delete-account',
  '/conversations',
  '/messages',
  '/reports',
  '/admin',
  '/blocks',
  '/matches',
  '/activities',
];

// Fonction pour déterminer si une route est sensible
const isSensitiveRoute = (url) => {
  return SENSITIVE_ROUTES.some(route => url.includes(route));
};

// Fonction pour obfusquer l'URL dans les logs
const obfuscateUrl = (url) => {
  if (!isSensitiveRoute(url)) return url;
  // Remplacer par un identifiant générique
  const parts = url.split('/');
  const lastPart = parts[parts.length - 1];
  if (lastPart.match(/^\d+$/)) {
    return `${parts.slice(0, -1).join('/')}/[ID]`;
  }
  return url.replace(/\/\d+/g, '/[ID]').replace(/\/[^/]+$/g, '/[RESOURCE]');
};

// Intercepteur pour ajouter le token, CSRF, captcha et masquer les requêtes sensibles
api.interceptors.request.use(
  async (config) => {
    // 🔥 AUDIT 2025 : Utiliser le store réseau centralisé
    const { useNetworkStore } = await import('@/store/networkStore')
    const networkStatus = useNetworkStore.getState().status
    
    // Vérifier si on est hors ligne pour les requêtes modifiantes
    if (networkStatus === 'offline' && ['POST', 'PUT', 'DELETE', 'PATCH'].includes(config.method?.toUpperCase())) {
      // Mettre en queue offline
      const { queueOfflineAction } = await import('./offlineQueue.js')
      queueOfflineAction({
        type: 'API_REQUEST',
        url: config.url,
        method: config.method,
        data: config.data
      })
      
      // Retourner une promesse rejetée avec un code spécial
      return Promise.reject({
        isOffline: true,
        message: 'Hors ligne. L\'action sera synchronisée automatiquement.'
      })
    }
    // Si le header Authorization est déjà défini (par exemple après un refresh), l'utiliser
    if (config.headers.Authorization && config.headers.Authorization.startsWith('Bearer ')) {
      // Le token est déjà défini, ne pas le remplacer
      return config;
    }
    
    // Récupérer le token depuis sessionStorage (plus sécurisé que localStorage)
    let token = sessionStorage.getItem('token');
    
    // Si pas de token dans sessionStorage, essayer depuis le store (fallback)
    if (!token) {
      try {
        const { useAuthStore } = await import('@/store/authStore');
        token = useAuthStore.getState().token;
        // Si trouvé dans le store, synchroniser avec sessionStorage
        if (token) {
          sessionStorage.setItem('token', token);
        }
      } catch {
        // Ignorer si le store n'est pas disponible
      }
    }
    
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // Ajouter le token CSRF pour les requêtes modifiantes
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(config.method?.toUpperCase())) {
      let csrfToken = null;
      try {
        csrfToken = sessionStorage.getItem('csrf_token');
      } catch {
        // ignore: si le storage n'est pas dispo, on ne casse pas la requête
        csrfToken = null;
      }

      // Ne pas propager de valeur invalide (ex: chaîne "undefined" ou "null")
      if (csrfToken && csrfToken !== 'undefined' && csrfToken !== 'null') {
        config.headers['X-CSRF-Token'] = csrfToken;
      } else if (csrfToken) {
        // Nettoyer un éventuel ancien mauvais état sans changer la logique métier
        try {
          sessionStorage.removeItem('csrf_token');
        } catch {
          // best‑effort uniquement
        }
      }
    }

    // Vérifier si un captcha est requis (avec timeout global pour ne jamais bloquer la requête)
    if (isSensitiveRoute(config.url) && ['POST', 'PUT', 'PATCH'].includes(config.method?.toUpperCase())) {
      try {
        const action = config.url.split('/')[1] || 'default';
        await Promise.race([
          (async () => {
            const needsCaptcha = await requiresCaptcha(action);
            if (!needsCaptcha) return;
            const challenge = await getCaptchaChallenge();
            if (challenge) {
              config.data = { ...config.data, captcha_challenge: challenge };
            }
          })(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('captcha_timeout')), 8000)),
        ]).catch(() => { /* continuer sans captcha */ });
      } catch {
        // Ne pas bloquer : la requête part sans captcha
      }
    }

    // Masquer les requêtes sensibles dans la console
    if (isSensitiveRoute(config.url)) {
      // Les logs sont déjà gérés par logger.js (désactivés en production)
      
      config.metadata = {
        originalUrl: config.url,
        obfuscatedUrl: obfuscateUrl(config.url),
        isSensitive: true
      };
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Système de file d'attente pour éviter les refresh tokens multiples simultanés
let refreshTokenPromise = null;
let isRefreshing = false;
let refreshLock = false; // 🔥 P1 FIX : Verrou explicite pour éviter race conditions
const failedQueue = [];
let lastRefreshTime = 0;
const REFRESH_COOLDOWN = 1000; // 1 seconde de cooldown entre les refreshs

// Compteur d'échecs 401 consécutifs pour éviter les boucles infinies
let consecutive401Errors = 0;
const MAX_CONSECUTIVE_401 = 3; // Après 3 échecs, désactiver temporairement

// Fonction pour traiter la file d'attente après un refresh réussi
const processQueue = (token, error = null) => {
  failedQueue.forEach(prom => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue.length = 0;
};

// Fonction pour déconnecter proprement l'utilisateur
const logout = async (message = null) => {
  try {
    const { clearAllDataOnLogout } = await import('@/lib/clearStorageOnLogout');
    clearAllDataOnLogout(null); // Vide tout le stockage (cache RQ, localStorage, sessionStorage) pour ne garder aucune donnée d'un autre compte
  } catch (e) {
    logger.error('Erreur lors du nettoyage au logout:', e);
  }
  try {
    const { useAuthStore } = await import('@/store/authStore');
    useAuthStore.getState().logout();
  } catch (e) {
    logger.error('Erreur lors de la déconnexion:', e);
  }
  
  // Afficher un message si fourni
  if (message) {
    // Utiliser une notification ou un toast si disponible
    if (window.showNotification) {
      window.showNotification(message, 'warning');
    } else {
      alert(message);
    }
  }
  
  // Rediriger vers la page de login seulement si on n'y est pas déjà
  const currentPath = window.location.pathname;
  if (!currentPath.includes('/login') && !currentPath.includes('/register')) {
    window.location.href = '/login';
  }
};

// Intercepteur pour gérer les erreurs et refresh token
api.interceptors.response.use(
  (response) => {
    // Réinitialiser le compteur d'échecs en cas de succès
    consecutive401Errors = 0;
    
    // Si réponse depuis le cache, indiquer dans les headers
    if (response?.headers?.['x-served-from-cache'] === 'true') {
      logger.debug('[API] Réponse servie depuis le cache')
    }
    
    // Gérer les headers de rate limiting
    const rateLimitRemaining = response.headers['x-ratelimit-remaining']
    // const rateLimitReset = response.headers['x-ratelimit-reset'] // Réservé pour usage futur
    
    if (rateLimitRemaining !== undefined) {
      const remaining = parseInt(rateLimitRemaining, 10)
      // Avertir si on approche de la limite (moins de 20% restant)
      if (remaining < 20 && remaining > 0) {
        logger.warn(`Rate limit: ${remaining} requêtes restantes`)
      }
    }
    
    return response
  },
  async (error) => {
    const originalRequest = error.config;

    // HOTFIX 2025-12-11: Gérer les erreurs 429 (Too Many Requests) de façon non-fatale
    if (error.response?.status === 429) {
      const errorData = error.response.data || {}
      const errors = errorData.errors || {}
      const upgradeAction = errors.upgrade_action ?? errorData.upgrade_action
      if (upgradeAction) {
        window.dispatchEvent(
          new CustomEvent('subscription-limit-error', { detail: { response: error.response } })
        )
      }

      const retryAfter = parseInt(error.response.headers['retry-after'] || errorData.retry_after || 60, 10)
      const actionType = error.response.headers['x-ratelimit-action-type'] || errorData.action_type || 'unknown'
      
      logger.warn('Rate limit atteint:', {
        actionType,
        retryAfter,
        path: originalRequest.url,
        ...errorData
      })
      
      // Si c'est une erreur de refresh token, déconnecter immédiatement (sécurité)
      if (originalRequest.url?.includes('/auth/refresh')) {
        await logout();
        return Promise.reject(error);
      }
      
      // HOTFIX: Ne pas rejeter immédiatement - transformer en réponse non-fatale
      // Pour les requêtes GET (read), on peut simplement retourner une erreur gracieuse
      // Pour les mutations (POST/PUT/DELETE), on affiche un toast et on rejette gracieusement
      const isReadRequest = originalRequest.method?.toUpperCase() === 'GET'
      
      // Attendre avant de réessayer (avec backoff exponentiel)
      const backoffDelay = Math.min(retryAfter * 1000, 60000); // Max 60 secondes
      
      // Réessayer la requête originale (une seule fois) avec backoff
      if (!originalRequest._retry429) {
        originalRequest._retry429 = true;
        // Attendre le backoff avant de réessayer
        await new Promise(resolve => setTimeout(resolve, backoffDelay))
        try {
          return await api(originalRequest);
        } catch (retryError) {
          // Si le retry échoue aussi, continuer avec la gestion gracieuse
          if (retryError.response?.status === 429) {
            // Ne pas rejeter brutalement - créer une erreur gracieuse
            const gracefulError = new Error(errorData.message || 'Trop de requêtes. Veuillez patienter.')
            gracefulError.response = error.response
            gracefulError.isRateLimit = true
            gracefulError.retryAfter = retryAfter
            gracefulError.actionType = actionType
            // Pour les requêtes read, on peut retourner une réponse vide plutôt que de crasher
            if (isReadRequest) {
              // Retourner une réponse vide pour éviter le crash UI
              return Promise.resolve({
                data: null,
                status: 429,
                statusText: 'Too Many Requests',
                headers: error.response.headers,
                config: originalRequest
              })
            }
            return Promise.reject(gracefulError)
          }
          return Promise.reject(retryError)
        }
      }
      
      // Si déjà retry, créer une erreur gracieuse (non-fatale)
      const gracefulError = new Error(errorData.message || 'Trop de requêtes. Veuillez patienter.')
      gracefulError.response = error.response
      gracefulError.isRateLimit = true
      gracefulError.retryAfter = retryAfter
      gracefulError.actionType = actionType
      
      // Pour les requêtes read, retourner une réponse vide plutôt que de crasher
      if (isReadRequest) {
        return Promise.resolve({
          data: null,
          status: 429,
          statusText: 'Too Many Requests',
          headers: error.response.headers,
          config: originalRequest
        })
      }
      
      // Pour les mutations, rejeter gracieusement (sera géré par onError avec toast)
      return Promise.reject(gracefulError)
    }

    // Si erreur 401
    if (error.response?.status === 401 && !originalRequest._retry) {
      const errorCode = error.response?.data?.error_code;
      // const errorMessage = error.response?.data?.error || 'Unauthorized'; // Réservé pour usage futur
      
      // Ne pas forcer la déconnexion sur les endpoints d'auth (login/register/forgot/reset)
      const authEndpoints = ['/auth/login', '/auth/register', '/auth/forgot-password', '/auth/reset-password'];
      const requestUrl = originalRequest?.url || '';
      if (authEndpoints.some(endpoint => requestUrl.includes(endpoint))) {
        return Promise.reject(error);
      }
      
      // Ignorer les requêtes de refresh elles-mêmes
      if (originalRequest.url?.includes('/auth/refresh')) {
        // Le refresh a échoué, déconnecter
        await logout();
        return Promise.reject(error);
      }

      // ============================================
      // GESTION DEVICE_SESSION_INVALIDATED
      // ============================================
      if (errorCode === 'DEVICE_SESSION_INVALIDATED') {
        logger.warn('Session invalidée - Connexion depuis un autre appareil détectée');
        await logout('Vous avez été connecté depuis un autre appareil. Veuillez vous reconnecter.');
        return Promise.reject(error);
      }

      // Si l'erreur n'est pas EXPIRED_TOKEN, ne pas essayer de refresh
      // Cela évite les boucles infinies sur les tokens invalides
      if (errorCode && errorCode !== 'EXPIRED_TOKEN') {
        // Token invalide ou manquant, déconnecter directement
        logger.warn('Token invalide ou manquant, déconnexion...', errorCode);
        await logout();
        return Promise.reject(error);
      }

      // Si pas de code d'erreur mais 401, vérifier si c'est vraiment un token expiré
      // En vérifiant si on a un token dans sessionStorage
      const currentToken = sessionStorage.getItem('token');
      if (!currentToken && errorCode !== 'EXPIRED_TOKEN') {
        // Pas de token du tout, déconnecter
        await logout();
        return Promise.reject(error);
      }

      consecutive401Errors++;
      if (consecutive401Errors >= MAX_CONSECUTIVE_401) {
        try {
          const { useAuthStore } = await import('@/store/authStore');
          if (useAuthStore.getState().isWithinLoginGrace?.()) {
            logger.warn('Trop de 401 juste après login, pas de déconnexion (grace period)');
            return Promise.reject(error);
          }
        } catch { /* store non dispo */ }
        logger.warn('Trop d\'erreurs 401 consécutives, déconnexion...');
        await logout();
        return Promise.reject(error);
      }

      const currentPath = window.location.pathname;
      const isAuthPage = currentPath.includes('/login') || currentPath.includes('/register');

      if (isAuthPage) {
        // Déjà sur la page d'auth, ne pas essayer de refresh
        return Promise.reject(error);
      }

      // Vérifier le cooldown pour éviter les refreshs trop fréquents
      const now = Date.now();
      if (now - lastRefreshTime < REFRESH_COOLDOWN && isRefreshing) {
        // Attendre que le refresh en cours se termine
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then(token => {
            // Créer une nouvelle config avec le nouveau token
            const newConfig = {
              ...originalRequest,
              headers: {
                ...originalRequest.headers,
                Authorization: `Bearer ${token}`
              }
            };
            delete newConfig._retry;
            return api(newConfig);
          })
          .catch(err => {
            return Promise.reject(err);
          });
      }

      // Si un refresh est déjà en cours, attendre qu'il se termine
      if (isRefreshing && refreshTokenPromise) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then(token => {
            // Créer une nouvelle config avec le nouveau token
            const newConfig = {
              ...originalRequest,
              headers: {
                ...originalRequest.headers,
                Authorization: `Bearer ${token}`
              }
            };
            delete newConfig._retry;
            return api(newConfig);
          })
          .catch(err => {
            return Promise.reject(err);
          });
      }

      // 🔥 P1 FIX : Vérifier le verrou avant de continuer
      if (refreshLock) {
        // Un refresh est déjà en cours, attendre qu'il se termine
        try {
          await refreshTokenPromise;
          // Réessayer la requête originale avec le nouveau token
          originalRequest.headers.Authorization = `Bearer ${sessionStorage.getItem('token')}`;
          return api(originalRequest);
        } catch (e) {
          // Si le refresh échoue, la requête échouera aussi
          return Promise.reject(e);
        }
      }

      // Marquer comme en cours de refresh
      isRefreshing = true;
      refreshLock = true; // 🔥 P1 FIX : Activer le verrou
      lastRefreshTime = now;
      originalRequest._retry = true;

      try {
        // 🔥 P1 FIX : Verrou explicite pour éviter plusieurs refresh simultanés
        // Créer la promesse de refresh si elle n'existe pas
        // Le refresh token est maintenant dans un cookie HTTP-only, pas besoin de l'envoyer dans le body
        if (!refreshTokenPromise) {
          refreshTokenPromise = api.post('/auth/refresh', {})
            .finally(() => {
              // Nettoyer la promesse et le verrou après résolution (succès ou échec)
              refreshTokenPromise = null;
              refreshLock = false; // 🔥 P1 FIX : Libérer le verrou
              isRefreshing = false;
            });
        }

        const response = await refreshTokenPromise;
        const { token } = response.data.data;
        
        // Réinitialiser le compteur d'échecs après un refresh réussi
        consecutive401Errors = 0;
        
        // Mettre à jour sessionStorage avec le nouveau access token
        sessionStorage.setItem('token', token);
        // Ne PAS stocker le refresh_token (il est dans un cookie HTTP-only)

        // Mettre à jour le store (updateToken pour ne pas réinitialiser lastLoginAt / grace period)
        try {
          const { useAuthStore } = await import('@/store/authStore');
          const store = useAuthStore.getState();
          if (store.updateToken) {
            store.updateToken(token);
          } else if (store.user) {
            store.setAuth(store.user, token);
          } else {
            store.token = token;
            store.isAuthenticated = true;
          }
        } catch (e) {
          logger.error('Erreur lors de la mise à jour du store:', e);
        }

        // Traiter la file d'attente avec le nouveau token
        processQueue(token);

        // Attendre un petit délai pour s'assurer que le token est bien synchronisé
        await new Promise(resolve => setTimeout(resolve, 50));

        // Réessayer la requête originale avec le nouveau token
        const newConfig = {
          ...originalRequest,
          headers: {
            ...originalRequest.headers,
            Authorization: `Bearer ${token}`
          }
        };
        // Réinitialiser _retry pour permettre la requête
        delete newConfig._retry;
        delete newConfig._retry429;
        return api(newConfig);
      } catch (refreshError) {
        // Refresh échoué
        processQueue(null, refreshError);
        consecutive401Errors++;
        
        const refreshErrorCode = refreshError.response?.data?.error_code;
        if (refreshErrorCode === 'DEVICE_SESSION_INVALIDATED') {
          logger.warn('Session invalidée lors du refresh - Connexion depuis un autre appareil');
          await logout('Vous avez été connecté depuis un autre appareil. Veuillez vous reconnecter.');
          return Promise.reject(refreshError);
        }
        // Période de grâce après login : ne pas déconnecter tout de suite pour éviter la cascade d'échecs
        try {
          const { useAuthStore } = await import('@/store/authStore');
          if (useAuthStore.getState().isWithinLoginGrace?.()) {
            logger.warn('Échec du refresh juste après login, pas de déconnexion (grace period)');
            return Promise.reject(refreshError);
          }
        } catch { /* store non dispo */ }
        logger.warn('Échec du refresh token, déconnexion...', refreshError.response?.data);
        await logout();
        return Promise.reject(refreshError);
      } finally {
        // 🔥 P1 FIX : Réinitialiser les flags et libérer le verrou
        isRefreshing = false;
        refreshLock = false; // Libérer le verrou même en cas d'erreur
        refreshTokenPromise = null;
      }
    }

    // 🔥 AUDIT 2025 : Gestion des erreurs réseau lentes (timeout, réseau lent)
    // Marquer le réseau comme lent si timeout
    if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
      // Marquer le réseau comme lent dans le store
      try {
        const { useNetworkStore } = await import('@/store/networkStore')
        useNetworkStore.getState().setSlow(true)
      } catch {
        // Ignorer si store non disponible
      }
      logger.warn('[API] Timeout ou réseau lent détecté')
      // Retry automatique avec backoff exponentiel pour les timeouts
      if (!originalRequest._retryTimeout && originalRequest.method?.toUpperCase() === 'GET') {
        originalRequest._retryTimeout = true
        return retryWithBackoff(
          () => api(originalRequest),
          3, // 3 tentatives max
          1000 // Délai initial 1s
        ).catch(() => Promise.reject(error))
      }
    }

    // Gestion des erreurs réseau (pas de connexion)
    if (!error.response && error.request) {
      logger.warn('[API] Erreur réseau détectée (pas de réponse du serveur)')
      // Retry automatique avec backoff pour les erreurs réseau
      if (!originalRequest._retryNetwork && originalRequest.method?.toUpperCase() === 'GET') {
        originalRequest._retryNetwork = true
        return retryWithBackoff(
          () => api(originalRequest),
          2, // 2 tentatives max pour erreurs réseau
          2000 // Délai initial 2s
        ).catch(() => Promise.reject(error))
      }
    }

    return Promise.reject(error);
  }
);

export default api;
