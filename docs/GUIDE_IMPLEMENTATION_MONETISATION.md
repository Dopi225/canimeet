# 🛠️ Guide d'Implémentation - Monétisation CaniMeet

**Guide rapide pour implémenter le système de monétisation freemium**

---

## 📋 Checklist Rapide

### ✅ Backend (PHP)

1. **Tables SQL** → Voir `database/migrations/004_add_subscriptions.sql`
2. **SubscriptionService.php** → Vérification des limites
3. **PaymentService.php** → Intégration Stripe
4. **Endpoints API** → Routes de souscription
5. **Intégration dans les controllers** → Vérifier les limites avant chaque action

### ✅ Frontend (React)

1. **Composants** → `SubscriptionBanner`, `SubscriptionCard`
2. **Pages** → `Subscription`, `SubscriptionSuccess`, `SubscriptionCancel`
3. **Intégration** → Afficher les limites dans Matching, Likes, Chat, etc.
4. **Badges** → Afficher "Premium" sur les profils

### ✅ Légal

1. **Pages légales** → CGU, Politique de confidentialité, Conditions de vente
2. **Facturation** → Système de factures automatiques
3. **Cookies** → Bannière de consentement

---

## 🗄️ Migration SQL

**Fichier : `database/migrations/004_add_subscriptions.sql`**

```sql
-- Table des abonnements
CREATE TABLE IF NOT EXISTS subscriptions (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    plan_type ENUM('free', 'premium', 'breeder') DEFAULT 'free',
    status ENUM('active', 'trial', 'cancelled', 'expired') DEFAULT 'active',
    started_at DATETIME NOT NULL,
    expires_at DATETIME,
    trial_end DATETIME,
    stripe_subscription_id VARCHAR(255),
    stripe_customer_id VARCHAR(255),
    price DECIMAL(10,2),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_user_status (user_id, status),
    INDEX idx_expires_at (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table des limites quotidiennes/mensuelles
CREATE TABLE IF NOT EXISTS subscription_limits (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    limit_type VARCHAR(50) NOT NULL,
    daily_count INT DEFAULT 0,
    monthly_count INT DEFAULT 0,
    last_reset_date DATE,
    last_reset_month DATE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY unique_user_limit (user_id, limit_type),
    INDEX idx_reset_date (last_reset_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table des boosts (achats à la carte)
CREATE TABLE IF NOT EXISTS boosts (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    boost_type VARCHAR(50) NOT NULL,
    quantity INT DEFAULT 1,
    expires_at DATETIME NOT NULL,
    stripe_payment_id VARCHAR(255),
    price DECIMAL(10,2),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_user_expires (user_id, expires_at),
    INDEX idx_expires_at (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table des factures
CREATE TABLE IF NOT EXISTS invoices (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    subscription_id INT,
    invoice_number VARCHAR(50) UNIQUE NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    tax_amount DECIMAL(10,2) DEFAULT 0,
    total_amount DECIMAL(10,2) NOT NULL,
    status ENUM('pending', 'paid', 'refunded') DEFAULT 'pending',
    stripe_invoice_id VARCHAR(255),
    pdf_path VARCHAR(255),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE SET NULL,
    INDEX idx_user (user_id),
    INDEX idx_invoice_number (invoice_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Initialiser les abonnements gratuits pour les utilisateurs existants
INSERT INTO subscriptions (user_id, plan_type, status, started_at)
SELECT id, 'free', 'active', created_at
FROM users
WHERE id NOT IN (SELECT user_id FROM subscriptions);
```

---

## 🔧 Intégration dans les Controllers

### Exemple : LikeController.php

```php
// Avant de traiter un like
$subscriptionService = new SubscriptionService();

if (!$subscriptionService->canPerformAction($userId, 'swipes')) {
    Response::error('Limite quotidienne de swipes atteinte. Passez Premium pour swiper illimité.', 429);
}

if (!$subscriptionService->canPerformAction($userId, 'likes')) {
    Response::error('Limite quotidienne de likes atteinte. Passez Premium pour liker illimité.', 429);
}

// Continuer le traitement du like...
```

### Exemple : MatchController.php

```php
// Vérifier le rayon de recherche
$subscriptionService = new SubscriptionService();
$subscription = $subscriptionService->getActiveSubscription($userId);
$maxRadius = $subscriptionService->getMaxRadius($subscription['plan_type'] ?? 'free');

if ($requestedRadius > $maxRadius) {
    Response::error("Rayon maximum autorisé : {$maxRadius} km. Passez Premium pour étendre jusqu'à 200 km.", 403);
}
```

### Exemple : MessageController.php

```php
// Vérifier si l'utilisateur peut envoyer le premier message
$subscriptionService = new SubscriptionService();
$isPremium = $subscriptionService->isPremium($userId);

// Vérifier si c'est le premier message dans cette conversation
$firstMessage = $this->db->fetchOne(
    "SELECT COUNT(*) as count FROM messages WHERE conversation_id = ? AND sender_id = ?",
    [$conversationId, $userId]
);

if ($firstMessage['count'] === 0 && !$isPremium) {
    Response::error('Les utilisateurs gratuits ne peuvent pas envoyer le premier message. Passez Premium pour débloquer cette fonctionnalité.', 403);
}
```

---

## 💳 Configuration Stripe

### 1. Créer un compte Stripe

1. Aller sur https://stripe.com
2. Créer un compte (gratuit)
3. Activer le mode test
4. Récupérer les clés API (test)

### 2. Créer les produits et prix

**Dans le dashboard Stripe :**

1. **Produit "Premium Mensuel"**
   - Prix : €4.99/mois
   - Billing : Recurring (monthly)
   - Récupérer le `price_id` (ex: `price_xxxxx`)

2. **Produit "Premium Annuel"**
   - Prix : €49.99/an
   - Billing : Recurring (yearly)
   - Récupérer le `price_id`

3. **Produit "Éleveur Mensuel"**
   - Prix : €19.99/mois
   - Billing : Recurring (monthly)
   - Récupérer le `price_id`

### 3. Configuration .env

```env
# Stripe
STRIPE_SECRET_KEY=sk_test_xxxxx
STRIPE_PUBLIC_KEY=pk_test_xxxxx
STRIPE_WEBHOOK_SECRET=whsec_xxxxx

# Prix Stripe
STRIPE_PRICE_PREMIUM_MONTHLY=price_xxxxx
STRIPE_PRICE_PREMIUM_YEARLY=price_xxxxx
STRIPE_PRICE_BREEDER_MONTHLY=price_xxxxx
```

### 4. Installer la bibliothèque Stripe PHP

```bash
composer require stripe/stripe-php
```

---

## 🎨 Composants React à Créer

### 1. SubscriptionBanner.jsx

Affiche un banner pour inciter à l'upgrade quand les limites sont atteintes.

**Emplacements :**
- En haut de la page Matching (quand swipes épuisés)
- En haut de la page Likes (quand "X likes" non visibles)
- Dans le Chat (quand premier message bloqué)

### 2. SubscriptionCard.jsx

Carte affichant l'abonnement actuel et les avantages.

**Emplacements :**
- Page Profil
- Page Paramètres

### 3. UpgradeModal.jsx

Modal qui s'ouvre quand une limite est atteinte.

**Triggers :**
- Swipe #11 (limite atteinte)
- Tentative de voir qui vous a liké
- Tentative d'envoyer le premier message

### 4. BoostCard.jsx

Carte pour acheter des boosts à la carte.

**Emplacements :**
- Page Profil
- Modal d'upgrade

---

## 📄 Pages Légales à Créer

### 1. /tarifs

Page affichant tous les tarifs et plans.

**Contenu :**
- Tableau comparatif (Gratuit vs Premium vs Éleveur)
- Prix en TTC
- Avantages de chaque plan
- Bouton "Choisir ce plan"

### 2. /cgu

Conditions Générales d'Utilisation.

**Sections obligatoires :**
- Définitions
- Objet
- Acceptation des CGU
- Services proposés
- Tarifs et paiements
- Obligations des utilisateurs
- Propriété intellectuelle
- Responsabilité
- Données personnelles
- Droit de rétractation
- Litiges

### 3. /politique-confidentialite

Politique de confidentialité (RGPD).

**Sections obligatoires :**
- Données collectées
- Finalités du traitement
- Base légale
- Destinataires
- Durée de conservation
- Droits des utilisateurs
- Cookies
- Contact DPO

### 4. /conditions-vente

Conditions de vente (pour les abonnements).

**Sections obligatoires :**
- Objet
- Prix
- Modalités de paiement
- Droit de rétractation (14 jours)
- Modalités de remboursement
- Durée et renouvellement
- Résiliation
- Litiges

### 5. /mentions-legales

Mentions légales.

**Contenu :**
- Nom/raison sociale
- Adresse
- SIRET (si entreprise)
- Directeur de publication
- Hébergeur
- Contact

---

## 🔐 Sécurité & Conformité

### 1. Vérifications à Implémenter

- ✅ Vérifier les limites AVANT chaque action (pas après)
- ✅ Valider les webhooks Stripe (signature)
- ✅ Logger tous les paiements (audit)
- ✅ Ne jamais stocker les données de carte
- ✅ Chiffrer les données sensibles (stripe_customer_id)

### 2. Tests à Effectuer

- [ ] Test d'un abonnement complet (création → paiement → activation)
- [ ] Test d'annulation d'abonnement
- [ ] Test de remboursement
- [ ] Test des limites (gratuit vs premium)
- [ ] Test des webhooks Stripe
- [ ] Test de la facturation automatique
- [ ] Test de la rétractation (14 jours)

---

## 📊 Analytics à Suivre

### Métriques Clés

1. **Taux de conversion**
   - Gratuit → Premium
   - Gratuit → Éleveur
   - Premium → Éleveur

2. **Revenus**
   - MRR (Monthly Recurring Revenue)
   - ARR (Annual Recurring Revenue)
   - Churn rate (taux d'annulation)

3. **Engagement**
   - Utilisation des fonctionnalités premium
   - Achat de boosts
   - Taux de rétention premium

### Dashboard à Créer

Page admin affichant :
- Nombre d'abonnés par plan
- Revenus mensuels
- Taux de conversion
- Taux de churn
- Graphiques d'évolution

---

## 🚀 Ordre d'Implémentation Recommandé

### Semaine 1 : Backend Core
1. Migration SQL
2. SubscriptionService.php
3. Vérifications de limites dans LikeController
4. Tests unitaires

### Semaine 2 : Paiement
1. PaymentService.php
2. Intégration Stripe
3. Webhooks
4. Tests de paiement (mode test)

### Semaine 3 : Frontend
1. Composants React
2. Pages de souscription
3. Intégration dans les pages existantes
4. Tests UI

### Semaine 4 : Légal & Lancement
1. Pages légales
2. Facturation
3. Tests finaux
4. Lancement en production

---

## ⚠️ Points d'Attention

### 1. Performance

- Cache les vérifications de limites (éviter trop de requêtes DB)
- Utiliser Redis pour les compteurs quotidiens (si disponible)
- Indexer correctement les tables

### 2. Expérience Utilisateur

- Ne pas bloquer brutalement (afficher un message clair)
- Proposer l'upgrade au bon moment (pas trop tôt, pas trop tard)
- Rendre l'annulation facile (bonne réputation)

### 3. Support

- Prévoir un système de tickets pour les problèmes de paiement
- Documenter les cas d'erreur courants
- Créer une FAQ sur les abonnements

---

**Document créé le :** 2025-12-11  
**Version :** 1.0

