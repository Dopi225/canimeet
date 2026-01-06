# 🎯 Changements à Implémenter - Vision Produit CaniMeet

**Date** : 2025-01-27  
**Objectif** : Aligner l'application avec la vision produit sans rien casser

---

## ✅ Déjà Conforme

1. ✅ **Route / = Carte Vivante** : Déjà implémenté
2. ✅ **GPS Non Bloquant** : Déjà implémenté (QuickWalkButton, LiveMap, StartWalk)
3. ✅ **Optimistic Updates** : Déjà implémenté
4. ✅ **Géolocalisation Floutée** : Déjà implémenté (DensityZones)

---

## 🔄 Changements Prioritaires

### 1. Onboarding Ultra-Court (≤2 minutes)
**Fichier** : `src/pages/Onboarding/Onboarding.jsx`

**Action** : Réduire de 9 étapes à 5 étapes essentielles
- ✅ Garder : Intro, Sécurité (scroll obligatoire)
- ✅ Garder : Animal, Localisation
- ❌ Supprimer : PWA install (optionnel, peut être fait plus tard)
- ❌ Supprimer : Préférences (peut être fait après)
- ❌ Supprimer : Activités, Matching, Chat (trop tôt)
- ❌ Supprimer : Features (trop long)
- ✅ Ajouter : Première action guidée (choix entre carte/activité/matching)

**Nouvelles étapes** :
1. Intro (10s) - "Rencontrez d'autres propriétaires pendant vos balades"
2. Sécurité (20s avec scroll) - Règles avec scroll obligatoire
3. Créer animal (30s) - "Ajoutez votre animal pour commencer"
4. Localisation (20s) - "Où promenez-vous votre animal ?" + "Votre position exacte n'est jamais partagée"
5. Première action (30s) - "Choisissez votre première action" (Voir carte / Créer activité / Découvrir profils)
6. Done (10s) - "Vous êtes prêt"

**Total** : ~2 minutes

### 2. Micro-Copy Conforme Vision
**Fichiers** : Tous les composants

**Changements** :
- Carte vide : "Pas encore en balade ? Démarrer une balade pour être visible"
- En balade : "Vous êtes en balade. Les autres propriétaires peuvent vous voir"
- Like depuis carte : "Liker depuis la carte signifie : 'Je suis là, tu es là, on se rencontre ?'"
- Match : "🎉 Match avec [Nom] ! Vous pouvez maintenant discuter"
- Suggestions message : Contextuelles selon match depuis carte vs matching

### 3. États Vides avec Guidance
**Fichiers** : `LiveMap.jsx`, `Matching.jsx`

**Changements** :
- Carte vide : Message + CTA "Créer une activité" / "Planifier une balade"
- Matching vide : "Pas encore de profils ? Créez une activité pour rencontrer d'autres propriétaires"

---

## ⚠️ Précautions

- **Backward compatible** : Les utilisateurs existants doivent pouvoir continuer
- **Progressive enhancement** : Améliorer sans supprimer les fonctionnalités
- **Tester isolément** : Chaque modification testée séparément

---

**Statut** : Prêt pour implémentation progressive

