import { useState, useMemo, useEffect, useRef, startTransition } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { userApi, authApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { usePushNotifications } from '@/hooks/usePushNotifications'
import toast from 'react-hot-toast'
import './Settings.scss'

export default function Settings() {
  const queryClient = useQueryClient()
  const { logout } = useAuthStore()
  const { isSupported, isSubscribed, isLoading: isPushLoading, subscribe, unsubscribe } = usePushNotifications()
  
  const defaultFormData = useMemo(() => ({
    notifications_enabled: true,
    location_services_enabled: true,
    dark_mode_enabled: false,
    auto_match_enabled: true,
    // Distance par défaut alignée sur le palier gratuit
    max_distance: 30,
    age_range_min: 0,
    age_range_max: 20,
  }), [])
  const defaultRgpdConsents = useMemo(() => ({
    cgu: true,
    privacy: true,
    location: false,
    breeding: false,
    messaging: false,
  }), [])

  const { data: settingsData } = useQuery({
    queryKey: ['user-settings'],
    queryFn: () => userApi.getSettings(),
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
    gcTime: 2 * 60 * 1000,
  })
  const { data: rgpdData } = useQuery({
    queryKey: ['user-rgpd-consents'],
    queryFn: () => userApi.getRgpdConsents(),
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchOnMount: 'always',
    retry: 1,
  })

  // Calculer les données du formulaire à partir des données du serveur
  const serverFormData = useMemo(() => {
    return settingsData?.data ? { ...defaultFormData, ...settingsData.data } : defaultFormData
  }, [settingsData, defaultFormData])

  // Utiliser une fonction d'initialisation lazy pour l'état
  const [formData, setFormData] = useState(() => serverFormData)
  const previousServerDataRef = useRef(settingsData?.data)
  const isDirtyRef = useRef(false) // true dès que l'utilisateur modifie le formulaire principal
  const [rgpdConsents, setRgpdConsents] = useState(() => defaultRgpdConsents)

  // Ne synchroniser formulaire ← serveur que lorsque le formulaire n'est pas "dirty"
  // (évite d'écraser les modifications non enregistrées lors d'un refetch)
  useEffect(() => {
    if (isDirtyRef.current) return
    if (!settingsData?.data || previousServerDataRef.current === settingsData.data) return
    previousServerDataRef.current = settingsData.data
    startTransition(() => {
      setFormData(serverFormData)
    })
  }, [settingsData?.data, serverFormData])

  useEffect(() => {
    if (rgpdData?.data) {
      // Sync state from API (derived from server data) — disable: hydratation formulaire RGPD
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRgpdConsents({
        ...defaultRgpdConsents,
        ...rgpdData.data,
        cgu: true,
        privacy: true,
      })
    }
  }, [rgpdData?.data, defaultRgpdConsents])

  const updateMutation = useMutation({
    mutationFn: userApi.updateSettings,
    onMutate: async (newSettings) => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['user-settings'] })
      
      // Snapshot des valeurs précédentes
      const previousSettings = queryClient.getQueryData(['user-settings'])
      
      // CRITIQUE : Mise à jour optimiste IMMÉDIATE pour feedback instantané
      queryClient.setQueryData(['user-settings'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: { ...oldData.data, ...newSettings }
        }
      })
      
      // Mettre à jour aussi le formData local immédiatement
      setFormData(prev => ({ ...prev, ...newSettings }))
      
      return { previousSettings }
    },
    onSuccess: (response) => {
      if (response.success) {
        isDirtyRef.current = false
        toast.success('Paramètres mis à jour', { duration: 2000 })
        // Invalider pour synchroniser avec le backend
        queryClient.invalidateQueries({ queryKey: ['user-settings'], refetchType: 'active' })
        queryClient.invalidateQueries({ queryKey: ['matching'], refetchType: 'active', exact: false })
      }
    },
    onError: (error, variables, context) => {
      if (context?.previousSettings) {
        queryClient.setQueryData(['user-settings'], context.previousSettings)
        setFormData(serverFormData)
        isDirtyRef.current = false
      }
      toast.error(error.response?.data?.error || 'Erreur lors de la mise à jour')
    },
  })
  const updateRgpdMutation = useMutation({
    mutationFn: userApi.updateRgpdConsents,
    onSuccess: () => {
      toast.success('Préférences RGPD mises à jour', { duration: 2000 })
      queryClient.invalidateQueries({ queryKey: ['user-rgpd-consents'], refetchType: 'active' })
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la mise à jour RGPD')
    },
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    const payload = {
      ...formData,
      max_distance: parseInt(formData.max_distance, 10) || defaultFormData.max_distance,
      age_range_min: Number.isFinite(Number(formData.age_range_min))
        ? Number(formData.age_range_min)
        : defaultFormData.age_range_min,
      age_range_max: Number.isFinite(Number(formData.age_range_max))
        ? Number(formData.age_range_max)
        : defaultFormData.age_range_max,
    }
    updateMutation.mutate(payload)
  }

  const deleteAccountMutation = useMutation({
    mutationFn: (payload) => userApi.deleteAccount(payload),
    onSuccess: () => {
      toast.success('Compte supprimé')
      logout()
      window.location.href = '/login'
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la désactivation du compte')
    },
  })

  const handleDeleteAccount = () => {
    if (window.confirm('Êtes-Tu sûr de vouloir supprimer définitivement Ton compte ? Cette action est irréversible.')) {
      deleteAccountMutation.mutate({ confirm: 'DELETE_MY_ACCOUNT' })
    }
  }

  const handleExportData = async () => {
    try {
      const blob = await userApi.exportData()
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      const dateStamp = new Date().toISOString().split('T')[0]
      link.href = url
      link.download = `inwoof-export-${dateStamp}.json`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
      toast.success('Export prêt', { duration: 2000 })
    } catch (error) {
      toast.error(error.response?.data?.error || 'Erreur lors de l\'export des données')
    }
  }

  // État pour le changement de mot de passe
  const [passwordData, setPasswordData] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  })
  const [showPasswordSection, setShowPasswordSection] = useState(false)
  const [showCurrentPassword, setShowCurrentPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const changePasswordMutation = useMutation({
    mutationFn: authApi.changePassword,
    onSuccess: (response) => {
      if (response.success) {
        toast.success('Mot de passe modifié avec succès. Veuillez Tu reconnecter.', {
          duration: 3000, // 🔥 Maximum 3s
        })
        setPasswordData({
          current_password: '',
          new_password: '',
          confirm_password: '',
        })
        setShowPasswordSection(false)
        
        // CRITIQUE : Invalider toutes les queries et forcer une nouvelle authentification
        queryClient.clear() // Vider tout le cache
        queryClient.invalidateQueries() // Invalider toutes les queries
        
        // Forcer la déconnexion après un court délai pour permettre au toast de s'afficher
        setTimeout(() => {
          logout()
          window.location.href = '/login'
        }, 1500)
      } else {
        toast.error(response.error || 'Erreur lors de la modification du mot de passe')
      }
    },
    onError: (error) => {
      // HOTFIX 2025-12-11: Gérer l'erreur INVALID_CREDENTIALS avec message clair
      const errorCode = error.response?.data?.error_code
      const errorMessage = errorCode === 'INVALID_CREDENTIALS'
        ? 'Mot de passe actuel incorrect'
        : (error.response?.data?.error || 
           error.response?.data?.message || 
           error.message || 
           'Erreur lors de la modification du mot de passe')
      toast.error(errorMessage, {
        duration: 3000, // 🔥 Maximum 3s
      })
    },
  })

  const handleChangePassword = (e) => {
    e.preventDefault()
  
  // Guard anti double-submit
  if (changePasswordMutation.isPending) {
    return
  }
    
    // 🔥 BUG 3 FIX : Vérifier que le mot de passe actuel est fourni
    if (!passwordData.current_password || passwordData.current_password.trim() === '') {
      toast.error('Le mot de passe actuel est requis')
      return
    }
    
    if (passwordData.new_password.length < 8) {
      toast.error('Le nouveau mot de passe doit contenir au moins 8 caractères')
      return
    }
    if (
      !/[A-Z]/.test(passwordData.new_password) ||
      !/[a-z]/.test(passwordData.new_password) ||
      !/[0-9]/.test(passwordData.new_password)
    ) {
      toast.error('Le nouveau mot de passe doit contenir au moins une majuscule, une minuscule et un chiffre')
      return
    }

    if (passwordData.new_password !== passwordData.confirm_password) {
      toast.error('Les mots de passe ne correspondent pas')
      return
    }

    // 🔥 BUG 3 FIX : S'assurer que les données sont bien formatées
    changePasswordMutation.mutate({
      current_password: passwordData.current_password.trim(),
      new_password: passwordData.new_password.trim(),
    })
  }

  return (
    <div className="settings-page">
      <div className="container">
        <h1>Paramètres</h1>
        {import.meta.env.DEV && (
          <p style={{ marginBottom: '1rem' }}>
            <Link to="/debug/notifications">Ouvrir Notifications Debug</Link>
          </p>
        )} 
        <p className="settings-subtitle">
          Gere tes preferences, tes notifications et tes droits RGPD en toute transparence.
        </p>

        <div className="card">
          <form onSubmit={handleSubmit} className="settings-form">
            <h2>Notifications</h2>
            <label className="switch-label">
              <input
                type="checkbox"
                checked={formData.notifications_enabled}
                onChange={(e) => {
                  isDirtyRef.current = true
                  setFormData({ ...formData, notifications_enabled: e.target.checked })
                }}
              />
              <span>Activer les notifications</span>
            </label>

            {/* Push Notifications Natives */}
            {isSupported && (
              <div className="push-notifications-section">
                <label className="switch-label">
                  <input
                    type="checkbox"
                    checked={isSubscribed}
                    onChange={async (e) => {
                      if (e.target.checked) {
                        await subscribe()
                      } else {
                        await unsubscribe()
                      }
                    }}
                    disabled={isPushLoading}
                  />
                  <span>
                    Notifications push natives
                    <small className="setting-description">
                      Recevez des alertes même quand l'app est fermée
                    </small>
                  </span>
                </label>
                {!isSubscribed && (
                  <p className="setting-hint">
                    Activez pour recevoir des notifications contextuelles (balades prévues, proximité, feedback)
                  </p>
                )}
              </div>
            )}

            <h2>Localisation</h2>
            <label className="switch-label">
              <input
                type="checkbox"
                checked={formData.location_services_enabled}
                onChange={(e) => {
                  isDirtyRef.current = true
                  setFormData({ ...formData, location_services_enabled: e.target.checked })
                }}
              />
              <span>Activer les services de localisation</span>
            </label>

            <div className="form-group">
              <label>Distance maximale (km)</label>
              <input
                type="number"
                value={formData.max_distance}
                onChange={(e) => {
                  isDirtyRef.current = true
                  const v = parseInt(e.target.value, 10)
                  setFormData({ ...formData, max_distance: Number.isNaN(v) ? defaultFormData.max_distance : v })
                }}
                min="1"
                max="100"
              />
            </div>

            <h2>Matching</h2>
            <label className="switch-label">
              <input
                type="checkbox"
                checked={formData.auto_match_enabled}
                onChange={(e) => {
                  isDirtyRef.current = true
                  setFormData({ ...formData, auto_match_enabled: e.target.checked })
                }}
              />
              <span>Matching automatique</span>
            </label>

            <div className="form-row">
              <div className="form-group">
                <label>Âge minimum (ans)</label>
                <input
                  type="number"
                  value={formData.age_range_min}
                  onChange={(e) => {
                    isDirtyRef.current = true
                    const v = parseInt(e.target.value, 10)
                    setFormData({ ...formData, age_range_min: Number.isNaN(v) ? defaultFormData.age_range_min : v })
                  }}
                  min="0"
                />
              </div>
              <div className="form-group">
                <label>Âge maximum (ans)</label>
                <input
                  type="number"
                  value={formData.age_range_max}
                  onChange={(e) => {
                    isDirtyRef.current = true
                    const v = parseInt(e.target.value, 10)
                    setFormData({ ...formData, age_range_max: Number.isNaN(v) ? defaultFormData.age_range_max : v })
                  }}
                  min="0"
                />
              </div>
            </div>

            <h2>Apparence</h2>
            <label className="switch-label">
              <input
                type="checkbox"
                checked={formData.dark_mode_enabled}
                onChange={(e) => {
                  isDirtyRef.current = true
                  setFormData({ ...formData, dark_mode_enabled: e.target.checked })
                }}
              />
              <span>Mode sombre</span>
            </label>

            <div className="form-actions">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={updateMutation.isPending}
              >
                {updateMutation.isPending ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>

            <div className="password-section">
              <h2>Mot de passe</h2>
              {!showPasswordSection ? (
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setShowPasswordSection(true)}
                >
                  Modifier mon mot de passe
                </button>
              ) : (
                <div className="password-form">
                  <div className="form-group">
                    <label>Mot de passe actuel</label>
                    <div className="password-field">
                      <input
                        type={showCurrentPassword ? 'text' : 'password'}
                        value={passwordData.current_password}
                        onChange={(e) => setPasswordData({ ...passwordData, current_password: e.target.value })}
                        required
                        disabled={changePasswordMutation.isPending}
                      />
                      <button
                        type="button"
                        className="password-toggle"
                        onClick={() => setShowCurrentPassword((prev) => !prev)}
                        aria-label={showCurrentPassword ? 'Masquer le mot de passe actuel' : 'Afficher le mot de passe actuel'}
                      >
                        {showCurrentPassword ? 'Masquer' : 'Afficher'}
                      </button>
                    </div>
                  </div>
                  <div className="form-group">
                    <label>Nouveau mot de passe</label>
                    <div className="password-field">
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        value={passwordData.new_password}
                        onChange={(e) => setPasswordData({ ...passwordData, new_password: e.target.value })}
                        required
                        minLength={8}
                        disabled={changePasswordMutation.isPending}
                        placeholder="Minimum 8 caractères"
                      />
                      <button
                        type="button"
                        className="password-toggle"
                        onClick={() => setShowNewPassword((prev) => !prev)}
                        aria-label={showNewPassword ? 'Masquer le nouveau mot de passe' : 'Afficher le nouveau mot de passe'}
                      >
                        {showNewPassword ? 'Masquer' : 'Afficher'}
                      </button>
                    </div>
                  </div>
                  <div className="form-group">
                    <label>Confirmer le nouveau mot de passe</label>
                    <div className="password-field">
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        value={passwordData.confirm_password}
                        onChange={(e) => setPasswordData({ ...passwordData, confirm_password: e.target.value })}
                        required
                        minLength={8}
                        disabled={changePasswordMutation.isPending}
                      />
                      <button
                        type="button"
                        className="password-toggle"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={showConfirmPassword ? 'Masquer la confirmation du mot de passe' : 'Afficher la confirmation du mot de passe'}
                      >
                        {showConfirmPassword ? 'Masquer' : 'Afficher'}
                      </button>
                    </div>
                  </div>
                  <div className="form-actions">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleChangePassword}
                      disabled={changePasswordMutation.isPending}
                    >
                      {changePasswordMutation.isPending ? 'Modification...' : 'Modifier le mot de passe'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => {
                        setShowPasswordSection(false)
                        setPasswordData({
                          current_password: '',
                          new_password: '',
                          confirm_password: '',
                        })
                      }}
                      disabled={changePasswordMutation.isPending}
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="legal-section">
              <h2>Informations légales</h2>
              <div className="legal-links">
                <Link to="/legal/cgu" className="legal-link">Conditions Générales d'Utilisation</Link>
                <Link to="/legal/privacy" className="legal-link">Politique de Confidentialité</Link>
                <Link to="/legal/mentions" className="legal-link">Mentions Légales</Link>
                <Link to="/legal/moderation" className="legal-link">Politique de Modération</Link>
                <Link to="/legal/animal-rules" className="legal-link">Règles Animales & Bonnes Pratiques</Link>
              </div>
            </div>

            <div className="rgpd-section">
              <h2>Données & RGPD</h2>
              <p className="rgpd-description">
                Gere tes consentements et telecharge tes donnees personnelles. Tu peux modifier ces
                préférences à tout moment.
              </p>
              <p className="rgpd-meta">
                Tes consentements sont enregistres dans ton compte et restent modifiables a tout moment.
              </p>

              <div className="rgpd-consents">
                <label className="switch-label">
                  <input type="checkbox" checked={rgpdConsents.cgu && rgpdConsents.privacy} disabled />
                  <span>
                    Traitement des données nécessaires au service
                    <small className="setting-description">Obligatoire - Nécessaire pour utiliser INWOOF</small>
                  </span>
                </label>

                <label className="switch-label">
                  <input
                    type="checkbox"
                    checked={rgpdConsents.location}
                    onChange={(e) => setRgpdConsents({ ...rgpdConsents, location: e.target.checked })}
                  />
                  <span>
                    Partage de localisation pour le matching
                    <small className="setting-description">Optionnel - Pour trouver des profils près de chez Tu</small>
                  </span>
                </label>

                <label className="switch-label">
                  <input
                    type="checkbox"
                    checked={rgpdConsents.breeding}
                    onChange={(e) => setRgpdConsents({ ...rgpdConsents, breeding: e.target.checked })}
                  />
                  <span>
                    Contact pour la reproduction
                    <small className="setting-description">Optionnel - Si Tu souhaitez recevoir ce type de demandes</small>
                  </span>
                </label>

                <label className="switch-label">
                  <input
                    type="checkbox"
                    checked={rgpdConsents.messaging}
                    onChange={(e) => setRgpdConsents({ ...rgpdConsents, messaging: e.target.checked })}
                  />
                  <span>
                    Messages de la plateforme
                    <small className="setting-description">Optionnel - Notifications importantes et infos produit</small>
                  </span>
                </label>
              </div>

              <div className="rgpd-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => updateRgpdMutation.mutate({ ...rgpdConsents, cgu: true, privacy: true })}
                  disabled={updateRgpdMutation.isPending}
                >
                  {updateRgpdMutation.isPending ? 'Enregistrement...' : 'Enregistrer mes préférences RGPD'}
                </button>
                <button type="button" className="btn btn-outline" onClick={handleExportData}>
                  Exporter mes données
                </button>
                <small className="rgpd-export-hint">
                  Export JSON lisible, prêt à archiver ou partager.
                </small>
                <Link to="/legal/privacy" className="legal-link">
                  Consulter la Politique de Confidentialité
                </Link>
              </div>
            </div>

            <div className="danger-zone">
              <h2>Zone sensible</h2>
              <p>Supprimez Ton compte et Tes données personnelles (droit à l'oubli).</p>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleDeleteAccount}
                disabled={deleteAccountMutation.isPending}
              >
                {deleteAccountMutation.isPending ? 'Traitement...' : 'Désactiver mon compte'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}


