import { jsPDF } from 'jspdf';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Créer le document PDF
const doc = new jsPDF({
  orientation: 'portrait',
  unit: 'mm',
  format: 'a4'
});

let yPosition = 20;
const pageHeight = 297; // A4 height in mm
const margin = 20;
const lineHeight = 7;
const titleSize = 18;
const subtitleSize = 14;
const normalSize = 11;

// Fonction pour vérifier si on doit ajouter une nouvelle page
function checkPageBreak(spaceNeeded = 10) {
  if (yPosition + spaceNeeded > pageHeight - margin) {
    doc.addPage();
    yPosition = margin;
  }
}

// Fonction pour ajouter un titre
function addTitle(text) {
  checkPageBreak(15);
  doc.setFontSize(titleSize);
  doc.setTextColor(255, 107, 53); // #FF6B35
  doc.setFont('helvetica', 'bold');
  doc.text(text, margin, yPosition, { align: 'left' });
  yPosition += 12;
}

// Fonction pour ajouter un sous-titre
function addSubtitle(text) {
  checkPageBreak(10);
  doc.setFontSize(subtitleSize);
  doc.setTextColor(33, 33, 33); // #212121
  doc.setFont('helvetica', 'bold');
  doc.text(text, margin, yPosition, { align: 'left' });
  yPosition += 8;
}

// Fonction pour ajouter du texte normal
function addText(text, indent = 0) {
  const lines = doc.splitTextToSize(text, 170 - indent);
  checkPageBreak(lines.length * lineHeight);
  doc.setFontSize(normalSize);
  doc.setTextColor(33, 33, 33);
  doc.setFont('helvetica', 'normal');
  doc.text(lines, margin + indent, yPosition, { align: 'left' });
  yPosition += lines.length * lineHeight + 3;
}

// Fonction pour ajouter une liste
function addList(items, indent = 10) {
  items.forEach(item => {
    checkPageBreak(lineHeight + 2);
    doc.setFontSize(normalSize - 1);
    doc.setTextColor(33, 33, 33);
    doc.setFont('helvetica', 'normal');
    doc.text('•', margin + indent, yPosition);
    const lines = doc.splitTextToSize(item, 170 - indent - 5);
    doc.text(lines, margin + indent + 5, yPosition, { align: 'left' });
    yPosition += lines.length * lineHeight + 2;
  });
  yPosition += 3;
}

// Fonction pour ajouter du code
function addCode(text) {
  checkPageBreak(lineHeight + 2);
  doc.setFontSize(normalSize - 2);
  doc.setTextColor(51, 51, 51);
  doc.setFont('courier', 'normal');
  const lines = doc.splitTextToSize(text, 170);
  doc.text(lines, margin + 5, yPosition, { align: 'left' });
  yPosition += lines.length * lineHeight + 3;
}

// Page de couverture
doc.setFontSize(28);
doc.setTextColor(255, 107, 53);
doc.setFont('helvetica', 'bold');
doc.text('CaniMeet', 105, 100, { align: 'center' });

doc.setFontSize(20);
doc.setTextColor(33, 33, 33);
doc.setFont('helvetica', 'normal');
doc.text('Spécifications Techniques', 105, 120, { align: 'center' });

doc.setFontSize(12);
doc.text('Document de référence technique', 105, 140, { align: 'center' });
doc.text('Version: 1.0.0', 105, 150, { align: 'center' });
doc.text(`Date: ${new Date().toLocaleDateString('fr-FR')}`, 105, 160, { align: 'center' });

doc.addPage();
yPosition = margin;

// 1. VUE D'ENSEMBLE
addTitle('1. Vue d\'Ensemble');
addText('CaniMeet est une application web moderne de mise en relation pour propriétaires d\'animaux. La plateforme permet de trouver des compagnons compatibles, organiser des activités (promenades, saillies, rencontres) et communiquer via un chat sécurisé.');
addSubtitle('Objectifs du Projet');
addList([
  'Mise en relation géolocalisée pour animaux',
  'Organisation d\'activités locales (promenades, saillies, rencontres)',
  'Communication sécurisée entre propriétaires',
  'Expérience utilisateur moderne et intuitive',
  'Application Progressive Web App (PWA)'
]);

// 2. STACK TECHNOLOGIQUE
addTitle('2. Stack Technologique');
addSubtitle('Frontend');
addList([
  'React 19.2.0 - Bibliothèque UI',
  'React Router v6.28.0 - Routing',
  'TanStack Query 5.62.0 - Gestion de cache et données serveur',
  'Zustand 5.0.2 - State management global',
  'Vite 7.2.4 - Build tool et bundler',
  'Leaflet 1.9.4 - Cartographie interactive',
  'React Leaflet 4.2.1 - Intégration Leaflet avec React',
  'SCSS/SASS - Préprocesseur CSS',
  'React Hot Toast 2.4.1 - Notifications',
  'Date-fns 4.1.0 - Manipulation de dates'
]);
addSubtitle('Backend');
addList([
  'PHP 8.1+ - Langage serveur',
  'MySQL/MariaDB - Base de données relationnelle',
  'JWT (JSON Web Tokens) - Authentification',
  'Server-Sent Events (SSE) - Temps réel',
  'Composer - Gestionnaire de dépendances PHP'
]);
addSubtitle('Infrastructure');
addList([
  'Apache/Nginx - Serveur web',
  'HTTPS (SSL/TLS) - Sécurité des communications',
  'Hostinger - Hébergement (production)',
  'XAMPP - Environnement de développement local'
]);

// 3. ARCHITECTURE
addTitle('3. Architecture du Système');
addSubtitle('Architecture Générale');
addText('L\'application suit une architecture frontend/backend séparée avec communication via API REST et Server-Sent Events pour le temps réel.');
addSubtitle('Frontend (React SPA)');
addList([
  'Single Page Application (SPA)',
  'Code splitting et lazy loading pour optimiser les performances',
  'Service Worker pour le mode offline (PWA)',
  'Cache intelligent avec React Query',
  'State management avec Zustand pour l\'authentification',
  'Virtualisation des listes longues (react-window)'
]);
addSubtitle('Backend (PHP)');
addList([
  'Architecture MVC (Model-View-Controller)',
  'Router personnalisé pour le routing des API',
  'Middleware pour authentification, CORS, rate limiting, CSRF',
  'Services métier pour la logique complexe',
  'Contrôleurs pour chaque domaine fonctionnel',
  'Système de cache pour optimiser les performances'
]);
addSubtitle('Base de Données');
addList([
  'MySQL avec encodage UTF8MB4',
  '33 tables principales',
  'Indexes composites pour optimiser les requêtes',
  'Relations avec clés étrangères',
  'Chiffrement des données sensibles (messages)'
]);

// 4. FONCTIONNALITÉS PRINCIPALES
addTitle('4. Fonctionnalités Principales');
addSubtitle('Authentification & Sécurité');
addList([
  'Inscription et connexion avec JWT',
  'Mot de passe oublié avec réinitialisation par email',
  'Gestion des sessions (single device login)',
  'Refresh tokens pour renouvellement automatique',
  'Protection CSRF',
  'Rate limiting pour prévenir les abus',
  'Chiffrement des mots de passe (bcrypt)'
]);
addSubtitle('Gestion des Animaux');
addList([
  'CRUD complet pour les profils d\'animaux',
  'Upload d\'images multiples avec compression',
  'Gestion des périodes de chaleur',
  'Préférences de matching (taille, âge, race, genre)',
  'Badge pedigree',
  'Statut de matching actif/inactif'
]);
addSubtitle('Matching Intelligent');
addList([
  'Algorithme de matching basé sur les préférences',
  'Filtres par ville et distance',
  'Cache intelligent pour optimiser les performances',
  'Système de likes et matches mutuels',
  'Vector matching pour compatibilité avancée',
  'Hotdeck service pour suggestions intelligentes'
]);
addSubtitle('Chat en Temps Réel');
addList([
  'Conversations entre matches',
  'Messages chiffrés (AES-256-GCM)',
  'Polling adaptatif selon la connexion',
  'Lightbox pour visualisation des images',
  'Notifications en temps réel',
  'Support des emojis et médias'
]);
addSubtitle('Activités & Balades');
addList([
  'Création d\'activités (promenades, saillies, rencontres)',
  'Participation aux activités',
  'Carte vivante géolocalisée en temps réel',
  'Démarrage/arrêt de balade en un clic',
  'Historique des balades',
  'Statistiques de promenades',
  'Alertes de proximité (<200m)',
  'Widgets de proximité et suggestions'
]);
addSubtitle('Localisation');
addList([
  'Géolocalisation GPS',
  'Carte interactive avec Leaflet',
  'Mise à jour de position en temps réel',
  'Filtrage par distance',
  'Cryptage des positions GPS sensibles'
]);
addSubtitle('Notifications');
addList([
  'Notifications push (Web Push API)',
  'Notifications in-app',
  'Notifications comportementales',
  'Codes couleur et animations',
  'Gestion des préférences de notification'
]);
addSubtitle('Modération & Sécurité');
addList([
  'Système de signalement',
  'Blocage d\'utilisateurs',
  'Dashboard admin pour modération',
  'Logs d\'audit',
  'Détection de comportements suspects',
  'CAPTCHA pour actions sensibles'
]);
addSubtitle('Abonnements & Monétisation');
addList([
  'Système freemium',
  'Intégration Stripe pour paiements',
  'Limites selon le plan (gratuit/premium)',
  'Gestion des abonnements',
  'Fonctionnalités premium verrouillées'
]);

// 5. BASE DE DONNÉES
addTitle('5. Structure de la Base de Données');
addSubtitle('Tables Principales (33 tables)');
addSubtitle('Utilisateurs & Authentification');
addList([
  'users - Profils utilisateurs',
  'user_settings - Paramètres utilisateurs',
  'user_consents - Consentements RGPD',
  'user_warnings - Avertissements',
  'device_sessions - Sessions d\'appareils',
  'refresh_tokens - Tokens de rafraîchissement',
  'password_reset_tokens - Tokens de réinitialisation',
  'jwt_blacklist - Liste noire JWT'
]);
addSubtitle('Animaux');
addList([
  'pets - Profils animaux',
  'pet_images - Images des animaux',
  'pet_preferences - Préférences de matching',
  'pet_views - Vues de profils',
  'heat_periods - Périodes de chaleur'
]);
addSubtitle('Matching & Interactions');
addList([
  'matches - Matches entre animaux',
  'likes - Likes entre animaux',
  'conversations - Conversations de chat',
  'messages - Messages (chiffrés)',
  'notifications - Notifications utilisateurs'
]);
addSubtitle('Activités');
addList([
  'activities - Activités créées',
  'activity_participants - Participants',
  'activity_conversations - Conversations d\'activités',
  'activity_messages - Messages d\'activités',
  'walk_statuses - Statuts de balade',
  'walk_history - Historique des balades'
]);
addSubtitle('Sécurité & Modération');
addList([
  'reports - Signalements',
  'blocks - Blocages d\'utilisateurs',
  'moderation_violations - Violations',
  'audit_logs - Logs d\'audit',
  'behavior_logs - Logs de comportement',
  'ip_blocks - Blocages IP',
  'captcha_challenges - Défis CAPTCHA'
]);
addSubtitle('Autres');
addList([
  'locations - Localisations',
  'feedbacks - Retours utilisateurs',
  'legal_logs - Logs légaux',
  'realtime_events - Événements temps réel',
  'subscriptions - Abonnements',
  'payments - Paiements'
]);

// 6. API ENDPOINTS
addTitle('6. API REST - Endpoints Principaux');
addSubtitle('Authentification');
addCode('POST /api/auth/register - Inscription');
addCode('POST /api/auth/login - Connexion');
addCode('POST /api/auth/forgot-password - Demande réinitialisation');
addCode('POST /api/auth/reset-password - Réinitialisation');
addCode('GET /api/auth/me - Profil utilisateur actuel');
addSubtitle('Utilisateurs');
addCode('GET /api/users/profile - Profil utilisateur');
addCode('PUT /api/users/profile - Mettre à jour profil');
addCode('POST /api/users/profile-picture - Upload photo');
addCode('PUT /api/users/password - Modifier mot de passe');
addSubtitle('Animaux');
addCode('GET /api/pets - Liste des animaux');
addCode('GET /api/pets/:id - Détails animal');
addCode('POST /api/pets - Créer animal');
addCode('PUT /api/pets/:id - Mettre à jour');
addCode('DELETE /api/pets/:id - Supprimer');
addCode('POST /api/pets/:id/images - Upload image');
addCode('PUT /api/pets/:id/preferences - Préférences matching');
addCode('PUT /api/pets/:id/heat-period - Période de chaleur');
addSubtitle('Matching');
addCode('GET /api/matches/potential?city=&max_distance= - Animaux compatibles');
addCode('GET /api/matches - Liste des matches');
addCode('GET /api/matches/:id - Détails match');
addSubtitle('Likes');
addCode('POST /api/likes - Liker un animal');
addCode('GET /api/likes - Liste des likes');
addSubtitle('Chat');
addCode('GET /api/conversations - Liste conversations');
addCode('GET /api/conversations/:id/messages - Messages');
addCode('POST /api/conversations/:id/messages - Envoyer message');
addSubtitle('Activités');
addCode('GET /api/activities - Liste activités');
addCode('GET /api/activities/:id - Détails activité');
addCode('POST /api/activities - Créer activité');
addCode('POST /api/activities/:id/join - Rejoindre');
addCode('DELETE /api/activities/:id/leave - Quitter');
addSubtitle('Balades');
addCode('POST /api/walk-status/update - Démarrer balade');
addCode('POST /api/walk-status/end - Terminer balade');
addCode('GET /api/walk-status/map-data - Données carte');
addCode('GET /api/walk-history - Historique');
addSubtitle('Notifications');
addCode('GET /api/notifications - Liste notifications');
addCode('PUT /api/notifications/:id/read - Marquer lue');
addCode('DELETE /api/notifications/:id - Supprimer');
addSubtitle('Localisation');
addCode('GET /api/location - Localisation actuelle');
addCode('PUT /api/location - Mettre à jour localisation');
addSubtitle('Signalements & Blocage');
addCode('POST /api/reports - Signaler');
addCode('POST /api/blocks - Bloquer utilisateur');
addCode('GET /api/blocks - Liste bloqués');
addCode('DELETE /api/blocks/:userId - Débloquer');
addSubtitle('Admin');
addCode('GET /api/admin/reports - Liste signalements');
addCode('POST /api/admin/reports/:id/action - Traiter signalement');
addCode('GET /api/admin/feedback - Liste feedbacks');

// 7. SÉCURITÉ
addTitle('7. Sécurité');
addSubtitle('Authentification');
addList([
  'JWT avec access tokens (15 min) et refresh tokens (7 jours)',
  'Rotation automatique des tokens',
  'Blacklist des tokens révoqués',
  'Single device login (une session active par utilisateur)',
  'Mots de passe hashés avec bcrypt'
]);
addSubtitle('Protection CSRF');
addList([
  'Token CSRF généré par session',
  'Rotation automatique toutes les 30 minutes',
  'Vérification de l\'origine (Origin header)',
  'Monitoring des tentatives d\'attaque'
]);
addSubtitle('Rate Limiting');
addList([
  'Limites par route et par utilisateur',
  '/auth/login: 5 tentatives / 15 min',
  '/auth/register: 3 tentatives / heure',
  'Routes API: 200-2000 requêtes / heure selon endpoint',
  'Burst protection pour prévenir les attaques'
]);
addSubtitle('Chiffrement');
addList([
  'Messages de chat: AES-256-GCM',
  'Mots de passe: bcrypt',
  'Positions GPS sensibles: chiffrement',
  'HTTPS obligatoire en production'
]);
addSubtitle('Headers de Sécurité');
addList([
  'Content-Security-Policy: Protection XSS',
  'Strict-Transport-Security: Force HTTPS',
  'X-Frame-Options: Protection clickjacking',
  'X-Content-Type-Options: Protection MIME sniffing'
]);
addSubtitle('Validation & Sanitization');
addList([
  'Validation des entrées utilisateur',
  'Protection SQL Injection (requêtes préparées PDO)',
  'Protection XSS (échappement des données)',
  'Validation des fichiers uploadés (type, taille)'
]);

// 8. PERFORMANCE
addTitle('8. Optimisations & Performance');
addSubtitle('Frontend');
addList([
  'Code splitting et lazy loading des routes',
  'Virtualisation des listes longues (react-window)',
  'Cache React Query avec staleTime optimisé',
  'Service Worker pour cache des assets',
  'Compression Gzip/Brotli',
  'Optimistic updates pour feedback immédiat',
  'Prefetching des routes critiques',
  'Tree-shaking agressif',
  'Minification avec Terser'
]);
addSubtitle('Métriques Cibles Frontend');
addList([
  'First Contentful Paint: < 1.5s',
  'Time to Interactive: < 3s',
  'Largest Contentful Paint: < 2.5s',
  'Bundle size optimisé (< 300KB par chunk)'
]);
addSubtitle('Backend');
addList([
  'Indexes database composites',
  'Requêtes SQL optimisées (pas de SELECT *)',
  'Pool de connexions DB',
  'Cache mémoire pour requêtes fréquentes',
  'Compression JSON automatique (Gzip)',
  'Circuit breaker pour résilience',
  'Cache système avec TTL configurable'
]);
addSubtitle('Métriques Backend');
addList([
  'Temps de réponse API: < 200ms (p95)',
  'Throughput: 100+ requêtes/seconde',
  'Cache hit rate optimisé'
]);
addSubtitle('Base de Données');
addList([
  'Indexes composites sur colonnes fréquemment requêtées',
  'Requêtes préparées (PDO)',
  'Pagination systématique',
  'Optimisation des jointures',
  'Archivage des données anciennes'
]);

// 9. PWA
addTitle('9. Progressive Web App (PWA)');
addSubtitle('Fonctionnalités PWA');
addList([
  'Service Worker pour cache offline',
  'Manifest.json pour installation',
  'Installation sur écran d\'accueil',
  'Mode offline avec queue de synchronisation',
  'Notifications push',
  'Optimisations mobile-first',
  'Responsive design adaptatif'
]);
addSubtitle('Service Worker');
addList([
  'Cache des assets statiques',
  'Cache des API responses (avec stratégie stale-while-revalidate)',
  'Offline queue pour actions hors ligne',
  'Synchronisation automatique à la reconnexion'
]);

// 10. DÉPLOIEMENT
addTitle('10. Déploiement & Configuration');
addSubtitle('Structure de Déploiement');
addCode('public_html/');
addCode('├── index.html - Frontend React (build)');
addCode('├── assets/ - JS/CSS compilés');
addCode('├── backend/ - Backend PHP');
addCode('│   └── public/ - Point d\'entrée API');
addCode('├── uploads/ - Images uploadées');
addCode('└── .htaccess - Routing Apache');
addSubtitle('Configuration Requise');
addList([
  'PHP 8.1+',
  'MySQL 5.7+ / MariaDB 10.3+',
  'Apache avec mod_rewrite',
  'HTTPS avec certificat SSL',
  'Extensions PHP: PDO, PDO_MySQL, JSON, mbstring, openssl'
]);
addSubtitle('Variables d\'Environnement');
addList([
  'DB_HOST: Hôte MySQL',
  'DB_NAME: Nom de la base',
  'DB_USER: Utilisateur MySQL',
  'DB_PASS: Mot de passe MySQL',
  'JWT_SECRET: Secret JWT (32+ caractères)',
  'ENCRYPTION_KEY: Clé de chiffrement (32 bytes)',
  'APP_ENV: production ou development'
]);
addSubtitle('Build Frontend');
addCode('npm install - Installer dépendances');
addCode('npm run build - Compiler le frontend');
addCode('# Copier build/ vers public_html/ - Déployer');
addSubtitle('Base de Données');
addCode('mysql -u user -p database < database/CANIMEET_DATABASE_COMPLETE_2025.sql');
addSubtitle('Permissions');
addList([
  'backend/public/uploads/: 755',
  'backend/logs/: 755',
  'uploads/: 755',
  'uploads/profiles/: 755',
  'uploads/pets/: 755',
  'uploads/messages/: 755'
]);

// 11. MONITORING
addTitle('11. Monitoring & Logs');
addSubtitle('Logs Backend');
addList([
  'Logs applicatifs: backend/logs/YYYY-MM-DD.log',
  'Logs structurés JSON pour parsing',
  'Niveaux: DEBUG, INFO, WARNING, ERROR',
  'Rotation automatique des logs'
]);
addSubtitle('Logs Frontend');
addList([
  'Console logs (développement uniquement)',
  'Erreurs capturées par ErrorBoundary',
  'Monitoring des performances',
  'Analytics des interactions utilisateur'
]);
addSubtitle('Métriques à Surveiller');
addList([
  'Temps de réponse API',
  'Taux d\'erreur (4xx, 5xx)',
  'Utilisation CPU/Mémoire',
  'Taille de la base de données',
  'Nombre de requêtes par seconde',
  'Cache hit rate',
  'Taux de conversion'
]);

// 12. RGPD
addTitle('12. RGPD & Conformité');
addSubtitle('Gestion des Consentements');
addList([
  'Système de consentements RGPD',
  'Gestion des préférences de cookies',
  'Consentement pour notifications push',
  'Consentement pour géolocalisation',
  'Traçabilité des consentements'
]);
addSubtitle('Rétention des Données');
addList([
  'Politique de rétention configurable',
  'Suppression automatique des données anciennes',
  'Archivage des données avant suppression',
  'Logs légaux pour audit'
]);
addSubtitle('Droits des Utilisateurs');
addList([
  'Droit à l\'oubli (suppression compte)',
  'Export des données personnelles',
  'Modification des données',
  'Portabilité des données'
]);

// 13. ÉVOLUTIVITÉ
addTitle('13. Évolutivité & Scaling');
addSubtitle('Scaling Horizontal');
addList([
  'CDN pour assets statiques',
  'Cache navigateur (Service Worker)',
  'Load balancer pour backend',
  'Plusieurs instances PHP',
  'Base de données répliquée (read replicas)'
]);
addSubtitle('Scaling Vertical');
addList([
  'Augmentation des ressources serveur',
  'Optimisation des requêtes SQL',
  'Cache Redis pour données fréquentes',
  'Optimisation de la mémoire'
]);
addSubtitle('Optimisations Futures');
addList([
  'Microservices pour services spécifiques',
  'Queue system pour tâches asynchrones',
  'CDN pour images et médias',
  'Database sharding si nécessaire'
]);

// CONCLUSION
addTitle('Conclusion');
addText('CaniMeet est une application moderne et complète, construite avec les meilleures pratiques de développement web. L\'architecture est conçue pour être évolutive, sécurisée et performante.');
addText('Pour toute question technique, consultez la documentation complète dans le dossier /docs du projet.');
checkPageBreak(10);
doc.setFontSize(10);
doc.setFont('helvetica', 'italic');
doc.setTextColor(100, 100, 100);
doc.text(`Document généré automatiquement le ${new Date().toLocaleDateString('fr-FR', { year: 'numeric', month: 'long', day: 'numeric' })}.`, 105, yPosition, { align: 'center' });

// Sauvegarder le PDF
const outputPath = path.join(__dirname, '..', 'SPECIFICATIONS_TECHNIQUES_CANIMEET.pdf');
doc.save(outputPath);

console.log(`✅ PDF généré avec succès: ${outputPath}`);
