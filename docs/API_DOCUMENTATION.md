# 📚 Documentation API - CaniMeet

Documentation complète de l'API REST CaniMeet.

**Base URL**: `/api`  
**Version**: 1.0  
**Format**: JSON

---

## 🔐 Authentification

L'API utilise JWT (JSON Web Tokens) pour l'authentification. Toutes les requêtes authentifiées doivent inclure le header :

```
Authorization: Bearer <token>
```

### Obtenir un Token

**POST** `/auth/login`

**Body:**
```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": 1,
      "email": "user@example.com",
      "first_name": "John",
      "last_name": "Doe"
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

### Rafraîchir un Token

**POST** `/auth/refresh`

**Headers:**
- Cookie: `refresh_token` (HTTP-only)

**Response:**
```json
{
  "success": true,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

---

## 👤 Utilisateurs

### Obtenir le Profil

**GET** `/users/profile`

**Headers:**
- `Authorization: Bearer <token>`

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "email": "user@example.com",
    "first_name": "John",
    "last_name": "Doe",
    "city": "Lyon",
    "profile_picture_url": "https://...",
    "user_type": "owner"
  }
}
```

### Mettre à Jour le Profil

**PUT** `/users/profile`

**Body:**
```json
{
  "first_name": "John",
  "last_name": "Doe",
  "city": "Lyon",
  "phone_number": "+33612345678"
}
```

### Upload Photo de Profil

**POST** `/users/profile-picture`

**Content-Type:** `multipart/form-data`

**Body:**
- `profile_picture`: File (image)

---

## 🐕 Animaux (Pets)

### Lister les Animaux

**GET** `/pets`

**Query Parameters:**
- `user_id` (optional): Filtrer par utilisateur
- `limit` (optional): Nombre de résultats (défaut: 20)
- `offset` (optional): Offset pour pagination

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "name": "Max",
      "species": "dog",
      "breed": "Golden Retriever",
      "gender": "male",
      "birth_date": "2020-01-15",
      "size": "large",
      "profile_picture_url": "https://...",
      "is_matching_active": true
    }
  ]
}
```

### Obtenir un Animal

**GET** `/pets/:id`

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "name": "Max",
    "species": "dog",
    "breed": "Golden Retriever",
    "gender": "male",
    "birth_date": "2020-01-15",
    "size": "large",
    "description": "Un chien très gentil",
    "profile_picture_url": "https://...",
    "images": [
      {
        "id": 1,
        "url": "https://...",
        "is_primary": true
      }
    ],
    "preferences": {
      "preferred_size": ["medium", "large"],
      "preferred_age_min": 1,
      "preferred_age_max": 5
    }
  }
}
```

### Créer un Animal

**POST** `/pets`

**Body:**
```json
{
  "name": "Max",
  "species": "dog",
  "breed": "Golden Retriever",
  "gender": "male",
  "birth_date": "2020-01-15",
  "size": "large",
  "description": "Un chien très gentil",
  "weight": 30.5,
  "height": 60,
  "is_sterilized": false,
  "is_pedigree": true,
  "is_matching_active": true
}
```

### Mettre à Jour un Animal

**PUT** `/pets/:id`

**Body:** (même format que création)

### Supprimer un Animal

**DELETE** `/pets/:id`

### Upload Image

**POST** `/pets/:id/images`

**Content-Type:** `multipart/form-data`

**Body:**
- `image`: File (image)
- `is_primary`: Boolean

### Mettre à Jour les Préférences

**PUT** `/pets/:id/preferences`

**Body:**
```json
{
  "preferred_size": ["medium", "large"],
  "preferred_age_min": 1,
  "preferred_age_max": 5,
  "preferred_breeds": ["Golden Retriever", "Labrador"],
  "preferred_gender": "female",
  "activity_types": ["breeding", "walk"]
}
```

### Mettre à Jour la Période de Chaleur

**PUT** `/pets/:id/heat-period`

**Body:**
```json
{
  "start_date": "2025-01-15",
  "end_date": "2025-01-25",
  "notes": "Première période"
}
```

---

## 💕 Matching

### Obtenir les Matches Potentiels

**GET** `/matches/potential`

**Query Parameters:**
- `city` (optional): Filtrer par ville
- `max_distance` (optional): Distance maximale en km
- `limit` (optional): Nombre de résultats
- `page` (optional): Page pour pagination
- `allow_all_profiles` (optional): Inclure tous les profils (bool)

> **Remarque** : les comptes Free ne reçoivent normalement que des profils situés à au moins 30 km. Un profil proche peut toutefois apparaître occasionnellement comme « Profil proche » avec un badge Premium. Les comptes Premium peuvent accéder aux profils proches et réduire la distance jusqu’à 0 km.

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 2,
      "name": "Luna",
      "species": "dog",
      "breed": "Labrador",
      "gender": "female",
      "distance_km": 5.2,
      "profile_picture_url": "https://...",
      "owner": {
        "id": 2,
        "first_name": "Jane",
        "city": "Lyon"
      }
    }
  ],
  "pagination": {
    "total": 50,
    "page": 1,
    "limit": 20,
    "has_more": true
  }
}
```

### Obtenir les Matches

**GET** `/matches`

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "pet1_id": 1,
      "pet2_id": 2,
      "match_date": "2025-01-10T10:00:00Z",
      "pet": {
        "id": 2,
        "name": "Luna",
        "profile_picture_url": "https://..."
      },
      "owner": {
        "id": 2,
        "first_name": "Jane"
      }
    }
  ]
}
```

### Obtenir un Match

**GET** `/matches/:id`

---

## ❤️ Likes

### Liker un Animal

**POST** `/likes`

**Body:**
```json
{
  "to_pet_id": 2
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "from_pet_id": 1,
    "to_pet_id": 2,
    "is_match": true,
    "match_id": 1
  }
}
```

### Obtenir les Likes

**GET** `/likes`

**Query Parameters:**
- `type` (optional): `received` ou `sent`

---

## 💬 Chat

### Obtenir les Conversations

**GET** `/conversations`

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "type": "match",
      "pet": {
        "id": 2,
        "name": "Luna",
        "profile_picture_url": "https://..."
      },
      "owner": {
        "id": 2,
        "first_name": "Jane"
      },
      "last_message": {
        "id": 10,
        "message_text": "Bonjour !",
        "created_at": "2025-01-10T10:00:00Z"
      },
      "unread_count": 2
    }
  ]
}
```

### Obtenir les Messages

**GET** `/conversations/:id/messages`

**Query Parameters:**
- `limit` (optional): Nombre de messages
- `before` (optional): ID du message pour pagination

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "sender_id": 1,
      "message_text": "Bonjour !",
      "image_url": null,
      "created_at": "2025-01-10T10:00:00Z",
      "is_read": false
    }
  ]
}
```

### Envoyer un Message

**POST** `/conversations/:id/messages`

**Query Parameters:**
- `type` (optional): `match` ou `activity` (défaut: `match`)

**Body (JSON):**
```json
{
  "message_text": "Bonjour !"
}
```

**Body (FormData pour image):**
- `message_text` (optional): Texte du message
- `image`: File (image)

---

## 🎯 Activités

### Lister les Activités

**GET** `/activities`

**Query Parameters:**
- `type` (optional): `walk`, `breeding`, `meetup`
- `city` (optional): Filtrer par ville
- `radius_km` (optional): Rayon de recherche
- `limit` (optional): Nombre de résultats
- `offset` (optional): Offset pour pagination

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "activity_type": "walk",
      "title": "Promenade au parc",
      "description": "Promenade matinale",
      "activity_date": "2025-01-15T10:00:00Z",
      "duration_minutes": 60,
      "location_name": "Parc de la Tête d'Or",
      "location_address": "Lyon, France",
      "location_latitude": 45.7821,
      "location_longitude": 4.8556,
      "max_participants": 5,
      "participants_count": 2,
      "is_active": true,
      "pet": {
        "id": 1,
        "name": "Max",
        "profile_picture_url": "https://..."
      },
      "owner": {
        "id": 1,
        "first_name": "John"
      }
    }
  ]
}
```

### Obtenir une Activité

**GET** `/activities/:id`

### Créer une Activité

**POST** `/activities`

**Body:**
```json
{
  "pet_id": 1,
  "activity_type": "walk",
  "title": "Promenade au parc",
  "description": "Promenade matinale",
  "activity_date": "2025-01-15T10:00:00Z",
  "duration_minutes": 60,
  "location_name": "Parc de la Tête d'Or",
  "location_address": "Lyon, France",
  "location_latitude": 45.7821,
  "location_longitude": 4.8556,
  "max_participants": 5
}
```

### Rejoindre une Activité

**POST** `/activities/:id/join`

**Body:**
```json
{
  "pet_id": 2
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "activity": { ... },
    "participants": [ ... ],
    "participants_count": 3,
    "isParticipating": true,
    "conversation_id": 5
  }
}
```

### Quitter une Activité

**POST** `/activities/:id/leave`

**Body:**
```json
{
  "pet_id": 2
}
```

---

## 🔔 Notifications

### Obtenir les Notifications

**GET** `/notifications`

**Query Parameters:**
- `limit` (optional): Nombre de résultats
- `offset` (optional): Offset pour pagination

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "type": "match",
      "title": "Nouveau match !",
      "message": "Vous avez un nouveau match avec Luna",
      "is_read": false,
      "created_at": "2025-01-10T10:00:00Z",
      "data": {
        "match_id": 1,
        "pet_id": 2
      }
    }
  ]
}
```

### Obtenir le Nombre de Notifications Non Lues

**GET** `/notifications/unread-count`

**Response:**
```json
{
  "success": true,
  "data": {
    "unread_count": 5
  }
}
```

### Marquer comme Lu

**PUT** `/notifications/:id/read`

### Marquer Toutes comme Lues

**PUT** `/notifications/read-all`

### Supprimer une Notification

**DELETE** `/notifications/:id`

---

## 📍 Localisation

### Mettre à Jour la Localisation

**POST** `/location`

**Body:**
```json
{
  "city": "Lyon",
  "latitude": 45.7821,
  "longitude": 4.8556
}
```

### Obtenir la Localisation

**GET** `/location`

---

## 🚨 Signalements et Blocage

### Signaler un Utilisateur/Animal

**POST** `/reports`

**Body:**
```json
{
  "reported_user_id": 2,
  "reported_pet_id": null,
  "report_type": "inappropriate_behavior",
  "description": "Comportement inapproprié"
}
```

### Bloquer un Utilisateur

**POST** `/blocks`

**Body:**
```json
{
  "blocked_user_id": 2
}
```

### Obtenir les Utilisateurs Bloqués

**GET** `/blocks`

### Débloquer un Utilisateur

**DELETE** `/blocks/:userId`

---

## 💬 Feedback

### Envoyer un Feedback

**POST** `/feedback`

**Body:**
```json
{
  "type": "bug",
  "title": "Bug dans le matching",
  "description": "Le matching ne fonctionne pas correctement",
  "screenshots": []
}
```

---

## 🔒 Codes d'Erreur

### Codes d'Erreur Communs

- `EXPIRED_TOKEN`: Le token JWT a expiré
- `DEVICE_SESSION_INVALIDATED`: Session invalidée (connexion depuis un autre appareil)
- `INVALID_CREDENTIALS`: Identifiants invalides
- `RATE_LIMIT_EXCEEDED`: Trop de requêtes
- `VALIDATION_ERROR`: Erreur de validation
- `NOT_FOUND`: Ressource non trouvée
- `UNAUTHORIZED`: Non autorisé
- `FORBIDDEN`: Accès interdit

### Format des Erreurs

```json
{
  "success": false,
  "error": "Message d'erreur",
  "error_code": "ERROR_CODE",
  "errors": {
    "field": ["Message d'erreur spécifique"]
  }
}
```

---

## 📊 Rate Limiting

L'API utilise un système de rate limiting pour protéger les ressources.

**Headers de Réponse:**
- `X-RateLimit-Remaining`: Nombre de requêtes restantes
- `X-RateLimit-Reset`: Timestamp de réinitialisation
- `Retry-After`: Délai avant de pouvoir réessayer (en cas de 429)

**Limites par Route:**
- `/auth/login`: 5 tentatives / 15 min
- `/auth/register`: 3 tentatives / heure
- `/matches/potential`: 600 requêtes / heure
- `/conversations`: 1200 requêtes / heure
- `/messages`: 1800 requêtes / heure

---

## 🔄 Server-Sent Events (SSE)

### Événements en Temps Réel

**GET** `/realtime/events`

**Headers:**
- `Authorization: Bearer <token>`
- `Last-Event-ID` (optional): ID du dernier événement reçu

**Format des Événements:**
```
id: 1
event: message
data: {"type":"new_message","conversation_id":1,"message_id":10}

id: 2
event: match
data: {"type":"new_match","match_id":1}
```

**Types d'Événements:**
- `message`: Nouveau message
- `match`: Nouveau match
- `like`: Nouveau like
- `notification`: Nouvelle notification
- `activity_update`: Mise à jour d'activité

---

## 📝 Notes

- Toutes les dates sont au format ISO 8601 (UTC)
- Les images doivent être au format JPEG, PNG, GIF ou WebP
- Taille maximale des images: 15 MB
- Les requêtes POST/PUT/PATCH nécessitent un token CSRF (header `X-CSRF-Token`)

---

*Dernière mise à jour : Décembre 2025*

