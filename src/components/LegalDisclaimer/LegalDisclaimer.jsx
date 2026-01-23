import { useState, useEffect } from 'react'
import './LegalDisclaimer.scss'

export default function LegalDisclaimer({ type = 'general', onDismiss, expireDays }) {
  // expireDays : optionnel, si défini le disclaimer réapparaît après X jours
  const storageKey = `disclaimer_${type}`

  // Fonction pour récupérer l'état depuis localStorage
  const getInitialVisibility = () => {
    const stored = localStorage.getItem(storageKey)
    if (!stored) return true // jamais fermé → visible

    try {
      const data = JSON.parse(stored)
      if (data.hiddenAt && expireDays) {
        const diffDays = (Date.now() - data.hiddenAt) / (1000 * 60 * 60 * 24)
        return diffDays >= expireDays // si dépassé → réapparaît
      }
      return !data.hidden
    } catch {
      return true
    }
  }

  const [isVisible, setIsVisible] = useState(getInitialVisibility)

  // Mettre à jour localStorage quand l'état change
  useEffect(() => {
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        hidden: !isVisible,
        hiddenAt: !isVisible ? Date.now() : null
      })
    )
  }, [isVisible, storageKey])

  if (!isVisible) return null

  const disclaimers = {
    matching: {
      title: '⚠️ Avertissement - Matching et Rencontres',
      content: (
        <>
          <p>
            <strong>CaniMeet n'organise pas les rencontres entre animaux.</strong> La plateforme agit uniquement 
            comme intermédiaire technique pour la mise en relation.
          </p>
          <p>
            <strong>Vous êtes seul responsable :</strong>
          </p>
          <ul>
            <li>De la supervision de toutes les rencontres entre animaux</li>
            <li>De la santé et de la sécurité de votre animal</li>
            <li>Des dommages causés par votre animal (blessures, morsures, etc.)</li>
            <li>De vérifier l'état de santé et les vaccinations de l'autre animal avant toute rencontre</li>
            <li>De souscrire une assurance responsabilité civile adaptée</li>
          </ul>
          <p>
            <strong>CaniMeet décline toute responsabilité</strong> concernant les incidents, blessures, 
            dommages ou litiges survenus lors de rencontres organisées via la plateforme.
          </p>
        </>
      )
    },
    breeding: {
      title: '⚠️ Avertissement - Saillies et Reproduction',
      content: (
        <>
          <p>
            <strong>CaniMeet n'est pas un service vétérinaire.</strong> Les informations concernant la reproduction 
            sont à titre informatif uniquement.
          </p>
          <p>
            <strong>Avant toute saillie, vous devez :</strong>
          </p>
          <ul>
            <li>Consulter un vétérinaire pour vérifier l'état de santé des animaux</li>
            <li>Vérifier les antécédents génétiques et médicaux</li>
            <li>Établir un accord écrit concernant les modalités (prix, garde des petits, etc.)</li>
            <li>Respecter les réglementations locales sur l'élevage</li>
          </ul>
          <p>
            <strong>CaniMeet décline toute responsabilité</strong> concernant la santé des animaux, des portées, 
            les accords financiers, les litiges entre propriétaires, et les conséquences médicales ou légales des saillies.
          </p>
        </>
      )
    },
    chat: {
      title: '⚠️ Avertissement - Messagerie',
      content: (
        <>
          <p>
            La messagerie CaniMeet est destinée à la communication entre utilisateurs dans le cadre de la plateforme.
          </p>
          <p>
            <strong>Interdictions strictes :</strong>
          </p>
          <ul>
            <li>Spam, publicités non sollicitées ou contenus commerciaux</li>
            <li>Harcèlement, menaces ou intimidation</li>
            <li>Partage d'informations personnelles sensibles</li>
            <li>Organisation d'activités frauduleuses</li>
          </ul>
          <p>
            <strong>CaniMeet se réserve le droit</strong> de modérer les conversations et de suspendre ou bannir 
            les utilisateurs violant ces règles.
          </p>
        </>
      )
    },
    general: {
      title: '⚠️ Avertissement Important',
      content: (
        <>
          <p>
            <strong>CaniMeet est une plateforme de mise en relation.</strong> Nous ne garantissons pas la qualité, 
            la sécurité ou la légalité des rencontres, saillies ou activités organisées entre utilisateurs.
          </p>
          <p>
            <strong>Vous êtes responsable</strong> de toutes les activités effectuées via la plateforme. 
            Consultez nos <a href="/legal/cgu" target="_blank">CGU</a> et notre{' '}
            <a href="/legal/animal-rules" target="_blank">Politique de Modération</a> pour plus d'informations.
          </p>
        </>
      )
    }
  }

  const disclaimer = disclaimers[type] || disclaimers.general

  const handleDismiss = () => {
    setIsVisible(false)
    if (onDismiss) onDismiss()
  }

  return (
    <div className="legal-disclaimer">
      <div className="disclaimer-header">
        <h3>{disclaimer.title}</h3>
        <button 
          className="disclaimer-close" 
          onClick={handleDismiss}
          aria-label="Fermer l'avertissement"
        >
          ×
        </button>
      </div>
      <div className="disclaimer-content">
        {disclaimer.content}
      </div>
      <div className="disclaimer-footer">
        <a href="/legal/cgu" target="_blank" className="disclaimer-link">
          Voir les CGU complètes
        </a>
        <a href="/legal/animal-rules" target="_blank" className="disclaimer-link">
          Règles animales
        </a>
      </div>
    </div>
  )
}
