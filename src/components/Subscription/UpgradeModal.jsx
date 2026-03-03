import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { subscriptionApi } from '@/services/api'
import { PAYMENTS_ENABLED } from '@/config/payments'
import './UpgradeModal.scss'

export default function UpgradeModal({ isOpen, onClose, error }) {
  const navigate = useNavigate()
  const [isCreatingSession, setIsCreatingSession] = useState(false)
  
  const createCheckoutSession = useMutation({
    mutationFn: ({ planType, cycle }) => subscriptionApi.createCheckoutSession(planType, cycle),
    onSuccess: (data) => {
      const url = data?.data?.checkout_url
      if (url) {
        window.location.href = url
      } else {
        toast.error('Erreur de redirection vers le paiement. Réessayez ou contactez le support.')
        setIsCreatingSession(false)
      }
    },
    onError: (err) => {
      console.error('Erreur lors de la création de la session:', err)
      const msg = err?.response?.data?.error || err?.response?.data?.message || 'Impossible de lancer le paiement. Réessayez plus tard.'
      toast.error(msg)
      setIsCreatingSession(false)
    },
  })
  
  if (!isOpen) return null
  
  const handleUpgrade = (planType = 'premium', cycle = 'monthly') => {
    if (!PAYMENTS_ENABLED) {
      // Paiements désactivés : expérience non bloquante
      toast.dismiss()
      toast(
        "Le paiement est momentanément indisponible.\nVous pouvez continuer à utiliser INWOOF et découvrir les avantages Premium.",
        {
          icon: '💳',
          duration: 5000,
        }
      )
      onClose()
      return
    }

    setIsCreatingSession(true)
    createCheckoutSession.mutate({ planType, cycle })
  }
  
  return (
    <div className="upgrade-modal-overlay" onClick={onClose}>
      <div className="upgrade-modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="Fermer">
          ×
        </button>
        
        <div className="modal-header">
          <div className="modal-icon">⭐</div>
          <h2>Découvrir Premium</h2>
        </div>
        
        <div className="modal-body">
          {error && (
            <div className="error-message">
              <p className="error-text">{error.message}</p>
              {error.upgrade_message && (
                <p className="upgrade-hint">{error.upgrade_message}</p>
              )}
            </div>
          )}
          
          {!PAYMENTS_ENABLED && (
            <div className="payments-disabled-message">
              <p>
                Les abonnements Premium ne sont pas encore disponibles à l’achat.
              </p>
              <p>
                Aucune carte bancaire ne sera demandée tant que le paiement n’est pas activé.
              </p>
            </div>
          )}
          
          <div className="premium-benefits">
            <h3>Avantages Premium :</h3>
            <ul>
              <li>✅ Swipes et likes illimités</li>
              <li>✅ Voir qui vous a liké</li>
              <li>✅ Filtres avancés</li>
              <li>✅ Plus de contrôle et de pertinence</li>
              <li>✅ Jusqu'à 10 photos par animal</li>
              <li>✅ Jusqu'à 4 animaux</li>
              <li>✅ 5 activités par mois</li>
              <li>✅ 3 rewinds par jour</li>
              <li>✅ Statistiques détaillées de votre profil</li>
              <li>✅ Badge Premium visible sur votre profil</li>
              <li>✅ Mise en avant régulière</li>
              <li>✅ Matching prioritaire sur les profils actifs</li>
            </ul>
          </div>
          
          <div className="pricing">
            <div className="price-item">
              <span className="price">€4.99</span>
              <span className="period">/mois</span>
            </div>
            <p className="price-note">ou €49.99/an (1 mois offert).</p>
          </div>
        </div>
        
        <div className="modal-footer">
          <button
            className="btn btn-primary btn-lg"
            onClick={() => handleUpgrade('premium', 'monthly')}
            disabled={isCreatingSession} 
          >
            {!PAYMENTS_ENABLED
              ? 'Souscription indisponible'
              : (isCreatingSession ? 'Redirection...' : 'Passer Premium - €4.99/mois')}
          </button>
          <button
            className="btn btn-outline"
            onClick={() => navigate('/subscription')}
          >
            Voir tous les plans
          </button>
          <button
            className="btn btn-ghost"
            onClick={onClose}
          >
            Plus tard
          </button>
        </div>
      </div>
    </div>
  )
}

