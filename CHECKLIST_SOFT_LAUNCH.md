# ✅ Checklist de Mise en Production & Exploitation — CaniMeet

## 🎯 Objectif
Cette checklist sert de **référence opérationnelle** avant et après une mise en production. Elle vise à garantir une application **fonctionnelle, sécurisée, cohérente** et exploitable (support, logs, sauvegardes).

---

## 1) Pages publiques & contenus

### À vérifier
- [ ] Proposition de valeur factuelle (pas de promesses non vérifiables)
- [ ] Liens de navigation (footer, header) : tous fonctionnels
- [ ] Compatibilité mobile : rendu, tailles, performance, interactions
- [ ] Chargement des images (lazy loading, erreurs 404, formats supportés)

---

## 2) Confiance, conformité & pages légales

### À vérifier
- [ ] Pages “À propos” / “Contact” accessibles sans authentification si prévu
- [ ] Email de contact configuré et **réception confirmée**
- [ ] Pages légales accessibles et liens cohérents (CGU, confidentialité, mentions, modération, règles)
- [ ] Cohérence des emails, domaines et intitulés sur toutes les pages légales

---

## 3) Parcours utilisateur (onboarding & premiers usages)

### À tester
- [ ] Inscription → connexion → onboarding complet
- [ ] Création d’un animal (avec images) → activation du matching
- [ ] États “vides” : messages clairs (matching, matches, chat, activités)
- [ ] Cas “sans animal” : guidage et messages adaptés

---

## 4) SEO & partage (si applicable)

### À vérifier
- [ ] Titre, meta description, Open Graph / Twitter Card
- [ ] Aperçu de partage correct (image, titre, description)
- [ ] Indexation non bloquée (robots.txt / headers / meta robots si présents)

---

## 5) Sécurité & protection des données

### À valider (critique)
- [ ] HTTPS activé et HSTS si configuré
- [ ] Mots de passe hashés (aucun stockage en clair)
- [ ] JWT secret robuste et renouvelé en production
- [ ] CORS strict : origines autorisées exactes
- [ ] CSRF : vérification sur les routes sensibles (POST/PUT/PATCH/DELETE)
- [ ] Uploads sécurisés : types/tailles, permissions, pas d’exécution de scripts
- [ ] Données sensibles non exposées dans les réponses API et logs
- [ ] Conformité RGPD : consentements, rétention, suppression de compte, logs légaux (si activés)

---

## 6) Fonctionnalités principales (tests de régression)

### À tester
- [ ] Authentification : inscription, connexion, mot de passe oublié
- [ ] Gestion des animaux : CRUD + images
- [ ] Matching : récupération de profils, swipe, like → match (si réciproque)
- [ ] Chat : liste, lecture, envoi texte, envoi image
- [ ] Activités : création, rejoindre/quitter, affichage carte (si activé)
- [ ] Localisation : mise à jour, calcul des distances
- [ ] Notifications : lecture/suppression (si activées)
- [ ] PWA : installation + mode offline (dégradé)

---

## 7) Performance & stabilité

### À vérifier
- [ ] Console navigateur : pas d’erreurs bloquantes
- [ ] Temps de chargement cohérents sur mobile et desktop
- [ ] Tests réseau dégradé (3G/4G) : UX acceptable
- [ ] Cache (frontend / backend) : pas de données obsolètes critiques

---

## 8) Observabilité, support & sauvegardes

### À mettre en place
- [ ] Logs backend exploitable (rotation, niveau, accès)
- [ ] Procédure de sauvegarde DB (planifiée + restauration testée)
- [ ] Procédure de support (réception des messages, tri, délais, priorisation)
- [ ] Runbook incidents : vérifier endpoints critiques, lecture logs, rollback des fichiers si besoin

