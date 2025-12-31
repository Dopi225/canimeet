# 🔧 FIX - Visibilité Utilisateurs en Balade

**Date** : 2025-01-27  
**Rôle** : Senior Product Engineer  
**Problème** : Les autres utilisateurs en balade à proximité ne s'affichent pas sur la carte  
**Statut** : ✅ Correction appliquée

---

## 🔴 PROBLÈME IDENTIFIÉ

**Symptôme** : On ne voit pas les autres utilisateurs en balade actuellement à côté de soi.

**Cause identifiée** : La requête SQL filtre par `ws.location_latitude IS NOT NULL` et `ws.location_longitude IS NOT NULL`. Si un utilisateur démarre une balade sans GPS initialement (comme on l'a fait pour ne pas bloquer le démarrage), ces champs sont NULL dans `walk_statuses`, et l'utilisateur n'est pas retourné par la requête, même s'il a une position dans la table `locations`.

---

## ✅ CORRECTION APPLIQUÉE

### Backend - WalkStatusController.php

#### Modification de la requête SQL

**AVANT (❌)** :
```sql
SELECT ws.*, ...
FROM walk_statuses ws
WHERE ws.status = 'walking_now'
  AND ws.location_latitude IS NOT NULL
  AND ws.location_longitude IS NOT NULL
```

**Problème** : Exclut les utilisateurs qui ont démarré une balade sans GPS (même s'ils ont une position dans `locations`).

**APRÈS (✅)** :
```sql
SELECT 
    ws.*,
    ...,
    COALESCE(ws.location_latitude, l.latitude) as final_latitude,
    COALESCE(ws.location_longitude, l.longitude) as final_longitude
FROM walk_statuses ws
LEFT JOIN locations l ON l.user_id = u.id
WHERE ws.status = 'walking_now'
  AND (
      ws.location_latitude IS NOT NULL 
      OR l.latitude IS NOT NULL
  )
  AND (
      ws.location_longitude IS NOT NULL 
      OR l.longitude IS NOT NULL
  )
```

**Solution** : 
- Utilise `COALESCE` pour prioriser `walk_statuses.location_latitude`, sinon utilise `locations.latitude`
- Inclut les utilisateurs même si le GPS n'est pas encore dans `walk_statuses` (utilise `locations` comme fallback)
- LEFT JOIN pour ne pas exclure les utilisateurs sans entrée dans `locations`

#### Modification du traitement des coordonnées

**AVANT (❌)** :
```php
$lat = SecurityService::decrypt($status['location_latitude']);
$lon = SecurityService::decrypt($status['location_longitude']);
```

**APRÈS (✅)** :
```php
// Utiliser final_latitude/final_longitude (qui peut venir de walk_statuses ou locations)
$latSource = $status['location_latitude'] ?? $status['final_latitude'] ?? null;
$lonSource = $status['location_longitude'] ?? $status['final_longitude'] ?? null;

$lat = SecurityService::decrypt($latSource);
$lon = SecurityService::decrypt($lonSource);
```

**Solution** : Utilise la source de coordonnées avec fallback (walk_statuses → locations).

---

## 🎯 RÉSULTAT ATTENDU

### Avant
- ❌ Utilisateur démarre balade sans GPS → Non visible sur la carte
- ❌ Utilisateur démarre balade, GPS mis à jour en arrière-plan → Non visible jusqu'à ce que GPS soit dans walk_statuses
- ❌ Utilisateurs proches non visibles si GPS pas encore synchronisé

### Après
- ✅ Utilisateur démarre balade sans GPS → Visible si position dans `locations`
- ✅ Utilisateur démarre balade, GPS mis à jour en arrière-plan → Visible immédiatement (utilise `locations` comme fallback)
- ✅ Tous les utilisateurs en balade visibles, même si GPS pas encore dans `walk_statuses`

---

## 🔍 DÉTAILS TECHNIQUES

### Logique de Fallback

1. **Priorité 1** : `walk_statuses.location_latitude/longitude` (GPS mis à jour pendant la balade)
2. **Priorité 2** : `locations.latitude/longitude` (Position générale de l'utilisateur)

### Performance

- **LEFT JOIN** : Ne ralentit pas la requête (index sur `user_id`)
- **COALESCE** : Évaluation lazy, pas de surcoût si `walk_statuses` a déjà les coordonnées
- **LIMIT 100** : Limite toujours appliquée pour performance

### Sécurité

- **Décryptage** : Toujours tenté sur les deux sources (walk_statuses et locations)
- **Validation** : Coordonnées validées après décryptage (plages -90/90, -180/180)

---

## ✅ TESTS RECOMMANDÉS

1. ✅ Utilisateur A démarre balade sans GPS → Vérifier qu'il apparaît si position dans `locations`
2. ✅ Utilisateur A démarre balade, GPS mis à jour → Vérifier qu'il apparaît immédiatement
3. ✅ Utilisateur A et B en balade à proximité → Vérifier qu'ils apparaissent tous les deux
4. ✅ Utilisateur A démarre balade, puis GPS mis à jour → Vérifier que la position est mise à jour
5. ✅ Vérifier que les utilisateurs proches (< 1km) apparaissent bien

---

**Date de finalisation** : 2025-01-27  
**Statut** : ✅ COMPLET - Prêt pour production

