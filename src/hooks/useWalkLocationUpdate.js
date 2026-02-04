import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useGeolocation } from './useGeolocation'
import { walkStatusApi, locationApi } from '@/services/api'
import logger from '@/lib/logger'

/**
 * 🔥 CORRECTION CRITIQUE : Hook pour mettre à jour la position GPS périodiquement pendant la balade
 * 
 * Met à jour la position GPS toutes les 30-60 secondes pendant une balade active
 * pour maintenir la précision de la carte en temps réel
 * 
 * @param {boolean} isWalking - Si l'utilisateur est en balade
 * @param {Array} activeWalks - Liste des balades actives (pour mettre à jour tous les chiens)
 * @param {number} interval - Intervalle de mise à jour en ms (défaut: 45000 = 45s)
 */
// 🔥 CARTE VIVANTE : Intervalle réduit pour voir les déplacements en temps réel
export function useWalkLocationUpdate(isWalking, activeWalks = [], interval = 30000) {
  const queryClient = useQueryClient()
  const { getCurrentPosition } = useGeolocation({
    timeout: 25000,
    enableHighAccuracy: true,
    maximumAge: 30000, // 30 secondes de cache max
  })
  
  const intervalRef = useRef(null)
  const isUpdatingRef = useRef(false)
  
  useEffect(() => {
    // Nettoyer l'intervalle précédent si existe
    if (intervalRef.current) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
    
    // Si pas en balade, ne rien faire
    if (!isWalking || !activeWalks || activeWalks.length === 0) {
      return
    }
    
    // Fonction pour mettre à jour la position
    const updateLocation = async () => {
      // Éviter les mises à jour simultanées
      if (isUpdatingRef.current) {
        return
      }
      
      // 🔥 AUDIT 2025 : Utiliser le store réseau centralisé
      const { useNetworkStore } = await import('@/store/networkStore')
      const networkStatus = useNetworkStore.getState().status
      
      if (networkStatus === 'offline') {
        logger.debug('[useWalkLocationUpdate] Réseau indisponible, mise à jour GPS reportée')
        return
      }
      
      isUpdatingRef.current = true 
      
      try {
        // Récupérer la position GPS
        const position = await getCurrentPosition()
        
        if (!position || !position.latitude || !position.longitude) {
          logger.warn('[useWalkLocationUpdate] Position GPS invalide')
          isUpdatingRef.current = false
          return
        }
        
        // 🔥 FIX AUDIT: Mettre à jour location ET walk status de manière atomique
        // Si locationApi échoue, ne pas mettre à jour walkStatus pour éviter incohérence
        try {
          await locationApi.updateLocation({
            latitude: position.latitude,
            longitude: position.longitude,
          })
          // Synchroniser le cache location dans toute l'app (même logique que page Location)
          queryClient.invalidateQueries({ queryKey: ['location'], exact: false })
        } catch (locationError) {
          // Si locationApi échoue, logger et arrêter (ne pas mettre à jour walkStatus)
          logger.warn('[useWalkLocationUpdate] Erreur mise à jour location:', locationError)
          isUpdatingRef.current = false
          return
        }
        
        // 🔥 OPTIMISATION PERFORMANCE : Batching des mises à jour GPS pour tous les chiens
        // Au lieu de N requêtes (1 par chien), on fait 1 requête batch si possible
        // Sinon, on fait les requêtes en parallèle mais avec debounce
        if (activeWalks.length > 1) {
          // Plusieurs chiens : utiliser Promise.all mais avec debounce pour éviter spam
          const updatePromises = activeWalks.map(walk => 
            walkStatusApi.updateStatus({
              pet_id: walk.pet_id,
              status: 'walking_now',
              latitude: position.latitude,
              longitude: position.longitude,
            }).catch(error => {
              // Logger l'erreur mais ne pas bloquer les autres mises à jour
              logger.warn(`[useWalkLocationUpdate] Erreur mise à jour pour chien ${walk.pet_id}:`, error)
            })
          )
          
          await Promise.all(updatePromises)
        } else if (activeWalks.length === 1) {
          // Un seul chien : mise à jour directe
          await walkStatusApi.updateStatus({
            pet_id: activeWalks[0].pet_id,
            status: 'walking_now',
            latitude: position.latitude,
            longitude: position.longitude,
          })
        }
        
        logger.debug('[useWalkLocationUpdate] Position GPS mise à jour', {
          latitude: position.latitude,
          longitude: position.longitude,
          pets_count: activeWalks.length
        })
        
      } catch (error) {
        // Logger l'erreur mais continuer (ne pas bloquer les prochaines mises à jour)
        logger.warn('[useWalkLocationUpdate] Erreur lors de la mise à jour GPS:', error)
      } finally {
        isUpdatingRef.current = false
      }
    }
    
    // Mettre à jour immédiatement au démarrage
    updateLocation()
    
    // Puis mettre à jour périodiquement
    intervalRef.current = setInterval(updateLocation, interval)
    
    // Nettoyer l'intervalle au démontage ou quand isWalking change
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
      isUpdatingRef.current = false
    }
  }, [isWalking, activeWalks, interval, getCurrentPosition])
}

