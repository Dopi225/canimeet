# 🚨 AUDIT CRITIQUE - FLUX ACTIVITÉS / BALADES

**Date**: 2025-01-XX  
**Statut**: PROBLÈMES CRITIQUES IDENTIFIÉS  
**Priorité**: P0 - BLOQUANT PRODUCTION

---

## 🔴 PROBLÈME PRINCIPAL IDENTIFIÉ

### **Les activités planifiées NE PEUVENT PAS être annulées par le créateur**

**Cause racine**: Le backend `ActivityController.php` ne permet PAS au créateur d'annuler sa participation.

---

## 📋 ANALYSE DÉTAILLÉE DES FLUX

### 1️⃣ FLUX BACKEND (ActivityController.php)

#### ✅ Actions disponibles:
- `create()` - Créer une activité ✓
- `update()` - Modifier une activité ✓
- `delete()` - Supprimer une activité (soft delete: `is_active = 0`) ✓
- `join()` - Participer à une activité ✓
- `leave()` - Annuler sa participation ✓

#### ❌ PROBLÈMES CRITIQUES:

**1. Le créateur ne peut PAS annuler sa propre activité via `leave()`**
```php
// Ligne 1089 dans ActivityController.php
if ($activity['user_id'] == $userId) {
    Response::error('Creator cannot leave activity', 400);
}
```
**Impact**: Le créateur est BLOQUÉ. Il ne peut pas annuler, seulement SUPPRIMER (destructif).

**2. Pas de statut d'activité (scheduled, active, cancelled, completed)**
- Les activités n'ont qu'un flag `is_active` (1 ou 0)
- Pas de distinction entre:
  - Activité planifiée (scheduled)
  - Activité en cours (active)
  - Activité annulée (cancelled)
  - Activité terminée (completed)

**3. La suppression est DESTRUCTIVE**
```php
// Ligne 1024 dans ActivityController.php
$this->db->query("UPDATE activities SET is_active = 0 WHERE id = ?", [$activityId]);
```
- Soft delete uniquement
- Pas de distinction entre "annulée" et "supprimée"
- Perte d'historique

**4. Pas de validation de date passée pour annulation**
- On peut "annuler" une activité passée
- Pas de logique métier claire

---

### 2️⃣ FLUX FRONTEND

#### ✅ Ce qui fonctionne:
- `ActivityDetail.jsx` - Affichage correct ✓
- `useActivityActions.js` - Logique de participation/annulation ✓
- Optimistic updates ✓
- Store Zustand pour état local ✓

#### ❌ PROBLÈMES CRITIQUES:

**1. Pas de bouton "Annuler l'activité" pour le créateur**
```jsx
// ActivityDetail.jsx - Ligne 570
{isOwner && (
  <div className="activity-owner-actions">
    <Link to={`/activities/${id}/edit`}>Modifier</Link>
    <button onClick={handleDelete}>Supprimer</button>
    {/* ❌ PAS DE BOUTON "ANNULER" */}
  </div>
)}
```

**2. Confusion UX: "Supprimer" vs "Annuler"**
- L'utilisateur voit "Supprimer" (destructif, effrayant)
- Il devrait voir "Annuler l'activité" (réversible, rassurant)

**3. Pas de feedback sur l'état de l'activité**
- Pas de badge "Planifiée", "En cours", "Annulée", "Terminée"
- L'utilisateur ne sait pas où il en est

**4. Incohérence entre liste et détail**
- La liste peut afficher des activités annulées
- Le détail ne montre pas le statut

---

## 🎯 SOLUTIONS PROPOSÉES

### PHASE 1 - CORRECTIONS BACKEND (SAFE)

#### 1.1 Ajouter une colonne `status` à la table `activities`
```sql
ALTER TABLE activities 
ADD COLUMN status ENUM('scheduled', 'active', 'cancelled', 'completed') 
DEFAULT 'scheduled' 
AFTER is_active;
```

**Valeurs**:
- `scheduled` - Activité planifiée (par défaut)
- `active` - Activité en cours (optionnel, pour le futur)
- `cancelled` - Activité annulée par le créateur
- `completed` - Activité terminée

#### 1.2 Ajouter une méthode `cancel()` dans ActivityController
```php
public function cancel($params) {
    $userId = $GLOBALS['current_user_id'] ?? null;
    $activityId = $params['id'];
    
    // Vérifier ownership
    $activity = $this->db->fetchOne(
        "SELECT user_id, status, activity_date FROM activities WHERE id = ?", 
        [$activityId]
    );
    
    if (!$activity || $activity['user_id'] != $userId) {
        Response::error('Forbidden', 403);
    }
    
    // Vérifier que l'activité n'est pas déjà annulée ou terminée
    if ($activity['status'] === 'cancelled') {
        Response::error('Activity already cancelled', 400);
    }
    
    if ($activity['status'] === 'completed') {
        Response::error('Cannot cancel completed activity', 400);
    }
    
    // Vérifier que l'activité n'est pas passée
    if (new DateTime($activity['activity_date']) < new DateTime()) {
        Response::error('Cannot cancel past activity', 400);
    }
    
    // Annuler l'activité (soft cancel)
    $this->db->query(
        "UPDATE activities SET status = 'cancelled' WHERE id = ?", 
        [$activityId]
    );
    
    // Invalider le cache
    CacheService::invalidateActivity($activityId);
    
    // Notifier tous les participants
    $participants = $this->db->fetchAll(
        "SELECT DISTINCT user_id FROM activity_participants WHERE activity_id = ?",
        [$activityId]
    );
    $participantIds = array_column($participants, 'user_id');
    $participantIds[] = $userId;
    
    $realtimeService = RealtimeService::getInstance();
    $realtimeService->emitToUsers(array_unique($participantIds), 'activity_cancelled', [
        'activity_id' => $activityId
    ]);
    
    Response::success(null, 'Activité annulée');
}
```

#### 1.3 Modifier `getAll()` pour filtrer les activités annulées
```php
// Ligne 45 dans ActivityController.php
$where = "a.is_active = 1 AND a.status != 'cancelled'";
```

#### 1.4 Ajouter la route dans `routes/api.php`
```php
$router->post('/activities/{id}/cancel', [ActivityController::class, 'cancel']);
```

---

### PHASE 2 - CORRECTIONS FRONTEND (SAFE)

#### 2.1 Ajouter la méthode `cancel` dans `api.js`
```javascript
export const activityApi = {
  // ... existing methods
  cancel: async (id) => {
    const response = await api.post(`/activities/${id}/cancel`);
    if (response?.data?.success) {
      eventHelpers.activityChanged(id, 'cancelled');
    }
    return response.data;
  },
};
```

#### 2.2 Ajouter le hook `useCancelActivity` dans `useActivityActions.js`
```javascript
const cancelMutation = useMutation({
  mutationFn: (activityId) => activityApi.cancel(activityId),
  onMutate: async (activityId) => {
    // Optimistic update: marquer comme annulée
    queryClient.setQueriesData(
      { queryKey: ['activities'], exact: false },
      (oldData) => {
        if (!oldData?.data) return oldData;
        return {
          ...oldData,
          data: oldData.data.map(a =>
            a.id === activityId ? { ...a, status: 'cancelled' } : a
          )
        };
      }
    );
  },
  onSuccess: () => {
    toast.success('Activité annulée');
    invalidateActive(['activities']);
  },
  onError: (error, variables, context) => {
    // Rollback
    toast.error('Erreur lors de l\'annulation');
  }
});
```

#### 2.3 Modifier `ActivityDetail.jsx` pour ajouter le bouton "Annuler"
```jsx
{isOwner && (
  <div className="activity-owner-actions">
    {activity.status === 'scheduled' && (
      <button
        onClick={handleCancel}
        className="btn btn-warning"
        disabled={cancelMutation.isPending}
      >
        {cancelMutation.isPending ? 'Annulation...' : 'Annuler l\'activité'}
      </button>
    )}
    <Link to={`/activities/${id}/edit`} className="btn btn-outline">
      Modifier
    </Link>
    <button
      onClick={handleDelete}
      className="btn btn-danger"
      disabled={deleteMutation.isPending}
    >
      {deleteMutation.isPending ? 'Suppression...' : 'Supprimer définitivement'}
    </button>
  </div>
)}
```

#### 2.4 Ajouter des badges de statut
```jsx
<div className="activity-header">
  <h1>{activity.title}</h1>
  <div className="activity-badges">
    <span className="activity-type">{getActivityTypeLabel(activity.activity_type)}</span>
    {activity.status === 'cancelled' && (
      <span className="activity-status cancelled">❌ Annulée</span>
    )}
    {activity.status === 'completed' && (
      <span className="activity-status completed">✅ Terminée</span>
    )}
    {activity.status === 'scheduled' && (
      <span className="activity-status scheduled">📅 Planifiée</span>
    )}
  </div>
</div>
```

---

### PHASE 3 - AMÉLIORATIONS UX/UI

#### 3.1 Messages contextuels clairs
```javascript
// Quand l'utilisateur est créateur
"Vous êtes l'organisateur de cette activité"

// Quand l'activité est annulée
"Cette activité a été annulée par l'organisateur"

// Quand l'activité est complète
"Cette activité est complète (X/Y participants)"

// Quand l'activité est passée
"Cette activité est terminée"
```

#### 3.2 Actions conditionnelles
```javascript
// Créateur + activité planifiée
- Modifier ✓
- Annuler ✓
- Supprimer ✓

// Créateur + activité annulée
- Supprimer ✓

// Créateur + activité passée
- Voir l'historique ✓

// Participant + activité planifiée
- Annuler ma participation ✓

// Participant + activité annulée
- Aucune action (lecture seule)
```

#### 3.3 Feedback instantané
```javascript
// Après annulation
toast.success('Activité annulée. Les participants ont été notifiés.')

// Après suppression
toast.success('Activité supprimée définitivement.')

// Après modification
toast.success('Activité mise à jour.')
```

---

## 📊 RÉCAPITULATIF DES CHANGEMENTS

### Backend (ActivityController.php)
- ✅ Ajouter colonne `status` à la table `activities`
- ✅ Ajouter méthode `cancel()`
- ✅ Modifier `getAll()` pour filtrer les annulées
- ✅ Ajouter route `/activities/{id}/cancel`

### Frontend
- ✅ Ajouter `activityApi.cancel()`
- ✅ Ajouter `useCancelActivity` hook
- ✅ Modifier `ActivityDetail.jsx` (bouton Annuler)
- ✅ Ajouter badges de statut
- ✅ Messages contextuels

### Base de données
- ✅ Migration SQL pour ajouter colonne `status`

---

## ⚠️ RISQUES & MITIGATION

### Risques identifiés:
1. **Migration SQL** - Peut échouer sur grosse base
   - Mitigation: Tester en local d'abord
   - Backup avant migration

2. **Cache invalidation** - Peut causer des incohérences
   - Mitigation: Invalider tous les caches liés aux activités

3. **Notifications** - Peut spammer les utilisateurs
   - Mitigation: Grouper les notifications

---

## 🎯 PROCHAINES ÉTAPES

1. ✅ Valider ce plan avec l'équipe
2. ⏳ Créer la migration SQL
3. ⏳ Implémenter les changements backend
4. ⏳ Implémenter les changements frontend
5. ⏳ Tester en local
6. ⏳ Déployer en staging
7. ⏳ Tester en staging
8. ⏳ Déployer en production

---

## 📝 NOTES ADDITIONNELLES

### Autres problèmes identifiés (non bloquants):
- Pas de système de rappel avant l'activité
- Pas de système de feedback après l'activité
- Pas de système de notation des participants
- Pas de système de récurrence pour les activités

### Améliorations futures (post-fix):
- Ajouter un système de rappel (notifications push)
- Ajouter un système de feedback post-activité
- Ajouter un système de notation
- Ajouter un système de récurrence

---

**Fin du rapport d'audit**
