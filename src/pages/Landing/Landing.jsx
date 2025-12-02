import { Link } from 'react-router-dom'
import './Landing.scss'

export default function Landing() {
  return (
    <div className="landing-page">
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
                <span className="badge-icon">✨</span>
                <span>L'application #1 pour les rencontres animales</span>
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

        {/* Social Proof Section */}
        <section className="social-proof-section">
          <div className="container">
            <div className="social-proof-grid">
              <div className="proof-item">
                <div className="proof-number">10K+</div>
                <div className="proof-label">Animaux inscrits</div>
              </div>
              <div className="proof-item">
                <div className="proof-number">5K+</div>
                <div className="proof-label">Matches réussis</div>
              </div>
              <div className="proof-item">
                <div className="proof-number">2K+</div>
                <div className="proof-label">Activités organisées</div>
              </div>
              <div className="proof-item">
                <div className="proof-number">98%</div>
                <div className="proof-label">Satisfaction</div>
              </div>
            </div>
          </div>
        </section>

        {/* Features Section */}
        <section className="features-section">
          <div className="container">
            <div className="section-header">
              <h2 className="section-title">Pourquoi choisir CaniMeet ?</h2>
              <p className="section-subtitle">
                Une expérience pensée pour les propriétaires d&apos;animaux, simple, sécurisée et bienveillante.
              </p>
            </div>
            <div className="features-grid">
              <div className="feature-card feature-card-primary">
                <div className="feature-icon-wrapper">
                  <div className="feature-icon">💕</div>
                </div>
                <h3>Matching Intelligent</h3>
                <p>
                  Trouvez des partenaires compatibles selon le caractère, la taille, l&apos;âge et
                  les préférences de votre compagnon. Notre algorithme analyse la compatibilité en temps réel.
                </p>
                <ul className="feature-list">
                  <li>✓ Filtres par ville et distance</li>
                  <li>✓ Compatibilité calculée automatiquement</li>
                  <li>✓ Profils détaillés et vérifiés</li>
                  <li>✓ Swipe intuitif comme les meilleures apps</li>
                </ul>
              </div>
              <div className="feature-card feature-card-secondary">
                <div className="feature-icon-wrapper">
                  <div className="feature-icon">📍</div>
                </div>
                <h3>Activités Locales</h3>
                <p>
                  Organisez des promenades, des rencontres au parc ou des activités avec d&apos;autres
                  propriétaires passionnés. Géolocalisation pour trouver des événements près de chez vous.
                </p>
                <ul className="feature-list">
                  <li>✓ Carte interactive avec Leaflet</li>
                  <li>✓ Recherche par ville et rayon</li>
                  <li>✓ Organisation simplifiée</li>
                  <li>✓ Notifications pour nouvelles activités</li>
                </ul>
              </div>
              <div className="feature-card feature-card-accent">
                <div className="feature-icon-wrapper">
                  <div className="feature-icon">💬</div>
                </div>
                <h3>Chat Sécurisé</h3>
                <p>
                  Communiquez en toute sécurité avec les propriétaires de vos matches. 
                  Échangez des messages, partagez des photos et organisez vos rencontres.
                </p>
                <ul className="feature-list">
                  <li>✓ Messages en temps réel</li>
                  <li>✓ Partage de photos</li>
                  <li>✓ Signalement et blocage</li>
                  <li>✓ Fonctionne hors ligne (PWA)</li>
                </ul>
              </div>
              <div className="feature-card">
                <div className="feature-icon-wrapper">
                  <div className="feature-icon">🐶</div>
                </div>
                <h3>Profils Complets</h3>
                <p>
                  Créez des profils détaillés pour chacun de vos animaux avec photos, 
                  informations de santé, préférences et caractère.
                </p>
                <ul className="feature-list">
                  <li>✓ Galerie de photos illimitée</li>
                  <li>✓ Informations de santé</li>
                  <li>✓ Préférences personnalisées</li>
                  <li>✓ Gestion de plusieurs animaux</li>
                </ul>
              </div>
              <div className="feature-card">
                <div className="feature-icon-wrapper">
                  <div className="feature-icon">🧭</div>
                </div>
                <h3>Géolocalisation</h3>
                <p>
                  Trouvez des animaux et activités à proximité grâce à notre système de géolocalisation 
                  intelligent avec filtrage par distance.
                </p>
                <ul className="feature-list">
                  <li>✓ Recherche par distance</li>
                  <li>✓ Carte interactive</li>
                  <li>✓ Confidentialité respectée</li>
                  <li>✓ Mise à jour automatique</li>
                </ul>
              </div>
              <div className="feature-card">
                <div className="feature-icon-wrapper">
                  <div className="feature-icon">🛡️</div>
                </div>
                <h3>Sécurité & Confiance</h3>
                <p>
                  Profils vérifiés, système de signalement, blocage d&apos;utilisateurs et modération 
                  active pour une expérience sécurisée.
                </p>
                <ul className="feature-list">
                  <li>✓ Profils vérifiés</li>
                  <li>✓ Signalement rapide</li>
                  <li>✓ Modération active</li>
                  <li>✓ Données protégées</li>
                </ul>
              </div>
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

        {/* Benefits Section */}
        <section className="benefits-section">
          <div className="container">
            <div className="section-header">
              <h2 className="section-title">Les avantages CaniMeet</h2>
              <p className="section-subtitle">
                Tout ce dont vous avez besoin pour créer des rencontres réussies
              </p>
            </div>
            <div className="benefits-grid">
              <div className="benefit-card benefit-card-1">
                <div className="benefit-icon">🎯</div>
                <h3>100% Gratuit</h3>
                <p>Toutes les fonctionnalités essentielles sont gratuites. Pas de frais cachés, pas d&apos;abonnement, jamais.</p>
              </div>
              <div className="benefit-card benefit-card-2">
                <div className="benefit-icon">⚡</div>
                <h3>Rapide & Simple</h3>
                <p>Inscription en 2 minutes, matching en quelques swipes, rencontres organisées facilement. Interface intuitive.</p>
              </div>
              <div className="benefit-card benefit-card-3">
                <div className="benefit-icon">🌍</div>
                <h3>Communauté Locale</h3>
                <p>Rencontrez des propriétaires près de chez vous pour des activités régulières et durables. Géolocalisation précise.</p>
              </div>
              <div className="benefit-card benefit-card-4">
                <div className="benefit-icon">❤️</div>
                <h3>Bienveillance</h3>
                <p>Une communauté respectueuse et bienveillante pour le bien-être de tous les animaux. Modération active.</p>
              </div>
              <div className="benefit-card benefit-card-5">
                <div className="benefit-icon">🔒</div>
                <h3>Sécurisé</h3>
                <p>Vos données sont protégées et la modération est active pour garantir une expérience sûre. Signalement rapide.</p>
              </div>
              <div className="benefit-card benefit-card-6">
                <div className="benefit-icon">📱</div>
                <h3>PWA Optimisée</h3>
                <p>Installez l&apos;app sur votre téléphone pour une expérience native, même hors ligne. Fonctionne partout.</p>
              </div>
            </div>
          </div>
        </section>

        {/* Use Cases Section */}
        <section className="use-cases-section">
          <div className="container">
            <div className="section-header">
              <h2 className="section-title">Pour tous les besoins</h2>
              <p className="section-subtitle">
                CaniMeet s&apos;adapte à tous vos projets
              </p>
            </div>
            <div className="use-cases-grid">
              <div className="use-case-card">
                <div className="use-case-icon">🐕</div>
                <h3>Reproduction</h3>
                <p>Trouvez des partenaires pour la reproduction de votre animal avec des critères précis de compatibilité.</p>
              </div>
              <div className="use-case-card">
                <div className="use-case-icon">🚶</div>
                <h3>Promenades</h3>
                <p>Organisez des promenades en groupe avec d&apos;autres propriétaires pour socialiser votre animal.</p>
              </div>
              <div className="use-case-card">
                <div className="use-case-icon">🎉</div>
                <h3>Rencontres sociales</h3>
                <p>Créez des événements et rencontres sociales pour que votre animal se fasse de nouveaux amis.</p>
              </div>
              <div className="use-case-card">
                <div className="use-case-icon">💬</div>
                <h3>Échanges</h3>
                <p>Discutez avec d&apos;autres propriétaires passionnés et partagez vos expériences.</p>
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
            <Link to="/legal/cgu">CGU</Link>
            <Link to="/legal/privacy">Confidentialité</Link>
            <Link to="/legal/mentions">Mentions légales</Link>
            <Link to="/legal/moderation">Modération</Link>
            <Link to="/legal/animal-rules">Règles animales</Link>
          </div>
          <span>&copy; {new Date().getFullYear()} CaniMeet. Tous droits réservés.</span>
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
