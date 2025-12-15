import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { subscriptionApi } from '@/services/api'
import './UpgradeModal.scss'

// ⚠️ Pour le moment, les paiements sont désactivés en production.
// Quand tu seras prêt à activer Stripe / Payment Links,
// passe ce flag à true (ou remplace par une variable d'environnement).
const PAYMENTS_ENABLED = false

export default function UpgradeModal({ isOpen, onClose, error }) {
  const navigate = useNavigate()
  const [isCreatingSession, setIsCreatingSession] = useState(false)
  
  const createCheckoutSession = useMutation({
    mutationFn: ({ planType, cycle }) => subscriptionApi.createCheckoutSession(planType, cycle),
    onSuccess: (data) => {
      // Rediriger vers Stripe Checkout
      window.location.href = data.data.checkout_url
    },
    onError: (error) => {
      console.error('Erreur lors de la création de la session:', error)
      setIsCreatingSession(false)
    },
  })
  
  if (!isOpen) return null
  
  const handleUpgrade = (planType = 'premium', cycle = 'monthly') => {
    if (!PAYMENTS_ENABLED) {
      // Paiements désactivés : expérience cohérente avec la bêta
      toast.dismiss()
      toast(
        "Le paiement est désactivé dans la version bêta.\nVous pouvez continuer à utiliser CaniMeet gratuitement et pré-visualiser les avantages Premium.",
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
          <h2>Passez Premium</h2>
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
                Les abonnements Premium sont actuellement simulés dans cette version bêta.
              </p>
              <p>
                Aucune carte bancaire ne sera demandée et aucun débit réel n’aura lieu tant que le paiement ne sera pas officiellement ouvert.
              </p>
            </div>
          )}
          
          <div className="premium-benefits">
            <h3>Avantages Premium :</h3>
            <ul>
              <li>✅ Swipes illimités</li>
              <li>✅ Voir qui vous a liké</li>
              <li>✅ Filtres avancés</li>
              <li>✅ Rayon jusqu'à 200 km</li>
              <li>✅ Jusqu'à 10 photos par animal</li>
              <li>✅ Jusqu'à 4 animaux</li>
              <li>✅ Statistiques détaillées de votre profil</li>
              <li>✅ Boosts de visibilité réguliers</li>
              <li>✅ Matching prioritaire sur les profils actifs</li>
            </ul>
          </div>
          
          <div className="pricing">
            <div className="price-item">
              <span className="price">€4.99</span>
              <span className="period">/mois</span>
            </div>
            <p className="price-note">ou €49.99/an (2 mois offerts) — offre early users prévue au lancement.</p>
          </div>
        </div>
        
        <div className="modal-footer">
          <button
            className="btn btn-primary btn-lg"
            onClick={() => handleUpgrade('premium', 'monthly')}
            disabled={isCreatingSession || !PAYMENTS_ENABLED} 
          >
            {!PAYMENTS_ENABLED
              ? 'Paiement indisponible en bêta'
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

