import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { authApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import toast from 'react-hot-toast'
import './Auth.scss'

export default function Register() {
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    first_name: '',
    last_name: '',
    phone_number: '',
    city: '',
  })
  const [showPassword, setShowPassword] = useState(false)
  const [consents, setConsents] = useState({
    cgu: false,
    privacy: false,
    location: false,
    breeding: false,
    messaging: false,
  })
  const navigate = useNavigate()
  const { setAuth } = useAuthStore()

  const registerMutation = useMutation({
    mutationFn: authApi.register,
    onSuccess: (response) => {
      if (response.success && response.data) {
        setAuth(response.data.user, response.data.token)
        toast.success('Inscription réussie !')
        navigate('/')
      }
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Erreur d\'inscription')
    },
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    
    // Vérifier les consentements obligatoires
    if (!consents.cgu || !consents.privacy) {
      toast.error('Vous devez accepter les CGU et la Politique de Confidentialité pour vous inscrire')
      return
    }
    
    registerMutation.mutate({ ...formData, consents })
  }

  return (
    <div className="auth-page">
      <div className="auth-container">
        <div className="auth-card">
          <h1 className="auth-title">Créer un compte</h1>
          <p className="auth-subtitle">
            Rejoignez MattingMatch pour trouver des compagnons de balade et organiser des activités pour votre animal.
          </p>

          <form onSubmit={handleSubmit} className="auth-form">
            <div className="form-group">
              <label htmlFor="email">Email</label>
              <input
                type="email"
                id="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                required
                disabled={registerMutation.isPending}
              />
            </div>

            <div className="form-group">
              <label htmlFor="password">
                Mot de passe
                <span style={{ fontSize: '0.875rem', fontWeight: 'normal', opacity: 0.7, display: 'block', marginTop: '0.25rem' }}>
                  Minimum 6 caractères
                </span>
              </label>
              <div className="password-field">
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="password"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  required
                  minLength={6}
                  disabled={registerMutation.isPending}
                  placeholder="Choisissez un mot de passe sécurisé"
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                >
                  {showPassword ? '🙈' : '👁️'}
                </button>
              </div>
              {formData.password && formData.password.length > 0 && formData.password.length < 6 && (
                <small style={{ color: '#ef4444', display: 'block', marginTop: '0.25rem' }}>
                  ⚠️ Le mot de passe doit contenir au moins 6 caractères
                </small>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="first_name">Prénom</label>
              <input
                type="text"
                id="first_name"
                value={formData.first_name}
                onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
                required
                disabled={registerMutation.isPending}
              />
            </div>

            <div className="form-group">
              <label htmlFor="last_name">Nom</label>
              <input
                type="text"
                id="last_name"
                value={formData.last_name}
                onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
                required
                disabled={registerMutation.isPending}
              />
            </div>

            <div className="form-group">
              <label htmlFor="phone_number">
                Téléphone
                <span style={{ fontSize: '0.875rem', fontWeight: 'normal', opacity: 0.7, display: 'block', marginTop: '0.25rem' }}>
                  Optionnel - Utile pour organiser des rencontres
                </span>
              </label>
              <input
                type="tel"
                id="phone_number"
                value={formData.phone_number}
                onChange={(e) => setFormData({ ...formData, phone_number: e.target.value })}
                disabled={registerMutation.isPending}
                placeholder="ex: 06 12 34 56 78"
              />
            </div>

            <div className="form-group">
              <label htmlFor="city">
                Ville
                <span style={{ fontSize: '0.875rem', fontWeight: 'normal', opacity: 0.7, display: 'block', marginTop: '0.25rem' }}>
                  Optionnel - Pour trouver des propriétaires près de chez vous
                </span>
              </label>
              <input
                type="text"
                id="city"
                value={formData.city}
                onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                disabled={registerMutation.isPending}
                placeholder="ex: Paris, Lyon, Marseille..."
              />
            </div>

            {/* UX AMÉLIORÉ : Consentements avec explications claires */}
            <div className="consents-section">
              <h3>Consentements et conditions</h3>
              <p style={{ fontSize: '0.875rem', color: '#666', marginBottom: '1rem' }}>
                Pour créer votre compte, vous devez accepter les conditions obligatoires. 
                Les autres consentements sont optionnels et peuvent être modifiés plus tard.
              </p>
              
              <div className="consent-item required">
                <label className="consent-checkbox">
                  <input
                    type="checkbox"
                    checked={consents.cgu}
                    onChange={(e) => setConsents({ ...consents, cgu: e.target.checked })}
                    disabled={registerMutation.isPending}
                    required
                  />
                  <span>
                    J'accepte les <Link to="/legal/cgu" target="_blank">Conditions Générales d'Utilisation</Link> *
                    <small style={{ display: 'block', fontSize: '0.75rem', opacity: 0.7, marginTop: '0.25rem' }}>
                      Obligatoire pour utiliser la plateforme
                    </small>
                  </span>
                </label>
              </div>

              <div className="consent-item required">
                <label className="consent-checkbox">
                  <input
                    type="checkbox"
                    checked={consents.privacy}
                    onChange={(e) => setConsents({ ...consents, privacy: e.target.checked })}
                    disabled={registerMutation.isPending}
                    required
                  />
                  <span>
                    J'accepte la <Link to="/legal/privacy" target="_blank">Politique de Confidentialité</Link> (RGPD) *
                    <small style={{ display: 'block', fontSize: '0.75rem', opacity: 0.7, marginTop: '0.25rem' }}>
                      Obligatoire - Protection de vos données personnelles
                    </small>
                  </span>
                </label>
              </div>

              <div className="consent-item">
                <label className="consent-checkbox">
                  <input
                    type="checkbox"
                    checked={consents.location}
                    onChange={(e) => setConsents({ ...consents, location: e.target.checked })}
                    disabled={registerMutation.isPending}
                  />
                  <span>
                    Partager ma localisation pour le matching
                    <small style={{ display: 'block', fontSize: '0.75rem', opacity: 0.7, marginTop: '0.25rem' }}>
                      Optionnel - Permet de trouver des propriétaires près de chez vous
                    </small>
                  </span>
                </label>
              </div>

              <div className="consent-item">
                <label className="consent-checkbox">
                  <input
                    type="checkbox"
                    checked={consents.breeding}
                    onChange={(e) => setConsents({ ...consents, breeding: e.target.checked })}
                    disabled={registerMutation.isPending}
                  />
                  <span>
                    Être contacté pour des demandes de reproduction
                    <small style={{ display: 'block', fontSize: '0.75rem', opacity: 0.7, marginTop: '0.25rem' }}>
                      Optionnel - Si vous souhaitez que d'autres propriétaires puissent vous contacter pour la reproduction
                    </small>
                  </span>
                </label>
              </div>

              <div className="consent-item">
                <label className="consent-checkbox">
                  <input
                    type="checkbox"
                    checked={consents.messaging}
                    onChange={(e) => setConsents({ ...consents, messaging: e.target.checked })}
                    disabled={registerMutation.isPending}
                  />
                  <span>
                    Recevoir des messages de la plateforme
                    <small style={{ display: 'block', fontSize: '0.75rem', opacity: 0.7, marginTop: '0.25rem' }}>
                      Optionnel - Notifications importantes et actualités (vous pouvez vous désabonner à tout moment)
                    </small>
                  </span>
                </label>
              </div>

              <p className="consent-note">
                * Champs obligatoires. Les consentements sont enregistrés à des fins de preuve légale conformément au RGPD.
              </p>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={registerMutation.isPending || !consents.cgu || !consents.privacy}
            >
              {registerMutation.isPending ? 'Inscription...' : 'S\'inscrire'}
            </button>
          </form>

          <p className="auth-footer">
            Déjà un compte ? <Link to="/login">Se connecter</Link>
            <br />
            <span>
              Créé par{' '}
              <a
                href="https://pixelfounderstudio.fr"
                target="_blank"
                rel="noreferrer"
              >
                Pixel Founder Studio
              </a>
              .
            </span>
          </p>
        </div>
      </div>
    </div>
  )
}

