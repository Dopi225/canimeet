import { Link } from 'react-router-dom'
import './Features.scss'

export default function Features() {
  return (
    <div className="features-page">
      <header className="features-header">
        <div className="container">
          <Link to="/" className="back-link">
            Retour à l'accueil
          </Link>
        </div>
      </header>
      <div className="container">
        <h1>Fonctionnalités de INWOOF</h1>
        <p className="page-intro">
          Découvrez toutes les fonctionnalités qui font de INWOOF l&apos;application idéale 
          pour rencontrer d&apos;autres propriétaires d&apos;animaux.
        </p>

        {/* Features Section */}
        <section className="features-section">
          <div className="section-header">
            <h2>Pourquoi choisir INWOOF ?</h2>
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
                <li>✓ Priorisation par ville et proximité</li>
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
                <li>✓ Recherche par ville (et tri par proximité)</li>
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
                intelligent avec priorisation par proximité.
              </p>
              <ul className="feature-list">
                <li>✓ Tri par proximité</li>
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
        </section>

        {/* Benefits Section */}
        <section className="benefits-section">
          <div className="section-header">
            <h2>Les avantages INWOOF</h2>
            <p className="section-subtitle">
              Tout ce dont vous avez besoin pour créer des rencontres réussies
            </p>
          </div>
          <div className="benefits-grid">
            <div className="benefit-card">
              <div className="benefit-icon">🎯</div>
              <h3>L&apos;essentiel gratuit</h3>
              <p>Les fonctionnalités de base sont gratuites. Un Premium optionnel débloque plus de confort (filtres, visibilité, statistiques).</p>
            </div>
            <div className="benefit-card">
              <div className="benefit-icon">⚡</div>
              <h3>Rapide & Simple</h3>
              <p>Inscription en 2 minutes, matching en quelques swipes, rencontres organisées facilement. Interface intuitive.</p>
            </div>
            <div className="benefit-card">
              <div className="benefit-icon">🌍</div>
              <h3>Communauté Locale</h3>
              <p>Rencontrez des propriétaires près de chez vous pour des activités régulières et durables. Géolocalisation précise.</p>
            </div>
            <div className="benefit-card">
              <div className="benefit-icon">❤️</div>
              <h3>Bienveillance</h3>
              <p>Une communauté respectueuse et bienveillante pour le bien-être de tous les animaux. Modération active.</p>
            </div>
            <div className="benefit-card">
              <div className="benefit-icon">🔒</div>
              <h3>Sécurisé</h3>
              <p>Vos données sont protégées et la modération est active pour garantir une expérience sûre. Signalement rapide.</p>
            </div>
            <div className="benefit-card">
              <div className="benefit-icon">📱</div>
              <h3>PWA Optimisée</h3>
              <p>Installez l&apos;app sur votre téléphone pour une expérience native, même hors ligne. Fonctionne partout.</p>
            </div>
          </div>
        </section>

        {/* Use Cases Section */}
        <section className="use-cases-section">
          <div className="section-header">
            <h2>Pour tous les besoins</h2>
            <p className="section-subtitle">
              INWOOF s&apos;adapte à tous vos projets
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
        </section>

        {/* CTA Section */}
        <section className="features-cta">
          <div className="cta-content">
            <h2>Prêt à commencer ?</h2>
            <p>Rejoignez INWOOF et découvrez toutes ces fonctionnalités par vous-même !</p>
            <div className="cta-actions">
              <Link to="/register" className="btn btn-primary btn-lg">
                Créer mon compte gratuitement
              </Link>
              <Link to="/" className="btn btn-outline btn-lg">
                Retour à l&apos;accueil
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

