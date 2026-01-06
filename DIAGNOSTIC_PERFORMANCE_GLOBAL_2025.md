# 🔍 DIAGNOSTIC GLOBAL PERFORMANCE & UX - MattingMatch

**Date** : 2025-01-27  
**Rôle** : Staff Performance & UX Engineer  
**Statut** : 🔄 DIAGNOSTIC EN COURS

---

## 📊 Phase 1 — Diagnostic GLOBAL

### A. Performance Perçue

#### 🔴 CRITIQUES - Lenteurs Perçues

1. **React Query : `staleTime: 0` partout**
   - **Problème** : Configuration globale `staleTime: 0` dans `main.jsx:246`
   - **Impact** : Refetch constants même si données identiques
   - **Localisation** : `src/main.jsx:246`
   - **Solution** : `staleTime` intelligent par type de données

2. **Chargements sans skeletons**
   - **Problème** : Spinners génériques au lieu de skeletons contextuels
   - **Impact** : Impression de lenteur, pas de feedback sur ce qui charge
   - **Localisation** : `App.jsx:61-93` (LoadingFallback générique)
   - **Solution** : Skeletons spécifiques par page

3. **Actions sans feedback immédiat**
   - **Problème** : Pas toutes les actions utilisent `InstantButton`
   - **Impact** : Délai perçu avant réaction
   - **Localisation** : Plusieurs composants (à identifier)
   - **Solution** : `InstantButton` partout

4. **Transitions brusques**
   - **Problème** : Pas de transitions entre pages
   - **Impact** : Changements visuels soudains
   - **Solution** : Transitions fluides (200ms max)

#### 🟡 MOYENS - Améliorations Possibles

1. **Optimistic UI partielle**
   - Certaines actions ont optimistic UI, pas toutes
   - Solution : Généraliser optimistic UI

2. **Cache non optimisé**
   - `gcTime: 2 * 60 * 1000` partout (2 minutes)
   - Solution : Cache adaptatif selon type de données

---

### B. Re-renders Excessifs

#### 🔴 CRITIQUES - Re-renders Inutiles

1. **`useSyncStoreWithQuery` déclenche trop souvent**
   - **Problème** : Écoute tous les changements React Query
   - **Impact** : Re-renders fréquents même si données identiques
   - **Localisation** : `src/hooks/useSyncStoreWithQuery.js:18-216`
   - **Solution** : Debounce + comparaison profonde avant update

2. **`useEffect` sans dépendances stables**
   - **Problème** : Dépendances recréées à chaque render
   - **Impact** : Effets déclenchés inutilement
   - **Localisation** : Plusieurs composants (à identifier)
   - **Solution** : `useMemo` / `useCallback` pour dépendances

3. **Composants lourds sans `React.memo`**
   - **Problème** : Re-render même si props identiques
   - **Impact** : Performance dégradée
   - **Localisation** : Composants de liste (Matching, Chat, etc.)
   - **Solution** : `React.memo` sur composants lourds

4. **Context mal utilisé**
   - **Problème** : Context global déclenche re-renders partout
   - **Impact** : Re-renders en cascade
   - **Solution** : Contexts séparés par domaine

#### 🟡 MOYENS - Optimisations Possibles

1. **Props recréées inutilement**
   - Objets/fonctions recréés à chaque render
   - Solution : `useMemo` / `useCallback`

2. **State trop global**
   - Store Zustand trop large
   - Solution : Stores séparés par domaine

---

### C. Design & Layout Multi-Device

#### 🔴 CRITIQUES - Incohérences Multi-Device

1. **Pas de breakpoints standardisés**
   - **Problème** : Breakpoints différents selon fichiers
   - **Impact** : Design incohérent entre pages
   - **Localisation** : Tous les fichiers SCSS
   - **Solution** : Variables breakpoints centralisées

2. **Desktop non optimisé**
   - **Problème** : Layout mobile adapté au desktop (pas l'inverse)
   - **Impact** : Densité d'information faible sur desktop
   - **Solution** : Layout desktop dédié

3. **Tablette ignorée**
   - **Problème** : Pas d'adaptations spécifiques tablette
   - **Impact** : UX dégradée sur tablette
   - **Solution** : Breakpoints et layout tablette

4. **PWA comportements spécifiques ignorés**
   - **Problème** : Pas d'adaptations pour PWA (standalone mode)
   - **Impact** : UI cassée en mode standalone
   - **Solution** : Détection PWA + adaptations

#### 🟡 MOYENS - Améliorations Possibles

1. **Tailles de zones cliquables**
   - Pas toujours adaptées au device
   - Solution : Tailles minimales par device

2. **Espacements**
   - Pas de système d'espacement cohérent
   - Solution : Variables d'espacement centralisées

---

## 🛠️ Phase 2 — Corrections Systémiques

### ⚡ A. Rendre l'App Fluide Partout

#### ✅ Correction 1 : `staleTime` Intelligent
- **Fichier** : `src/main.jsx`
- **Action** : Remplacer `staleTime: 0` par valeurs adaptées
- **Stratégie** :
  - Données statiques (profil) : `staleTime: 5 * 60 * 1000` (5 min)
  - Données semi-statiques (pets) : `staleTime: 2 * 60 * 1000` (2 min)
  - Données dynamiques (messages) : `staleTime: 0`
  - Données temps réel (balades) : `staleTime: 2000` (2s)

#### ✅ Correction 2 : Skeletons Contextuels
- **Fichier** : `src/components/Skeleton/`
- **Action** : Créer skeletons spécifiques par page
- **Pages prioritaires** : Home, Matching, Chat, LiveMap

#### ✅ Correction 3 : `InstantButton` Partout
- **Action** : Auditer tous les boutons et remplacer par `InstantButton`
- **Priorité** : Actions fréquentes (like, message, balade)

#### ✅ Correction 4 : Transitions Fluides
- **Fichier** : `src/styles/transitions-instant.scss`
- **Action** : Ajouter transitions entre pages (200ms max)

### 🧠 B. Stabiliser les Renders

#### ✅ Correction 5 : Optimiser `useSyncStoreWithQuery`
- **Fichier** : `src/hooks/useSyncStoreWithQuery.js`
- **Action** : 
  - Debounce plus agressif (500ms)
  - Comparaison profonde avant update
  - Flag pour éviter updates simultanés

#### ✅ Correction 6 : `React.memo` sur Composants Lourds
- **Composants prioritaires** :
  - `MatchingCard`
  - `MessageBubble`
  - `ActivityCard`
  - `PetCard`

#### ✅ Correction 7 : `useMemo` / `useCallback` Partout
- **Action** : Auditer tous les composants et ajouter mémorisation
- **Priorité** : Composants avec calculs coûteux

#### ✅ Correction 8 : Contexts Séparés
- **Action** : Séparer context global en contexts par domaine
- **Domaines** : Auth, Pets, Chat, Activities

### 📐 C. Repenser Design par Device

#### ✅ Correction 9 : Breakpoints Standardisés
- **Fichier** : `src/styles/variables.scss`
- **Action** : Définir breakpoints centralisés
- **Breakpoints** :
  - Mobile : `< 768px`
  - Tablette : `768px - 1024px`
  - Desktop : `> 1024px`

#### ✅ Correction 10 : Layout Desktop Dédié
- **Action** : Créer layouts spécifiques desktop
- **Pages prioritaires** : Home, Matching, Chat

#### ✅ Correction 11 : Adaptations PWA
- **Action** : Détecter mode standalone et adapter UI
- **Adaptations** : Safe area, navigation, status bar

### 🚀 D. Performance Réelle

#### ✅ Correction 12 : Réduire Payloads
- **Action** : Auditer réponses API et réduire données inutiles
- **Priorité** : Listes (matching, chat, activities)

#### ✅ Correction 13 : Cache Intelligent
- **Action** : Cache adaptatif selon type de données
- **Stratégie** : Voir Correction 1

#### ✅ Correction 14 : Lazy Loading Maîtrisé
- **Action** : Vérifier que lazy loading fonctionne correctement
- **Fichier** : `src/App.jsx` (déjà en place)

---

## 📊 Priorités

### 🔴 P0 - CRITIQUE (Impact Immédiat)
1. `staleTime` intelligent (Correction 1)
2. Optimiser `useSyncStoreWithQuery` (Correction 5)
3. Breakpoints standardisés (Correction 9)

### 🟡 P1 - IMPORTANT (Impact Moyen)
4. Skeletons contextuels (Correction 2)
5. `React.memo` composants lourds (Correction 6)
6. Layout desktop dédié (Correction 10)

### 🟢 P2 - AMÉLIORATION (Impact Faible)
7. `InstantButton` partout (Correction 3)
8. Transitions fluides (Correction 4)
9. Adaptations PWA (Correction 11)

---

## 🧪 Tests à Effectuer

1. **Performance** :
   - [ ] Mesurer re-renders (React DevTools Profiler)
   - [ ] Mesurer temps de chargement (Lighthouse)
   - [ ] Tester sur réseau lent (3G)

2. **Multi-device** :
   - [ ] Desktop (1920x1080)
   - [ ] Tablette (768x1024)
   - [ ] Mobile (375x667)
   - [ ] PWA standalone

3. **Fluidité** :
   - [ ] Toutes actions < 50ms feedback
   - [ ] Transitions fluides
   - [ ] Pas de flickers

