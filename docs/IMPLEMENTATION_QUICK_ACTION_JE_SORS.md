# Implémentation Quick Action "Je Sors" - 1 Clic

## 🎯 Objectif

Transformer l'action "Je pars en balade" en réflexe quotidien accessible en 1 clic depuis la Home.

## 📋 Ce qui sera implémenté

### 1. Bouton Flottant "Je Sors" 🚶
- **Position** : Fixe en bas à droite, toujours visible
- **Design** : Grand (64x64px), coloré (#FF6B35), avec icône 🚶
- **Comportement** : 
  - 1 clic → Démarre la balade si animal actif
  - Si pas d'animal → Sélection rapide
  - Si déjà en balade → Affiche "Terminer la balade"

### 2. Shortcut PWA "Je Sors"
- **Manifest** : Ajout de `shortcuts` avec action "start-walk"
- **Handler** : Route `/start-walk` qui démarre directement
- **Accessible** : Depuis l'icône de l'app installée (long press)

### 3. Installation PWA Contextuelle
- **Trigger** : Après 2-3 utilisations de "Je sors"
- **Message** : "Installez CaniMeet pour démarrer une balade en 1 clic depuis votre écran d'accueil"
- **Timing** : Au moment où l'utilisateur comprend la valeur

## 🔧 Implémentation Technique

### Fichiers à modifier/créer

1. **`src/pages/Home/Home.jsx`** : Ajout bouton flottant
2. **`src/pages/Home/Home.scss`** : Styles bouton flottant
3. **`public/manifest.json`** : Ajout shortcuts
4. **`src/App.jsx`** : Route `/start-walk`
5. **`src/components/InstallPrompt/InstallPrompt.jsx`** : Nouveau composant
6. **`src/hooks/useInstallPrompt.js`** : Hook pour gérer l'installation

## 📊 Métriques

- **Temps pour démarrer balade** : <5 secondes (objectif)
- **Taux d'utilisation** : +50% (objectif)
- **Taux d'installation PWA** : +30% (objectif)

