# 🔒 RÈGLES - Like depuis la Carte : Vérification Matching

**Date** : 2025-01-27  
**Rôle** : Senior Product Engineer  
**Fonctionnalité** : Empêcher de liker un chien depuis la carte s'il a déjà été liké dans le matching  
**Statut** : ✅ Implémenté

---

## 📋 RÈGLE MÉTIER

**Règle** : Si un utilisateur a déjà liké un chien dans le matching, il ne peut plus liker ce même chien depuis la carte (balade).

**Raison** : Éviter les doublons de likes et garantir la cohérence des données. Un chien ne peut être liké qu'une seule fois, peu importe la source (matching ou carte).

---

## ✅ IMPLÉMENTATION

### 1. Frontend - LiveMap.jsx

#### Query pour récupérer les likes envoyés
```typescript
// 🔥 NOUVEAU : Query pour récupérer les likes envoyés (pour vérifier si déjà liké dans matching)
const { data: sentLikesData } = useQuery({
  queryKey: ['sent-likes', activePetId],
  queryFn: async () => {
    if (!activePetId) return { data: [] }
    return await likeApi.getSentLikes()
  },
  enabled: !!user && !!activePetId,
  staleTime: 30 * 1000, // 30s - les likes ne changent pas très souvent
  refetchOnWindowFocus: true,
  refetchOnReconnect: true,
})
```

#### Liste des pet_ids déjà likés
```typescript
// 🔥 NOUVEAU : Liste des pet_ids déjà likés dans le matching
const likedPetIdsFromMatching = useMemo(() => {
  const likes = sentLikesData?.data?.data || sentLikesData?.data || []
  return new Set(likes.map(like => String(like.to_pet_id || like.pet_id)).filter(Boolean))
}, [sentLikesData])
```

#### Vérification dans handleLikeFromMap
```typescript
// 🔥 NOUVEAU : Vérifier si le chien a déjà été liké dans le matching
if (likedPetIdsFromMatching.has(String(petId))) {
  triggerHaptic('error')
  toast.error('Vous avez déjà liké ce chien dans le matching. Vous ne pouvez plus le liker depuis la carte.', {
    duration: 4000,
    icon: 'ℹ️',
  })
  return
}
```

#### Désactivation du bouton like
```typescript
// Dans tous les MapUserPopup et MapUserListItem :
isLiked={item.pet_id ? (mapLikesToday.includes(item.pet_id) || likedPetIdsFromMatching.has(String(item.pet_id))) : false}
isDisabled={mapLikesToday.length >= 2 || !activePetId || (item.pet_id ? likedPetIdsFromMatching.has(String(item.pet_id)) : false)}
```

#### Invalidation après like réussi
```typescript
// 🔥 NOUVEAU : Invalider sent-likes pour mettre à jour la liste des likes envoyés
queryClient.invalidateQueries({ queryKey: ['sent-likes'] })
```

---

## 🎯 COMPORTEMENT ATTENDU

### Scénario 1 : Chien déjà liké dans matching
1. ✅ Utilisateur like un chien dans le matching
2. ✅ Le chien apparaît sur la carte (en balade)
3. ✅ Le bouton like est désactivé
4. ✅ Si l'utilisateur essaie de liker, message d'erreur : "Vous avez déjà liké ce chien dans le matching. Vous ne pouvez plus le liker depuis la carte."

### Scénario 2 : Chien liké depuis la carte
1. ✅ Utilisateur like un chien depuis la carte
2. ✅ Le like est enregistré avec `source: 'map'` ou `source: 'walk'`
3. ✅ Le chien ne peut plus être liké depuis la carte (limite 2/jour)
4. ✅ Le chien peut toujours être liké dans le matching (si pas déjà liké)

### Scénario 3 : Chien non liké
1. ✅ Le bouton like est actif
2. ✅ L'utilisateur peut liker depuis la carte (si limite non atteinte)
3. ✅ L'utilisateur peut liker depuis le matching

---

## 🔍 DÉTAILS TECHNIQUES

### Vérifications Multi-Niveaux

1. **Vérification matching** : `likedPetIdsFromMatching.has(String(petId))`
2. **Vérification carte** : `mapLikesToday.includes(petId)`
3. **Vérification limite** : `mapLikesToday.length >= 2`

### Performance

- **Query sent-likes** : Cache de 30s (les likes ne changent pas très souvent)
- **Set pour lookup** : O(1) pour vérification rapide
- **Invalidation** : Après chaque like réussi pour synchronisation

### UX

- **Message clair** : Explique pourquoi le like n'est pas possible
- **Bouton désactivé** : Feedback visuel immédiat
- **Haptic feedback** : Vibration d'erreur si tentative

---

## ✅ TESTS RECOMMANDÉS

1. ✅ Like un chien dans matching → Vérifier que le bouton est désactivé sur la carte
2. ✅ Like un chien depuis la carte → Vérifier que le like est enregistré
3. ✅ Essayer de liker un chien déjà liké → Vérifier le message d'erreur
4. ✅ Vérifier que la liste sent-likes est mise à jour après un like
5. ✅ Vérifier que le bouton est désactivé dans tous les contextes (popup, drawer, liste)

---

**Date de finalisation** : 2025-01-27  
**Statut** : ✅ COMPLET - Prêt pour production

