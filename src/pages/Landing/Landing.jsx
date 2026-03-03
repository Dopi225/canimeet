import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import logo from '@/assets/logo.png'
import ScrollToTop from '@/components/ScrollToTop/ScrollToTop'
import { clearAllDataOnLogout } from '@/lib/clearStorageOnLogout'
import './Landing.scss'

const SLOGAN = 'Des chiens qui se rencontrent, des balades qui commencent'

export default function Landing() {
  const queryClient = useQueryClient()

  useEffect(() => {
    clearAllDataOnLogout(queryClient)
  }, [queryClient])

  return (
    <div className="landing-page">
      <ScrollToTop />
      <header className="landing-header">
        <div className="landing-header-inner container">
          <Link to="/" className="landing-logo" aria-label="INWOOF">
            <img src={logo} alt="INWOOF" className="landing-logo-image" />
          </Link>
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
        {/* Hero Section */}
        <section className="hero-section">
          <div className="hero-background">
            <div className="hero-gradient"></div>
            <div className="hero-pattern"></div>
            <div className="hero-shapes">
              <div className="shape shape-1"></div>
              <div className="shape shape-2"></div>
              <div className="shape shape-3"></div>
            </div>
          </div>
          <div className="container hero-grid">
            <div className="hero-content">
              <div className="hero-badge">
                <span className="badge-icon">🐾</span>
                <span>Là où les chiens se rencontrent et les balades commencent</span>
              </div>
              <h1 className="hero-title">
                Des chiens qui se rencontrent,
                <br />
                des <span className="highlight">balades</span> qui commencent
              </h1>
              <p className="hero-subtitle">
                <strong>INWOOF</strong> réunit les maîtres et leurs chiens : trouvez des profils compatibles près de chez vous,
                matchez, discutez et lancez vos premières balades ensemble.
              </p>
              <div className="hero-stats">
                <div className="stat-item">
                  <span className="stat-number">🐶</span>
                  <span className="stat-label">Rencontres</span>
                </div>
                <div className="stat-item">
                  <span className="stat-number">🚶</span>
                  <span className="stat-label">Balades</span>
                </div>
                <div className="stat-item">
                  <span className="stat-number">💕</span>
                  <span className="stat-label">Matchs</span>
                </div>
                <div className="stat-item">
                  <span className="stat-number">📍</span>
                  <span className="stat-label">Près de chez vous</span>
                </div>
              </div>
              <div className="hero-actions">
                <Link to="/register" className="btn btn-primary btn-lg hero-cta-primary">
                  <span>Commencer une balade</span>
                  <span className="btn-sparkle">🐾</span>
                </Link>
                <Link to="/login" className="btn btn-outline btn-lg">
                  J&apos;ai déjà un compte
                </Link>
              </div>
              <p className="hero-meta">
                ✅ Gratuit · ⏱️ Inscription en 2 min · 🛡️ Sécurisé · 📱 App installable
              </p>
            </div>

            <div className="hero-visual">
              <div className="hero-card">
                <div className="hero-card-header">
                  <span className="pill">Nouveau</span>
                  <span className="small-text">Rencontres & balades</span>
                </div>
                <div className="hero-pets">
                  <div className="pet-avatar pet-avatar-main">🐶</div>
                  <div className="heart-icon">💕</div>
                  <div className="pet-avatar pet-avatar-match">🐶</div>
                  <div className="match-badge">Match → Balade</div>
                </div>
                <p className="hero-card-text">
                  Créez le profil de votre chien, découvrez des chiens compatibles à proximité,
                  matchez et organisez votre première balade ensemble.
                </p>
                <div className="hero-card-features">
                  <span className="feature-tag">🐶 Rencontres</span>
                  <span className="feature-tag">🚶 Balades</span>
                  <span className="feature-tag">📍 Proximité</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Social Proof Section */}
        <section className="social-proof-section">
          <div className="container">
            <div className="section-header">
              <h2 className="section-title">Rencontres et balades, pour de vrai</h2>
              <p className="section-subtitle">
                {SLOGAN} — une app pensée pour que vos chiens se retrouvent et que les promenades démarrent.
              </p>
            </div>
            <div className="social-proof-grid">
              <div className="proof-item">
                <div className="proof-number">🐶</div>
                <div className="proof-label">Chiens qui se rencontrent</div>
              </div>
              <div className="proof-item">
                <div className="proof-number">🚶</div>
                <div className="proof-label">Balades qui commencent</div>
              </div>
              <div className="proof-item">
                <div className="proof-number">📍</div>
                <div className="proof-label">Proximité</div>
              </div>
              <div className="proof-item">
                <div className="proof-number">💚</div>
                <div className="proof-label">Bienveillance</div>
              </div>
            </div>
          </div>
        </section>

        {/* Features Preview Section */}
        <section className="features-preview-section">
          <div className="container">
            <div className="section-header">
              <h2 className="section-title">Des rencontres aux balades</h2>
              <p className="section-subtitle">
                Tout pour que les chiens se rencontrent et que les balades commencent : matching, activités et chat.
              </p>
            </div>
            <div className="features-preview-grid">
              <div className="feature-preview-card">
                <div className="feature-preview-icon">🐶</div>
                <h3>Chiens qui se rencontrent</h3>
                <p>Matchez avec des profils compatibles près de chez vous. Les rencontres se font en toute simplicité.</p>
              </div>
              <div className="feature-preview-card">
                <div className="feature-preview-icon">🚶</div>
                <h3>Balades qui commencent</h3>
                <p>Proposez ou rejoignez des balades, activités et promenades avec d&apos;autres maîtres.</p>
              </div>
              <div className="feature-preview-card">
                <div className="feature-preview-icon">💬</div>
                <h3>Discutez puis marchez</h3>
                <p>Échangez avec vos matchs et convenez du lieu et du moment de votre première balade.</p>
              </div>
            </div>
            <div className="features-cta">
              <Link to="/features" className="btn btn-outline btn-lg">
                Découvrir toutes les fonctionnalités →
              </Link>
            </div>
          </div>
        </section>

        {/* How It Works Section */}
        <section className="how-it-works-section">
          <div className="container">
            <div className="section-header">
              <h2 className="section-title">De la rencontre à la balade</h2>
              <p className="section-subtitle">
                En 3 étapes : créez le profil de votre chien, matchez, puis lancez vos balades.
              </p>
            </div>
            <div className="steps-grid">
              <div className="step-card step-1">
                <div className="step-number">1</div>
                <div className="step-icon">🐶</div>
                <h3>Profil de votre chien</h3>
                <p>
                  Photos, caractère, préférences et localisation. En 2 minutes, votre chien est prêt à rencontrer d&apos;autres chiens.
                </p>
                <div className="step-time">⏱️ 2 minutes</div>
              </div>
              <div className="step-card step-2">
                <div className="step-number">2</div>
                <div className="step-icon">💕</div>
                <h3>Rencontres</h3>
                <p>
                  Parcourez les profils à proximité, likez et recevez des matchs. Les chiens qui se rencontrent, c&apos;est ici.
                </p>
                <div className="step-time">⚡ Instantané</div>
              </div>
              <div className="step-card step-3">
                <div className="step-number">3</div>
                <div className="step-icon">🚶</div>
                <h3>Balades qui commencent</h3>
                <p>
                  Discutez avec vos matchs, organisez une balade ou une activité. Les balades commencent quand vous voulez.
                </p>
                <div className="step-time">🎯 À vous de jouer</div>
              </div>
            </div>
          </div>
        </section>


        {/* What INWOOF is NOT Section */}
        <section className="transparency-section">
          <div className="container">
            <div className="section-header">
              <h2 className="section-title">Ce que INWOOF n&apos;est PAS</h2>
              <p className="section-subtitle">
                Transparence : nous sommes là pour les rencontres et les balades, rien d&apos;autre.
              </p>
            </div>
            <div className="transparency-grid">
              <div className="transparency-card">
                <div className="transparency-icon">❌</div>
                <h3>Pas une marketplace</h3>
                <p>Pas de vente d&apos;animaux. Juste des chiens qui se rencontrent et des balades qui commencent.</p>
              </div>
              <div className="transparency-card">
                <div className="transparency-icon">❌</div>
                <h3>Pas un service vétérinaire</h3>
                <p>Consultez un vétérinaire pour la santé de votre animal. Nous, on fait les rencontres et les balades.</p>
              </div>
              <div className="transparency-card">
                <div className="transparency-icon">❌</div>
                <h3>Pas une assurance</h3>
                <p>Chaque propriétaire reste responsable. Nous mettons en relation pour que les balades puissent commencer.</p>
              </div>
              <div className="transparency-card">
                <div className="transparency-icon">❌</div>
                <h3>Pas une app massive</h3>
                <p>Qualité avant quantité : des rencontres et des balades proches de chez vous.</p>
              </div>
            </div>
          </div>
        </section>

        {/* Why INWOOF Exists Section */}
        <section className="why-section">
          <div className="container">
            <div className="section-header">
              <h2 className="section-title">Pourquoi INWOOF existe</h2>
              <p className="section-subtitle">
                {SLOGAN}
              </p>
            </div>
            <div className="why-content">
              <p>
                Nous avons créé INWOOF pour une idée simple : <strong>des chiens qui se rencontrent, des balades qui commencent</strong>.
                Il manquait un outil local et bienveillant pour que les maîtres trouvent des profils compatibles et lancent des promenades ensemble.
              </p>
              <p>
                Pas de promesses exagérées — juste une app qui aide à faire se rencontrer les chiens et à faire commencer les balades,
                avec <strong>simplicité, transparence et bienveillance</strong>.</p>
              <div className="why-cta">
                <Link to="/about" className="btn btn-outline">
                  En savoir plus sur le projet
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* CTA Section */}
        <section className="cta-section">
          <div className="cta-background">
            <div className="cta-gradient"></div>
            <div className="cta-pattern"></div>
          </div>
          <div className="container cta-inner">
            <div className="cta-content">
              <h2>Des chiens qui se rencontrent, des balades qui commencent</h2>
              <p>
                Rejoignez INWOOF : matchez avec des chiens près de chez vous et lancez votre première balade.
                Inscription gratuite en 2 minutes, sans engagement.
              </p>
              <div className="cta-features">
                <span className="cta-feature">✅ Rencontres</span>
                <span className="cta-feature">✅ Balades</span>
                <span className="cta-feature">✅ Gratuit</span>
                <span className="cta-feature">✅ Sans engagement</span>
              </div>
            </div>
            <div className="cta-actions">
              <Link to="/register" className="btn btn-primary btn-lg cta-primary">
                <span>Commencer — créer mon compte</span>
                <span className="btn-sparkle">🐾</span>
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
          <div className="footer-tagline">
            <em>{SLOGAN}</em>
          </div>
          <div className="footer-links">
            <Link to="/features">Fonctionnalités</Link>
            <Link to="/about">À propos</Link>
            <Link to="/contact">Contact</Link>
            <Link to="/legal/cgu">CGU</Link>
            <Link to="/legal/privacy">Confidentialité</Link>
            <Link to="/legal/privacy#cookies">Cookies</Link>
            <Link to="/legal/mentions">Mentions légales</Link>
            <Link to="/legal/moderation">Modération</Link>
            <Link to="/legal/animal-rules">Règles animales</Link>
          </div>
          <span>&copy; {new Date().getFullYear()} INWOOF. Tous droits réservés.</span>
          <span className="footer-note">Des chiens qui se rencontrent, des balades qui commencent 🐾</span>
          <span className="footer-note">
            Projet indépendant · <Link to="/about">En savoir plus</Link>
          </span>
        </div>
      </footer>
    </div>
  )
}
