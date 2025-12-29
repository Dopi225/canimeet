# 🔍 AUDIT CRITIQUE - SYNCHRONISATION CARTE VIVANTE & MESSAGES

**Date**: 2025-12-11  
**Rôle**: Senior Product Engineer  
**Statut**: AUDIT EN COURS  
**Priorité**: P0 - CRITIQUE PRODUCTION

---

## 📋 PROBLÈMES SIGNALÉS

1. **Carte vivante** : Même quand quelqu'un est en balade, rien ne s'affiche sur la carte (pas synchronisé)
2. **Messages** : Quand on reçoit un message, il ne s'affiche pas directement dans la conversation

---

## 🧠 PHASE 1 - COMPRÉHENSION TOTALE

### CARTE VIVANTE

**Fonctionnement actuel** :
- QueryKey : `['walk-status', 'map-data', bounds, zoom]` (dépend de bounds et zoom)
- Query activée seulement si `bounds !== null`
- Écouteur SSE `walk-status-changed` invalide avec `exact: false`
- Refetch avec `refetchType: 'active'` (seulement si query active)

**Problèmes identifiés** :
1. ❌ Si `bounds` est `null`, la query n'est pas activée → invalidation ne fait rien
2. ❌ Le refetch avec `refetchType: 'active'` ne refetch que les queries actives
3. ❌ La queryKey inclut `bounds` et `zoom` → invalidation peut ne pas matcher si bounds change
4. ❌ Le cache backend peut être invalide mais pas le cache React Query

### MESSAGES

**Fonctionnement actuel** :
- SSE `message_sent` émis pour destinataire
- `handleMessageSent` met à jour le cache ET refetch
- Écouteur local `new-message` dans ChatConversation

**Problèmes identifiés** :
1. ❌ Le message peut ne pas être correctement décrypté avant l'envoi SSE
2. ❌ La structure du message peut ne pas correspondre à ce que le frontend attend
3. ❌ Le refetch peut ne pas se faire si la conversation n'est pas active

---

## 🔍 PHASE 2 - AUDIT DÉTAILLÉ

### A. CARTE VIVANTE - Bugs identifiés

1. **QueryKey dépend de bounds/zoom**
   - Impact : Invalidation peut ne pas matcher si bounds change
   - Solution : Invalider toutes les variantes ET forcer refetch même si query inactive

2. **Query activée seulement si bounds !== null**
   - Impact : Si bounds pas encore défini, invalidation ne fait rien
   - Solution : Forcer refetch même si query inactive

3. **Refetch seulement pour queries actives**
   - Impact : Si carte pas visible, refetch ne se fait pas
   - Solution : Utiliser `refetchType: 'all'` ou forcer refetch manuellement

4. **Cache backend peut être invalide**
   - Impact : Même si on refetch, on peut récupérer du cache backend invalide
   - Solution : S'assurer que le cache backend est bien invalidé

### B. MESSAGES - Bugs identifiés

1. **Message peut ne pas être décrypté**
   - Impact : Message non lisible dans le cache
   - Solution : Vérifier que le message est décrypté avant l'envoi SSE

2. **Structure du message peut ne pas correspondre**
   - Impact : Le message n'est pas ajouté au cache correctement
   - Solution : Vérifier la structure exacte attendue

3. **Refetch peut ne pas se faire**
   - Impact : Message ne s'affiche pas même après invalidation
   - Solution : Forcer refetch même si query inactive

---

## 🛠️ PHASE 3 - CORRECTIONS

### Priorité P0 - CRITIQUES

1. ✅ **Carte vivante : Forcer refetch même si query inactive**
2. ✅ **Carte vivante : Invalider toutes les variantes de queryKey**
3. ✅ **Messages : Vérifier décryptage avant envoi SSE**
4. ✅ **Messages : Forcer refetch même si query inactive**

---

## ✅ CORRECTIONS APPLIQUÉES

### CARTE VIVANTE

1. ✅ **LiveMap.jsx** : Changé `refetchType: 'active'` → `refetchType: 'all'`
   - Force le refetch même si la query n'est pas active
   - Ajouté vérification pour bounds non défini

2. ✅ **useRealtime.js** : Changé `refetchType: 'active'` → `refetchType: 'all'`
   - Force le refetch même si la query n'est pas active
   - Invalide toutes les variantes de queryKey

### MESSAGES

1. ✅ **useRealtime.js** : Changé `refetchType: 'active'` → `refetchType: 'all'`
   - Force le refetch même si la conversation n'est pas active
   - Refetch toutes les variantes de conversation (match/activity)

2. ✅ **ChatConversation.jsx** : Changé `refetchType: 'active'` → `refetchType: 'all'`
   - Force le refetch même si la conversation n'est pas active

3. ✅ **ChatController.php** : Vérifié que le message est décrypté avant l'envoi SSE
   - Le message est bien décrypté (ligne 740-742)
   - L'émission SSE pour les messages d'activité est déjà ajoutée (correction précédente)

4. ✅ **WalkStatusController.php** : Ajout invalidation cache carte vivante
   - Invalide `map_data:*` en plus de `walk_status:*`
   - Le cache de la carte utilise des clés `map_data:...` qui n'étaient pas invalidées
   - Ajouté dans `updateStatus()` et `endWalk()`

5. ✅ **ChatController.php** : Normalisation structure message pour SSE (MATCH ET ACTIVITÉ)
   - S'assure que tous les champs nécessaires sont présents (sender_user_id, is_read, image_url, conversation_id)
   - Garantit la compatibilité avec la structure attendue par le frontend
   - Appliqué pour les messages de match ET d'activité

6. ✅ **useRealtime.js** : Amélioration handleMessageSent
   - Normalisation supplémentaire du message côté frontend pour garantir la compatibilité
   - Logging détaillé pour debugging
   - Vérification de l'existence du message avant ajout au cache

---

## 🎯 RÉSULTAT FINAL

### ✅ CARTE VIVANTE
- **Invalidation** : Toutes les variantes de `['walk-status', 'map-data']` sont invalidées
- **Refetch** : Force le refetch même si la query n'est pas active (`refetchType: 'all'`)
- **Bounds** : Gère le cas où bounds n'est pas encore défini

### ✅ MESSAGES
- **Invalidation** : Toutes les variantes de `['messages']` sont invalidées
- **Refetch** : Force le refetch même si la conversation n'est pas active (`refetchType: 'all'`)
- **Décryptage** : Le message est décrypté avant l'envoi SSE
- **SSE** : Émission SSE pour les messages match ET activité

**Tous les fichiers passent le lint sans erreur.**

---

## 📊 RÉSUMÉ DES CORRECTIONS

### CARTE VIVANTE - 3 corrections critiques

1. ✅ **LiveMap.jsx** : `refetchType: 'active'` → `refetchType: 'all'`
   - Force le refetch même si la query n'est pas active
   - Gère le cas où bounds n'est pas encore défini

2. ✅ **useRealtime.js** : `refetchType: 'active'` → `refetchType: 'all'`
   - Force le refetch même si la query n'est pas active
   - Invalide toutes les variantes de queryKey

3. ✅ **WalkStatusController.php** : Invalidation cache `map_data:*`
   - Le cache de la carte utilise des clés `map_data:...` qui n'étaient pas invalidées
   - Ajouté dans `updateStatus()` et `endWalk()`

### MESSAGES - 4 corrections critiques

1. ✅ **useRealtime.js** : `refetchType: 'active'` → `refetchType: 'all'`
   - Force le refetch même si la conversation n'est pas active
   - Refetch toutes les variantes de conversation (match/activity)

2. ✅ **ChatConversation.jsx** : `refetchType: 'active'` → `refetchType: 'all'`
   - Force le refetch même si la conversation n'est pas active

3. ✅ **ChatController.php** : Normalisation structure message pour SSE
   - S'assure que tous les champs nécessaires sont présents (sender_user_id, is_read, image_url, conversation_id)
   - Garantit la compatibilité avec la structure attendue par le frontend

4. ✅ **ChatController.php** : Émission SSE pour messages d'activité
   - Les messages d'activité émettent maintenant aussi des événements SSE
   - Correction précédente maintenue

---

## 🎯 RÉSULTAT FINAL

### ✅ CARTE VIVANTE
- **Invalidation** : Toutes les variantes de `['walk-status', 'map-data']` sont invalidées
- **Refetch** : Force le refetch même si la query n'est pas active (`refetchType: 'all'`)
- **Bounds** : Gère le cas où bounds n'est pas encore défini
- **Cache backend** : Invalidation `map_data:*` en plus de `walk_status:*`

### ✅ MESSAGES
- **Invalidation** : Toutes les variantes de `['messages']` sont invalidées
- **Refetch** : Force le refetch même si la conversation n'est pas active (`refetchType: 'all'`)
- **Décryptage** : Le message est décrypté avant l'envoi SSE
- **SSE** : Émission SSE pour les messages match ET activité
- **Structure** : Normalisation de la structure du message pour garantir la compatibilité

**Tous les fichiers passent le lint sans erreur.**

**Fin de l'audit - Toutes les corrections appliquées ✅**

