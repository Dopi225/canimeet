import { Link } from 'react-router-dom'
import './LocalHubHeader.scss'

/**
 * En-tête du hub : titre contextuel (ville / quartier) + lien zone.
 * La marque reste dans le logo topbar — pas de doublon « Inwoof » en h1.
 */
export default function LocalHubHeader({ cityLabel, hasLocation }) {
  const headline =
    hasLocation && cityLabel
      ? `À ${cityLabel}`
      : 'Près de chez toi'

  const subtitle = hasLocation && cityLabel
    ? 'Matching, balades et sorties locales : tout reste centré sur ta zone et tes chiens'
    : 'Indique ta ville et ton rayon pour le matching, les balades et les sorties près de chez toi'

  return (
    <header className="local-hub-header" role="banner">
      <p className="local-hub-header__kicker">Accueil</p>
      <div className="local-hub-header__top">
        <h1 className="local-hub-header__title">{headline}</h1>
        <Link
          to="/location"
          className="local-hub-header__location-link"
          aria-label={hasLocation ? 'Ajuster ma zone' : 'Activer ma localisation'}
        >
          {hasLocation ? 'Ajuster la zone' : 'Activer la zone'}
        </Link>
      </div>
      <p className="local-hub-header__subtitle">{subtitle}</p>
    </header>
  )
}
