/**
 * Vide tout le cache et le stockage navigateur au logout pour qu'aucune donnée
 * du compte précédent ne reste (localisation, animaux, etc.).
 */

const RQ_CACHE_KEY = 'INWOOF_RQ_CACHE'

const LOCAL_KEYS_TO_REMOVE = [
  RQ_CACHE_KEY,
  'user',
  'active_pet_store',
  'notifications_read',
  'onboardingCompleted',
  'hasSeenOnboarding',
  'hasAcceptedSecurityRules',
  'moderationRemindersDisabled',
  'offline_queue',
  'live-map-first-launch-tooltip-seen',
]

const LOCAL_KEY_PREFIXES_TO_REMOVE = [
  'matching_persistent_passed_pets_',
  'matching_session_passed_pets_',
  'matching_session_liked_pets_',
  'matching_session_start_',
  'help-dismissed-',
  'map_likes_',
  'passive_matching_seen_',
  'intelligent_profile_',
  'moderationReminder_',
]

function clearLocalStorage() {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    LOCAL_KEYS_TO_REMOVE.forEach((key) => window.localStorage.removeItem(key))
    const keysToRemove = []
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)
      if (key && LOCAL_KEY_PREFIXES_TO_REMOVE.some((p) => key.startsWith(p))) {
        keysToRemove.push(key)
      }
    }
    keysToRemove.forEach((key) => window.localStorage.removeItem(key))
  } catch (e) {
    console.warn('[clearStorageOnLogout] localStorage clear error:', e)
  }
}

function clearSessionStorage() {
  if (typeof window === 'undefined' || !window.sessionStorage) return
  try {
    window.sessionStorage.clear()
  } catch (e) {
    console.warn('[clearStorageOnLogout] sessionStorage clear error:', e)
  }
}

/**
 * À appeler au logout : vide le cache React Query et tout le stockage
 * (localStorage + sessionStorage) pour qu’aucune donnée d’un autre compte ne reste.
 * @param {import('@tanstack/react-query').QueryClient} queryClient
 */
export function clearAllDataOnLogout(queryClient) {
  if (queryClient) {
    try {
      queryClient.clear()
    } catch (e) {
      console.warn('[clearStorageOnLogout] queryClient.clear error:', e)
    }
  }
  clearLocalStorage()
  clearSessionStorage()
}
