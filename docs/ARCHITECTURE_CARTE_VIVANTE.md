# Architecture Carte Vivante - CaniMeet

## Objectif
Carte temps réel montrant :
- Chiens en balade actuellement (`walking_now`)
- Balades prévues prochainement (`planned`)
- Disponibilités proches (`available_today`)

## Modèle de Données

### Endpoint API : `/api/walk-status/map-data`
Retourne un payload optimisé pour la carte :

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
      "privacy_level": "exact" // ou "fuzzy" (zone floue)
    }
  ],
  "planned": [
    {
      "id": "user_pet_id",
      "lat": 48.8600,
      "lon": 2.3600,
      "pet_name": "Luna",
      "owner_name": "Marie",
      "planned_time": "2025-01-XX 15:00:00",
      "location_name": "Parc des Buttes-Chaumont",
      "distance_km": 2.5,
      "privacy_level": "exact"
    }
  ],
  "available_today": [
    {
      "id": "user_pet_id",
      "lat": 48.8500,
      "lon": 2.3400,
      "pet_name": "Rex",
      "owner_name": "Paul",
      "distance_km": 0.8,
      "privacy_level": "fuzzy" // Zone floue pour privacy
    }
  ],
  "bounds": {
    "north": 48.90,
    "south": 48.80,
    "east": 2.40,
    "west": 2.30
  },
  "last_update": "2025-01-XX 10:35:00",
  "next_update_in": 30 // secondes
}
```

### Optimisations Backend

#### 1. Agrégation par zone (clustering)
- Grouper les marqueurs proches selon le niveau de zoom
- Réduire le nombre de points à envoyer
- Calcul côté serveur pour économiser batterie client

#### 2. Filtrage par bounds
- Ne retourner que les statuts dans les bounds visibles
- Réduire la taille de la réponse
- Calculer les bounds depuis les paramètres de la carte

#### 3. Privacy (zones floues)
- `exact` : Position GPS précise (si `walking_now` et consentement)
- `fuzzy` : Position arrondie à ~100m (si `available_today` ou privacy activée)
- `hidden` : Pas de position (si privacy stricte)

#### 4. Cache intelligent
- Cache par bounds (clé = bounds hash)
- TTL : 30s pour `walking_now`, 60s pour `planned`, 120s pour `available_today`
- Invalidation lors des mises à jour de statut

## Fréquence de Mise à Jour

### Stratégie adaptative

#### Niveau de zoom
- **Zoom < 12** (vue large) : Rafraîchissement toutes les 60s
- **Zoom 12-15** (vue moyenne) : Rafraîchissement toutes les 30s
- **Zoom > 15** (vue détaillée) : Rafraîchissement toutes les 15s

#### Visibilité de la carte
- **Carte visible** : Rafraîchissement selon zoom
- **Carte en arrière-plan** : Rafraîchissement toutes les 120s
- **Carte cachée** : Pas de rafraîchissement

#### Type de connexion
- **WiFi** : Fréquence normale
- **4G/5G** : Fréquence réduite de 50%
- **2G/3G** : Fréquence réduite de 75%

#### Niveau de batterie
- **Batterie > 50%** : Fréquence normale
- **Batterie 20-50%** : Fréquence réduite de 50%
- **Batterie < 20%** : Rafraîchissement toutes les 120s minimum

#### Activité utilisateur
- **Carte en mouvement** (pan/zoom) : Pause rafraîchissement pendant mouvement
- **Carte statique** : Rafraîchissement normal
- **Interaction récente** : Rafraîchissement immédiat après interaction

### Formule de calcul
```
baseInterval = 30s (walking_now) | 60s (planned) | 120s (available_today)
zoomFactor = zoom < 12 ? 2 : zoom < 15 ? 1 : 0.5
visibilityFactor = visible ? 1 : 2
connectionFactor = wifi ? 1 : 4g ? 1.5 : 2
batteryFactor = battery > 50 ? 1 : battery > 20 ? 1.5 : 2

interval = baseInterval * zoomFactor * visibilityFactor * connectionFactor * batteryFactor
```

## Logique de Visibilité

### Privacy par défaut
- **walking_now** : Position exacte (consentement implicite en balade)
- **planned** : Position exacte si lieu public, sinon zone floue
- **available_today** : Zone floue par défaut (~100m)

### Paramètres utilisateur
- Option "Précision de localisation" : `exact` | `fuzzy` | `hidden`
- Option "Partager ma position en balade" : `true` | `false`

### Zones floues (fuzzy)
- Arrondir les coordonnées à ~100m
- Calcul : `lat_rounded = round(lat * 100) / 100` (≈111m)
- Afficher un cercle de zone au lieu d'un point précis

## UX Simplifiée

### Légende visuelle
- 🟢 **Point vert** : En balade maintenant
- 🟡 **Point jaune** : Disponible aujourd'hui
- 🔵 **Point bleu** : Balade prévue
- ⚪ **Cercle gris** : Zone floue (privacy)

### Interactions
- **Clic sur marqueur** : Popup avec infos (nom, distance, temps)
- **Clic sur zone floue** : Message "Position approximative pour respecter la vie privée"
- **Double-clic** : Centrer et zoomer sur le marqueur

### Performance
- **Clustering automatique** : Grouper les marqueurs proches
- **Lazy loading** : Charger les marqueurs au fur et à mesure du zoom
- **Virtualisation** : Ne rendre que les marqueurs visibles

## Scalabilité

### Backend
- **Index géospatiaux** : Index sur `(location_latitude, location_longitude)`
- **Pagination par bounds** : Limiter à 100 marqueurs par requête
- **CDN pour tiles** : Utiliser un CDN pour les tuiles de carte
- **Cache Redis** : Cache des résultats par bounds

### Frontend
- **Debounce des requêtes** : Éviter les requêtes multiples lors du zoom/pan
- **Throttle des updates** : Limiter les mises à jour de la carte
- **Web Workers** : Calculs de clustering dans un worker
- **Request batching** : Grouper les requêtes si possible

## Métriques

### Performance
- Temps de réponse API : < 200ms (objectif)
- Taille de réponse : < 50KB (objectif)
- Fréquence de requêtes : Adaptative selon contexte

### Utilisation
- Taux d'utilisation de la carte : % d'utilisateurs ouvrant la carte
- Temps moyen sur la carte : Mesurer l'engagement
- Interactions : Nombre de clics sur marqueurs

### Batterie
- Impact batterie : Mesurer la consommation avec/sans carte
- Optimisations : Ajuster les fréquences selon les retours

