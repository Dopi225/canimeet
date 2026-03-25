import { Link } from 'react-router-dom'
import './ProfileCompletionMeter.scss'

/**
 * Progression du profil (chien + zone) — même logique que FirstStepsBanner, version hub.
 */
export default function ProfileCompletionMeter({ hasPet, hasLocation }) {
  const steps = [
    { done: hasPet, label: 'Ajouter un chien', to: '/pets/new' },
    { done: hasLocation, label: 'Activer la zone', to: '/location' },
  ]
  const doneCount = steps.filter((s) => s.done).length
  const pct = Math.round((doneCount / steps.length) * 100)

  if (pct >= 100) {
    return (
      <section className="profile-completion profile-completion--complete" aria-label="Profil prêt">
        <p className="profile-completion__title">Profil prêt</p>
        <p className="profile-completion__hint">
          Passe à la découverte ou aux sorties : tout est prêt pour matcher et organiser des balades.
        </p>
      </section>
    )
  }

  return (
    <section className="profile-completion" aria-label="Compléter ton profil">
      <div className="profile-completion__head">
        <span className="profile-completion__title">Complète ton profil</span>
        <span className="profile-completion__pct">{pct}%</span>
      </div>
      <div className="profile-completion__bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="profile-completion__fill" style={{ width: `${pct}%` }} />
      </div>
      <ul className="profile-completion__steps">
        {steps.map((s) => (
          <li key={s.to}>
            {s.done ? (
              <span className="profile-completion__step profile-completion__step--done">{s.label} — fait</span>
            ) : (
              <Link to={s.to} className="profile-completion__step profile-completion__step--todo">
                {s.label}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
