import toast from 'react-hot-toast'
import logger from '@/lib/logger'
import { useNotificationCenterStore } from '@/store/notificationCenterStore'

const DEFAULT_TTL_BY_TYPE = {
  success: 3500,
  error: 5000,
  info: 3500,
  warn: 4500,
  warning: 4500,
}

const DISMISS_ANIMATION_MS = 500
const SAFETY_REMOVE_MS = 2000

const timers = new Map()
let installed = false
let counter = 0
let originalToast = null
let originalSuccess = null
let originalError = null
let originalLoading = null
let originalDismiss = null
let originalRemove = null

function devLog(message, payload = {}) {
  if (!import.meta.env.DEV) return
  logger.debug(`[NotificationCenter] ${message}`, payload)
}

function clearTimers(id) {
  const timer = timers.get(id)
  if (!timer) return
  if (timer.dismissTimer) clearTimeout(timer.dismissTimer)
  if (timer.removeTimer) clearTimeout(timer.removeTimer)
  timers.delete(id)
}

function buildId(explicitId) {
  if (explicitId) return explicitId
  counter += 1
  return `notif-${Date.now()}-${counter}`
}

function scheduleLifecycle(id, ttl) {
  clearTimers(id)

  if (!Number.isFinite(ttl) || ttl <= 0) return

  const dismissTimer = setTimeout(() => {
    useNotificationCenterStore.getState().dismiss(id)
    originalDismiss?.(id)
  }, ttl)

  const removeTimer = setTimeout(() => {
    useNotificationCenterStore.getState().remove(id)
    originalRemove?.(id)
    clearTimers(id)
  }, ttl + Math.max(DISMISS_ANIMATION_MS, SAFETY_REMOVE_MS))

  timers.set(id, { dismissTimer, removeTimer })
}

function pushToast(type, message, options = {}) {
  const id = buildId(options.id)
  const ttl =
    typeof options.duration === 'number'
      ? options.duration
      : (type === 'loading' ? Infinity : (DEFAULT_TTL_BY_TYPE[type] ?? DEFAULT_TTL_BY_TYPE.info))

  const dedupeKey = options.dedupeKey ?? options.id ?? null
  const dedupeWindowMs = options.dedupeWindowMs

  const normalizedType = type === 'warning' ? 'warn' : type

  useNotificationCenterStore.getState().add({
    id,
    type: normalizedType,
    message: typeof message === 'string' ? message : '[custom-toast]',
    createdAt: Date.now(),
    ttl,
    dedupeKey,
    dedupeWindowMs,
  })

  scheduleLifecycle(id, ttl)

  const commonOptions = {
    ...options,
    id,
    duration: Number.isFinite(ttl) ? ttl : Infinity,
  }

  if (type === 'success') return originalSuccess(message, commonOptions)
  if (type === 'error') return originalError(message, commonOptions)
  if (type === 'loading') return originalLoading(message, commonOptions)
  return originalToast(message, commonOptions)
}

export function installNotificationCenterBridge() {
  if (installed) return
  installed = true

  originalToast = toast
  originalSuccess = toast.success.bind(toast)
  originalError = toast.error.bind(toast)
  originalLoading = toast.loading.bind(toast)
  originalDismiss = toast.dismiss.bind(toast)
  originalRemove = toast.remove.bind(toast)

  toast.success = (message, options = {}) => pushToast('success', message, options)
  toast.error = (message, options = {}) => pushToast('error', message, options)
  toast.loading = (message, options = {}) => pushToast('loading', message, options)
  toast.warning = (message, options = {}) => pushToast('warning', message, options)
  toast.info = (message, options = {}) => pushToast('info', message, options)

  // Wrapper des dismiss/remove pour garder le store cohérent.
  toast.dismiss = (id) => {
    if (id) {
      useNotificationCenterStore.getState().dismiss(id)
      setTimeout(() => {
        useNotificationCenterStore.getState().remove(id)
        clearTimers(id)
      }, DISMISS_ANIMATION_MS + 50)
      return originalDismiss(id)
    }
    useNotificationCenterStore.getState().dismissAll()
    return originalDismiss()
  }

  toast.remove = (id) => {
    if (id) {
      useNotificationCenterStore.getState().remove(id)
      clearTimers(id)
      return originalRemove(id)
    }
    useNotificationCenterStore.getState().clear()
    timers.forEach((_, timerId) => clearTimers(timerId))
    return originalRemove()
  }

  devLog('bridge-installed')
}

export function getNotificationCenterSnapshot() {
  return useNotificationCenterStore.getState().notifications
}

