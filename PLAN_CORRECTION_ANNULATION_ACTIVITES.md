# 🎯 PLAN DE CORRECTION - ANNULATION D'ACTIVITÉS

**Date**: 2025-01-XX  
**Priorité**: P0 - CRITIQUE PRODUCTION  
**Objectif**: Permettre au créateur d'annuler ses activités planifiées

---

## 📊 RÉSUMÉ EXÉCUTIF

### Problème identifié
Le créateur d'une activité **NE PEUT PAS** annuler sa propre activité. Il ne peut que la **SUPPRIMER** (destructif et effrayant pour l'utilisateur).

### Cause racine
1. **Backend**: Pas de méthode `cancel()` - seulement `delete()` (soft delete)
2. **Backend**: Pas de colonne `status` pour distinguer les états (scheduled, cancelled, completed)
3. **Frontend**: Pas de bouton "Annuler l'activité" - seulement "Supprimer"
4. **UX**: Confusion entre "Supprimer" (destructif) et "Annuler" (réversible)

### Solution proposée
Ajouter un système d'annulation complet avec états clairs et feedback instantané.

---

## 🔧 PHASE 1 - BACKEND (SAFE & MINIMAL)

### 1.1 Migration SQL - Ajouter colonne `status`

**Fichier**: `database/migrations/add_activity_status.sql`

```sql
-- Migration: Ajouter colonne status aux activités
-- Date: 2025-01-XX
-- Description: Permet de distinguer les états d'une activité

ALTER TABLE activities 
ADD COLUMN status ENUM('scheduled', 'active', 'cancelled', 'completed') 
DEFAULT 'scheduled' 
AFTER is_active;

-- Mettre à jour les activités existantes
-- Les activités actives (is_active = 1) sont 'scheduled'
-- Les activités inactives (is_active = 0) sont considérées comme 'cancelled'
UPDATE activities 
SET status = CASE 
    WHEN is_active = 1 THEN 'scheduled'
    WHEN is_active = 0 THEN 'cancelled'
    ELSE 'scheduled'
END;

-- Ajouter un index pour améliorer les performances des requêtes
CREATE INDEX idx_activities_status ON activities(status);
CREATE INDEX idx_activities_status_date ON activities(status, activity_date);
```

**Commande d'exécution**:
```bash
# En local
php database/migrate.php add_activity_status

# En production (avec backup)
php scripts/backup_production.php
php database/migrate.php add_activity_status
```

---

### 1.2 Modifier ActivityController.php

#### A. Ajouter la méthode `cancel()`

**Fichier**: `backend/controllers/ActivityController.php`

**Position**: Après la méthode `delete()` (ligne ~1050)

```php
/**
 * Annuler une activité (soft cancel)
 * Le créateur peut annuler une activité planifiée
 * Les participants sont notifiés automatiquement
 */
public function cancel($params) {
    $userId = $GLOBALS['current_user_id'] ?? null;
    if (!$userId) {
        Response::error('Unauthorized', 401);
    }

    $activityId = $params['id'];
    
    // Vérifier que l'activité existe et que l'utilisateur est le créateur
    $activity = $this->db->fetchOne(
        "SELECT user_id, status, activity_date FROM activities WHERE id = ? AND is_active = 1",
        [$activityId]
    );
    
    if (!$activity) {
        Response::error('Activity not found', 404);
    }
    
    if ($activity['user_id'] != $userId) {
        Response::error('Forbidden: You are not the owner of this activity', 403);
    }
    
    // Vérifier que l'activité n'est pas déjà annulée
    if ($activity['status'] === 'cancelled') {
        Response::error('Activity already cancelled', 400);
    }
    
    // Vérifier que l'activité n'est pas terminée
    if ($activity['status'] === 'completed') {
        Response::error('Cannot cancel completed activity', 400);
    }
    
    // Vérifier que l'activité n'est pas passée
    $activityDate = new DateTime($activity['activity_date']);
    $now = new DateTime();
    if ($activityDate < $now) {
        Response::error('Cannot cancel past activity', 400);
    }
    
    // Annuler l'activité (soft cancel - on garde l'historique)
    $this->db->query(
        "UPDATE activities SET status = 'cancelled' WHERE id = ?",
        [$activityId]
    );
    
    // Invalider le cache
    CacheService::invalidateActivity($activityId);
    
    // Récupérer tous les participants pour les notifier
    $participants = $this->db->fetchAll(
        "SELECT DISTINCT user_id FROM activity_participants 
         WHERE activity_id = ? AND status = 'accepted'",
        [$activityId]
    );
    $participantIds = array_column($participants, 'user_id');
    $participantIds[] = $userId; // Ajouter le créateur
    
    // Récupérer l'activité complète pour l'événement
    $activityData = $this->db->fetchOne(
        "SELECT a.*, 
                u.first_name as owner_first_name, u.last_name as owner_last_name,
                u.profile_picture_url as owner_picture,
                p.name as pet_name, p.profile_picture_url as pet_picture
         FROM activities a
         JOIN users u ON a.user_id = u.id
         JOIN pets p ON a.pet_id = p.id
         WHERE a.id = ?",
        [$activityId]
    );
    
    // Émettre un événement en temps réel pour tous les participants
    $realtimeService = RealtimeService::getInstance();
    $realtimeService->emitToUsers(array_unique($participantIds), 'activity_cancelled', [
        'activity_id' => $activityId,
        'activity' => $activityData
    ]);
    
    // Créer des notifications pour tous les participants (sauf le créateur)
    if (!empty($participantIds)) {
        require_once __DIR__ . '/../services/NotificationService.php';
        $notificationService = new NotificationService();
        
        foreach ($participantIds as $participantId) {
            if ($participantId != $userId) {
                $notificationService->create([
                    'user_id' => $participantId,
                    'type' => 'activity_cancelled',
                    'title' => 'Activité annulée',
                    'message' => "L'activité \"{$activityData['title']}\" a été annulée par l'organisateur.",
                    'data' => json_encode([
                        'activity_id' => $activityId,
                        'activity_title' => $activityData['title']
                    ])
                ]);
            }
        }
    }
    
    Response::success($activityData, 'Activité annulée avec succès');
}
```

#### B. Modifier `getAll()` pour filtrer les activités annulées

**Ligne ~45**:
```php
// AVANT
$where = "a.is_active = 1";

// APRÈS
$where = "a.is_active = 1 AND a.status != 'cancelled'";
```

#### C. Modifier `getOne()` pour inclure le statut

**Ligne ~250** (dans la requête SQL):
```php
// Ajouter le champ status dans le SELECT
"SELECT a.*, 
        a.status, -- AJOUTER CETTE LIGNE
        u.first_name as owner_first_name, u.last_name as owner_last_name,
        ..."
```

---

### 1.3 Ajouter la route

**Fichier**: `backend/routes/activities.php` (ou `backend/public/index.php`)

**Position**: Après la route `DELETE /activities/{id}`

```php
// Annuler une activité (soft cancel)
$router->post('/activities/{id}/cancel', [ActivityController::class, 'cancel']);
```

---

## 🎨 PHASE 2 - FRONTEND (SAFE & MINIMAL)

### 2.1 Ajouter la méthode `cancel` dans api.js

**Fichier**: `src/services/api.js`

**Position**: Dans l'objet `activityApi`, après la méthode `delete`

```javascript
export const activityApi = {
  // ... méthodes existantes
  
  delete: async (id) => {
    const response = await api.delete(`/activities/${id}`)
    if (response?.data?.success) {
      eventHelpers.activityChanged(id, 'deleted')
    }
    return response.data
  },
  
  // NOUVELLE MÉTHODE
  cancel: async (id) => {
    const response = await api.post(`/activities/${id}/cancel`)
    if (response?.data?.success) {
      eventHelpers.activityChanged(id, 'cancelled')
    }
    return response.data
  },
}
```

---

### 2.2 Ajouter le hook `useCancelActivity` dans useActivityActions.js

**Fichier**: `src/hooks/useActivityActions.js`

**Position**: Après `leaveMutation`, avant les wrappers

```javascript
const cancelMutation = useMutation({
  mutationFn: (activityId) => activityApi.cancel(activityId),
  onMutate: async (activityId) => {
    // Annuler les requêtes en cours
    await queryClient.cancelQueries({ queryKey: ['activity', activityId] })
    await queryClient.cancelQueries({ queryKey: ['activities'], exact: false })
    
    // Snapshot des valeurs précédentes
    const previousActivity = queryClient.getQueryData(['activity', activityId])
    const previousActivities = queryClient.getQueriesData({ queryKey: ['activities'], exact: false })
    
    // Mise à jour optimiste : marquer comme annulée
    const cacheTimestamp = Date.now()
    
    queryClient.setQueriesData(
      { queryKey: ['activities'], exact: false },
      (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: oldData.data.map(a =>
            a.id === activityId 
              ? { ...a, status: 'cancelled', _updatedAt: cacheTimestamp } 
              : a
          ),
          _cacheUpdated: cacheTimestamp
        }
      }
    )
    
    queryClient.setQueryData(['activity', activityId], (oldData) => {
      if (!oldData?.data) return oldData
      return {
        ...oldData,
        data: { ...oldData.data, status: 'cancelled', _updatedAt: cacheTimestamp },
        _cacheUpdated: cacheTimestamp
      }
    })
    
    return { previousActivity, previousActivities }
  },
  onSuccess: (response, activityId) => {
    toast.success('Activité annulée. Les participants ont été notifiés.')
    
    // Invalider en arrière-plan
    invalidateActive(['activities'])
    invalidateActive(['activity', activityId])
    
    // Refetch en arrière-plan
    queryClient.refetchQueries({ queryKey: ['activities'], exact: false }).catch(() => {})
    queryClient.refetchQueries({ queryKey: ['activity', activityId] }).catch(() => {})
  },
  onError: (error, activityId, context) => {
    // Rollback
    if (context?.previousActivity) {
      queryClient.setQueryData(['activity', activityId], context.previousActivity)
    }
    if (context?.previousActivities) {
      context.previousActivities.forEach(([queryKey, data]) => {
        queryClient.setQueryData(queryKey, data)
      })
    }
    
    const errorMessage = getErrorMessage(error, 'Erreur lors de l\'annulation')
    toast.error(errorMessage, { duration: 5000 })
  }
})

// Wrapper avec protection contre les double-clicks
const handleCancel = useCallback((activityId) => {
  const now = Date.now()
  const lastCancel = lastActionRef.current.cancel || 0
  
  if (now - lastCancel < DEBOUNCE_DELAY) {
    return // Ignorer le double-click
  }
  
  if (cancelMutation.isPending) {
    return // Ignorer si une action est déjà en cours
  }
  
  lastActionRef.current.cancel = now
  cancelMutation.mutate(activityId)
}, [cancelMutation, DEBOUNCE_DELAY])

// Ajouter dans le return
return {
  joinActivity: handleJoin,
  leaveActivity: handleLeave,
  cancelActivity: handleCancel, // NOUVEAU
  isJoining: joinMutation.isPending,
  isLeaving: leaveMutation.isPending,
  isCancelling: cancelMutation.isPending, // NOUVEAU
}
```

---

### 2.3 Modifier ActivityDetail.jsx

**Fichier**: `src/pages/Activities/ActivityDetail.jsx`

#### A. Importer le nouveau hook

**Ligne ~11**:
```javascript
const { joinActivity, leaveActivity, cancelActivity, isJoining, isLeaving, isCancelling } = useActivityActions()
```

#### B. Ajouter le handler

**Après `handleLeave` (ligne ~280)**:
```javascript
const handleCancel = () => {
  if (window.confirm('Êtes-vous sûr de vouloir annuler cette activité ? Les participants seront notifiés.')) {
    cancelActivity(Number(id))
  }
}
```

#### C. Modifier la section des actions du créateur

**Remplacer la section (ligne ~570)**:
```jsx
{isOwner && (
  <div className="activity-owner-actions">
    {/* Afficher "Annuler" seulement si l'activité est planifiée et future */}
    {activity.status === 'scheduled' && new Date(activity.activity_date) > new Date() && (
      <button
        onClick={handleCancel}
        className="btn btn-warning"
        disabled={isCancelling}
      >
        {isCancelling ? (
          <>
            <span className="spinner-small"></span>
            <span>Annulation...</span>
          </>
        ) : (
          <>
            <span className="btn-icon">⚠️</span>
            <span>Annuler l'activité</span>
          </>
        )}
      </button>
    )}
    
    {/* Modifier seulement si planifiée */}
    {activity.status === 'scheduled' && (
      <Link
        to={`/activities/${id}/edit`}
        className="btn btn-outline"
      >
        <span className="btn-icon">✏️</span>
        <span>Modifier</span>
      </Link>
    )}
    
    {/* Supprimer toujours disponible (mais avec confirmation renforcée) */}
    <button
      onClick={handleDelete}
      className="btn btn-danger"
      disabled={deleteMutation.isPending}
    >
      {deleteMutation.isPending ? (
        <>
          <span className="spinner-small"></span>
          <span>Suppression...</span>
        </>
      ) : (
        <>
          <span className="btn-icon">🗑️</span>
          <span>Supprimer définitivement</span>
        </>
      )}
    </button>
  </div>
)}
```

#### D. Ajouter des badges de statut

**Après le titre (ligne ~590)**:
```jsx
<div className="activity-header">
  <h1>{activity.title}</h1>
  <div className="activity-badges">
    <span className="activity-type">{getActivityTypeLabel(activity.activity_type)}</span>
    
    {/* Badge de statut */}
    {activity.status === 'cancelled' && (
      <span className="activity-status cancelled">
        <span className="status-icon">❌</span>
        <span>Annulée</span>
      </span>
    )}
    {activity.status === 'completed' && (
      <span className="activity-status completed">
        <span className="status-icon">✅</span>
        <span>Terminée</span>
      </span>
    )}
    {activity.status === 'scheduled' && new Date(activity.activity_date) > new Date() && (
      <span className="activity-status scheduled">
        <span className="status-icon">📅</span>
        <span>Planifiée</span>
      </span>
    )}
    {activity.status === 'active' && (
      <span className="activity-status active">
        <span className="status-icon">🔴</span>
        <span>En cours</span>
      </span>
    )}
  </div>
</div>
```

#### E. Ajouter un message si l'activité est annulée

**Avant la section de participation (ligne ~750)**:
```jsx
{/* Message si l'activité est annulée */}
{activity.status === 'cancelled' && (
  <div className="activity-cancelled-notice">
    <div className="notice-icon">⚠️</div>
    <div className="notice-content">
      <h3>Cette activité a été annulée</h3>
      <p>L'organisateur a annulé cette activité. Vous ne pouvez plus y participer.</p>
    </div>
  </div>
)}

{/* Masquer la section de participation si annulée */}
{activity.status !== 'cancelled' && !isOwner && (
  <div className="activity-participation-section">
    {/* ... contenu existant ... */}
  </div>
)}
```

---

### 2.4 Ajouter les styles SCSS

**Fichier**: `src/pages/Activities/Activities.scss`

**Position**: À la fin du fichier

```scss
// Badges de statut d'activité
.activity-badges {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.5rem;
}

.activity-status {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.25rem 0.75rem;
  border-radius: 12px;
  font-size: 0.875rem;
  font-weight: 500;
  
  .status-icon {
    font-size: 1rem;
  }
  
  &.cancelled {
    background-color: rgba(239, 68, 68, 0.1);
    color: #dc2626;
    border: 1px solid rgba(239, 68, 68, 0.2);
  }
  
  &.completed {
    background-color: rgba(34, 197, 94, 0.1);
    color: #16a34a;
    border: 1px solid rgba(34, 197, 94, 0.2);
  }
  
  &.scheduled {
    background-color: rgba(59, 130, 246, 0.1);
    color: #2563eb;
    border: 1px solid rgba(59, 130, 246, 0.2);
  }
  
  &.active {
    background-color: rgba(249, 115, 22, 0.1);
    color: #ea580c;
    border: 1px solid rgba(249, 115, 22, 0.2);
    animation: pulse 2s ease-in-out infinite;
  }
}

// Notice d'activité annulée
.activity-cancelled-notice {
  display: flex;
  gap: 1rem;
  padding: 1.5rem;
  background-color: rgba(239, 68, 68, 0.05);
  border: 2px solid rgba(239, 68, 68, 0.2);
  border-radius: 12px;
  margin-bottom: 1.5rem;
  
  .notice-icon {
    font-size: 2rem;
    flex-shrink: 0;
  }
  
  .notice-content {
    flex: 1;
    
    h3 {
      margin: 0 0 0.5rem 0;
      color: #dc2626;
      font-size: 1.125rem;
    }
    
    p {
      margin: 0;
      color: #666;
      font-size: 0.9375rem;
    }
  }
}

// Actions du créateur
.activity-owner-actions {
  display: flex;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-top: 1rem;
  
  .btn {
    flex: 1;
    min-width: 150px;
    
    .btn-icon {
      margin-right: 0.5rem;
    }
  }
  
  .btn-warning {
    background-color: #f59e0b;
    color: white;
    
    &:hover:not(:disabled) {
      background-color: #d97706;
    }
  }
}

// Animation pulse pour le statut "active"
@keyframes pulse {
  0%, 100% {
    opacity: 1;
  }
  50% {
    opacity: 0.7;
  }
}
```

---

## 🧪 PHASE 3 - TESTS & VALIDATION

### 3.1 Tests Backend

**Fichier**: `backend/tests/ActivityCancelTest.php`

```php
<?php
// Test de la méthode cancel()

// 1. Test: Le créateur peut annuler une activité planifiée
// 2. Test: Le créateur ne peut pas annuler une activité passée
// 3. Test: Le créateur ne peut pas annuler une activité déjà annulée
// 4. Test: Un participant ne peut pas annuler l'activité
// 5. Test: Les participants reçoivent une notification
```

### 3.2 Tests Frontend

**Checklist manuelle**:

- [ ] Le bouton "Annuler l'activité" apparaît pour le créateur
- [ ] Le bouton "Annuler" n'apparaît que si l'activité est planifiée
- [ ] Le bouton "Annuler" n'apparaît pas si l'activité est passée
- [ ] Cliquer sur "Annuler" affiche une confirmation
- [ ] Après annulation, le badge "Annulée" apparaît
- [ ] Après annulation, la section de participation est masquée
- [ ] Les participants voient le message "Cette activité a été annulée"
- [ ] L'activité annulée disparaît de la liste (filtrée)
- [ ] Le feedback est instantané (optimistic update)
- [ ] En cas d'erreur, le rollback fonctionne

### 3.3 Tests d'intégration

- [ ] Annuler une activité depuis la page de détails
- [ ] Vérifier que l'activité n'apparaît plus dans la liste
- [ ] Vérifier que les participants reçoivent une notification
- [ ] Vérifier que les conversations restent accessibles (historique)
- [ ] Vérifier que le créateur peut toujours supprimer définitivement

---

## 📝 PHASE 4 - DOCUMENTATION

### 4.1 Mettre à jour la documentation API

**Fichier**: `docs/API_DOCUMENTATION.md`

Ajouter la section:

```markdown
### POST /activities/{id}/cancel

Annule une activité planifiée (soft cancel).

**Permissions**: Créateur uniquement

**Paramètres**:
- `id` (path, required): ID de l'activité

**Réponse**:
```json
{
  "success": true,
  "message": "Activité annulée avec succès",
  "data": {
    "id": 123,
    "status": "cancelled",
    ...
  }
}
```

**Erreurs**:
- `401`: Non authentifié
- `403`: Vous n'êtes pas le créateur
- `404`: Activité introuvable
- `400`: Activité déjà annulée / passée / terminée
```

### 4.2 Mettre à jour le guide utilisateur

**Fichier**: `docs/GUIDE_UTILISATEUR.md`

Ajouter la section:

```markdown
## Annuler une activité

En tant que créateur d'une activité, vous pouvez l'annuler à tout moment avant qu'elle ne commence.

**Comment annuler**:
1. Ouvrez l'activité
2. Cliquez sur "Annuler l'activité"
3. Confirmez l'annulation

**Que se passe-t-il après l'annulation ?**
- L'activité est marquée comme "Annulée"
- Tous les participants reçoivent une notification
- L'activité n'apparaît plus dans la liste des activités disponibles
- Vous pouvez toujours la supprimer définitivement si nécessaire

**Différence entre "Annuler" et "Supprimer"**:
- **Annuler**: Garde l'historique, notifie les participants, réversible
- **Supprimer**: Supprime définitivement, irréversible
```

---

## 🚀 PHASE 5 - DÉPLOIEMENT

### 5.1 Checklist pré-déploiement

- [ ] Backup de la base de données
- [ ] Tests backend passés
- [ ] Tests frontend passés
- [ ] Tests d'intégration passés
- [ ] Documentation à jour
- [ ] Code review effectué
- [ ] Changelog mis à jour

### 5.2 Procédure de déploiement

```bash
# 1. Backup
php scripts/backup_production.php

# 2. Migration SQL
php database/migrate.php add_activity_status

# 3. Déployer le backend
git pull origin main
composer install --no-dev --optimize-autoloader

# 4. Déployer le frontend
npm run build
# Copier le build vers le serveur

# 5. Vérifier
curl -X GET https://api.canimeet.com/activities
# Vérifier que le champ 'status' est présent

# 6. Tester l'annulation
# Créer une activité test
# L'annuler
# Vérifier qu'elle n'apparaît plus dans la liste
```

### 5.3 Rollback si nécessaire

```bash
# 1. Restaurer le backup
php scripts/rollback_production.php

# 2. Revenir à la version précédente
git checkout <previous-commit>
composer install --no-dev --optimize-autoloader
npm run build
```

---

## 📊 MÉTRIQUES DE SUCCÈS

### Indicateurs à surveiller

1. **Taux d'annulation**: % d'activités annulées vs créées
2. **Temps de réponse**: Temps entre clic et feedback
3. **Taux d'erreur**: % d'annulations échouées
4. **Satisfaction utilisateur**: Feedback sur la clarté de l'action

### Objectifs

- ✅ 100% des créateurs peuvent annuler leurs activités
- ✅ Feedback instantané (< 100ms perçu)
- ✅ 0% d'erreurs d'annulation
- ✅ 0% de confusion entre "Annuler" et "Supprimer"

---

## 🔄 AMÉLIORATIONS FUTURES (POST-FIX)

### Phase 6 - Fonctionnalités avancées

1. **Réactiver une activité annulée**
   - Permettre au créateur de réactiver une activité annulée
   - Notifier les anciens participants

2. **Historique des annulations**
   - Afficher l'historique des activités annulées
   - Statistiques pour le créateur

3. **Raison d'annulation**
   - Permettre au créateur d'indiquer pourquoi il annule
   - Afficher la raison aux participants

4. **Annulation automatique**
   - Annuler automatiquement les activités sans participants
   - Annuler automatiquement les activités passées non complétées

---

## ✅ CHECKLIST FINALE

### Backend
- [ ] Migration SQL créée et testée
- [ ] Méthode `cancel()` ajoutée
- [ ] Route `/activities/{id}/cancel` ajoutée
- [ ] Filtre des activités annulées dans `getAll()`
- [ ] Notifications créées pour les participants
- [ ] Événements temps réel émis
- [ ] Tests backend passés

### Frontend
- [ ] Méthode `activityApi.cancel()` ajoutée
- [ ] Hook `useCancelActivity` ajouté
- [ ] Bouton "Annuler l'activité" ajouté
- [ ] Badges de statut ajoutés
- [ ] Message d'activité annulée ajouté
- [ ] Styles SCSS ajoutés
- [ ] Optimistic updates fonctionnels
- [ ] Tests frontend passés

### Documentation
- [ ] API documentation mise à jour
- [ ] Guide utilisateur mis à jour
- [ ] Changelog mis à jour

### Déploiement
- [ ] Backup effectué
- [ ] Migration SQL exécutée
- [ ] Backend déployé
- [ ] Frontend déployé
- [ ] Tests de validation passés

---

**FIN DU PLAN DE CORRECTION**
