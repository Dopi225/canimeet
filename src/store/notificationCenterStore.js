import { create } from 'zustand'
import logger from '@/lib/logger'

const MAX_NOTIFICATIONS = 8
const DEFAULT_DEDUPE_WINDOW_MS = 2500

const now = () => Date.now()

function devLog(message, payload = {}) {
  if (!import.meta.env.DEV) return
  logger.debug(`[NotificationCenter] ${message}`, payload)
}

export const useNotificationCenterStore = create((set, get) => ({
  notifications: [],

  add: (notification) => {
    const createdAt = notification.createdAt ?? now()
    const dedupeWindowMs = notification.dedupeWindowMs ?? DEFAULT_DEDUPE_WINDOW_MS
    const dedupeKey = notification.dedupeKey ?? null

    if (dedupeKey) {
      const duplicate = get().notifications.find((item) => {
        if (item.dedupeKey !== dedupeKey) return false
        if (item.status === 'removed') return false
        return createdAt - item.createdAt <= dedupeWindowMs
      })
      if (duplicate) {
        devLog('dedupe-hit', { dedupeKey, id: duplicate.id })
        return duplicate.id
      }
    }

    const id = notification.id
    set((state) => {
      const next = [
        ...state.notifications,
        {
          id,
          type: notification.type,
          message: notification.message,
          createdAt,
          ttl: notification.ttl,
          status: 'active',
          dedupeKey,
        },
      ]

      // Garde-fou mémoire : on limite la taille du buffer.
      const overflow = Math.max(0, next.length - MAX_NOTIFICATIONS)
      const trimmed = overflow > 0 ? next.slice(overflow) : next
      if (overflow > 0) {
        devLog('max-cap-reached', { max: MAX_NOTIFICATIONS, dropped: overflow })
      }

      return { notifications: trimmed }
    })

    const total = get().notifications.length
    devLog('add', { id, type: notification.type, total })
    return id
  },

  dismiss: (id) => {
    set((state) => ({
      notifications: state.notifications.map((item) =>
        item.id === id && item.status !== 'removed'
          ? { ...item, status: 'dismissing' }
          : item,
      ),
    }))
    devLog('dismiss', { id, total: get().notifications.length })
  },

  remove: (id) => {
    set((state) => ({
      notifications: state.notifications.map((item) =>
        item.id === id ? { ...item, status: 'removed' } : item,
      ),
    }))

    // Purge physique immédiate pour éviter les notifs fantômes.
    set((state) => ({
      notifications: state.notifications.filter((item) => item.id !== id),
    }))

    devLog('remove', { id, total: get().notifications.length })
  },

  dismissAll: () => {
    set((state) => ({
      notifications: state.notifications.map((item) =>
        item.status === 'removed' ? item : { ...item, status: 'dismissing' },
      ),
    }))
    devLog('dismiss-all', { total: get().notifications.length })
  },

  clear: () => {
    set({ notifications: [] })
    devLog('clear')
  },
}))

export default useNotificationCenterStore
