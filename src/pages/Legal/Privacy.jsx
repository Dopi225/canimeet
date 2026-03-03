import './Legal.scss'

export default function Privacy() {
  return (
    <div className="legal-page">
      <div className="container">
        <h1>Politique de Confidentialité</h1>
        <p className="last-updated">Dernière mise à jour : {new Date().toLocaleDateString('fr-FR')}</p>

        <section>
          <h2>1. Introduction</h2>
          <p>
            La présente Politique de Confidentialité décrit comment INWOOF collecte, utilise, 
            stocke et protège vos données personnelles conformément au Règlement Général sur la Protection 
            des Données (RGPD) et à la loi Informatique et Libertés.
          </p>
          <p>
            En utilisant INWOOF, vous acceptez les pratiques décrites dans cette politique. 
            Si vous n'acceptez pas cette politique, veuillez ne pas utiliser la Plateforme.
          </p>
        </section>

        <section>
          <h2>2. Responsable du traitement</h2>
          <p>
            Le responsable du traitement des données personnelles est INWOOF. 
            Pour toute question concernant vos données, consultez nos 
            <a href="/legal/mentions">Mentions Légales</a> pour les coordonnées de contact.
          </p>
        </section>

        <section>
          <h2>3. Données collectées</h2>
          <h3>3.1 Données personnelles</h3>
          <p>Nous collectons les données suivantes :</p>
          <ul>
            <li><strong>Données d'identification</strong> : nom, prénom, email, date de naissance</li>
            <li><strong>Données de localisation</strong> : ville, coordonnées GPS (avec votre consentement)</li>
            <li><strong>Données de profil</strong> : photo de profil, description, préférences</li>
            <li><strong>Données de connexion</strong> : adresse IP, logs d'accès, cookies</li>
            <li><strong>Données de paiement</strong> : uniquement si vous utilisez des services payants (traitement sécurisé par un prestataire tiers)</li>
          </ul>

          <h3>3.2 Données relatives aux animaux</h3>
          <p>Pour chaque animal enregistré, nous collectons :</p>
          <ul>
            <li>Nom, type, race, âge, sexe</li>
            <li>Photos et médias</li>
            <li>Caractéristiques physiques et comportementales</li>
            <li>État de santé, vaccinations, stérilisation</li>
            <li>Préférences de matching</li>
            <li>Périodes de chaleur (pour les femelles)</li>
          </ul>

          <h3>3.3 Données de communication</h3>
          <p>Nous collectons et stockons :</p>
          <ul>
            <li>Les messages échangés via la messagerie INWOOF</li>
            <li>Les images partagées dans les conversations</li>
            <li>Les signalements et rapports de modération</li>
          </ul>

          <h3>3.4 Données techniques</h3>
          <p>Nous collectons automatiquement :</p>
          <ul>
            <li>Type de navigateur et version</li>
            <li>Système d'exploitation</li>
            <li>Adresse IP</li>
            <li>Pages visitées et actions effectuées</li>
            <li>Horodatage des interactions</li>
          </ul>
        </section>

        <section>
          <h2>4. Finalités du traitement</h2>
          <p>Vos données sont utilisées pour :</p>
          <ul>
            <li><strong>Fournir le service</strong> : création de compte, matching, messagerie, activités</li>
            <li><strong>Personnaliser l'expérience</strong> : recommandations de matches, suggestions d'activités</li>
            <li><strong>Assurer la sécurité</strong> : modération, détection de fraudes, prévention des abus</li>
            <li><strong>Améliorer la Plateforme</strong> : analyse statistique, développement de nouvelles fonctionnalités</li>
            <li><strong>Communication</strong> : notifications, mises à jour, support client</li>
            <li><strong>Obligations légales</strong> : conservation des données pour la modération, conformité RGPD</li>
          </ul>
        </section>

        <section>
          <h2>5. Base légale du traitement</h2>
          <p>Le traitement de vos données repose sur :</p>
          <ul>
            <li><strong>Votre consentement</strong> : pour les données de localisation précise, cookies non essentiels</li>
            <li><strong>L'exécution d'un contrat</strong> : pour fournir les services de la Plateforme</li>
            <li><strong>L'intérêt légitime</strong> : pour la sécurité, la modération, l'amélioration du service</li>
            <li><strong>Les obligations légales</strong> : conservation des données pour la modération et la sécurité</li>
          </ul>
        </section>

        <section>
          <h2>6. Conservation des données</h2>
          <h3>6.1 Durées de conservation</h3>
          <ul>
            <li><strong>Données de compte actif</strong> : conservées pendant la durée d'utilisation du service</li>
            <li><strong>Données après désactivation</strong> : conservées 3 ans pour la modération et la sécurité</li>
            <li><strong>Messages</strong> : conservés pendant la durée de la conversation, puis 1 an après suppression</li>
            <li><strong>Logs de sécurité</strong> : conservés 2 ans</li>
            <li><strong>Données de signalement</strong> : conservées 5 ans pour la modération</li>
            <li><strong>Cookies</strong> : voir section Cookies ci-dessous</li>
          </ul>

          <h3>6.2 Suppression des données</h3>
          <p>
            Vous pouvez demander la suppression de vos données à tout moment. 
            Certaines données peuvent être conservées plus longtemps si nécessaire pour :
          </p>
          <ul>
            <li>Respecter des obligations légales</li>
            <li>Résoudre des litiges</li>
            <li>Assurer la sécurité et la modération</li>
          </ul>
        </section>

        <section>
          <h2>7. Partage des données</h2>
          <h3>7.1 Partage avec d'autres utilisateurs</h3>
          <p>Les informations suivantes sont visibles par les autres utilisateurs :</p>
          <ul>
            <li>Profil public (nom, prénom, ville, photo de profil)</li>
            <li>Profils animaux (photos, caractéristiques, préférences)</li>
            <li>Activités publiques que vous créez</li>
          </ul>

          <h3>7.2 Partage avec des tiers</h3>
          <p>Nous ne vendons jamais vos données. Nous partageons uniquement :</p>
          <ul>
            <li><strong>Prestataires techniques</strong> : hébergement, analyse, paiement (sous contrat strict)</li>
            <li><strong>Autorités légales</strong> : si requis par la loi ou une décision judiciaire</li>
            <li><strong>Services de modération</strong> : pour assurer la sécurité de la Plateforme</li>
          </ul>
        </section>

        <section>
          <h2>8. Sécurité des données</h2>
          <p>Nous mettons en œuvre des mesures techniques et organisationnelles pour protéger vos données :</p>
          <ul>
            <li><strong>Chiffrement</strong> : connexions HTTPS, mots de passe hashés</li>
            <li><strong>Authentification</strong> : tokens JWT sécurisés, sessions sécurisées</li>
            <li><strong>Accès restreint</strong> : accès aux données limité aux personnes autorisées</li>
            <li><strong>Sauvegardes</strong> : sauvegardes régulières et sécurisées</li>
            <li><strong>Surveillance</strong> : monitoring des accès et détection d'anomalies</li>
            <li><strong>Formation</strong> : formation du personnel à la protection des données</li>
          </ul>
          <p>
            Malgré ces mesures, aucune transmission de données sur Internet n'est totalement sécurisée. 
            Vous utilisez la Plateforme à vos propres risques.
          </p>
        </section>

        <section>
          <h2>9. Vos droits</h2>
          <p>Conformément au RGPD, vous disposez des droits suivants :</p>

          <h3>9.1 Droit d'accès</h3>
          <p>
            Vous pouvez demander une copie de toutes les données personnelles que nous détenons sur vous.
          </p>

          <h3>9.2 Droit de rectification</h3>
          <p>
            Vous pouvez corriger ou mettre à jour vos données personnelles depuis votre profil ou en nous contactant.
          </p>

          <h3>9.3 Droit à l'effacement</h3>
          <p>
            Vous pouvez demander la suppression de vos données personnelles, sous réserve des obligations légales de conservation.
          </p>

          <h3>9.4 Droit à la portabilité</h3>
          <p>
            Vous pouvez demander à recevoir vos données dans un format structuré et couramment utilisé.
          </p>

          <h3>9.5 Droit d'opposition</h3>
          <p>
            Vous pouvez vous opposer au traitement de vos données pour des motifs légitimes, 
            sauf si le traitement est nécessaire pour l'exécution d'un contrat ou une obligation légale.
          </p>

          <h3>9.6 Droit à la limitation</h3>
          <p>
            Vous pouvez demander la limitation du traitement de vos données dans certains cas.
          </p>

          <h3>9.7 Droit de retirer votre consentement</h3>
          <p>
            Pour les traitements basés sur le consentement, vous pouvez le retirer à tout moment.
          </p>

          <h3>9.8 Droit de déposer une plainte</h3>
          <p>
            Vous pouvez déposer une plainte auprès de la CNIL (Commission Nationale de l'Informatique et des Libertés) 
            si vous estimez que vos droits ne sont pas respectés.
          </p>

          <p>
            Pour exercer ces droits, contactez-nous via les coordonnées indiquées dans les 
            <a href="/legal/mentions">Mentions Légales</a>. 
            Nous répondrons dans un délai d'un mois.
          </p>
        </section>

        <section id="cookies">
          <h2>10. Cookies et stockage local</h2>
          <p>
            La base légale pour les cookies non strictement nécessaires est votre <strong>consentement</strong>.
            Vous pouvez retirer votre consentement à tout moment en supprimant le stockage de préférences cookies
            (bandeau affiché à votre première visite) ou en nous contactant. Les cookies essentiels restent nécessaires au service.
          </p>

          <h3>10.1 Cookies essentiels</h3>
          <p>Ces cookies sont nécessaires au fonctionnement de la Plateforme et ne nécessitent pas de consentement :</p>
          <table className="legal-table">
            <thead>
              <tr>
                <th>Nom / type</th>
                <th>Finalité</th>
                <th>Durée</th>
                <th>Éditeur</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Session / authentification</td>
                <td>Maintien de la session de connexion, token JWT</td>
                <td>Session ou 7 jours</td>
                <td>INWOOF</td>
              </tr>
              <tr>
                <td>Préférences techniques</td>
                <td>Sauvegarde des paramètres (langue, thème, etc.)</td>
                <td>1 an</td>
                <td>INWOOF</td>
              </tr>
            </tbody>
          </table>

          <h3>10.2 Cookies analytiques</h3>
          <p>
            Avec votre consentement uniquement, nous pouvons utiliser des cookies pour analyser l&apos;utilisation de la Plateforme
            et améliorer nos services. Vous pouvez les refuser via le bandeau cookies ou « Tout refuser » sans impact sur le fonctionnement de base.
          </p>
          <table className="legal-table">
            <thead>
              <tr>
                <th>Nom / type</th>
                <th>Finalité</th>
                <th>Durée</th>
                <th>Éditeur</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Analytiques (si activés)</td>
                <td>Statistiques de visite, parcours, amélioration du service</td>
                <td>13 mois max</td>
                <td>INWOOF ou prestataire sous contrat</td>
              </tr>
            </tbody>
          </table>
          <p>
            Pour modifier vos choix à tout moment : supprimez la clé <code>inwoof_cookie_consent</code> dans le stockage local de votre navigateur
            puis rechargez la page pour revoir le bandeau, ou contactez-nous via les <a href="/legal/mentions">Mentions Légales</a>.
          </p>

          <h3>10.3 Stockage local</h3>
          <p>
            Nous utilisons le stockage local du navigateur (localStorage, sessionStorage) pour :
          </p>
          <ul>
            <li>Stocker votre token d'authentification</li>
            <li>Sauvegarder vos préférences utilisateur</li>
            <li>Mémoriser votre progression dans le tutoriel</li>
          </ul>
          <p>
            Ces données sont stockées uniquement sur votre appareil et ne sont pas transmises à des tiers.
          </p>
        </section>

        <section>
          <h2>11. Transferts internationaux</h2>
          <p>
            Vos données sont principalement stockées et traitées dans l'Union Européenne. 
            Si un transfert hors UE est nécessaire, nous nous assurons que des garanties appropriées 
            sont en place (clauses contractuelles types, Privacy Shield, etc.).
          </p>
        </section>

        <section>
          <h2>12. Données des mineurs</h2>
          <p>
            INWOOF est réservé aux personnes majeures (18 ans et plus). 
            Nous ne collectons pas sciemment de données personnelles de mineurs. 
            Si nous découvrons qu'un mineur a fourni des données, nous les supprimerons immédiatement.
          </p>
        </section>

        <section>
          <h2>13. Modifications de la politique</h2>
          <p>
            Nous pouvons modifier cette Politique de Confidentialité à tout moment. 
            Les modifications seront publiées sur cette page avec une date de mise à jour. 
            Votre utilisation continue de INWOOF après modification vaut acceptation de la nouvelle politique.
          </p>
        </section>

        <section>
          <h2>14. Contact</h2>
          <p>
            Pour toute question concernant cette Politique de Confidentialité ou vos données personnelles, 
            consultez nos <a href="/legal/mentions">Mentions Légales</a> pour les coordonnées de contact.
          </p>
        </section>
      </div>
    </div>
  )
}

