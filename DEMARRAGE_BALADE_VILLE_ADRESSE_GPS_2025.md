# 🚶 Démarrage Balade : Ville, Adresse ou GPS

**Date** : 2025-01-27  
**Rôle** : Senior Product Engineer  
**Fonctionnalité** : Permettre de démarrer une balade avec ville, adresse ou GPS  
**Statut** : ✅ Implémenté

---

## 📋 OBJECTIF

Permettre aux utilisateurs de démarrer une balade avec :
1. **Ville** : Juste le nom de la ville
2. **Adresse** : Adresse complète (rue, numéro, ville)
3. **GPS** : Coordonnées GPS précises
4. **Lieu** : Nom de lieu (parc, place, etc.)

Et garantir que tous les utilisateurs en balade sont visibles sur la carte, même avec une position approximative (ville/adresse).

---

## ✅ IMPLÉMENTATION BACKEND

### WalkStatusController.php - updateStatus()

#### Logique de priorité

Le backend accepte maintenant plusieurs formats de localisation avec priorité :

1. **Priorité 1 : GPS direct** (`latitude` + `longitude`)
   ```php
   if (isset($data['latitude']) && isset($data['longitude'])) {
       // Valider et utiliser directement
   }
   ```

2. **Priorité 2 : Adresse complète** (`address`)
   ```php
   elseif (isset($data['address']) && !empty(trim($data['address']))) {
       // Géocoder l'adresse → coords GPS
       $geocoded = $this->geocodeCity($address);
   }
   ```

3. **Priorité 3 : Ville** (`city` + optionnel `country`)
   ```php
   elseif (isset($data['city']) && !empty(trim($data['city']))) {
       // Géocoder la ville → coords GPS
       $geocoded = $this->geocodeCity($city, $country);
   }
   ```

4. **Priorité 4 : Nom de lieu** (`location_name`)
   ```php
   elseif (isset($data['location_name']) && !empty(trim($data['location_name']))) {
       // Géocoder le lieu → coords GPS
       $geocoded = $this->geocodeCity($locationNameInput);
   }
   ```

5. **Fallback : Position utilisateur** (depuis table `locations`)
   ```php
   else {
       // Utiliser la position de l'utilisateur depuis locations
       // Si disponible, utiliser pour démarrer la balade
   }
   ```

#### Géocodage automatique

- **Service** : OpenStreetMap Nominatim (gratuit, sans clé API)
- **Fonction** : `geocodeCity($locationName, $country = null)`
- **Retour** : `['latitude' => float, 'longitude' => float]`
- **Erreur** : Si géocodage échoue, retourne une erreur 400 avec message clair

#### Enregistrement

Toutes les coordonnées (GPS direct ou géocodées) sont :
- **Validées** : Vérification des plages (-90/90, -180/180)
- **Cryptées** : `SecurityService::encrypt()` pour la privacy
- **Enregistrées** : Dans `walk_statuses.location_latitude` et `location_longitude`
- **Nom du lieu** : Si fourni, enregistré dans `planned_location_name` (pour affichage)

---

## 🎯 UTILISATION FRONTEND

### Exemple 1 : Démarrer avec GPS
```javascript
await walkStatusApi.updateStatus({
  pet_id: petId,
  status: 'walking_now',
  latitude: 48.8566,
  longitude: 2.3522,
  location_name: 'Paris, France' // Optionnel
})
```

### Exemple 2 : Démarrer avec ville
```javascript
await walkStatusApi.updateStatus({
  pet_id: petId,
  status: 'walking_now',
  city: 'Paris',
  country: 'France' // Optionnel
})
```

### Exemple 3 : Démarrer avec adresse
```javascript
await walkStatusApi.updateStatus({
  pet_id: petId,
  status: 'walking_now',
  address: '10 Rue de la Paix, 75002 Paris, France'
})
```

### Exemple 4 : Démarrer avec nom de lieu
```javascript
await walkStatusApi.updateStatus({
  pet_id: petId,
  status: 'walking_now',
  location_name: 'Parc des Buttes-Chaumont, Paris'
})
```

### Exemple 5 : Démarrer sans localisation (utilise position utilisateur)
```javascript
await walkStatusApi.updateStatus({
  pet_id: petId,
  status: 'walking_now'
  // Utilise automatiquement la position depuis locations
})
```

---

## 🔍 VISIBILITÉ SUR LA CARTE

### Requête SQL optimisée

La requête `getMapData` inclut maintenant tous les utilisateurs en balade :

```sql
SELECT 
    ws.*,
    COALESCE(ws.location_latitude, l.latitude) as final_latitude,
    COALESCE(ws.location_longitude, l.longitude) as final_longitude
FROM walk_statuses ws
LEFT JOIN locations l ON l.user_id = u.id
WHERE ws.status = 'walking_now'
  AND (
      ws.location_latitude IS NOT NULL 
      OR l.latitude IS NOT NULL
  )
```

**Résultat** :
- ✅ Utilisateurs avec GPS direct → Visibles
- ✅ Utilisateurs avec ville/adresse géocodée → Visibles (coords dans walk_statuses)
- ✅ Utilisateurs sans GPS dans walk_statuses → Visibles via fallback locations
- ✅ Tous les utilisateurs en balade → Visibles sur la carte

---

## 📊 PRÉCISION DES POSITIONS

### GPS direct
- **Précision** : ~10-50 mètres
- **Privacy** : `privacy_level = 'exact'`

### Adresse géocodée
- **Précision** : ~50-200 mètres (centre de l'adresse)
- **Privacy** : `privacy_level = 'exact'`

### Ville géocodée
- **Précision** : ~500 mètres - 2 km (centre de la ville)
- **Privacy** : `privacy_level = 'fuzzy'` (recommandé)

### Position utilisateur (fallback)
- **Précision** : Selon la source (GPS ou ville)
- **Privacy** : Selon la source

---

## ✅ TESTS RECOMMANDÉS

1. ✅ Démarrer balade avec GPS → Vérifier visibilité sur carte
2. ✅ Démarrer balade avec ville → Vérifier géocodage et visibilité
3. ✅ Démarrer balade avec adresse → Vérifier géocodage et visibilité
4. ✅ Démarrer balade sans localisation → Vérifier fallback vers locations
5. ✅ Vérifier que tous les baladeurs à proximité sont visibles
6. ✅ Vérifier que les coordonnées sont cryptées en base
7. ✅ Vérifier que le nom du lieu est enregistré pour affichage

---

## 🔒 SÉCURITÉ & PRIVACY

- **Cryptage** : Toutes les coordonnées sont cryptées avant stockage
- **Validation** : Coordonnées validées avant cryptage (plages valides)
- **Privacy level** : Défini selon la source (exact pour GPS/adresse, fuzzy pour ville)
- **Géocodage** : Utilise OpenStreetMap Nominatim (gratuit, respecte la privacy)

---

**Date de finalisation** : 2025-01-27  
**Statut** : ✅ COMPLET - Prêt pour production

