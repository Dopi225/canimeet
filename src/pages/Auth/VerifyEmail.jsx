import { useEffect, useMemo, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { authApi } from '@/services/api'
import toast from 'react-hot-toast'
import './Auth.scss'

export default function VerifyEmail() {
  const [searchParams] = useSearchParams()
  const hasTriggered = useRef(false)

  const token = searchParams.get('token')
  const email = searchParams.get('email')
  const statusParam = searchParams.get('status')

  const {
    mutate: verifyEmail,
    data: verifyResult,
    error: verifyError,
    isPending,
    isSuccess,
    isError,
  } = useMutation({
    mutationFn: authApi.verifyEmail,
    onError: () => {
      toast.error('Vérification impossible')
    },
  })

  useEffect(() => {
    if (statusParam || !token || !email || hasTriggered.current) {
      return
    }
    hasTriggered.current = true
    verifyEmail({ token, email })
  }, [statusParam, token, email, verifyEmail])

  const viewState = useMemo(() => {
    if (statusParam) {
      return {
        status: statusParam === 'success' ? 'success' : 'error',
        message:
          statusParam === 'success'
            ? 'Votre compte est maintenant vérifié.'
            : 'Le lien de vérification est invalide ou a expiré.',
      }
    }

    if (!token || !email) {
      return {
        status: 'error',
        message: 'Le lien de vérification est invalide ou incomplet.',
      }
    }

    if (isPending) {
      return { status: 'loading', message: 'Vérification en cours...' }
    }

    if (isSuccess) {
      return {
        status: 'success',
        message: verifyResult?.message || 'Votre compte est maintenant vérifié.',
      }
    }

    if (isError) {
      return {
        status: 'error',
        message:
          verifyError?.response?.data?.error ||
          'Le lien de vérification est invalide ou a expiré.',
      }
    }

    return { status: 'loading', message: 'Vérification en cours...' }
  }, [statusParam, token, email, isPending, isSuccess, isError, verifyResult, verifyError])

  return (
    <div className="auth-page">
      <div className="auth-container">
        <div className="auth-card">
          <h1 className="auth-title">
            {viewState.status === 'success' ? 'Compte vérifié' : 'Vérification du compte'}
          </h1>
          <p className="auth-subtitle">
            {viewState.message}
          </p>

          {viewState.status === 'loading' && <div className="auth-success-icon">⏳</div>}
          {viewState.status === 'success' && <div className="auth-success-icon">✅</div>}
          {viewState.status === 'error' && <div className="auth-success-icon">⚠️</div>}

          <div className="auth-info">
            {viewState.status === 'success' && 'Vous pouvez maintenant vous connecter en toute sécurité.'}
            {viewState.status === 'error' && 'Demandez un nouveau lien si nécessaire.'}
          </div>

          {viewState.status === 'error' && (
            <Link to="/login" className="btn btn-primary">
              Retour à la connexion
            </Link>
          )}
          {viewState.status === 'success' && (
            <Link to="/login" className="btn btn-primary">
              Aller à la connexion
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}
