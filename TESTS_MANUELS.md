# Guide de Tests Manuels - Corrections MattingMatch

## Instructions

Ce guide décrit les tests manuels à effectuer pour valider toutes les corrections appliquées.

## Prérequis

- Compte utilisateur de test
- Au moins 2 comptes pour tester les interactions
- Navigateur avec DevTools ouvert (onglet Network et Console)

---

## 1. Tests Activités

### Test 1.1 : Création d'Activité
**Objectif** : Vérifier que l'activité créée apparaît immédiatement avec tous les participants

**Steps** :
1. Aller sur `/activities`
2. Cliquer sur "Créer une activité"
3. Remplir le formulaire (titre, date, localisation, etc.)
4. Sélectionner un animal
5. Cliquer sur "Créer l'activité"

**Résultat attendu** :
- ✅ Toast de succès "Activité créée"
- ✅ Redirection vers `/activities`
- ✅ L'activité apparaît immédiatement dans la liste
- ✅ L'activité affiche "1 participant" (le créateur)
- ✅ Pas de reload de page nécessaire

**Vérifications** :
- Ouvrir DevTools → Network
- Vérifier que la réponse de `POST /api/activities` contient :
  - `data.activity` (activité complète)
  - `data.participants` (tableau avec le créateur)
  - `data.participants_count` (1)
  - `data.isParticipating` (true)

---

### Test 1.2 : Modification d'Activité
**Objectif** : Vérifier que les modifications apparaissent immédiatement

**Steps** :
1. Aller sur une activité que vous avez créée
2. Cliquer sur "Modifier"
3. Modifier le titre
4. Cliquer sur "Modifier l'activité"

**Résultat attendu** :
- ✅ Toast de succès "Activité modifiée"
- ✅ Le titre est mis à jour immédiatement
- ✅ Pas de reload nécessaire

**Vérifications** :
- La réponse de `PUT /api/activities/{id}` contient l'activité complète avec participants

---

### Test 1.3 : Rejoindre une Activité
**Objectif** : Vérifier que le participant apparaît immédiatement

**Steps** :
1. Aller sur une activité créée par un autre utilisateur
2. Cliquer sur "Rejoindre"
3. Sélectionner un animal
4. Confirmer

**Résultat attendu** :
- ✅ Toast de succès "Participation enregistrée"
- ✅ Le bouton change immédiatement (de "Rejoindre" à "Quitter")
- ✅ Le nombre de participants s'incrémente immédiatement
- ✅ Votre nom apparaît dans la liste des participants
- ✅ Pas de reload nécessaire

**Vérifications** :
- La réponse de `POST /api/activities/{id}/join` contient :
  - `data.activity` (activité complète)
  - `data.participants` (tableau avec tous les participants)
  - `data.conversation_id` (si créé)

---

### Test 1.4 : Quitter une Activité
**Objectif** : Vérifier que le participant disparaît immédiatement

**Steps** :
1. Sur une activité où vous êtes participant
2. Cliquer sur "Quitter"

**Résultat attendu** :
- ✅ Toast de succès "Participation annulée"
- ✅ Le bouton change immédiatement (de "Quitter" à "Rejoindre")
- ✅ Le nombre de participants décrémente immédiatement
- ✅ Votre nom disparaît de la liste des participants
- ✅ Pas de reload nécessaire

---

## 2. Tests Upload/Suppression d'Images

### Test 2.1 : Upload Image Pet
**Objectif** : Vérifier l'apparition immédiate de l'image

**Steps** :
1. Aller sur `/pets/{id}` (un de vos pets)
2. Cliquer sur "Ajouter des images"
3. Sélectionner une image
4. Cliquer sur "Uploader"

**Résultat attendu** :
- ✅ L'image apparaît immédiatement dans la galerie (sans attendre la réponse serveur)
- ✅ Après succès, l'image persiste
- ✅ Pas de reload nécessaire

**Vérifications** :
- DevTools → Network : Vérifier que l'image est uploadée
- Si erreur : L'image disparaît (rollback)

---

### Test 2.2 : Suppression Image Pet
**Objectif** : Vérifier la disparition immédiate de l'image

**Steps** :
1. Sur un pet avec plusieurs images
2. Cliquer sur "Supprimer" sur une image

**Résultat attendu** :
- ✅ L'image disparaît immédiatement
- ✅ Si c'était l'image principale, la première image restante devient principale
- ✅ Pas de reload nécessaire

---

### Test 2.3 : Upload Photo de Profil
**Objectif** : Vérifier la mise à jour immédiate

**Steps** :
1. Aller sur `/profile`
2. Cliquer sur "Changer la photo"
3. Sélectionner une image

**Résultat attendu** :
- ✅ La photo se met à jour immédiatement (preview)
- ✅ Après succès, la photo persiste
- ✅ Pas de reload nécessaire

---

## 3. Tests Changement de Mot de Passe

### Test 3.1 : Erreur - Mauvais Mot de Passe Actuel
**Objectif** : Vérifier le message d'erreur clair

**Steps** :
1. Aller sur `/settings`
2. Cliquer sur "Modifier mon mot de passe"
3. Entrer un mauvais mot de passe actuel
4. Entrer un nouveau mot de passe
5. Confirmer

**Résultat attendu** :
- ✅ Toast d'erreur : "Mot de passe actuel incorrect"
- ✅ Le formulaire reste ouvert
- ✅ Les champs ne sont pas vidés

---

### Test 3.2 : Succès - Changement de Mot de Passe
**Objectif** : Vérifier le changement et la mise à jour

**Steps** :
1. Entrer le bon mot de passe actuel
2. Entrer un nouveau mot de passe (min 6 caractères)
3. Confirmer le nouveau mot de passe
4. Cliquer sur "Modifier le mot de passe"

**Résultat attendu** :
- ✅ Toast de succès "Mot de passe modifié avec succès"
- ✅ Le formulaire se ferme
- ✅ Les champs sont vidés
- ✅ Le profil se met à jour (invalidation des queries)

**Vérification** :
- Se déconnecter et se reconnecter avec le nouveau mot de passe
- Vérifier que ça fonctionne

---

## 4. Tests Matching

### Test 4.1 : Like sans Reload
**Objectif** : Vérifier qu'il n'y a pas de reload au like

**Steps** :
1. Aller sur `/matching`
2. Observer l'URL dans la barre d'adresse
3. Liker un profil (swipe droite ou bouton)

**Résultat attendu** :
- ✅ Le profil suivant apparaît immédiatement (< 0.5s)
- ✅ L'URL ne change PAS (pas de reload)
- ✅ Pas de rechargement de la page
- ✅ Le profil liké ne réapparaît pas

**Vérifications** :
- DevTools → Network : Vérifier qu'il n'y a qu'une requête `POST /api/likes`
- DevTools → Console : Vérifier qu'il n'y a pas de `window.location.reload()`

---

### Test 4.2 : Pass sans Reload
**Objectif** : Vérifier qu'il n'y a pas de reload au pass

**Steps** :
1. Passer un profil (swipe gauche ou bouton)

**Résultat attendu** :
- ✅ Le profil suivant apparaît immédiatement
- ✅ Pas de reload
- ✅ Le profil passé ne réapparaît pas

---

### Test 4.3 : Pas de Profils Déjà Swipés
**Objectif** : Vérifier que les profils swipés ne réapparaissent pas après reload

**Steps** :
1. Liker 3-4 profils
2. Recharger la page (F5)
3. Observer les profils affichés

**Résultat attendu** :
- ✅ Les profils likés ne réapparaissent PAS
- ✅ Seuls les nouveaux profils sont affichés

**Vérification** :
- DevTools → Network : Vérifier que `GET /api/matches/potential` ne retourne pas les profils déjà swipés

---

## 5. Tests Modération

### Test 5.1 : Rappel de Modération - Persistance
**Objectif** : Vérifier que les rappels désactivés persistent après reload

**Steps** :
1. Aller sur `/activities/new`
2. Remplir le formulaire
3. Si un rappel de modération apparaît, cliquer sur "Ne plus afficher"
4. Recharger la page (F5)
5. Créer une nouvelle activité

**Résultat attendu** :
- ✅ Le rappel ne réapparaît PAS après reload
- ✅ Le rappel est désactivé de manière persistante

**Vérification** :
- DevTools → Application → Local Storage
- Vérifier la clé `moderationReminder_createActivity_disabled` = `"true"`

---

### Test 5.2 : Rappel Chat
**Objectif** : Vérifier la persistance des rappels de chat

**Steps** :
1. Aller sur `/chat/{id}` (une conversation)
2. Si un rappel apparaît, cliquer sur "Ne plus afficher"
3. Recharger la page
4. Revenir sur la conversation

**Résultat attendu** :
- ✅ Le rappel ne réapparaît PAS

---

## 6. Tests Onboarding

### Test 6.1 : Validation Profil Incomplet
**Objectif** : Vérifier le message informatif

**Steps** :
1. Créer un nouveau compte
2. Aller sur `/onboarding`
3. Passer toutes les étapes sans créer d'animal ni configurer la localisation
4. Arriver à la dernière étape
5. Cliquer sur "Terminer"

**Résultat attendu** :
- ✅ Toast informatif : "Pour utiliser pleinement MattingMatch, vous devez configurer : au moins un animal et une localisation"
- ✅ Redirection vers `/` (home)
- ✅ L'utilisateur peut continuer à explorer

---

### Test 6.2 : Validation Profil Complet
**Objectif** : Vérifier le message de succès

**Steps** :
1. Créer un animal
2. Configurer la localisation
3. Terminer l'onboarding

**Résultat attendu** :
- ✅ Toast de succès : "Profil validé ! Vous pouvez maintenant utiliser toutes les fonctionnalités."
- ✅ Redirection vers `/` (home)

---

## 7. Tests Error Handling

### Test 7.1 : Erreur Réseau avec Retry
**Objectif** : Vérifier le bouton de retry

**Steps** :
1. Ouvrir DevTools → Network
2. Mettre en mode "Offline"
3. Essayer de créer une activité
4. Remettre en ligne

**Résultat attendu** :
- ✅ Message d'erreur clair : "Vous êtes hors ligne..."
- ✅ Si applicable, bouton "Réessayer" dans le toast

---

### Test 7.2 : Erreur Serveur avec Message Clair
**Objectif** : Vérifier les messages d'erreur du serveur

**Steps** :
1. Essayer de créer une activité sans titre
2. Essayer de changer le mot de passe avec un mauvais mot de passe actuel

**Résultat attendu** :
- ✅ Messages d'erreur clairs et précis du serveur
- ✅ Pas de message générique "Oups, une erreur s'est produite"

---

## Checklist Complète

### Activités
- [ ] Création avec participants immédiats
- [ ] Modification immédiate
- [ ] Join avec participant immédiat
- [ ] Leave avec retrait immédiat

### Images
- [ ] Upload pet immédiat
- [ ] Suppression pet immédiate
- [ ] Upload profil immédiat

### Mot de Passe
- [ ] Erreur claire (mauvais mot de passe)
- [ ] Succès avec mise à jour

### Matching
- [ ] Like sans reload
- [ ] Pass sans reload
- [ ] Pas de profils déjà swipés après reload

### Modération
- [ ] Rappels persistent après reload
- [ ] Désactivation persistante

### Onboarding
- [ ] Message si profil incomplet
- [ ] Message si profil complet

### Error Handling
- [ ] Messages d'erreur clairs
- [ ] Retry si applicable

---

## Problèmes Connus / Limitations

### Service Worker
- Si le service worker est déjà installé, il faut le mettre à jour :
  1. DevTools → Application → Service Workers
  2. Cliquer sur "Unregister"
  3. Recharger la page

### Cache Navigateur
- Si des problèmes persistent, vider le cache :
  1. DevTools → Application → Clear storage
  2. Cocher "Cache storage" et "Local storage"
  3. Cliquer sur "Clear site data"

---

## Rapport de Test

Après chaque test, noter :
- ✅ Succès
- ❌ Échec (avec description)
- ⚠️ Problème mineur (avec description)

**Exemple** :
```
Test 1.1 : Création d'Activité
✅ Succès - L'activité apparaît immédiatement avec participants
✅ Succès - Pas de reload nécessaire
```

---

## Support

En cas de problème :
1. Vérifier les logs backend : `backend/logs/`
2. Vérifier la console navigateur
3. Vérifier les erreurs réseau dans DevTools
4. Consulter `DOCUMENTATION_CORRECTIONS.md` pour les détails techniques

