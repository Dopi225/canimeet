import { useMemo, useState, useEffect } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { authApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { clearAllDataOnLogout } from '@/lib/clearStorageOnLogout'
import toast from 'react-hot-toast'
import { getSafeInternalRedirectPath } from '@/lib/authRedirect'
import './Auth.scss'

export default function Register() {
  const queryClient = useQueryClient()

  useEffect(() => {
    clearAllDataOnLogout(queryClient)
  }, [queryClient])

  const [formData, setFormData] = useState({
    email: '',
    password: '',
    first_name: '',
    last_name: '',
    birth_date: '',
  })
  const [showPassword, setShowPassword] = useState(false)
  const [confirmMajor, setConfirmMajor] = useState(false)
  const [consents, setConsents] = useState({
    cgu: false,
    privacy: false,
    breeding: false,
  })
  const navigate = useNavigate()
  const location = useLocation()
  const { setAuth } = useAuthStore()
  const maxBirthDate = useMemo(() => {
    const today = new Date()
    return new Date(today.getFullYear() - 18, today.getMonth(), today.getDate())
      .toISOString()
      .split('T')[0]
  }, [])

  const calculateAge = (dateString) => {
    if (!dateString) return null
    const birthDate = new Date(dateString)
    if (Number.isNaN(birthDate.getTime())) return null
    const today = new Date()
    let age = today.getFullYear() - birthDate.getFullYear()
    const monthDiff = today.getMonth() - birthDate.getMonth()
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
      age -= 1
    }
    return age
  }

  const age = calculateAge(formData.birth_date)
  const isMajor = typeof age === 'number' && age >= 18

  const registerMutation = useMutation({
    mutationFn: authApi.register,
    onSuccess: (response) => {
      if (response.success && response.data) {
        queryClient.removeQueries({ queryKey: ['location'], exact: false })
        setAuth(response.data.user, response.data.token)
        try {
          sessionStorage.setItem('justRegistered', '1')
        } catch { /* ignore */ }
        toast.success('Inscription reussie. Tu vas etre redirige vers le guide de demarrage.')
        const postAuth = getSafeInternalRedirectPath(location.state?.from)
        if (postAuth) {
          try {
            sessionStorage.setItem('postAuthRedirect', postAuth)
          } catch {
            /* ignore */
          }
        }
        navigate('/onboarding', {
          state: postAuth ? { from: postAuth } : {},
        })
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
      toast.error('Tu dois accepter les CGU et la politique de confidentialite pour t\'inscrire')
      return
    }

    if (!formData.birth_date || !isMajor || !confirmMajor) {
      toast.error('Tu dois etre majeur (18 ans minimum) pour t\'inscrire')
      return
    }
    
    registerMutation.mutate({
      ...formData,
      is_major: isMajor,
      consents
    })
  }

  return (
    <div className="auth-page">
      <div className="auth-container">
        <div className="auth-card">
          <h1 className="auth-title">Créer un compte</h1>
          <p className="auth-subtitle">
            On te demande le strict necessaire pour demarrer. Tu pourras completer ton profil plus tard.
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
                autoComplete="email"
              />
            </div>

            <div className="form-group">
              <label htmlFor="password">
                Mot de passe
                <span className="form-hint">Minimum 6 caractères</span>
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
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                >
                  {showPassword ? 'Masquer' : 'Afficher'}
                </button>
              </div>
              {formData.password && formData.password.length > 0 && formData.password.length < 6 && (
                <small className="form-hint error">Le mot de passe doit contenir au moins 6 caracteres</small>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="first_name">
                Prénom
                <span className="form-hint">Utile pour personnaliser tes echanges</span>
              </label>
              <input
                type="text"
                id="first_name"
                value={formData.first_name}
                onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
                required
                disabled={registerMutation.isPending}
                placeholder="Ton prenom"
                autoComplete="given-name"
              />
            </div>

            <div className="form-group">
              <label htmlFor="last_name">
                Nom
                <span className="form-hint">Requis pour la facturation et la sécurité</span>
              </label>
              <input
                type="text"
                id="last_name"
                value={formData.last_name}
                onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
                required
                disabled={registerMutation.isPending}
                placeholder="Ton nom"
                autoComplete="family-name"
              />
            </div>

            <div className="form-group">
              <label htmlFor="birth_date">
                Date de naissance
                <span className="form-hint">On te demande ça pour respecter la loi (RGPD)</span>
              </label>
              <input
                type="date"
                id="birth_date"
                value={formData.birth_date}
                onChange={(e) => setFormData({ ...formData, birth_date: e.target.value })}
                required
                max={maxBirthDate}
                disabled={registerMutation.isPending}
                autoComplete="bday"
              />
              {formData.birth_date && !isMajor && (
                <small className="form-hint error">Tu dois avoir 18 ans minimum</small>
              )}
            </div>

            <div className="form-group">
              <label className="consent-checkbox">
                <input
                  type="checkbox"
                  checked={confirmMajor}
                  onChange={(e) => setConfirmMajor(e.target.checked)}
                  required
                  disabled={registerMutation.isPending}
                />
                <span>
                  Je confirme avoir 18 ans ou plus
                  <small className="form-hint">Obligatoire pour respecter la réglementation</small>
                </span>
              </label>
            </div>

            {/* UX AMÉLIORÉ : Consentements avec explications claires */}
            <div className="consents-section">
              <h3>Consentements et conditions</h3>
              <p className="form-hint">
                Pour creer ton compte, tu dois accepter les conditions obligatoires.
                Les autres consentements sont optionnels et modifiables a tout moment.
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
                    <small className="form-hint">Obligatoire pour utiliser la plateforme</small>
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
                    <small className="form-hint">Obligatoire - protection de tes donnees personnelles</small>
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
                    <small className="form-hint">
                      Optionnel - Activez uniquement si Tu souhaitez être contacté pour la reproduction
                    </small>
                  </span>
                </label>
              </div>

              <p className="consent-note">
                * Champs obligatoires. Tes preferences RGPD sont gerables dans Parametres.
              </p>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={
                registerMutation.isPending ||
                !consents.cgu ||
                !consents.privacy ||
                !formData.first_name ||
                !formData.last_name ||
                !formData.birth_date ||
                !isMajor ||
                !confirmMajor
              }
            >
              {registerMutation.isPending ? 'Inscription...' : 'S\'inscrire'}
            </button>
          </form>

          <p className="auth-footer">
            Déjà un compte ?{' '}
            <Link to="/login" state={location.state}>
              Se connecter
            </Link>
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


