import { Link } from 'react-router-dom'
import './Contact.scss'

export default function Contact() {
  return (
    <div className="contact-page">
      <header className="contact-header">
        <div className="container">
          <Link to="/" className="back-link">
            Retour à l'accueil
          </Link>
        </div>
      </header>
      <div className="container">
        <h1>Contact & Support</h1>
        <p className="last-updated">Dernière mise à jour : {new Date().toLocaleDateString('fr-FR')}</p>

        <section>
          <h2>Besoin d&apos;aide ?</h2>
          <p>
            Nous sommes là pour vous aider ! CaniMeet est un projet indépendant, donc nous répondons 
            personnellement à chaque message. Votre patience est appréciée.
          </p>
        </section>

        <section>
          <h2>📧 Contact par email</h2>
          <p>
            Pour toute question, suggestion, ou problème technique, vous pouvez nous contacter à :
          </p>
          <div className="contact-email">
            <a href="mailto:contact@canimeet.fr" className="email-link">
              contact@canimeet.fr
            </a>
          </div>
          <p className="contact-note">
            <strong>Délai de réponse :</strong> Nous nous efforçons de répondre dans les <strong>48 à 72 heures</strong>. 
            En période de forte activité, cela peut prendre un peu plus de temps. Merci de votre compréhension.
          </p>
        </section>

        <section>
          <h2>💬 Feedback dans l&apos;application</h2>
          <p>
            Si vous êtes connecté, vous pouvez également utiliser la fonctionnalité <strong>Feedback</strong> 
            directement dans l&apos;application pour :
          </p>
          <ul>
            <li>Signaler un bug</li>
            <li>Proposer une amélioration</li>
            <li>Poser une question</li>
            <li>Faire un retour sur votre expérience</li>
          </ul>
          <p>
            Cette méthode est souvent plus rapide car elle nous permet de voir le contexte de votre demande.
          </p>
        </section>

        <section>
          <h2>🆘 Types de demandes</h2>
          <div className="request-types">
            <div className="request-type">
              <h3>Support technique</h3>
              <p>
                Problème de connexion, bug, erreur dans l&apos;application ? 
                Décrivez le problème en détail et nous ferons de notre mieux pour le résoudre rapidement.
              </p>
            </div>
            <div className="request-type">
              <h3>Questions sur l&apos;utilisation</h3>
              <p>
                Vous ne savez pas comment utiliser une fonctionnalité ? 
                Consultez d&apos;abord le <Link to="/onboarding">guide de prise en main</Link> ou 
                le <Link to="/legal/cgu">guide utilisateur</Link>.
              </p>
            </div>
            <div className="request-type">
              <h3>Retours et suggestions</h3>
              <p>
                Vous avez une idée pour améliorer CaniMeet ? Nous adorons recevoir vos suggestions ! 
                Utilisez le Feedback dans l&apos;app ou envoyez-nous un email.
              </p>
            </div>
            <div className="request-type">
              <h3>Questions légales / RGPD</h3>
              <p>
                Pour toute question sur vos données personnelles, consultez notre{' '}
                <Link to="/legal/privacy">Politique de Confidentialité</Link>. 
                Pour exercer vos droits RGPD, contactez-nous par email.
              </p>
            </div>
            <div className="request-type">
              <h3>Signalement</h3>
              <p>
                Vous avez rencontré un comportement inapproprié ? Utilisez le système de signalement 
                dans l&apos;application ou contactez-nous directement. Nous prenons cela très au sérieux.
              </p>
            </div>
          </div>
        </section>

        <section>
          <h2>⏱️ Délais de réponse</h2>
          <p>
            En tant que projet indépendant, nous gérons le support manuellement. Voici nos délais indicatifs :
          </p>
          <ul>
            <li><strong>Bugs critiques</strong> : 24-48h (priorité haute)</li>
            <li><strong>Support général</strong> : 48-72h</li>
            <li><strong>Suggestions et retours</strong> : 3-5 jours</li>
            <li><strong>Demandes RGPD</strong> : 7-14 jours (conformément à la réglementation)</li>
          </ul>
          <p className="contact-note">
            <strong>Note :</strong> Ces délais peuvent varier selon notre charge de travail. 
            Nous faisons de notre mieux pour répondre rapidement à tous.
          </p>
        </section>

        <section>
          <h2>📚 Ressources utiles</h2>
          <p>
            Avant de nous contacter, vous trouverez peut-être la réponse à votre question ici :
          </p>
          <ul>
            <li>
              <Link to="/about">À propos de CaniMeet</Link> - En savoir plus sur le projet
            </li>
            <li>
              <Link to="/legal/cgu">Conditions Générales d&apos;Utilisation</Link> - Règles et fonctionnement
            </li>
            <li>
              <Link to="/legal/privacy">Politique de Confidentialité</Link> - Protection des données
            </li>
            <li>
              <Link to="/legal/moderation">Règles de Modération</Link> - Comportements attendus
            </li>
          </ul>
        </section>

        <section>
          <h2>🤝 Merci de votre compréhension</h2>
          <p>
            CaniMeet est un projet passion, développé par une seule personne. Nous faisons de notre mieux 
            pour offrir un support de qualité, mais nous apprécions votre patience et votre compréhension 
            si les délais sont parfois un peu plus longs que prévu.
          </p>
          <p>
            Votre feedback et vos retours sont essentiels pour faire évoluer CaniMeet. Merci de faire partie 
            de cette aventure ! 🐾
          </p>
        </section>
      </div>
    </div>
  )
}

