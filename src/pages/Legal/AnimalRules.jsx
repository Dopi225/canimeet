import './Legal.scss'

export default function AnimalRules() {
  return (
    <div className="legal-page">
      <div className="container">
        <h1>Règles Animales & Bonnes Pratiques</h1>
        <p className="last-updated">Dernière mise à jour : {new Date().toLocaleDateString('fr-FR')}</p>

        <section className="warning-box">
          <h2>⚠️ Avertissement Important</h2>
          <p>
            Les informations contenues dans cette page sont des recommandations générales. 
            Elles ne constituent pas des conseils vétérinaires professionnels. 
            Consultez toujours un vétérinaire qualifié pour toute question concernant la santé, 
            le bien-être ou la reproduction de votre animal.
          </p>
        </section>

        <section>
          <h2>1. Règles sanitaires essentielles</h2>
          <h3>1.1 Vaccinations obligatoires</h3>
          <p>
            Avant toute rencontre ou saillie, votre animal doit être :
          </p>
          <ul>
            <li><strong>À jour de ses vaccinations</strong> : vaccins de base (rage, CHPP pour chiens, etc.)</li>
            <li><strong>Vermifugé récemment</strong> : traitement antiparasitaire à jour</li>
            <li><strong>En bonne santé générale</strong> : pas de signes de maladie</li>
            <li><strong>Exempt de parasites externes</strong> : puces, tiques, etc.</li>
          </ul>
          <p>
            <strong>Recommandation :</strong> Demandez à voir le carnet de santé ou les certificats 
            de vaccination avant toute rencontre. Ne rencontrez pas d'animaux dont l'état de santé 
            n'est pas vérifié.
          </p>

          <h3>1.2 Tests de santé recommandés</h3>
          <p>Pour les saillies, il est fortement recommandé de réaliser :</p>
          <ul>
            <li><strong>Tests génétiques</strong> : dépistage des maladies héréditaires</li>
            <li><strong>Tests de dépistage</strong> : maladies transmissibles (brucellose, etc.)</li>
            <li><strong>Examen vétérinaire préalable</strong> : vérification de l'aptitude à la reproduction</li>
            <li><strong>Certificat de bonne santé</strong> : délivré par un vétérinaire</li>
          </ul>
        </section>

        <section>
          <h2>2. Consentement et responsabilité pour les saillies</h2>
          <h3>2.1 Consentement explicite</h3>
          <p>
            Toute saillie organisée via PetsMatch nécessite :
          </p>
          <ul>
            <li>Le <strong>consentement écrit</strong> de tous les propriétaires concernés</li>
            <li>Un <strong>accord clair</strong> sur les modalités (prix, garde des petits, etc.)</li>
            <li>La <strong>vérification de l'âge</strong> et de la maturité des animaux</li>
            <li>La <strong>consultation préalable d'un vétérinaire</strong></li>
          </ul>

          <h3>2.2 Accord écrit recommandé</h3>
          <p>
            Nous recommandons fortement de rédiger un accord écrit incluant :
          </p>
          <ul>
            <li>Les identités des propriétaires et des animaux</li>
            <li>Les modalités financières (prix de saillie, garde, etc.)</li>
            <li>Les responsabilités en cas de complications</li>
            <li>Les modalités de garde et de sélection des petits</li>
            <li>Les garanties sanitaires</li>
            <li>La date et le lieu de la saillie</li>
          </ul>

          <h3>2.3 Responsabilité</h3>
          <p>
            <strong>Important :</strong> PetsMatch n'intervient pas dans les négociations, 
            accords ou transactions liés aux saillies. Vous êtes entièrement responsable de :
          </p>
          <ul>
            <li>La santé et le bien-être des animaux</li>
            <li>Les accords financiers ou contractuels</li>
            <li>Les conséquences médicales ou légales</li>
            <li>La conformité aux réglementations locales sur l'élevage</li>
          </ul>
        </section>

        <section>
          <h2>3. Règles lors des rencontres</h2>
          <h3>3.1 Supervision obligatoire</h3>
          <p>
            <strong>Toutes les rencontres entre animaux doivent être supervisées par un adulte responsable.</strong>
          </p>
          <ul>
            <li>Ne laissez jamais des animaux seuls ensemble sans surveillance</li>
            <li>Restez présent et attentif pendant toute la durée de la rencontre</li>
            <li>Soyez prêt à intervenir en cas de problème</li>
            <li>Gardez les animaux en laisse si nécessaire</li>
          </ul>

          <h3>3.2 Lieux de rencontre sécurisés</h3>
          <p>Choisissez des lieux :</p>
          <ul>
            <li><strong>Sécurisés</strong> : clôturés, sans danger</li>
            <li><strong>Appropriés</strong> : adaptés au type et à la taille des animaux</li>
            <li><strong>Propres</strong> : hygiéniques et entretenus</li>
            <li><strong>Accessibles</strong> : faciles d'accès en cas d'urgence</li>
          </ul>

          <h3>3.3 Première rencontre</h3>
          <p>Pour une première rencontre, nous recommandons :</p>
          <ul>
            <li>Un lieu neutre (ni chez l'un ni chez l'autre)</li>
            <li>Une durée limitée (15-30 minutes)</li>
            <li>La présence des deux propriétaires</li>
            <li>Des animaux en laisse si nécessaire</li>
            <li>Une observation attentive du comportement</li>
          </ul>

          <h3>3.4 Signes d'alerte</h3>
          <p>
            Si vous observez ces signes, <strong>interrompez immédiatement la rencontre</strong> :
          </p>
          <ul>
            <li>Agressivité, grognements, postures de défense</li>
            <li>Signes de stress ou de peur</li>
            <li>Comportement inhabituel ou anormal</li>
            <li>Blessures ou signes de douleur</li>
          </ul>
        </section>

        <section>
          <h2>4. Bien-être animal</h2>
          <h3>4.1 Respect des besoins</h3>
          <p>Assurez-vous que votre animal :</p>
          <ul>
            <li>A accès à de l'eau fraîche</li>
            <li>Peut se reposer si nécessaire</li>
            <li>N'est pas soumis à un stress excessif</li>
            <li>Est dans un environnement adapté à ses besoins</li>
          </ul>

          <h3>4.2 Conditions météorologiques</h3>
          <p>
            Adaptez les rencontres aux conditions météorologiques :
          </p>
          <ul>
            <li>Évitez les températures extrêmes (chaleur excessive, froid intense)</li>
            <li>Prévoyez un abri en cas de pluie</li>
            <li>Protégez les animaux sensibles (jeunes, âgés, malades)</li>
          </ul>

          <h3>4.3 Fatigue et limites</h3>
          <p>
            Respectez les limites de votre animal :
          </p>
          <ul>
            <li>Ne forcez pas un animal fatigué ou réticent</li>
            <li>Limitez la durée des activités selon l'âge et la condition physique</li>
            <li>Observez les signes de fatigue et arrêtez si nécessaire</li>
          </ul>
        </section>

        <section>
          <h2>5. Reproduction responsable</h2>
          <h3>5.1 Critères d'éligibilité</h3>
          <p>Un animal ne devrait être utilisé pour la reproduction que si :</p>
          <ul>
            <li>Il est en <strong>excellente santé</strong></li>
            <li>Il a atteint la <strong>maturité sexuelle</strong> (âge approprié selon l'espèce)</li>
            <li>Il n'a pas de <strong>maladies héréditaires</strong> connues</li>
            <li>Il a un <strong>tempérament stable</strong> et équilibré</li>
            <li>Il respecte les <strong>standards de race</strong> (si applicable)</li>
          </ul>

          <h3>5.2 Contre-indications</h3>
          <p>
            Ne faites pas reproduire un animal qui :
          </p>
          <ul>
            <li>Est trop jeune ou trop âgé</li>
            <li>Présente des problèmes de santé</li>
            <li>A des antécédents de maladies génétiques</li>
            <li>A un tempérament agressif ou instable</li>
            <li>N'a pas été testé pour les maladies transmissibles</li>
          </ul>

          <h3>5.3 Suivi vétérinaire</h3>
          <p>
            Pour toute saillie, assurez-vous de :
          </p>
          <ul>
            <li>Consulter un vétérinaire <strong>avant</strong> la saillie</li>
            <li>Suivre la gestation avec un vétérinaire</li>
            <li>Prévoir les soins post-partum</li>
            <li>Avoir un plan d'urgence en cas de complications</li>
          </ul>
        </section>

        <section>
          <h2>6. Activités et promenades</h2>
          <h3>6.1 Organisation responsable</h3>
          <p>Lors de l'organisation d'une activité :</p>
          <ul>
            <li>Indiquez clairement le niveau requis (débutant, confirmé, etc.)</li>
            <li>Précisez les conditions (durée, difficulté, équipement nécessaire)</li>
            <li>Limitez le nombre de participants si nécessaire</li>
            <li>Vérifiez que tous les animaux sont à jour de leurs vaccinations</li>
          </ul>

          <h3>6.2 Participation</h3>
          <p>Avant de participer à une activité :</p>
          <ul>
            <li>Vérifiez que votre animal est apte à participer</li>
            <li>Respectez les règles et consignes de l'organisateur</li>
            <li>Restez vigilant et supervisez votre animal</li>
            <li>Respectez les autres participants et leurs animaux</li>
          </ul>
        </section>

        <section>
          <h2>7. Assurance et responsabilité civile</h2>
          <p>
            <strong>Recommandation importante :</strong> Souscrivez une assurance responsabilité civile 
            couvrant les dommages que votre animal pourrait causer. Vérifiez que votre assurance couvre :
          </p>
          <ul>
            <li>Les dommages causés aux personnes</li>
            <li>Les dommages causés aux autres animaux</li>
            <li>Les dommages matériels</li>
            <li>Les activités organisées via PetsMatch</li>
          </ul>
          <p>
            PetsMatch décline toute responsabilité concernant les dommages survenus lors de rencontres 
            ou activités organisées via la Plateforme.
          </p>
        </section>

        <section>
          <h2>8. Conseils vétérinaires</h2>
          <p className="disclaimer">
            <strong>Disclaimer :</strong> Les informations fournies sur PetsMatch concernant la santé, 
            le bien-être ou la reproduction des animaux sont à titre informatif uniquement. 
            Elles ne constituent pas des conseils vétérinaires professionnels.
          </p>
          <p>
            Pour toute question concernant :
          </p>
          <ul>
            <li>La santé de votre animal</li>
            <li>Les vaccinations ou traitements</li>
            <li>La reproduction ou la gestation</li>
            <li>Le comportement ou le bien-être</li>
          </ul>
          <p>
            <strong>Consultez toujours un vétérinaire qualifié.</strong>
          </p>
        </section>

        <section>
          <h2>9. Réglementations locales</h2>
          <p>
            Assurez-vous de respecter toutes les réglementations locales concernant :
          </p>
          <ul>
            <li>L'élevage et la reproduction d'animaux</li>
            <li>Les vaccinations obligatoires</li>
            <li>Les permis ou autorisations nécessaires</li>
            <li>Les restrictions sur certaines races</li>
            <li>Les règles de détention d'animaux</li>
          </ul>
          <p>
            Les réglementations varient selon les pays, régions et communes. 
            Renseignez-vous auprès des autorités compétentes.
          </p>
        </section>

        <section>
          <h2>10. En cas d'urgence</h2>
          <p>
            En cas d'urgence lors d'une rencontre ou activité :
          </p>
          <ol>
            <li><strong>Sécurisez la situation</strong> : séparez les animaux si nécessaire</li>
            <li><strong>Appelez un vétérinaire d'urgence</strong> : gardez les numéros à portée de main</li>
            <li><strong>Contactez les services d'urgence</strong> : si des personnes sont blessées</li>
            <li><strong>Signalez l'incident</strong> : via le système de signalement PetsMatch</li>
          </ol>
        </section>

        <section>
          <h2>11. Contact</h2>
          <p>
            Pour toute question concernant ces règles, consultez :
          </p>
          <ul>
            <li>Votre vétérinaire pour les questions de santé</li>
            <li>Les autorités compétentes pour les réglementations</li>
            <li>Notre <a href="/legal/moderation">Politique de Modération</a> pour les comportements inappropriés</li>
            <li>Les <a href="/legal/mentions">Mentions Légales</a> pour les questions légales</li>
          </ul>
        </section>
      </div>
    </div>
  )
}

