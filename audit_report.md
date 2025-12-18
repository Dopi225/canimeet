# Rapport technique — Matching, performance et maintenabilité

Ce rapport synthétise des points techniques observables dans le dépôt (backend PHP/MySQL, frontend React) et les zones clés à surveiller en exploitation. Il n’introduit pas de promesses produit ; il documente ce qui est présent et configurable.

---

## Points structurants

- **Matching** : calcul d’un score de compatibilité, intégration de la proximité (distance Haversine), et règles de tri adaptées au plan (gratuit/premium).
- **Réactivité** : cache côté backend pour les suggestions, et endpoint de prefetch côté API pour lisser la latence perçue.
- **Moteur vectoriel (optionnel)** : chemin alternatif avec fallback automatique vers le matching heuristique en cas d’indisponibilité.
- **Abonnements** : plans et limites gérés côté backend (`SubscriptionService`), intégration Stripe via Payment Links (`PaymentService`).

---

## Matching : règles notables

- **Proximité** :
  - Pour le plan gratuit, les profils à moins de 30 km ne sont pas affichés “en standard”.
  - Un profil proche peut apparaître ponctuellement comme aperçu (flag `is_nearby_teaser` + métadonnée `has_nearby_teaser`).
  - Pour Premium/Éleveur, la proximité est accessible dans le rayon autorisé.
- **Exclusions** : les profils déjà “likés” positivement sont exclus du pool.
- **Tri** : bucket de proximité (ville, <30 km, etc.), puis score, puis distance.

Référence code : `backend/services/MatchingService.php`.

---

## Paiement & abonnements (Stripe)

- **Payment Links** : URLs configurées via variables d’environnement.
- **Webhooks** : mise à jour de l’abonnement et création de factures (si événements correspondants).
- **Sans SDK Stripe côté serveur** : la signature n’est pas vérifiée par le code (point à considérer en termes de durcissement).

Références :
- `backend/services/PaymentService.php`
- `backend/controllers/SubscriptionController.php`
- `backend/routes/subscription.php`

---

## Points de contrôle en exploitation

- **Logs** : vérifier que les erreurs côté webhook/paiement sont journalisées et exploitables.
- **Cache** : s’assurer que les invalidations (abonnement, matching) correspondent aux parcours principaux.
- **Données géographiques** : vérifier la présence de lat/lng et la cohérence des distances affichées.
- **Sécurité** : CORS, secrets JWT, sécurisation des uploads, et exposition minimale des données dans les réponses.


