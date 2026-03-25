/**
 * Redirection post-auth (login / fin d'onboarding) : évite les open-redirect.
 * Accepte uniquement un chemin relatif interne (ex. /activities/42, /a/42).
 *
 * @param {unknown} from - typiquement location.state.from
 * @returns {string|null}
 */
export function getSafeInternalRedirectPath(from) {
  if (typeof from !== 'string' || from.length === 0) return null
  if (!from.startsWith('/') || from.startsWith('//')) return null
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(from.trim())) return null
  if (from.includes('\\')) return null
  return from
}
