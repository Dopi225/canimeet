# 🔍 AUDIT COMPLET - FONCTIONNALITÉ "PROFILS ANIMAUX"

**Date**: 2025-12-11  
**Rôle**: Senior Product Engineer  
**Statut**: AUDIT EN COURS  
**Priorité**: P0 - CRITIQUE PRODUCTION

---

## 📋 RÉSUMÉ EXÉCUTIF

### But de la fonctionnalité
Permettre aux utilisateurs de créer, gérer et personnaliser les profils de leurs animaux (chiens, chats, autres) avec photos, descriptions, préférences et suivi des périodes de chaleurs.

### État actuel
La fonctionnalité est **largement implémentée** avec quelques problèmes identifiés.

---

## 🧠 PHASE 1 - COMPRÉHENSION TOTALE

### Flux normaux identifiés

#### 1. Création de profil animal
- **Frontend**: `PetForm.jsx` → `petApi.create()`
- **Backend**: `PetController::create()`
- **Flux**: Formulaire → Validation → Création pet + préférences par défaut → Upload images → Retour profil complet

#### 2. Consultation des profils
- **Frontend**: `Pets.jsx` → `petApi.getAll()`
- **Backend**: `PetController::getAll()`
- **Flux**: Liste avec indicateur de complétude, badge "Actif" pour matching

#### 3. Détail d'un profil
- **Frontend**: `PetDetail.jsx` → `petApi.getOne()`
- **Backend**: `PetController::getOne()`
- **Flux**: Affichage complet avec images, préférences, période de chaleurs (si femelle)

#### 4. Modification de profil
- **Frontend**: `PetForm.jsx` (mode édition) → `petApi.update()`
- **Backend**: `PetController::update()`
- **Flux**: Modification données → Validation → Mise à jour → Invalidation cache

#### 5. Upload d'images
- **Frontend**: `PetDetail.jsx` → `petApi.uploadImage()`
- **Backend**: `PetController::uploadImage()`
- **Flux**: Sélection fichier → Compression → Upload → Mise à jour `profile_picture_url` si principale

#### 6. Suppression d'image
- **Frontend**: `PetDetail.jsx` → `petApi.deleteImage()`
- **Backend**: `PetController::deleteImage()`
- **Flux**: Suppression fichier + DB → Nouvelle photo principale si nécessaire

#### 7. Gestion préférences
- **Frontend**: `PetPreferences.jsx` → `petApi.updatePreferences()`
- **Backend**: `PetController::updatePreferences()`
- **Flux**: Modification préférences → Mise à jour JSON → Invalidation cache matching

#### 8. Suivi périodes de chaleurs
- **Frontend**: `PetHeatPeriod.jsx` → `petApi.updateHeatPeriod()`
- **Backend**: `PetController::updateHeatPeriod()`
- **Flux**: Disponible uniquement pour femelles → Calcul prochaine période

#### 9. Suppression de profil
- **Frontend**: `PetDetail.jsx` → `petApi.delete()`
- **Backend**: `PetController::delete()`
- **Flux**: Soft delete (`is_active = 0`) → Invalidation cache → Événement temps réel

#### 10. Activation pour matching
- **Frontend**: `Pets.jsx` → `useSetActiveDog` hook
- **Backend**: `PetController::update()` avec `is_matching_active`
- **Flux**: Un seul animal actif à la fois → Désactivation automatique des autres

### Cas limites identifiés

1. **Animal sans photo** → Bloqué pour création (validation frontend)
2. **Plusieurs animaux actifs** → Normalisation automatique (un seul actif)
3. **Suppression image principale** → Nouvelle principale automatique
4. **Période de chaleurs pour mâle** → Bloqué côté frontend
5. **Limite d'animaux atteinte** → Modal upgrade Premium
6. **Doublons de création** → Idempotence soft (2 minutes)
7. **Animal supprimé mais actif** → Invalidation cache actif

### Comportements implicites

1. **Photo principale automatique** → Première image uploadée devient principale
2. **Préférences par défaut** → Créées automatiquement à la création
3. **Soft delete** → `is_active=0` mais données conservées
4. **Un seul animal actif** → Désactivation automatique des autres
5. **Cache très court** → 2 secondes pour quasi temps réel

### Dépendances internes

1. **SubscriptionService** → Vérification limites (nombre d'animaux, photos)
2. **FileUpload** → Upload et suppression fichiers
3. **CacheService** → Invalidation cache pets, users, matching
4. **RealtimeService** → Événements temps réel
5. **PermissionChecker** → Vérification ownership
6. **BlockController** → Exclusion animaux des utilisateurs bloqués

### Ce que l'utilisateur peut faire

✅ **Créer** un profil animal  
✅ **Modifier** son profil  
✅ **Supprimer** son profil (soft delete)  
✅ **Uploader** des images  
✅ **Supprimer** des images  
✅ **Gérer** les préférences  
✅ **Suivre** les périodes de chaleurs (femelles)  
✅ **Activer/Désactiver** pour matching  
✅ **Voir** la complétude du profil  

### Ce que l'utilisateur peut voir

✅ Liste de ses animaux  
✅ Détail d'un animal  
✅ Images (galerie + lightbox)  
✅ Indicateur de complétude  
✅ Badge "Actif" pour matching  
✅ Préférences  
✅ Période de chaleurs (si femelle)  

### Ce que l'utilisateur peut rater

⚠️ **Photo obligatoire** → Message clair mais peut être frustrant  
⚠️ **Limite d'animaux** → Modal upgrade mais pas toujours visible  
⚠️ **Un seul actif** → Logique pas toujours claire pour nouveaux utilisateurs  

### Ce que l'utilisateur peut casser

⚠️ **Double création** → Protégé par idempotence soft  
⚠️ **Upload image invalide** → Validation stricte  
⚠️ **Suppression animal actif** → Géré mais peut laisser sans animal actif  

---

## 🔍 PHASE 2 - AUDIT DÉTAILLÉ

### A. LOGIQUE FONCTIONNELLE

#### ✅ Ce qui fonctionne

1. **Création** → Complète avec validation, idempotence soft
2. **Modification** → Complète avec validation partielle
3. **Upload images** → Compression, validation, mise à jour principale
4. **Suppression images** → Nouvelle principale automatique
5. **Préférences** → Gestion JSON, validation
6. **Période de chaleurs** → Calcul automatique, validation genre
7. **Activation matching** → Un seul actif, désactivation automatique
8. **Suppression** → Soft delete avec invalidation cache

#### ❌ Problèmes identifiés

**1. Suppression image principale sans nouvelle principale**
- **Impact**: MOYEN - `profile_picture_url` peut rester pointant vers image supprimée
- **Localisation**: `PetController::deleteImage()` ligne 795
- **Solution**: Vérifier et mettre à jour `profile_picture_url` après suppression

**2. Pas de validation poids/taille négatifs**
- **Impact**: FAIBLE - Données incohérentes possibles
- **Localisation**: `PetController::create()` et `update()`
- **Solution**: Ajouter validation `weight > 0` et `height > 0`

**3. Pas de validation `preferred_age_min <= preferred_age_max`**
- **Impact**: MOYEN - Préférences incohérentes
- **Localisation**: `PetController::updatePreferences()`
- **Solution**: Ajouter validation logique

**4. Suppression animal actif peut laisser sans animal actif**
- **Impact**: MOYEN - Utilisateur sans animal actif pour matching
- **Localisation**: `PetController::delete()` ligne 659
- **Solution**: Activer automatiquement un autre animal si disponible

**5. Pas de confirmation avant suppression animal**
- **Impact**: MOYEN - Suppression accidentelle possible
- **Localisation**: `PetDetail.jsx` ligne 430
- **Solution**: Ajouter confirmation avec détails

### B. BUGS & RISQUES

#### 🔴 CRITIQUES

**1. `profile_picture_url` non mis à jour après suppression image principale**
```php
// PetController::deleteImage() ligne 795
$this->db->query("DELETE FROM pet_images WHERE id = ?", [$imageId]);
// ❌ MANQUE : Mise à jour de profile_picture_url si image supprimée était principale
```
- **Risque**: `profile_picture_url` pointe vers image inexistante
- **Solution**: Vérifier si image supprimée était principale, mettre à jour `profile_picture_url`

**2. Suppression animal actif sans fallback**
```php
// PetController::delete() ligne 659
$this->db->query("UPDATE pets SET is_active = 0 WHERE id = ?", [$petId]);
// ❌ MANQUE : Activation automatique d'un autre animal si disponible
```
- **Risque**: Utilisateur sans animal actif pour matching
- **Solution**: Activer automatiquement le premier animal disponible

#### 🟡 MOYENS

**3. Validation poids/taille négatifs manquante**
- **Risque**: Données incohérentes
- **Solution**: Ajouter validation `weight > 0` et `height > 0`

**4. Validation préférences âge incohérente**
- **Risque**: `preferred_age_min > preferred_age_max`
- **Solution**: Ajouter validation logique

**5. Pas de confirmation suppression animal**
- **Risque**: Suppression accidentelle
- **Solution**: Ajouter confirmation avec nom de l'animal

### C. UX & FEEDBACK UTILISATEUR

#### ✅ États gérés

- ✅ **Loading** → Skeleton dans `PetDetail.jsx`
- ✅ **Error** → Toast messages
- ✅ **Success** → Toast messages
- ✅ **Empty** → Empty state dans `Pets.jsx`

#### ❌ États manquants ou insuffisants

**1. Pas de confirmation avant suppression animal**
- **Manque**: Dialog de confirmation avec nom
- **Impact**: Suppression accidentelle possible
- **Solution**: Ajouter `window.confirm()` ou modal

**2. Feedback après suppression image principale**
- **Manque**: Indication que nouvelle principale a été sélectionnée
- **Impact**: Utilisateur ne sait pas quelle image est maintenant principale
- **Solution**: Toast informatif

**3. Pas d'indication si animal supprimé était actif**
- **Manque**: Message si nouvel animal a été activé automatiquement
- **Impact**: Utilisateur ne sait pas quel animal est maintenant actif
- **Solution**: Toast informatif

### D. QUALITÉ DU CODE

#### ✅ Points positifs

- ✅ Optimistic updates bien implémentés
- ✅ Gestion cache cohérente
- ✅ Validation des entrées
- ✅ Gestion erreurs avec rollback
- ✅ Idempotence soft pour création

#### ❌ Points à améliorer

**1. Logique de mise à jour `profile_picture_url` dupliquée**
- **Localisation**: `uploadImage()` et `deleteImage()`
- **Solution**: Extraire dans méthode privée

**2. Validation poids/taille dupliquée**
- **Localisation**: `create()` et `update()`
- **Solution**: Utiliser méthode helper

### E. SÉCURITÉ & ROBUSTESSE

#### ✅ Protections existantes

- ✅ Authentification requise
- ✅ Vérification ownership
- ✅ Validation des entrées
- ✅ Sanitization
- ✅ Validation fichiers uploadés
- ✅ Limites d'abonnement vérifiées

#### ❌ Problèmes de sécurité

**1. Pas de validation poids/taille négatifs**
- **Risque**: Données incohérentes
- **Solution**: Ajouter validation `weight > 0` et `height > 0`

**2. Pas de validation préférences âge**
- **Risque**: Préférences incohérentes
- **Solution**: Ajouter validation `preferred_age_min <= preferred_age_max`

---

## 🛠️ PHASE 3 - PLAN DE CORRECTION

### Priorité P0 - CRITIQUES (À faire immédiatement)

1. ✅ **Corriger mise à jour `profile_picture_url` après suppression image principale**
   - Fichier: `backend/controllers/PetController.php`
   - Vérifier si image supprimée était principale
   - Mettre à jour `profile_picture_url` avec nouvelle principale ou null

2. ✅ **Activer automatiquement un autre animal après suppression animal actif**
   - Fichier: `backend/controllers/PetController.php`
   - Après soft delete, activer le premier animal disponible

3. ✅ **Ajouter confirmation avant suppression animal**
   - Fichier: `src/pages/Pets/PetDetail.jsx`
   - Confirmation avec nom de l'animal

### Priorité P1 - IMPORTANTS (À faire rapidement)

4. ✅ **Ajouter validation poids/taille > 0**
   - Fichier: `backend/controllers/PetController.php`
   - Validation dans `create()` et `update()`

5. ✅ **Ajouter validation préférences âge**
   - Fichier: `backend/controllers/PetController.php`
   - Validation `preferred_age_min <= preferred_age_max`

6. ✅ **Améliorer feedback après suppression image principale**
   - Fichier: `src/pages/Pets/PetDetail.jsx`
   - Toast informatif si nouvelle principale sélectionnée

### Priorité P2 - AMÉLIORATIONS (À faire si temps)

7. ✅ **Extraire logique `profile_picture_url` dans méthode privée**
   - Refactoring pour réduire duplication

8. ✅ **Extraire validation poids/taille dans helper**
   - Refactoring pour réduire duplication

---

## 📝 NOTES FINALES

### État de la base de données

- ✅ Table `pets` avec soft delete (`is_active`)
- ✅ Table `pet_images` avec `is_primary`
- ✅ Table `pet_preferences` avec JSON pour breeds/activities
- ✅ Table `heat_periods` pour suivi chaleurs

### Compatibilité

- ✅ Toutes les corrections sont rétrocompatibles
- ✅ Pas de breaking changes
- ✅ Progressive enhancement

---

**Fin de l'audit - Prêt pour corrections**

