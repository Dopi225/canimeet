/**
 * Persistance du cache React Query pour PWA / réseau lent
 * - Au chargement : restauration du cache depuis localStorage → affichage instantané du dernier état
 * - En continu : sauvegarde du cache à chaque changement (throttlée)
 * - En réseau lent ou hors ligne : l'app affiche les données en cache, refetch en arrière-plan au retour
 */
const CACHE_KEY = 'INWOOF_RQ_CACHE'
export const PERSIST_MAX_AGE_MS = 24 * 60 * 60 * 1000 // 24 h

function getStorage() {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/**
 * Persister sync (localStorage). Retourne null si storage indisponible.
 * Nécessite @tanstack/query-sync-storage-persister (voir package.json).
 */
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'

export function createQueryPersister() {
  const storage = getStorage()
  if (!storage) return null
  return createSyncStoragePersister({
    storage: {
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => {
        try {
          storage.setItem(key, value)
        } catch (e) {
          if (e?.name === 'QuotaExceededError') {
            try {
              storage.removeItem(CACHE_KEY)
              storage.setItem(key, value)
            } catch {
              // ignore
            }
          }
        }
      },
      removeItem: (key) => storage.removeItem(key),
    },
    key: CACHE_KEY,
  })
}
