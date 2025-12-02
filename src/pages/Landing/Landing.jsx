import { Link } from 'react-router-dom'
import './Landing.scss'

export default function Landing() {
  return (
    <div className="landing-page">
      <header className="landing-header">
        <div className="landing-header-inner container">
          <div className="landing-logo">
            <span className="logo-icon">🐾</span>
            <span className="logo-text">MattingMatch</span>
          </div>
          <nav className="landing-nav">
            <Link to="/login" className="nav-link">
              Se connecter
            </Link>
            <Link to="/register" className="btn btn-primary btn-sm">
              Créer un compte
            </Link>
          </nav>
        </div>
      </header>

      <main className="landing-main">
        <section className="hero-section">
          <div className="container hero-grid">
            <div className="hero-content">
              <h1>
                Faites se rencontrer
                <br />
                les <span className="highlight">meilleurs amis</span> de vos animaux
              </h1>
              <p className="hero-subtitle">
                MattingMatch vous aide à trouver des partenaires compatibles, des amis de promenade
                et des activités près de chez vous, dans un environnement sécurisé et bienveillant.
              </p>
              <div className="hero-actions">
                <Link to="/register" className="btn btn-primary btn-lg">
                  Commencer gratuitement
                </Link>
                <Link to="/login" className="btn btn-outline btn-lg">
                  J&apos;ai déjà un compte
                </Link>
              </div>
              <p className="hero-meta">
                ✅ 100% gratuit pour commencer · ⏱️ Inscription en moins de 2 minutes
              </p>
            </div>

            <div className="hero-visual">
              <div className="hero-card">
                <div className="hero-card-header">
                  <span className="pill">Nouveau</span>
                  <span className="small-text">Matching intelligent</span>
                </div>
                <div className="hero-pets">
                  <div className="pet-avatar pet-avatar-main">🐶</div>
                  <div className="pet-avatar pet-avatar-match">🐱</div>
                  <div className="match-badge">+92% de compatibilité</div>
                </div>
                <p className="hero-card-text">
                  Créez le profil de votre animal, indiquez ses préférences et découvrez en un clin
                  d&apos;œil des profils compatibles près de chez vous.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="features-section">
          <div className="container">
            <h2>Pourquoi utiliser MattingMatch ?</h2>
            <p className="section-subtitle">
              Une expérience pensée pour les propriétaires d&apos;animaux, simple et rassurante.
            </p>
            <div className="features-grid">
              <div className="feature-card">
                <div className="feature-icon">💕</div>
                <h3>Matching pour animaux</h3>
                <p>
                  Trouvez des partenaires compatibles selon le caractère, la taille, l&apos;âge et
                  les préférences de votre compagnon.
                </p>
              </div>
              <div className="feature-card">
                <div className="feature-icon">📍</div>
                <h3>Activités près de chez vous</h3>
                <p>
                  Organisez des promenades, des rencontres au parc ou des activités avec d&apos;autres
                  propriétaires passionnés.
                </p>
              </div>
              <div className="feature-card">
                <div className="feature-icon">🛡️</div>
                <h3>Confiance & sécurité</h3>
                <p>
                  Profils vérifiés, messagerie intégrée et paramètres de confidentialité pour garder
                  le contrôle.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="cta-section">
          <div className="container cta-inner">
            <div>
              <h2>Prêt à faire de belles rencontres pour votre animal ?</h2>
              <p>
                Créez votre compte en quelques clics et commencez à matcher dès maintenant avec des
                profils de qualité.
              </p>
            </div>
            <div className="cta-actions">
              <Link to="/register" className="btn btn-primary btn-lg">
                Créer mon compte
              </Link>
              <Link to="/login" className="btn btn-outline btn-lg">
                Se connecter
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="container footer-inner">
          <div className="footer-links">
            <Link to="/legal/cgu">CGU</Link>
            <Link to="/legal/privacy">Confidentialité</Link>
            <Link to="/legal/mentions">Mentions légales</Link>
            <Link to="/legal/moderation">Modération</Link>
            <Link to="/legal/animal-rules">Règles animales</Link>
          </div>
          <span>&copy; {new Date().getFullYear()} MattingMatch. Tous droits réservés.</span>
          <span className="footer-note">Conçu avec amour pour les animaux et leurs humains 🐾</span>
          <span className="footer-note">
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
        </div>
      </footer>
    </div>
  )
}


