# Audit et Correctifs Notifications 2026

Date: 2026-02-25  
Portee appliquee: notifications UI + push PWA, sans toucher `Home`, `balade`, `live map` fonctionnel.

## A) Cartographie des notifications

### Sources identifiees

1. Toasts UI (`react-hot-toast`) sur actions utilisateur (success/error/info) dans les pages/hooks.
2. Notifications applicatives backend (liste unread/read) via `notificationApi` dans `Layout`.
3. Notifications systeme PWA via `public/sw.js` (`push`, `notificationclick`).
4. Messages systeme de cycle SW (mise a jour `SW_UPDATED`) relayes en toast UI.
5. Erreurs API globales (QueryClient + axios) relayees en toast.

### Flux observe (avant correctifs)

- Toast UI: `toast.*` appele directement partout, sans centre unique, dedupe partiel.
- Notifications panneau:
  - creation backend -> fetch `notifications`
  - affichage dans overlay `Layout`
  - dismiss/read/delete local + optimistic cache
  - mais persistance locale `notifications_read` pouvait re-injecter/masquer des IDs de facon incoherente.
- Push PWA:
  - `push` SW montrait toujours la notif systeme, meme quand app visible (doublon potentiel avec UI).
  - `notificationclick` routait certains types vers route non prioritaire (`/live-map`).

### Persistance trouvee

- React Query persiste certaines donnees (cache).
- `localStorage` utilisait `notifications_read` (source de notifs fantomes).
- Pas de cycle de vie unifie pour les toasts transitoires.

---

## Causes prioritaires (P0 / P1 / P2)

### P0

1. **Notifs fantomes**: persistance locale `notifications_read` dans `Layout` masquant des notifications au reload hors coherence serveur.
2. **Source de verite multiple** pour les toasts (pas de centre unique, dedupe incoherent).
3. **Push foreground**: notif systeme envoyee meme app visible -> comportement percu bugge (doublons).

### P1

1. Suppression notification UI non toujours immediatement coherente avec cache (retour visuel possible avant refetch).
2. Desabonnement push fragile apres reload si subscription non hydratee dans le service.
3. `toast.warning` utilise sans implementation explicite.

### P2

1. Instrumentation developpeur limitee sur cycle add/dismiss/remove.
2. Route debug notifications absente pour diagnostiquer prod-like localement.

---

## B) Correctifs UI appliques

### Architecture NotificationCenter (source unique)

- Ajout `src/store/notificationCenterStore.js`
  - modele: `id`, `type`, `createdAt`, `ttl`, `status`, `dedupeKey`
  - cycle: `add` -> `dismiss` -> `remove`
  - dedupe par `dedupeKey` + fenetre temporelle
  - garde-fou max notifications en memoire
  - logs dev `add/dismiss/remove`

- Ajout `src/lib/notificationCenter.js`
  - bridge global sur `toast.success/error/loading/warning/info`
  - timers robustes par id (dismiss + remove de securite)
  - coherence store <-> toast
  - support explicite de `toast.warning`

- Branchement global dans `src/main.jsx`
  - `installNotificationCenterBridge()` initialise des le boot app

### Fix notifs panneau (Layout)

- Retrait de la persistance `localStorage notifications_read` (cause fantome).
- `hiddenNotificationIds` reste transitoire memoire uniquement.
- Nettoyage automatique des IDs caches absents du payload serveur.
- Sur suppression:
  - MAJ cache immediate (`setQueryData`) avant invalidation,
  - decrement unread immediate,
  - puis invalidation active.
- Remplacement des `console.error` de validation/rendu par logs applicatifs.
- Suppression de la fermeture forcee du panneau au delete (evite effet visuel trompeur).

---

## C) Correctifs PWA / Push appliques

### Service Worker

- `push`:
  - si app visible: envoi message client `PUSH_IN_FOREGROUND`, pas de notif systeme (pas de doublon),
  - sinon: `showNotification` normal.
- `notificationclick`:
  - type `walk` redirige vers `/matching` (route active), pas vers un module en stand-by.

### Front

- `main.jsx`:
  - gestion message SW `PUSH_IN_FOREGROUND` -> toast UI dedupe.

- `pushNotificationService`:
  - initialisation registration plus robuste (`getRegistration || ready`),
  - unsubscribe fonctionne meme apres reload (recupere subscription courante),
  - suppression backend par endpoint specifique si disponible.

### Debug interne (dev only)

- Nouvelle page `src/pages/Debug/NotificationsDebug.jsx` + route dev `App.jsx`:
  - etat permission,
  - etat SW (state/scope/actif),
  - stats NotificationCenter (active/dismissing/total),
  - boutons:
    - test toast UI,
    - test notification locale,
    - test push (si endpoint backend existe),
    - activer/desactiver push.
- Lien rapide ajoute dans `Settings` en mode dev.

---

## D) QA - Checklist manuelle finale

1. Toast success/error/info/warn:
   - [ ] apparition immediate
   - [ ] auto-dismiss conforme TTL
   - [ ] dismiss manuel fonctionne
   - [ ] pas de toast bloque > 10s (hors loading volontaire)
2. Notifs panneau:
   - [ ] marquer lu retire immediatement de la liste visible
   - [ ] suppression retire immediatement et ne reapparait pas
   - [ ] apres refresh, pas de notif fantome masquee par ancien localStorage
3. Push PWA:
   - [ ] permission workflow propre
   - [ ] abonnement/desabonnement stables (meme apres reload)
   - [ ] foreground: toast UI uniquement
   - [ ] background/fermee: notif systeme visible
   - [ ] click notif ouvre/focus bonne route
4. Robustesse:
   - [ ] aucun crash si SW absent/non pret
   - [ ] aucun timer zombie visible en dev apres navigation

---

## Tests automatises prioritaires (proposes)

1. Unit `NotificationCenter`:
   - dedupe `dedupeKey`,
   - transition `active -> dismissing -> removed`,
   - cleanup timers sur remove.
2. Integration `Layout notifications`:
   - `markAsRead` optimistic + rollback erreur,
   - `delete` optimistic + coherence unread count.
3. E2E PWA:
   - simulation message SW foreground -> toast UI,
   - push background -> notif systeme + click route.

