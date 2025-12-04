# Guide de Réinitialisation du Matching

## 📋 Vue d'ensemble

Ce guide explique comment réinitialiser le matching pour tous les utilisateurs, à la fois côté base de données et côté frontend.

---

## 🔐 Accès Admin Requis

Toutes les opérations de réinitialisation globale nécessitent les droits administrateur (`role = 'admin'`).

---

## 🗄️ Réinitialisation Base de Données (Backend)

### Méthode 1 : Via l'API (Recommandé) ⭐

**Endpoint Admin :** `DELETE /api/admin/matching/reset-all-likes`

**Authentification :** Token Bearer avec rôle admin

**Exemple avec cURL :**
```bash
curl -X DELETE "http://localhost/api/admin/matching/reset-all-likes" \
  -H "Authorization: Bearer VOTRE_TOKEN_ADMIN" \
  -H "Content-Type: application/json"
```

**Réponse :**
```json
{
  "success": true,
  "data": {
    "message": "Tous les likes ont été réinitialisés avec succès",
    "likes_deleted": 150,
    "timestamp": "2025-12-04 10:30:00"
  }
}
```

**⚠️ ATTENTION :** Cette action supprime **définitivement** tous les likes (`is_liked = 1`) de tous les utilisateurs dans la base de données.

### Méthode 2 : Via SQL Direct

Si vous avez accès direct à la base de données :

```sql
-- Supprimer tous les likes (is_liked = 1)
DELETE FROM likes WHERE is_liked = 1;

-- Vérifier le résultat
SELECT COUNT(*) as total_likes FROM likes WHERE is_liked = 1;
-- Devrait retourner 0
```

---

## 💻 Réinitialisation Frontend (Client)

### Pour un Utilisateur Individuel

Chaque utilisateur peut réinitialiser son propre cache frontend en utilisant la fonction utilitaire :

```javascript
import { resetMatchingCacheComplete } from '@/lib/utils'
import { useQueryClient } from '@tanstack/react-query'

// Dans un composant React
const queryClient = useQueryClient()
const result = resetMatchingCacheComplete(queryClient)

console.log(result)
// {
//   success: true,
//   cleared: {
//     passes: true,
//     likes: true,
//     reactQuery: true
//   },
//   message: 'Cache de matching réinitialisé'
// }
```

### Ce qui est supprimé :

1. **localStorage** : `matching_persistent_passed_pets` (passes persistants)
2. **sessionStorage** : 
   - `matching_session_liked_pets` (likes de session)
   - `matching_session_start` (début de session)
3. **React Query Cache** : Toutes les queries liées au matching

### Pour Forcer Tous les Utilisateurs à Réinitialiser

**Problème :** Vous ne pouvez pas forcer tous les utilisateurs à vider leur localStorage/sessionStorage depuis le serveur.

**Solutions :**

1. **Notification aux utilisateurs** : Afficher un message dans l'application demandant aux utilisateurs de rafraîchir leur navigateur ou de se déconnecter/reconnecter.

2. **Version de cache** : Implémenter un système de version de cache que le frontend vérifie au démarrage :
   ```javascript
   // Vérifier la version du cache au démarrage
   const CACHE_VERSION = '2.0.0'
   const storedVersion = localStorage.getItem('matching_cache_version')
   
   if (storedVersion !== CACHE_VERSION) {
     resetMatchingCacheComplete(queryClient)
     localStorage.setItem('matching_cache_version', CACHE_VERSION)
   }
   ```

3. **Effacement manuel** : Les utilisateurs peuvent vider leur cache via les outils développeur du navigateur :
   - Chrome/Edge : `F12` → Application → Storage → Clear site data
   - Firefox : `F12` → Storage → Delete All
   - Safari : `Cmd+Option+E`

---

## 📊 Statistiques de Matching (Admin)

**Endpoint :** `GET /api/admin/matching/stats`

**Exemple avec cURL :**
```bash
curl -X GET "http://localhost/api/admin/matching/stats" \
  -H "Authorization: Bearer VOTRE_TOKEN_ADMIN"
```

**Réponse :**
```json
{
  "success": true,
  "data": {
    "likes": 150,
    "passes": 45,
    "matches": 12,
    "active_pets_matching": 25,
    "total_active_pets": 50,
    "timestamp": "2025-12-04 10:30:00"
  }
}
```

---

## 🔄 Processus Complet de Réinitialisation

### Étape 1 : Réinitialiser la Base de Données (Admin)

```bash
# Via l'API
curl -X DELETE "http://localhost/api/admin/matching/reset-all-likes" \
  -H "Authorization: Bearer VOTRE_TOKEN_ADMIN"
```

### Étape 2 : Vider le Cache Backend

```bash
# Vider le cache applicatif
php backend/public/clear_cache.php

# Ou via l'URL
curl "http://localhost/api/clear_cache.php"
```

### Étape 3 : Notifier les Utilisateurs

Informer les utilisateurs qu'ils doivent :
1. Rafraîchir leur navigateur (`F5` ou `Ctrl+R`)
2. Ou se déconnecter et se reconnecter
3. Ou vider manuellement leur cache navigateur

---

## 🛠️ Intégration dans l'Interface Admin

Pour ajouter un bouton de réinitialisation dans l'interface admin :

```jsx
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { adminApi } from '@/services/api'
import { resetMatchingCacheComplete } from '@/lib/utils'
import toast from 'react-hot-toast'

function AdminMatchingReset() {
  const queryClient = useQueryClient()
  
  const resetMutation = useMutation({
    mutationFn: () => adminApi.resetAllLikes(),
    onSuccess: (data) => {
      // Réinitialiser aussi le cache frontend de l'admin
      resetMatchingCacheComplete(queryClient)
      
      toast.success(`Réinitialisation réussie : ${data.data.likes_deleted} likes supprimés`)
      
      // Invalider les queries
      queryClient.invalidateQueries({ queryKey: ['admin-matching-stats'] })
    },
    onError: (error) => {
      toast.error('Erreur lors de la réinitialisation')
    }
  })
  
  return (
    <button 
      onClick={() => {
        if (confirm('Êtes-vous sûr de vouloir réinitialiser tous les likes ? Cette action est irréversible.')) {
          resetMutation.mutate()
        }
      }}
      disabled={resetMutation.isPending}
      className="btn btn-danger"
    >
      {resetMutation.isPending ? 'Réinitialisation...' : 'Réinitialiser Tous les Likes'}
    </button>
  )
}
```

---

## ⚠️ Avertissements Importants

1. **Action Irréversible** : La suppression des likes en base de données est définitive. Assurez-vous de vouloir vraiment effectuer cette action.

2. **Impact Utilisateurs** : Les utilisateurs verront à nouveau tous les profils qu'ils avaient précédemment likés.

3. **Cache Backend** : N'oubliez pas de vider le cache backend après la réinitialisation pour que les changements soient immédiatement visibles.

4. **Cache Frontend** : Le cache frontend (localStorage/sessionStorage) ne peut pas être vidé à distance. Les utilisateurs devront rafraîchir leur navigateur ou se reconnecter.

---

## 📝 Logs et Audit

Toutes les réinitialisations sont loggées dans :
- **Logs applicatifs** : `backend/logs/`
- **Audit logs** : Table `audit_logs` avec l'action `admin_reset_all_likes`

---

## 🔍 Vérification Post-Réinitialisation

```sql
-- Vérifier qu'il n'y a plus de likes
SELECT COUNT(*) as total_likes FROM likes WHERE is_liked = 1;
-- Devrait retourner 0

-- Vérifier les passes (is_liked = 0) - ceux-ci ne sont PAS supprimés
SELECT COUNT(*) as total_passes FROM likes WHERE is_liked = 0;

-- Vérifier les matches existants (non affectés)
SELECT COUNT(*) as total_matches FROM matches WHERE is_active = 1;
```

---

## 🆘 Dépannage

### Problème : Les profils n'apparaissent toujours pas après réinitialisation

**Solutions :**
1. Vérifier que la table `likes` est bien vide : `SELECT COUNT(*) FROM likes WHERE is_liked = 1`
2. Vider le cache backend : `php backend/public/clear_cache.php`
3. Vérifier les préférences de matching de l'utilisateur (peuvent filtrer les résultats)
4. Vérifier la localisation de l'utilisateur (distance maximale)
5. Vérifier qu'il y a bien des profils actifs dans la base de données

### Problème : Les utilisateurs voient toujours les anciens profils

**Solution :** Les utilisateurs doivent vider leur cache navigateur ou se reconnecter. Le cache frontend ne peut pas être vidé à distance.

---

## 📞 Support

Pour toute question ou problème, consultez les logs :
- Backend : `backend/logs/`
- Frontend : Console du navigateur (`F12`)

