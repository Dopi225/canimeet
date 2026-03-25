# Inwoof — Livrable stratégique UI/UX / Produit (10 blocs)

Document de référence pour l’équipe produit, design et front-end. Aligné sur la vision : **réseau social réel des chiens dans ta ville**, PWA géolocalisée, communautaire et premium dans la perception.

---

## 1. Structure produit complète

### Pages principales et rôles

| Zone | Route(s) typiques | Rôle |
|------|-------------------|------|
| Acquisition | Landing, Login, Register, Onboarding | Comprendre la promesse, créer le compte, installer la PWA |
| Hub local | `/near-me` (Accueil connecté) | **Point d’entrée quotidien** : contexte ville/zone, progression profil, raccourcis (Découvrir, Sorties, Communauté), teaser activités, confiance |
| Découverte | `/matching` | Rencontre par profils (swipe / cartes), signal de compatibilité et proximité |
| Communauté | `/matches`, `/likes`, `/chat` | Relations établies, intérêts, conversations |
| Sorties | `/activities`, détail, création | Activités locales, carte, participation |
| Profil & animaux | `/me`, `/profile`, `/pets` | Identité humaine, fiches chiens, chien actif pour le matching |
| Localisation | `/location` | Ville, rayon, cohérence matching + activités |
| Monétisation | `/subscription`, pages Premium | Valeur perçue, limites freemium |
| Confiance | `/legal/*`, modération | Rassurance, règles, signalement |

### Parcours principal

1. Inscription → Onboarding (PWA, règles) → **Hub `/near-me`**  
2. Compléter chien + zone → **Découvrir** → Like / Match → **Messages**  
3. Retour quotidien : **Accueil** → activités du jour → swipe ou messages  

### Parcours secondaires

- Création d’activité depuis le hub ou la liste activités  
- Passage Premium depuis header / `/me`  
- Tutoriel rejouable depuis `/me`  

### Logique globale

- **Mobile-first**, barre du bas à 3 piliers : Accueil · Messages · Moi (le reste en hub + menu).  
- **Local d’abord** : tout message produit et tout écran clé rappellent la ville / la zone quand c’est pertinent.  
- **Progression visible** : jauge « chien + zone » tant que l’utilisateur n’est pas prêt pour le cœur du produit.

---

## 2. Nouvelle expérience utilisateur

### Flow complet (inscription → engagement régulier)

Landing → Register → Onboarding → **Hub** avec CTA clairs → Découverte → Match → Chat → rappels (notifs utiles, activités, présence locale) → retour **Hub** comme ancrage.

### Simplifié

- Un seul **accueil connecté** (`/near-me`) au lieu d’atterrir directement sur le swipe.  
- Navigation mobile réduite à 3 onglets pour réduire la charge cognitive.  

### Ajouté

- Hub avec **progression**, **teaser activités** (filtrable par ville), **bloc confiance**, **signaux temps réel** (balades) quand l’API le permet.  
- Page **Moi** (`/me`) pour regrouper profil / animaux / zone / réglages.  

### Supprimé / évité

- Surcharge de la barre du bas (plus 4–5 onglets concurrents).  
- Redondance « Près de moi » = swipe : renommé en **Découvrir** dans la nav secondaire.  

### Repensé

- Le matching reste le moteur d’émotion ; le hub est le **cadre local et la boucle de retour**.  

---

## 3. Design des écrans clés (structure concrète)

### Onboarding

- **Header** : étape, titre bienvenue.  
- **Sections** : PWA (iOS/Android), règles de sécurité, « où aller ensuite » (grille de liens).  
- **CTA** : « Passer et aller à l’accueil » → hub.  
- **Réassurance** : ton bienveillant, rappel tutoriel rejouable.  

### Home / Hub (`/near-me`)

- **Header** : marque + lien « Ajuster la zone », sous-titre avec ville si connue.  
- **Progression** : barre % + liens `/pets/new`, `/location`.  
- **Actions** : carte primaire « Découvrir des chiens », tuiles Sorties / Communauté / Animaux, lien secondaire création d’activité.  
- **Bloc live** (optionnel) : « En balade maintenant » + compteur / prénoms + lien vers sorties ou carte vivante.  
- **Teaser activités** : 3–4 lignes + « Tout voir ».  
- **Confiance** : liste courte + lien modération.  

### Découverte (`/matching`)

- **Header** : contexte local (ville, rayon, compatibilité).  
- **Carte** : `MatchingCard` avec signaux compatibilité / zone.  
- **Section** : activité locale en direct (signaux).  
- **Empty** : CTA zone, animaux, **retour hub**.  

### Profil chien

- Photo, attributs, tempérament, préférences ; CTA « actif pour matching » ; lien propriétaire / messagerie si match.  

### Messages (`/chat`)

- Liste conversations ; filtres matchs vs activités ; **empty states** avec Découvrir, Activités, **Accueil**.  

### Activités locales

- Liste + filtres + carte ; création guidée ; lien retour hub si besoin.  

---

## 4. Nouveaux composants (rôle / contenu / comportement)

| Composant | Rôle | Contenu | Comportement |
|-----------|------|---------|--------------|
| `LocalHubHeader` | Ancrage territorial | Titre, ville, lien zone | Navigue vers `/location` |
| `ProfileCompletionMeter` | Réduire l’abandon | %, étapes chien / zone | Liens profonds vers formulaires |
| `HubActivityTeaser` | Rétention | Titres, lieu, date | **Query avec `city` si disponible** ; lien liste / création |
| `HubWalkingNowStrip` | FOMO sain | Noms / compteur | `walkStatusApi.getNearby` ; masqué si vide |
| `TrustInline` | Réassurance | 3 bullets + lien | Statique + lien `/legal/moderation` |
| Cartes chien / activité (existants enrichis) | Décision rapide | Photo, distance, signaux | Tap → détail / swipe |
| Badges compatibilité | Clarifier le « pourquoi » | Score, zone, traits | Lecture seule sur carte |
| Progression / badges futurs | Gamification légère | Jalons locaux | À brancher sur événements réels (balade, activité) |
| Empty states intelligents | Guidage | 1 phrase + 2 CTA max | Jamais impasse sans « Accueil » ou action claire |

---

## 5. Design system (recommandations)

### Palette

- **Primaire** : corail chaleureux (identité Inwoof existante).  
- **Secondaire** : rose poudré pour affection / communauté.  
- **Succès** : vert émeraude (états OK, progression complète).  
- **Neutres** : fonds `#FAFAF9` / cartes blanches, bordures discrètes.  
- **Contraste** : texte principal foncé, secondaire gris bleuté.  

### Typographie

- **Display** : titre marque / hero (variable `--font-display` si définie).  
- **Corps** : une famille lisible mobile ; échelle fluide `clamp()` sur les titres de hub.  

### Boutons

- **Primaire** : plein dégradé corail, ombre légère.  
- **Secondaire** : lien texte ou outline pour ne pas concurrencer l’action principale.  
- **Tuiles hub** : style carte cliquable, hover bordure primaire.  

### Cartes

- `border-radius` cohérent (`$border-radius`, `$border-radius-lg`).  
- Ombre au hover sur listes cliquables.  

### Navigation

- Bottom bar : icônes stroke (`AppIcon`), labels courts.  
- Sidebar desktop : **Accueil** puis **Découvrir**, puis le reste.  

### États

- **Loading** : une ligne ou skeleton minimal sur teasers.  
- **Empty** : message + lien création ou liste complète.  
- **Error** : discret, retry si critique.  
- **Success** : toast ou inline bref.  

### Interactions

- Transitions 150–200 ms sur bordures / ombres.  
- Pas d’animations agressives sur le hub (lisibilité).  

---

## 6. Amélioration de l’engagement

- **Hub quotidien** : première chose vue après login.  
- **Activités filtrées par ville** : pertinence immédiate.  
- **Balades en direct** : raison de rouvrir l’app le soir / week-end.  
- **Notifications** : match, message, rappel activité J-1 / H-1, pas de spam.  
- **Progression profil** : gratification quand 100 %.  
- **Suggestions** : « 3 profils compatibles aujourd’hui » (futur : ML léger ou règles).  
- **Interactions rapides** : depuis le hub, 1 tap vers swipe ou sorties.  

---

## 7. Propositions au-dessus du brief (+20 %)

1. **Mode « sortie de 20 min »** : statut temporaire « je sors avec le chien » avec fenêtre horaire.  
2. **Sticker / réaction sur profil** (sans message) pour baisser la friction avant le match.  
3. **Carte des parcs favoris** crowdsourcée par ville.  
4. **Groupes de quartier** (canal léger type « 86000 ») modérés.  
5. **Rappel bien-être** : hydratation, température (lien météo locale).  
6. **Export calendrier** (.ics) pour une activité.  
7. **QR sur fiche chien** pour rencontre IRL sans friction.  
8. **Niveau « ambassadeur quartier »** pour organisateurs d’activités.  
9. **Double opt-in** visibilité exacte sur carte vs floue.  
10. **Journal de rencontres** (privé) : « vu à telle sortie » pour mémoire sociale du chien.  

---

## 8. Plan d’exécution front-end

### Organisation React (référence repo)

- Pages : `src/pages/NearMe/NearMeHub.jsx`, `src/pages/Me/MeHub.jsx`, `Matching`, `Activities`, `Chat`, etc.  
- Blocs hub : `src/components/LocalHub/*`  
- Shell : `src/components/Layout/Layout.jsx` + `Layout.scss`  
- Icônes : `src/components/icons/AppIcon.jsx`  
- Routes : `src/App.jsx` ; prefetch : `src/lib/routePrefetch.js`, `src/hooks/usePrefetch.js`  

### Bonnes pratiques

- **React Query** pour teasers et live (clés avec `city` / `user.id`).  
- **Lazy routes** pour pages lourdes.  
- Accessibilité : `aria-label` sur `<nav>` bottom, sections hub labelisées.  

---

## 9. Version directement utilisable (extraits)

### Hub — composition logique

```jsx
// Principe : données localisation déjà chargées côté parent pour titres + filtres
<LocalHubHeader cityLabel={cityLabel} hasLocation={hasLocationConfigured} />
<ProfileCompletionMeter hasPet={hasPet} hasLocation={hasLocationConfigured} />
{/* Actions rapides → /matching, /activities, /matches, /pets */}
<HubWalkingNowStrip />
<HubActivityTeaser cityFilter={cityLabel || undefined} />
<TrustInline />
```

### Teaser activités — idée de `queryKey`

```js
queryKey: ['activities', 'hub-teaser', cityFilter || 'all']
queryFn: () => activityApi.getAll({
  upcoming: 'true',
  limit: 8,
  ...(cityFilter ? { city: cityFilter } : {}),
})
```

---

## 10. Priorisation

| Priorité | Sujet | Impact |
|----------|--------|--------|
| Immédiat | Hub `/near-me`, redirections post-login, barre 3 onglets | Clarité navigation, rétention |
| Fort | Teaser activités par ville, strip balades, empty states avec Accueil | Pertinence locale, FOMO sain |
| Premium perçu | Polish typographique, cartes, cohérence tokens SCSS, moins de bruit visuel | Confiance et qualité ressentie |
| Ensuite | Notifs intelligentes, suggestions du jour, gamification locale | Engagement à long terme |

---

## Références code (implémentation actuelle)

- Hub : [`src/pages/NearMe/NearMeHub.jsx`](../src/pages/NearMe/NearMeHub.jsx)  
- Moi : [`src/pages/Me/MeHub.jsx`](../src/pages/Me/MeHub.jsx)  
- Composants hub : [`src/components/LocalHub/`](../src/components/LocalHub/) (dont `HubActivityTeaser.jsx`, `HubWalkingNowStrip.jsx`, `TrustInline.jsx`, etc.)  
- Layout / nav : [`src/components/Layout/Layout.jsx`](../src/components/Layout/Layout.jsx)  

*Document évolutif — à mettre à jour quand de nouvelles routes ou features sortent.*
