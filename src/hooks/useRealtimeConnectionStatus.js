import { useEffect, useState } from 'react'

export function useRealtimeConnectionStatus() {
  const [isRealtimeConnected, setIsRealtimeConnected] = useState(
    () => typeof window !== 'undefined' && window.__realtimeConnected === true
  )

  useEffect(() => {
    if (typeof window === 'undefined') return undefined

    const onRealtimeChange = (event) => {
      setIsRealtimeConnected(event?.detail?.connected === true)
    }

    window.addEventListener('realtime-connection-change', onRealtimeChange)
    return () => window.removeEventListener('realtime-connection-change', onRealtimeChange)
  }, [])

  return isRealtimeConnected
}

export default useRealtimeConnectionStatus
