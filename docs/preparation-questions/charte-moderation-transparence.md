# Charte modération et transparence — INWOOF

Synthèse lisible de la stratégie de modération pour communiquer en toute transparence auprès des utilisateurs, partenaires ou autorités.

---

## Principes

- **Sécurité et bienveillance** : INWOOF vise une communauté respectueuse. La modération permet de limiter les abus tout en évitant une censure excessive du langage courant.
- **Transparence** : les utilisateurs peuvent savoir comment nous traitons les contenus à risque (niveaux, exemples, recours).
- **Vie privée** : pour l’audit des violations, nous ne stockons pas le contenu des messages en clair, mais un **hash** et des métadonnées (décision, score, règles déclenchées).

---

## Niveaux de décision

La décision finale est prise **côté serveur** (`ModerationService`). Le client peut afficher une prévention douce (ex. rappel avant envoi) mais ne bloque pas à lui seul.

| Niveau | Signification | Effet côté utilisateur |
|--------|----------------|-------------------------|
| **ALLOW** | Contenu accepté | Message envoyé normalement |
| **WARN** | Contenu à la limite (ex. juron, insulte légère) | Message envoyé ; l’utilisateur peut recevoir une information non bloquante |
| **BLOCK** | Contenu interdit (menaces, haine, doxxing, illégal, spam sévère) | Message **non publié** ; raison lisible affichée |

---

## Exemples (à titre indicatif)

- **Autorisé ou avertissement** : jurons génériques non ciblés, langage familier.
- **Avertissement (WARN)** : insultes graves, insultes ciblées (tu/vous + insulte).
- **Blocage (BLOCK)** : menaces explicites, haine, doxxing, contenu illégal, spam répété (liens, répétitions).

La négation ou la citation (« il a dit… », « ne … pas ») peuvent réduire le score pour limiter les faux positifs.

---

## Ce que nous ne faisons pas

- Nous **ne stockons pas** le contenu des messages en clair pour la modération ; uniquement un hash et les métadonnées d’audit.
- Nous **ne bloquons pas** uniquement sur un juron isolé ; le blocage est réservé aux cas graves.
- Nous **n’utilisons pas** le contenu modéré à des fins publicitaires ou de revente.

---

## Signalement et blocage utilisateur

- Tout utilisateur peut **signaler** un profil ou un message. Les signalements sont traités par l’équipe (réponse sous 48–72 h en général).
- Tout utilisateur peut **bloquer** un autre utilisateur ; les échanges avec cette personne sont alors coupés.

---

## Où en savoir plus

- **Dans l’app** : page [Modération](/legal/moderation) (règles et procédure), page [Règles animales](/legal/animal-rules) (bonnes pratiques et responsabilité des utilisateurs).
- **Documentation technique** : `docs/MODERATION_STRATEGY_2026.md` (seuils, règles, audit).

Cette charte peut être reprise sur le site, dans la FAQ ou dans un document partenaire pour expliquer comment INWOOF assure un environnement sûr et transparent.
