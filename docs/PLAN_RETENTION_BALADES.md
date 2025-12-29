# Plan d'Amélioration Rétention - Application Réflexe Balades

## Analyse des Points de Friction Actuels

### Problèmes identifiés :
1. **Home passive** : Simple hub de navigation, pas orientée action
2. **Pas de statut temps réel** : Impossible de savoir qui est en balade maintenant
3. **Planification lourde** : Créer une activité prend trop de temps
4. **Pas de feedback post-balade** : Aucune continuité après la balade
5. **Carte statique** : Pas de visualisation temps réel des utilisateurs
6. **Pas de déclencheurs** : Aucune notification pour inciter au retour

---

## Plan en 3 Phases

### 🚀 PHASE 1 : RAPIDE (Impact Immédiat - Semaine 1)

**Objectif** : Transformer l'app en réflexe quotidien avec actions concrètes

#### 1.1 Refonte Home orientée "balade imminente"
- **Justification** : La Home doit être le point d'entrée naturel AVANT la balade
- **Changements** :
  - Section "Ma balade aujourd'hui" en haut (si planifiée)
  - Section "Qui est dispo maintenant ?" (statuts temps réel)
  - Bouton CTA principal "Je pars en balade" (planification rapide)
  - Section "Balades à proximité" (rayon court, temps réel)
- **Impact** : Réduit la friction cognitive, centre sur l'action immédiate

#### 1.2 Système de statut de disponibilité
- **Justification** : Les utilisateurs doivent pouvoir indiquer leur disponibilité instantanément
- **Statuts** :
  - 🟢 **En balade maintenant** : Statut actif pendant la balade
  - 🟡 **Dispo aujourd'hui** : Disponible pour rejoindre une balade
  - 🔵 **Balade prévue** : Heure + lieu affichés
  - ⚪ **Hors ligne** : Par défaut après inactivité
- **Implémentation** :
  - Nouvelle table `walk_statuses` (user_id, pet_id, status, start_time, end_time, location)
  - API endpoints pour mettre à jour le statut
  - Affichage temps réel sur Home et carte
- **Impact** : Crée de l'instantanéité et de la proximité réelle

#### 1.3 Planification rapide de balade (<10 secondes)
- **Justification** : Réduire la friction pour créer une balade spontanée
- **Changements** :
  - Modal rapide avec 3 champs : Heure (défaut: maintenant+15min), Durée (défaut: 30min), Lieu (défaut: position actuelle)
  - Bouton "Je pars maintenant" (défaut: maintenant)
  - Bouton "Je pars dans 30min" (défaut: +30min)
  - Auto-géolocalisation si autorisée
- **Impact** : Permet de créer une balade en 2 clics

---

### 🎯 PHASE 2 : MOYEN TERME (Semaines 2-3)

#### 2.1 Carte vivante temps réel
- **Justification** : Visualiser qui est autour pendant la balade
- **Changements** :
  - Carte avec marqueurs temps réel des utilisateurs en balade
  - Filtre "En balade maintenant" uniquement
  - Rayon court par défaut (2-5km)
  - Mise à jour automatique toutes les 30 secondes
- **Impact** : Crée de l'instantanéité locale et des opportunités de rencontre

#### 2.2 Notifications de déclenchement
- **Justification** : Inciter au retour avec des déclencheurs contextuels
- **Types** :
  - "X personnes sont en balade près de chez vous" (si dispo)
  - "Votre balade prévue commence dans 15min"
  - "Y a-t-il eu une rencontre ? Partagez votre expérience" (après balade)
- **Impact** : Crée des moments de retour naturels

#### 2.3 Feedback post-balade simple
- **Justification** : Créer une continuité sociale après la balade
- **Changements** :
  - Modal simple après fin de balade : "Comment s'est passée votre balade ?"
  - Options rapides : 👍 Bien, 😊 Super, 🐾 Rencontre faite
  - Optionnel : Photo + message court
- **Impact** : Ferme la boucle et crée de l'engagement

---

### 🏗️ PHASE 3 : STRUCTURANT (Semaines 4+)

#### 3.1 Optimisations backend temps réel
- WebSockets ou SSE pour mises à jour instantanées
- Cache optimisé pour requêtes fréquentes
- Indexation DB pour requêtes géolocalisées rapides

#### 3.2 Historique et continuité
- Page "Mes balades" avec historique
- Statistiques simples (nombre de balades, rencontres)
- Suggestions basées sur l'historique

#### 3.3 Boucle complète AVANT/PENDANT/APRÈS
- Intégration complète des 3 moments dans le flow
- Notifications contextuelles à chaque étape
- Expérience fluide et naturelle

---

## Métriques de Succès

- **Rétention J7** : +50% (objectif)
- **Fréquence d'ouverture** : 3-5x par semaine (objectif)
- **Taux de création de balade** : +100% (objectif)
- **Temps moyen de planification** : <10 secondes (objectif)

---

## Contraintes Respectées

✅ Pas de refonte complète - améliorations incrémentales
✅ Respect de l'existant (DB, auth, infra)
✅ Mobile-first
✅ Code clair et maintenable
✅ Priorité à l'impact utilisateur

