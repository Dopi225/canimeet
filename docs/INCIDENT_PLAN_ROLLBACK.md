# Incident plan & rollback

**Date :** 2026-02-25  
**Objectif :** Pouvoir revenir à une version stable en moins de 15 minutes en cas de problème en production.

---

## 1. Rollback frontend (build)

- **Prérequis :** Conserver les artefacts de build de la dernière release stable (ex. `build-previous/` ou tag Git + archive).
- **Étapes :**
  1. Arrêter toute mise à jour des utilisateurs (optionnel : page maintenance courte).
  2. Remplacer le contenu du répertoire déployé (ex. `build/` ou répertoire web) par celui du build précédent.
  3. Vérifier que `index.html` et les assets pointent bien vers les bons fichiers (chemins relatifs).
  4. Incrémenter si besoin la version du Service Worker côté déployé pour invalider les caches (ou déployer l’ancien `sw.js` avec l’ancienne `CACHE_VERSION`).
  5. Tester une navigation critique (login, une page principale).
  6. Reprendre le trafic normal.
- **Durée cible :** &lt; 15 min.

---

## 2. Rollback backend (code PHP)

- **Prérequis :** Code versionné (Git) ; tag ou commit de la dernière release stable connu.
- **Étapes :**
  1. Sur le serveur, faire un `git fetch` puis `git checkout <tag ou commit stable>` (ou déployer une archive du code de la release précédente).
  2. Redémarrer PHP-FPM / le serveur web si nécessaire.
  3. Vérifier les logs (erreurs 5xx) et un endpoint critique (ex. `GET /healthz` ou login).
  4. Si tout est vert, considérer l’incident terminé ; sinon, envisager rollback DB (voir ci-dessous).

---

## 3. Rollback base de données

- **Règle :** Les migrations doivent être **réversibles** ou un script de restauration doit exister.
- **Étapes (si une migration a causé le problème) :**
  1. Identifier la migration en cause (logs, erreurs SQL, date du déploiement).
  2. Exécuter le script de rollback de cette migration (down migration ou script manuel documenté).
  3. Vérifier l’intégrité des données (tables critiques : users, pets, matches, messages, etc.).
- **Si pas de down migration :** Avoir un plan de restauration depuis backup (dernier backup connu bon) et le temps de restauration documenté (RTO).

---

## 4. Feature flags / couper une fonctionnalité à chaud

- **Backend :** `PHASE_1` / `LOCAL_EXPERIENCE` dans la config (redémarrage requis sauf si rechargement de config à la volée).
- **Recommandation :** Pour couper une feature à chaud sans redéployer, introduire un flag en base ou dans un cache (ex. Redis) lu par l’API, et désactiver la route ou le comportement côté serveur. À documenter par feature si nécessaire.

---

## 5. Points à corriger pour rendre le rollback possible

- [ ] **Versioning release :** Tagger chaque release (ex. `v1.2.3`) et conserver les artefacts de build (front + version backend déployée).
- [ ] **Migrations :** Pour chaque migration, avoir un script “down” ou une procédure de restauration documentée.
- [ ] **SW cache :** À chaque release front, incrémenter `CACHE_VERSION` dans `public/sw.js` pour éviter que les clients restent sur un ancien cache bugué.

---

## 6. Contacts & escalade

- À compléter : responsable technique, hébergeur, sauvegardes DB.
