# 📋 Règles de Limitations Freemium - CaniMeet

**Document de référence technique pour l'implémentation des limitations**

---

## 🎯 Limites par Plan

### 🆓 GRATUIT

| Action | Limite | Reset | Message d'erreur |
|--------|--------|-------|------------------|
| **Swipes** | 10/jour | Minuit | "Vous avez utilisé vos 10 swipes du jour. Passez Premium pour swiper illimité." |
| **Likes** | 10/jour | Minuit | "Limite quotidienne de likes atteinte. Revenez demain ou passez Premium." |
| **Messages** | 50/jour | Minuit | "Limite quotidienne de messages atteinte. Revenez demain." |
| **Premier message** | ❌ Bloqué | - | "Les utilisateurs gratuits ne peuvent pas envoyer le premier message. Passez Premium pour débloquer." |
| **Voir qui vous a liké** | ❌ Bloqué | - | "Vous avez X likes ! Passez Premium pour voir qui vous a liké." |
| **Photos par animal** | 3 max | - | "Limite de 3 photos atteinte. Passez Premium pour jusqu'à 10 photos." |
| **Animaux par compte** | 1 max | - | "Limite de 1 animal atteinte. Passez Premium pour jusqu'à 3 animaux." |
| **Rayon de recherche** | 25 km max | - | "Rayon maximum : 25 km. Passez Premium pour jusqu'à 200 km." |
| **Filtres avancés** | ❌ Bloqués | - | "Filtres avancés réservés aux Premium. Passez Premium pour débloquer." |
| **Rewind** | ❌ Bloqué | - | "Rewind réservé aux Premium. Passez Premium pour annuler vos swipes." |
| **Activités créées** | 1/mois | 1er du mois | "Limite mensuelle atteinte. Passez Premium pour créer jusqu'à 5 activités/mois." |
| **Statistiques** | ❌ Bloquées | - | "Statistiques réservées aux Premium." |
| **Badge Premium** | ❌ Non | - | - |

### 💎 PREMIUM (€4.99/mois)

| Action | Limite | Reset | Message d'erreur |
|--------|--------|-------|------------------|
| **Swipes** | ✅ Illimité | - | - |
| **Likes** | ✅ Illimité | - | - |
| **Messages** | ✅ Illimité | - | - |
| **Premier message** | ✅ Autorisé | - | - |
| **Voir qui vous a liké** | ✅ Autorisé | - | - |
| **Photos par animal** | 10 max | - | "Limite de 10 photos atteinte. Passez Éleveur pour jusqu'à 20 photos." |
| **Animaux par compte** | 3 max | - | "Limite de 3 animaux atteinte. Passez Éleveur pour jusqu'à 10 animaux." |
| **Rayon de recherche** | 200 km max | - | "Rayon maximum : 200 km. Passez Éleveur pour rayon illimité." |
| **Filtres avancés** | ✅ Autorisés | - | - |
| **Rewind** | 3/jour | Minuit | "Limite quotidienne de rewinds atteinte. Revenez demain." |
| **Activités créées** | 5/mois | 1er du mois | "Limite mensuelle atteinte. Passez Éleveur pour créer illimité." |
| **Statistiques** | ✅ Autorisées | - | - |
| **Badge Premium** | ✅ Oui | - | - |

### 🏆 ÉLEVEUR (€19.99/mois)

| Action | Limite | Reset | Message d'erreur |
|--------|--------|-------|------------------|
| **Swipes** | ✅ Illimité | - | - |
| **Likes** | ✅ Illimité | - | - |
| **Messages** | ✅ Illimité | - | - |
| **Premier message** | ✅ Autorisé | - | - |
| **Voir qui vous a liké** | ✅ Autorisé | - | - |
| **Photos par animal** | 20 max | - | "Limite de 20 photos atteinte." |
| **Animaux par compte** | 10 max | - | "Limite de 10 animaux atteinte." |
| **Rayon de recherche** | ✅ Illimité | - | - |
| **Filtres avancés** | ✅ Autorisés | - | - |
| **Rewind** | 10/jour | Minuit | "Limite quotidienne de rewinds atteinte. Revenez demain." |
| **Activités créées** | ✅ Illimité | - | - |
| **Statistiques** | ✅ Autorisées | - | - |
| **Badge Éleveur** | ✅ Oui (vérifié) | - | - |

---

## 🔧 Implémentation Technique

### 1. Constantes PHP

```php
// backend/config/subscription_limits.php

const SUBSCRIPTION_LIMITS = [
    'free' => [
        'swipes' => 10,
        'likes' => 10,
        'messages' => 50,
        'photos_per_pet' => 3,
        'pets_per_account' => 1,
        'search_radius_km' => 25,
        'activities_created_per_month' => 1,
        'rewinds_per_day' => 0, // Bloqué
        'can_send_first_message' => false,
        'can_see_who_liked' => false,
        'can_use_advanced_filters' => false,
        'can_see_statistics' => false,
    ],
    'premium' => [
        'swipes' => -1, // Illimité
        'likes' => -1,
        'messages' => -1,
        'photos_per_pet' => 10,
        'pets_per_account' => 3,
        'search_radius_km' => 200,
        'activities_created_per_month' => 5,
        'rewinds_per_day' => 3,
        'can_send_first_message' => true,
        'can_see_who_liked' => true,
        'can_use_advanced_filters' => true,
        'can_see_statistics' => true,
    ],
    'breeder' => [
        'swipes' => -1,
        'likes' => -1,
        'messages' => -1,
        'photos_per_pet' => 20,
        'pets_per_account' => 10,
        'search_radius_km' => -1, // Illimité
        'activities_created_per_month' => -1,
        'rewinds_per_day' => 10,
        'can_send_first_message' => true,
        'can_see_who_liked' => true,
        'can_use_advanced_filters' => true,
        'can_see_statistics' => true,
    ],
];
```

### 2. Messages d'Erreur Standardisés

```php
// backend/config/error_messages.php

const LIMIT_ERROR_MESSAGES = [
    'swipes_limit_reached' => [
        'message' => 'Vous avez utilisé vos {limit} swipes du jour.',
        'upgrade_message' => 'Passez Premium pour swiper illimité.',
        'action' => 'upgrade_to_premium',
    ],
    'likes_limit_reached' => [
        'message' => 'Limite quotidienne de likes atteinte.',
        'upgrade_message' => 'Revenez demain ou passez Premium.',
        'action' => 'upgrade_to_premium',
    ],
    'messages_limit_reached' => [
        'message' => 'Limite quotidienne de messages atteinte.',
        'upgrade_message' => 'Revenez demain.',
        'action' => null,
    ],
    'first_message_blocked' => [
        'message' => 'Les utilisateurs gratuits ne peuvent pas envoyer le premier message.',
        'upgrade_message' => 'Passez Premium pour débloquer cette fonctionnalité.',
        'action' => 'upgrade_to_premium',
    ],
    'see_who_liked_blocked' => [
        'message' => 'Vous avez {count} likes !',
        'upgrade_message' => 'Passez Premium pour voir qui vous a liké.',
        'action' => 'upgrade_to_premium',
    ],
    'photos_limit_reached' => [
        'message' => 'Limite de {limit} photos atteinte.',
        'upgrade_message' => 'Passez Premium pour jusqu\'à 10 photos.',
        'action' => 'upgrade_to_premium',
    ],
    'pets_limit_reached' => [
        'message' => 'Limite de {limit} animal atteinte.',
        'upgrade_message' => 'Passez Premium pour jusqu\'à 3 animaux.',
        'action' => 'upgrade_to_premium',
    ],
    'radius_limit_reached' => [
        'message' => 'Rayon maximum : {limit} km.',
        'upgrade_message' => 'Passez Premium pour jusqu\'à 200 km.',
        'action' => 'upgrade_to_premium',
    ],
    'advanced_filters_blocked' => [
        'message' => 'Filtres avancés réservés aux Premium.',
        'upgrade_message' => 'Passez Premium pour débloquer.',
        'action' => 'upgrade_to_premium',
    ],
    'rewind_blocked' => [
        'message' => 'Rewind réservé aux Premium.',
        'upgrade_message' => 'Passez Premium pour annuler vos swipes.',
        'action' => 'upgrade_to_premium',
    ],
    'activities_limit_reached' => [
        'message' => 'Limite mensuelle atteinte.',
        'upgrade_message' => 'Passez Premium pour créer jusqu\'à 5 activités/mois.',
        'action' => 'upgrade_to_premium',
    ],
    'statistics_blocked' => [
        'message' => 'Statistiques réservées aux Premium.',
        'upgrade_message' => 'Passez Premium pour voir vos statistiques.',
        'action' => 'upgrade_to_premium',
    ],
];
```

### 3. Fonction de Vérification Universelle

```php
// backend/services/SubscriptionService.php

/**
 * Vérifier si une action est autorisée
 * 
 * @param int $userId
 * @param string $action (swipes, likes, messages, etc.)
 * @param array $context Données contextuelles (ex: radius, count, etc.)
 * @return array ['allowed' => bool, 'error' => string|null, 'upgrade_action' => string|null]
 */
public function checkAction($userId, $action, $context = []) {
    $subscription = $this->getActiveSubscription($userId);
    $planType = $subscription['plan_type'] ?? 'free';
    $limits = SUBSCRIPTION_LIMITS[$planType];
    
    // Vérifier les limites spécifiques
    switch ($action) {
        case 'swipe':
            return $this->checkDailyLimit($userId, 'swipes', $limits['swipes']);
            
        case 'like':
            return $this->checkDailyLimit($userId, 'likes', $limits['likes']);
            
        case 'send_message':
            // Vérifier si c'est le premier message
            if (isset($context['is_first_message']) && $context['is_first_message']) {
                if (!$limits['can_send_first_message']) {
                    return [
                        'allowed' => false,
                        'error' => LIMIT_ERROR_MESSAGES['first_message_blocked'],
                        'upgrade_action' => 'upgrade_to_premium',
                    ];
                }
            }
            return $this->checkDailyLimit($userId, 'messages', $limits['messages']);
            
        case 'see_who_liked':
            if (!$limits['can_see_who_liked']) {
                $likeCount = $this->getLikeCount($userId);
                return [
                    'allowed' => false,
                    'error' => [
                        'message' => str_replace('{count}', $likeCount, LIMIT_ERROR_MESSAGES['see_who_liked_blocked']['message']),
                        'upgrade_message' => LIMIT_ERROR_MESSAGES['see_who_liked_blocked']['upgrade_message'],
                    ],
                    'upgrade_action' => 'upgrade_to_premium',
                ];
            }
            return ['allowed' => true];
            
        case 'upload_photo':
            $petId = $context['pet_id'] ?? null;
            $currentPhotoCount = $this->getPhotoCount($petId);
            $limit = $limits['photos_per_pet'];
            
            if ($currentPhotoCount >= $limit) {
                return [
                    'allowed' => false,
                    'error' => [
                        'message' => str_replace('{limit}', $limit, LIMIT_ERROR_MESSAGES['photos_limit_reached']['message']),
                        'upgrade_message' => LIMIT_ERROR_MESSAGES['photos_limit_reached']['upgrade_message'],
                    ],
                    'upgrade_action' => 'upgrade_to_premium',
                ];
            }
            return ['allowed' => true];
            
        case 'create_pet':
            $currentPetCount = $this->getPetCount($userId);
            $limit = $limits['pets_per_account'];
            
            if ($currentPetCount >= $limit) {
                return [
                    'allowed' => false,
                    'error' => [
                        'message' => str_replace('{limit}', $limit, LIMIT_ERROR_MESSAGES['pets_limit_reached']['message']),
                        'upgrade_message' => LIMIT_ERROR_MESSAGES['pets_limit_reached']['upgrade_message'],
                    ],
                    'upgrade_action' => 'upgrade_to_premium',
                ];
            }
            return ['allowed' => true];
            
        case 'search_radius':
            $requestedRadius = $context['radius'] ?? 25;
            $maxRadius = $limits['search_radius_km'];
            
            if ($maxRadius !== -1 && $requestedRadius > $maxRadius) {
                return [
                    'allowed' => false,
                    'error' => [
                        'message' => str_replace('{limit}', $maxRadius, LIMIT_ERROR_MESSAGES['radius_limit_reached']['message']),
                        'upgrade_message' => LIMIT_ERROR_MESSAGES['radius_limit_reached']['upgrade_message'],
                    ],
                    'upgrade_action' => 'upgrade_to_premium',
                ];
            }
            return ['allowed' => true];
            
        case 'use_advanced_filters':
            if (!$limits['can_use_advanced_filters']) {
                return [
                    'allowed' => false,
                    'error' => LIMIT_ERROR_MESSAGES['advanced_filters_blocked'],
                    'upgrade_action' => 'upgrade_to_premium',
                ];
            }
            return ['allowed' => true];
            
        case 'rewind':
            if ($limits['rewinds_per_day'] === 0) {
                return [
                    'allowed' => false,
                    'error' => LIMIT_ERROR_MESSAGES['rewind_blocked'],
                    'upgrade_action' => 'upgrade_to_premium',
                ];
            }
            return $this->checkDailyLimit($userId, 'rewinds', $limits['rewinds_per_day']);
            
        case 'create_activity':
            return $this->checkMonthlyLimit($userId, 'activities_created', $limits['activities_created_per_month']);
            
        case 'see_statistics':
            if (!$limits['can_see_statistics']) {
                return [
                    'allowed' => false,
                    'error' => LIMIT_ERROR_MESSAGES['statistics_blocked'],
                    'upgrade_action' => 'upgrade_to_premium',
                ];
            }
            return ['allowed' => true];
    }
    
    return ['allowed' => true];
}

/**
 * Vérifier une limite quotidienne
 */
private function checkDailyLimit($userId, $action, $limit) {
    if ($limit === -1) {
        return ['allowed' => true];
    }
    
    $this->resetDailyLimitsIfNeeded($userId);
    
    $currentCount = $this->getDailyCount($userId, $action);
    
    if ($currentCount >= $limit) {
        $errorKey = $action . '_limit_reached';
        return [
            'allowed' => false,
            'error' => [
                'message' => str_replace('{limit}', $limit, LIMIT_ERROR_MESSAGES[$errorKey]['message'] ?? 'Limite atteinte.'),
                'upgrade_message' => LIMIT_ERROR_MESSAGES[$errorKey]['upgrade_message'] ?? 'Passez Premium.',
            ],
            'upgrade_action' => LIMIT_ERROR_MESSAGES[$errorKey]['action'] ?? 'upgrade_to_premium',
        ];
    }
    
    return ['allowed' => true];
}
```

---

## 🎨 Messages Frontend

### Composant d'Erreur Standardisé

```jsx
// src/components/Subscription/LimitError.jsx

export default function LimitError({ error, upgradeAction }) {
  return (
    <div className="limit-error">
      <div className="error-icon">⚠️</div>
      <div className="error-content">
        <p className="error-message">{error.message}</p>
        {error.upgrade_message && (
          <p className="upgrade-message">{error.upgrade_message}</p>
        )}
        {upgradeAction && (
          <button 
            className="btn btn-primary"
            onClick={() => navigate('/subscription')}
          >
            Passer Premium
          </button>
        )}
      </div>
    </div>
  );
}
```

### Utilisation dans les Controllers

```php
// Exemple dans LikeController.php

public function like() {
    $userId = $GLOBALS['current_user_id'];
    $subscriptionService = new SubscriptionService();
    
    // Vérifier la limite de swipes
    $swipeCheck = $subscriptionService->checkAction($userId, 'swipe');
    if (!$swipeCheck['allowed']) {
        Response::error($swipeCheck['error'], 429, [
            'upgrade_action' => $swipeCheck['upgrade_action'],
        ]);
    }
    
    // Vérifier la limite de likes
    $likeCheck = $subscriptionService->checkAction($userId, 'like');
    if (!$likeCheck['allowed']) {
        Response::error($likeCheck['error'], 429, [
            'upgrade_action' => $likeCheck['upgrade_action'],
        ]);
    }
    
    // Continuer le traitement...
}
```

---

## 🔄 Reset des Limites

### Quotidien (Minuit)

```php
// Cron job ou appel manuel
function resetDailyLimits() {
    $today = date('Y-m-d');
    
    $db->execute(
        "UPDATE subscription_limits 
         SET daily_count = 0, last_reset_date = ? 
         WHERE last_reset_date < ?",
        [$today, $today]
    );
}
```

### Mensuel (1er du mois)

```php
function resetMonthlyLimits() {
    $firstOfMonth = date('Y-m-01');
    
    $db->execute(
        "UPDATE subscription_limits 
         SET monthly_count = 0, last_reset_month = ? 
         WHERE last_reset_month < ?",
        [$firstOfMonth, $firstOfMonth]
    );
}
```

---

## 📊 Monitoring des Limites

### Dashboard Admin

Afficher :
- Nombre d'utilisateurs ayant atteint chaque limite
- Taux de conversion après limite atteinte
- Limites les plus fréquemment atteintes
- Temps moyen avant upgrade après limite

---

**Document créé le :** 2025-12-11  
**Version :** 1.0

