# 🔧 Correction : Exclusion des Animaux Déjà Swipés

## 🐛 Problème Identifié

Les animaux déjà likés ou passés réapparaissaient encore dans le flux de matching.

## 🔍 Cause du Problème

1. **Cache non correctement invalidé** : La méthode `deleteByPrefix()` ne fonctionnait pas correctement car les clés de cache sont hashées avec `md5()`
2. **Cache utilisé après invalidation** : Même après invalidation, le cache pouvait encore être utilisé lors de la récupération du prochain profil

## ✅ Corrections Appliquées

### 1. **MatchingService.php** - Paramètre `forceRefresh`

**Ajout d'un paramètre pour forcer le bypass du cache :**
```php
public function findPotentialMatches($petId, $limit = 20, $offset = 0, $cityFilter = null, $forceRefresh = false)
```

- Quand `forceRefresh = true`, le cache est ignoré
- Utilisé lors de la récupération du prochain profil après un swipe

### 2. **Cache.php** - Amélioration de `deleteByPrefix()`

**Correction de la méthode pour supprimer correctement les caches de matching :**
- Détection des caches de matching par leur contenu (profils avec `compatibility_score`)
- Suppression de tous les caches de matching pour un `petId` donné
- Vérification du contenu JSON pour identifier les caches de matching

### 3. **LikeController.php** - Invalidation et Vérification

**Améliorations :**
- Invalidation du cache AVANT de récupérer le prochain profil
- Utilisation de `forceRefresh = true` pour forcer le bypass du cache
- Double vérification : s'assurer que le prochain profil n'est pas celui qu'on vient de swiper

```php
// Invalider le cache
Cache::deleteByPrefix("potential_matches_{$fromPet['id']}_");

// Récupérer le prochain profil en forçant le refresh
$nextProfiles = $this->matchingService->findPotentialMatches($fromPet['id'], 1, 0, null, true);

// Double vérification
if ($nextProfile && $nextProfile['id'] == $toPetId) {
    // Récupérer le suivant
}
```

## 🔒 Garanties d'Exclusion

### Requête SQL

La requête SQL exclut **TOUS** les animaux swipés (likés ET passés) :

```php
$swipedPets = $this->db->fetchAll(
    "SELECT to_pet_id FROM likes WHERE from_pet_id = ?",
    [$petId]
);
```

**Note importante :** Cette requête ne filtre PAS sur `is_liked`, donc elle récupère tous les enregistrements (likés et passés).

### Exclusion dans la requête principale

```php
if (!empty($swipedIds)) {
    $placeholders = implode(',', array_fill(0, count($swipedIds), '?'));
    $where .= " AND p.id NOT IN ($placeholders)";
    $params = array_merge($params, $swipedIds);
}
```

## 🧪 Tests

Pour vérifier que les animaux swipés sont bien exclus :

1. **Tester manuellement :**
   - Liker un animal
   - Vérifier qu'il ne réapparaît plus
   - Passer un animal
   - Vérifier qu'il ne réapparaît plus

2. **Vérifier le cache :**
   - Après un swipe, le cache doit être invalidé
   - Le prochain profil doit être récupéré sans cache

## 📝 Fichiers Modifiés

- `backend/services/MatchingService.php` - Ajout paramètre `forceRefresh`
- `backend/core/Cache.php` - Amélioration `deleteByPrefix()`
- `backend/controllers/LikeController.php` - Invalidation + vérification

## ✅ Résultat

✅ Les animaux swipés ne réapparaissent plus dans le flux  
✅ Le cache est correctement invalidé après chaque action  
✅ Le prochain profil est récupéré sans utiliser le cache obsolète  
✅ Double vérification pour garantir l'exclusion  

---

**Date de correction :** 2025-11-27

