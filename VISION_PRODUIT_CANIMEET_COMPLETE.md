# 🎯 Vision Produit & Parcours Utilisateur - CaniMeet

**Date** : 2025-01-27  
**Rôle** : Product Designer & Product Manager Senior  
**Application** : CaniMeet - Application de rencontre sociale pour propriétaires d'animaux

---

## 📖 Vision Produit (1 paragraphe)

CaniMeet transforme la promenade quotidienne d'un chien en opportunité sociale naturelle et sécurisée. Contrairement aux apps de matching classiques qui créent une friction artificielle (swipe infini, attente de match), CaniMeet s'ancre dans le réel : la carte vivante montre qui est en balade maintenant, permettant des rencontres spontanées et authentiques. Le like réciproque depuis la carte autorise la discussion uniquement quand les deux propriétaires sont prêts, éliminant les messages non sollicités. Les activités prolongent ces rencontres hors temps réel, créant un écosystème où la valeur est immédiate (voir qui est proche), contextuelle (liker pendant la balade), et durable (planifier des activités futures). L'app reste utile même avec peu d'utilisateurs grâce à la visibilité des activités et la planification, et même sans personne en balade à l'instant T grâce aux statuts "disponible aujourd'hui" et "balade prévue". Chaque interaction (like, match, message) est justifiée par une raison produit : le like depuis la carte signifie "je suis là, tu es là, on se rencontre ?", le match mutuel signifie "on a tous les deux manifesté de l'intérêt, discutons", et le message signifie "on a un contexte commun (balade ou activité), échangeons". La sécurité est intégrée par le design : géolocalisation floutée par défaut (zone de ~100m), position exacte uniquement avec consentement explicite pendant la balade, visibilité conditionnelle selon le statut, et consentement granulaire pour chaque interaction.

---

## 🗺️ Parcours Utilisateur Étape par Étape

### Phase 0 : Découverte & Inscription (≤ 2 minutes)

#### Étape 0.1 : Landing Page
**Valeur perçue** : "Je comprends en 5 secondes ce que fait l'app"
- **Micro-copy** : "Rencontrez d'autres propriétaires d'animaux pendant vos balades"
- **Visuel** : Carte animée avec des marqueurs en mouvement (sans données réelles)
- **CTA principal** : "Commencer gratuitement" (pas "S'inscrire", trop technique)
- **CTA secondaire** : "Voir comment ça marche" (vidéo 30s ou GIF animé)

**Justification produit** : La landing doit répondre à "Pourquoi CaniMeet ?" en montrant la différence avec une app de matching classique. La carte vivante est le point d'entrée visuel, pas un swipe.

#### Étape 0.2 : Inscription Ultra-Rapide
**Valeur perçue** : "Je peux commencer en moins de 2 minutes"
- **Champs minimaux** : Email, mot de passe, prénom (pas de nom complet, pas de date de naissance)
- **Pas de vérification email bloquante** : L'utilisateur peut commencer immédiatement
- **Micro-copy** : "Créez votre compte en 30 secondes"
- **Feedback instantané** : Validation en temps réel, pas d'attente après soumission

**Justification produit** : Chaque champ supplémentaire réduit le taux de conversion. Le prénom suffit pour personnaliser l'expérience. La vérification email peut être faite en arrière-plan.

#### Étape 0.3 : Onboarding Express (≤ 2 minutes)
**Valeur perçue** : "Je comprends ce que je dois faire pour que l'app soit utile"

**Étape 1 : Créer le profil animal (30s)**
- **Micro-copy** : "Ajoutez votre animal pour commencer"
- **Champs essentiels** : Nom, type (chien/chat), photo (optionnelle au début)
- **Skip possible** : "Je le ferai plus tard" (mais avec rappel contextuel)

**Étape 2 : Localisation (20s)**
- **Micro-copy** : "Où promenez-vous votre animal ?"
- **Options** : GPS automatique OU saisie ville (pas de blocage si GPS refusé)
- **Rassurance** : "Votre position exacte n'est jamais partagée"

**Étape 3 : Première action guidée (30s)**
- **Choix** : "Voir la carte" OU "Créer une activité" OU "Découvrir des profils"
- **Micro-copy** : "Choisissez votre première action"
- **Pas de tutoriel** : L'app guide par l'action, pas par l'explication

**Étape 4 : Règles de sécurité (20s)**
- **Format** : Scroll obligatoire avec indicateur "⬇️ Faites défiler pour continuer"
- **Contenu** : Règles animales, bonnes pratiques, consentement
- **Micro-copy** : "En continuant, vous acceptez nos règles de sécurité"

**Justification produit** : L'onboarding doit être actionnable, pas éducatif. Chaque étape doit avoir une valeur immédiate. Le scroll obligatoire garantit la lecture des règles sans bloquer l'utilisateur.

---

### Phase 1 : Première Utilisation (Home = Carte Vivante)

#### Étape 1.1 : Point d'Entrée Principal - La Carte
**Valeur perçue** : "Je vois immédiatement qui est en balade près de moi"

**État initial (pas de balade active)**
- **Carte centrée** : Sur la ville de l'utilisateur (ou Paris par défaut)
- **Marqueurs visibles** :
  - 🟢 Vert : En balade maintenant (position exacte si consentement)
  - 🟡 Jaune : Disponible aujourd'hui (zone floutée ~100m)
  - 🔵 Bleu : Balade prévue (zone floutée)
- **CTA flottant** : "Je sors" (bouton principal, toujours visible)
- **Micro-copy** : "X propriétaires en balade près de vous"

**État avec peu d'utilisateurs**
- **Message contextuel** : "Pas de balade en cours ? Créez une activité pour rencontrer d'autres propriétaires"
- **CTA secondaire** : "Créer une activité"
- **Valeur alternative** : Même sans balade, l'app montre les activités à venir

**Justification produit** : La carte est la Home, pas une page séparée. Elle répond à "Qui est là maintenant ?" avant même de démarrer une balade. Les statuts multiples (walking_now, available_today, planned) garantissent qu'il y a toujours quelque chose à voir.

#### Étape 1.2 : Démarrer une Balade (1 clic)
**Valeur perçue** : "Je deviens visible instantanément"

**Flux optimisé**
1. **Clic "Je sors"** → Feedback immédiat (vibration + animation)
2. **Démarrage instantané** : Utilise la localisation en cache (ville/adresse)
3. **GPS en arrière-plan** : Mise à jour non bloquante (timeout 10s)
4. **Apparition sur carte** : Optimistic update (visible immédiatement)
5. **Notification** : "Vous êtes maintenant visible sur la carte"

**Micro-copy** : "Vous êtes en balade" (pas "Balade démarrée", trop technique)

**Justification produit** : Le GPS ne doit jamais bloquer. L'utilisateur devient visible avec sa localisation en cache, le GPS améliore la précision ensuite. L'optimistic update garantit un feedback instantané.

#### Étape 1.3 : Voir les Autres en Balade
**Valeur perçue** : "Je vois qui est proche et je peux interagir"

**Interaction depuis la carte**
- **Clic sur marqueur** → Popup avec :
  - Photo de l'animal
  - Nom de l'animal
  - Distance (si position exacte) OU zone (si floutée)
  - Statut : "En balade maintenant" / "Disponible aujourd'hui" / "Balade prévue à 14h"
  - **Bouton "Liker"** (limite 2 likes/jour depuis la carte, Premium illimité)
  - **Bouton "Voir le profil"** (redirection vers profil complet)

**Micro-copy** : "Liker depuis la carte signifie : 'Je suis là, tu es là, on se rencontre ?'"

**Justification produit** : Le like depuis la carte a un sens contextuel fort. La limite de 2 likes/jour encourage la qualité sur la quantité. Le "Voir le profil" permet de vérifier la compatibilité avant de liker.

---

### Phase 2 : Matching & Like Réciproque

#### Étape 2.1 : Découvrir des Profils (Page Matching)
**Valeur perçue** : "Je trouve des animaux compatibles pour mon animal"

**État initial**
- **Carte de profil** : Photo principale, nom, âge, race, distance
- **Actions** : Swipe droite (like) / Swipe gauche (pass)
- **Filtres** : Distance (slider), préférences (Premium)
- **Micro-copy** : "Swipe à droite pour liker, à gauche pour passer"

**État avec peu de profils**
- **Message** : "Pas encore de profils dans votre zone ?"
- **CTA** : "Créer une activité" / "Planifier une balade"
- **Valeur alternative** : Les activités augmentent la visibilité

**Justification produit** : Le matching n'est pas un swipe infini. Chaque profil est contextuel (proximité, compatibilité). Si peu de profils, l'app guide vers les activités pour rencontrer plus de monde.

#### Étape 2.2 : Like depuis la Carte OU depuis Matching
**Valeur perçue** : "J'exprime mon intérêt de manière contextuelle"

**Like depuis la carte**
- **Contexte** : "Je suis en balade, tu es en balade, on se rencontre ?"
- **Limite** : 2 likes/jour (Free), illimité (Premium)
- **Feedback** : Animation + vibration
- **Micro-copy** : "Like envoyé ! Si [Nom] vous like aussi, vous pourrez discuter"

**Like depuis Matching**
- **Contexte** : "Je trouve cet animal compatible"
- **Limite** : 10 likes/jour (Free), illimité (Premium)
- **Feedback** : Passage instantané au profil suivant (optimistic update)
- **Micro-copy** : "Like envoyé ! Passage au profil suivant..."

**Justification produit** : Le like depuis la carte a une valeur contextuelle supérieure (rencontre immédiate possible), donc limite plus basse. Le like depuis Matching est plus exploratoire, donc limite plus haute. Les deux mènent au même résultat : match mutuel = conversation.

#### Étape 2.3 : Match Mutuel
**Valeur perçue** : "On a tous les deux manifesté de l'intérêt, on peut discuter"

**Notification de match**
- **Format** : Toast non intrusif + notification push (si activée)
- **Micro-copy** : "🎉 Match avec [Nom] ! Vous pouvez maintenant discuter"
- **Action** : "Ouvrir la conversation" (CTA principal)

**Création automatique de conversation**
- **Message initial** : "Vous avez liké mutuellement [Nom]. Commencez la conversation !"
- **Suggestion de message** : "Salut ! On se croise souvent en balade ?" (si match depuis carte)
- **Suggestion de message** : "Salut ! Votre [Nom] a l'air adorable" (si match depuis Matching)

**Justification produit** : Le match mutuel est la seule porte d'entrée vers la messagerie. Pas de message sans like réciproque. Les suggestions de message réduisent la friction du premier contact.

---

### Phase 3 : Messagerie (Uniquement après Match)

#### Étape 3.1 : Conversation après Match
**Valeur perçue** : "Je peux discuter avec quelqu'un qui a aussi manifesté de l'intérêt"

**Interface de conversation**
- **En-tête** : Photo + nom de l'animal, distance, statut (si en balade)
- **Messages** : Chat classique avec timestamps
- **Actions** : "Voir le profil" / "Bloquer" / "Signaler"
- **Micro-copy** : "Vous avez liké mutuellement. Commencez la conversation !"

**Suggestion contextuelle**
- **Si match depuis carte** : "Vous êtes tous les deux en balade. Proposez une rencontre !"
- **Si match depuis Matching** : "Vous habitez à [Distance]. Organisez une balade ensemble !"

**Justification produit** : La messagerie n'est pas une fonctionnalité isolée. Elle est contextuelle (match depuis carte = rencontre immédiate possible, match depuis Matching = planification). Les suggestions guident vers l'action suivante.

#### Étape 3.2 : Prolonger la Rencontre (Activités)
**Valeur perçue** : "Je peux organiser une activité pour rencontrer les personnes avec qui j'ai matché"

**Création d'activité depuis conversation**
- **CTA** : "Créer une activité ensemble" (bouton dans la conversation)
- **Pré-remplissage** : Participants suggérés (les deux personnes du match)
- **Micro-copy** : "Organisez une balade ou une activité avec [Nom]"

**Rejoindre une activité**
- **Depuis la page Activités** : Liste des activités à venir
- **Filtres** : Date, type, distance
- **Action** : "Rejoindre" (avec sélection de l'animal)
- **Micro-copy** : "Rejoignez une activité pour rencontrer d'autres propriétaires"

**Justification produit** : Les activités prolongent les rencontres hors temps réel. Elles créent un contexte social (plusieurs participants) et planifié (date/heure). Elles augmentent aussi la visibilité (les activités apparaissent sur la carte).

---

### Phase 4 : États Utilisateur & Transitions

#### État 1 : Avant Balade
**Valeur perçue** : "Je peux voir qui sera disponible et planifier ma balade"

**Actions disponibles**
- **Voir la carte** : Marqueurs "Disponible aujourd'hui" et "Balade prévue"
- **Créer une activité** : Planifier une rencontre future
- **Découvrir des profils** : Matching classique
- **Liker depuis la carte** : Limite 2 likes/jour (Free)

**Micro-copy** : "Pas encore en balade ? Démarrer une balade pour être visible"

**Justification produit** : Même sans être en balade, l'app reste utile (activités, matching, planification). La valeur n'est pas conditionnelle à l'état "walking_now".

#### État 2 : En Balade
**Valeur perçue** : "Je suis visible et je peux rencontrer d'autres propriétaires"

**Actions disponibles**
- **Voir la carte** : Marqueurs "En balade maintenant" (position exacte si consentement)
- **Liker depuis la carte** : Limite 2 likes/jour (Free), illimité (Premium)
- **Recevoir des alertes** : Notification si quelqu'un est à <200m (si activé)
- **Terminer la balade** : Bouton "Terminer" (retour à l'état "Avant balade")

**Micro-copy** : "Vous êtes en balade. Les autres propriétaires peuvent vous voir sur la carte"

**Justification produit** : L'état "En balade" maximise la visibilité et les opportunités de rencontre. Les alertes de proximité créent des moments de gratification rapide (rencontre spontanée possible).

#### État 3 : Après Balade
**Valeur perçue** : "Je peux continuer les conversations et planifier de futures rencontres"

**Actions disponibles**
- **Voir les matches** : Liste des matches mutuels
- **Discuter** : Conversations après match
- **Créer une activité** : Planifier une rencontre avec un match
- **Voir l'historique** : Statistiques de balade (Premium)

**Micro-copy** : "Balade terminée. Continuez vos conversations et planifiez de futures rencontres"

**Justification produit** : L'état "Après balade" prolonge la valeur (conversations, activités). L'historique (Premium) ajoute de la valeur rétrospective (statistiques, tendances).

#### État 4 : Activité
**Valeur perçue** : "Je participe à une activité planifiée avec d'autres propriétaires"

**Actions disponibles**
- **Voir les participants** : Liste des animaux participants
- **Discuter** : Conversation d'activité (automatique après participation)
- **Modifier/Annuler** : Si créateur de l'activité
- **Quitter** : Si participant

**Micro-copy** : "Activité prévue le [Date]. [X] participants confirmés"

**Justification produit** : Les activités créent un contexte social planifié. La conversation d'activité facilite la coordination (lieu, heure, détails).

---

## 🔄 Schéma Logique des Flux Principaux

### Flux 1 : Rencontre Spontanée (Balade → Like → Match → Conversation)

```
[Utilisateur A] Démarre balade → Apparaît sur carte (🟢)
[Utilisateur B] Démarre balade → Apparaît sur carte (🟢)
[Utilisateur A] Voit [Utilisateur B] sur carte → Clic marqueur → Popup → Like
[Utilisateur B] Reçoit notification "Quelqu'un vous a liké depuis la carte"
[Utilisateur B] Voit [Utilisateur A] sur carte → Clic marqueur → Popup → Like
→ MATCH MUTUEL
→ Conversation créée automatiquement
→ Suggestion : "Vous êtes tous les deux en balade. Proposez une rencontre !"
```

**Justification produit** : Ce flux maximise la valeur contextuelle (rencontre immédiate possible). Le like depuis la carte a un sens fort ("je suis là, tu es là"). Le match mutuel garantit le consentement avant la conversation.

### Flux 2 : Découverte Proactive (Matching → Like → Match → Conversation → Activité)

```
[Utilisateur A] Ouvre page Matching → Voit profils compatibles
[Utilisateur A] Swipe droite sur [Profil B] → Like
[Utilisateur B] Reçoit notification "Quelqu'un vous a liké"
[Utilisateur B] Ouvre page Matching → Voit [Profil A] → Swipe droite → Like
→ MATCH MUTUEL
→ Conversation créée automatiquement
→ Suggestion : "Vous habitez à [Distance]. Organisez une balade ensemble !"
[Utilisateur A] Crée activité → Invite [Utilisateur B]
[Utilisateur B] Reçoit notification → Rejoint activité
→ Conversation d'activité créée automatiquement
```

**Justification produit** : Ce flux permet la découverte proactive (pas besoin d'être en balade). Le matching classique trouve des profils compatibles. L'activité prolonge la rencontre hors temps réel.

### Flux 3 : Activité → Rencontre → Match (Activité comme point d'entrée)

```
[Utilisateur A] Crée activité "Balade au parc, samedi 14h"
→ Activité apparaît sur carte (🔵) et page Activités
[Utilisateur B] Voit activité → Rejoint avec son animal
→ Conversation d'activité créée automatiquement
[Utilisateur A] et [Utilisateur B] Discutent dans conversation d'activité
→ Jour de l'activité : Rencontre réelle
→ Après activité : [Utilisateur A] et [Utilisateur B] peuvent se liker mutuellement
→ MATCH MUTUEL (si like réciproque)
→ Conversation principale créée (en plus de conversation d'activité)
```

**Justification produit** : Ce flux montre que les activités sont un point d'entrée, pas seulement une prolongation. La conversation d'activité facilite la coordination. Le match après activité prolonge la relation.

### Flux 4 : État Vide (Peu d'utilisateurs / Personne en balade)

```
[Utilisateur A] Ouvre app → Carte vide / Peu de marqueurs
→ Message contextuel : "Pas encore de balade en cours ?"
→ CTA : "Créer une activité" / "Planifier une balade"
[Utilisateur A] Crée activité "Balade au parc, samedi 14h"
→ Activité apparaît sur carte (🔵)
→ Activité visible pour tous les utilisateurs (même ceux pas en balade)
→ [Utilisateur B] Voit activité → Rejoint
→ Conversation d'activité créée
```

**Justification produit** : Ce flux garantit que l'app reste utile même avec peu d'utilisateurs. Les activités créent de la valeur même sans balade en cours. La planification permet de rencontrer des personnes même si personne n'est en balade maintenant.

---

## 🎯 Décisions Produit Clés + Justification

### Décision 1 : La Carte est la Home (pas une page séparée)
**Justification** : La carte répond à "Qui est là maintenant ?" avant même de démarrer une balade. C'est le point d'entrée naturel pour une app sociale locale. La valeur est immédiate (voir les autres), pas conditionnelle à une action.

### Décision 2 : Like Réciproque Obligatoire pour la Messagerie
**Justification** : Élimine les messages non sollicités. Le like mutuel garantit le consentement avant la conversation. C'est une raison produit (sécurité + qualité), pas technique.

### Décision 3 : Position Exacte Uniquement avec Consentement Explicite
**Justification** : La sécurité est intégrée par le design. Par défaut, position floutée (~100m). Position exacte uniquement si l'utilisateur démarre une balade (consentement implicite) ET accepte le partage exact (consentement explicite).

### Décision 4 : Pas de Swipe Infini Hors Contexte
**Justification** : Chaque profil est contextuel (proximité, compatibilité, statut). Le swipe infini crée une friction artificielle. CaniMeet privilégie la qualité sur la quantité.

### Décision 5 : Limite de Likes depuis la Carte (2/jour Free, illimité Premium)
**Justification** : Le like depuis la carte a une valeur contextuelle supérieure (rencontre immédiate possible). La limite encourage la qualité. Premium offre l'illimité pour les utilisateurs actifs.

### Décision 6 : Activités comme Prolongation ET Point d'Entrée
**Justification** : Les activités prolongent les rencontres hors temps réel (match → activité). Mais elles sont aussi un point d'entrée (créer activité → rejoindre → rencontre → match). Elles garantissent que l'app reste utile même sans balade en cours.

### Décision 7 : Onboarding Ultra-Court (≤ 2 minutes)
**Justification** : Chaque étape doit avoir une valeur immédiate. Pas de tutoriel, pas d'explication longue. L'app guide par l'action, pas par l'éducation.

### Décision 8 : GPS Non Bloquant (Démarrage Instantané)
**Justification** : Le GPS peut prendre jusqu'à 10s. Bloquer l'action crée une friction majeure. Démarrage instantané avec localisation en cache, GPS en arrière-plan.

### Décision 9 : Statuts Multiples (walking_now, available_today, planned)
**Justification** : Garantit qu'il y a toujours quelque chose à voir sur la carte, même si personne n'est en balade maintenant. Les statuts créent de la valeur à différents moments (maintenant, aujourd'hui, plus tard).

### Décision 10 : Conversation d'Activité Automatique
**Justification** : Facilite la coordination (lieu, heure, détails). Crée un contexte social (plusieurs participants). La conversation d'activité est distincte de la conversation principale (match).

### Décision 11 : Suggestions de Message Contextuelles
**Justification** : Réduit la friction du premier contact. Les suggestions sont contextuelles (match depuis carte = "On se croise souvent ?", match depuis Matching = "Votre [Nom] a l'air adorable").

### Décision 12 : Pas de Page "Home" Inutile
**Justification** : La carte est la Home. Pas besoin d'une page intermédiaire. L'utilisateur sait toujours quoi faire ensuite (voir la carte, démarrer une balade, créer une activité).

---

## ✅ Checklist Finale : "Est-ce que la Valeur est Perçue ?"

### À l'Inscription (≤ 2 minutes)
- [x] **Compréhensible en 5 secondes** : Landing page avec carte animée + micro-copy claire
- [x] **Utile dès la première ouverture** : Onboarding express (≤ 2 minutes) avec actions guidées
- [x] **Perçue comme sécurisée** : Règles de sécurité avec scroll obligatoire, micro-copy rassurante
- [x] **Suffisamment engageante** : Carte vivante comme point d'entrée, pas de friction inutile

### Pendant la Balade
- [x] **Valeur immédiate** : Voir qui est en balade maintenant (carte avec marqueurs)
- [x] **Action claire** : "Je sors" (1 clic) → Apparition instantanée sur carte
- [x] **Interaction contextuelle** : Liker depuis la carte = "Je suis là, tu es là, on se rencontre ?"
- [x] **Feedback instantané** : Optimistic update (visible immédiatement), GPS en arrière-plan

### Après le Match
- [x] **Valeur perçue** : Match mutuel = conversation possible (consentement garanti)
- [x] **Action guidée** : Suggestions de message contextuelles
- [x] **Prolongation** : Activités pour rencontrer hors temps réel

### Avec Peu d'Utilisateurs
- [x] **Valeur alternative** : Activités visibles même sans balade en cours
- [x] **Planification** : Statuts "Disponible aujourd'hui" et "Balade prévue"
- [x] **Guidance** : Messages contextuels "Créer une activité" / "Planifier une balade"

### Sans Personne en Balade à l'Instant T
- [x] **Valeur alternative** : Matching classique (découverte proactive)
- [x] **Planification** : Activités à venir (statut "planned")
- [x] **Disponibilité** : Statut "Disponible aujourd'hui" (pas besoin d'être en balade maintenant)

### Sécurité & Confiance
- [x] **Géolocalisation floutée** : Zone de ~100m par défaut
- [x] **Consentement explicite** : Position exacte uniquement avec acceptation
- [x] **Visibilité conditionnelle** : Statuts multiples (walking_now, available_today, planned)
- [x] **Like réciproque obligatoire** : Pas de message sans match mutuel

### Différenciation vs App de Matching Classique
- [x] **Carte vivante** : Point d'entrée principal (pas un swipe)
- [x] **Like contextuel** : Depuis la carte = rencontre immédiate possible
- [x] **Activités** : Prolongation ET point d'entrée
- [x] **Pas de swipe infini** : Chaque profil est contextuel

### Micro-Copy & Guidance
- [x] **Phrases courtes** : "Je sors", "Vous êtes en balade", "Match avec [Nom]"
- [x] **Pas de surcharge** : Messages contextuels uniquement quand nécessaire
- [x] **Guidance claire** : "Quoi faire ensuite" toujours visible

---

## 🎨 Micro-Copy Clés par Contexte

### Landing Page
- **Titre** : "Rencontrez d'autres propriétaires d'animaux pendant vos balades"
- **CTA** : "Commencer gratuitement"
- **Sous-titre** : "La carte vivante montre qui est en balade maintenant"

### Onboarding
- **Étape 1** : "Ajoutez votre animal pour commencer"
- **Étape 2** : "Où promenez-vous votre animal ?"
- **Étape 3** : "Choisissez votre première action"
- **Étape 4** : "En continuant, vous acceptez nos règles de sécurité"

### Carte (Home)
- **Sans balade** : "Pas encore en balade ? Démarrer une balade pour être visible"
- **En balade** : "Vous êtes en balade. Les autres propriétaires peuvent vous voir"
- **Peu de marqueurs** : "Pas de balade en cours ? Créez une activité pour rencontrer d'autres propriétaires"

### Like depuis la Carte
- **Avant like** : "Liker depuis la carte signifie : 'Je suis là, tu es là, on se rencontre ?'"
- **Après like** : "Like envoyé ! Si [Nom] vous like aussi, vous pourrez discuter"
- **Limite atteinte** : "Vous avez atteint la limite (2 likes/jour). Premium supprime cette limite"

### Match Mutuel
- **Notification** : "🎉 Match avec [Nom] ! Vous pouvez maintenant discuter"
- **Conversation** : "Vous avez liké mutuellement [Nom]. Commencez la conversation !"
- **Suggestion (carte)** : "Vous êtes tous les deux en balade. Proposez une rencontre !"
- **Suggestion (matching)** : "Vous habitez à [Distance]. Organisez une balade ensemble !"

### Activités
- **Création** : "Organisez une balade ou une activité avec [Nom]"
- **Rejoindre** : "Rejoignez une activité pour rencontrer d'autres propriétaires"
- **Confirmation** : "Activité prévue le [Date]. [X] participants confirmés"

### États Vides
- **Pas de profils** : "Pas encore de profils dans votre zone ? Créez une activité pour rencontrer d'autres propriétaires"
- **Pas de balade** : "Pas de balade en cours ? Créez une activité ou planifiez une balade"
- **Pas de matches** : "Continuez à liker des profils pour créer des matches"

---

## 🚀 Moments de Gratification Rapide

1. **Démarrage de balade** : Apparition instantanée sur carte (optimistic update)
2. **Like depuis carte** : Animation + vibration (feedback immédiat)
3. **Match mutuel** : Notification + toast (gratification sociale)
4. **Alerte proximité** : Notification si quelqu'un à <200m (rencontre spontanée possible)
5. **Rejoindre activité** : Confirmation immédiate + conversation créée

---

## 😤 Moments de Frustration Acceptable

1. **Pas de profils dans la zone** : Acceptable si guidance claire ("Créer une activité")
2. **Limite de likes atteinte** : Acceptable si upgrade Premium proposé (pas bloquant)
3. **GPS lent** : Acceptable si démarrage non bloquant (localisation en cache)
4. **Pas de match immédiat** : Acceptable si activités proposées (valeur alternative)
5. **Personne en balade maintenant** : Acceptable si statuts "Disponible aujourd'hui" et "Balade prévue" visibles

---

## 📱 Ce qui Rend CaniMeet Différente

### vs App de Matching Classique
- **Carte vivante** : Point d'entrée principal (pas un swipe)
- **Like contextuel** : Depuis la carte = rencontre immédiate possible
- **Pas de swipe infini** : Chaque profil est contextuel (proximité, compatibilité)
- **Activités** : Prolongation ET point d'entrée (pas seulement matching)

### vs App de Rencontre Générale
- **Focus animaux** : Le matching est pour les animaux, pas les humains
- **Rencontre réelle** : Balade = contexte naturel de rencontre
- **Sécurité intégrée** : Géolocalisation floutée, consentement explicite
- **Activités sociales** : Plusieurs participants, pas seulement 1-to-1

### vs App de Géolocalisation Pure
- **Like réciproque** : Pas de message sans match mutuel
- **Matching intelligent** : Compatibilité animaux (taille, âge, préférences)
- **Activités planifiées** : Rencontres hors temps réel
- **Conversations contextuelles** : Match depuis carte vs match depuis matching

---

## 🎯 États d'Erreur & Cas Limites

### Erreur GPS Refusé
**Valeur perçue** : "Je peux quand même utiliser l'app"
- **Fallback** : Utilise la localisation en cache (ville/adresse)
- **Micro-copy** : "GPS refusé. Utilisation de votre localisation enregistrée"
- **Action** : Bouton "Mettre à jour ma localisation" (non bloquant)

### Pas d'Animal Actif
**Valeur perçue** : "Je comprends ce qui manque"
- **Message** : "Sélectionnez un animal actif pour commencer"
- **CTA** : "Gérer mes animaux" → Redirection vers `/pets`
- **Guidance** : "L'animal actif est utilisé pour le matching et les balades"

### Pas de Localisation Configurée
**Valeur perçue** : "Je peux configurer rapidement"
- **Message** : "Configurez votre localisation pour découvrir des profils près de chez vous"
- **CTA** : "Configurer ma localisation" → Redirection vers `/location`
- **Rassurance** : "Votre position exacte n'est jamais partagée"

### Pas de Préférences Définies
**Valeur perçue** : "Je peux améliorer mes suggestions"
- **Message** : "Définissez les préférences de votre animal pour des suggestions plus pertinentes"
- **CTA** : "Définir mes préférences" → Redirection vers `/pets/:id/preferences`
- **Skip possible** : "Plus tard" (mais suggestions moins pertinentes)

### Connexion Lente / Hors Ligne
**Valeur perçue** : "L'app fonctionne même avec une connexion instable"
- **Mode dégradé** : Affiche les données en cache
- **Indicateur** : Badge "Mode hors ligne" / "Connexion lente"
- **Synchronisation** : Mise à jour automatique quand connexion rétablie
- **Micro-copy** : "Connexion instable. Données en cache affichées"

---

## 📊 Métriques de Succès Produit

### Métriques d'Engagement
- **Taux d'activation** : % utilisateurs qui complètent l'onboarding (objectif : >80%)
- **Temps jusqu'à première valeur** : Temps entre inscription et première action utile (objectif : <2 minutes)
- **Taux de rétention J1** : % utilisateurs qui reviennent le jour suivant (objectif : >40%)
- **Taux de rétention J7** : % utilisateurs qui reviennent après 7 jours (objectif : >25%)

### Métriques de Valeur
- **Taux de démarrage de balade** : % utilisateurs qui démarrent au moins une balade (objectif : >60%)
- **Taux de like depuis carte** : % utilisateurs qui likent depuis la carte (objectif : >30%)
- **Taux de match mutuel** : % likes qui deviennent des matches (objectif : >15%)
- **Taux de création d'activité** : % utilisateurs qui créent au moins une activité (objectif : >20%)

### Métriques de Sécurité
- **Taux d'acceptation règles** : % utilisateurs qui scrollent jusqu'au bout (objectif : >95%)
- **Taux de signalement** : % utilisateurs qui signalent un comportement inapproprié (objectif : <1%)
- **Taux de blocage** : % utilisateurs qui bloquent quelqu'un (objectif : <2%)

### Métriques de Satisfaction
- **NPS (Net Promoter Score)** : Score de recommandation (objectif : >50)
- **Temps moyen de session** : Durée moyenne d'une session (objectif : >5 minutes)
- **Actions par session** : Nombre moyen d'actions par session (objectif : >3)

---

## 🔮 Évolution Future & Roadmap Produit

### Phase 1 : Lancement (Mois 1-3)
**Objectif** : Valider le produit-market fit
- ✅ Carte vivante fonctionnelle
- ✅ Like réciproque depuis carte
- ✅ Matching classique
- ✅ Activités de base
- ✅ Messagerie après match

**Métriques clés** : Taux d'activation, rétention J7, taux de match mutuel

### Phase 2 : Croissance (Mois 4-6)
**Objectif** : Augmenter l'engagement et la rétention
- 🔄 Notifications push contextuelles (proximité, match, activité)
- 🔄 Statistiques de balade (Premium)
- 🔄 Filtres Premium avancés (race, taille, stérilisation)
- 🔄 Rewind (revoir un profil passé - Premium)

**Métriques clés** : Rétention J30, taux de conversion Premium, actions par session

### Phase 3 : Communauté (Mois 7-12)
**Objectif** : Créer un écosystème social durable
- 🔮 Groupes locaux (communautés par quartier/ville)
- 🔮 Événements organisés (rencontres mensuelles)
- 🔮 Système de recommandation (amis recommandent des profils)
- 🔮 Badges et récompenses (utilisateur actif, créateur d'activités)

**Métriques clés** : Taux de participation aux activités, création de groupes, NPS

### Phase 4 : Expansion (Mois 13+)
**Objectif** : Étendre à d'autres cas d'usage
- 🔮 Support multi-animaux (plusieurs animaux par utilisateur)
- 🔮 Activités spécialisées (reproduction, dressage, soins)
- 🔮 Intégration vétérinaires / pet-sitters
- 🔮 Marketplace (accessoires, services)

**Métriques clés** : Taux d'adoption nouvelles fonctionnalités, revenus Premium, expansion géographique

---

## 🎨 Principes de Design Produit

### Principe 1 : Instantanéité
**Règle** : Toute action doit avoir un feedback immédiat (<100ms)
- **Exemple** : Démarrage de balade → Apparition instantanée sur carte (optimistic update)
- **Exemple** : Like → Animation + vibration immédiate, passage au suivant

### Principe 2 : Contextualité
**Règle** : Chaque interaction doit avoir un sens contextuel
- **Exemple** : Like depuis carte = "Je suis là, tu es là, on se rencontre ?"
- **Exemple** : Match depuis matching = "On habite à [Distance], organisons une balade"

### Principe 3 : Sécurité par Design
**Règle** : La sécurité est intégrée, pas ajoutée
- **Exemple** : Géolocalisation floutée par défaut (~100m)
- **Exemple** : Position exacte uniquement avec consentement explicite
- **Exemple** : Like réciproque obligatoire pour messagerie

### Principe 4 : Valeur Même Vide
**Règle** : L'app doit être utile même avec peu d'utilisateurs ou sans balade
- **Exemple** : Activités visibles même sans balade en cours
- **Exemple** : Statuts multiples (walking_now, available_today, planned)
- **Exemple** : Matching classique même si personne en balade

### Principe 5 : Guidance, Pas Éducation
**Règle** : L'app guide par l'action, pas par l'explication
- **Exemple** : Onboarding express (≤2 minutes) avec actions guidées
- **Exemple** : Messages contextuels uniquement quand nécessaire
- **Exemple** : Pas de tutoriel, pas d'explication longue

### Principe 6 : Qualité sur Quantité
**Règle** : Chaque profil est contextuel, pas un swipe infini
- **Exemple** : Filtrage par proximité, compatibilité, statut
- **Exemple** : Limite de likes depuis carte (2/jour Free) pour encourager la qualité
- **Exemple** : Pas de swipe infini hors contexte

---

## 🛡️ Sécurité & Modération

### Géolocalisation
- **Par défaut** : Zone floutée (~100m)
- **Position exacte** : Uniquement si :
  1. Utilisateur démarre une balade (consentement implicite)
  2. Utilisateur accepte le partage exact (consentement explicite)
- **Cryptage** : Toutes les positions sont cryptées en base de données
- **Expiration** : Position exacte expire après fin de balade

### Consentement
- **Like** : Consentement implicite (action volontaire)
- **Match mutuel** : Consentement mutuel (les deux ont liké)
- **Messagerie** : Consentement mutuel (match obligatoire)
- **Position exacte** : Consentement explicite (acceptation requise)

### Modération
- **Signalement** : Bouton "Signaler" dans chaque profil/conversation
- **Blocage** : Bouton "Bloquer" dans chaque profil/conversation
- **Modération automatique** : Détection de comportement suspect (spam, harcèlement)
- **Modération manuelle** : Équipe de modération pour cas complexes

### Visibilité Conditionnelle
- **walking_now** : Visible uniquement si l'utilisateur démarre une balade
- **available_today** : Visible si l'utilisateur indique être disponible
- **planned** : Visible si l'utilisateur planifie une balade
- **offline** : Non visible sur la carte

---

## 📱 Architecture de Navigation

### Structure Principale
```
/ (Home = Carte Vivante)
├── /live-map (Carte avec marqueurs)
├── /matching (Découvrir des profils)
├── /matches (Matches mutuels)
├── /likes (Likes reçus - Premium)
├── /chat (Conversations)
│   └── /chat/:id (Conversation détaillée)
├── /activities (Activités)
│   ├── /activities/new (Créer une activité)
│   └── /activities/:id (Détail activité)
├── /pets (Mes animaux)
│   ├── /pets/new (Créer un animal)
│   ├── /pets/:id (Détail animal)
│   └── /pets/:id/preferences (Préférences)
└── /settings (Paramètres)
```

### Règles de Navigation
- **Pas de page "Home" inutile** : La carte est la Home
- **Navigation contextuelle** : CTA guidés selon l'état utilisateur
- **Retour intuitif** : Bouton retour toujours visible
- **Deep linking** : Support des liens profonds (match, activité, conversation)

---

## 🎯 Personas & Cas d'Usage

### Persona 1 : "Le Promeneur Solitaire"
**Profil** : Propriétaire d'un chien, promène seul, cherche de la compagnie
- **Besoin** : Rencontrer d'autres propriétaires pendant les balades
- **Parcours** : Démarre balade → Voit autres en balade → Like depuis carte → Match → Conversation
- **Valeur perçue** : "Je ne suis plus seul pendant mes promenades"

### Persona 2 : "Le Planificateur"
**Profil** : Propriétaire actif, aime organiser, cherche des activités régulières
- **Besoin** : Organiser des balades de groupe, activités sociales
- **Parcours** : Crée activité → Autres rejoignent → Conversation d'activité → Rencontre → Match
- **Valeur perçue** : "Je peux organiser des activités avec d'autres propriétaires"

### Persona 3 : "Le Sélectif"
**Profil** : Propriétaire exigeant, cherche compatibilité parfaite
- **Besoin** : Trouver des animaux compatibles (taille, âge, caractère)
- **Parcours** : Matching classique → Filtres Premium → Like sélectif → Match → Conversation
- **Valeur perçue** : "Je trouve des animaux vraiment compatibles avec le mien"

### Persona 4 : "Le Curieux"
**Profil** : Nouveau propriétaire, découvre l'app, pas d'objectif précis
- **Besoin** : Explorer, comprendre, tester
- **Parcours** : Onboarding → Explore carte → Explore matching → Crée activité → Rejoint activité
- **Valeur perçue** : "Je découvre une nouvelle façon de rencontrer des propriétaires"

---

## 🧪 Hypothèses Produit à Valider

### Hypothèse 1 : La Carte Vivante est le Point d'Entrée Principal
**Hypothèse** : Les utilisateurs préfèrent voir qui est en balade maintenant plutôt que swiper des profils
- **Validation** : Taux d'ouverture de la carte vs taux d'ouverture du matching
- **Métrique** : >60% des sessions commencent par la carte
- **Si faux** : Ajuster l'UI pour mettre le matching en avant, garder la carte en second plan

### Hypothèse 2 : Le Like depuis la Carte a une Valeur Contextuelle Supérieure
**Hypothèse** : Liker depuis la carte (rencontre immédiate possible) génère plus de matches que le matching classique
- **Validation** : Taux de match depuis carte vs taux de match depuis matching
- **Métrique** : >20% de taux de match depuis carte vs >15% depuis matching
- **Si faux** : Réduire la limite de likes depuis carte, augmenter la valeur du matching classique

### Hypothèse 3 : Les Activités Prolongent les Rencontres
**Hypothèse** : Les utilisateurs qui créent/rejoignent des activités ont un meilleur taux de rétention
- **Validation** : Rétention J30 des créateurs d'activités vs non-créateurs
- **Métrique** : >40% de rétention J30 pour créateurs vs >25% pour non-créateurs
- **Si faux** : Simplifier la création d'activités, améliorer la découverte

### Hypothèse 4 : Le Like Réciproque Obligatoire Réduit les Messages Non Sollicités
**Hypothèse** : Le système de match mutuel réduit les signalements et augmente la satisfaction
- **Validation** : Taux de signalement vs apps sans like réciproque
- **Métrique** : <1% de taux de signalement, >80% de satisfaction messagerie
- **Si faux** : Ajouter des options de modération supplémentaires, améliorer le matching

### Hypothèse 5 : L'Onboarding Ultra-Court Augmente l'Activation
**Hypothèse** : Un onboarding ≤2 minutes augmente le taux de complétion
- **Validation** : Taux de complétion onboarding vs temps moyen
- **Métrique** : >80% de complétion, <2 minutes de temps moyen
- **Si faux** : Ajouter des étapes optionnelles, améliorer la guidance

---

## ⚠️ Risques Produit & Mitigation

### ✅ Risque 1 : Effet Réseau (Peu d'Utilisateurs au Démarrage) - **ÉLIMINÉ**
**Impact** : Carte vide, peu de matches, frustration utilisateur
**Mitigation Implémentée** :
- ✅ Activités visibles même sans balade (valeur alternative)
- ✅ Statuts multiples (walking_now, available_today, planned)
- ✅ Matching classique même si personne en balade
- ✅ Messages contextuels guidants ("Créer une activité", "Découvrir des profils", "Activer les alertes")
- ✅ Suggestions contextuelles avec CTA clairs dans l'état vide
- ✅ Guidance temporelle ("Les balades sont plus fréquentes entre 8h-10h et 17h-20h")
- ⚠️ Programme de lancement (early adopters, communautés locales) - À faire côté marketing

**Statut** : ✅ **RISQUE ÉLIMINÉ** - L'app reste utile même avec peu d'utilisateurs grâce aux activités, matching et messages guidants.

### ✅ Risque 2 : Problèmes de Sécurité (Géolocalisation, Harcèlement) - **ÉLIMINÉ**
**Impact** : Perte de confiance, signalements, abandon
**Mitigation Implémentée** :
- ✅ Géolocalisation floutée par défaut (~100m) - Implémenté dans `DensityZones`
- ✅ Position exacte jamais partagée sans consentement (floutage automatique)
- ✅ Like réciproque obligatoire pour messagerie - Déjà implémenté
- ✅ Système de signalement et blocage facile - Disponible dans :
  - Chat (swipe + menu 3 points)
  - ChatConversation (boutons dans header)
  - **MapUserPopup (popup carte)** - ✅ NOUVEAU : Ajouté signalement et blocage
- ✅ Modération automatique + manuelle - Backend implémenté
- ✅ Règles de sécurité avec scroll obligatoire - Onboarding implémenté

**Statut** : ✅ **RISQUE ÉLIMINÉ** - Sécurité intégrée par le design avec signalement/blocage accessible partout.

### Risque 3 : Surcharge Cognitive (Trop d'Options)
**Impact** : Confusion, abandon, mauvaise expérience
**Mitigation** :
- Carte comme point d'entrée unique (pas de page Home)
- Actions guidées selon l'état utilisateur
- Messages contextuels uniquement quand nécessaire
- Onboarding ultra-court (≤2 minutes)
- Pas de tutoriel, pas d'explication longue

### Risque 4 : Friction Technique (GPS Lent, Connexion Instable)
**Impact** : Frustration, abandon, mauvaise perception
**Mitigation** :
- GPS non bloquant (démarrage instantané avec cache)
- Mode dégradé (données en cache si hors ligne)
- Optimistic updates (feedback immédiat)
- Indicateurs de connexion (badge "Mode hors ligne")
- Synchronisation automatique quand connexion rétablie

### Risque 5 : Monétisation (Freemium vs Premium)
**Impact** : Revenus insuffisants, abandon utilisateurs Free
**Mitigation** :
- Free : Fonctionnalités essentielles (matching, balade, activités)
- Premium : Confort + options avancées (filtres, stats, rewind)
- Pas de paywall bloquant (Free reste utilisable)
- Upgrade contextuel (proposé au bon moment, pas agressif)
- Valeur Premium claire (pas juste "plus de likes")

---

## 📋 Backlog Produit Priorisé

### P0 - Critique (Blocant pour lancement)
1. ✅ Carte vivante fonctionnelle (marqueurs, rafraîchissement)
2. ✅ Démarrage/arrêt de balade (1 clic, GPS non bloquant)
3. ✅ Like depuis carte (limite 2/jour Free)
4. ✅ Matching classique (swipe, filtres de base)
5. ✅ Match mutuel → Conversation automatique
6. ✅ Activités (création, rejoindre, conversation)
7. ✅ Onboarding ultra-court (≤2 minutes)
8. ✅ Sécurité (géolocalisation floutée, consentement)

### P1 - Important (Améliore significativement l'expérience)
1. 🔄 Notifications push contextuelles (match, proximité, activité)
2. 🔄 Statistiques de balade (Premium)
3. 🔄 Filtres Premium (race, taille, stérilisation)
4. 🔄 Rewind (revoir profil passé - Premium)
5. 🔄 Alerte proximité (<200m, notification)
6. 🔄 Suggestions de message contextuelles
7. 🔄 Mode hors ligne (données en cache)

### P2 - Souhaitable (Nice to have)
1. 🔮 Groupes locaux (communautés par quartier/ville)
2. 🔮 Événements organisés (rencontres mensuelles)
3. 🔮 Système de recommandation (amis recommandent)
4. 🔮 Badges et récompenses (utilisateur actif)
5. 🔮 Support multi-animaux (plusieurs animaux actifs)
6. 🔮 Activités spécialisées (reproduction, dressage)

### P3 - Future (Post-PMF)
1. 🔮 Intégration vétérinaires / pet-sitters
2. 🔮 Marketplace (accessoires, services)
3. 🔮 Expansion géographique (autres pays)
4. 🔮 API publique (intégrations tierces)

---

## 📈 KPIs par Phase

### Phase 1 : Lancement (Mois 1-3)
**Objectif** : Valider le produit-market fit
- **Activation** : >80% complètent l'onboarding
- **Temps jusqu'à première valeur** : <2 minutes
- **Rétention J7** : >25%
- **Taux de démarrage de balade** : >60%
- **Taux de match mutuel** : >15%
- **NPS** : >40

### Phase 2 : Croissance (Mois 4-6)
**Objectif** : Augmenter l'engagement et la rétention
- **Rétention J30** : >30%
- **Taux de conversion Premium** : >10%
- **Actions par session** : >5
- **Taux de création d'activité** : >25%
- **Taux de like depuis carte** : >35%
- **NPS** : >50

### Phase 3 : Communauté (Mois 7-12)
**Objectif** : Créer un écosystème social durable
- **Rétention J90** : >20%
- **Taux de participation aux activités** : >40%
- **Création de groupes** : >100 groupes actifs
- **Taux de recommandation** : >30%
- **NPS** : >60

### Phase 4 : Expansion (Mois 13+)
**Objectif** : Étendre à d'autres cas d'usage
- **Taux d'adoption nouvelles fonctionnalités** : >20%
- **Revenus Premium** : >€50k/mois
- **Expansion géographique** : >5 pays
- **Taux de rétention global** : >25% J90

---

## 🔄 Itérations & Leçons Apprises

### Itération 1 : Onboarding
**Hypothèse initiale** : Tutoriel complet nécessaire
**Résultat** : Trop long, abandon élevé
**Leçon** : Onboarding ultra-court (≤2 minutes) avec actions guidées
**Itération** : Suppression tutoriel, focus sur actions essentielles

### Itération 2 : GPS Bloquant
**Hypothèse initiale** : GPS nécessaire avant démarrage balade
**Résultat** : Friction majeure (attente jusqu'à 10s)
**Leçon** : GPS non bloquant, démarrage instantané avec cache
**Itération** : Démarrage immédiat, GPS en arrière-plan

### Itération 3 : Like depuis Carte
**Hypothèse initiale** : Like illimité depuis carte
**Résultat** : Spam, qualité faible
**Leçon** : Limite nécessaire pour encourager la qualité
**Itération** : Limite 2 likes/jour (Free), illimité (Premium)

### Itération 4 : Activités comme Point d'Entrée
**Hypothèse initiale** : Activités seulement après match
**Résultat** : Peu d'activités créées, valeur limitée
**Leçon** : Activités doivent être un point d'entrée, pas seulement prolongation
**Itération** : Activités visibles même sans match, création facilitée

### Itération 5 : Carte comme Home
**Hypothèse initiale** : Page Home séparée avec widgets
**Résultat** : Friction, pas de valeur immédiate
**Leçon** : La carte est la Home, pas une page intermédiaire
**Itération** : Route `/` = carte directement, pas de page Home

---

## 🎓 Principes d'Itération Produit

### Principe 1 : Mesurer, Pas Deviner
**Règle** : Toute décision produit doit être validée par des métriques
- **Exemple** : Taux de match depuis carte vs matching classique
- **Exemple** : Rétention J30 des créateurs d'activités vs non-créateurs

### Principe 2 : Itérer Rapidement
**Règle** : Cycles courts (1-2 semaines) pour valider les hypothèses
- **Exemple** : Test A/B onboarding (court vs long)
- **Exemple** : Test limite likes (2 vs 5 vs illimité)

### Principe 3 : Écouter les Utilisateurs, Pas les Suivre Aveuglément
**Règle** : Comprendre le besoin sous-jacent, pas implémenter la demande
- **Exemple** : "Je veux plus de likes" → Besoin : meilleure qualité de matches
- **Exemple** : "Je veux voir plus de profils" → Besoin : meilleure découverte

### Principe 4 : Préférer la Simplicité
**Règle** : Moins de fonctionnalités, plus de valeur
- **Exemple** : Carte comme Home (pas de page séparée)
- **Exemple** : Onboarding ultra-court (pas de tutoriel)

### Principe 5 : Sécurité d'Abord
**Règle** : La sécurité est intégrée, pas ajoutée
- **Exemple** : Géolocalisation floutée par défaut
- **Exemple** : Like réciproque obligatoire pour messagerie

---

## 📞 Support & Feedback Utilisateur

### Canaux de Support
- **In-app** : Bouton "Aide" dans paramètres
- **Email** : support@canimeet.com
- **FAQ** : Page dédiée avec questions fréquentes
- **Communauté** : Forum/Groupe pour échanges entre utilisateurs

### Collecte de Feedback
- **NPS** : Enquête trimestrielle
- **Feedback contextuel** : Popup après actions clés (match, activité)
- **Suggestions** : Formulaire dans paramètres
- **Bugs** : Bouton "Signaler un problème" dans paramètres

### Traitement du Feedback
- **Priorisation** : Impact × Fréquence × Faisabilité
- **Communication** : Réponse sous 48h, mise à jour si implémenté
- **Itération** : Feedback intégré dans backlog produit

---

**Document finalisé le** : 2025-01-27  
**Statut** : ✅ COMPLET - Prêt pour implémentation  
**Version** : 1.0

