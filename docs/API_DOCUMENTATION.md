# Documentation API CaniMeet

## Base URL
```
Production: https://mattingmatch.simacogroup.com/api
Development: http://localhost:8000/api
```

## Authentification

Toutes les routes protégées nécessitent un token JWT dans le header `Authorization`:
```
Authorization: Bearer <token>
```

## Endpoints

### Authentification

#### POST /auth/register
Inscription d'un nouvel utilisateur

**Body:**
```json
{
  "email": "user@example.com",
  "password": "password123",
  "first_name": "John",
  "last_name": "Doe",
  "phone_number": "+33612345678",
  "city": "Paris",
  "user_type": "owner",
  "consents": {
    "cgu": true,
    "privacy": true
  }
}
```

**Réponse 201:**
```json
{
  "success": true,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refresh_token": "refresh_token_here",
    "user": {
      "id": 1,
      "email": "user@example.com",
      "first_name": "John",
      "last_name": "Doe"
    }
  }
}
```

**Erreurs:**
- `400` - Validation failed
- `409` - Email déjà utilisé

---

#### POST /auth/login
Connexion

**Body:**
```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

**Réponse 200:**
```json
{
  "success": true,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refresh_token": "refresh_token_here",
    "user": {
      "id": 1,
      "email": "user@example.com"
    }
  }
}
```

**Erreurs:**
- `401` - Credentials invalides
- `429` - Trop de tentatives (rate limit)

---

#### POST /auth/refresh
Rafraîchir le token

**Body:**
```json
{
  "refresh_token": "refresh_token_here"
}
```

**Réponse 200:**
```json
{
  "success": true,
  "data": {
    "token": "new_token_here"
  }
}
```

---

### Animaux (Pets)

#### GET /pets
Récupère les animaux de l'utilisateur

**Réponse 200:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "name": "Max",
      "type": "dog",
      "breed": "Golden Retriever",
      "age": 3,
      "weight": 25,
      "is_sterilized": true
    }
  ]
}
```

---

#### POST /pets
Créer un animal

**Body:**
```json
{
  "name": "Max",
  "type": "dog",
  "breed": "Golden Retriever",
  "age": 3,
  "weight": 25,
  "is_sterilized": true,
  "is_dominant": false
}
```

**Réponse 201:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "name": "Max"
  }
}
```

---

### Matching

#### GET /matches/potential
Récupère les matches potentiels

**Query params:**
- `limit` (int, default: 20)
- `offset` (int, default: 0)
- `city` (string, optional)
- `max_distance` (int, optional)

**Réponse 200:**
```json
{
  "success": true,
  "data": [
    {
      "id": 2,
      "name": "Bella",
      "type": "dog",
      "breed": "Labrador",
      "compatibility_score": 85,
      "distance_km": 5.2
    }
  ]
}
```

---

### Likes

#### POST /likes
Créer un like

**Body:**
```json
{
  "pet_id": 1,
  "liked_pet_id": 2
}
```

**Réponse 201:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "is_match": false
  }
}
```

**Réponse 201 (si match):**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "is_match": true,
    "match_id": 5
  }
}
```

---

### Matches

#### GET /matches
Récupère les matches de l'utilisateur

**Réponse 200:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "pet1_id": 1,
      "pet2_id": 2,
      "created_at": "2025-01-01T10:00:00Z"
    }
  ]
}
```

---

### Chat

#### GET /conversations
Récupère les conversations

**Réponse 200:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "match_id": 1,
      "other_user": {
        "id": 2,
        "first_name": "Jane"
      },
      "last_message": {
        "content": "Hello!",
        "created_at": "2025-01-01T10:00:00Z"
      },
      "unread_count": 2
    }
  ]
}
```

---

#### GET /conversations/:id/messages
Récupère les messages d'une conversation

**Query params:**
- `limit` (int, default: 50)
- `offset` (int, default: 0)

**Réponse 200:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "sender_id": 1,
      "content": "Hello!",
      "created_at": "2025-01-01T10:00:00Z"
    }
  ]
}
```

---

#### POST /conversations/:id/messages
Envoyer un message

**Body:**
```json
{
  "content": "Hello!"
}
```

**Réponse 201:**
```json
{
  "success": true,
  "data": {
    "id": 1,
    "content": "Hello!",
    "created_at": "2025-01-01T10:00:00Z"
  }
}
```

---

### Support

#### POST /support/tickets
Créer un ticket de support

**Body:**
```json
{
  "subject": "Problème de connexion",
  "message": "Je ne peux pas me connecter",
  "category": "technical",
  "priority": "high"
}
```

**Réponse 201:**
```json
{
  "success": true,
  "data": {
    "ticket_id": 1,
    "message": "Ticket créé avec succès"
  }
}
```

---

#### GET /support/faq
Récupère la FAQ

**Query params:**
- `category` (string, optional)

**Réponse 200:**
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "question": "Comment créer un compte?",
      "answer": "Cliquez sur Inscription...",
      "category": "account"
    }
  ]
}
```

---

## Codes d'erreur

- `400` - Bad Request (validation failed)
- `401` - Unauthorized (non authentifié)
- `403` - Forbidden (permissions insuffisantes)
- `404` - Not Found
- `409` - Conflict (ressource déjà existante)
- `429` - Too Many Requests (rate limit)
- `500` - Internal Server Error

## Rate Limiting

Les limites varient selon l'endpoint et l'authentification:
- Utilisateurs authentifiés: 2000 requêtes/heure
- Utilisateurs non authentifiés: 100 requêtes/heure
- Endpoints spécifiques: voir configuration dans `config.php`

En cas de dépassement, réponse `429` avec header `Retry-After`.

## Pagination

Les endpoints listant utilisent la pagination:
- `limit`: nombre d'éléments (default: 20, max: 100)
- `offset`: décalage (default: 0)

**Exemple:**
```
GET /matches/potential?limit=10&offset=20
```
