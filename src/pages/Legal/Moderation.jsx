import './Legal.scss'

export default function Moderation() {
  return (
    <div className="legal-page">
      <div className="container">
        <h1>Politique de Modération & Sécurité</h1>
        <p className="last-updated">Dernière mise à jour : {new Date().toLocaleDateString('fr-FR')}</p>

        <section>
          <h2>1. Introduction</h2>
          <p>
            La présente Politique de Modération & Sécurité définit les règles de comportement sur PetsMatch, 
            les sanctions applicables et les procédures de signalement. Elle vise à assurer un environnement 
            sûr, respectueux et agréable pour tous les utilisateurs et leurs animaux.
          </p>
        </section>

        <section>
          <h2>2. Règles comportementales</h2>
          <h3>2.1 Respect et courtoisie</h3>
          <p>Tous les utilisateurs doivent :</p>
          <ul>
            <li>Respecter les autres utilisateurs et leurs animaux</li>
            <li>Communiquer de manière courtoise et constructive</li>
            <li>Respecter la diversité des opinions et des pratiques</li>
            <li>Être honnête dans leurs interactions</li>
          </ul>

          <h3>2.2 Authenticité</h3>
          <p>Vous devez :</p>
          <ul>
            <li>Fournir des informations exactes sur vous et vos animaux</li>
            <li>Utiliser des photos réelles et récentes</li>
            <li>Ne pas créer de faux profils ou usurper l'identité d'autrui</li>
            <li>Maintenir vos informations à jour</li>
          </ul>

          <h3>2.3 Sécurité des animaux</h3>
          <p>Vous vous engagez à :</p>
          <ul>
            <li>Assurer le bien-être et la sécurité de vos animaux</li>
            <li>Respecter les règles sanitaires et vétérinaires</li>
            <li>Superviser toutes les rencontres entre animaux</li>
            <li>Ne jamais mettre en danger un animal</li>
          </ul>
        </section>

        <section>
          <h2>3. Comportements strictement interdits</h2>
          <p>Les comportements suivants entraînent un <strong>bannissement immédiat et définitif</strong> :</p>

          <h3>3.1 Violence et maltraitance</h3>
          <ul>
            <li>Violence physique ou verbale envers des personnes</li>
            <li>Maltraitance, négligence ou exploitation d'animaux</li>
            <li>Encouragement à la violence ou à la maltraitance</li>
            <li>Publication de contenus violents ou choquants</li>
          </ul>

          <h3>3.2 Harcèlement grave</h3>
          <ul>
            <li>Harcèlement répété, menaces ou intimidation</li>
            <li>Stalking ou suivi non consenti</li>
            <li>Publication d'informations personnelles sans consentement (doxing)</li>
            <li>Harcèlement basé sur l'origine, la religion, l'orientation sexuelle, etc.</li>
          </ul>

          <h3>3.3 Exploitation animale</h3>
          <ul>
            <li>Élevage intensif ou commercial non autorisé</li>
            <li>Trafic d'animaux</li>
            <li>Utilisation d'animaux à des fins illégales</li>
            <li>Négligence grave de la santé ou du bien-être animal</li>
          </ul>

          <h3>3.4 Fraude et escroquerie</h3>
          <ul>
            <li>Escroquerie financière</li>
            <li>Faux profils ou usurpation d'identité</li>
            <li>Manipulation ou tromperie intentionnelle</li>
            <li>Utilisation de comptes multiples pour contourner les sanctions</li>
          </ul>

          <h3>3.5 Contenus illégaux</h3>
          <ul>
            <li>Contenus à caractère pédophile ou illégal</li>
            <li>Promotion d'activités illégales</li>
            <li>Violation des droits de propriété intellectuelle</li>
            <li>Diffusion de contenus diffamatoires</li>
          </ul>
        </section>

        <section>
          <h2>4. Comportements entraînant une suspension</h2>
          <p>Les comportements suivants peuvent entraîner une <strong>suspension temporaire</strong> :</p>

          <h3>4.1 Comportements inappropriés</h3>
          <ul>
            <li>Insultes, propos offensants ou grossiers</li>
            <li>Contenus à caractère sexuel inapproprié</li>
            <li>Spam ou messages non sollicités répétés</li>
            <li>Publicité non autorisée</li>
          </ul>

          <h3>4.2 Violations répétées</h3>
          <ul>
            <li>Violations répétées des règles après avertissements</li>
            <li>Non-respect des consignes de modération</li>
            <li>Comportements perturbateurs persistants</li>
          </ul>

          <h3>4.3 Faux profils animaux</h3>
          <ul>
            <li>Profils animaux avec informations manifestement fausses</li>
            <li>Photos d'animaux qui ne vous appartiennent pas</li>
            <li>Exagération ou mensonge sur les caractéristiques</li>
          </ul>
        </section>

        <section>
          <h2>5. Système d'avertissements</h2>
          <p>
            Pour les infractions mineures, PetsMatch applique un système d'avertissements progressifs :
          </p>
          <ul>
            <li><strong>1er avertissement</strong> : notification et rappel des règles</li>
            <li><strong>2ème avertissement</strong> : notification renforcée et restriction temporaire de certaines fonctionnalités</li>
            <li><strong>3ème avertissement</strong> : suspension automatique du compte pour une durée déterminée</li>
          </ul>
          <p>
            Les avertissements sont enregistrés dans votre profil et peuvent être consultés dans vos paramètres.
          </p>
        </section>

        <section>
          <h2>6. Modération automatique</h2>
          <p>
            PetsMatch utilise un système de modération automatique qui :
          </p>
          <ul>
            <li>Détecte automatiquement les messages contenant des insultes, menaces ou contenus inappropriés</li>
            <li>Masque les messages problématiques et avertit l'utilisateur</li>
            <li>Enregistre les violations pour suivi et sanctions</li>
            <li>Peut suspendre automatiquement les comptes après plusieurs violations</li>
          </ul>
          <p>
            La modération automatique fonctionne 24/7 et ne peut être contournée. 
            Tous les messages sont analysés avant et après envoi.
          </p>
        </section>

        <section>
          <h2>7. Comment signaler</h2>
          <p>Vous pouvez signaler :</p>
          <ul>
            <li><strong>Un utilisateur</strong> : comportement inapproprié, faux profil, harcèlement</li>
            <li><strong>Un animal</strong> : profil suspect, informations fausses, animal en danger</li>
            <li><strong>Une conversation</strong> : messages inappropriés, harcèlement, spam</li>
            <li><strong>Une activité</strong> : activité suspecte, organisateur inapproprié</li>
            <li><strong>Un contenu</strong> : image, texte ou média inapproprié</li>
          </ul>

          <h3>7.1 Catégories de signalement</h3>
          <ul>
            <li><strong>Harcèlement</strong> : comportement répété et non désiré</li>
            <li><strong>Fraude</strong> : escroquerie, faux profil, manipulation</li>
            <li><strong>Comportement dangereux</strong> : mise en danger d'animaux ou de personnes</li>
            <li><strong>Faux profil</strong> : informations manifestement fausses</li>
            <li><strong>Animal dangereux</strong> : animal présentant un danger sans avertissement approprié</li>
            <li><strong>Spam</strong> : messages non sollicités, publicité</li>
            <li><strong>Autre</strong> : comportement inapproprié non listé</li>
          </ul>

          <h3>7.2 Procédure de signalement</h3>
          <ol>
            <li>Cliquez sur le bouton "Signaler" disponible sur les profils, messages ou activités</li>
            <li>Sélectionnez la catégorie de signalement</li>
            <li>Remplissez une description détaillée (obligatoire)</li>
            <li>Soumettez le signalement</li>
          </ol>
          <p>
            Après signalement, la conversation ou le match concerné est automatiquement supprimé pour votre sécurité.
          </p>
        </section>

        <section>
          <h2>8. Traitement des signalements</h2>
          <h3>8.1 Délais de traitement</h3>
          <ul>
            <li><strong>Urgences (violence, danger)</strong> : traitement immédiat, sous 1 heure</li>
            <li><strong>Harcèlement grave</strong> : traitement sous 24 heures</li>
            <li><strong>Autres signalements</strong> : traitement sous 48-72 heures</li>
          </ul>

          <h3>8.2 Actions prises</h3>
          <p>Selon la gravité, notre équipe peut :</p>
          <ul>
            <li>Envoyer un avertissement à l'utilisateur signalé</li>
            <li>Suspendre temporairement le compte</li>
            <li>Bannir définitivement le compte</li>
            <li>Supprimer le contenu problématique</li>
            <li>Bloquer l'accès à certaines fonctionnalités</li>
            <li>Coopérer avec les autorités si nécessaire</li>
          </ul>

          <h3>8.3 Confidentialité</h3>
          <p>
            Les signalements sont traités de manière confidentielle. 
            L'identité du signalant n'est pas divulguée à l'utilisateur signalé, 
            sauf obligation légale ou pour la résolution d'un litige.
          </p>
        </section>

        <section>
          <h2>9. Système de blocage</h2>
          <p>
            Vous pouvez bloquer un utilisateur à tout moment. Le blocage entraîne :
          </p>
          <ul>
            <li>Impossibilité de rematcher avec cet utilisateur</li>
            <li>Impossibilité de converser</li>
            <li>Impossibilité de voir les profils de l'autre</li>
            <li>Suppression automatique des matches et conversations existants</li>
          </ul>
          <p>
            Le blocage est définitif et ne peut être annulé que par un administrateur en cas d'erreur.
          </p>
        </section>

        <section>
          <h2>10. Ce que PetsMatch ne modère pas</h2>
          <p>
            PetsMatch ne modère pas et n'intervient pas dans :
          </p>
          <ul>
            <li>Les conflits privés entre utilisateurs en dehors de la Plateforme</li>
            <li>Les litiges contractuels ou financiers liés aux saillies</li>
            <li>Les problèmes vétérinaires ou de santé animale</li>
            <li>Les différends sur la garde ou la propriété d'animaux</li>
            <li>Les activités organisées en dehors de la Plateforme</li>
          </ul>
          <p>
            Pour ces situations, nous recommandons de faire appel aux autorités compétentes 
            (police, vétérinaire, médiation, etc.).
          </p>
        </section>

        <section>
          <h2>11. Recours et contestation</h2>
          <p>
            Si vous estimez qu'une sanction vous a été injustement appliquée, vous pouvez :
          </p>
          <ol>
            <li>Contacter notre équipe de modération via les paramètres ou le support</li>
            <li>Fournir des éléments de preuve ou d'explication</li>
            <li>Demander une révision de la décision</li>
          </ol>
          <p>
            Nous examinerons votre demande dans les meilleurs délais. 
            Les décisions de bannissement définitif pour violations graves sont généralement irréversibles.
          </p>
        </section>

        <section>
          <h2>12. Coopération avec les autorités</h2>
          <p>
            En cas d'activités illégales détectées, PetsMatch :
          </p>
          <ul>
            <li>Conserve les données nécessaires pour la modération et la sécurité</li>
            <li>Peut transmettre des informations aux autorités compétentes sur demande légale</li>
            <li>Coopère avec les forces de l'ordre dans le cadre d'enquêtes</li>
            <li>Respecte les obligations légales de signalement</li>
          </ul>
        </section>

        <section>
          <h2>13. Contact</h2>
          <p>
            Pour toute question concernant la modération, contactez-nous via :
          </p>
          <ul>
            <li>Le système de signalement intégré à la Plateforme</li>
            <li>La section "Support" dans vos paramètres</li>
            <li>Les coordonnées indiquées dans les <a href="/legal/mentions">Mentions Légales</a></li>
          </ul>
        </section>
      </div>
    </div>
  )
}

