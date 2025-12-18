# Résumé — Abonnements, limites et paiement

Ce document résume le modèle freemium/premium tel qu’il est **implémenté** dans l’application.

Références détaillées :
- `docs/STRATEGIE_MONETISATION_FREEMIUM.md` (référence produit & technique)
- `docs/REGLES_LIMITATIONS_FREEMIUM.md` (tableau de limites + règles de proximité)

---

## Plans disponibles

- **Gratuit** : accès aux fonctionnalités essentielles avec des limites sur certaines actions.
- **Premium** : confort et capacités étendues (actions illimitées, filtres avancés, “Qui m’a liké ?”, etc.).
- **Éleveur** : limites relevées (multi-profils, médias, activités, rayon).

---

## Paiement (Stripe)

Le backend expose une intégration Stripe basée sur **Payment Links** (sans SDK Stripe côté serveur).

Points clés :
- Les données bancaires ne sont pas stockées dans la base applicative.
- Les URLs de paiement sont configurées via variables d’environnement.
- Les webhooks Stripe mettent à jour l’état de l’abonnement côté base de données.

---

## Conformité & transparence

À documenter et maintenir côté produit :
- prix TTC, modalités d’annulation, politique de remboursement (si applicable)
- CGU / confidentialité / mentions / conditions de vente (si paiement activé)

