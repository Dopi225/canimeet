/**
 * Variables d'environnement Vite — point d'accès unique
 * Utiliser ce module pour éviter import.meta.env dispersé et documenter les clés.
 *
 * Dev : .env ou .env.local (VITE_*)
 * Build : définies au moment du build (vite build)
 */
const env = import.meta.env

export const isDev = env.DEV
export const isProd = env.PROD

/** URL de base de l'API (optionnel, défaut relatif /api) */
export const apiUrl = env.VITE_API_URL || ''

/** Préfixe pour les appels API (fetch, etc.) : base URL ou '/api' en relatif */
export function getApiPathPrefix() {
  const base = env.VITE_API_URL || ''
  return base ? base.replace(/\/$/, '') : '/api'
}

/** Endpoint pour envoyer les métriques Web Vitals (optionnel) */
export const perfEndpoint = env.VITE_PERF_ENDPOINT || ''

/** Taux d'échantillonnage des métriques (0–1, défaut 1) */
export const perfSampleRate = Math.min(
  Math.max(parseFloat(env.VITE_PERF_SAMPLE_RATE || '1'), 0), 1
)

/** Endpoint pour signaler les erreurs 404 images (optionnel) */
export const imageErrorEndpoint = env.VITE_IMAGE_ERROR_ENDPOINT || ''

/** Feature flag phase 1 (orchestration UX) */
export const phase1 = String(env.VITE_PHASE_1 ?? 'false').toLowerCase() === 'true'

/** Désactiver la connexion SSE temps réel (utile en dev si peu de workers PHP) */
export const realtimeSseDisabled = String(env.VITE_DISABLE_REALTIME_SSE ?? 'false').toLowerCase() === 'true'

/** DSN Sentry (front) — si défini, les erreurs sont envoyées à Sentry */
export const sentryDsn = env.VITE_SENTRY_DSN || ''

/** Domaine public canonique (liens partageables, QR, etc.) */
export const publicAppOrigin = (env.VITE_PUBLIC_APP_ORIGIN || 'https://inwoof.app').replace(/\/$/, '')

/** URL publique courte d'une activité, ex: https://inwoof.app/a/123 */
export function getPublicActivityUrl(activityId) {
  return `${publicAppOrigin}/a/${activityId}`
}
