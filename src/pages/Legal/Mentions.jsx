import './Legal.scss'

export default function Mentions() {
  return (
    <div className="legal-page">
      <div className="container">
        <h1>Mentions Légales</h1>
        <p className="last-updated">Dernière mise à jour : {new Date().toLocaleDateString('fr-FR')}</p>

        <section>
          <h2>1. Éditeur de la Plateforme</h2>
          <p>
            <strong>PetsMatch</strong><br />
            Application de mise en relation entre propriétaires d'animaux
          </p>
          <p>
            <strong>Contact :</strong><br />
            Email : contact@petsmatch.fr<br />
            (Les coordonnées complètes peuvent être mises à jour selon les besoins)
          </p>
        </section>

        <section>
          <h2>2. Directeur de publication</h2>
          <p>
            Le directeur de publication est le représentant légal de PetsMatch.
          </p>
        </section>

        <section>
          <h2>3. Hébergement</h2>
          <p>
            La Plateforme PetsMatch est hébergée par :<br />
            <strong>Hostinger</strong><br />
            (Les informations d'hébergement peuvent être mises à jour selon l'hébergeur réel)
          </p>
          <p>
            Conformément à la loi pour la confiance dans l'économie numérique (LCEN), 
            l'hébergeur peut être tenu responsable du contenu en cas de notification 
            d'activités illégales conformément à la procédure prévue par la loi.
          </p>
        </section>

        <section>
          <h2>4. Propriété intellectuelle</h2>
          <p>
            L'ensemble de la Plateforme PetsMatch, incluant mais sans s'y limiter :
          </p>
          <ul>
            <li>Les textes, graphismes, logos, icônes, images</li>
            <li>Le code source, la structure, l'architecture</li>
            <li>Les bases de données</li>
            <li>Le design et l'interface utilisateur</li>
          </ul>
          <p>
            sont la propriété exclusive de PetsMatch ou de ses partenaires et sont protégés 
            par les lois françaises et internationales relatives à la propriété intellectuelle.
          </p>
          <p>
            Toute reproduction, représentation, modification, publication, adaptation de tout ou partie 
            des éléments de la Plateforme, quel que soit le moyen ou le procédé utilisé, est interdite, 
            sauf autorisation écrite préalable de PetsMatch.
          </p>
        </section>

        <section>
          <h2>5. Contenus utilisateurs</h2>
          <p>
            Les contenus publiés par les utilisateurs (photos, textes, messages) restent leur propriété. 
            En publiant du contenu sur PetsMatch, l'utilisateur accorde à PetsMatch une licence non exclusive, 
            mondiale et gratuite pour utiliser, afficher et distribuer ce contenu dans le cadre de la Plateforme.
          </p>
          <p>
            L'utilisateur garantit qu'il détient tous les droits nécessaires sur les contenus qu'il publie 
            et qu'ils ne violent aucun droit de tiers.
          </p>
        </section>

        <section>
          <h2>6. Limitations de responsabilité</h2>
          <h3>6.1 Disponibilité du service</h3>
          <p>
            PetsMatch s'efforce d'assurer une disponibilité continue de la Plateforme. 
            Cependant, PetsMatch ne peut garantir :
          </p>
          <ul>
            <li>Une disponibilité ininterrompue du service</li>
            <li>L'absence d'erreurs, bugs ou dysfonctionnements</li>
            <li>La correction immédiate de tous les défauts</li>
          </ul>
          <p>
            PetsMatch se réserve le droit d'interrompre temporairement l'accès à la Plateforme 
            pour maintenance, mise à jour ou pour toute autre raison technique.
          </p>

          <h3>6.2 Contenus et activités</h3>
          <p>
            PetsMatch agit uniquement comme intermédiaire technique. La Plateforme décline toute responsabilité concernant :
          </p>
          <ul>
            <li>Les contenus publiés par les utilisateurs</li>
            <li>Les rencontres, saillies ou activités organisées entre utilisateurs</li>
            <li>Les dommages causés aux animaux ou aux personnes lors de rencontres</li>
            <li>Les litiges entre utilisateurs</li>
            <li>Les accords financiers ou contractuels entre utilisateurs</li>
            <li>La santé, la sécurité ou le bien-être des animaux</li>
          </ul>

          <h3>6.3 Liens externes</h3>
          <p>
            La Plateforme peut contenir des liens vers des sites externes. 
            PetsMatch n'exerce aucun contrôle sur ces sites et décline toute responsabilité 
            concernant leur contenu, leur accessibilité ou leurs pratiques de confidentialité.
          </p>
        </section>

        <section>
          <h2>7. Protection des données personnelles</h2>
          <p>
            Le traitement de vos données personnelles est régi par notre 
            <a href="/legal/privacy">Politique de Confidentialité</a>, conforme au RGPD.
          </p>
          <p>
            Conformément à la loi Informatique et Libertés et au RGPD, vous disposez d'un droit d'accès, 
            de rectification, de suppression, de portabilité et d'opposition sur vos données personnelles.
          </p>
        </section>

        <section>
          <h2>8. Réclamations et signalements</h2>
          <p>
            Conformément à la LCEN, vous pouvez signaler tout contenu illicite via le système 
            de signalement intégré à la Plateforme ou en nous contactant directement.
          </p>
          <p>
            En cas de notification d'activités illégales, PetsMatch s'engage à :
          </p>
          <ul>
            <li>Retirer rapidement le contenu illicite</li>
            <li>Suspendre ou bannir les utilisateurs responsables</li>
            <li>Conserver les données nécessaires pour la modération et la sécurité</li>
            <li>Coopérer avec les autorités compétentes si nécessaire</li>
          </ul>
        </section>

        <section>
          <h2>9. Droit applicable et juridiction</h2>
          <p>
            Les présentes mentions légales sont régies par le droit français. 
            En cas de litige, et à défaut d'accord amiable, les tribunaux français seront seuls compétents.
          </p>
        </section>

        <section>
          <h2>10. Médiation</h2>
          <p>
            Conformément à l'article L.612-1 du Code de la consommation, si vous êtes un consommateur, 
            vous avez le droit de recourir gratuitement à un médiateur de la consommation en vue de 
            la résolution amiable d'un litige qui nous opposerait.
          </p>
          <p>
            Pour plus d'informations sur la médiation, vous pouvez consulter le site de la médiation 
            de la consommation : <a href="https://www.mediation-consommation.org" target="_blank" rel="noopener noreferrer">www.mediation-consommation.org</a>
          </p>
        </section>

        <section>
          <h2>11. Contact</h2>
          <p>
            Pour toute question concernant les présentes mentions légales, vous pouvez nous contacter :
          </p>
          <p>
            <strong>Email :</strong> contact@petsmatch.fr<br />
            <strong>Via la Plateforme :</strong> Section "Contact" ou "Support"
          </p>
        </section>
      </div>
    </div>
  )
}

