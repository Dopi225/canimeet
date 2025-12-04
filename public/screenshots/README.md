# Screenshots PWA - MattingMatch

## 📸 Instructions

Ce dossier contient les screenshots pour la PWA MattingMatch.

### Structure
- `web/` - Screenshots pour le web manifest (format landscape et portrait)
- `ios/` - Screenshots pour iOS App Store (si applicable)
- `android/` - Screenshots pour Android Play Store (si applicable)

### Création des Screenshots

Voir le guide complet dans `PWA_SCREENSHOTS_GUIDE.md` à la racine du projet.

### Tailles Requises

#### Web (manifest.json)
- Landscape: 1280 x 720 px
- Portrait: 720 x 1280 px
- Format: PNG ou JPEG
- Poids recommandé: < 500KB par image

### Pages à Capturer

1. Page d'accueil (`/`)
2. Page de matching (`/matching`)
3. Page des matches (`/matches`)
4. Page de chat (`/chat`)
5. Page de conversation (`/chat/:id`)
6. Page des activités (`/activities`)
7. Page des animaux (`/pets`)

### Outils

Utiliser Chrome DevTools (F12 → Device Toolbar) pour capturer aux bonnes tailles.

### Optimisation

Les images doivent être optimisées avant d'être ajoutées ici. Utiliser:
- TinyPNG (en ligne)
- Squoosh (Google)
- Sharp (CLI - déjà dans le projet)

---

**Note**: Les screenshots doivent être créés manuellement en naviguant dans l'application.

