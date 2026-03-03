import { useQuery } from '@tanstack/react-query'
import { useState, useEffect } from 'react'
import { subscriptionApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'

export function useSubscriptionLimits() {
  const [upgradeModal, setUpgradeModal] = useState(null)
  const { isAuthenticated } = useAuthStore()
  
  const { data: limits, isLoading } = useQuery({
    queryKey: ['subscription-limits'],
    queryFn: () => subscriptionApi.getLimits(),
    enabled: isAuthenticated,
    staleTime: 60 * 1000,
    retry: 2,
    retryDelay: (attemptIndex) => Math.min(1500 * 2 ** attemptIndex, 5000),
  })
  
  const { data: subscription } = useQuery({
    queryKey: ['subscription'],
    queryFn: () => subscriptionApi.getCurrent(),
    enabled: isAuthenticated,
    staleTime: 60 * 1000,
    retry: 2,
    retryDelay: (attemptIndex) => Math.min(1500 * 2 ** attemptIndex, 5000),
  })
  
  const isPremium = subscription?.data?.subscription?.plan_type === 'premium'
  
  const planType = subscription?.data?.subscription?.plan_type || 'free'
  
  // Gérer les erreurs 429 (limite atteinte) : message et modal upgrade depuis le backend
  useEffect(() => {
    const handleError = (event) => {
      const payload = event.detail
      const response = payload?.response
      if (response?.status === 429) {
        const data = response.data || {}
        const errors = data.errors || {}
        const upgradeAction = errors.upgrade_action ?? data.upgrade_action
        const upgradeMessage = errors.upgrade_message ?? data.upgrade_message
        if (upgradeAction) {
          setUpgradeModal({
            error: {
              message: data.error || data.message || 'Limite atteinte',
              upgrade_message: upgradeMessage,
            },
            upgradeAction,
          })
        }
      }
    }
    
    window.addEventListener('subscription-limit-error', handleError)
    return () => window.removeEventListener('subscription-limit-error', handleError)
  }, [])
  
  const checkLimit = (action) => {
    if (isPremium) return { allowed: true }
    
    const currentCount = limits?.data?.current?.daily?.[action] ?? 0
    const maxLimit = limits?.data?.limits?.[action]
    
    // Si les limites ne sont pas encore disponibles, ne pas bloquer l'action.
    if (typeof maxLimit !== 'number') {
      return { allowed: true }
    }
    
    if (maxLimit === -1) return { allowed: true }
    if (currentCount >= maxLimit) {
      return {
        allowed: false,
        current: currentCount,
        max: maxLimit,
      }
    }
    
    return { allowed: true }
  }
  
  return {
    limits: limits?.data,
    subscription: subscription?.data?.subscription,
    isPremium,
    planType,
    isLoading,
    upgradeModal,
    setUpgradeModal,
    checkLimit,
  }
}

