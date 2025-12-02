# 🔍 Diagnostic : Messages "Non Déchiffrables"

## ❌ Problèmes Identifiés

### 1. **CRITIQUE : Sanitization sur Messages Déchiffrés**
**Fichier** : `backend/core/Response.php` ligne 17
- `SecurityService::sanitizeOutput()` est appliqué sur TOUTES les données
- Cela applique `htmlspecialchars()` sur les messages déchiffrés
- **Résultat** : Les messages sont corrompus après déchiffrement

### 2. **CRITIQUE : Pas de JSON_UNESCAPED_UNICODE**
**Fichier** : `backend/core/Response.php` ligne 19
- `json_encode()` sans flag `JSON_UNESCAPED_UNICODE`
- **Résultat** : Les emojis et caractères spéciaux sont échappés

### 3. **CRITIQUE : Pas de Headers UTF-8**
**Fichier** : `backend/core/Response.php`
- Pas de header `Content-Type: application/json; charset=utf-8`
- **Résultat** : Le navigateur peut mal interpréter l'encodage

### 4. **PROBLÈME : Clé de Chiffrement Instable**
**Fichier** : `backend/core/SecurityService.php` ligne 43
- Si la clé n'existe pas dans la config, elle est générée aléatoirement
- **Résultat** : Chaque requête peut utiliser une clé différente → déchiffrement impossible

### 5. **PROBLÈME : Gestion d'Erreur Insuffisante**
**Fichier** : `backend/controllers/ChatController.php` ligne 439
- Si le déchiffrement échoue, on retourne `'[Message non déchiffrable]'`
- Pas de log détaillé pour débugger
- **Résultat** : Impossible de savoir pourquoi le déchiffrement échoue

### 6. **PROBLÈME : Double Sanitization Possible**
**Fichier** : `backend/core/SecurityService.php` ligne 90
- `htmlspecialchars()` peut être appliqué plusieurs fois
- **Résultat** : Corruption des données

### 7. **PROBLÈME : Pas de Vérification UTF-8 DB**
- Pas de vérification que la table `messages` utilise `utf8mb4`
- Pas de vérification que la colonne `message_text` est en `utf8mb4`

---

## ✅ Corrections à Appliquer

1. **Exclure les messages de la sanitization automatique**
2. **Ajouter `JSON_UNESCAPED_UNICODE` à tous les `json_encode()`**
3. **Ajouter les headers UTF-8**
4. **Forcer la clé de chiffrement dans la config**
5. **Améliorer la gestion d'erreur du déchiffrement**
6. **Créer un script SQL pour vérifier/corriger la structure DB**
7. **Ajouter des logs détaillés pour le débugging**

