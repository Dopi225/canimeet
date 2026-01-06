# 🗺️ VISION PRODUIT & PARCOURS UTILISATEUR - CaniMeet

**Date** : 2025-01-27  
**Rôle** : Product Designer & Product Manager Senior  
**Objectif** : Définir l'expérience utilisateur complète de CaniMeet

---

## 📖 VISION PRODUIT

CaniMeet transforme la promenade d'un chien en opportunité sociale naturelle et sécurisée. Contrairement aux apps de matching classiques qui créent de la friction et de l'anxiété, CaniMeet s'appuie sur un moment réel et authentique : la balade. L'utilisateur ouvre l'app, voit instantanément qui est en balade autour de lui via une carte vivante, et peut créer une rencontre réelle en quelques secondes. La valeur n'est pas dans le matching algorithmique ou le swipe infini, mais dans la transparence de l'activité locale et la simplicité de la connexion. Chaque interaction (like, match, message) est justifiée par un contexte réel : "Je suis en balade maintenant, je vois quelqu'un de compatible, je like, on match, on se rencontre." L'app reste utile même avec peu d'utilisateurs car elle montre l'activité locale réelle, pas une illusion de choix infini. La sécurité est intégrée par le design : positions floutées, visibilité conditionnelle à l'état "en balade", consentement mutuel obligatoire. CaniMeet n'est pas une app de rencontre, c'est une app de balade sociale qui crée des rencontres comme effet secondaire naturel.

---

## 🚶 PARCOURS UTILISATEUR ÉTAPE PAR ÉTAPE

### PHASE 1 : PREMIER CONTACT (0-2 minutes)

#### Étape 1 : Landing / Découverte (0-30 secondes)
**Proposition de valeur perçue** : "Je peux voir qui est en balade autour de moi, maintenant."

**Écran** : Landing page minimaliste
- **Micro-copy** : "Voir qui promène son chien près de vous"
- **CTA unique** : "Découvrir la carte" (sans inscription)
- **Valeur immédiate** : Afficher la carte en mode visiteur avec zones d'activité anonymes
- **Objectif** : Montrer la valeur avant de demander l'inscription

**État utilisateur** : Visiteur non authentifié
- Peut voir les zones d'activité (densité)
- Ne peut pas voir les profils individuels
- Ne peut pas liker
- **Frustration acceptable** : "Je dois m'inscrire pour liker" → C'est normal, c'est la sécurité

#### Étape 2 : Inscription ultra-rapide (30 secondes - 2 minutes)
**Proposition de valeur perçue** : "En 2 minutes, je peux commencer à rencontrer des chiens compatibles."

**Écran** : Formulaire minimal
- Email + Mot de passe (ou OAuth social)
- **Micro-copy** : "Créez votre compte en 2 minutes"
- **Valeur immédiate** : Pas de questions inutiles, juste l'essentiel
- **Objectif** : Réduire la friction au maximum

**État utilisateur** : Utilisateur authentifié, pas encore de profil animal
- Peut voir la carte avec plus de détails
- Ne peut toujours pas liker (besoin d'un profil animal)

#### Étape 3 : Création du profil animal (1-2 minutes)
**Proposition de valeur perçue** : "Mon chien peut maintenant rencontrer d'autres chiens."

**Écran** : Formulaire simplifié
- Photo du chien (optionnel au début)
- Nom du chien
- Type/Race (optionnel)
- **Micro-copy** : "Ajoutez votre chien pour commencer"
- **Valeur immédiate** : Dès qu'un profil est créé, l'utilisateur peut liker
- **Objectif** : Le profil animal est le vrai profil, pas le profil utilisateur

**État utilisateur** : Utilisateur avec profil animal
- Peut voir tous les profils sur la carte
- Peut liker (max 2/jour depuis la carte)
- Peut démarrer une balade

**Gratification rapide** : Dès qu'un profil animal est créé, l'utilisateur voit immédiatement les autres chiens sur la carte

---

### PHASE 2 : PREMIÈRE UTILISATION (2-5 minutes)

#### Étape 4 : Découverte de la carte (première ouverture)
**Proposition de valeur perçue** : "Je vois instantanément l'activité autour de moi."

**Écran** : Carte vivante (page d'accueil)
- **Micro-copy** : "🔒 Nous montrons des zones actives, pas des positions exactes"
- **Valeur immédiate** : 
  - Si utilisateurs en balade : Markers floutés visibles
  - Si zones d'activité : Cercles de densité visibles
  - Si rien : Message rassurant "Personne en balade pour le moment, mais l'activité arrive bientôt"
- **Objectif** : L'utilisateur comprend en 5 secondes ce qu'il peut faire

**États possibles** :
1. **Carte avec activité** : Markers/zones visibles → Gratification immédiate
2. **Carte vide mais zones de densité** : "X personnes disponibles aujourd'hui dans cette zone" → Utile même sans balade active
3. **Carte complètement vide** : Message rassurant + CTA "Démarrer ma première balade"

**Frustration acceptable** : "Il n'y a personne" → Acceptable car c'est la réalité, pas une illusion

#### Étape 5 : Compréhension de l'état "en balade"
**Proposition de valeur perçue** : "Quand je suis en balade, je deviens visible et je peux rencontrer."

**Écran** : CTA flottant "Je suis en balade"
- **Micro-copy** : "Démarrer ma balade" (1 clic)
- **Valeur immédiate** : Dès le clic, l'utilisateur apparaît sur la carte (position floutée)
- **Objectif** : L'utilisateur comprend que la visibilité = être en balade

**État utilisateur** : En balade (walking_now)
- Visible sur la carte avec position floutée
- Peut voir les autres en balade
- Peut liker depuis la carte
- **Gratification rapide** : Apparition immédiate sur la carte après démarrage

---

### PHASE 3 : INTERACTION SOCIALE (5-15 minutes)

#### Étape 6 : Découverte d'un profil compatible
**Proposition de valeur perçue** : "Je vois un chien compatible en balade près de moi, je peux le liker."

**Écran** : Carte avec popup de profil
- **Micro-copy** : "Compatible avec [Nom du chien]"
- **Informations affichées** :
  - Photo du chien
  - Nom du chien
  - Distance (approximative)
  - Durée de la balade
  - Compatibilité (si calculée)
- **CTA** : Bouton "Like" (si limite non atteinte)
- **Objectif** : L'utilisateur comprend pourquoi il devrait liker

**Justification produit du like** :
- Le like n'est pas gratuit (max 2/jour) → Crée de la valeur
- Le like est contextuel (depuis la carte) → Moment réel
- Le like est réversible (pas de swipe définitif) → Moins d'anxiété

**Frustration acceptable** : "J'ai déjà liké 2 fois aujourd'hui" → Acceptable car crée de la rareté

#### Étape 7 : Match réciproque
**Proposition de valeur perçue** : "On s'est likés mutuellement, on peut maintenant discuter."

**Écran** : Notification de match + Ouverture automatique du chat
- **Micro-copy** : "🎉 Match ! Vous pouvez maintenant discuter"
- **Valeur immédiate** : Le chat s'ouvre automatiquement
- **Objectif** : Réduire la friction entre match et première conversation

**État utilisateur** : Match actif
- Peut envoyer des messages
- Peut voir le profil complet (maintenant que match)
- Peut proposer une activité
- **Gratification rapide** : Match = Ouverture immédiate du chat

**Justification produit du match** :
- Le match nécessite un like réciproque → Consentement mutuel
- Le match ouvre la messagerie → Pas de friction
- Le match est contextuel (tous les deux en balade) → Moment réel

#### Étape 8 : Première conversation
**Proposition de valeur perçue** : "Je peux discuter avec quelqu'un que j'ai rencontré en balade."

**Écran** : Chat conversation
- **Micro-copy** : "Vous vous êtes rencontrés en balade"
- **Suggestions de messages** :
  - "Salut ! On s'est croisés en balade ?"
  - "Ton chien a l'air super sympa !"
  - "On pourrait se revoir ?"
- **Objectif** : Faciliter la première conversation

**Justification produit de la messagerie** :
- La messagerie n'est accessible qu'après match → Sécurité
- La messagerie est contextuelle (rencontre en balade) → Conversation naturelle
- La messagerie peut mener à une activité → Prolongation de la rencontre

---

### PHASE 4 : PROLONGATION (post-rencontre)

#### Étape 9 : Création d'une activité
**Proposition de valeur perçue** : "Je peux organiser une balade avec quelqu'un que j'ai rencontré."

**Écran** : Formulaire d'activité
- **Micro-copy** : "Organiser une balade avec [Nom du chien]"
- **Informations** :
  - Date et heure
  - Lieu (géocodage)
  - Description (optionnel)
- **Objectif** : Transformer un match en rencontre réelle

**Justification produit des activités** :
- Les activités prolongent les rencontres hors temps réel → Valeur ajoutée
- Les activités sont secondaires (post-match) → Ne polluent pas le flow principal
- Les activités sont optionnelles → Pas de friction

---

## 🔄 SCHÉMA LOGIQUE DES FLUX PRINCIPAUX

### FLUX 1 : Découverte → Inscription → Première balade

```
[Landing]
    ↓
[Voir carte en visiteur] → Zones d'activité visibles
    ↓
[Inscription] → 2 minutes max
    ↓
[Création profil animal] → 1-2 minutes
    ↓
[Carte vivante] → Page d'accueil
    ↓
[CTA "Je suis en balade"] → 1 clic
    ↓
[Visible sur la carte] → Position floutée
    ↓
[Voir autres en balade] → Markers floutés
    ↓
[Like un profil] → Max 2/jour
    ↓
[Match si réciproque] → Notification + Chat ouvert
    ↓
[Conversation] → Messages
    ↓
[Créer activité] → Optionnel
```

### FLUX 2 : Utilisation récurrente (app réflexe)

```
[Ouverture app]
    ↓
[Carte vivante] → Page d'accueil (toujours)
    ↓
[Voir activité] → Zones ou markers
    ↓
[Si en balade] → Visible + Peut liker
    ↓
[Si pas en balade] → Peut démarrer balade
    ↓
[Like → Match → Chat] → Flow principal
```

### FLUX 3 : États utilisateur

```
[Non authentifié]
    ↓
[Authentifié sans profil animal]
    ↓
[Authentifié avec profil animal]
    ↓
[En balade] → walking_now
    ↓
[Disponible aujourd'hui] → available_today (zones de densité)
    ↓
[Balade planifiée] → planned (optionnel)
    ↓
[Offline] → invisible
```

### FLUX 4 : Interactions sociales

```
[Voir profil sur carte]
    ↓
[Like] → Max 2/jour depuis carte
    ↓
[Si like réciproque] → Match
    ↓
[Match] → Chat ouvert automatiquement
    ↓
[Conversation] → Messages
    ↓
[Créer activité] → Optionnel
```

---

## 🎯 DÉCISIONS PRODUIT CLÉS + JUSTIFICATION

### 1. La carte vivante est la page d'accueil
**Décision** : Après connexion, l'utilisateur arrive directement sur la carte, pas sur une page "Home"
**Justification** : 
- La valeur est dans la carte, pas dans un menu
- L'utilisateur comprend immédiatement ce qu'il peut faire
- Réduit le nombre de clics au strict minimum
- Aligne avec la vision "carte vivante = cœur de l'app"

### 2. Pas de swipe infini
**Décision** : Supprimer complètement la page Matching avec swipe
**Justification** :
- Le swipe crée de l'anxiété et de la friction
- Le swipe est hors contexte (pas de moment réel)
- Le like depuis la carte est plus contextuel et naturel
- Réduit la complexité de l'app

### 3. Visibilité conditionnée à l'état "en balade"
**Décision** : Seuls les utilisateurs en balade (walking_now) sont visibles comme markers individuels
**Justification** :
- Crée un moment réel et authentique
- Réduit le stalking et les interactions non désirées
- Aligne avec la proposition de valeur "rencontre en balade"
- Les zones de densité montrent l'activité sans exposer les positions

### 4. Zones de densité au lieu de positions exactes
**Décision** : Afficher des zones d'activité agrégées, pas des positions individuelles
**Justification** :
- Sécurité et privacy by design
- Montre l'activité même avec peu d'utilisateurs
- Empêche le tracking et le stalking
- L'utilisateur comprend qu'il y a de l'activité sans voir où exactement

### 5. Like limité à 2/jour depuis la carte
**Décision** : Maximum 2 likes par jour depuis la carte
**Justification** :
- Crée de la rareté et de la valeur
- Évite le spam et les likes non réfléchis
- Force l'utilisateur à être sélectif
- Aligne avec la vision "moins de features = plus de valeur"

### 6. Match = Ouverture automatique du chat
**Décision** : Dès qu'un match se produit, le chat s'ouvre automatiquement
**Justification** :
- Réduit la friction entre match et conversation
- L'utilisateur sait immédiatement quoi faire
- Augmente le taux de première conversation
- Aligne avec la vision "instantanéité"

### 7. Pas de messagerie sans match
**Décision** : La messagerie n'est accessible qu'après un match réciproque
**Justification** :
- Sécurité : pas de messages non désirés
- Consentement mutuel obligatoire
- Réduit le spam et le harcèlement
- Aligne avec la vision "sécurité par le design"

### 8. Onboarding ultra-court (≤ 2 minutes)
**Décision** : Inscription + Création profil animal en maximum 2 minutes
**Justification** :
- Réduit la friction d'entrée
- L'utilisateur voit la valeur rapidement
- Aligne avec la vision "utile dès la première ouverture"
- Moins de champs = moins d'abandon

### 9. Activités secondaires (post-rencontre)
**Décision** : Les activités sont accessibles uniquement après un match
**Justification** :
- Ne pollue pas le flow principal (carte → balade → like → match)
- Prolonge les rencontres hors temps réel
- Optionnel, pas obligatoire
- Aligne avec la vision "activités pour prolonger les rencontres"

### 10. Micro-copy de sécurité visible
**Décision** : Afficher "🔒 Nous montrons des zones actives, pas des positions exactes" sur la carte
**Justification** :
- Transparence sur la privacy
- Rassure l'utilisateur
- Intègre la sécurité par le design
- Aligne avec la vision "sécurité perçue"

---

## ✅ CHECKLIST FINALE : "EST-CE QUE LA VALEUR EST PERÇUE ?"

### À chaque étape du parcours

#### Landing / Découverte
- [x] L'utilisateur comprend en 5 secondes ce que fait l'app
- [x] La valeur est visible avant l'inscription (carte en visiteur)
- [x] Le CTA est clair et unique
- [x] Pas de friction inutile

#### Inscription
- [x] Le formulaire est minimal (≤ 2 minutes)
- [x] Pas de questions inutiles
- [x] L'utilisateur voit la valeur rapidement après inscription

#### Création profil animal
- [x] Le formulaire est simple et rapide
- [x] Dès qu'un profil est créé, l'utilisateur peut liker
- [x] Gratification immédiate (voir les autres chiens)

#### Carte vivante (page d'accueil)
- [x] L'utilisateur comprend en 5 secondes ce qu'il peut faire
- [x] La carte est utile même avec peu d'utilisateurs (zones de densité)
- [x] La carte est utile même si personne n'est en balade (message rassurant)
- [x] Le micro-copy de sécurité est visible
- [x] Le CTA "Je suis en balade" est clair et visible

#### État "en balade"
- [x] L'utilisateur comprend qu'il devient visible en démarrant une balade
- [x] L'apparition sur la carte est immédiate (gratification rapide)
- [x] La position est floutée (sécurité perçue)

#### Like depuis la carte
- [x] L'utilisateur comprend pourquoi il devrait liker (profil compatible)
- [x] La limite de 2 likes/jour est claire
- [x] Le like est contextuel (depuis la carte, en balade)
- [x] Le feedback est immédiat

#### Match
- [x] Le match est clair et gratifiant
- [x] Le chat s'ouvre automatiquement (pas de friction)
- [x] L'utilisateur sait quoi faire après un match

#### Conversation
- [x] Les suggestions de messages facilitent la première conversation
- [x] Le contexte (rencontre en balade) est visible
- [x] L'utilisateur peut créer une activité facilement

#### Activités
- [x] Les activités sont accessibles après match (sécurité)
- [x] Les activités sont optionnelles (pas de friction)
- [x] Les activités prolongent les rencontres (valeur ajoutée)

### Globalement

- [x] L'app est compréhensible en moins de 5 secondes
- [x] L'app est utile dès la première ouverture
- [x] L'app est perçue comme sécurisée
- [x] L'app est suffisamment engageante pour devenir une app réflexe
- [x] Chaque interaction est justifiée par une raison produit
- [x] La sécurité est intégrée par le design
- [x] Les moments de gratification sont rapides
- [x] Les moments de frustration sont acceptables
- [x] Les micro-copy expliquent l'app sans la surcharger
- [x] CaniMeet est différente d'une app de matching classique

---

## 🎨 MICRO-COPY PROPOSÉES

### Landing
- **Titre** : "Voir qui promène son chien près de vous"
- **Sous-titre** : "Rencontrez des compagnons de balade en temps réel"
- **CTA** : "Découvrir la carte"

### Inscription
- **Titre** : "Créez votre compte en 2 minutes"
- **Sous-titre** : "Commencez à rencontrer dès aujourd'hui"

### Création profil animal
- **Titre** : "Ajoutez votre chien"
- **Sous-titre** : "Votre chien peut maintenant rencontrer d'autres chiens"

### Carte vivante
- **Bannière sécurité** : "🔒 Nous montrons des zones actives, pas des positions exactes"
- **État vide** : "Personne en balade pour le moment, mais l'activité arrive bientôt"
- **Zones de densité** : "X personnes disponibles dans cette zone"

### CTA Balade
- **Bouton** : "Je suis en balade"
- **Tooltip** : "Devenez visible sur la carte"

### Like
- **Bouton** : "Like" (si disponible)
- **Limite atteinte** : "Vous avez déjà liké 2 fois aujourd'hui"
- **Déjà liké** : "Vous avez déjà liké ce profil"

### Match
- **Notification** : "🎉 Match ! Vous pouvez maintenant discuter"
- **Chat ouvert** : "Vous vous êtes rencontrés en balade"

### Conversation
- **Suggestion 1** : "Salut ! On s'est croisés en balade ?"
- **Suggestion 2** : "Ton chien a l'air super sympa !"
- **Suggestion 3** : "On pourrait se revoir ?"

### Activités
- **Titre** : "Organiser une balade avec [Nom du chien]"
- **Sous-titre** : "Proposez une rencontre réelle"

---

## 🚀 CE QUI REND CANIMEET DIFFÉRENTE

### vs Apps de matching classiques

1. **Contexte réel** : CaniMeet s'appuie sur un moment réel (la balade), pas sur un algorithme abstrait
2. **Transparence** : L'utilisateur voit l'activité locale réelle, pas une illusion de choix infini
3. **Simplicité** : Pas de swipe infini, pas de complexité inutile
4. **Sécurité** : Privacy by design (zones de densité, positions floutées)
5. **Instantanéité** : La valeur est perçue en 5 secondes, pas après 10 minutes de swipe
6. **Utilité même vide** : L'app reste utile même avec peu d'utilisateurs (zones de densité)
7. **Consentement mutuel** : Pas de messagerie sans match, pas de visibilité sans balade
8. **Valeur contextuelle** : Chaque interaction est justifiée par un contexte réel

### Points de différenciation clés

- **Carte vivante** : Le cœur de l'app, pas un menu
- **Zones de densité** : Montre l'activité sans exposer les positions
- **Like limité** : Crée de la rareté et de la valeur
- **Match = Chat ouvert** : Réduit la friction
- **Onboarding ultra-court** : Utile dès la première ouverture
- **Sécurité intégrée** : Privacy by design, pas une option

---

## 📊 MÉTRIQUES DE SUCCÈS

### Métriques produit
- **Time to Value** : < 5 secondes (compréhension de l'app)
- **Time to First Like** : < 2 minutes (inscription + profil animal)
- **Time to First Match** : Variable (dépend de l'activité locale)
- **Match to Message Rate** : > 80% (chat ouvert automatiquement)
- **Message to Activity Rate** : Variable (optionnel)

### Métriques engagement
- **Daily Active Users** : Utilisateurs qui ouvrent la carte
- **Walk Start Rate** : % d'utilisateurs qui démarrent une balade
- **Like Rate** : % d'utilisateurs qui likent depuis la carte
- **Match Rate** : % de likes qui deviennent des matches
- **Activity Creation Rate** : % de matches qui créent une activité

### Métriques sécurité
- **Privacy Perception** : Score de confiance sur la privacy
- **Report Rate** : % d'utilisateurs qui signalent un problème
- **Block Rate** : % d'utilisateurs qui bloquent quelqu'un

---

## 🎯 CONCLUSION

CaniMeet n'est pas une app de matching classique. C'est une app de balade sociale qui crée des rencontres comme effet secondaire naturel. La valeur est dans la transparence de l'activité locale, la simplicité de la connexion, et la sécurité intégrée par le design. Chaque décision produit est justifiée par une raison utilisateur, pas technique. L'app reste utile même avec peu d'utilisateurs car elle montre la réalité, pas une illusion. L'utilisateur comprend en 5 secondes ce qu'il peut faire, et peut créer une rencontre réelle en quelques minutes. C'est ça, la vraie valeur de CaniMeet.

---

**Document créé le 2025-01-27**  
**Version** : 1.0  
**Statut** : Finalisé

