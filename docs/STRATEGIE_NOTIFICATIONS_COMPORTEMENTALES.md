# Stratégie de Notifications Comportementales - CaniMeet

## Principes Fondamentaux

### Psychologie appliquée
1. **Timing contextuel** : Notifier au moment où l'action est naturelle (avant la balade habituelle)
2. **Valeur immédiate** : Chaque notification doit apporter une information utile
3. **Non-intrusivité** : Maximum 1-2 notifications/jour, jamais marketing
4. **Déclencheurs naturels** : Basés sur les habitudes réelles (heures de balade, localisation)
5. **FOMO contrôlé** : Créer de l'envie sans pression ("X personnes sont dispo" vs "Rejoignez maintenant !")

---

## NOTIFICATIONS AVANT LA BALADE

### 1. Rappel balade prévue (15 min avant)
**Condition** : 
- Statut `planned` avec `planned_walk_time` dans les 15 prochaines minutes
- Pas de notification envoyée aujourd'hui pour cette balade
- Utilisateur actif dans les 7 derniers jours

**Message** :
```
⏰ Votre balade avec {pet_name} commence dans 15 minutes
📍 {planned_location_name || "Lieu prévu"}
```

**Fréquence** : 1x par balade planifiée (15 min avant uniquement)

**Justification** : Timing optimal (assez tôt pour préparer, assez tard pour ne pas oublier)

---

### 2. Opportunité spontanée (si dispo + autres en balade)
**Condition** :
- Statut `available_today` ou `offline`
- Au moins 2 personnes en balade dans un rayon de 3km
- Heure entre 7h-9h ou 17h-20h (heures de balade typiques)
- Pas de notification "opportunité" envoyée aujourd'hui
- Dernière balade il y a plus de 12h (évite spam si vient de finir)

**Message** :
```
🚶 {count} personne{plural} {sont|est} en balade près de chez vous
💡 C'est le bon moment pour sortir {pet_name} ?
```

**Fréquence** : Maximum 1x/jour, uniquement aux heures de pointe

**Justification** : Crée une opportunité spontanée sans pression, basée sur l'activité réelle

---

### 3. Rappel habitude (si inactif depuis 2 jours)
**Condition** :
- Aucune balade enregistrée dans les 48 dernières heures
- Utilisateur actif dans les 30 derniers jours
- Heure entre 8h-9h ou 18h-19h (heures de balade typiques)
- Pas de notification "habitude" envoyée cette semaine

**Message** :
```
🐾 {pet_name} a besoin de sortir ?
Il y a {count} personne{plural} disponible{plural} aujourd'hui
```

**Fréquence** : Maximum 2x/semaine, uniquement si vraiment inactif

**Justification** : Réactive une habitude sans culpabiliser, avec valeur sociale

---

## NOTIFICATIONS PENDANT LA BALADE

### 4. Proximité en temps réel (pendant la balade)
**Condition** :
- Statut `walking_now` depuis au moins 5 minutes
- Nouvelle personne en balade détectée dans un rayon de 500m
- Pas de notification "proximité" envoyée pour cette balade
- Position GPS valide

**Message** :
```
👋 {pet_name} est à {distance}m de {other_pet_name}
💬 {owner_name} est aussi en balade
```

**Fréquence** : Maximum 1x par balade, uniquement si vraiment proche (<500m)

**Justification** : Crée des opportunités de rencontre spontanée pendant la balade

---

### 5. Rappel durée (si balade longue)
**Condition** :
- Statut `walking_now` depuis plus de 45 minutes
- Pas de notification "durée" envoyée pour cette balade
- Utilisateur actif (pas de balade abandonnée)

**Message** :
```
⏱️ {pet_name} est en balade depuis {duration} minutes
💡 Tout se passe bien ?
```

**Fréquence** : 1x par balade si >45min

**Justification** : Rappel discret pour terminer la balade et donner un feedback

---

## NOTIFICATIONS APRÈS LA BALADE

### 6. Feedback immédiat (2-5 min après fin)
**Condition** :
- Balade terminée il y a 2-5 minutes
- Pas de feedback soumis
- Pas de notification "feedback" envoyée pour cette balade

**Message** :
```
🐾 Comment s'est passée la balade de {pet_name} ?
👍 Bien | 😊 Super | 🐾 Rencontre faite
```

**Fréquence** : 1x par balade terminée (fenêtre de 2-5 min)

**Justification** : Timing optimal (assez tôt pour se souvenir, assez tard pour ne pas interrompre)

---

### 7. Feedback différé (si pas répondu après 30 min)
**Condition** :
- Balade terminée il y a 30-60 minutes
- Pas de feedback soumis
- Pas de notification "feedback différé" envoyée pour cette balade

**Message** :
```
📊 Partagez votre expérience avec {pet_name}
Cela aide la communauté à mieux se rencontrer
```

**Fréquence** : 1x par balade si pas de feedback après 30 min

**Justification** : Deuxième chance avec argument social (aide la communauté)

---

### 8. Statistiques hebdomadaires (dimanche soir)
**Condition** :
- Dimanche entre 19h-21h
- Au moins 3 balades cette semaine
- Pas de notification "stats" envoyée cette semaine

**Message** :
```
📊 Semaine de {pet_name} : {total_walks} balades, {meetings} rencontres
🎉 Continuez comme ça !
```

**Fréquence** : 1x/semaine (dimanche soir)

**Justification** : Renforce les habitudes positives avec feedback positif

---

## RÈGLES DE PRIORISATION

### Ordre de priorité (si plusieurs conditions remplies) :
1. **Feedback immédiat** (2-5 min après balade) - Priorité absolue
2. **Rappel balade prévue** (15 min avant) - Priorité haute
3. **Proximité temps réel** (pendant balade) - Priorité haute
4. **Opportunité spontanée** - Priorité moyenne
5. **Feedback différé** - Priorité moyenne
6. **Rappel durée** - Priorité basse
7. **Rappel habitude** - Priorité basse
8. **Statistiques hebdo** - Priorité basse

### Limites globales :
- **Maximum 2 notifications/jour** (hors feedback immédiat)
- **Feedback immédiat** : toujours envoyé (ne compte pas dans la limite)
- **Cooldown** : 4h minimum entre 2 notifications du même type
- **Heures silencieuses** : Pas de notifications entre 22h-7h

---

## IMPLÉMENTATION TECHNIQUE

### Types de notifications
- `walk_reminder_15min` : Rappel 15 min avant
- `walk_opportunity_nearby` : Opportunité spontanée
- `walk_habit_reminder` : Rappel habitude
- `walk_proximity_realtime` : Proximité pendant balade
- `walk_duration_reminder` : Rappel durée
- `walk_feedback_immediate` : Feedback immédiat (2-5 min)
- `walk_feedback_delayed` : Feedback différé (30-60 min)
- `walk_stats_weekly` : Statistiques hebdomadaires

### Conditions de déclenchement
Chaque notification vérifie :
1. Conditions métier (statut, timing, localisation)
2. Limites globales (max 2/jour, heures silencieuses)
3. Cooldown par type (4h minimum)
4. Historique utilisateur (dernière notification du type)

---

## MÉTRIQUES DE SUCCÈS

- **Taux d'ouverture** : Objectif >40%
- **Taux d'action** : Objectif >20% (clic → action)
- **Taux de désabonnement** : Objectif <2%
- **Rétention J7** : Objectif +30% vs sans notifications
- **Fréquence d'usage** : Objectif +50% (jours actifs/semaine)

---

## ÉVOLUTIONS FUTURES

### Personnalisation
- Apprendre les heures de balade préférées de l'utilisateur
- Adapter les notifications aux habitudes individuelles
- Réduire progressivement si l'utilisateur est très actif

### A/B Testing
- Tester différents messages pour chaque type
- Tester différents timings (10 min vs 15 min avant)
- Tester différents tons (formel vs décontracté)

### Machine Learning
- Prédire les meilleurs moments pour notifier
- Adapter la fréquence selon l'engagement
- Détecter les patterns de balade pour optimiser les notifications

