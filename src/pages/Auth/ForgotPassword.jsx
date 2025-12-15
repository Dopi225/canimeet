import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { authApi } from '@/services/api'
import toast from 'react-hot-toast'
import './Auth.scss'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [emailSent, setEmailSent] = useState(false)

  const forgotPasswordMutation = useMutation({
    mutationFn: authApi.forgotPassword,
    onSuccess: (response) => {
      if (response.success) {
        setEmailSent(true)
        toast.success(response.message || 'Email envoyé avec succès')
      }
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Erreur lors de l\'envoi de l\'email')
    },
  })

  const handleSubmit = (e) => {
    e.preventDefault()
  // Guard anti double-submit
  if (forgotPasswordMutation.isPending) {
    return
  }
    if (!email.trim()) {
      toast.error('Veuillez entrer votre email')
      return
    }
    forgotPasswordMutation.mutate(email)
  }

  if (emailSent) {
    return (
      <div className="auth-page">
        <div className="auth-container">
          <div className="auth-card">
            <h1 className="auth-title">Email envoyé !</h1>
            <p className="auth-subtitle">
              Si cet email existe dans notre système, vous recevrez un lien de réinitialisation de mot de passe.
            </p>
            <div className="auth-success-icon">📧</div>
            <p className="auth-info">
              Vérifiez votre boîte de réception (et vos spams) et cliquez sur le lien pour réinitialiser votre mot de passe.
            </p>
            <p className="auth-info">
              Le lien est valide pendant 1 heure.
            </p>
            <Link to="/login" className="btn btn-primary">
              Retour à la connexion
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="auth-page">
      <div className="auth-container">
        <div className="auth-card">
          <h1 className="auth-title">Mot de passe oublié</h1>
          <p className="auth-subtitle">
            Entrez votre adresse email et nous vous enverrons un lien pour réinitialiser votre mot de passe.
          </p>

          <form onSubmit={handleSubmit} className="auth-form">
            <div className="form-group">
              <label htmlFor="email">Email</label>
              <input
                type="email"
                id="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={forgotPasswordMutation.isPending}
                placeholder="votre@email.com"
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={forgotPasswordMutation.isPending}
            >
              {forgotPasswordMutation.isPending ? 'Envoi...' : 'Envoyer le lien de réinitialisation'}
            </button>
          </form>

          <p className="auth-footer">
            <Link to="/login">← Retour à la connexion</Link>
          </p>
        </div>
      </div>
    </div>
  )
}

