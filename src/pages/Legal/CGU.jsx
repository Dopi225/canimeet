import './Legal.scss'

export default function CGU() {
  return (
    <div className="legal-page">
      <div className="container">
        <h1>Conditions Générales d'Utilisation</h1>
        <p className="last-updated">Dernière mise à jour : {new Date().toLocaleDateString('fr-FR')}</p>

        <section>
          <h2>1. Objet et acceptation</h2>
          <p>
            Les présentes Conditions Générales d'Utilisation (ci-après "CGU") régissent l'utilisation de la plateforme PetsMatch (ci-après "la Plateforme"), 
            une application de mise en relation entre propriétaires d'animaux pour saillies, activités, promenades et matching.
          </p>
          <p>
            En accédant et en utilisant PetsMatch, vous reconnaissez avoir lu, compris et accepté sans réserve les présentes CGU. 
            Si vous n'acceptez pas ces conditions, vous ne devez pas utiliser la Plateforme.
          </p>
        </section>

        <section>
          <h2>2. Description du service</h2>
          <p>PetsMatch est une plateforme numérique permettant :</p>
          <ul>
            <li>La mise en relation entre propriétaires d'animaux pour des saillies</li>
            <li>L'organisation et la participation à des activités (promenades, rencontres, etc.)</li>
            <li>Le matching entre animaux compatibles</li>
            <li>La communication entre utilisateurs via un système de messagerie</li>
          </ul>
          <p>
            PetsMatch agit uniquement comme intermédiaire technique. La Plateforme ne garantit pas la qualité, 
            la sécurité ou la légalité des rencontres, saillies ou activités organisées entre utilisateurs.
          </p>
        </section>

        <section>
          <h2>3. Inscription et compte utilisateur</h2>
          <h3>3.1 Conditions d'inscription</h3>
          <p>Pour utiliser PetsMatch, vous devez :</p>
          <ul>
            <li>Être âgé d'au moins 18 ans</li>
            <li>Être propriétaire légal d'au moins un animal</li>
            <li>Fournir des informations exactes et à jour</li>
            <li>Maintenir la confidentialité de vos identifiants de connexion</li>
          </ul>

          <h3>3.2 Responsabilité du compte</h3>
          <p>
            Vous êtes seul responsable de toutes les activités effectuées sous votre compte. 
            Vous devez immédiatement notifier PetsMatch de toute utilisation non autorisée de votre compte.
          </p>
        </section>

        <section>
          <h2>4. Utilisation de la Plateforme</h2>
          <h3>4.1 Utilisation autorisée</h3>
          <p>Vous vous engagez à utiliser PetsMatch conformément à la loi et aux présentes CGU, notamment pour :</p>
          <ul>
            <li>Créer des profils animaux authentiques et à jour</li>
            <li>Respecter les autres utilisateurs et leurs animaux</li>
            <li>Organiser des rencontres sécurisées et légales</li>
            <li>Respecter les règles sanitaires et vétérinaires applicables</li>
          </ul>

          <h3>4.2 Utilisations interdites</h3>
          <p>Il est strictement interdit de :</p>
          <ul>
            <li>Utiliser la Plateforme à des fins commerciales non autorisées</li>
            <li>Publier des contenus illégaux, offensants, diffamatoires ou harcelants</li>
            <li>Usurper l'identité d'une autre personne ou d'un animal</li>
            <li>Exploiter, maltraiter ou mettre en danger des animaux</li>
            <li>Violer les droits de propriété intellectuelle</li>
            <li>Transmettre des virus, malwares ou codes malveillants</li>
            <li>Tenter d'accéder de manière non autorisée aux systèmes de la Plateforme</li>
            <li>Utiliser des robots, scripts automatisés ou techniques de scraping</li>
            <li>Harceler, menacer ou intimider d'autres utilisateurs</li>
            <li>Publier des contenus à caractère sexuel inapproprié</li>
            <li>Organiser des activités illégales ou dangereuses</li>
          </ul>
        </section>

        <section>
          <h2>5. Profils animaux et annonces</h2>
          <h3>5.1 Exactitude des informations</h3>
          <p>
            Vous garantissez que toutes les informations fournies concernant vos animaux sont exactes, 
            complètes et à jour. Vous devez notamment indiquer :
          </p>
          <ul>
            <li>L'état de santé et les vaccinations à jour</li>
            <li>Les caractéristiques physiques et comportementales réelles</li>
            <li>Le statut reproductif (stérilisé, en chaleur, etc.)</li>
            <li>Toute information pertinente pour la sécurité des rencontres</li>
          </ul>

          <h3>5.2 Responsabilité des rencontres</h3>
          <p>
            Vous êtes entièrement responsable de toutes les rencontres organisées via PetsMatch. 
            Vous devez vous assurer que :
          </p>
          <ul>
            <li>Les rencontres sont supervisées par un adulte responsable</li>
            <li>Les animaux sont en bonne santé et à jour de leurs vaccinations</li>
            <li>Les lieux de rencontre sont sécurisés et appropriés</li>
            <li>Vous respectez toutes les lois et réglementations applicables</li>
          </ul>
        </section>

        <section>
          <h2>6. Saillies et reproduction</h2>
          
          <div className="warning-box">
            <h3>⚠️ Avertissement Médical et Légal Important</h3>
            <p>
              <strong>PetsMatch n'est pas un service vétérinaire.</strong> La plateforme ne fournit aucun conseil 
              médical, vétérinaire ou reproductif. Toutes les informations concernant la reproduction sont à titre 
              informatif uniquement et ne remplacent en aucun cas l'avis d'un professionnel de santé animale qualifié.
            </p>
            <p>
              <strong>AVANT TOUTE SAILLIE, VOUS DEVEZ IMPÉRATIVEMENT :</strong>
            </p>
            <ul>
              <li><strong>Consulter un vétérinaire</strong> pour vérifier l'état de santé général des animaux</li>
              <li><strong>Effectuer des tests de santé</strong> (tests génétiques, dépistage de maladies, etc.)</li>
              <li><strong>Vérifier les antécédents médicaux</strong> et génétiques des deux animaux</li>
              <li><strong>Obtenir un certificat vétérinaire</strong> attestant de l'aptitude à la reproduction</li>
              <li><strong>Vérifier les vaccinations</strong> et traitements antiparasitaires à jour</li>
            </ul>
          </div>

          <h3>6.1 Consentement et responsabilité</h3>
          <p>
            Pour toute saillie organisée via PetsMatch, vous devez :
          </p>
          <ul>
            <li>Obtenir le consentement explicite écrit de tous les propriétaires concernés</li>
            <li>Vérifier l'état de santé et les antécédents génétiques des animaux</li>
            <li>Établir un accord écrit détaillé concernant les modalités (prix, garde des petits, responsabilités, etc.)</li>
            <li>Respecter les réglementations locales sur l'élevage et la reproduction animale</li>
            <li>Consulter un vétérinaire avant et après toute saillie</li>
            <li>Souscrire une assurance responsabilité civile adaptée</li>
          </ul>

          <h3>6.2 Limitation de responsabilité</h3>
          <p>
            <strong>PetsMatch n'intervient pas dans les négociations, accords ou transactions liés aux saillies.</strong> 
            La Plateforme agit uniquement comme intermédiaire technique et décline toute responsabilité concernant :
          </p>
          <ul>
            <li>La santé, le bien-être ou la sécurité des animaux et des portées</li>
            <li>Les complications médicales, maladies ou décès liés à la reproduction</li>
            <li>Les accords financiers, de garde ou de propriété des petits</li>
            <li>Les litiges entre propriétaires concernant les modalités de saillie</li>
            <li>Les conséquences médicales, légales ou financières des saillies</li>
            <li>La conformité aux réglementations locales ou nationales</li>
            <li>Les dommages causés aux animaux, aux personnes ou aux biens</li>
          </ul>
          <p>
            <strong>Vous êtes seul responsable</strong> de toutes les décisions et actions liées à la reproduction 
            de votre animal. PetsMatch ne peut être tenu responsable d'aucun dommage, perte ou préjudice résultant 
            d'une saillie organisée via la Plateforme.
          </p>
        </section>

        <section>
          <h2>7. Activités et événements</h2>
          <p>
            Les activités organisées via PetsMatch (promenades, rencontres, etc.) sont sous la responsabilité 
            exclusive des organisateurs. PetsMatch ne garantit pas :
          </p>
          <ul>
            <li>La sécurité des lieux ou des activités</li>
            <li>Le comportement des participants ou de leurs animaux</li>
            <li>Les conditions météorologiques ou environnementales</li>
            <li>La conformité aux réglementations locales</li>
          </ul>
          <p>
            Les participants aux activités le font à leurs propres risques. 
            Il est recommandé de vérifier les assurances responsabilité civile et de souscrire une assurance adaptée.
          </p>
        </section>

        <section>
          <h2>8. Messagerie et communication</h2>
          <p>
            La messagerie PetsMatch est destinée à la communication entre utilisateurs dans le cadre de la Plateforme. 
            Il est interdit d'utiliser la messagerie pour :
          </p>
          <ul>
            <li>Envoyer du spam, des publicités non sollicitées ou des contenus commerciaux</li>
            <li>Harceler, menacer ou intimider d'autres utilisateurs</li>
            <li>Partager des informations personnelles sensibles</li>
            <li>Organiser des activités en dehors de la Plateforme de manière frauduleuse</li>
          </ul>
          <p>
            PetsMatch se réserve le droit de modérer les conversations et de suspendre ou bannir 
            les utilisateurs violant ces règles.
          </p>
        </section>

        <section>
          <h2>9. Modération et sanctions</h2>
          <h3>9.1 Système de modération</h3>
          <p>
            PetsMatch met en œuvre un système de modération automatique et manuelle pour assurer la sécurité 
            et le respect des règles. Les comportements interdits peuvent entraîner :
          </p>
          <ul>
            <li><strong>Bannissement immédiat</strong> : violence, exploitation animale, harcèlement grave, fraude</li>
            <li><strong>Suspension temporaire</strong> : comportements inappropriés répétés, violation des règles</li>
            <li><strong>Avertissements</strong> : premières infractions mineures</li>
          </ul>

          <h3>9.2 Signalements</h3>
          <p>
            Vous pouvez signaler tout comportement inapproprié via le système de signalement de la Plateforme. 
            Les signalements sont traités dans les meilleurs délais par notre équipe de modération.
          </p>
        </section>

        <section>
          <h2>10. Propriété intellectuelle</h2>
          <p>
            Tous les contenus de la Plateforme (textes, images, logos, design, code) sont la propriété 
            exclusive de PetsMatch ou de ses partenaires. Vous vous engagez à ne pas :
          </p>
          <ul>
            <li>Reproduire, copier ou utiliser les contenus sans autorisation</li>
            <li>Modifier, adapter ou créer des œuvres dérivées</li>
            <li>Utiliser les contenus à des fins commerciales</li>
          </ul>
          <p>
            En publiant du contenu sur PetsMatch, vous accordez à PetsMatch une licence non exclusive, 
            mondiale et gratuite pour utiliser, afficher et distribuer ce contenu dans le cadre de la Plateforme.
          </p>
        </section>

        <section>
          <h2>11. Protection des données personnelles</h2>
          <p>
            La collecte et le traitement de vos données personnelles sont régis par notre 
            <a href="/legal/privacy">Politique de Confidentialité</a>, conforme au RGPD.
          </p>
        </section>

        <section>
          <h2>12. Limitation de responsabilité</h2>
          
          <div className="warning-box">
            <h3>⚠️ Décharge de Responsabilité Globale</h3>
            <p>
              <strong>PetsMatch est fourni "en l'état" sans garantie d'aucune sorte, expresse ou implicite.</strong> 
              En utilisant la Plateforme, vous reconnaissez et acceptez que :
            </p>
            <ul>
              <li>PetsMatch <strong>n'organise pas, ne supervise pas et ne garantit pas</strong> les rencontres, saillies ou activités</li>
              <li>Vous êtes <strong>seul responsable</strong> de toutes les rencontres et activités organisées via la Plateforme</li>
              <li>PetsMatch <strong>n'est pas responsable</strong> des dommages causés par votre animal ou par d'autres animaux</li>
              <li>Vous devez <strong>souscrire une assurance responsabilité civile</strong> adaptée</li>
            </ul>
          </div>

          <p>
            La Plateforme décline expressément toute responsabilité concernant :
          </p>
          <ul>
            <li><strong>Dommages aux animaux</strong> : blessures, morsures, maladies, décès, complications médicales</li>
            <li><strong>Dommages aux personnes</strong> : blessures, morsures, accidents, préjudices corporels ou moraux</li>
            <li><strong>Dommages matériels</strong> : destruction, dégradation de biens, pertes financières</li>
            <li><strong>Rencontres et activités</strong> : incidents, accidents, litiges entre utilisateurs</li>
            <li><strong>Saillies et reproduction</strong> : complications médicales, problèmes de santé, litiges sur les modalités</li>
            <li><strong>Fraudes et escroqueries</strong> : transactions frauduleuses, fausses identités, contenus trompeurs</li>
            <li><strong>Données et services</strong> : pertes de données, interruptions de service, erreurs techniques</li>
            <li><strong>Contenus utilisateurs</strong> : exactitude des informations, photos, descriptions</li>
            <li><strong>Conformité légale</strong> : respect des réglementations locales, nationales ou internationales</li>
          </ul>
          <p>
            <strong>Dans la mesure permise par la loi, la responsabilité totale de PetsMatch est limitée au montant 
            que vous avez payé pour utiliser la Plateforme au cours des 12 derniers mois, ou à 0€ si l'utilisation est gratuite.</strong>
          </p>
          <p>
            Cette limitation de responsabilité s'applique même si PetsMatch a été informé de la possibilité de tels dommages.
          </p>
        </section>

        <section>
          <h2>13. Résiliation</h2>
          <h3>13.1 Résiliation par l'utilisateur</h3>
          <p>
            Vous pouvez résilier votre compte à tout moment depuis les paramètres de votre profil. 
            La suppression de votre compte entraîne la suppression de vos données personnelles, 
            conformément à notre Politique de Confidentialité.
          </p>

          <h3>13.2 Résiliation par PetsMatch</h3>
          <p>
            PetsMatch se réserve le droit de suspendre ou résilier votre compte à tout moment, 
            sans préavis, en cas de violation des présentes CGU ou de comportement inapproprié.
          </p>
        </section>

        <section>
          <h2>14. Modifications des CGU</h2>
          <p>
            PetsMatch se réserve le droit de modifier les présentes CGU à tout moment. 
            Les modifications entrent en vigueur dès leur publication sur la Plateforme. 
            Votre utilisation continue de PetsMatch après modification vaut acceptation des nouvelles CGU.
          </p>
        </section>

        <section>
          <h2>15. Droit applicable et juridiction</h2>
          <p>
            Les présentes CGU sont régies par le droit français. 
            En cas de litige, et à défaut d'accord amiable, les tribunaux français seront seuls compétents.
          </p>
        </section>

        <section>
          <h2>16. Contact</h2>
          <p>
            Pour toute question concernant les présentes CGU, vous pouvez nous contacter via les 
            <a href="/legal/mentions">Mentions Légales</a>.
          </p>
        </section>
      </div>
    </div>
  )
}

