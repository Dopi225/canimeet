import { useState, useEffect } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { authApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { clearAllDataOnLogout } from '@/lib/clearStorageOnLogout'
import toast from 'react-hot-toast'
import { getSafeInternalRedirectPath } from '@/lib/authRedirect'
import './Auth.scss'

export default function Login() {
  const queryClient = useQueryClient()

  useEffect(() => {
    clearAllDataOnLogout(queryClient)
  }, [queryClient])

  const [formData, setFormData] = useState({
    email: '',
    password: '',
  })
  const [showPassword, setShowPassword] = useState(false)
  const [authError, setAuthError] = useState(null)
  const navigate = useNavigate()
  const location = useLocation()
  const { setAuth, loginPending: storeLoginPending, setLoginPending } = useAuthStore()

  const loginMutation = useMutation({
    mutationFn: authApi.login,
    onSuccess: (response) => {
      if (response.success && response.data) {
        queryClient.removeQueries({ queryKey: ['location'], exact: false })
        setAuth(response.data.user, response.data.token)
        setLoginPending(false)
        toast.success('Connexion réussie !')
        // Court délai pour que le token soit bien en sessionStorage avant les requêtes de la page d'accueil
        requestAnimationFrame(() => {
          setTimeout(() => {
            const target = getSafeInternalRedirectPath(location.state?.from) || '/'
            navigate(target, { replace: true })
          }, 80)
        })
      }
    },
    onError: (error) => {
      setLoginPending(false)
      const errorData = error.response?.data
      // Gérer les erreurs structurées (suspension, bannissement)
      if (errorData && typeof errorData === 'object' && errorData.message) {
        // Afficher une alerte visuelle pour suspendu/banni
        setAuthError({
          type: errorData.is_banned ? 'banned' : errorData.is_suspended ? 'suspended' : 'error',
          message: errorData.message,
          reason: errorData.reason,
          suspended_until: errorData.suspended_until_formatted,
          contact_admin: errorData.contact_admin
        })
        
        // Aussi afficher un toast pour la notification
        let errorMessage = errorData.message
        if (errorData.reason) {
          errorMessage += `\n\nRaison : ${errorData.reason}`
        }
        if (errorData.suspended_until_formatted) {
          errorMessage += `\n\nSuspension jusqu'au : ${errorData.suspended_until_formatted}`
        }
        if (errorData.contact_admin) {
          errorMessage += `\n\n${errorData.contact_admin}`
        }
        toast.error(errorMessage, { duration: 8000 })
      } else {
        setAuthError({
          type: 'error',
          message: errorData?.error || 'Erreur de connexion'
        })
        toast.error(errorData?.error || 'Erreur de connexion')
      }
    },
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    const pending = loginMutation.isPending || storeLoginPending
    if (pending) return
    setLoginPending(true) // retour visuel immédiat (persiste au remount Strict Mode)
    loginMutation.mutate(formData)
  }

  const isPending = loginMutation.isPending || storeLoginPending

  return (
    <div className="auth-page">
      <div className="auth-container">
        <div className="auth-card">
          <h1 className="auth-title">Connexion</h1>
          <p className="auth-subtitle">
            Bienvenue. Connecte-toi pour retrouver tes matches et tes conversations.
          </p>

          {/* Alerte pour compte suspendu/banni */}
          {authError && (
            <div className={`auth-alert auth-alert-${authError.type}`}>
              <div className="auth-alert-icon">
                {authError.type === 'banned' && 'Stop'}
                {authError.type === 'suspended' && 'Pause'}
                {authError.type === 'error' && 'Info'}
              </div>
              <div className="auth-alert-content">
                <div className="auth-alert-title">
                  {authError.type === 'banned' && 'Compte banni'}
                  {authError.type === 'suspended' && 'Compte suspendu'}
                  {authError.type === 'error' && 'Erreur de connexion'}
                </div>
                <p className="auth-alert-message">{authError.message}</p>
                {authError.reason && (
                  <p className="auth-alert-detail">
                    <strong>Raison :</strong> {authError.reason}
                  </p>
                )}
                {authError.suspended_until && (
                  <p className="auth-alert-detail">
                    <strong>Suspension jusqu'au :</strong> {authError.suspended_until}
                  </p>
                )}
                {authError.contact_admin && (
                  <p className="auth-alert-contact">{authError.contact_admin}</p>
                )}
              </div>
              <button
                className="auth-alert-close"
                onClick={() => setAuthError(null)}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="auth-form">
            <div className="form-group">
              <label htmlFor="email">Email</label>
              <input
                type="email"
                id="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                required
                disabled={isPending}
                autoComplete="email"
              />
            </div>

            <div className="form-group">
              <label htmlFor="password">Mot de passe</label>
              <div className="password-field">
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="password"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  required
                  disabled={isPending}
                  autoComplete="current-password"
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
              <Link to="/forgot-password" className="forgot-password-link">
                Mot de passe oublié ?
              </Link>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={isPending}
            >
              {isPending ? 'Connexion...' : 'Se connecter'}
            </button>
          </form>

          <p className="auth-footer">
            Pas encore de compte ?{' '}
            <Link to="/register" state={location.state}>
              S'inscrire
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

