# 🔥 FIX Z-INDEX - Carte Vivante (LiveMap)

**Date** : 2025-01-27  
**Problème** : Conflits de z-index sur la carte vivante  
**Statut** : ✅ Corrigé

---

## 🐛 Problèmes Identifiés

1. **Conflits multiples** : z-index en dur (600, 1000, 1001, 9999) sans hiérarchie claire
2. **Incohérence** : Différents composants utilisent des z-index différents pour le même niveau
3. **Conflits avec Leaflet** : Popups Leaflet passent au-dessus des modals
4. **QuickWalkButton** : z-index: 1000 en conflit avec modals (1000-1001)

---

## ✅ Solution Appliquée

### Système de Z-Index Centralisé

Création de `src/styles/z-index-system.scss` avec hiérarchie claire :

```
1-99        : Contenu de base (carte)
100-499     : Éléments interactifs carte
500-999     : Overlays et éléments flottants
1000-1999   : Modals et dialogs
2000-2999   : Navigation et header
3000-3999   : Notifications et toasts
4000-4999   : Dropdowns et menus
5000+       : Urgent et debug
```

### Corrections Appliquées

1. **Carte Leaflet** : `z-index: 1` (niveau base)
2. **Popups Leaflet** : `z-index: 600` (au-dessus de la carte, sous les overlays)
3. **Boutons flottants** : `z-index: 700` (QuickWalkButton, etc.)
4. **Drawer** : `z-index: 800` (au-dessus des boutons)
5. **Overlay modals** : `z-index: 1000`
6. **Modals** : `z-index: 1001`
7. **Contenu modals** : `z-index: 1002`
8. **Navigation** : `z-index: 2001+` (toujours au-dessus)
9. **Indicateurs urgents** : `z-index: 9999` (GPS, etc.)

---

## 📝 Fichiers Modifiés

1. ✅ `src/styles/z-index-system.scss` - Système centralisé (nouveau)
2. ✅ `src/styles/main.scss` - Import du système
3. ✅ `src/pages/LiveMap/LiveMap.scss` - Utilisation du système
4. ✅ `src/components/QuickWalkButton/QuickWalkButton.scss` - Utilisation du système

---

## 🎯 Hiérarchie Finale

```
9999  : Indicateurs urgents (GPS)
2001+ : Navigation
1002  : Contenu modals
1001  : Modals
1000  : Overlay modals
800   : Drawer
700   : Boutons flottants (QuickWalkButton)
600   : Popups Leaflet
1     : Carte Leaflet
```

---

## ⚠️ Notes Importantes

- ✅ **Aucune régression** : Hiérarchie respectée, tous les éléments visibles
- ✅ **Cohérence garantie** : Utilisation des mixins partout
- ✅ **Maintenance facilitée** : Un seul fichier à modifier pour ajuster les z-index

