import { Link } from 'react-router-dom'
import './TrustInline.scss'

/**
 * Réassurance courte : signaux de confiance + lien modération.
 */
export default function TrustInline() {
  return (
    <section className="trust-inline" aria-label="Confiance et sécurité">
      <ul className="trust-inline__list">
        <li>Rencontres entre maîtres et chiens, ancrées dans ton territoire</li>
        <li>Signalement et modération intégrés à l&apos;app</li>
        <li>Visibilité et données : tu restes aux commandes</li>
      </ul>
      <Link to="/legal/moderation" className="trust-inline__link">
        Comment on protège la communauté
      </Link>
    </section>
  )
}
