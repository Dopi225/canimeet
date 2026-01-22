/**
 * 🛡️ RETRY INTELLIGENT - Backoff exponentiel avec jitter
 * 
 * Stratégie de retry adaptative :
 * - Backoff exponentiel pour éviter la surcharge
 * - Jitter pour éviter les thundering herds
 * - Détection des erreurs non-retryables
 * - Limite de retries intelligente
 */

import logger from './logger.js'

const MAX_RETRIES = 3
const BASE_DELAY = 1000 // 1 seconde
const MAX_DELAY = 30000 // 30 secondes maximum

// Erreurs qui ne doivent jamais être retryées
const NON_RETRYABLE_ERRORS = [
  400, // Bad Request
  401, // Unauthorized
  403, // Forbidden
  404, // Not Found
  422, // Unprocessable Entity
]

/**
 * Détermine si une erreur est retryable
 */
export function isRetryableError(error) {
  // Erreurs réseau sont toujours retryables
  if (!error.response) {
    return true
  }

  const status = error.response?.status

  // Erreurs serveur (5xx) sont retryables
  if (status >= 500) {
    return true
  }

  // Erreurs client spécifiques retryables
  if (status === 408 || status === 429) {
    return true // Timeout ou Rate Limit
  }

  // Erreurs non-retryables
  if (NON_RETRYABLE_ERRORS.includes(status)) {
    return false
  }

  // Par défaut, ne pas retry les erreurs 4xx
  return false
}

/**
 * Calcule le délai de retry avec backoff exponentiel et jitter
 */
function calculateRetryDelay(attempt) {
  // Backoff exponentiel : 1s, 2s, 4s, 8s...
  const exponentialDelay = Math.min(
    BASE_DELAY * Math.pow(2, attempt),
    MAX_DELAY
  )

  // Jitter : ajouter jusqu'à 30% de variation aléatoire
  const jitter = exponentialDelay * 0.3 * Math.random()

  return Math.floor(exponentialDelay + jitter)
}

/**
 * Retry intelligent avec backoff exponentiel
 * 
 * @param {Function} fn Fonction à exécuter
 * @param {Object} options Options de retry
 * @param {number} options.maxRetries Nombre maximum de retries
 * @param {Function} options.shouldRetry Fonction pour déterminer si on doit retry
 * @param {Function} options.onRetry Callback appelé avant chaque retry
 * @returns {Promise} Résultat de la fonction
 */
export async function retryIntelligent(fn, options = {}) {
  const {
    maxRetries = MAX_RETRIES,
    shouldRetry = isRetryableError,
    onRetry = null,
  } = options

  let lastError = null

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const result = await fn()
      return result
    } catch (error) {
      lastError = error

      // Ne pas retry si erreur non-retryable
      if (!shouldRetry(error)) {
        logger.debug(`[Retry] Erreur non-retryable: ${error.response?.status || 'network'}`)
        throw error
      }

      // Ne pas retry si on a atteint le maximum
      if (attempt >= maxRetries) {
        logger.warn(`[Retry] Maximum de retries atteint (${maxRetries})`)
        throw error
      }

      // Calculer le délai avant le prochain retry
      const delay = calculateRetryDelay(attempt)

      logger.debug(`[Retry] Tentative ${attempt + 1}/${maxRetries} échouée, retry dans ${delay}ms`)

      // Callback avant retry
      if (onRetry) {
        onRetry(attempt + 1, delay, error)
      }

      // Attendre avant le prochain retry
      await new Promise(resolve => setTimeout(resolve, delay))
    }
  }

  throw lastError
}

/**
 * Retry avec rollback automatique en cas d'échec final
 */
export async function retryWithRollback(fn, rollbackFn, options = {}) {
  try {
    return await retryIntelligent(fn, options)
  } catch (error) {
    // Rollback en cas d'échec final
    if (rollbackFn && typeof rollbackFn === 'function') {
      try {
        await rollbackFn()
        logger.debug('[Retry] Rollback effectué avec succès')
      } catch (rollbackError) {
        logger.error('[Retry] Erreur lors du rollback:', rollbackError)
      }
    }
    throw error
  }
}

