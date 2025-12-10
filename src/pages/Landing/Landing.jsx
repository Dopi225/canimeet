import { Link } from 'react-router-dom'
import ScrollToTop from '@/components/ScrollToTop/ScrollToTop'
import './Landing.scss'

export default function Landing() {
  return (
    <div className="landing-page">
      <ScrollToTop />
      <header className="landing-header">
        <div className="landing-header-inner container">
          <Link to="/" className="landing-logo">
            <span className="logo-icon">🐾</span>
            <span className="logo-text">CaniMeet</span>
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
                <span className="badge-icon">🚀</span>
                <span>Communauté en construction - Lancement progressif</span>
              </div>
              <h1 className="hero-title">
                Faites se rencontrer
                <br />
                les <span className="highlight">meilleurs amis</span> de vos animaux
              </h1>
              <p className="hero-subtitle">
                <strong>CaniMeet</strong> est l'application ludique et fun pour rencontrer d'autres propriétaires d'animaux.
                <br />
                <strong>Saillies, promenades, rencontres sociales et chat</strong> - Tout au même endroit, en toute sécurité !
              </p>
              <div className="hero-stats">
                <div className="stat-item">
                  <span className="stat-number">💕</span>
                  <span className="stat-label">Matching intelligent</span>
                </div>
                <div className="stat-item">
                  <span className="stat-number">📍</span>
                  <span className="stat-label">Activités locales</span>
                </div>
                <div className="stat-item">
                  <span className="stat-number">💬</span>
                  <span className="stat-label">Chat sécurisé</span>
                </div>
                <div className="stat-item">
                  <span className="stat-number">🛡️</span>
                  <span className="stat-label">100% sécurisé</span>
                </div>
              </div>
              <div className="hero-actions">
                <Link to="/register" className="btn btn-primary btn-lg hero-cta-primary">
                  <span>Commencer gratuitement</span>
                  <span className="btn-sparkle">✨</span>
                </Link>
                <Link to="/login" className="btn btn-outline btn-lg">
                  J&apos;ai déjà un compte
                </Link>
              </div>
              <p className="hero-meta">
                ✅ 100% gratuit pour commencer · ⏱️ Inscription en moins de 2 minutes · 🛡️ Sécurisé et vérifié · 📱 PWA optimisée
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
                  <div className="heart-icon">💕</div>
                  <div className="pet-avatar pet-avatar-match">🐱</div>
                  <div className="match-badge">+92% de compatibilité</div>
                </div>
                <p className="hero-card-text">
                  Créez le profil de votre animal, indiquez ses préférences et découvrez en un clin
                  d&apos;œil des profils compatibles près de chez vous.
                </p>
                <div className="hero-card-features">
                  <span className="feature-tag">📍 Géolocalisation</span>
                  <span className="feature-tag">💬 Chat intégré</span>
                  <span className="feature-tag">🛡️ Sécurisé</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Community Status Section */}
        <section className="social-proof-section">
          <div className="container">
            <div className="section-header">
              <h2 className="section-title">Une communauté en construction</h2>
              <p className="section-subtitle">
                CaniMeet démarre localement. Rejoignez-nous pour faire grandir cette communauté bienveillante !
              </p>
            </div>
            <div className="social-proof-grid">
              <div className="proof-item">
                <div className="proof-number">🚀</div>
                <div className="proof-label">Lancement progressif</div>
              </div>
              <div className="proof-item">
                <div className="proof-number">💚</div>
                <div className="proof-label">Communauté bienveillante</div>
              </div>
              <div className="proof-item">
                <div className="proof-number">🔧</div>
                <div className="proof-label">En amélioration continue</div>
              </div>
              <div className="proof-item">
                <div className="proof-number">🤝</div>
                <div className="proof-label">Vos retours comptent</div>
              </div>
            </div>
          </div>
        </section>

        {/* Features Preview Section */}
        <section className="features-preview-section">
          <div className="container">
            <div className="section-header">
              <h2 className="section-title">Pourquoi choisir CaniMeet ?</h2>
              <p className="section-subtitle">
                Une expérience pensée pour les propriétaires d&apos;animaux, simple, sécurisée et bienveillante.
              </p>
            </div>
            <div className="features-preview-grid">
              <div className="feature-preview-card">
                <div className="feature-preview-icon">💕</div>
                <h3>Matching Intelligent</h3>
                <p>Trouvez des partenaires compatibles selon vos critères et préférences.</p>
              </div>
              <div className="feature-preview-card">
                <div className="feature-preview-icon">📍</div>
                <h3>Activités Locales</h3>
                <p>Organisez des promenades et rencontres près de chez vous.</p>
              </div>
              <div className="feature-preview-card">
                <div className="feature-preview-icon">💬</div>
                <h3>Chat Sécurisé</h3>
                <p>Communiquez en toute sécurité avec les propriétaires de vos matches.</p>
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
              <h2 className="section-title">Comment ça marche ?</h2>
              <p className="section-subtitle">
                En 3 étapes simples, créez des rencontres réussies pour votre animal
              </p>
            </div>
            <div className="steps-grid">
              <div className="step-card step-1">
                <div className="step-number">1</div>
                <div className="step-icon">🐶</div>
                <h3>Créez un profil</h3>
                <p>
                  Ajoutez les informations de votre animal : photos, caractère, préférences, 
                  localisation et type de rencontre recherchée. C&apos;est rapide et simple !
                </p>
                <div className="step-time">⏱️ 2 minutes</div>
              </div>
              <div className="step-card step-2">
                <div className="step-number">2</div>
                <div className="step-icon">💕</div>
                <h3>Matchez</h3>
                <p>
                  Parcourez les profils compatibles, likez ceux qui vous intéressent et 
                  recevez des notifications quand c&apos;est réciproque ! L&apos;algorithme fait le reste.
                </p>
                <div className="step-time">⚡ Instantané</div>
              </div>
              <div className="step-card step-3">
                <div className="step-number">3</div>
                <div className="step-icon">💬</div>
                <h3>Discutez & Rencontrez</h3>
                <p>
                  Échangez avec les propriétaires de vos matches, organisez des activités 
                  ou planifiez des rencontres en toute sécurité. Le chat est intégré !
                </p>
                <div className="step-time">🎯 Résultats garantis</div>
              </div>
            </div>
          </div>
        </section>


        {/* What CaniMeet is NOT Section */}
        <section className="transparency-section">
          <div className="container">
            <div className="section-header">
              <h2 className="section-title">Ce que CaniMeet n&apos;est PAS</h2>
              <p className="section-subtitle">
                Pour être transparent, voici ce que vous ne trouverez pas ici
              </p>
            </div>
            <div className="transparency-grid">
              <div className="transparency-card">
                <div className="transparency-icon">❌</div>
                <h3>Pas une marketplace</h3>
                <p>CaniMeet n&apos;est pas une plateforme de vente ou d&apos;achat d&apos;animaux. Nous mettons en relation des propriétaires, point.</p>
              </div>
              <div className="transparency-card">
                <div className="transparency-icon">❌</div>
                <h3>Pas un service vétérinaire</h3>
                <p>Nous ne remplaçons pas les conseils vétérinaires. Consultez toujours un professionnel pour la santé de votre animal.</p>
              </div>
              <div className="transparency-card">
                <div className="transparency-icon">❌</div>
                <h3>Pas une assurance</h3>
                <p>Nous ne garantissons pas les rencontres. Chaque propriétaire est responsable de son animal et des décisions prises.</p>
              </div>
              <div className="transparency-card">
                <div className="transparency-icon">❌</div>
                <h3>Pas une app massive</h3>
                <p>Nous démarrons localement, progressivement. La communauté grandit au fil du temps, avec vous.</p>
              </div>
            </div>
          </div>
        </section>

        {/* Why CaniMeet Exists Section */}
        <section className="why-section">
          <div className="container">
            <div className="section-header">
              <h2 className="section-title">Pourquoi CaniMeet existe</h2>
              <p className="section-subtitle">
                Une vision simple et honnête
              </p>
            </div>
            <div className="why-content">
              <p>
                CaniMeet est né d&apos;un constat simple : il manquait un outil simple, local et bienveillant 
                pour permettre aux propriétaires d&apos;animaux de se rencontrer et d&apos;organiser des activités ensemble.
              </p>
              <p>
                Nous croyons en une approche <strong>progressive et locale</strong>. Pas de promesses exagérées, 
                pas de marketing agressif. Juste une plateforme qui fonctionne, qui évolue avec sa communauté, 
                et qui reste fidèle à ses valeurs : <strong>simplicité, transparence et bienveillance</strong>.
              </p>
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
              <h2>Prêt à faire de belles rencontres pour votre animal ?</h2>
              <p>
                Rejoignez la communauté CaniMeet et créez des connexions inoubliables. 
                Inscription gratuite en moins de 2 minutes, sans engagement !
              </p>
              <div className="cta-features">
                <span className="cta-feature">✅ Gratuit</span>
                <span className="cta-feature">✅ Rapide</span>
                <span className="cta-feature">✅ Sécurisé</span>
                <span className="cta-feature">✅ Sans engagement</span>
              </div>
            </div>
            <div className="cta-actions">
              <Link to="/register" className="btn btn-primary btn-lg cta-primary">
                <span>Créer mon compte gratuitement</span>
                <span className="btn-sparkle">✨</span>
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
            <Link to="/features">Fonctionnalités</Link>
            <Link to="/about">À propos</Link>
            <Link to="/contact">Contact</Link>
            <Link to="/legal/cgu">CGU</Link>
            <Link to="/legal/privacy">Confidentialité</Link>
            <Link to="/legal/mentions">Mentions légales</Link>
            <Link to="/legal/moderation">Modération</Link>
            <Link to="/legal/animal-rules">Règles animales</Link>
          </div>
          <span>&copy; {new Date().getFullYear()} CaniMeet. Tous droits réservés.</span>
          <span className="footer-note">Conçu avec amour pour les animaux et leurs humains 🐾</span>
          <span className="footer-note">
            Projet indépendant en développement ·{' '}
            <Link to="/about">En savoir plus</Link>
          </span>
        </div>
      </footer>
    </div>
  )
}
