# 🔍 Audit UX/UI Complet V2 - Carte Vivante

**Date** : 2025-01-27  
**Périmètre** : Carte vivante + Likes + Liste utilisateurs

---

## 📋 1. PARCOURS UTILISATEUR ACTUEL

### 1.1 Point d'entrée
- ✅ Navigation depuis Home, widgets, bottom nav
- ✅ Redirection automatique après démarrage de balade
- ⚠️ **Problème** : Pas de contexte clair à l'arrivée (que faire ?)

### 1.2 Actions principales vs secondaires

**Actions principales identifiées :**
- Voir qui est en balade (✅ clair)
- Démarrer une balade (✅ CTA flottant ajouté)
- Liker un profil (⚠️ peu visible dans popups)

**Actions secondaires :**
- Voir les détails d'un profil (✅ dans popup)
- Voir la distance (✅ affichée)
- Voir la liste des utilisateurs (⚠️ drawer caché par défaut)

**Problèmes identifiés :**
- ⚠️ **Like peu visible** : Bouton dans popup, pas très proéminent
- ⚠️ **Liste utilisateurs cachée** : Drawer fermé par défaut, utilisateur ne sait pas qu'elle existe
- ⚠️ **Pas de feedback visuel après like** : Toast générique, pas de changement sur la carte
- ⚠️ **Popups chargées** : Trop d'informations, hiérarchie peu claire

---

## 🏗️ 2. STRUCTURE & DISPOSITION

### 2.1 Popups (CRITIQUE)

**Problèmes identifiés :**
- ❌ **Trop d'informations** : Nom, propriétaire, distance, durée, like, compteur
- ❌ **Hiérarchie peu claire** : Tous les éléments ont le même poids visuel
- ❌ **Styles inline** : Pas de cohérence, difficile à maintenir
- ❌ **Bouton like peu visible** : Même style que les autres boutons
- ❌ **Pas de photo** : L'utilisateur ne voit pas l'animal
- ❌ **Compteur de likes verbeux** : "2 likes restants aujourd'hui" est long

**Structure actuelle :**
```
┌─────────────────────┐
│ 🚶 Nom Animal       │
│ Propriétaire        │
│ ⏱️ Durée            │
│ 📍 Distance         │
│ [❤️ Liker]          │
│ "2 likes restants"  │
└─────────────────────┘
```

**Structure proposée :**
```
┌─────────────────────┐
│ [Photo]             │
│ Nom Animal          │
│ Propriétaire        │
│ ───────────────────│
│ 📍 0.5 km           │
│ ⏱️ 15 min           │
│ [❤️ Liker]          │
└─────────────────────┘
```

### 2.2 Liste utilisateurs dans drawer

**Problèmes identifiés :**
- ⚠️ **Drawer fermé par défaut** : L'utilisateur ne sait pas qu'il existe
- ⚠️ **Styles inline** : Pas de cohérence
- ⚠️ **Pas de photos** : Liste peu engageante
- ⚠️ **Boutons like identiques** : Pas de distinction visuelle
- ⚠️ **Pas de tri** : Ordre non optimisé (distance, statut)

**Structure actuelle :**
```
┌─────────────────────┐
│ Stats               │
│ ───────────────────│
│ 🚶 En balade (3)    │
│ [Item] [Like]       │
│ [Item] [Like]       │
│ 🐾 Disponibles (2)  │
│ [Item] [Like]       │
└─────────────────────┘
```

**Structure proposée :**
```
┌─────────────────────┐
│ Stats (compact)     │
│ ───────────────────│
│ [Photo] Nom         │
│      📍 0.3 km      │
│      [❤️]           │
│ [Photo] Nom         │
│      📍 0.5 km      │
│      [❤️]           │
└─────────────────────┘
```

---

## 🎨 3. UI & DESIGN VISUEL

### 3.1 Popups

**Problèmes identifiés :**
- ❌ **Pas de photo** : L'utilisateur ne voit pas l'animal
- ❌ **Styles inline** : Pas de cohérence avec le design system
- ❌ **Bouton like générique** : Même style que les autres boutons
- ❌ **Hiérarchie faible** : Tous les éléments ont le même poids
- ❌ **Pas d'indication de statut** : Difficile de distinguer les types

### 3.2 Liste utilisateurs

**Problèmes identifiés :**
- ❌ **Pas de photos** : Liste peu engageante
- ❌ **Styles inline** : Pas de cohérence
- ❌ **Boutons like identiques** : Pas de distinction
- ❌ **Pas de tri** : Ordre non optimisé

### 3.3 Feedback après like

**Problèmes identifiés :**
- ❌ **Pas de changement visuel** : Le marqueur ne change pas
- ❌ **Toast générique** : "Like envoyé ! ❤️" peu informatif
- ❌ **Pas d'indication de match** : Si match, pas d'indication visuelle immédiate

---

## ⚡ 4. ÉTATS & FEEDBACK

### 4.1 États de like

**Problèmes identifiés :**
- ❌ **Pas de feedback visuel** : Le bouton change mais pas le marqueur
- ❌ **Pas d'indication de loading** : L'utilisateur ne sait pas si ça charge
- ❌ **Pas d'indication de match** : Si match, pas d'indication visuelle
- ⚠️ **Toast générique** : "Like envoyé ! ❤️" peu informatif

### 4.2 États disabled

**Problèmes identifiés :**
- ⚠️ **Peu explicite** : Opacity 0.5, pas de message clair
- ⚠️ **Pas de tooltip** : L'utilisateur ne sait pas pourquoi c'est disabled

---

## ✍️ 5. COPYWRITING

### 5.1 Popups

**Problèmes identifiés :**
- ⚠️ **"❤️ Liker ce profil"** : Long, pourrait être "Liker" ou juste "❤️"
- ⚠️ **"✓ Déjà liké"** : Peu engageant, pourrait être "✓ Liké"
- ⚠️ **"2 likes restants aujourd'hui"** : Verbeux, pourrait être "2 restants"

### 5.2 Liste utilisateurs

**Problèmes identifiés :**
- ⚠️ **"🚶 En balade maintenant (3)"** : Long, pourrait être "En balade (3)"
- ⚠️ **"🐾 Disponibles aujourd'hui (2)"** : Long, pourrait être "Disponibles (2)"

---

## 🎯 PROBLÈMES PAR IMPACT

### 🔴 CRITIQUE
1. **Popups chargées** : Trop d'informations, hiérarchie peu claire
2. **Pas de photos** : L'utilisateur ne voit pas l'animal
3. **Pas de feedback visuel après like** : Le marqueur ne change pas
4. **Styles inline** : Pas de cohérence, difficile à maintenir

### 🟠 IMPORTANT
5. **Liste utilisateurs cachée** : Drawer fermé par défaut
6. **Bouton like peu visible** : Même style que les autres boutons
7. **Pas de tri** : Ordre non optimisé
8. **Copywriting verbeux** : Textes trop longs

### 🟡 MOYEN
9. **Pas d'indication de loading** : L'utilisateur ne sait pas si ça charge
10. **Toast générique** : Peu informatif
11. **Pas d'indication de match** : Si match, pas d'indication visuelle

---

## ✅ PROPOSITION D'AMÉLIORATION

### Objectifs :
1. **Simplifier les popups** : Moins d'informations, hiérarchie claire
2. **Ajouter des photos** : Rendre les popups et la liste plus engageantes
3. **Améliorer le feedback** : Changement visuel après like, indication de match
4. **Harmoniser le design** : Utiliser le design system, supprimer les styles inline
5. **Améliorer la liste** : Photos, tri, design cohérent
6. **Améliorer le copywriting** : Textes plus courts et actionnables

---

**Prochaines étapes** : Implémentation des améliorations

