import { useEffect, useState, useRef, useMemo } from 'react'
import { Outlet, NavLink, useNavigate, useLocation, Link, Navigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { chatApi, notificationApi, petApi, locationApi } from '@/services/api'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import { useAdaptivePolling } from '@/hooks/useAdaptivePolling'
import { useRealtime } from '@/hooks/useRealtime'
import { useRealtimeConnectionStatus } from '@/hooks/useRealtimeConnectionStatus'
import { useSyncStoreWithQuery } from '@/hooks/useSyncStoreWithQuery'
import { useInitializeActivePet } from '@/hooks/useInitializeActivePet'
import { useActivePetStore } from '@/store/activePetStore'
import { clearAllDataOnLogout } from '@/lib/clearStorageOnLogout'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import FeedbackModal from '@/components/FeedbackModal/FeedbackModal'
import NotificationItem from '@/components/NotificationItem/NotificationItem'
import Phase1LaunchBanner from '@/components/Phase1LaunchBanner/Phase1LaunchBanner'
import Phase1Modals from '@/components/Phase1Modals/Phase1Modals'
import FirstStepsBanner from '@/components/FirstStepsBanner/FirstStepsBanner'
import { PHASE_1 } from '@/config/phase1'
import { trackingApi } from '@/services/api'
import logo from '@/assets/logo.png'
import logger from '@/lib/logger'
import AppIcon from '@/components/icons/AppIcon'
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
  const [isOffline, setIsOffline] = useState(!navigator.onLine)
  const isRealtimeConnected = useRealtimeConnectionStatus()
  const authErrorsRef = useRef(0)
  const lastPrefetchAtRef = useRef(0)

  // Vérifier que le token existe vraiment (vérifier aussi sessionStorage pour être sûr).
  // Protection: certains contextes navigateur peuvent bloquer l'accès au storage.
  const hasToken = (() => {
    if (token) return true
    try {
      return !!sessionStorage.getItem('token')
    } catch {
      return false
    }
  })()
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
  
  // Prefetching stratégique des pages probables
  useEffect(() => {
    if (isAuthenticated && user) {
      const now = Date.now()
      // Éviter de relancer le prefetch à chaque micro-navigation.
      if (now - lastPrefetchAtRef.current < 15000) return
      lastPrefetchAtRef.current = now

      // Prefetch des données probables en arrière-plan
      const prefetchPromises = []
      
      // Prefetch matching si on n'est pas déjà sur cette page ET qu'un chien actif est défini
      // Utiliser activePetId dans le queryKey pour ne pas polluer le cache d'un autre chien
      if (!location.pathname.includes('/matching') && activePetId) {
        prefetchPromises.push(
          queryClient.prefetchQuery({
            queryKey: ['matching', activePetId, null, 1, false],
            queryFn: () => import('@/services/api').then(m => m.matchApi.getPotentialMatches({ limit: 20, page: 1 })),
            staleTime: 2 * 60 * 1000,
          }).catch(() => {}) // Ignorer les erreurs de prefetch
        )
      }

      if (!location.pathname.startsWith('/activities')) {
        prefetchPromises.push(
          queryClient
            .prefetchQuery({
              queryKey: ['activities', 'all', null],
              queryFn: () =>
                import('@/services/api').then((m) =>
                  m.activityApi.getAll({ upcoming: 'true' }),
                ),
              staleTime: 60 * 1000,
            })
            .catch(() => {}),
        )
      }

      // Prefetch chat si on n'est pas déjà sur cette page
      if (!location.pathname.includes('/chat')) {
        prefetchPromises.push(
          queryClient.prefetchQuery({
            queryKey: ['conversations'],
            queryFn: () => import('@/services/api').then(m => m.chatApi.getConversations()),
            staleTime: 2 * 60 * 1000,
          }).catch(() => {})
        )
      }
      
      // Prefetch matches si on n'est pas déjà sur cette page
      if (!location.pathname.includes('/matches')) {
        prefetchPromises.push(
          queryClient.prefetchQuery({
            queryKey: ['matches'],
            queryFn: () => import('@/services/api').then(m => m.matchApi.getMatches()),
            staleTime: 2 * 60 * 1000,
          }).catch(() => {})
        )
      }
      
      // Exécuter tous les prefetchs en parallèle (non bloquant)
      Promise.all(prefetchPromises).catch(() => {})
    }
  }, [isAuthenticated, user, location.pathname, queryClient, activePetId])
  
  // Synchroniser le token du store avec sessionStorage si nécessaire
  useEffect(() => {
    let storedToken = null
    try {
      storedToken = sessionStorage.getItem('token')
    } catch {
      storedToken = null
    }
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

  // CRITIQUE : Resynchroniser React Router avec l'URL réelle du navigateur.
  // Si l'URL a changé (ex: clic nav) mais useLocation() n'a pas encore été mis à jour
  // (possible avec transitions asynchrones), on force navigate() pour que l'Outlet affiche la bonne page.
  useEffect(() => {
    const winPath = typeof window !== 'undefined' ? window.location.pathname : location.pathname
    if (winPath !== location.pathname) {
      navigate(winPath, { replace: true })
    }
  }, [location.pathname, navigate])

  // Fermer automatiquement certains overlays/menus lors d'un changement de route,
  // pour éviter qu'un overlay plein écran bloque la navigation (ex: depuis ActivityDetail).
  useEffect(() => {
    setMobileMenuOpen(false)
    setNotificationsOpen(false)
    setFeedbackModalOpen(false)
    setShowLocationConfirm(false) // Fermer aussi le modal de localisation
  }, [location.pathname])

  // Polling adaptatif basé sur l'activité
  // Désactiver le polling si SSE est connecté (évite les requêtes redondantes)
  // Les hooks doivent être appelés inconditionnellement
  const conversationsIntervalHook = useAdaptivePolling(isActive, 10000)
  const notificationsIntervalHook = useAdaptivePolling(isActive, 12000)
  const unreadCountIntervalHook = useAdaptivePolling(isActive, 8000)
  const isChatRoute = location.pathname.startsWith('/chat')
  
  const conversationsInterval = !isRealtimeConnected
    ? (isChatRoute ? Math.max(conversationsIntervalHook, 30000) : conversationsIntervalHook)
    : false
  const notificationsInterval = !isRealtimeConnected ? notificationsIntervalHook : false
  const unreadCountInterval = !isRealtimeConnected ? unreadCountIntervalHook : false

  // Vérifier les messages non lus
  const { data: conversationsData } = useQuery({
    queryKey: ['conversations'],
    queryFn: () => chatApi.getConversations(),
    enabled: isAuthenticated && hasToken && location.pathname !== '/login' && location.pathname !== '/register' && !shouldDisableQueries,
    refetchInterval: conversationsInterval,
    refetchOnWindowFocus: false,
    staleTime: 30 * 1000,
    gcTime: 60000,
    retry: 2,
    retryDelay: (attemptIndex) => Math.min(1500 * 2 ** attemptIndex, 5000),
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
    refetchOnWindowFocus: false,
    staleTime: 30 * 1000, // 30s : évite double fetch (Strict Mode)
    gcTime: 60000,
    retry: (failureCount, error) => {
      // Ne pas retry si erreur 401 (auth). Ne pas compter les 429 comme erreurs d'auth.
      if (error?.response?.status === 401) {
        // Incrémenter le compteur d'erreurs
        authErrorsRef.current += 1;
        setAuthErrorsCount(authErrorsRef.current);
        return false;
      }
      if (error?.response?.status === 429) return false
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
      if (shouldDisableQueries || authErrorsCount >= 3) return false
      if (query.state.error?.response?.status === 401) {
        authErrorsRef.current += 1
        setAuthErrorsCount(authErrorsRef.current)
        return false
      }
      return unreadCountInterval
    },
    refetchOnWindowFocus: false,
    staleTime: 30 * 1000, // 30s : évite double fetch (Strict Mode)
    gcTime: 60000,
    retry: (failureCount, error) => {
      // Ne pas retry si erreur 401 (auth). Ne pas compter les 429 comme erreurs d'auth.
      if (error?.response?.status === 401) {
        // Incrémenter le compteur d'erreurs
        authErrorsRef.current += 1;
        setAuthErrorsCount(authErrorsRef.current);
        // Désactiver la requête si trop d'erreurs
        if (authErrorsRef.current >= 3) {
          return false;
        }
        return false;
      }
      if (error?.response?.status === 429) return false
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

  // Modal de confirmation de localisation au rechargement
  const [showLocationConfirm, setShowLocationConfirm] = useState(false)
  const [locationToConfirm, setLocationToConfirm] = useState(null)

  const { data: userLocationData } = useQuery({
    queryKey: ['layout-location', user?.id],
    queryFn: () => locationApi.getLocation(),
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  })

  useEffect(() => {
    if (!user?.id) return
    const raw = userLocationData
    const loc =
      raw && typeof raw === 'object'
        ? (raw.data && typeof raw.data === 'object' ? raw.data : raw)
        : null

    const hasCity =
      loc &&
      typeof loc.city === 'string' &&
      loc.city.trim() !== ''

    if (!hasCity) {
      // Pas de ville → on laisse RequireSetup gérer la redirection vers /location
      setShowLocationConfirm(false)
      setLocationToConfirm(null)
      return
    }

    const city = loc.city.trim()
    setLocationToConfirm({ city, country: loc.country ?? 'FR' })
    setShowLocationConfirm(true)
  }, [user?.id, userLocationData])
  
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
        logger.warn('[Layout] Notification invalide ignorée', {
          id: n?.id,
          error: error?.message,
        })
        return false
      }
    })
  }, [notifications])
  
  // État transitoire local pour éviter les flashs pendant les mutations.
  // Ne pas persister ces IDs, sinon des notifs peuvent disparaître définitivement au reload.
  const [hiddenNotificationIds, setHiddenNotificationIds] = useState(() => new Set())
  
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

  useEffect(() => {
    const serverIds = new Set(validNotifications.map((n) => n.id))
    setHiddenNotificationIds((prev) => {
      if (prev.size === 0) return prev
      const cleaned = new Set([...prev].filter((id) => serverIds.has(id)))
      return cleaned.size === prev.size ? prev : cleaned
    })
  }, [validNotifications])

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
    onSuccess: (_, id) => {
      queryClient.setQueryData(['notifications'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: oldData.data.filter((n) => n.id !== id),
        }
      })
      queryClient.setQueryData(['notifications-unread-count'], (oldData) => {
        const currentCount = oldData?.data?.unread_count || 0
        return {
          data: { unread_count: Math.max(0, currentCount - 1) },
        }
      })

      queryClient.invalidateQueries({ queryKey: ['notifications'], refetchType: 'active' })
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'], refetchType: 'active' })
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
  useEffect(() => {
    const handleOnline = () => setIsOffline(false)
    const handleOffline = () => setIsOffline(true)
    
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  // Rediriger vers login si non authentifié
  useEffect(() => {
    if (!isAuthenticated && location.pathname !== '/login') {
      navigate('/login', { replace: true })
    }
  }, [isAuthenticated, navigate, location.pathname])

  // Afficher un loader pendant la vérification ou si non authentifié
  if (!isAuthenticated) {
    return (
      <div className="layout">
        <div className="layout-loading">
          <div className="spinner" />
          <p>Chargement...</p>
        </div>
      </div>
    )
  }

  const handleLogout = () => {
    clearAllDataOnLogout(queryClient)
    useActivePetStore.getState().clearActivePet()
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <>
      {/* Bannière offline */}
      {isOffline && (
        <div className="offline-banner">
          <div className="offline-banner-content">
            <span className="offline-icon offline-icon--svg" aria-hidden="true">
              <AppIcon name="wifiOff" className="app-icon offline-svg-icon" strokeWidth={1.7} />
            </span>
            <span className="offline-message">
              Tu es hors ligne. Certaines fonctions peuvent être limitées.
            </span>
          </div>
        </div>
      )}
      
      <div className={`layout ${isOffline ? 'has-offline-banner' : ''}`}>
        <aside className="sidebar">
        <div className="sidebar-top">
          <NavLink to="/near-me" className="sidebar-logo" aria-label="INWOOF">
            <img src={logo} alt="INWOOF" className="sidebar-logo-image" />
          </NavLink>
          <nav className="sidebar-nav">
            <NavLink to="/near-me" className="sidebar-link" title="Accueil — ton hub local" end>
              <AppIcon name="home" className="app-icon icon" />
              <span className="label">Accueil</span>
            </NavLink>
            <NavLink to="/matching" className="sidebar-link" title="Trouver des profils à matcher">
              <AppIcon name="discover" className="app-icon icon" />
              <span className="label">Découvrir</span>
            </NavLink>
            <NavLink
              to="/activities"
              className="sidebar-link"
              title="Balades et sorties — carte, liste et création près de chez toi"
            >
              <AppIcon name="activities" className="app-icon icon" />
              <span className="label">Balades et sorties</span>
            </NavLink>
            <NavLink to="/chat" className="sidebar-link" title="Conversations avec tes matches">
              <AppIcon name="chat" className="app-icon icon" />
              <span className="label">Messages</span>
              {unreadCount > 0 && <span className="unread-indicator">{unreadCount}</span>}
            </NavLink>
            <NavLink to="/pets" className="sidebar-link" title="Gérer les profils de tes animaux">
              <AppIcon name="pets" className="app-icon icon" />
              <span className="label">Mes animaux</span>
            </NavLink>
            <NavLink to="/matches" className="sidebar-link" title="Ta communauté locale">
              <AppIcon name="community" className="app-icon icon" />
              <span className="label">Communauté</span>
            </NavLink>
            <NavLink to="/location" className="sidebar-link" title="Ville ou position pour le matching et les activités">
              <AppIcon name="location" className="app-icon icon" />
              <span className="label">Ma localisation</span>
            </NavLink>
            <NavLink
              to="/premium/likes"
              className={`sidebar-link ${!isPremium ? 'sidebar-link-premium' : ''}`}
              title="Qui m'a liké (Premium)"
            >
              <AppIcon name="notifications" className="app-icon icon" />
              <span className="label">Qui m'a liké</span>
              {!isPremium && <span className="premium-badge-small">Premium</span>}
            </NavLink>
            {/* <NavLink
              to="/premium/filters"
              className={`sidebar-link ${!isPremium ? 'sidebar-link-premium' : ''}`}
              title="Filtres avancés (Premium)"
            >
              <span className="icon">🔍</span>
              <span className="label">Filtres avancés</span>
              {!isPremium && <span className="premium-badge-small">Premium</span>}
            </NavLink> */}
            {/* <NavLink
              to="/premium/stats"
              className={`sidebar-link ${!isPremium ? 'sidebar-link-premium' : ''}`}
              title="Statistiques (Premium)"
            >
              <span className="icon">📊</span>
              <span className="label">Stats</span>
              {!isPremium && <span className="premium-badge-small">Premium</span>}
            </NavLink> */}
            <NavLink
              to="/premium/rewind"
              className={`sidebar-link ${!isPremium ? 'sidebar-link-premium' : ''}`}
              title="Rewind (Premium)"
            >
              <AppIcon name="rewind" className="app-icon icon" />
              <span className="label">Rewind</span>
              {!isPremium && <span className="premium-badge-small">Premium</span>}
            </NavLink>
          </nav>
        </div>
        <div className="sidebar-bottom">
          {isPremium && (
            <div className="sidebar-premium-badge">
              <AppIcon name="premium" className="app-icon premium-icon-svg" strokeWidth={1.7} aria-hidden="true" />
              <span className="premium-label">Premium</span>
            </div>
          )}
          <NavLink to="/subscription" className="sidebar-link" title="Abonnement">
            <AppIcon name="premium" className="app-icon icon" />
            <span className="label">{isPremium ? 'Abonnement' : 'Passer Premium'}</span>
          </NavLink>
              {user?.role === 'admin' && (
            <NavLink to="/admin" className="sidebar-link sidebar-link-admin" title="Admin">
              <AppIcon name="admin" className="app-icon icon" />
              <span className="label">Admin</span>
            </NavLink>
              )}
          <NavLink to="/profile" className="sidebar-link" title="Profil">
            <AppIcon name="profile" className="app-icon icon" />
            <span className="label">Profil</span>
          </NavLink>
          <NavLink to="/onboarding" className="sidebar-link" title="Tutoriel">
            <AppIcon name="onboarding" className="app-icon icon" />
            <span className="label">Tutoriel</span>
          </NavLink>
          <NavLink to="/settings" className="sidebar-link" title="Paramètres">
            <AppIcon name="settings" className="app-icon icon" />
            <span className="label">Paramètres</span>
          </NavLink>
          {/* <NavLink to="/feedback" className="sidebar-link" title="Mes feedbacks">
            <span className="icon">📝</span>
            <span className="label">Mes feedbacks</span>
          </NavLink> */}
          <button onClick={handleLogout} className="sidebar-link sidebar-logout" title="Déconnexion">
            <AppIcon name="logout" className="app-icon icon" />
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
                <AppIcon name={mobileMenuOpen ? 'close' : 'menu'} className={`app-icon ${mobileMenuOpen ? 'open' : ''}`} />
              </button>
              <Link to="/near-me" className="topbar-logo-link" aria-label="INWOOF">
                <img src={logo} alt="INWOOF" className="topbar-logo-image" />
              </Link>
            </div>
            
            <div className="topbar-right">
              {/* Bouton feedback */}
              <button
                className="topbar-feedback-btn"
                onClick={() => setFeedbackModalOpen(true)}
                title="Envoyer un feedback"
              >
                <AppIcon name="feedback" className="app-icon icon" />
              </button>

              {/* Bouton notifications mobile */}
              <button
                className="topbar-notifications-btn"
                onClick={() => setNotificationsOpen(!notificationsOpen)}
                title="Notifications"
              >
                <AppIcon name="notifications" className="app-icon icon" />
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
                  <AppIcon name="chat" className="app-icon icon" />
                  <span className="unread-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
                </NavLink>
              )}
              
              {/* 🔥 AFFICHAGE CHIEN ACTIF : Badge dans le header */}
              {activePet && activePet.id && (
                <div className="topbar-active-pet" title={`Chien actif : ${activePet.name || `Chien ${activePet.id}`}`}>
                  <div className="active-pet-avatar">
                    {activePet.profile_picture_url ? (
                      <LazyImage 
                        src={getImageUrl(activePet.profile_picture_url)} 
                        alt={activePet.name || `Chien ${activePet.id}`}
                        placeholder={(
                          <AppIcon name="pets" className="app-icon topbar-pet-placeholder-icon" strokeWidth={1.6} />
                        )}
                      />
                    ) : (
                      <span className="pet-avatar-placeholder" aria-hidden="true">
                        <AppIcon name="pets" className="app-icon topbar-pet-placeholder-icon" strokeWidth={1.6} />
                      </span>
                    )}
                    <span className="active-pet-badge" aria-hidden="true">
                      <AppIcon name="star" className="app-icon active-pet-star-icon" strokeWidth={1.5} />
                    </span>
                  </div>
                  <div className="active-pet-info">
                    <span className="active-pet-name">{activePet.name || `Chien ${activePet.id}`}</span>
                    {activePet.age && (
                      <span className="active-pet-details">{activePet.age}</span>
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
                  <AppIcon name="premium" className="app-icon premium-icon-svg premium-icon-svg--header" strokeWidth={1.7} aria-hidden="true" />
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
                      {user?.first_name?.[0]?.toUpperCase() || (
                        <AppIcon name="profile" className="app-icon avatar-placeholder-icon" strokeWidth={1.6} />
                      )}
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
                  <AppIcon name="premium" className="app-icon premium-icon-svg premium-icon-svg--header" strokeWidth={1.7} aria-hidden="true" />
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
                  <AppIcon name="close" className="app-icon icon" />
                </button>
              </div>

              <div className="notifications-content">
                {visibleNotifications.length === 0 ? (
                  <div className="notifications-empty">
                    <span className="empty-icon empty-icon--svg" aria-hidden="true">
                      <AppIcon name="notifications" className="app-icon notifications-empty-icon" strokeWidth={1.5} />
                    </span>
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
                              }
                            })
                          }}
                          isDeleting={deleteNotificationMutation.isPending}
                        />
                      )
                    } catch (error) {
                      // 🔥 BUG 2 FIX : Si erreur, logger et ne pas afficher cette notification
                      logger.error('[Layout] Erreur rendu NotificationItem', {
                        id: notification?.id,
                        error: error?.message,
                      })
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
                <span className="mobile-menu-logo">
                  <img src={logo} alt="INWOOF" className="mobile-menu-logo-image" />
                </span>
                <button 
                  className="mobile-menu-close"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Fermer"
                  type="button"
                >
                  <AppIcon name="close" className="app-icon mobile-menu-close-icon" strokeWidth={2} />
                </button>
              </div>

              <button
                type="button"
                className="mobile-menu-feedback"
                onClick={() => {
                  setMobileMenuOpen(false)
                  setFeedbackModalOpen(true)
                }}
              >
                <AppIcon name="feedback" className="app-icon icon" strokeWidth={1.7} />
                <span>Envoyer un feedback</span>
              </button>
              
              <div className="mobile-menu-content">
                <p className="mobile-menu-section-label" id="mobile-nav-main-label">Navigation</p>
                <NavLink to="/near-me" end className="mobile-menu-link" onClick={() => setMobileMenuOpen(false)} title="Accueil — hub local">
                  <AppIcon name="home" className="app-icon icon" />
                  <span className="label">Accueil</span>
                </NavLink>
                <NavLink to="/matching" className="mobile-menu-link" onClick={() => setMobileMenuOpen(false)} title="Trouver des profils à matcher">
                  <AppIcon name="discover" className="app-icon icon" />
                  <span className="label">Découvrir</span>
                </NavLink>
                <NavLink
                  to="/activities"
                  className="mobile-menu-link"
                  onClick={() => setMobileMenuOpen(false)}
                  title="Balades et sorties — carte, liste et création"
                >
                  <AppIcon name="activities" className="app-icon icon" />
                  <span className="label">Balades et sorties</span>
                </NavLink>
                <NavLink to="/chat" className="mobile-menu-link" onClick={() => setMobileMenuOpen(false)} title="Conversations avec tes matches">
                  <AppIcon name="chat" className="app-icon icon" />
                  <span className="label">Messages</span>
                  {unreadCount > 0 && <span className="unread-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>}
                </NavLink>
                <NavLink to="/pets" className="mobile-menu-link" onClick={() => setMobileMenuOpen(false)} title="Gérer les profils de tes animaux">
                  <AppIcon name="pets" className="app-icon icon" />
                  <span className="label">Mes animaux</span>
                </NavLink>
                <NavLink to="/matches" className="mobile-menu-link" onClick={() => setMobileMenuOpen(false)} title="Ta communauté locale">
                  <AppIcon name="community" className="app-icon icon" />
                  <span className="label">Communauté</span>
                </NavLink>
                <NavLink to="/location" className="mobile-menu-link" onClick={() => setMobileMenuOpen(false)} title="Ville ou position pour le matching et les activités">
                  <AppIcon name="location" className="app-icon icon" />
                  <span className="label">Localisation</span>
                </NavLink>

                <p className="mobile-menu-section-label" id="mobile-nav-premium-label">Premium</p>
                <NavLink
                  to="/premium/likes"
                  className={`mobile-menu-link ${!isPremium ? 'mobile-menu-link-premium' : ''}`}
                  onClick={() => setMobileMenuOpen(false)}
                  title="Qui m'a liké (Premium)"
                >
                  <AppIcon name="notifications" className="app-icon icon" />
                  <span className="label">Qui m'a liké</span>
                  {!isPremium && <span className="mobile-premium-badge">Premium</span>}
                </NavLink>
                {/* <NavLink
                  to="/premium/filters"
                  className={`mobile-menu-link ${!isPremium ? 'mobile-menu-link-premium' : ''}`}
                  onClick={() => setMobileMenuOpen(false)}
                  title="Filtres avancés (Premium)"
                >
                  <span className="icon">🔍</span>
                  <span className="label">Filtres avancés</span>
                  {!isPremium && <span className="mobile-premium-badge">Premium</span>}
                </NavLink> */}
                {/* <NavLink
                  to="/premium/stats"
                  className={`mobile-menu-link ${!isPremium ? 'mobile-menu-link-premium' : ''}`}
                  onClick={() => setMobileMenuOpen(false)}
                  title="Statistiques (Premium)"
                >
                  <span className="icon">📊</span>
                  <span className="label">Stats</span>
                  {!isPremium && <span className="mobile-premium-badge">Premium</span>}
                </NavLink> */}
                <NavLink
                  to="/premium/rewind"
                  className={`mobile-menu-link ${!isPremium ? 'mobile-menu-link-premium' : ''}`}
                  onClick={() => setMobileMenuOpen(false)}
                  title="Rewind (Premium)"
                >
                  <AppIcon name="rewind" className="app-icon icon" />
                  <span className="label">Rewind</span>
                  {!isPremium && <span className="mobile-premium-badge">Premium</span>}
                </NavLink>

                <div className="mobile-menu-divider" />

                <p className="mobile-menu-section-label" id="mobile-nav-account-label">Compte</p>
                <NavLink
                  to="/subscription"
                  className="mobile-menu-link mobile-menu-link-premium"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <AppIcon name="premium" className="app-icon icon" />
                  <span className="label">{isPremium ? 'Mon abonnement' : 'Passer Premium'}</span>
                </NavLink>
                
                {user?.role === 'admin' && (
                  <NavLink to="/admin" className="mobile-menu-link mobile-menu-link-admin" onClick={() => setMobileMenuOpen(false)}>
                    <AppIcon name="admin" className="app-icon icon" />
                    <span className="label">Admin</span>
                  </NavLink>
                )}
                <NavLink to="/profile" className="mobile-menu-link" onClick={() => setMobileMenuOpen(false)}>
                  <AppIcon name="profile" className="app-icon icon" />
                  <span className="label">Profil</span>
                </NavLink>
                <NavLink to="/onboarding" className="mobile-menu-link" onClick={() => setMobileMenuOpen(false)}>
                  <AppIcon name="onboarding" className="app-icon icon" />
                  <span className="label">Tutoriel</span>
                </NavLink>
                <NavLink to="/settings" className="mobile-menu-link" onClick={() => setMobileMenuOpen(false)}>
                  <AppIcon name="settings" className="app-icon icon" />
                  <span className="label">Paramètres</span>
                </NavLink>
                
                <button 
                  onClick={() => {
                    setMobileMenuOpen(false)
                    handleLogout()
                  }} 
                  className="mobile-menu-link mobile-menu-link-logout"
                >
                  <AppIcon name="logout" className="app-icon icon" />
                  <span className="label">Déconnexion</span>
                </button>
              </div>
            </nav>
          </div>
        )}

      <main className="main">
        <Phase1LaunchBanner />
        <Phase1Modals />
        {location.pathname !== '/near-me' && <FirstStepsBanner />}
        {/* CRITIQUE : Clé = URL réelle du navigateur pour forcer le remount même si
            useLocation() est en retard (ex. avec v7_startTransition). Évite l'écran figé sur ActivityDetail. */}
        <Outlet key={typeof window !== 'undefined' ? window.location.pathname : location.pathname} />
      </main>

      {/* Barre de navigation en bas pour mobile/PWA */}
      <nav className="bottom-nav" aria-label="Navigation principale">
        <NavLink to="/near-me" end className="bottom-nav-item" title="Accueil — hub local">
          <AppIcon name="home" className="app-icon bottom-nav-icon" />
          <span className="bottom-nav-label">Accueil</span>
        </NavLink>
        <NavLink to="/matching" className="bottom-nav-item" title="Découvrir des chiens — matching">
          <AppIcon name="discover" className="app-icon bottom-nav-icon" />
          <span className="bottom-nav-label">Découvrir</span>
        </NavLink>
        <NavLink to="/activities" className="bottom-nav-item" title="Balades et sorties — carte et liste">
          <AppIcon name="activities" className="app-icon bottom-nav-icon" />
          <span className="bottom-nav-label">Sorties</span>
        </NavLink>
        <NavLink to="/chat" className="bottom-nav-item" title="Conversations avec tes matches">
          <AppIcon name="chat" className="app-icon bottom-nav-icon" />
          <span className="bottom-nav-label">Messages</span>
          {unreadCount > 0 && (
            <span className="bottom-nav-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
          )}
        </NavLink>
        <NavLink to="/me" className="bottom-nav-item" title="Profil, animaux et réglages">
          <AppIcon name="profile" className="app-icon bottom-nav-icon" />
          <span className="bottom-nav-label">Moi</span>
        </NavLink>
        {/* ✅ UX: accès direct à “Qui m’a liké ?” sans surcharger la barre (on remplace l’onglet Abonnement) */}
        {/* <NavLink to="/premium/likes" className="bottom-nav-item" title="Qui m’a liké ? (Premium)">
          <span className="bottom-nav-icon">👀</span>
          <span className="bottom-nav-label">Qui m’a liké ?</span>
        </NavLink> */}
      </nav>

      <footer className="footer">
        <div className="footer-content">
          <p>&copy; {new Date().getFullYear()} INWOOF. Tous droits réservés.</p>
          <nav className="footer-links">
            <Link to="/about">À propos</Link>
            <Link to="/contact">Contact</Link>
            <Link to="/legal/cgu">CGU</Link>
            <Link to="/legal/privacy">Confidentialité</Link>
            <Link to="/legal/privacy#cookies">Cookies</Link>
            <Link to="/legal/mentions">Mentions légales</Link>
            <Link to="/legal/moderation">Modération</Link>
            <Link to="/legal/animal-rules">Règles animales</Link>
          </nav>
          <p className="footer-credit">
            Projet indépendant en développement ·{' '}
            <Link to="/about">En savoir plus</Link>
          </p>
          <Link to="/legal/privacy" className="footer-mobile-legal-link">Infos légales</Link>
        </div>
      </footer>
      </div>

      {/* Modal de feedback */}
      <FeedbackModal 
        isOpen={feedbackModalOpen} 
        onClose={() => setFeedbackModalOpen(false)}
      />
      {/* Modal de confirmation de localisation au rechargement */}
      {showLocationConfirm && locationToConfirm && (
        <div
          className="location-confirm-modal-overlay"
          onClick={() => setShowLocationConfirm(false)}
        >
          <div
            className="location-confirm-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="location-confirm-modal-header">
              <h3>
                <AppIcon name="location" className="app-icon location-confirm-pin" strokeWidth={1.7} aria-hidden="true" />
                Tu es toujours ici ?
              </h3>
              <button
                type="button"
                className="location-confirm-modal-close"
                onClick={() => setShowLocationConfirm(false)}
                aria-label="Fermer"
              >
                <AppIcon name="close" className="app-icon location-confirm-close-icon" strokeWidth={2} />
              </button>
            </div>
            <div className="location-confirm-modal-content">
              <p>
                Nous avons enregistré ta ville comme&nbsp;
                <strong>{locationToConfirm.city}</strong>.
              </p>
              <p>
                Si tu as déménagé ou que tu es dans une autre ville, mets à jour ta localisation pour
                que le matching et les activités restent pertinents.
              </p>
            </div>
            <div className="location-confirm-modal-actions">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  if (!user?.id || !locationToConfirm?.city) {
                    setShowLocationConfirm(false)
                    return
                  }
                  const storageKey = `location:lastConfirm:${user.id}`
                  try {
                    localStorage.setItem(
                      storageKey,
                      JSON.stringify({
                        city: locationToConfirm.city,
                        confirmedAt: Date.now(),
                      }),
                    )
                  } catch {
                    // ignore
                  }
                  setShowLocationConfirm(false)
                }}
              >
                Oui, je suis toujours ici
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setShowLocationConfirm(false)
                  navigate('/location')
                }}
              >
                Non, mettre à jour ma localisation
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </>
  )
}

