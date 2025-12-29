# Implémentation Carte Vivante - CaniMeet

## ✅ Ce qui a été implémenté

### Backend

#### 1. Nouvel endpoint `/api/walk-status/map-data`
- **Optimisé pour la carte** : Retourne tous les types de statuts en une seule requête
- **Filtrage par bounds** : Ne retourne que les statuts dans la zone visible
- **Privacy intégrée** :
  - `walking_now` : Position exacte (consentement implicite)
  - `available_today` : Zone floue (~100m)
  - `planned` : À implémenter avec géocodage
- **Cache intelligent** : TTL de 30s, clé basée sur bounds
- **Limite** : Maximum 100 marqueurs par type

#### 2. Modèle de données optimisé
```json
{
  "walking_now": [
    {
      "id": "user_pet_id",
      "lat": 48.8566,
      "lon": 2.3522,
      "pet_name": "Max",
      "owner_name": "Jean",
      "start_time": "2025-01-XX 10:30:00",
      "distance_km": 1.2,
      "privacy_level": "exact"
    }
  ],
  "available_today": [
    {
      "id": "user_pet_id",
      "lat": 48.8500, // Arrondi à ~100m
      "lon": 2.3400,
      "pet_name": "Luna",
      "owner_name": "Marie",
      "distance_km": 2.5,
      "privacy_level": "fuzzy"
    }
  ],
  "planned": [],
  "bounds": { "north": 48.90, "south": 48.80, "east": 2.40, "west": 2.30 },
  "last_update": "2025-01-XX 10:35:00",
  "next_update_in": 30
}
```

### Frontend

#### 1. Nouvelle page `/live-map`
- **Composant `LiveMap`** : Carte Leaflet complète avec rafraîchissement intelligent
- **Marqueurs personnalisés** :
  - 🟢 Vert : En balade maintenant (`walking_now`)
  - 🟡 Jaune : Disponible aujourd'hui (`available_today`)
  - 🔵 Bleu : Balade prévue (`planned`)
- **Zones floues** : Cercles pointillés pour les positions floutées

#### 2. Rafraîchissement adaptatif
- **Base** : 30s pour `walking_now`
- **Facteurs** :
  - Zoom : <12 (2x), 12-15 (1x), >15 (0.5x)
  - Connexion : WiFi (1x), 4G (1.5x), 2G/3G (2x)
  - Batterie : >50% (1x), 20-50% (1.5x), <20% (2x)
  - Visibilité : Visible (1x), Cachée (2x)
- **Formule** : `interval = base * zoomFactor * connectionFactor * batteryFactor * visibilityFactor`

#### 3. Optimisations batterie et réseau
- **Détection automatique** :
  - Type de connexion (Network Information API)
  - Niveau de batterie (Battery API)
  - Visibilité de la page (Page Visibility API)
- **Pause pendant mouvement** : Pas de rafraîchissement pendant pan/zoom
- **Debounce des bounds** : Ne met à jour que si changement significatif (>0.01°)

#### 4. UX simplifiée
- **Légende visuelle** : Icônes et couleurs claires
- **Statistiques en temps réel** : Compteurs de marqueurs
- **Popups informatifs** : Nom, distance, durée, privacy
- **Responsive** : Adapté mobile et desktop

## 📋 Fichiers créés/modifiés

### Backend
- `backend/controllers/WalkStatusController.php` : Méthode `getMapData()` ajoutée
- `backend/routes/walk_status.php` : Route `/walk-status/map-data` ajoutée

### Frontend
- `src/pages/LiveMap/LiveMap.jsx` : Nouvelle page complète
- `src/pages/LiveMap/LiveMap.scss` : Styles
- `src/services/api.js` : Méthode `getMapData()` ajoutée
- `src/App.jsx` : Route `/live-map` ajoutée
- `src/pages/Home/Home.jsx` : Lien vers carte vivante ajouté

### Documentation
- `docs/ARCHITECTURE_CARTE_VIVANTE.md` : Architecture complète
- `docs/IMPLEMENTATION_CARTE_VIVANTE.md` : Ce document

## 🔧 Configuration requise

### APIs navigateur utilisées
- **Geolocation API** : Position utilisateur
- **Network Information API** : Type de connexion (si disponible)
- **Battery API** : Niveau de batterie (si disponible)
- **Page Visibility API** : Visibilité de la page

### Dépendances
- `react-leaflet` : Carte interactive
- `leaflet` : Bibliothèque de cartes
- `@tanstack/react-query` : Gestion des requêtes et cache

## 📊 Métriques de performance

### Objectifs
- **Temps de réponse API** : < 200ms
- **Taille de réponse** : < 50KB
- **Fréquence de requêtes** : Adaptative (15s - 120s)
- **Impact batterie** : Minimal grâce aux optimisations

### Optimisations appliquées
1. **Cache côté serveur** : 30s TTL
2. **Filtrage par bounds** : Réduit la taille des réponses
3. **Rafraîchissement adaptatif** : Économise batterie et réseau
4. **Lazy loading** : Chargement progressif des marqueurs
5. **Debounce** : Évite les requêtes multiples

## 🔒 Privacy et sécurité

### Zones floues
- **Algorithme** : Arrondi à ~100m (`round(lat * 100) / 100`)
- **Affichage** : Cercle pointillé pour indiquer la zone
- **Message** : "Position approximative pour respecter la vie privée"

### Consentement
- **walking_now** : Position exacte (consentement implicite en balade)
- **available_today** : Zone floue par défaut
- **Paramètres utilisateur** : À implémenter pour personnaliser

## 🚀 Évolutions futures

### Court terme
- [ ] Géocodage des balades prévues (`planned`)
- [ ] Clustering automatique des marqueurs proches
- [ ] Paramètres utilisateur pour privacy
- [ ] Notifications push lors de proximité

### Moyen terme
- [ ] Web Workers pour calculs de clustering
- [ ] Index géospatiaux MySQL pour performance
- [ ] CDN pour tuiles de carte
- [ ] Cache Redis pour scalabilité

### Long terme
- [ ] Machine Learning pour prédire les zones actives
- [ ] Optimisation automatique selon usage
- [ ] Analytics avancées sur l'utilisation de la carte

## 💡 Justifications architecturales

### Rafraîchissement adaptatif
- **Zoom** : Plus on zoome, plus on a besoin de données fraîches
- **Connexion** : Réduire la fréquence sur connexions lentes
- **Batterie** : Préserver l'autonomie
- **Visibilité** : Pas besoin de rafraîchir si la carte est cachée

### Privacy par défaut
- **Zones floues** : Protège la vie privée sans compromettre l'utilité
- **Position exacte en balade** : Consentement implicite (on partage volontairement)
- **Message clair** : Transparence sur le floutage

### Scalabilité
- **Filtrage par bounds** : Limite le nombre de résultats
- **Cache** : Réduit la charge serveur
- **Limite par type** : Évite les réponses trop grandes
- **Index géospatiaux** : Performance optimale (à implémenter)

