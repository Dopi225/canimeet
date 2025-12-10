import { Link } from 'react-router-dom'
import './About.scss'

export default function About() {
  return (
    <div className="about-page">
      <header className="about-header">
        <div className="container">
          <Link to="/" className="back-link">
            ← Retour à l'accueil
          </Link>
        </div>
      </header>
      <div className="container">
        <h1>À propos de CaniMeet</h1>
        <p className="last-updated">Dernière mise à jour : {new Date().toLocaleDateString('fr-FR')}</p>

        <section>
          <h2>Le projet</h2>
          <p>
            <strong>CaniMeet</strong> est une application web indépendante créée pour permettre aux propriétaires 
            d&apos;animaux de se rencontrer localement et d&apos;organiser des activités ensemble.
          </p>
          <p>
            Que vous cherchiez un partenaire pour la reproduction de votre animal, des compagnons pour des promenades, 
            ou simplement une communauté de passionnés, CaniMeet vous offre les outils pour créer ces connexions.
          </p>
        </section>

        <section>
          <h2>Qui sommes-nous ?</h2>
          <p>
            CaniMeet est un <strong>projet porté par un développeur indépendant</strong>, passionné par les animaux 
            et le développement web. Ce n&apos;est pas une startup avec des investisseurs, pas une entreprise avec 
            une équipe marketing. C&apos;est un projet personnel qui grandit progressivement.
          </p>
          <p>
            Cette approche nous permet de rester <strong>fidèles à nos valeurs</strong> : simplicité, transparence, 
            et bienveillance. Pas de promesses exagérées, pas de marketing agressif. Juste une plateforme qui fonctionne 
            et qui évolue avec sa communauté.
          </p>
        </section>

        <section>
          <h2>Notre vision</h2>
          <p>
            Nous croyons en une approche <strong>progressive et locale</strong>. CaniMeet démarre petit, 
            localement, et grandit avec sa communauté. Chaque utilisateur compte, chaque retour est précieux.
          </p>
          <p>
            Notre objectif n&apos;est pas de devenir une app massive du jour au lendemain, mais de créer 
            une <strong>communauté de qualité</strong>, où les propriétaires d&apos;animaux peuvent se rencontrer 
            en toute sécurité et bienveillance.
          </p>
        </section>

        <section>
          <h2>L&apos;état du produit</h2>
          <p>
            CaniMeet est actuellement en <strong>amélioration continue</strong>. Les fonctionnalités de base 
            sont opérationnelles :
          </p>
          <ul>
            <li>✅ Création de profils animaux</li>
            <li>✅ Système de matching</li>
            <li>✅ Chat entre propriétaires</li>
            <li>✅ Organisation d&apos;activités locales</li>
            <li>✅ Géolocalisation</li>
            <li>✅ Modération et sécurité</li>
          </ul>
          <p>
            Mais nous continuons d&apos;améliorer l&apos;expérience, de corriger les bugs, et d&apos;ajouter 
            des fonctionnalités en fonction des retours de la communauté.
          </p>
        </section>

        <section>
          <h2>Transparence sur le lancement</h2>
          <p>
            CaniMeet est en <strong>lancement progressif</strong>. Cela signifie que :
          </p>
          <ul>
            <li>🌱 La communauté est en construction - nous démarrons localement</li>
            <li>🔧 Certaines fonctionnalités peuvent avoir peu d&apos;activité au début (c&apos;est normal !)</li>
            <li>💬 Vos retours sont essentiels pour faire évoluer le produit</li>
            <li>🤝 Nous construisons cette communauté ensemble, pas à pas</li>
          </ul>
          <p>
            Si vous ne trouvez pas beaucoup de profils ou d&apos;activités dans votre secteur pour le moment, 
            c&apos;est normal. La communauté grandit progressivement. Votre participation est précieuse !
          </p>
        </section>

        <section>
          <h2>Comment contribuer ?</h2>
          <p>
            Vous pouvez contribuer à faire grandir CaniMeet de plusieurs façons :
          </p>
          <ul>
            <li><strong>Utilisez la plateforme</strong> : créez des profils complets, participez aux activités</li>
            <li><strong>Faites des retours</strong> : utilisez la fonctionnalité Feedback pour signaler des bugs ou proposer des améliorations</li>
            <li><strong>Parlez-en autour de vous</strong> : le bouche-à-oreille est notre meilleur allié</li>
            <li><strong>Soyez patient</strong> : la communauté grandit progressivement</li>
          </ul>
        </section>

        <section>
          <h2>Contact</h2>
          <p>
            Vous avez des questions sur le projet ? Vous souhaitez en savoir plus ? 
            N&apos;hésitez pas à nous contacter :
          </p>
          <p>
            <Link to="/contact" className="btn btn-primary">
              Nous contacter
            </Link>
          </p>
        </section>

        <section>
          <h2>Mentions légales</h2>
          <p>
            Pour plus d&apos;informations sur les aspects légaux, consultez nos{' '}
            <Link to="/legal/mentions">Mentions Légales</Link> et notre{' '}
            <Link to="/legal/privacy">Politique de Confidentialité</Link>.
          </p>
        </section>
      </div>
    </div>
  )
}

