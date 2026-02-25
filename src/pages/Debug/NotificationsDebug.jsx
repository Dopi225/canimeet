import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { usePushNotifications } from '@/hooks/usePushNotifications'
import { useNotificationCenterStore } from '@/store/notificationCenterStore'
import { getApiPathPrefix } from '@/config/env'

export default function NotificationsDebug() {
  const [swState, setSwState] = useState('unknown')
  const [swScope, setSwScope] = useState('n/a')
  const [isSwReady, setIsSwReady] = useState(false)
  const notifications = useNotificationCenterStore((s) => s.notifications)
  const { isSupported, isSubscribed, isLoading, permission, subscribe, unsubscribe } = usePushNotifications()

  useEffect(() => {
    let cancelled = false

    const loadSwState = async () => {
      if (!('serviceWorker' in navigator)) {
        if (!cancelled) setSwState('unsupported')
        return
      }
      try {
        const registration = await navigator.serviceWorker.getRegistration()
        if (!registration) {
          if (!cancelled) {
            setSwState('not-registered')
            setSwScope('n/a')
            setIsSwReady(false)
          }
          return
        }

        const state =
          registration.installing?.state
          || registration.waiting?.state
          || registration.active?.state
          || 'registered'

        if (!cancelled) {
          setSwState(state)
          setSwScope(registration.scope || 'n/a')
          setIsSwReady(!!registration.active)
        }
      } catch {
        if (!cancelled) setSwState('error')
      }
    }

    loadSwState()
    const interval = setInterval(loadSwState, 3000)
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [])

  const centerStats = useMemo(() => {
    const active = notifications.filter((n) => n.status === 'active').length
    const dismissing = notifications.filter((n) => n.status === 'dismissing').length
    return { total: notifications.length, active, dismissing }
  }, [notifications])

  const testLocalNotification = async () => {
    if (!('Notification' in window)) {
      toast.error('Notifications non supportées sur ce navigateur')
      return
    }
    if (!('serviceWorker' in navigator)) {
      toast.error('Service Worker non disponible')
      return
    }
    try {
      if (Notification.permission !== 'granted') {
        const result = await Notification.requestPermission()
        if (result !== 'granted') {
          toast.error('Permission refusée')
          return
        }
      }

      const reg = await navigator.serviceWorker.getRegistration()
      if (!reg) {
        toast.error('Service Worker non enregistré')
        return
      }

      await reg.showNotification('Test notification locale', {
        body: 'Notification locale envoyée depuis la page de debug',
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        tag: 'debug-local-notification',
        data: { type: 'system', url: '/settings' },
      })
      toast.success('Notification locale envoyée')
    } catch {
      toast.error('Échec envoi notification locale')
    }
  }

  const testPushEndpoint = async () => {
    try {
      const prefix = getApiPathPrefix()
      const response = await fetch(`${prefix}/push/test`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Test push', body: 'Déclenchement debug' }),
      })

      if (response.status === 404) {
        toast('Endpoint /push/test non disponible côté backend', {
          icon: 'ℹ️',
          duration: 3500,
        })
        return
      }

      if (!response.ok) {
        toast.error(`Test push en erreur (${response.status})`)
        return
      }

      toast.success('Test push déclenché côté backend')
    } catch {
      toast.error('Impossible de joindre endpoint de test push')
    }
  }

  return (
    <div className="settings-page">
      <div className="container">
        <h1>Notifications Debug (dev)</h1>

        <div className="settings-section">
          <h2>État navigateur</h2>
          <p><strong>Permission:</strong> {permission}</p>
          <p><strong>Push supporté:</strong> {isSupported ? 'oui' : 'non'}</p>
          <p><strong>Abonné push:</strong> {isSubscribed ? 'oui' : 'non'}</p>
        </div>

        <div className="settings-section">
          <h2>État Service Worker</h2>
          <p><strong>State:</strong> {swState}</p>
          <p><strong>Scope:</strong> {swScope}</p>
          <p><strong>Actif:</strong> {isSwReady ? 'oui' : 'non'}</p>
        </div>

        <div className="settings-section">
          <h2>NotificationCenter</h2>
          <p>
            <strong>Total:</strong> {centerStats.total} | <strong>Active:</strong> {centerStats.active} | <strong>Dismissing:</strong> {centerStats.dismissing}
          </p>
        </div>

        <div className="settings-section">
          <h2>Actions de test</h2>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={() => toast.success('Test toast success', { dedupeKey: 'debug-success' })}>
              Test toast UI
            </button>
            <button className="btn btn-outline" onClick={testLocalNotification}>
              Test notification locale
            </button>
            <button className="btn btn-outline" onClick={testPushEndpoint}>
              Test push (si endpoint)
            </button>
            <button className="btn btn-outline" onClick={isSubscribed ? unsubscribe : subscribe} disabled={isLoading}>
              {isSubscribed ? 'Désactiver push' : 'Activer push'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

