import { useEffect, useState, useRef, useMemo } from 'react'
import { Outlet, NavLink, useNavigate, useLocation, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { chatApi, notificationApi, petApi } from '@/services/api'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import { useAdaptivePolling } from '@/hooks/useAdaptivePolling'
import { useRealtime } from '@/hooks/useRealtime'
import { useSyncStoreWithQuery } from '@/hooks/useSyncStoreWithQuery'
import { useInitializeActivePet } from '@/hooks/useInitializeActivePet'
import { useActivePetStore } from '@/store/activePetStore'
import { useNetworkStore } from '@/store/networkStore'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import FeedbackModal from '@/components/FeedbackModal/FeedbackModal'
import NotificationItem from '@/components/NotificationItem/NotificationItem'
import Phase1LaunchBanner from '@/components/Phase1LaunchBanner/Phase1LaunchBanner'
import Phase1Modals from '@/components/Phase1Modals/Phase1Modals'
import FloatingActions from '@/components/FloatingActions/FloatingActions'
import { PHASE_1 } from '@/config/phase1'
import { trackingApi } from '@/services/api'
import './Layout.scss'

export default function Layout() {
  const { user, logout, isAuthenticated, token } = useAuthStore()
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false)
  const [authErrorsCount, setAuthErrorsCount] = useState(0)
  const authErrorsRef = useRef(0)
  
  // 🔥 AUDIT 2025 : Utiliser le store réseau centralisé
  const networkStatus = useNetworkStore((state) => state.status)
  const checkNetworkStatus = useNetworkStore((state) => state.checkStatus)
  const isOffline = networkStatus === 'offline' || networkStatus === 'unknown'

  // Vérifier que le token existe vraiment (vérifier aussi sessionStorage pour être sûr)
  const hasToken = !!(token || sessionStorage.getItem('token'))
  const isActive = !document.hidden && isAuthenticated
  
  // Désactiver les requêtes si trop d'erreurs d'authentification
  const shouldDisableQueries = authErrorsCount >= 3
  
  // Activer les mises à jour en temps réel
  useRealtime()
  
  // Synchroniser les stores Zustand avec React Query cache
  useSyncStoreWithQuery()
  
  // Note: useInstantSync() est appelé dans chaque page individuellement
  // pour une synchronisation optimisée par page
  
  // 🔥 CRITIQUE : Initialiser activePetId au chargement pour toutes les pages
  // Cela évite les erreurs "activePetId is null" dans toutes les pages
  useInitializeActivePet()
  
  // 🔥 AFFICHAGE CHIEN ACTIF : Récupérer le chien actif pour l'afficher dans le header
  // Utiliser getActivePetSafe() pour garantir des données non-null et éviter les requêtes inutiles
  const { activePetId, getActivePetSafe } = useActivePetStore()
  const storeActivePet = getActivePetSafe()
  const { isPremium } = useSubscriptionLimits()
  
  // Tracking best-effort (mode PHASE_1)
  const trackPremiumClick = async () => {
    if (!PHASE_1) return
    try {
      await trackingApi.track('premium_clicks')
    } catch {
      // best-effort
    }
  }
  
  // 🔥 FIX CRITIQUE : Charger les pets de manière proactive au login (même sans activePetId)
  // Cela garantit que les pets sont disponibles même sur un nouvel appareil sans cache
  // Note: Les données sont lues par useInitializeActivePet depuis le cache, pas directement ici
  useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user?.id, // Charger dès qu'on a un user, même sans activePetId
    staleTime: 0, // Toujours considérer comme stale pour forcer le fetch
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 2, // Retry 2 fois en cas d'erreur
    gcTime: 2 * 60 * 1000,
  })

  // Query pour récupérer les données complètes du chien actif (seulement si le store n'a pas toutes les données)
  // Le store est mis à jour instantanément dans useSetActiveDog, donc on l'utilise en priorité
  // Optimisé : staleTime augmenté et refetchOnMount désactivé pour éviter les requêtes inutiles
  const { data: activePetData } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user?.id && !!activePetId && (!storeActivePet || !storeActivePet.name || !storeActivePet.profile_picture_url),
    staleTime: 5 * 60 * 1000, // 5 minutes - éviter les refetch inutiles
    refetchOnWindowFocus: false, // Désactiver pour éviter les requêtes inutiles
    refetchOnReconnect: false, // Désactiver pour éviter les requêtes inutiles
    refetchOnMount: false, // Désactiver pour éviter les requêtes inutiles
    select: (data) => {
      if (!data?.data || !activePetId) return null
      return data.data.find(pet => pet.id === activePetId) || null
    }
  })
  
  // 🔥 CRITIQUE : Priorité absolue au store pour mise à jour INSTANTANÉE
  // Le store est mis à jour AVANT l'appel API, donc l'UI se met à jour instantanément
  // getActivePetSafe() garantit que les données sont normalisées et sûres
  // 🔥 FIX CRITIQUE : Garder l'ancien chien pendant le chargement pour éviter flicker
  const [previousActivePet, setPreviousActivePet] = useState(null)
  
  const activePet = useMemo(() => {
    if (!activePetId) return null
    
    // Si le store a des données complètes, les utiliser directement
    if (storeActivePet && storeActivePet.name && storeActivePet.id === activePetId) {
      return storeActivePet
    }
    
    // Sinon, utiliser les données de la query si disponibles
    if (activePetData && activePetData.id === activePetId) {
      return activePetData
    }
    
    // Sinon, utiliser le store même si incomplet (mieux que rien)
    return storeActivePet
  }, [activePetId, storeActivePet, activePetData])
  
  // 🔥 FIX CRITIQUE : Sauvegarder l'ancien chien pour éviter flicker
  // Comparer l'ID plutôt que l'objet entier pour éviter les boucles infinies
  const currentPetId = activePet?.id
  const previousPetId = previousActivePet?.id
  useEffect(() => {
    if (activePet && currentPetId !== previousPetId) {
      setPreviousActivePet(activePet)
    }
  }, [activePet, currentPetId, previousPetId])
  
  // Utiliser le chien actif ou l'ancien pendant le chargement
  const displayPet = activePet || previousActivePet
  
  // 🔥 OPTIMISATION PERFORMANCE : Prefetching stratégique DÉLAYÉ (après le premier rendu)
  // Ne pas bloquer le chargement initial avec des requêtes non essentielles
  useEffect(() => {
    if (!isAuthenticated || !user) return
    
    // 🔥 OPTIMISATION : Attendre que l'app soit chargée avant de prefetch
    // Utiliser requestIdleCallback pour ne pas bloquer le rendu initial
    const prefetchData = () => {
      const prefetchPromises = []
      
      // Prefetch matching seulement si on n'est pas déjà sur cette page ET qu'un chien actif est défini
      if (!location.pathname.includes('/matching') && activePetId) {
        const cachedMatchingData = queryClient.getQueryData(['matching', activePetId, null, 1, false])
        if (!cachedMatchingData) {
          prefetchPromises.push(
            queryClient.prefetchQuery({
              queryKey: ['matching', activePetId, null, 1, false],
              queryFn: () => import('@/services/api').then(m => m.matchApi.getPotentialMatches({ limit: 20, page: 1 })),
              staleTime: 5 * 60 * 1000, // 🔥 OPTIMISATION : Cache de 5min pour éviter refetch inutiles
            }).catch(() => {})
          )
        }
      }
      
      // Prefetch chat seulement si on n'est pas déjà sur cette page
      if (!location.pathname.includes('/chat')) {
        const cachedConversationsData = queryClient.getQueryData(['conversations'])
        if (!cachedConversationsData) {
          prefetchPromises.push(
            queryClient.prefetchQuery({
              queryKey: ['conversations'],
              queryFn: () => import('@/services/api').then(m => m.chatApi.getConversations()),
              staleTime: 5 * 60 * 1000, // 🔥 OPTIMISATION : Cache de 5min
            }).catch(() => {})
          )
        }
      }
      
      // Prefetch matches seulement si on n'est pas déjà sur cette page
      if (!location.pathname.includes('/matches')) {
        const cachedMatchesData = queryClient.getQueryData(['matches'])
        if (!cachedMatchesData) {
          prefetchPromises.push(
            queryClient.prefetchQuery({
              queryKey: ['matches'],
              queryFn: () => import('@/services/api').then(m => m.matchApi.getMatches()),
              staleTime: 5 * 60 * 1000, // 🔥 OPTIMISATION : Cache de 5min
            }).catch(() => {})
          )
        }
      }
      
      // 🔥 NOUVEAU : Précharger les données de la carte (zones d'habitudes et d'activités)
      // Critique pour la réactivité de la carte vivante
      if (!location.pathname.includes('/live-map')) {
        const cachedMapData = queryClient.getQueryData(['walk-status', 'map-data'])
        if (!cachedMapData) {
          prefetchPromises.push(
            queryClient.prefetchQuery({
              queryKey: ['walk-status', 'map-data'],
              queryFn: () => import('@/services/api').then(m => m.walkStatusApi.getMapData()),
              staleTime: 2 * 60 * 1000, // 🔥 Cache de 2min (données dynamiques mais importantes)
            }).catch(() => {})
          )
        }
      }
      
      // Exécuter tous les prefetchs en parallèle (non bloquant)
      if (prefetchPromises.length > 0) {
        Promise.all(prefetchPromises).catch(() => {})
      }
    }
    
    // 🔥 OPTIMISATION : Délayer le prefetch pour ne pas bloquer le chargement initial
    // Utiliser requestIdleCallback si disponible, sinon setTimeout avec délai plus long
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(prefetchData, { timeout: 3000 }) // Attendre 3s max
    } else {
      setTimeout(prefetchData, 2000) // Attendre 2s après le montage
    }
  }, [isAuthenticated, user, location.pathname, queryClient, activePetId])
  
  // Synchroniser le token du store avec sessionStorage si nécessaire
  useEffect(() => {
    const storedToken = sessionStorage.getItem('token');
    if (storedToken && storedToken !== token) {
      // Si le token dans sessionStorage est différent, mettre à jour le store
      import('@/store/authStore').then(({ useAuthStore }) => {
        const store = useAuthStore.getState();
        if (store.user && store.updateToken) {
          store.updateToken(storedToken);
        } else if (store.user) {
          store.setAuth(store.user, storedToken);
        }
      }).catch(() => {
        // Ignorer les erreurs d'import
      });
    }
  }, [token])
  
  // Réinitialiser le compteur d'erreurs quand le token change (après un refresh réussi)
  useEffect(() => {
    if (token && authErrorsRef.current > 0) {
      authErrorsRef.current = 0;
      setAuthErrorsCount(0);
    }
  }, [token])

  // Polling adaptatif basé sur l'activité
  // Désactiver le polling si SSE est connecté (évite les requêtes redondantes)
  // Les hooks doivent être appelés inconditionnellement
  const conversationsIntervalHook = useAdaptivePolling(isActive, 10000)
  const notificationsIntervalHook = useAdaptivePolling(isActive, 12000)
  const unreadCountIntervalHook = useAdaptivePolling(isActive, 8000)
  
  // 🔥 FIX P2 : Désactiver complètement le polling si SSE connecté
  const isRealtimeConnected = typeof window !== 'undefined' && window.__realtimeConnected === true
  // Si SSE est connecté, désactiver complètement le polling (false au lieu de l'intervalle)
  const conversationsInterval = isRealtimeConnected ? false : conversationsIntervalHook
  const notificationsInterval = isRealtimeConnected ? false : notificationsIntervalHook
  const unreadCountInterval = isRealtimeConnected ? false : unreadCountIntervalHook

  // Vérifier les messages non lus
  const { data: conversationsData } = useQuery({
    queryKey: ['conversations'],
    queryFn: () => chatApi.getConversations(),
    enabled: isAuthenticated && hasToken && location.pathname !== '/login' && location.pathname !== '/register',
    refetchInterval: conversationsInterval,
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    gcTime: 60000, // Garder en cache 60s (correction: cacheTime → gcTime)
  })

  const unreadCount = conversationsData?.data?.reduce((total, conv) => {
    return total + (conv.unread_count || 0)
  }, 0) || 0

  // Récupérer les notifications (avec gestion d'erreur pour éviter les boucles)
  const { data: notificationsData, error: notificationsError } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => notificationApi.getAll({ limit: 50 }),
    enabled: isAuthenticated && hasToken && location.pathname !== '/login' && location.pathname !== '/register' && !shouldDisableQueries,
    refetchInterval: shouldDisableQueries ? false : notificationsInterval,
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    gcTime: 60000, // Garder en cache 60s (correction: cacheTime → gcTime)
    retry: (failureCount, error) => {
      // Ne pas retry si erreur 401 ou 429 (évite les boucles)
      if (error?.response?.status === 401 || error?.response?.status === 429) {
        // Incrémenter le compteur d'erreurs
        authErrorsRef.current += 1;
        setAuthErrorsCount(authErrorsRef.current);
        return false;
      }
      return failureCount < 2; // Retry max 2 fois pour les autres erreurs
    },
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000), // Backoff exponentiel
  })
  
  // Réinitialiser le compteur d'erreurs en cas de succès
  useEffect(() => {
    if (notificationsData && !notificationsError) {
      if (authErrorsRef.current > 0) {
        authErrorsRef.current = 0;
        setAuthErrorsCount(0);
      }
    }
  }, [notificationsData, notificationsError])

  // Nombre de notifications non lues (avec gestion d'erreur pour éviter les boucles)
  const { data: unreadNotificationsData, error: unreadNotificationsError } = useQuery({
    queryKey: ['notifications-unread-count'],
    queryFn: () => notificationApi.getUnreadCount(),
    enabled: isAuthenticated && hasToken && location.pathname !== '/login' && location.pathname !== '/register' && !shouldDisableQueries && authErrorsCount < 3,
    refetchInterval: (query) => {
      // Désactiver complètement le polling si erreur 401 ou trop d'erreurs
      if (shouldDisableQueries || authErrorsCount >= 3) {
        return false;
      }
      // Désactiver si la dernière requête a échoué avec 401
      if (query.state.error?.response?.status === 401) {
        // Incrémenter le compteur et désactiver
        authErrorsRef.current += 1;
        setAuthErrorsCount(authErrorsRef.current);
        return false;
      }
      return unreadCountInterval;
    },
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    gcTime: 60000, // Garder en cache 60s (correction: cacheTime → gcTime)
    retry: (failureCount, error) => {
      // Ne pas retry si erreur 401 ou 429 (évite les boucles)
      if (error?.response?.status === 401 || error?.response?.status === 429) {
        // Incrémenter le compteur d'erreurs
        authErrorsRef.current += 1;
        setAuthErrorsCount(authErrorsRef.current);
        // Désactiver la requête si trop d'erreurs
        if (authErrorsRef.current >= 3) {
          return false;
        }
        return false;
      }
      return failureCount < 2; // Retry max 2 fois pour les autres erreurs
    },
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000), // Backoff exponentiel
  })
  
  // Réinitialiser le compteur d'erreurs en cas de succès
  useEffect(() => {
    if (unreadNotificationsData && !unreadNotificationsError) {
      if (authErrorsRef.current > 0) {
        authErrorsRef.current = 0;
        setAuthErrorsCount(0);
      }
    }
  }, [unreadNotificationsData, unreadNotificationsError])
  
  // Désactiver complètement les requêtes si trop d'erreurs 401 consécutives
  useEffect(() => {
    if (authErrorsCount >= 3) {
      // Désactiver toutes les requêtes de polling
      queryClient.cancelQueries({ queryKey: ['notifications-unread-count'] });
      queryClient.cancelQueries({ queryKey: ['notifications'] });
      queryClient.cancelQueries({ queryKey: ['conversations'] });
    }
  }, [authErrorsCount, queryClient])

  const notificationsUnreadCount = unreadNotificationsData?.data?.unread_count || 0
  const notifications = useMemo(() => notificationsData?.data || [], [notificationsData?.data])
  
  // 🔥 BUG 2 FIX : Filtrer les notifications invalides avant de les utiliser
  const validNotifications = useMemo(() => {
    if (!notifications || !Array.isArray(notifications)) {
      return []
    }
    return notifications.filter(n => {
      try {
        // Vérifier que la notification a les propriétés minimales requises
        return n && 
               n.id && 
               n.title && 
               typeof n.is_read === 'boolean' &&
               n.created_at
      } catch (error) {
        import('@/lib/logger').then(({ default: logger }) => {
          logger.error('Error validating notification:', error, n)
        }).catch(() => {})
        return false
      }
    })
  }, [notifications])
  
  // 🔥 BUG 3 FIX : État local pour supprimer immédiatement les notifications lues de l'UI
  // Charger les notifications déjà lues depuis localStorage au démarrage (persistance après reload)
  const [hiddenNotificationIds, setHiddenNotificationIds] = useState(() => {
    try {
      const stored = localStorage.getItem('notifications_read')
      if (stored) {
        const readIds = JSON.parse(stored)
        return new Set(readIds)
      }
    } catch {
      // Ignorer les erreurs de localStorage
    }
    return new Set()
  })
  
  // Filtrer les notifications pour exclure celles qui sont cachées localement
  // 🔥 BUG 3 FIX : Filtrer aussi les notifications déjà lues (is_read = true) pour éviter qu'elles réapparaissent
  const visibleNotifications = useMemo(() => {
    return validNotifications
      .filter(n => {
        // Exclure les notifications cachées localement
        if (hiddenNotificationIds.has(n.id)) return false
        // Exclure aussi les notifications déjà lues côté backend
        if (n.is_read) return false
        return true
      })
      // TRI : plus récentes en premier pour un affichage cohérent
      .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
  }, [validNotifications, hiddenNotificationIds])

  // HOTFIX 2025-12-11: Mutation pour marquer une notification comme lue avec sync PWA
  const markAsReadMutation = useMutation({
    mutationFn: async (id) => {
      // HOTFIX: Si offline, stocker dans la queue et retourner succès immédiat
      if (!navigator.onLine) {
        const { queueOfflineAction } = await import('@/lib/offlineQueue')
        await queueOfflineAction({
          type: 'MARK_NOTIFICATION_READ',
          notificationId: id,
          timestamp: Date.now()
        })
        // Retourner succès immédiat pour l'UI
        return { success: true, queued: true }
      }
      // Si online, synchroniser immédiatement
      return await notificationApi.markAsRead(id)
    },
    onMutate: async (id) => {
      // HOTFIX: Marquer localement lu dès interaction (PWA sync)
      setHiddenNotificationIds(prev => new Set([...prev, id]))
      
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['notifications'] })
      await queryClient.cancelQueries({ queryKey: ['notifications-unread-count'] })
      
      // Snapshot des valeurs précédentes
      const previousNotifications = queryClient.getQueryData(['notifications'])
      const previousUnreadCount = queryClient.getQueryData(['notifications-unread-count'])
      
      // HOTFIX: Mise à jour optimiste locale (marquer lu immédiatement)
      queryClient.setQueryData(['notifications'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: oldData.data.map(n => 
            n.id === id ? { ...n, is_read: true } : n
          )
        }
      })
      
      // Mettre à jour le compteur localement
      queryClient.setQueryData(['notifications-unread-count'], (oldData) => {
        const currentCount = oldData?.data?.unread_count || 0
        return {
          data: { unread_count: Math.max(0, currentCount - 1) }
        }
      })
      
      // HOTFIX: Stocker l'état lu localement (PWA)
      try {
        const localReadNotifications = JSON.parse(localStorage.getItem('notifications_read') || '[]')
        if (!localReadNotifications.includes(id)) {
          localReadNotifications.push(id)
          localStorage.setItem('notifications_read', JSON.stringify(localReadNotifications))
        }
      } catch {
        // Ignorer les erreurs de localStorage
      }
      
      return { previousNotifications, previousUnreadCount }
    },
    onSuccess: (response) => {
      // HOTFIX: Si en queue, ne pas invalider (déjà mis à jour localement)
      if (response?.queued) {
        // La sync se fera automatiquement quand online
        return
      }
      // Si synchronisé, invalider pour rafraîchir
      queryClient.invalidateQueries({ queryKey: ['notifications'], refetchType: 'active' })
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'], refetchType: 'active' })
    },
    onError: (error, variables, context) => {
      // HOTFIX: Si erreur réseau et que c'est offline, garder l'état local
      if (!navigator.onLine) {
        // L'état local est déjà mis à jour, on garde
        return
      }
      
      // Si erreur serveur, restaurer
      setHiddenNotificationIds(prev => {
        const newSet = new Set(prev)
        newSet.delete(variables)
        return newSet
      })
      
      // Restaurer les valeurs précédentes en cas d'erreur
      if (context?.previousNotifications) {
        queryClient.setQueryData(['notifications'], context.previousNotifications)
      }
      if (context?.previousUnreadCount) {
        queryClient.setQueryData(['notifications-unread-count'], context.previousUnreadCount)
      }
    },
  })

  // Mutation pour supprimer une notification
  const deleteNotificationMutation = useMutation({
    mutationFn: (id) => notificationApi.delete(id),
    onMutate: async (id) => {
      // 🔥 BUG 3 FIX : Cacher immédiatement la notification de l'UI
      setHiddenNotificationIds(prev => new Set([...prev, id]))
    },
    onSuccess: () => {
      // OPTIMISATION : Invalider une seule fois (refetch automatique si query active)
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] })
    },
    onError: (error, variables) => {
      // 🔥 BUG 3 FIX : Restaurer la notification dans l'UI en cas d'erreur
      setHiddenNotificationIds(prev => {
        const newSet = new Set(prev)
        newSet.delete(variables)
        return newSet
      })
    },
  })

  // Mutation pour marquer toutes comme lues
  const markAllAsReadMutation = useMutation({
    mutationFn: () => notificationApi.markAllAsRead(),
    onMutate: async () => {
      // 🔥 BUG 3 FIX : Cacher immédiatement toutes les notifications non lues de l'UI
      const unreadIds = validNotifications.filter(n => !n.is_read).map(n => n.id)
      setHiddenNotificationIds(prev => new Set([...prev, ...unreadIds]))
      
      // 🔥 BUG 3 FIX : Stocker aussi dans localStorage pour persistance après reload
      try {
        const localReadNotifications = JSON.parse(localStorage.getItem('notifications_read') || '[]')
        unreadIds.forEach(id => {
          if (!localReadNotifications.includes(id)) {
            localReadNotifications.push(id)
          }
        })
        localStorage.setItem('notifications_read', JSON.stringify(localReadNotifications))
      } catch {
        // Ignorer les erreurs de localStorage
      }
      
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['notifications'] })
      await queryClient.cancelQueries({ queryKey: ['notifications-unread-count'] })
      
      // Snapshot des valeurs précédentes
      const previousNotifications = queryClient.getQueryData(['notifications'])
      const previousUnreadCount = queryClient.getQueryData(['notifications-unread-count'])
      
      // Mise à jour optimiste : marquer toutes comme lues
      queryClient.setQueryData(['notifications'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: oldData.data.map(n => ({ ...n, is_read: true }))
        }
      })
      queryClient.setQueryData(['notifications-unread-count'], () => ({
        data: { unread_count: 0 }
      }))
      
      return { previousNotifications, previousUnreadCount }
    },
    onSuccess: () => {
      // OPTIMISATION : Invalider une seule fois (refetch automatique si query active)
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] })
    },
    onError: (error, variables, context) => {
      // 🔥 BUG 3 FIX : Restaurer les notifications dans l'UI en cas d'erreur
      const unreadIds = context?.previousNotifications?.data?.filter(n => !n.is_read).map(n => n.id) || []
      setHiddenNotificationIds(prev => {
        const newSet = new Set(prev)
        unreadIds.forEach(id => newSet.delete(id))
        return newSet
      })
      
      // Restaurer les valeurs précédentes en cas d'erreur
      if (context?.previousNotifications) {
        queryClient.setQueryData(['notifications'], context.previousNotifications)
      }
      if (context?.previousUnreadCount) {
        queryClient.setQueryData(['notifications-unread-count'], context.previousUnreadCount)
      }
    },
  })

  // Fermer les menus quand on change de page
  const prevPathname = useRef(location.pathname)
  useEffect(() => {
    if (prevPathname.current !== location.pathname) {
      prevPathname.current = location.pathname
      // Fermer les menus de manière asynchrone
      requestAnimationFrame(() => {
        setMobileMenuOpen(false)
        setNotificationsOpen(false)
      })
    }
  }, [location.pathname])

  // Détecter l'état offline/online
  // 🔥 AUDIT 2025 : Vérifier l'état réseau au montage (le store écoute déjà les événements)
  useEffect(() => {
    if (checkNetworkStatus) {
      checkNetworkStatus()
    }
  }, [checkNetworkStatus])

  // Rediriger vers login si non authentifié
  useEffect(() => {
    if (!isAuthenticated && location.pathname !== '/login') {
      navigate('/login', { replace: true })
    }
  }, [isAuthenticated, navigate, location.pathname])

  // 🔥 AUDIT 2025 : Rediriger vers onboarding si non complété
  // Vérifie aussi que l'utilisateur a au moins un pet (requis pour utiliser l'app)
  useEffect(() => {
    if (!isAuthenticated || !user) return
    
    // Ne pas rediriger si déjà sur la page onboarding ou sur login
    if (location.pathname === '/onboarding' || location.pathname === '/login') return
    
    // Vérifier si l'onboarding est complété
    try {
      const onboardingCompleted = localStorage.getItem('onboardingCompleted')
      if (onboardingCompleted !== 'true') {
        // 🔥 FIX : Utiliser setTimeout pour éviter les boucles de redirection
        const timer = setTimeout(() => {
          navigate('/onboarding', { replace: true })
        }, 100)
        return () => clearTimeout(timer)
      }
      
      // 🔥 AMÉLIORATION AUDIT : Vérifier que l'utilisateur a au moins un pet
      // Si pas de pets, rediriger vers onboarding même si marqué comme complété
      // (cas où l'utilisateur a supprimé tous ses pets)
      const petsData = queryClient.getQueryData(['pets', { user_id: user?.id }])
      const pets = petsData?.data || []
      if (pets.length === 0) {
        // Vérifier si les pets sont en cours de chargement
        const isPetsLoading = queryClient.getQueryState(['pets', { user_id: user?.id }])?.status === 'pending'
        if (!isPetsLoading) {
          // Pas de pets et pas en chargement → rediriger vers onboarding
          const timer = setTimeout(() => {
            navigate('/onboarding', { replace: true })
          }, 100)
          return () => clearTimeout(timer)
        }
      }
    } catch {
      // Ignorer les erreurs de localStorage (mode privé, etc.)
      // L'utilisateur pourra toujours accéder à l'app
    }
  }, [isAuthenticated, user, location.pathname, navigate, queryClient])

  // ✅ UX POLISH: État de chargement plus rassurant
  if (!isAuthenticated) {
    return (
      <div className="layout">
        <div className="layout-loading">
          <div className="spinner" />
          <p style={{ marginTop: '1rem', color: '#6B7280', fontSize: '0.9375rem' }}>Chargement...</p>
        </div>
      </div>
    )
  }

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  return (
    <>
      {/* Bannière offline */}
      {isOffline && (
        <div className="offline-banner">
          <div className="offline-banner-content">
            <span className="offline-icon">📡</span>
            <span className="offline-message">
              Vous êtes hors ligne. Certaines fonctionnalités peuvent être limitées.
            </span>
          </div>
        </div>
      )}
      
      <div className={`layout ${isOffline ? 'has-offline-banner' : ''}`}>
        <aside className="sidebar">
        <div className="sidebar-top">
          <NavLink to="/" className="sidebar-logo">
            🐾
          </NavLink>
          <nav className="sidebar-nav">
            <NavLink to="/live-map" className="sidebar-link" title="Carte vivante">
              <span className="icon">🗺️</span>
              <span className="label">Carte vivante</span>
            </NavLink>
            {/* ❌ MATCHING : Caché - le matching se fait depuis la carte uniquement */}
            <NavLink to="/activities" className="sidebar-link" title="Activités">
              <span className="icon">📍</span>
              <span className="label">Activités</span>
            </NavLink>
            <NavLink to="/walk-history" className="sidebar-link" title="Mes balades">
              <span className="icon">📊</span>
              <span className="label">Mes balades</span>
            </NavLink>
            <NavLink to="/chat" className="sidebar-link" title="Messages">
              <span className="icon">💬</span>
              <span className="label">Messages</span>
              {unreadCount > 0 && <span className="unread-indicator">{unreadCount}</span>}
            </NavLink>
            <NavLink to="/pets" className="sidebar-link" title="Mes animaux">
              <span className="icon">🐶</span>
              <span className="label">Mes animaux</span>
            </NavLink>
            <NavLink to="/matches" className="sidebar-link" title="Matches">
              <span className="icon">❤️</span>
              <span className="label">Matches</span>
            </NavLink>
            {/* ❌ LIKES : Supprimé - les likes se font depuis la carte */}
            <NavLink
              to="/premium/likes"
              className={`sidebar-link ${!isPremium ? 'sidebar-link-premium' : ''}`}
              title="Qui m'a liké (Premium)"
            >
              <span className="icon">👀</span>
              <span className="label">Qui m'a liké</span>
              {!isPremium && <span className="premium-badge-small">Premium</span>}
            </NavLink>
            <NavLink
              to="/premium/filters"
              className={`sidebar-link ${!isPremium ? 'sidebar-link-premium' : ''}`}
              title="Filtres avancés (Premium)"
            >
              <span className="icon">🔍</span>
              <span className="label">Filtres avancés</span>
              {!isPremium && <span className="premium-badge-small">Premium</span>}
            </NavLink>
            <NavLink
              to="/premium/stats"
              className={`sidebar-link ${!isPremium ? 'sidebar-link-premium' : ''}`}
              title="Statistiques (Premium)"
            >
              <span className="icon">📊</span>
              <span className="label">Stats</span>
              {!isPremium && <span className="premium-badge-small">Premium</span>}
            </NavLink>
            <NavLink
              to="/premium/rewind"
              className={`sidebar-link ${!isPremium ? 'sidebar-link-premium' : ''}`}
              title="Rewind (Premium)"
            >
              <span className="icon">⏪</span>
              <span className="label">Rewind</span>
              {!isPremium && <span className="premium-badge-small">Premium</span>}
            </NavLink>
          </nav>
        </div>
        <div className="sidebar-bottom">
          {isPremium && (
            <div className="sidebar-premium-badge">
              <span className="premium-icon">💎</span>
              <span className="premium-label">Premium</span>
            </div>
          )}
          <NavLink to="/subscription" className="sidebar-link" title="Abonnement">
            <span className="icon">⭐</span>
            <span className="label">{isPremium ? 'Abonnement' : 'Passer Premium'}</span>
          </NavLink>
              {user?.role === 'admin' && (
            <NavLink to="/admin" className="sidebar-link sidebar-link-admin" title="Admin">
              <span className="icon">🛡️</span>
              <span className="label">Admin</span>
            </NavLink>
              )}
          <NavLink to="/profile" className="sidebar-link" title="Profil">
            <span className="icon">👤</span>
            <span className="label">Profil</span>
          </NavLink>
          <NavLink to="/onboarding" className="sidebar-link" title="Tutoriel">
            <span className="icon">❔</span>
            <span className="label">Tutoriel</span>
          </NavLink>
          <NavLink to="/settings" className="sidebar-link" title="Paramètres">
            <span className="icon">⚙️</span>
            <span className="label">Paramètres</span>
          </NavLink>
          <NavLink to="/feedback" className="sidebar-link" title="Mes feedbacks">
            <span className="icon">📝</span>
            <span className="label">Mes feedbacks</span>
          </NavLink>
          <button onClick={handleLogout} className="sidebar-link sidebar-logout" title="Déconnexion">
            <span className="icon">↩</span>
            <span className="label">Déconnexion</span>
              </button>
        </div>
      </aside>

      <div className="layout-main">
        <header className="topbar">
          <div className="topbar-inner">
            <div className="topbar-left">
              <button 
                className="mobile-menu-toggle"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                aria-label="Menu"
              >
                <span className={mobileMenuOpen ? 'open' : ''}>☰</span>
              </button>
              <Link to="/" className="topbar-logo-link">
                <span className="topbar-logo-icon">🐾</span>
                <span className="topbar-logo-text">CaniMeet</span>
              </Link>
            </div>
            
            <div className="topbar-right">
              {/* Bouton feedback */}
              <button
                className="topbar-feedback-btn"
                onClick={() => setFeedbackModalOpen(true)}
                title="Envoyer un feedback"
              >
                <span className="icon">📝</span>
              </button>

              {/* Bouton notifications mobile */}
              <button
                className="topbar-notifications-btn"
                onClick={() => setNotificationsOpen(!notificationsOpen)}
                title="Notifications"
              >
                <span className="icon">🔔</span>
                {notificationsUnreadCount > 0 && (
                  <span className="unread-badge">{notificationsUnreadCount > 99 ? '99+' : notificationsUnreadCount}</span>
                )}
              </button>

              {unreadCount > 0 && (
                <NavLink 
                  to="/chat" 
                  className="topbar-messages-indicator" 
                  title={`${unreadCount} message${unreadCount > 1 ? 's' : ''} non lu${unreadCount > 1 ? 's' : ''}`}
                >
                  <span className="icon">💬</span>
                  <span className="unread-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
                </NavLink>
              )}
              
              {/* 🔥 AFFICHAGE CHIEN ACTIF : Badge dans le header */}
              {displayPet && displayPet.id && (
                <div className="topbar-active-pet" title={`Chien actif : ${displayPet.name || `Chien ${displayPet.id}`}`}>
                  <div className="active-pet-avatar">
                    {displayPet.profile_picture_url ? (
                      <LazyImage 
                        src={getImageUrl(displayPet.profile_picture_url)} 
                        alt={displayPet.name || `Chien ${displayPet.id}`}
                        placeholder="🐾"
                      />
                    ) : (
                      <span className="pet-avatar-placeholder">🐾</span>
                    )}
                    <span className="active-pet-badge">⭐</span>
                  </div>
                  <div className="active-pet-info">
                    <span className="active-pet-name">{displayPet.name || `Chien ${displayPet.id}`}</span>
                    {displayPet.age && (
                      <span className="active-pet-details">{displayPet.age}</span>
                    )}
                  </div>
                </div>
              )}

              {/* Accès abonnement / Premium toujours visible dans le header */}
              {!isPremium && (
                <Link
                  to="/subscription"
                  className="topbar-premium-cta"
                  title="Découvrir Premium"
                  onClick={trackPremiumClick}
                >
                  <span className="premium-icon">💎</span>
                  <span className="premium-label">Premium</span>
                </Link>
              )}

              <div className="topbar-user-menu">
                <div className="user-avatar">
                  {user?.profile_picture_url ? (
                    <NavLink to="/profile" className="sidebar-link" title="Profil">
                    <LazyImage 
                      src={getImageUrl(user.profile_picture_url)} 
                      alt={`${user.first_name} ${user.last_name}`}
                      placeholder={`${user?.first_name?.[0]?.toUpperCase() || ''}${user?.last_name?.[0]?.toUpperCase() || ''}`}
                    />
                    </NavLink>
                  ) : (
                    <NavLink to="/profile" className="sidebar-link" title="Profil">
                    <span className="avatar-placeholder">
                      {user?.first_name?.[0]?.toUpperCase() || '👤'}
                    </span>
                    </NavLink>
                  )}
                </div>
              <span className="user-name">
                  <span className="user-name-first">{user?.first_name}</span>
                  <span className="user-name-last">{user?.last_name}</span>
              </span>
              </div>
              {isPremium && (
                <Link
                  to="/subscription"
                  className="topbar-premium-badge"
                  title="Compte Premium et abonnement"
                >
                  <span className="premium-icon">💎</span>
                  <span className="premium-label">Premium</span>
                </Link>
              )}
          </div>
        </div>
      </header>
        
        {/* Panneau de notifications mobile */}
        {notificationsOpen && (
          <div className="notifications-overlay" onClick={() => setNotificationsOpen(false)}>
            <div className="notifications-panel" onClick={(e) => e.stopPropagation()}>
              <div className="notifications-header">
                <h3>Notifications</h3>
                {notificationsUnreadCount > 0 && (
                  <button
                    className="notifications-mark-all-read"
                    onClick={() => markAllAsReadMutation.mutate()}
                    disabled={markAllAsReadMutation.isPending}
                  >
                    Tout marquer comme lu
                  </button>
                )}
                <button
                  className="notifications-close"
                  onClick={() => setNotificationsOpen(false)}
                  aria-label="Fermer"
                >
                  ✕
                </button>
              </div>

              <div className="notifications-content">
                {visibleNotifications.length === 0 ? (
                  <div className="notifications-empty">
                    <span className="empty-icon">🔔</span>
                    <p>Aucune notification</p>
                  </div>
                ) : (
                  visibleNotifications.map((notification) => {
                    // 🔥 BUG 2 FIX : Isoler chaque notification avec try/catch
                    try {
                      return (
                        <NotificationItem
                          key={notification.id}
                          notification={notification}
                          onMarkAsRead={(id) => {
                            markAsReadMutation.mutate(id)
                          }}
                          onDelete={(id, onSettled) => {
                            deleteNotificationMutation.mutate(id, {
                              onSettled: () => {
                                if (onSettled) onSettled()
                                setNotificationsOpen(false)
                              }
                            })
                          }}
                          isDeleting={deleteNotificationMutation.isPending}
                        />
                      )
                    } catch (error) {
                      // 🔥 BUG 2 FIX : Si erreur, logger et ne pas afficher cette notification
                      import('@/lib/logger').then(({ default: logger }) => {
                        logger.error('Error rendering notification item:', error, notification)
                      }).catch(() => {})
                      return null
                    }
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* Menu mobile overlay */}
        {mobileMenuOpen && (
          <div className="mobile-menu-overlay" onClick={() => setMobileMenuOpen(false)}>
            <nav className="mobile-menu" onClick={(e) => e.stopPropagation()}>
              <div className="mobile-menu-header">
                <span className="mobile-menu-logo">🐾 CaniMeet</span>
                <button 
                  className="mobile-menu-close"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Fermer"
                >
                  ✕
                </button>
              </div>
              
              <div className="mobile-menu-content">
                {/* 🎯 VISION PRODUIT : Navigation simplifiée mobile - Carte toujours en premier */}
                <NavLink to="/live-map" className="mobile-menu-link" onClick={() => setMobileMenuOpen(false)}>
                  <span className="icon">🗺️</span>
                  <span className="label">Carte vivante</span> 
                </NavLink>
                <NavLink to="/chat" className="mobile-menu-link" onClick={() => setMobileMenuOpen(false)}>
                  <span className="icon">💬</span>
                  <span className="label">Messages</span>
                  {unreadCount > 0 && <span className="unread-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>}
                </NavLink>
                <NavLink to="/pets" className="mobile-menu-link" onClick={() => setMobileMenuOpen(false)}>
                  <span className="icon">🐶</span>
                  <span className="label">Mes animaux</span>
                </NavLink>
                <NavLink to="/matches" className="mobile-menu-link" onClick={() => setMobileMenuOpen(false)}>
                  <span className="icon">❤️</span>
                  <span className="label">Matches</span>
                </NavLink>

                {/* 🎯 VISION PRODUIT : Éléments secondaires cachés dans "Plus" */}
                <div className="mobile-menu-divider"></div>
                <details className="mobile-menu-more">
                  <summary className="mobile-menu-link" style={{ cursor: 'pointer' }}>
                    <span className="icon">⋯</span>
                    <span className="label">Plus</span>
                  </summary>
                  <div className="mobile-menu-submenu">
                    <NavLink to="/activities" className="mobile-menu-link mobile-menu-link-sub" onClick={() => setMobileMenuOpen(false)}>
                      <span className="icon">📍</span>
                      <span className="label">Activités</span>
                    </NavLink>
                    <NavLink to="/walk-history" className="mobile-menu-link mobile-menu-link-sub" onClick={() => setMobileMenuOpen(false)}>
                      <span className="icon">📊</span>
                      <span className="label">Mes balades</span>
                    </NavLink>
                    {isPremium && (
                      <>
                        <NavLink to="/premium/likes" className="mobile-menu-link mobile-menu-link-sub" onClick={() => setMobileMenuOpen(false)}>
                          <span className="icon">👀</span>
                          <span className="label">Qui m'a liké</span>
                        </NavLink>
                        <NavLink to="/premium/filters" className="mobile-menu-link mobile-menu-link-sub" onClick={() => setMobileMenuOpen(false)}>
                          <span className="icon">🔍</span>
                          <span className="label">Filtres avancés</span>
                        </NavLink>
                        <NavLink to="/premium/stats" className="mobile-menu-link mobile-menu-link-sub" onClick={() => setMobileMenuOpen(false)}>
                          <span className="icon">📊</span>
                          <span className="label">Stats</span>
                        </NavLink>
                        <NavLink to="/premium/rewind" className="mobile-menu-link mobile-menu-link-sub" onClick={() => setMobileMenuOpen(false)}>
                          <span className="icon">⏪</span>
                          <span className="label">Rewind</span>
                        </NavLink>
                      </>
                    )}
                  </div>
                </details>

                <NavLink
                  to="/subscription"
                  className="mobile-menu-link mobile-menu-link-premium"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <span className="icon">💎</span>
                  <span className="label">{isPremium ? 'Mon abonnement' : 'Passer Premium'}</span>
                </NavLink>
                
                {user?.role === 'admin' && (
                  <NavLink to="/admin" className="mobile-menu-link mobile-menu-link-admin" onClick={() => setMobileMenuOpen(false)}>
                    <span className="icon">🛡️</span>
                    <span className="label">Admin</span>
                  </NavLink>
                )}
                <NavLink to="/profile" className="mobile-menu-link" onClick={() => setMobileMenuOpen(false)}>
                  <span className="icon">👤</span>
                  <span className="label">Profil</span>
                </NavLink>
                <NavLink to="/onboarding" className="mobile-menu-link" onClick={() => setMobileMenuOpen(false)}>
                  <span className="icon">❔</span>
                  <span className="label">Tutoriel</span>
                </NavLink>
                <NavLink to="/settings" className="mobile-menu-link" onClick={() => setMobileMenuOpen(false)}>
                  <span className="icon">⚙️</span>
                  <span className="label">Paramètres</span>
                </NavLink>
                <NavLink to="/feedback" className="mobile-menu-link" onClick={() => setMobileMenuOpen(false)}>
                  <span className="icon">📝</span>
                  <span className="label">Mes feedbacks</span>
                </NavLink>
                <button 
                  onClick={() => {
                    setMobileMenuOpen(false)
                    handleLogout()
                  }} 
                  className="mobile-menu-link mobile-menu-link-logout"
                >
                  <span className="icon">↩</span>
                  <span className="label">Déconnexion</span>
                </button>
              </div>
            </nav>
          </div>
        )}

      <main className="main">
        <Phase1LaunchBanner />
        <Phase1Modals />
        <Outlet />
        {/* Boutons d'actions flottants (localisation, balade) */}
        <FloatingActions />
      </main>

      {/* Barre de navigation en bas pour mobile/PWA - Phase 3 optimisée */}
      <nav className="bottom-nav">
        <NavLink to="/live-map" className="bottom-nav-item" title="Carte vivante" end>
          <span className="bottom-nav-icon">🗺️</span>
          <span className="bottom-nav-label">Carte</span>
        </NavLink>
        {/* ❌ MATCHING : Caché - le matching se fait depuis la carte uniquement */}
        <NavLink to="/chat" className="bottom-nav-item" title="Messages">
          <span className="bottom-nav-icon">💬</span>
          <span className="bottom-nav-label">Messages</span>
          {unreadCount > 0 && (
            <span className="bottom-nav-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
          )}
        </NavLink>
        <NavLink to="/pets" className="bottom-nav-item" title="Mes animaux">
          <span className="bottom-nav-icon">🐶</span>
          <span className="bottom-nav-label">Animaux</span>
        </NavLink>
      </nav>

      <footer className="footer">
        <div className="footer-content">
          <p>&copy; {new Date().getFullYear()} CaniMeet. Tous droits réservés.</p>
          <nav className="footer-links">
            <Link to="/about">À propos</Link>
            <Link to="/contact">Contact</Link>
            <Link to="/legal/cgu">CGU</Link>
            <Link to="/legal/privacy">Confidentialité</Link>
            <Link to="/legal/mentions">Mentions légales</Link>
            <Link to="/legal/moderation">Modération</Link>
            <Link to="/legal/animal-rules">Règles animales</Link>
          </nav>
          <p className="footer-credit">
            Projet indépendant en développement ·{' '}
            <Link to="/about">En savoir plus</Link>
          </p>
        </div>
      </footer>
      </div>

      {/* Modal de feedback */}
      <FeedbackModal 
        isOpen={feedbackModalOpen} 
        onClose={() => setFeedbackModalOpen(false)}
      />
      </div>
    </>
  )
}

