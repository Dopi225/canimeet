# Checklists Finales Lancement Public 2026

**Date:** 2026-02-25  
**Portée:** web + PWA iOS/Android, hors fonctionnalités en stand-by (`balade` / `live map`).

---

## 1) GO / NO-GO Lancement Public

### Blocants P0 (GO impossible si un point est en echec)

- [ ] **Securite production**: tous les endpoints debug/test/proxy/metrics sont desactives ou proteges par flags/env en production.
- [ ] **Auth robuste**: refresh token HTTP-only valide, logout propre sur 401 critiques, aucune boucle de refresh observee.
- [ ] **CSRF actif**: toutes les mutations sensibles (POST/PUT/PATCH/DELETE) passent avec CSRF valide et echouent sans token.
- [ ] **Aucune fuite sensible**: pas de secrets dans le repo (`.env*`, cles, tokens), logs prod sans donnees sensibles.
- [ ] **Parcours critiques sans casse**: login, onboarding, pets, matching, likes, matches, chat, activities fonctionnent sans blocage.
- [ ] **Rollback pret**: procedure de rollback documentee et testee (build precedent deployable en moins de 15 min).

### Priorites P1 (fortement recommande avant GO)

- [ ] **Charge reseau maitrisee**: invalidations React Query ciblees (`refetchType: 'active'`) sans refetch global inutile.
- [ ] **SSE + polling coherents**: polling coupe quand SSE actif, fallback degrade propre quand SSE indisponible.
- [ ] **Gestion erreurs UX**: erreurs 401/429/offline/timeouts affichees clairement (toast/banner), sans ecran vide.
- [ ] **Stabilite front**: aucune erreur console bloquante dans les parcours principaux.
- [ ] **Stabilite backend**: pas de 5xx recurrent sur routes critiques (auth, chat, matching, activities).

### Priorites P2 (post-launch proche)

- [ ] **Dette technique priorisee**: tickets crees pour les composants volumineux a simplifier.
- [ ] **Observabilite etendue**: tableaux de bord p95/p99 + alertes (API, erreurs JS, memory usage) actifs.

### Decision

- **GO** si tous les P0 sont valides et qu'aucun P1 critique n'est rouge.
- **NO-GO** immediat si un seul P0 est non conforme.

---

## 2) Checklist PWA iOS / Android

### Installation et shell

- [ ] `manifest.json` valide (name, short_name, icons, start_url, display, theme_color).
- [ ] Icônes et splash conformes (tailles principales), rendu correct en mode installe.
- [ ] Service Worker actif en production, desactive en dev local.

### Compatibilite iOS (Safari + standalone)

- [ ] Safe-area appliquee (`env(safe-area-inset-*)`) pour header/footer et zones tactiles.
- [ ] Probleme `100vh` evite (layout stable avec barre d'adresse iOS).
- [ ] Inputs/modales/toasts utilisables avec clavier iOS (pas de champ masque hors ecran).
- [ ] Navigation bas d'ecran exploitable en standalone (aucun overlap systeme).

### Compatibilite Android (Chrome + standalone)

- [ ] Installation PWA et relance OK depuis ecran d'accueil.
- [ ] Theme color/coherence barre systeme OK.
- [ ] Scroll, gestures, overlays, modales fonctionnent sans glitch.

### Offline et mise a jour

- [ ] Navigation offline vers fallback propre (`offline.html`) sans crash.
- [ ] Reprise online: synchronisation normale des ecrans critiques.
- [ ] Mise a jour SW testee de bout en bout: detection -> action utilisateur -> reload propre.
- [ ] Version cache invalidee a chaque release (bump version SW).

---

## 3) Checklist Performance Mobile (pre-release)

### Objectifs cibles (budget)

- [ ] **TTI percu** < 3s sur mobile milieu de gamme, reseau 4G degrade.
- [ ] **LCP** <= 2.5s (ecran principal), **CLS** < 0.1.
- [ ] **API p95** < 300ms pour endpoints critiques (hors uploads et reseaux extremes).
- [ ] **Aucune rafale inutile** de requetes au retour onglet/navigation.

### Verification technique

- [ ] Polling fallback chat/conversations cadence reduite et stable.
- [ ] `refetchOnWindowFocus` des ecrans deja temps reel reste desactive si SSE couvre le besoin.
- [ ] Invalidation ciblee sur events SSE (pas de `refetchQueries` redondant immediat).
- [ ] Aucun timer/interval global inutile dans SW ou pages critiques.
- [ ] Images lourdes compressees + lazy loading applique sur listes et details.

### Scenario pire cas

- [ ] Test smartphone lent + CPU throttle + reseau lent: app reste utilisable.
- [ ] Test perte reseau en cours d'action: UX claire, pas de blocage definitif.
- [ ] Test reprise apres mise en veille longue: reconnexion SSE/polling fallback propres.

---

## 4) Tests Essentiels (Manuels + Automatiques prioritaires)

### A. Tests manuels essentiels (jour de release)

- [ ] **Auth**: inscription, login, refresh, logout, expiration session.
- [ ] **Onboarding**: premier animal + localisation + arrivee sur matching.
- [ ] **Matching/Likes/Matches**: like/pass, creation match, coherence listes.
- [ ] **Chat**: liste conversations, ouverture, envoi/reception message, unread count.
- [ ] **Activities**: creation, rejoindre, quitter, annuler, detail mis a jour immediatement.
- [ ] **Offline/PWA**: mode avion, retour online, update SW, relance app installee.
- [ ] **Admin**: acces role admin uniquement, actions sensibles avec confirmations.

### B. Tests automatiques prioritaires (a lancer en CI)

1. **E2E critiques (Playwright/Cypress)**
   - auth complete + persistance session
   - like -> match -> conversation visible
   - envoi message -> reception/affichage conversation
   - creation activity -> join/leave -> coherence compteurs

2. **Integration API (backend)**
   - auth/refresh/csrf/rate-limit
   - validations d'entrees routes sensibles
   - permissions admin vs user standard

3. **Frontend integration**
   - hooks realtime (`useRealtime`, `useRealtimeConnectionStatus`) sans invalidations excessives
   - cache React Query: invalidations ciblees uniquement
   - gestion offline/error states (401/429/network timeout)

4. **Smoke perf**
   - script court sur endpoints critiques (p95)
   - alerte si regression > 20% vs baseline

---

## 5) Gate de sortie release (execution rapide)

Valider ces 8 points dans l'ordre:

1. [ ] Build prod front/back OK
2. [ ] Migration DB/indices appliques et verifies
3. [ ] P0 securite tous verts
4. [ ] Parcours critiques manuels tous verts
5. [ ] E2E critiques passes
6. [ ] Perf mobile dans budget
7. [ ] PWA iOS/Android smoke passes
8. [ ] Rollback confirme

**Regle:** si un point 1-8 est rouge -> **NO-GO**.

