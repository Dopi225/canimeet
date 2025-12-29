# 🔍 Audit UX/UI Complet - Carte Vivante

**Date** : 2025-01-27  
**Périmètre** : Carte vivante (`/live-map`) et toutes les fonctionnalités liées

---

## 📋 1. PARCOURS UTILISATEUR

### 1.1 Entrée dans la fonctionnalité

**Points d'entrée identifiés :**
- ✅ Navigation depuis Home (`navigate('/live-map')`)
- ✅ Navigation depuis `NearbyWalkersWidget` (bouton "Voir la carte")
- ✅ Navigation depuis `WalkImminentWidget` (bouton "Voir la carte")
- ✅ Navigation depuis Layout (bottom nav)
- ✅ Redirection automatique après démarrage de balade (`startWalkMutation` → `navigate('/live-map')`)

**Problèmes identifiés :**
- ⚠️ **Pas de contexte clair à l'arrivée** : L'utilisateur arrive sur une carte sans comprendre immédiatement ce qu'il peut faire
- ⚠️ **Pas de guidance initiale** : Aucun onboarding ou tooltip pour expliquer les différents marqueurs
- ⚠️ **Header trop chargé** : Le header avec légende prend beaucoup d'espace vertical (problème mobile)

### 1.2 Compréhension immédiate de l'objectif

**Points positifs :**
- ✅ Titre clair "Carte Vivante"
- ✅ Sous-titre explicatif "Découvrez qui est en balade autour de vous en temps réel"
- ✅ Légende avec icônes colorées

**Problèmes identifiés :**
- ⚠️ **Légende trop dense** : 4 items avec texte complet, prend beaucoup d'espace
- ⚠️ **Pas d'indication de statut personnel** : L'utilisateur ne voit pas clairement s'il est visible sur la carte
- ⚠️ **Action principale pas évidente** : Pas de CTA clair pour démarrer une balade si pas en balade

### 1.3 Actions principales vs secondaires

**Actions principales identifiées :**
- Voir qui est en balade (✅ clair)
- Liker un profil depuis la carte (⚠️ pas très visible dans les popups)
- Démarrer une balade (❌ pas de CTA évident sur la carte)

**Actions secondaires :**
- Voir les détails d'un profil (✅ dans popup)
- Voir la distance (✅ affichée)
- Voir la liste des utilisateurs (⚠️ bottom sheet peu visible)

**Problèmes identifiés :**
- ❌ **Action principale manquante** : Pas de bouton "Démarrer ma balade" visible si pas en balade
- ⚠️ **Liste des utilisateurs cachée** : Le bottom sheet est en position absolue en bas, peut être masqué par les stats
- ⚠️ **Likes peu visibles** : Bouton "❤️ Liker" dans popup, pas très proéminent

### 1.4 Sortie / confirmation / retour

**Points positifs :**
- ✅ Navigation standard via Layout
- ✅ Retour possible via bottom nav

**Problèmes identifiés :**
- ⚠️ **Pas de feedback après like** : Toast générique, pas de confirmation visuelle sur la carte
- ⚠️ **Pas d'indication de succès** : Après avoir liké, le marqueur ne change pas visuellement

---

## 🏗️ 2. STRUCTURE & DISPOSITION

### 2.1 Organisation des blocs

**Structure actuelle :**
```
┌─────────────────────────┐
│ Header (légende)        │ ← Prend ~25% de l'écran
├─────────────────────────┤
│                         │
│      Carte Leaflet      │ ← Prend ~60% de l'écran
│                         │
├─────────────────────────┤
│ Stats (bottom center)   │ ← Position absolue
│ Liste utilisateurs      │ ← Position absolue, peut chevaucher
└─────────────────────────┘
```

**Problèmes identifiés :**
- ❌ **Header trop volumineux** : Prend trop d'espace vertical, surtout sur mobile
- ⚠️ **Stats et liste se chevauchent** : Position absolue peut créer des conflits
- ⚠️ **Pas de hiérarchie claire** : Tous les éléments ont la même importance visuelle
- ⚠️ **Légende toujours visible** : Devrait être collapsible ou intégrée différemment

### 2.2 Ordre de lecture naturel

**Problèmes identifiés :**
- ⚠️ **Légende avant la carte** : L'utilisateur lit la légende avant de voir la carte
- ⚠️ **Stats en bas** : L'utilisateur doit scroller/regarder en bas pour voir les stats
- ⚠️ **Liste utilisateurs cachée** : Position absolue en bas, pas visible immédiatement

### 2.3 Groupements logiques

**Problèmes identifiés :**
- ⚠️ **Légende séparée de la carte** : Devrait être intégrée ou accessible via un bouton
- ⚠️ **Stats séparées de la liste** : Devraient être groupées logiquement
- ⚠️ **Actions dispersées** : Like dans popup, pas de CTA centralisé

### 2.4 Densité d'information

**Problèmes identifiés :**
- ⚠️ **Header trop dense** : Légende avec 4 items + titre + sous-titre
- ⚠️ **Popups chargées** : Beaucoup d'informations dans les popups (nom, propriétaire, distance, durée, like)
- ⚠️ **Liste utilisateurs longue** : Peut être très longue si beaucoup d'utilisateurs

---

## 🎨 3. DESIGN VISUEL

### 3.1 Hiérarchie visuelle

**Problèmes identifiés :**
- ⚠️ **Tous les marqueurs ont la même taille** : walking_now devrait être plus proéminent
- ⚠️ **Stats peu visibles** : Fond blanc avec blur, peut se fondre dans la carte
- ⚠️ **Pas de contraste clair** : Tous les éléments ont le même poids visuel

### 3.2 Couleurs et contrastes

**Points positifs :**
- ✅ Couleurs distinctes pour chaque statut (vert, orange, bleu)
- ✅ Gradients modernes

**Problèmes identifiés :**
- ⚠️ **Contraste insuffisant** : Stats sur fond blanc avec blur, peut être difficile à lire
- ⚠️ **Cohérence limitée** : Certains éléments utilisent des couleurs inline, pas de design system

### 3.3 Typographie

**Problèmes identifiés :**
- ⚠️ **Tailles de police incohérentes** : Mix de tailles inline et classes
- ⚠️ **Hiérarchie typographique faible** : Pas de distinction claire entre titres, sous-titres, corps

### 3.4 Boutons et CTA

**Problèmes identifiés :**
- ❌ **Pas de CTA principal** : Pas de bouton "Démarrer ma balade" visible
- ⚠️ **Boutons de like peu visibles** : Dans les popups, pas très proéminents
- ⚠️ **États disabled peu clairs** : Boutons disabled avec opacity 0.5, pas très explicite

### 3.5 Icônes et symboles

**Points positifs :**
- ✅ Emojis expressifs (🚶, 🐾, 📅)
- ✅ Icônes de légende cohérentes

**Problèmes identifiés :**
- ⚠️ **Mix emojis/icônes** : Pas de cohérence entre emojis et icônes SVG
- ⚠️ **Taille des icônes** : Emojis dans les marqueurs peuvent être trop petits sur certains écrans

---

## ⚡ 4. ÉTATS & MICRO-INTERACTIONS

### 4.1 États de chargement

**Problèmes identifiés :**
- ⚠️ **Loader générique** : Spinner simple, pas de message contextuel
- ⚠️ **Pas de skeleton** : Pas de placeholder pendant le chargement
- ⚠️ **Pas d'indication de rafraîchissement** : L'utilisateur ne sait pas que la carte se rafraîchit

### 4.2 États vides

**Points positifs :**
- ✅ Message d'état vide présent
- ✅ CTA pour démarrer une balade

**Problèmes identifiés :**
- ⚠️ **Message peu engageant** : "Aucune balade visible" est négatif
- ⚠️ **CTA pas assez visible** : Bouton dans le message, pas très proéminent

### 4.3 États d'erreur

**Problèmes identifiés :**
- ❌ **Pas de gestion d'erreur visible** : Si la carte ne charge pas, pas de message d'erreur
- ❌ **Pas de retry** : Pas de bouton pour réessayer en cas d'erreur

### 4.4 États de succès

**Problèmes identifiés :**
- ⚠️ **Pas de feedback après like** : Toast générique, pas de changement visuel sur la carte
- ⚠️ **Pas d'indication de match** : Si match après like, pas d'indication visuelle sur la carte

### 4.5 Transitions

**Problèmes identifiés :**
- ⚠️ **Animations limitées** : Seulement pulse sur les marqueurs
- ⚠️ **Pas de transition sur les popups** : Apparition/disparition brutale
- ⚠️ **Pas de transition sur la liste** : Apparition/disparition brutale

### 4.6 Hover / focus / disabled

**Problèmes identifiés :**
- ⚠️ **Pas de hover sur mobile** : Pas d'alternative tactile
- ⚠️ **Focus peu visible** : Pas de style focus clair pour accessibilité
- ⚠️ **Disabled peu explicite** : Opacity 0.5, pas de message explicatif

---

## ✍️ 5. COPYWRITING UX

### 5.1 Titres

**Problèmes identifiés :**
- ⚠️ **"Carte Vivante" peu actionnable** : Ne dit pas ce que l'utilisateur peut faire
- ⚠️ **Sous-titre long** : "Découvrez qui est en balade autour de vous en temps réel" est verbeux

### 5.2 Labels

**Problèmes identifiés :**
- ⚠️ **"En balade maintenant"** : Long, pourrait être "En balade"
- ⚠️ **"Disponible aujourd'hui"** : Long, pourrait être "Disponible"
- ⚠️ **"Balade prévue"** : Long, pourrait être "Prévue"

### 5.3 Boutons

**Problèmes identifiés :**
- ⚠️ **"❤️ Liker ce profil"** : Long, pourrait être "Liker" ou juste "❤️"
- ⚠️ **"Voir la carte"** : Redondant si déjà sur la carte
- ❌ **Pas de bouton "Démarrer ma balade"** : Action principale manquante

### 5.4 Messages d'erreur

**Problèmes identifiés :**
- ❌ **Pas de messages d'erreur** : Pas de gestion d'erreur visible

### 5.5 Aide contextuelle

**Problèmes identifiés :**
- ❌ **Pas d'aide contextuelle** : Pas de tooltips ou d'explications
- ❌ **Pas d'onboarding** : Pas d'explication pour les nouveaux utilisateurs

---

## 🎯 RÉSUMÉ DES PROBLÈMES PAR IMPACT UTILISATEUR

### 🔴 CRITIQUE (Bloquant)
1. **Pas de CTA principal** : Impossible de démarrer une balade depuis la carte
2. **Pas de gestion d'erreur** : Si la carte ne charge pas, l'utilisateur est perdu
3. **Header trop volumineux** : Prend trop d'espace, surtout sur mobile

### 🟠 IMPORTANT (Friction majeure)
4. **Légende trop dense** : Prend trop d'espace, devrait être collapsible
5. **Liste utilisateurs cachée** : Position absolue, peut être masquée
6. **Pas de feedback après actions** : Like, match, etc. pas de feedback visuel
7. **Pas d'indication de statut personnel** : L'utilisateur ne sait pas s'il est visible

### 🟡 MOYEN (Amélioration UX)
8. **Popups chargées** : Trop d'informations dans les popups
9. **Transitions limitées** : Pas de micro-interactions fluides
10. **Copywriting verbeux** : Textes trop longs
11. **Pas d'aide contextuelle** : Pas de tooltips ou d'explications

---

## ✅ PROPOSITION DE NOUVELLE EXPÉRIENCE

### Objectifs de la refonte :
1. **Rendre l'action principale évidente** : Bouton "Démarrer ma balade" proéminent
2. **Simplifier la navigation** : Header compact, légende collapsible
3. **Améliorer le feedback** : États visuels clairs pour toutes les actions
4. **Optimiser l'espace** : Plus d'espace pour la carte, moins pour le header
5. **Guider l'utilisateur** : Tooltips, états vides engageants, messages clairs

### Nouvelle structure proposée :
```
┌─────────────────────────┐
│ Header compact (titre)  │ ← Réduit à ~10% de l'écran
│ [Menu] [Légende] [Filtres] │
├─────────────────────────┤
│                         │
│      Carte Leaflet      │ ← Prend ~75% de l'écran
│                         │
│  [CTA: Démarrer balade] │ ← Flottant si pas en balade
├─────────────────────────┤
│ Stats + Liste (drawer)  │ ← Drawer rétractable
└─────────────────────────┘
```

---

**Prochaines étapes** : Implémentation de la refonte UX/UI complète

