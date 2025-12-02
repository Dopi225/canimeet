import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { userApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import toast from 'react-hot-toast'
import './Settings.scss'

export default function Settings() {
  const queryClient = useQueryClient()
  const { logout } = useAuthStore()
  const [formData, setFormData] = useState({
    notifications_enabled: true,
    location_services_enabled: true,
    dark_mode_enabled: false,
    auto_match_enabled: true,
    max_distance: 50,
    age_range_min: 0,
    age_range_max: 20,
  })

  const { data: settingsData } = useQuery({
    queryKey: ['settings'],
    queryFn: () => userApi.getSettings(),
  })

  useEffect(() => {
    if (settingsData?.data) {
      setFormData(settingsData.data)
    }
  }, [settingsData])

  const updateMutation = useMutation({
    mutationFn: userApi.updateSettings,
    onSuccess: (response) => {
      if (response.success) {
        toast.success('Paramètres mis à jour')
        queryClient.invalidateQueries({ queryKey: ['settings'] })
      }
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la mise à jour')
    },
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    updateMutation.mutate(formData)
  }

  const deleteAccountMutation = useMutation({
    mutationFn: () => userApi.deleteAccount(),
    onSuccess: () => {
      toast.success('Compte désactivé')
      logout()
      window.location.href = '/login'
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la désactivation du compte')
    },
  })

  const handleDeleteAccount = () => {
    if (window.confirm('Êtes-vous sûr de vouloir désactiver votre compte ? Cette action est réversible uniquement par un administrateur.')) {
      deleteAccountMutation.mutate()
    }
  }

  return (
    <div className="settings-page">
      <div className="container">
        <h1>Paramètres</h1>

        <div className="card">
          <form onSubmit={handleSubmit} className="settings-form">
            <h2>Notifications</h2>
            <label className="switch-label">
              <input
                type="checkbox"
                checked={formData.notifications_enabled}
                onChange={(e) => setFormData({ ...formData, notifications_enabled: e.target.checked })}
              />
              <span>Activer les notifications</span>
            </label>

            <h2>Localisation</h2>
            <label className="switch-label">
              <input
                type="checkbox"
                checked={formData.location_services_enabled}
                onChange={(e) => setFormData({ ...formData, location_services_enabled: e.target.checked })}
              />
              <span>Activer les services de localisation</span>
            </label>

            <div className="form-group">
              <label>Distance maximale (km)</label>
              <input
                type="number"
                value={formData.max_distance}
                onChange={(e) => setFormData({ ...formData, max_distance: parseInt(e.target.value) })}
                min="1"
                max="100"
              />
            </div>

            <h2>Matching</h2>
            <label className="switch-label">
              <input
                type="checkbox"
                checked={formData.auto_match_enabled}
                onChange={(e) => setFormData({ ...formData, auto_match_enabled: e.target.checked })}
              />
              <span>Matching automatique</span>
            </label>

            <div className="form-row">
              <div className="form-group">
                <label>Âge minimum</label>
                <input
                  type="number"
                  value={formData.age_range_min}
                  onChange={(e) => setFormData({ ...formData, age_range_min: parseInt(e.target.value) })}
                  min="0"
                />
              </div>
              <div className="form-group">
                <label>Âge maximum</label>
                <input
                  type="number"
                  value={formData.age_range_max}
                  onChange={(e) => setFormData({ ...formData, age_range_max: parseInt(e.target.value) })}
                  min="0"
                />
              </div>
            </div>

            <h2>Apparence</h2>
            <label className="switch-label">
              <input
                type="checkbox"
                checked={formData.dark_mode_enabled}
                onChange={(e) => setFormData({ ...formData, dark_mode_enabled: e.target.checked })}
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

            <div className="danger-zone">
              <h2>Zone sensible</h2>
              <p>Vous pouvez désactiver votre compte. Vos données resteront disponibles pour la modération.</p>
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

