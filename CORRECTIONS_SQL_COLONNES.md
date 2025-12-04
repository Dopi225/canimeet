# 🔧 CORRECTIONS SQL - Noms de colonnes corrigés

**Date**: 2025-12-03  
**Problème**: Erreurs 500 après remplacement de SELECT * par des colonnes spécifiques  
**Cause**: Noms de colonnes incorrects par rapport au schéma réel de la base de données

---

## ✅ CORRECTIONS APPLIQUÉES

### 1. Table `notifications`

**❌ AVANT** (colonnes incorrectes):
```sql
SELECT id, user_id, notification_type, title, message, related_id, 
       related_type, is_read, created_at, updated_at 
FROM notifications
```

**✅ APRÈS** (colonnes correctes):
```sql
SELECT id, user_id, type, title, message, related_match_id, 
       related_conversation_id, related_activity_id, is_read, created_at 
FROM notifications
```

**Fichiers corrigés**:
- `backend/controllers/NotificationController.php`
- `backend/controllers/LikeController.php`

**Changements**:
- `notification_type` → `type`
- `related_id` + `related_type` → `related_match_id`, `related_conversation_id`, `related_activity_id`
- Supprimé `updated_at` (n'existe pas dans la table)

---

### 2. Table `user_settings`

**❌ AVANT** (colonnes incorrectes):
```sql
SELECT id, user_id, email_notifications, push_notifications, 
       show_location, show_phone, show_email, created_at, updated_at 
FROM user_settings
```

**✅ APRÈS** (colonnes correctes):
```sql
SELECT id, user_id, notifications_enabled, location_services_enabled, 
       dark_mode_enabled, auto_match_enabled, max_distance, 
       age_range_min, age_range_max, created_at, updated_at 
FROM user_settings
```

**Fichiers corrigés**:
- `backend/controllers/UserController.php` (2 occurrences)

**Changements**:
- `email_notifications` → `notifications_enabled`
- `push_notifications` → supprimé (n'existe pas)
- `show_location` → `location_services_enabled`
- `show_phone`, `show_email` → supprimés (n'existent pas)
- Ajouté: `dark_mode_enabled`, `auto_match_enabled`, `max_distance`, `age_range_min`, `age_range_max`

---

### 3. Table `pet_preferences`

**❌ AVANT** (colonnes incorrectes):
```sql
SELECT id, pet_id, preferred_species, preferred_breed, preferred_gender, 
       preferred_age_min, preferred_age_max, preferred_weight_min, 
       preferred_weight_max, created_at, updated_at 
FROM pet_preferences
```

**✅ APRÈS** (colonnes correctes):
```sql
SELECT id, pet_id, preferred_size, preferred_age_min, preferred_age_max, 
       preferred_type, preferred_gender, preferred_breeds, 
       preferred_activities, created_at 
FROM pet_preferences
```

**Fichiers corrigés**:
- `backend/controllers/PetController.php` (2 occurrences)

**Changements**:
- `preferred_species` → `preferred_type`
- `preferred_breed` → `preferred_breeds` (JSON)
- `preferred_weight_min`, `preferred_weight_max` → supprimés (n'existent pas)
- Ajouté: `preferred_size`, `preferred_activities` (JSON)
- Supprimé `updated_at` (n'existe pas)

---

### 4. Table `reports`

**❌ AVANT** (colonnes incorrectes):
```sql
SELECT id, reporter_user_id, reported_user_id, reported_pet_id, 
       report_type, description, status, admin_response, created_at, updated_at 
FROM reports
```

**✅ APRÈS** (colonnes correctes):
```sql
SELECT id, reporter_user_id, reported_user_id, reported_pet_id, 
       reported_message_id, reported_activity_id, reported_media_url,
       type, description, status, assigned_admin_id, 
       created_at, resolved_at 
FROM reports
```

**Fichiers corrigés**:
- `backend/controllers/ReportController.php` (3 occurrences)

**Changements**:
- `report_type` → `type`
- `admin_response` → `assigned_admin_id`, `resolved_at`
- Ajouté: `reported_message_id`, `reported_activity_id`, `reported_media_url`
- Supprimé `updated_at` (n'existe pas)

---

### 5. Table `pets`

**✅ AJOUTÉ** `is_matching_active` dans les requêtes:
- `backend/controllers/UserController.php`
- `backend/controllers/PetController.php` (2 occurrences)

---

## 📋 RÉSUMÉ DES FICHIERS MODIFIÉS

1. ✅ `backend/controllers/NotificationController.php`
2. ✅ `backend/controllers/LikeController.php`
3. ✅ `backend/controllers/UserController.php` (3 corrections)
4. ✅ `backend/controllers/PetController.php` (2 corrections)
5. ✅ `backend/controllers/ReportController.php` (3 corrections)

**Total**: 5 fichiers, 10 corrections

---

## ✅ VÉRIFICATION

Toutes les requêtes SQL utilisent maintenant les **vrais noms de colonnes** selon le schéma de la base de données dans `database/CANIMEET_DATABASE_FINAL.sql`.

Les erreurs 500 devraient maintenant être résolues. 

**Test recommandé**: Recharger l'application et vérifier que les requêtes API fonctionnent correctement.

---

**Fin des corrections SQL**

