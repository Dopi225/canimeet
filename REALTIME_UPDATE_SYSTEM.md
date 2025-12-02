# Système de Mise à Jour en Temps Réel

## Vue d'ensemble

Un système complet de mise à jour en temps réel a été implémenté pour l'application MattingMatch. Toutes les actions (match, delete, message, notification, blocage, signalement, feedback, changement d'état, modification profil, etc.) mettent maintenant à jour les données affichées immédiatement, sans refresh manuel.

## Architecture

### Backend (PHP)

1. **Table `realtime_events`** : Stocke les événements à diffuser aux utilisateurs
   - Script SQL : `database/add_realtime_events_table.sql`
   - À exécuter dans phpMyAdmin avant utilisation

2. **Service `RealtimeService`** : Gère l'émission et la récupération des événements
   - Fichier : `backend/services/RealtimeService.php`
   - Méthodes principales :
     - `emit($userId, $event, $data)` : Émet un événement pour un utilisateur
     - `emitToUsers($userIds, $event, $data)` : Émet un événement pour plusieurs utilisateurs
     - `getPendingEvents($userId, $lastEventId)` : Récupère les événements en attente

3. **Contrôleur `RealtimeController`** : Endpoint SSE pour diffuser les événements
   - Route : `GET /api/realtime/events?token=xxx&lastEventId=xxx`
   - Fichier : `backend/controllers/RealtimeController.php`
   - Utilise Server-Sent Events (SSE) pour la diffusion en temps réel

4. **Intégration dans les contrôleurs** : Les événements sont émis dans :
   - `LikeController` : match_created, notification_created
   - `ChatController` : message_sent, conversation_deleted
   - `BlockController` : user_blocked, user_unblocked
   - `ReportController` : report_created
   - `NotificationController` : notification_updated

### Frontend (React)

1. **Hook `useRealtime`** : Écoute les événements SSE et met à jour React Query
   - Fichier : `src/hooks/useRealtime.js`
   - Gère automatiquement :
     - La connexion/reconnexion avec backoff exponentiel
     - La mise à jour du cache React Query selon les événements
     - La gestion des erreurs et déconnexions

2. **Intégration dans Layout** : Le hook est activé dans `src/components/Layout/Layout.jsx`
   - Se connecte automatiquement quand l'utilisateur est authentifié
   - Se déconnecte lors de la déconnexion

3. **Mises à jour optimistes** : Les mutations utilisent maintenant `onMutate` pour :
   - Mettre à jour immédiatement l'UI avant la réponse serveur
   - Restaurer l'état précédent en cas d'erreur
   - Fichiers modifiés :
     - `src/pages/Chat/ChatConversation.jsx` : Suppression de conversation
     - `src/components/BlockButton/BlockButton.jsx` : Blocage/déblocage
     - `src/pages/Matching/Matching.jsx` : Like/Pass

## Types d'événements

- `match_created` : Nouveau match créé
- `match_deleted` : Match supprimé
- `conversation_created` : Nouvelle conversation créée
- `conversation_deleted` : Conversation supprimée
- `message_sent` : Nouveau message envoyé
- `notification_created` : Nouvelle notification créée
- `notification_updated` : Notification mise à jour
- `user_blocked` : Utilisateur bloqué
- `user_unblocked` : Utilisateur débloqué
- `report_created` : Signalement créé
- `pet_updated` : Profil animal mis à jour
- `profile_updated` : Profil utilisateur mis à jour

## Installation

1. **Créer la table** :
   ```sql
   -- Exécuter database/add_realtime_events_table.sql dans phpMyAdmin
   ```

2. **Vérifier la configuration** :
   - Le service RealtimeService est chargé automatiquement via l'autoloader
   - La route est déjà ajoutée dans `backend/routes/other.php`

3. **Tester** :
   - Ouvrir l'application dans deux navigateurs différents avec deux comptes
   - Effectuer une action (match, message, blocage, etc.)
   - Vérifier que l'autre utilisateur voit la mise à jour immédiatement

## Fonctionnalités

✅ **Mises à jour instantanées** : Toutes les actions se reflètent immédiatement
✅ **Mises à jour optimistes** : L'UI se met à jour avant même la réponse serveur
✅ **Synchronisation automatique** : Les événements SSE synchronisent le cache React Query
✅ **Gestion des erreurs** : Restauration automatique en cas d'échec
✅ **Reconnexion automatique** : Backoff exponentiel en cas de déconnexion
✅ **Pas de duplication** : Les requêtes sont annulées avant les mises à jour optimistes

## Notes techniques

- Le système utilise Server-Sent Events (SSE) plutôt que WebSocket pour simplifier l'implémentation avec PHP
- L'authentification se fait via query string car EventSource ne supporte pas les headers personnalisés
- Les événements sont stockés en base de données pour garantir la fiabilité
- Un nettoyage automatique supprime les événements de plus d'1 heure
- Le système est compatible avec le polling adaptatif existant (fallback si SSE échoue)

