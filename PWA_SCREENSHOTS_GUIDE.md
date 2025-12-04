# Guide de Création des Screenshots PWA - AUDIT 2025

## 📸 Vue d'ensemble

Ce guide explique comment créer et intégrer les screenshots pour la PWA MattingMatch, conformément aux meilleures pratiques PWA.

## 🎯 Objectif

Les screenshots PWA permettent aux utilisateurs de voir un aperçu de l'application avant de l'installer. Ils sont affichés dans les prompts d'installation et les stores d'applications.

## 📋 Spécifications Techniques

### Formats et Tailles Requis

Les screenshots doivent être créés dans plusieurs tailles pour différentes plateformes :

#### iOS (App Store)
- **iPhone 6.7" (iPhone 14 Pro Max, 15 Pro Max)**: 1290 x 2796 px
- **iPhone 6.5" (iPhone 11 Pro Max, XS Max)**: 1242 x 2688 px
- **iPhone 5.5" (iPhone 8 Plus)**: 1242 x 2208 px
- **iPad Pro 12.9"**: 2048 x 2732 px
- **iPad Pro 11"**: 1668 x 2388 px

#### Android (Play Store)
- **Téléphone**: 1080 x 1920 px (minimum)
- **Tablette**: 1200 x 1920 px (minimum)
- **Format recommandé**: 16:9 ou 9:16

#### Web (manifest.json)
- **Format**: PNG ou JPEG
- **Tailles recommandées**: 
  - 1280 x 720 px (landscape)
  - 720 x 1280 px (portrait)
  - 1920 x 1080 px (HD)

## 🖼️ Pages à Capturer

### Pages Principales (Priorité Haute)
1. **Page d'accueil / Landing** (`/`)
   - Affiche les fonctionnalités principales
   - Design moderne et accueillant

2. **Page de Matching** (`/matching`)
   - Interface de swipe avec profils d'animaux
   - Montre l'interaction principale de l'app

3. **Page des Matches** (`/matches`)
   - Liste des correspondances
   - Design de cartes avec photos

4. **Page de Chat** (`/chat`)
   - Liste des conversations
   - Interface de messagerie

5. **Page de Conversation** (`/chat/:id`)
   - Messages échangés
   - Interface de chat moderne

6. **Page des Activités** (`/activities`)
   - Liste des activités disponibles
   - Carte interactive (optionnel)

7. **Page Profil Animal** (`/pets`)
   - Liste des animaux de l'utilisateur
   - Formulaire de création/édition

### Pages Secondaires (Priorité Moyenne)
8. **Page de Connexion** (`/login`)
9. **Page d'Inscription** (`/register`)
10. **Page de Profil Utilisateur** (`/profile`)
11. **Page de Détails d'Activité** (`/activities/:id`)

## 🛠️ Outils Recommandés

### Pour Capturer les Screenshots
1. **Chrome DevTools** (F12 → Device Toolbar)
   - Simule différents appareils
   - Capture d'écran intégrée

2. **Firefox Responsive Design Mode**
   - Simule différents appareils
   - Capture d'écran intégrée

3. **Outils en ligne**
   - [Responsively App](https://responsively.app/)
   - [BrowserStack](https://www.browserstack.com/)

### Pour Optimiser les Images
1. **ImageOptim** (Mac)
2. **TinyPNG** (En ligne)
3. **Squoosh** (Google, en ligne)
4. **Sharp** (CLI - déjà dans le projet)

## 📝 Étapes de Création

### Étape 1 : Préparation
```bash
# Créer le dossier pour les screenshots
mkdir -p public/screenshots
mkdir -p public/screenshots/ios
mkdir -p public/screenshots/android
mkdir -p public/screenshots/web
```

### Étape 2 : Configuration du Navigateur
1. Ouvrir l'application en mode développement
2. Utiliser Chrome DevTools (F12)
3. Activer le mode appareil (Ctrl+Shift+M)
4. Sélectionner l'appareil cible (iPhone 14 Pro Max, etc.)
5. Ajuster le zoom à 100%

### Étape 3 : Capture
1. Naviguer vers chaque page
2. Attendre le chargement complet
3. Masquer les éléments de développement (console, etc.)
4. Capturer l'écran (Ctrl+Shift+P → "Capture screenshot")

### Étape 4 : Optimisation
```bash
# Utiliser Sharp pour optimiser (déjà dans le projet)
npm run optimize-screenshots
```

### Étape 5 : Intégration dans manifest.json
```json
{
  "screenshots": [
    {
      "src": "/screenshots/web/home-landscape.png",
      "sizes": "1280x720",
      "type": "image/png",
      "form_factor": "wide",
      "label": "Page d'accueil"
    },
    {
      "src": "/screenshots/web/matching-portrait.png",
      "sizes": "720x1280",
      "type": "image/png",
      "form_factor": "narrow",
      "label": "Page de matching"
    }
  ]
}
```

## 🎨 Bonnes Pratiques

### Design
- ✅ Utiliser des données réalistes (pas de Lorem Ipsum)
- ✅ Masquer les informations sensibles
- ✅ Utiliser le mode sombre si disponible
- ✅ Montrer les interactions principales
- ✅ Inclure des animations si pertinentes

### Technique
- ✅ Optimiser les images (WebP si possible)
- ✅ Nommer les fichiers de manière descriptive
- ✅ Utiliser des tailles exactes (pas de redimensionnement)
- ✅ Vérifier la qualité sur différents appareils
- ✅ Tester l'affichage dans le manifest

### Contenu
- ✅ Montrer les fonctionnalités principales
- ✅ Utiliser des données cohérentes
- ✅ Éviter les contenus offensants
- ✅ Respecter les guidelines des stores

## 📂 Structure de Fichiers Recommandée

```
public/
  screenshots/
    ios/
      iphone-6.7-home.png
      iphone-6.7-matching.png
      iphone-6.7-matches.png
      iphone-6.7-chat.png
      ipad-12.9-activities.png
    android/
      phone-home.png
      phone-matching.png
      phone-matches.png
      phone-chat.png
      tablet-activities.png
    web/
      home-landscape.png
      home-portrait.png
      matching-landscape.png
      matching-portrait.png
      matches-landscape.png
      matches-portrait.png
      chat-landscape.png
      chat-portrait.png
      activities-landscape.png
      activities-portrait.png
```

## 🔧 Script d'Optimisation (Optionnel)

Créer un script `scripts/optimize-screenshots.js` :

```javascript
import sharp from 'sharp'
import fs from 'fs'
import path from 'path'

const screenshotsDir = 'public/screenshots'
const outputDir = 'public/screenshots/optimized'

// Créer le dossier de sortie
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true })
}

// Fonction pour optimiser une image
async function optimizeImage(inputPath, outputPath) {
  await sharp(inputPath)
    .resize(1920, 1080, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 85 })
    .toFile(outputPath)
  console.log(`✓ Optimisé: ${path.basename(outputPath)}`)
}

// Parcourir tous les fichiers
// ... (implémentation complète)
```

## ✅ Checklist de Validation

- [ ] Toutes les pages principales ont des screenshots
- [ ] Les images sont optimisées (< 500KB chacune)
- [ ] Les tailles correspondent aux spécifications
- [ ] Le manifest.json est mis à jour
- [ ] Les screenshots s'affichent correctement dans le prompt d'installation
- [ ] Les images sont testées sur différents appareils
- [ ] Les noms de fichiers sont descriptifs
- [ ] Les données affichées sont réalistes et cohérentes

## 🚀 Prochaines Étapes

1. **Créer les screenshots** selon ce guide
2. **Optimiser les images** avec les outils recommandés
3. **Intégrer dans manifest.json** avec les bonnes tailles
4. **Tester l'affichage** dans le prompt d'installation PWA
5. **Valider** sur différents navigateurs et appareils

## 📚 Ressources

- [MDN: Web App Manifest - Screenshots](https://developer.mozilla.org/en-US/docs/Web/Manifest/screenshots)
- [PWA Builder: Screenshots](https://docs.pwabuilder.com/#/builder/screenshots)
- [Chrome: Add to Home Screen](https://developer.chrome.com/docs/android/custom-tabs/trusted-web-activity/)

---

**Note**: Ce guide a été créé dans le cadre de l'audit complet 2025. Les screenshots doivent être créés manuellement en naviguant dans l'application et en capturant les écrans aux bonnes tailles.

