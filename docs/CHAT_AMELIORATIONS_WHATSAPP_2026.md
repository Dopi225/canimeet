# Améliorations Chat / Messages type WhatsApp

Document de référence pour rapprocher la fonctionnalité messages/conversations de l’expérience WhatsApp (indicateurs de lecture, typing, bulles, etc.).

## Déjà en place

- **Badge non lus** : `unread_count` sur la liste des conversations, marquage comme lu à l’ouverture.
- **Champ `is_read`** : présent en BDD et dans les messages (backend + `MessageBubble` en comparaison memo).
- **Temps réel** : événement `message_sent` (SSE) pour réception instantanée.
- **Images** : envoi et affichage dans les bulles, lightbox au clic.
- **Modération** : blocage/avertissement côté serveur, feedback client.

## Améliorations proposées (par priorité)

### 1. Indicateurs de statut type WhatsApp (implémenté)

- **Un check (✓)** : message envoyé (reçu par le serveur).
- **Deux checks (✓✓)** : message lu par le destinataire.
- **Heure courte** : afficher uniquement l’heure (HH:mm) sur la bulle, comme WhatsApp.
- **Temps réel** : événement `messages_read` émis quand l’autre ouvre la conversation ; le front met à jour le cache et affiche ✓✓.

### 2. Indicateur « X est en train d’écrire » (implémenté)

- Endpoint `POST /chat/typing` (conversation_id, type).
- Événements SSE `typing_start` / `typing_stop` avec debounce côté client (ex. 2–3 s).
- Affichage sous l’en-tête ou au-dessus du formulaire : « Marie est en train d’écrire… ».

### 3. Réponse à un message (reply / citation)

- Champ optionnel `reply_to_message_id` en BDD (messages + activity_messages).
- API : envoyer et retourner `reply_to_message_id` + extraire le message cité dans les réponses.
- UI : bulle « en réponse à … » avec extrait du message original, clic pour scroll vers le message.

### 4. Séparateurs de date

- Grouper les messages par jour et afficher un en-tête « Aujourd’hui », « Hier », « 23 janvier », etc., comme dans WhatsApp.

### 5. Améliorations UX supplémentaires

- **Dernière connexion** : « Dernière connexion il y a X min » (nécessite `last_seen_at` utilisateur et mise à jour périodique).
- **Réactions** : emoji sur un message (❤️ 👍 😂) avec table `message_reactions` et événement temps réel.
- **Suppression pour moi / pour tous** : flag `deleted_for_me` ou `deleted_at` + message générique « Message supprimé ».
- **Enregistrement vocal** : envoi de fichiers audio (type voice message), lecture inline (optionnel, plus lourd).

### 6. Liste des conversations

- **Trier** : non lus en premier (déjà fait), puis par `last_message_at`.
- **Aperçu** : tronquer le dernier message avec « … » (déjà partiel).
- **Photo de profil** : afficher la photo de l’autre utilisateur ou du chien (déjà en place).

## Fichiers modifiés / à modifier

| Fichier | Rôle |
|--------|------|
| `MessageBubble.jsx` / `MessageBubble.scss` | Checkmarks, heure HH:mm |
| `ChatController.php` | Émission `messages_read` après marquage lu |
| `useRealtime.js` | Handler `messages_read` (patch cache) |
| `RealtimeController.php` ou routes chat | Événement `typing_start` / `typing_stop` (si endpoint dédié) |
| `ChatConversation.jsx` | Envoi typing debounced, affichage « X écrit… » |

## Notes techniques

- **messages_read** : émis uniquement vers l’utilisateur « autre » (celui qui a envoyé les messages qu’on vient de marquer comme lus). Payload : `conversation_id`, `conversation_type`, `reader_user_id`.
- **Typing** : debounce 2–3 s après la dernière frappe, envoi `typing_start` ; après 5 s sans frappe, envoi `typing_stop` ou timeout côté serveur.
