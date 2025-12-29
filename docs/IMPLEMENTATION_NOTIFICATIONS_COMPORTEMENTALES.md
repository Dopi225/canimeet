# Implémentation Notifications Comportementales

## ✅ Ce qui a été implémenté

### Service de notifications comportementales
Le service `RetentionNotificationService` a été enrichi avec 8 types de notifications basées sur la psychologie comportementale :

#### AVANT LA BALADE
1. **`walk_reminder_15min`** : Rappel 15 min avant balade prévue
2. **`walk_opportunity_nearby`** : Opportunité spontanée (heures de pointe, personnes en balade)
3. **`walk_habit_reminder`** : Rappel habitude si inactif 48h+ (heures typiques)

#### PENDANT LA BALADE
4. **`walk_proximity_realtime`** : Proximité temps réel (<500m pendant balade)
5. **`walk_duration_reminder`** : Rappel durée si balade >45min

#### APRÈS LA BALADE
6. **`walk_feedback_immediate`** : Feedback immédiat (2-5 min après fin)
7. **`walk_feedback_delayed`** : Feedback différé (30-60 min si pas répondu)

#### HEBDOMADAIRE
8. **`walk_stats_weekly`** : Statistiques dimanche soir (19h-21h)

### Système de limites et priorités

#### Limites globales
- **Maximum 2 notifications/jour** (hors feedback immédiat)
- **Heures silencieuses** : 22h-7h (aucune notification)
- **Cooldown** : 4h minimum entre 2 notifications du même type
- **Feedback immédiat** : Toujours envoyé (ne compte pas dans la limite)

#### Priorités
1. Feedback immédiat (2-5 min) - Priorité absolue
2. Rappel balade prévue (15 min avant) - Priorité haute
3. Proximité temps réel - Priorité haute
4. Opportunité spontanée - Priorité moyenne
5. Feedback différé - Priorité moyenne
6. Rappel durée - Priorité basse
7. Rappel habitude - Priorité basse
8. Statistiques hebdo - Priorité basse

### Méthode `canSendNotification()`
Vérifie automatiquement :
- Limite quotidienne (max 2/jour)
- Heures silencieuses
- Cooldown par type (4h)
- Historique utilisateur

## 📋 Messages exacts

### AVANT
- **Rappel 15min** : "⏰ Votre balade avec {pet_name} commence dans 15 minutes" + "📍 {lieu}"
- **Opportunité** : "🚶 {count} personne{plural} {sont|est} en balade près de chez vous" + "💡 C'est le bon moment pour sortir {pet_name} ?"
- **Habitude** : "🐾 {pet_name} a besoin de sortir ?" + "Il y a {count} personne{plural} disponible{plural} aujourd'hui"

### PENDANT
- **Proximité** : "👋 {pet_name} est à {distance}m de {other_pet_name}" + "💬 {owner_name} est aussi en balade"
- **Durée** : "⏱️ {pet_name} est en balade depuis {duration} minutes" + "💡 Tout se passe bien ?"

### APRÈS
- **Feedback immédiat** : "🐾 Comment s'est passée la balade de {pet_name} ?" + "👍 Bien | 😊 Super | 🐾 Rencontre faite"
- **Feedback différé** : "📊 Partagez votre expérience avec {pet_name}" + "Cela aide la communauté à mieux se rencontrer"

### HEBDOMADAIRE
- **Stats** : "📊 Semaine de {pet_name} : {total_walks} balades, {meetings} rencontres" + "🎉 Continuez comme ça !"

## 🔧 Configuration

### Worker cron
Exécuter toutes les 5 minutes :
```bash
*/5 * * * * php /path/to/backend/workers/retention_notifications_worker.php
```

### Fréquences recommandées
- **Feedback immédiat** : Toutes les 2-3 minutes (fenêtre 2-5 min)
- **Rappel 15min** : Toutes les 5 minutes (fenêtre 15 min)
- **Proximité temps réel** : Toutes les 5 minutes
- **Autres** : Toutes les 5 minutes (conditions limitent l'envoi)

## 📊 Métriques à suivre

- **Taux d'ouverture** : Objectif >40%
- **Taux d'action** : Objectif >20% (clic → action)
- **Taux de désabonnement** : Objectif <2%
- **Distribution par type** : Équilibrer les 8 types
- **Heures d'envoi** : Vérifier que les heures silencieuses sont respectées

## 💡 Justifications Comportementales

### Timing contextuel
- **15 min avant** : Assez tôt pour préparer, assez tard pour ne pas oublier
- **2-5 min après** : Mémoire fraîche, action naturelle
- **Heures typiques** : 7h-9h et 17h-20h basées sur habitudes réelles

### Valeur immédiate
- Chaque notification apporte une information utile
- Pas de notifications "vides" ou marketing
- Toujours un contexte (lieu, temps, statut)

### Non-intrusivité
- Maximum 2/jour (hors feedback immédiat)
- Heures silencieuses respectées
- Cooldown pour éviter spam

### FOMO contrôlé
- "X personnes sont dispo" vs "Rejoignez maintenant !"
- Opportunités sans pression
- Feedback positif (stats hebdo)

