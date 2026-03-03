# Audit lancement public — INWOOF

Document de synthèse pour aligner l’application avant lancement public (texte, config, légal, cohérence).

---

## 1. Nommage et marque

| Contexte | Statut | Action |
|----------|--------|--------|
| **UI / app** | OK | Tout est en **INWOOF** (landing, légal, onboarding, aide, footer, PWA, manifest, index.html). |
| **Backend config** | Corrigé | `config.php` : défauts passés de CaniMeet/canimeet.com à **INWOOF** / **noreply@inwoof.app** / **https://inwoof.app**. |
| **README / docs** | À décider | `README.md` et plusieurs `docs/*.md` parlent encore de **CaniMeet**. Pour un lancement public cohérent : soit tout passer en INWOOF dans la doc, soit ajouter en tête du README : « Projet aussi connu sous le nom INWOOF en production ». |
| **Fichiers racine** | Optionnel | `BILAN_*`, `PITCH_*`, `MEMOIRE_*` gardent CaniMeet (doc projet/école) ; pas d’impact sur l’app. |

---

## 2. Paiements et Premium

| Élément | Statut | Détail |
|---------|--------|--------|
| **UpgradeModal** | Corrigé | Utilise désormais `PAYMENTS_ENABLED` depuis `@/config/payments` ; libellé « 1 mois offert » (au lieu de 2). |
| **PricingTable, SubscriptionBanner, LimitError, PremiumFeatureLock, SubscriptionCard** | OK | Utilisent `@/config/payments` ; paiements activés. |
| **Page Features** | Corrigé | « 100% Gratuit / pas d’abonnement, jamais » remplacé par « L’essentiel gratuit » + Premium optionnel. |
| **Stripe** | À faire côté projet | Créer les 2 Payment Links (4,99 €/mois, 49,99 €/an + 1 mois offert), renseigner `.env` (URLs, Price IDs, Webhook Secret), configurer success/cancel et webhook (expand `customer` si besoin). |

---

## 3. Textes et copy

| Zone | Statut | Note |
|------|--------|------|
| **Landing** | OK | INWOOF, slogan, CTA, footer. |
| **Auth** | OK | Libellés et messages d’erreur en français. |
| **Légal (CGU, Confidentialité, Mentions, Modération, AnimalRules)** | OK | Rédaction INWOOF. |
| **Mentions légales** | À finaliser | Remplacer les formulations du type « (Les coordonnées complètes peuvent être mises à jour…) » et « (Les informations d’hébergement…) » par les **vraies coordonnées** et **hébergeur** avant mise en production. |
| **Contact** | OK | contact@inwoof.app, délai 48–72 h. |
| **Onboarding / tutoriel** | OK | Étapes PWA iOS/Android, INWOOF. |
| **Aide (SubscriptionGuide, SubscriptionFAQ, PaymentHelp)** | OK | INWOOF. |
| **Toasts « Souscription indisponible »** | Cohérent | Affichés uniquement si `PAYMENTS_ENABLED === false` ; avec la config actuelle (true), les CTA mènent au paiement ou à /subscription. |

---

## 4. Config et feature flags

| Variable | Rôle | Recommandation lancement public |
|----------|------|---------------------------------|
| **PAYMENTS_ENABLED** | Activer/désactiver Stripe côté front | `true` (déjà dans `src/config/payments.js`). |
| **VITE_PHASE_1** / **PHASE_1** (backend) | Mode « phase 1 » (ex. expérience locale, limites) | Décider selon stratégie : souvent `false` pour une découverte large. À définir au build (front) et dans `.env` (backend). |
| **VITE_API_URL** | URL de l’API si domaine dédié | En prod : définir au build si API sur un sous-domaine (ex. api.inwoof.app). Sinon laisser vide (appels relatifs `/api`). |
| **VITE_SENTRY_DSN** | Erreurs front | Recommandé en prod. |
| **Backend .env** | DB, JWT, Stripe, email, FRONTEND_URL | Toutes les clés sensibles et URLs réelles (FRONTEND_URL, EMAIL_FROM, etc.). |

---

## 5. SEO et partage

| Élément | Statut |
|---------|--------|
| **index.html** | Title, description, keywords, og:title, og:description, twitter:card, theme-color, apple-mobile-web-app-title = INWOOF. |
| **og:image / twitter:image** | Absents dans `index.html`. Recommandation : ajouter une image de partage par défaut (ex. `/og-default.png` 1200×630) et les balises correspondantes. |
| **manifest.json** | name, short_name, description = INWOOF. |
| **noscript** | Message INWOOF + activation JavaScript. |

---

## 6. RGPD, cookies, légal

| Élément | Statut |
|---------|--------|
| **Bandeau cookies** | En place (CookieConsentBanner), stockage localStorage, lien vers Politique de confidentialité. |
| **Politique de confidentialité** | Section cookies avec tableaux (essentiels / analytiques), base légale, droit de retrait. |
| **Liens footer** | CGU, Confidentialité, Cookies (#cookies), Mentions, Modération, Règles animales. |
| **Consentements (inscription, paramètres)** | CGU + Confidentialité obligatoires ; options modifiables. |
| **Export / suppression compte** | Liens et actions dans Paramètres, documentés dans la politique. |

---

## 7. Environnement et déploiement

- **Backend** : `.env` de prod avec valeurs réelles (DB, JWT, Stripe, SMTP, FRONTEND_URL, EMAIL_FROM, etc.). Ne pas utiliser `.env.dev` en production.
- **Front** : build avec les `VITE_*` souhaitées pour la prod (API, Sentry, phase 1, etc.).
- **Stripe** : webhook configuré vers l’URL publique du backend ; si besoin, URL avec expand `data.object.customer` pour associer l’email au compte INWOOF.

---

## 8. Checklist rapide avant mise en ligne

- [ ] Mentions légales : coordonnées et hébergeur réels
- [ ] Stripe : Payment Links créés, `.env` rempli, webhook testé
- [ ] .env prod : toutes les variables (DB, JWT, Stripe, email, FRONTEND_URL)
- [ ] VITE_PHASE_1 / PHASE_1 fixés selon la stratégie
- [ ] (Optionnel) og:image / twitter:image pour le partage
- [ ] (Optionnel) README / docs : aligner le nom (INWOOF) ou préciser la double dénomination

---

## 9. Fichiers modifiés dans le cadre de cet audit

- `src/components/Subscription/UpgradeModal.jsx` — PAYMENTS_ENABLED depuis config, « 1 mois offert »
- `backend/config/config.php` — défauts email et frontend_url en INWOOF / inwoof.app
- `src/pages/Features/Features.jsx` — bloc « 100% Gratuit » remplacé par « L’essentiel gratuit » + Premium optionnel
- `docs/AUDIT_LANCEMENT_PUBLIC_FINAL.md` — ce document
