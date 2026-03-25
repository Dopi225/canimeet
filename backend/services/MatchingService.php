<?php
/**
 * Service de matching — INWOOF
 *
 * Ce service calcule un score de compatibilité entre profils d’animaux et applique
 * des règles de proximité et de tri. Les critères exacts et leurs pondérations
 * peuvent évoluer, mais l’API vise à rester stable et compréhensible.
 *
 * Principaux signaux pris en compte (non exhaustif) :
 * - Type / race
 * - Distance géographique (formule Haversine)
 * - Âge
 * - Stérilisation
 * - Caractère dominant
 * - Taille / poids
 * - Cycle de chaleur (si renseigné)
 * - Préférences côté animal
 *
 * @package Services
 */

require_once __DIR__ . '/../utils/Geo.php';
require_once __DIR__ . '/../controllers/BlockController.php';
require_once __DIR__ . '/../core/SecurityService.php';

class MatchingService {
    // NOTE UX/Produit:
    // - La distance n'est jamais une barrière d'affichage côté utilisateur.
    // - Cette valeur sert uniquement de "bucket" de proximité pour le tri (signal interne).
    private const FREE_MIN_DISTANCE_KM = 30;
    private const FREE_CITY_TEASER_INTERVAL = 3600; // 1h
    private const FREE_NEARBY_TEASER_INTERVAL = 1800; // 30 min
    private const ABSOLUTE_MAX_DISTANCE_KM = 200;
    // Buckets de proximité (signal interne) – feed en couches sans barrière d'affichage.
    private const GEO_NEAR_KM = 15;
    private const GEO_MID_KM = 50;
    private const GEO_FAR_KM = 120;

    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    /**
     * Statistiques globales pour l'admin (pets, matches, likes).
     *
     * @return array{total_pets: int, total_matches: int, total_likes: int}
     */
    public function getAdminStats() {
        $totalPets = (int)$this->db->fetchOne("SELECT COUNT(*) as c FROM pets")['c'];
        $totalMatches = (int)$this->db->fetchOne("SELECT COUNT(*) as c FROM matches")['c'];
        $totalLikes = (int)$this->db->fetchOne("SELECT COUNT(*) as c FROM likes")['c'];
        return [
            'total_pets' => $totalPets,
            'total_matches' => $totalMatches,
            'total_likes' => $totalLikes,
        ];
    }

    /**
     * Flag global (source: backend/config/config.php -> constante `PHASE_1`)
     *
     * Ce flag active un mode alternatif de sélection des profils (logique “deux couches” + limites)
     * destiné à ajuster le comportement du feed sans modifier le chemin principal.
     */
    private function isPhase1Enabled() {
        return defined('PHASE_1') && PHASE_1 === true;
    }

    /**
     * Récupère la config associée au flag `PHASE_1` depuis config.php (avec cache statique).
     * Note : on consomme le système de configuration existant tel quel.
     */
    private function getPhase1Config() {
        static $phase1 = null;
        if ($phase1 !== null) return $phase1;

        try {
            $config = require __DIR__ . '/../config/config.php';
            $phase1 = $config['phase_1'] ?? [];
        } catch (Exception $e) {
            // Fallback ultra-safe (pas de crash) – valeurs par défaut conservatrices
            $phase1 = [
                'enabled' => false,
                'local_radius_km' => 15,
                'max_profiles_per_session' => 10,
                'local_min' => 2,
                'local_max' => 4,
                'max_distance_km' => self::ABSOLUTE_MAX_DISTANCE_KM,
            ];
        }

        return $phase1;
    }

    /**
     * Weighted sampling sans remise.
     *
     * Utilisé pour sélectionner un sous-ensemble de profils dans un pool de candidats, avec une
     * pondération configurable (ex. selon des attributs du profil).
     *
     * @param array $items
     * @param int $count
     * @param callable $weightFn function(array $item): int|float
     * @return array
     */
    private function weightedSample(array $items, $count, callable $weightFn) {
        $count = (int)$count;
        if ($count <= 0 || empty($items)) return [];

        $pool = array_values($items);
        $selected = [];

        while (!empty($pool) && count($selected) < $count) {
            $weights = [];
            $total = 0.0;
            foreach ($pool as $idx => $item) {
                $w = (float)$weightFn($item);
                if ($w < 0) $w = 0;
                $weights[$idx] = $w;
                $total += $w;
            }

            // Si tous les poids sont 0, fallback sur sampling uniforme
            if ($total <= 0) {
                $randIdx = array_rand($pool);
                $selected[] = $pool[$randIdx];
                array_splice($pool, (int)$randIdx, 1);
                continue;
            }

            $r = mt_rand() / mt_getrandmax() * $total;
            $acc = 0.0;
            $pickedIdx = null;
            foreach ($weights as $idx => $w) {
                $acc += $w;
                if ($r <= $acc) {
                    $pickedIdx = $idx;
                    break;
                }
            }
            if ($pickedIdx === null) {
                $pickedIdx = array_key_last($pool);
            }

            $selected[] = $pool[$pickedIdx];
            array_splice($pool, (int)$pickedIdx, 1);
        }

        return $selected;
    }

    /**
     * Calcule le score de compatibilité entre deux animaux (0-100)
     * 
     * Algorithme de scoring :
     * - Type identique : 20 points
     * - Race identique : 15 points
     * - Distance : 0-20 points (0 km = 20 pts, 50+ km = 0 pts)
     * - Âge compatible : 0-10 points (voir calculateAgeCompatibility)
     * - Stérilisation : 5-10 points
     * - Caractère dominant : 0-15 points
     * - Taille compatible : 0-10 points (basé sur la différence de poids)
     * - Cycle de chaleur : 0-10 points (voir calculateHeatCompatibility)
     * - Préférences : 0-30 points (type + taille)
     * 
     * Score maximum : 100 points
     * 
     * @param int $pet1Id ID du premier animal
     * @param int $pet2Id ID du deuxième animal
     * @param float|null $distanceKm Distance en kilomètres (calculée via Haversine)
     * @return int Score de compatibilité entre 0 et 100
     */
    public function calculateCompatibility($pet1Id, $pet2Id, $distanceKm = null) {
        // Optimisation : sélectionner uniquement les colonnes nécessaires pour le calcul de compatibilité
        $pet1 = $this->db->fetchOne(
            "SELECT id, type, breed, age, weight, is_sterilized, is_dominant, is_pedigree 
             FROM pets WHERE id = ?", 
            [$pet1Id]
        );
        $pet2 = $this->db->fetchOne(
            "SELECT id, type, breed, age, weight, is_sterilized, is_dominant, is_pedigree 
             FROM pets WHERE id = ?", 
            [$pet2Id]
        );
        
        if (!$pet1 || !$pet2) {
            return 0;
        }

        $score = 0;
        $maxScore = 100;

        // Type (20 points) - Les animaux du même type sont plus compatibles
        if ($pet1['type'] === $pet2['type']) {
            $score += 20;
        }

        // Race (15 points) - Même race = meilleure compatibilité génétique
        if ($pet1['breed'] && $pet2['breed'] && $pet1['breed'] === $pet2['breed']) {
            $score += 15;
        }

        // Distance (20 points) - Utilisation de la formule Haversine
        // Plus les animaux sont proches, plus le score est élevé
        // Formule linéaire : 0 km = 20 points, 50 km = 0 points
        if ($distanceKm !== null && $distanceKm >= 0) {
            // Calcul linéaire inversé : score diminue avec la distance
            // distanceKm / 50 donne un ratio (0 à 1+), on le limite à 1
            // 20 - (20 * ratio) donne un score décroissant
            $distanceScore = max(0, 20 - (20 * min(1, $distanceKm / 50)));
            $score += $distanceScore;
        }

        // Âge (10 points) - Comparaison des âges pour compatibilité
        // Voir calculateAgeCompatibility() pour les détails
        $ageScore = $this->calculateAgeCompatibility($pet1['age'], $pet2['age']);
        $score += $ageScore;

        // Stérilisation (10 points) - Important pour éviter les reproductions non désirées
        // Les deux stérilisés = meilleur score (sécurité)
        // Aucun stérilisé = score moyen (reproduction possible)
        if ($pet1['is_sterilized'] && $pet2['is_sterilized']) {
            $score += 10;
        } elseif (!$pet1['is_sterilized'] && !$pet2['is_sterilized']) {
            $score += 5;
        }

        // Caractère dominant (15 points) - Deux animaux dominants = meilleure interaction
        if ($pet1['is_dominant'] && $pet2['is_dominant']) {
            $score += 15;
        }

        // Taille (10 points) - Différence de taille acceptable
        // Calcul basé sur le ratio de différence de poids
        // Plus la différence est petite, plus le score est élevé
        if ($pet1['weight'] && $pet2['weight']) {
            $weightDiff = abs($pet1['weight'] - $pet2['weight']);
            $maxWeight = max($pet1['weight'], $pet2['weight']);
            if ($maxWeight > 0) {
                // Ratio : 1 = identique, 0 = très différent
                $weightRatio = 1 - ($weightDiff / $maxWeight);
                $score += 10 * $weightRatio;
            }
        }

        // Cycle de chaleur (10 points) - Bonus si périodes compatibles pour reproduction
        // Voir calculateHeatCompatibility() pour les détails
        $heatScore = $this->calculateHeatCompatibility($pet1Id, $pet2Id);
        $score += $heatScore;

        // Préférences (30+ points) - Respect des préférences utilisateur
        // Type préféré : 10 points par animal (max 20)
        // Taille préférée : 5 points par animal (max 10)
        // Activités souhaitées : jusqu'à 15 points (overlap)
        // Optimisation : sélectionner uniquement les colonnes nécessaires
        // Gestion de la colonne optionnelle preferred_activities
        $sqlPrefsWithActivities = "SELECT preferred_size, preferred_age_min, preferred_age_max, preferred_type, 
                    preferred_gender, preferred_breeds, preferred_activities 
             FROM pet_preferences WHERE pet_id = ?";
        $sqlPrefsWithoutActivities = "SELECT preferred_size, preferred_age_min, preferred_age_max, preferred_type, 
                    preferred_gender, preferred_breeds 
             FROM pet_preferences WHERE pet_id = ?";
        
        $pref1 = $this->db->fetchOneSafe(
            $sqlPrefsWithActivities,
            $sqlPrefsWithoutActivities,
            [$pet1Id],
            'pet_preferences',
            'preferred_activities'
        );
        $pref2 = $this->db->fetchOneSafe(
            $sqlPrefsWithActivities,
            $sqlPrefsWithoutActivities,
            [$pet2Id],
            'pet_preferences',
            'preferred_activities'
        );
        
        // Ajouter preferred_activities avec valeur par défaut si la colonne n'existe pas
        if ($pref1 && !isset($pref1['preferred_activities'])) {
            $pref1['preferred_activities'] = [];
        }
        if ($pref2 && !isset($pref2['preferred_activities'])) {
            $pref2['preferred_activities'] = [];
        }

        // Normaliser les champs JSON éventuels (peuvent être renvoyés comme chaînes)
        if ($pref1) {
            if (isset($pref1['preferred_activities']) && is_string($pref1['preferred_activities'])) {
                $pref1['preferred_activities'] = json_decode($pref1['preferred_activities'], true) ?: [];
            }
        }
        if ($pref2) {
            if (isset($pref2['preferred_activities']) && is_string($pref2['preferred_activities'])) {
                $pref2['preferred_activities'] = json_decode($pref2['preferred_activities'], true) ?: [];
            }
        }

        if ($pref1 && $pref2) {
            // Type préféré - Vérifie si le type de l'autre animal correspond aux préférences
            if ($pref1['preferred_type'] === 'any' || $pref1['preferred_type'] === $pet2['type']) {
                $score += 10;
            }
            if ($pref2['preferred_type'] === 'any' || $pref2['preferred_type'] === $pet1['type']) {
                $score += 10;
            }

            // Taille préférée - Compare les catégories de taille (small/medium/large)
            $size1 = $this->getSizeCategory($pet1['weight']);
            $size2 = $this->getSizeCategory($pet2['weight']);
            
            if ($pref1['preferred_size'] === 'any' || $pref1['preferred_size'] === $size2) {
                $score += 5;
            }
            if ($pref2['preferred_size'] === 'any' || $pref2['preferred_size'] === $size1) {
                $score += 5;
            }

            // Activités souhaitées (jusqu'à 15 points)
            $activities1 = [];
            $activities2 = [];
            if (isset($pref1['preferred_activities'])) {
                $activities1 = is_array($pref1['preferred_activities'])
                    ? $pref1['preferred_activities']
                    : [];
            }
            if (isset($pref2['preferred_activities'])) {
                $activities2 = is_array($pref2['preferred_activities'])
                    ? $pref2['preferred_activities']
                    : [];
            }

            if (!empty($activities1) && !empty($activities2)) {
                $intersection = array_values(array_unique(array_intersect($activities1, $activities2)));
                if (!empty($intersection)) {
                    $union = array_values(array_unique(array_merge($activities1, $activities2)));
                    $overlapRatio = count($union) > 0 ? (count($intersection) / count($union)) : 0;
                    // Overlap parfait = +15 pts, un peu d'overlap = bonus plus faible
                    $score += 15 * $overlapRatio;
                }
            }
        }

        // Pédigrée (jusqu'à 5 points) – léger bonus si les deux ont le même statut
        if (isset($pet1['is_pedigree'], $pet2['is_pedigree'])) {
            $p1 = (bool)$pet1['is_pedigree'];
            $p2 = (bool)$pet2['is_pedigree'];
            if ($p1 && $p2) {
                $score += 5; // deux animaux LOF / pedigree
            } elseif (!$p1 && !$p2) {
                $score += 2; // profils similaires sans pedigree
            }
        }

        // Bonus de qualité : Si le score est déjà élevé (>70), ajouter un petit bonus pour la cohérence
        // Cela permet de mieux différencier les très bons matches
        if ($score > 70) {
            $score = min($score + 2, $maxScore); // Bonus de 2 points pour les matches excellents
        }

        // Limiter le score à 100 maximum
        return min((int)round($score), $maxScore);
    }

    /**
     * Calcule la compatibilité basée sur l'âge des animaux
     * 
     * Algorithme :
     * - Différence de 0 ans : 10 points (même âge = idéal)
     * - Différence de 1-2 ans : 8 points (très compatible)
     * - Différence de 3-5 ans : 5 points (compatible)
     * - Différence de 6+ ans : Score décroissant (moins compatible)
     * 
     * L'âge est extrait depuis une chaîne de caractères (ex: "3 ans" -> 3)
     * 
     * @param string|null $age1 Âge du premier animal (format libre, ex: "3 ans")
     * @param string|null $age2 Âge du deuxième animal (format libre, ex: "5 ans")
     * @return int Score de compatibilité d'âge (0-10)
     */
    private function calculateAgeCompatibility($age1, $age2) {
        if (!$age1 || !$age2) {
            return 5; // Score neutre si âge non renseigné
        }

        // Extraire les nombres d'années depuis les chaînes (ex: "3 ans" -> 3)
        // Utilise une expression régulière pour trouver le premier nombre
        preg_match('/(\d+)/', $age1, $matches1);
        preg_match('/(\d+)/', $age2, $matches2);
        
        if (empty($matches1) || empty($matches2)) {
            return 5; // Si on ne peut pas extraire l'âge, score neutre
        }

        $years1 = (int)$matches1[1];
        $years2 = (int)$matches2[1];
        
        $ageDiff = abs($years1 - $years2);
        
        // Plus la différence est petite, plus le score est élevé
        // Les animaux du même âge ou d'âge proche sont plus compatibles
        if ($ageDiff === 0) {
            return 10; // Même âge = score maximum
        } elseif ($ageDiff <= 2) {
            return 8; // Différence de 1-2 ans = très compatible
        } elseif ($ageDiff <= 5) {
            return 5; // Différence de 3-5 ans = compatible
        } else {
            // Différence de 6+ ans = score décroissant
            return max(0, 5 - ($ageDiff - 5));
        }
    }

    /**
     * Calcule la compatibilité basée sur les cycles de chaleur
     * 
     * Algorithme pour la reproduction :
     * - Si aucun suivi activé : score neutre (5 points)
     * - Si deux femelles : score neutre (pas de reproduction)
     * - Si mâle + femelle avec suivi :
     *   - Prochaine période dans 0-7 jours : 10 points (période optimale)
     *   - Prochaine période dans 8-14 jours : 7 points (période proche)
     *   - Prochaine période dans 15-30 jours : 5 points (score neutre)
     *   - Plus de 30 jours : 5 points (score neutre)
     * 
     * Cette fonction est importante pour les éleveurs qui cherchent
     * à faire reproduire leurs animaux au bon moment.
     * 
     * @param int $pet1Id ID du premier animal
     * @param int $pet2Id ID du deuxième animal
     * @return int Score de compatibilité de cycle (0-10)
     */
    private function calculateHeatCompatibility($pet1Id, $pet2Id) {
        // Optimisation : sélectionner uniquement les colonnes nécessaires
        $heat1 = $this->db->fetchOne(
            "SELECT is_female, is_tracking, next_heat_period FROM heat_periods WHERE pet_id = ?", 
            [$pet1Id]
        );
        $heat2 = $this->db->fetchOne(
            "SELECT is_female, is_tracking, next_heat_period FROM heat_periods WHERE pet_id = ?", 
            [$pet2Id]
        );

        // Si aucun des deux ne suit les périodes, score neutre
        if ((!$heat1 || !$heat1['is_tracking']) && (!$heat2 || !$heat2['is_tracking'])) {
            return 5;
        }

        // Si un seul suit, score neutre (besoin des deux pour calculer)
        if ((!$heat1 || !$heat1['is_tracking']) || (!$heat2 || !$heat2['is_tracking'])) {
            return 5;
        }

        // Si les deux suivent et que ce sont des femelles, vérifier la compatibilité
        if ($heat1['is_female'] && $heat2['is_female']) {
            // Deux femelles = pas de reproduction possible, score neutre
            return 5;
        }

        // Si un mâle et une femelle, vérifier si les périodes sont compatibles
        // C'est le cas le plus intéressant pour la reproduction
        if (($heat1['is_female'] && !$heat2['is_female']) || (!$heat1['is_female'] && $heat2['is_female'])) {
            // Identifier la femelle
            $femaleHeat = $heat1['is_female'] ? $heat1 : $heat2;
            
            if ($femaleHeat['next_heat_period']) {
                $nextHeat = new DateTime($femaleHeat['next_heat_period']);
                $now = new DateTime();
                $daysUntilHeat = $now->diff($nextHeat)->days;
                
                // Bonus si la prochaine période est dans les 7 prochains jours (période optimale)
                // C'est le moment idéal pour la reproduction
                if ($daysUntilHeat <= 7 && $daysUntilHeat >= 0) {
                    return 10; // Bonus maximum - période optimale
                } elseif ($daysUntilHeat <= 14) {
                    return 7; // Bonus moyen - période proche
                } elseif ($daysUntilHeat <= 30) {
                    return 5; // Score neutre - période dans le mois
                }
            }
        }

        return 5; // Score neutre par défaut
    }

    /**
     * Détermine la catégorie de taille d'un animal basée sur son poids
     * 
     * Catégories :
     * - Small (petit) : < 10 kg
     * - Medium (moyen) : 10-25 kg
     * - Large (grand) : >= 25 kg
     * 
     * Utilisé pour comparer les préférences de taille entre animaux.
     * 
     * @param float|null $weight Poids de l'animal en kg
     * @return string Catégorie de taille : 'small', 'medium', ou 'large'
     */
    private function getSizeCategory($weight) {
        if (!$weight) return 'medium'; // Par défaut si poids non renseigné
        if ($weight < 10) return 'small'; // Petit animal (< 10 kg)
        if ($weight < 25) return 'medium'; // Animal moyen (10-25 kg)
        return 'large'; // Grand animal (>= 25 kg)
    }

    /**
     * Trouve les animaux potentiellement compatibles pour un animal donné
     *
     * Algorithme de recherche amélioré avec priorité ville → distance → élargissement → fallback national :
     * 1. Récupère les préférences de l'animal
     * 2. Récupère la localisation et les paramètres de distance de l'utilisateur
     * 3. Détermine automatiquement la ville de l'utilisateur (depuis sa localisation)
     * 4. PRIORITÉ 1 : Filtre d'abord par ville (même ville que l'utilisateur)
     * 5. PRIORITÉ 2 : Si aucun résultat, étend au rayon défini par l'utilisateur
     * 6. PRIORITÉ 3 : Si aucun résultat, élargit progressivement (10km → 25km → 50km → 100km → 200km)
     * 7. PRIORITÉ 4 : Si même à 200km rien, affiche tous les profils disponibles (sauf likés et passés de session)
     * 8. NOUVEAU : Pour les nouveaux utilisateurs (< 7 jours), élargissement automatique des critères
     * 9. Filtre les animaux par :
     *    - Type (si préférence spécifiée, mais relâché pour nouveaux utilisateurs)
     *    - Âge (si préférence spécifiée, mais relâché pour nouveaux utilisateurs)
     *    - Distance maximale (paramètre utilisateur)
     *    - Ville (priorité sur la distance)
     *    - Exclusion des animaux déjà likés (is_liked = 1)
     * 10. Calcule le score de compatibilité pour chaque animal
     * 11. Trie par score décroissant
     *
     * Optimisation : Récupère 2x plus d'animaux que demandé pour compenser
     * les filtres par distance et âge qui peuvent exclure des résultats.
     *
     * @param int $petId ID de l'animal pour lequel chercher des matches
     * @param int $limit Nombre maximum de résultats à retourner
     * @param int $offset Offset pour la pagination
     * @param string|null $cityFilter Nom de la ville pour filtrer (optionnel, si null utilise la ville de l'utilisateur)
     * @param int|null $maxDistanceFilter Distance maximale en km (optionnel, si null utilise les paramètres utilisateur)
     * @param bool $forceRefresh Forcer le refresh du cache
     * @param bool $allowAllProfiles Si true, ignore la distance et affiche tous les profils (sauf likés) après échec à 200km
     * @return array Liste des animaux potentiels avec leur score de compatibilité et métadonnées
     */
    public function findPotentialMatches($petId, $limit = 20, $offset = 0, $cityFilter = null, $maxDistanceFilter = null, $forceRefresh = false, $allowAllProfiles = false) {
        // ============================================================
        // Mode alternatif (flag `PHASE_1`) : sélection en 2 couches + limite de profils par réponse
        // ============================================================
        // IMPORTANT : ne pas modifier le comportement du chemin principal lorsque ce mode est désactivé.
        if ($this->isPhase1Enabled()) {
            return $this->findPotentialMatchesPhase1($petId, $limit, $cityFilter, $maxDistanceFilter, $forceRefresh);
        }

        // Optimisation : utiliser le cache pour les données fréquemment accédées
        // Cache key basé sur les paramètres de recherche (inclure maxDistanceFilter)
        $cacheKey = "potential_matches_{$petId}_{$limit}_{$offset}_" . md5(($cityFilter ?? '') . '_' . ($maxDistanceFilter ?? ''));
        
        // Vérifier le cache (TTL de 5 minutes pour les résultats de matching)
        // Si forceRefresh est true, on ignore le cache (utile après un swipe)
        if (!$forceRefresh) {
            $cached = Cache::get($cacheKey);
            if ($cached !== null) {
                // Le cache contient seulement les pets, on doit reconstruire la structure complète
                // Note: les métadonnées ne sont pas mises en cache car elles dépendent du contexte
                return [
                    'pets' => $cached,
                    'metadata' => [
                        'city_filter_applied' => false,
                        'fallback_to_radius' => false,
                        'total_found' => count($cached)
                    ]
                ];
            }
        }
        
        // Optimisation : sélectionner uniquement les colonnes nécessaires
        $pet = $this->db->fetchOne(
            "SELECT id, user_id, type, gender, breed, age, weight, is_sterilized, has_vaccines, is_dominant, is_pedigree 
             FROM pets WHERE id = ?", 
            [$petId]
        );
        if (!$pet) {
            return [];
        }

        $userId = $pet['user_id'];

        // Déterminer le statut d’abonnement (utilisé pour certaines règles et priorités de tri)
        require_once __DIR__ . '/SubscriptionService.php';
        $subscriptionService = new SubscriptionService();
        $isPremiumUser = $subscriptionService->isPremium($userId);

        // NOUVEAU : Détecter si c'est un nouvel utilisateur (< 7 jours d'inscription)
        // Pour les nouveaux utilisateurs, on élargit automatiquement les critères de matching
        $isNewUser = false;
        try {
            $userCreatedAt = $this->db->fetchOne(
                "SELECT created_at FROM users WHERE id = ?",
                [$userId]
            );
            if ($userCreatedAt) {
                $userAgeDays = (time() - strtotime($userCreatedAt['created_at'])) / (60 * 60 * 24);
                $isNewUser = $userAgeDays < 7; // Moins de 7 jours
            }
        } catch (Exception $e) {
            // En cas d'erreur, considérer comme utilisateur établi (pas de crash)
            $isNewUser = false;
        }
        // Optimisation : sélectionner uniquement les colonnes nécessaires
        // Gestion de la colonne optionnelle preferred_activities
        $sqlPrefsWithActivities = "SELECT id, pet_id, preferred_size, preferred_age_min, preferred_age_max, preferred_type, 
                    preferred_gender, preferred_breeds, preferred_activities 
             FROM pet_preferences WHERE pet_id = ?";
        $sqlPrefsWithoutActivities = "SELECT id, pet_id, preferred_size, preferred_age_min, preferred_age_max, preferred_type, 
                    preferred_gender, preferred_breeds 
             FROM pet_preferences WHERE pet_id = ?";
        
        $preferences = $this->db->fetchOneSafe(
            $sqlPrefsWithActivities,
            $sqlPrefsWithoutActivities,
            [$petId],
            'pet_preferences',
            'preferred_activities'
        );
        
        // Ajouter preferred_activities avec valeur par défaut si la colonne n'existe pas
        if ($preferences && !isset($preferences['preferred_activities'])) {
            $preferences['preferred_activities'] = [];
        }
        
        // Récupérer la localisation de l'utilisateur actuel pour calculer les distances
        $userLocation = $this->db->fetchOne(
            "SELECT latitude, longitude, city, address_validated FROM locations WHERE user_id = ?",
            [$userId]
        );

        // Déchiffrer les coords si nécessaires (vie privée) – best-effort
        $userLat = null;
        $userLng = null;
        if ($userLocation) {
            $decLat = SecurityService::decrypt($userLocation['latitude'] ?? null);
            $decLng = SecurityService::decrypt($userLocation['longitude'] ?? null);

            if ($decLat !== false && is_numeric($decLat)) $userLat = (float)$decLat;
            elseif (isset($userLocation['latitude']) && is_numeric($userLocation['latitude'])) $userLat = (float)$userLocation['latitude'];

            if ($decLng !== false && is_numeric($decLng)) $userLng = (float)$decLng;
            elseif (isset($userLocation['longitude']) && is_numeric($userLocation['longitude'])) $userLng = (float)$userLocation['longitude'];

            $userLocation['latitude'] = $userLat;
            $userLocation['longitude'] = $userLng;
        }
        
        // Récupérer les paramètres de distance de l'utilisateur
        // max_distance définit le rayon de recherche en kilomètres
        $userSettings = $this->db->fetchOne(
            "SELECT max_distance FROM user_settings WHERE user_id = ?",
            [$userId]
        );
        // Utiliser le filtre fourni ou les paramètres utilisateur
        $maxDistance = $maxDistanceFilter ?? ($userSettings['max_distance'] ?? 50); // Par défaut 50 km
        $maxDistance = $this->clampMaxSearchDistance($maxDistance);
        
        // Si aucun filtre de ville n'est fourni, utiliser la ville de l'utilisateur par défaut
        if ($cityFilter === null && $userLocation && !empty($userLocation['city'])) {
            $cityFilter = trim($userLocation['city']);
        }

        // Construire la requête SQL avec filtres de base
        $where = "p.id != ? AND p.user_id != ? AND p.is_active = 1";
        $params = [$petId, $userId];

        // Exclure les pets des utilisateurs bloqués
        $blockedUserIds = BlockController::getBlockedUserIds($userId);
        if (!empty($blockedUserIds)) {
            $placeholders = implode(',', array_fill(0, count($blockedUserIds), '?'));
            $where .= " AND p.user_id NOT IN ($placeholders)";
            $params = array_merge($params, $blockedUserIds);
        }

        // Filtrer par type si préférence spécifiée (évite les chiens si on cherche des chats)
        if ($preferences && $preferences['preferred_type'] !== 'any') {
            $where .= " AND p.type = ?";
            $params[] = $preferences['preferred_type'];
        }

        // Filtrer par sexe si préférence spécifiée (important pour la reproduction)
        if ($preferences && isset($preferences['preferred_gender']) && $preferences['preferred_gender'] !== 'any') {
            $where .= " AND p.gender = ?";
            $params[] = $preferences['preferred_gender'];
        }

        // Filtrer par âge si préférence spécifiée
        // Note: L'âge est stocké comme VARCHAR, donc on ne peut pas filtrer directement en SQL
        // On filtrera après récupération avec extractAgeFromString()
        if ($preferences && $preferences['preferred_age_min'] !== null && $preferences['preferred_age_max'] !== null) {
            // Filtrage fait plus tard dans la boucle
        }

        // Exclure les animaux déjà swipés (likés OU dislikés)
        // Un animal swipé ne doit PLUS JAMAIS réapparaître dans le flux
        // IMPORTANT :
        // - Les likes positifs (is_liked = 1) doivent exclure définitivement un profil
        //   des suggestions (déjà vu et apprécié).
        // - Les "pass" (is_liked = 0) NE doivent PAS exclure définitivement un profil :
        //   l'utilisateur doit pouvoir les revoir plus tard (ex: à une prochaine session
        //   ou quand il n'y a plus de nouveaux profils).
        //
        // On ne filtre donc ici QUE les likes positifs. Les passes sont gérés côté frontend
        // (usePassedPets) pour la session courante uniquement.
        $swipedPets = $this->db->fetchAll(
            "SELECT to_pet_id FROM likes WHERE from_pet_id = ? AND is_liked = 1",
            [$petId]
        );
        $swipedIds = array_column($swipedPets, 'to_pet_id');
        if (!empty($swipedIds)) {
            $placeholders = implode(',', array_fill(0, count($swipedIds), '?'));
            $where .= " AND p.id NOT IN ($placeholders)";
            $params = array_merge($params, $swipedIds);
        }

        // Sélection en couches :
        // 1) Même ville (si disponible)
        // 2) Pool élargi pour "villes voisines" (priorisé via distance en post-traitement)
        // 3) Fallback global si nécessaire (sans barrière)
        $pets = [];
        $additionalPool = [];
        $citySearchAttempted = false;
        $radiusSearchAttempted = false;
        $searchStrategy = 'none'; // 'city', 'radius', 'extended', 'all'
        
        // PRIORITÉ 1 : Recherche par ville (si filtre de ville disponible)
        if ($cityFilter && !empty(trim($cityFilter)) && !$allowAllProfiles) {
            $citySearchAttempted = true;
            $searchStrategy = 'city';
            $cityWhere = $where . " AND EXISTS (
                SELECT 1 FROM locations l 
                WHERE l.user_id = u.id 
                AND LOWER(TRIM(l.city)) = LOWER(?)
            )";
            
            $pets = $this->db->fetchAll(
                "SELECT p.id, p.user_id, p.name, p.type, p.gender, p.breed, p.age, p.weight, p.height, 
                        p.color, p.description, p.is_sterilized, p.has_vaccines, p.is_dominant, 
                        p.is_active, p.is_pedigree, p.profile_picture_url, p.created_at, p.updated_at,
                        COALESCE(p.is_matching_active, 0) as is_matching_active,
                        u.id as owner_user_id 
                 FROM pets p 
                 JOIN users u ON p.user_id = u.id 
                 WHERE $cityWhere
                 ORDER BY p.created_at DESC 
                 LIMIT ? OFFSET ?",
                array_merge($params, [trim($cityFilter), $limit * 2, $offset])
            );
        }
        
        // PRIORITÉ 2 : Si aucun résultat par ville (ou deck trop petit), compléter avec un pool élargi.
        // On ne filtre pas par distance ici : elle sert uniquement au tri.
        if ((empty($pets) && $citySearchAttempted && !$allowAllProfiles) || ($citySearchAttempted && !$allowAllProfiles && count($pets) < ($limit * 2))) {
            $radiusSearchAttempted = true;
            $searchStrategy = 'radius';
            // Recherche élargie (sans filtre de ville)
            $additionalPool = $this->db->fetchAll(
                "SELECT p.id, p.user_id, p.name, p.type, p.gender, p.breed, p.age, p.weight, p.height, 
                        p.color, p.description, p.is_sterilized, p.has_vaccines, p.is_dominant, 
                        p.is_active, p.is_pedigree, p.profile_picture_url, p.created_at, p.updated_at,
                        COALESCE(p.is_matching_active, 0) as is_matching_active,
                        u.id as owner_user_id 
                 FROM pets p 
                 JOIN users u ON p.user_id = u.id 
                 WHERE $where
                 ORDER BY p.created_at DESC 
                 LIMIT ? OFFSET ?",
                array_merge($params, [$limit * 3, $offset])
            );
        } elseif (empty($pets) && !$citySearchAttempted && !$allowAllProfiles) {
            // Si pas de filtre de ville, recherche normale dans le rayon
            $radiusSearchAttempted = true;
            $searchStrategy = 'radius';
            $pets = $this->db->fetchAll(
                "SELECT p.id, p.user_id, p.name, p.type, p.gender, p.breed, p.age, p.weight, p.height, 
                        p.color, p.description, p.is_sterilized, p.has_vaccines, p.is_dominant, 
                        p.is_active, p.is_pedigree, p.profile_picture_url, p.created_at, p.updated_at,
                        COALESCE(p.is_matching_active, 0) as is_matching_active,
                        u.id as owner_user_id 
                 FROM pets p 
                 JOIN users u ON p.user_id = u.id 
                 WHERE $where
                 ORDER BY p.created_at DESC 
                 LIMIT ? OFFSET ?",
                array_merge($params, [$limit * 2, $offset])
            );
        }
        
        // PRIORITÉ 3 : FALLBACK CRITIQUE - Si toujours aucun résultat, élargir les filtres de préférences
        // Ceci garantit que les nouveaux utilisateurs voient TOUJOURS des profils
        if (empty($pets) && empty($additionalPool)) {
            // Relâcher les filtres de préférences pour garantir des résultats
            $fallbackWhere = "p.id != ? AND p.user_id != ? AND p.is_active = 1";
            $fallbackParams = [$petId, $userId];
            
            // Exclure uniquement les utilisateurs bloqués et les likes positifs
            if (!empty($blockedUserIds)) {
                $placeholders = implode(',', array_fill(0, count($blockedUserIds), '?'));
                $fallbackWhere .= " AND p.user_id NOT IN ($placeholders)";
                $fallbackParams = array_merge($fallbackParams, $blockedUserIds);
            }
            
            if (!empty($swipedIds)) {
                $placeholders = implode(',', array_fill(0, count($swipedIds), '?'));
                $fallbackWhere .= " AND p.id NOT IN ($placeholders)";
                $fallbackParams = array_merge($fallbackParams, $swipedIds);
            }
            
            // Ne plus filtrer par type/gender si aucun résultat
            $searchStrategy = 'fallback';
            $pets = $this->db->fetchAll(
                "SELECT p.id, p.user_id, p.name, p.type, p.gender, p.breed, p.age, p.weight, p.height, 
                        p.color, p.description, p.is_sterilized, p.has_vaccines, p.is_dominant, 
                        p.is_active, p.is_pedigree, p.profile_picture_url, p.created_at, p.updated_at,
                        COALESCE(p.is_matching_active, 0) as is_matching_active,
                        u.id as owner_user_id 
                 FROM pets p 
                 JOIN users u ON p.user_id = u.id 
                 WHERE $fallbackWhere
                 ORDER BY p.created_at DESC 
                 LIMIT ? OFFSET ?",
                array_merge($fallbackParams, [$limit * 2, $offset])
            );
        }
        
        // PRIORITÉ 4 : Si allowAllProfiles = true, afficher tous les profils (sauf likés)
        // Cette stratégie est utilisée après échec à 200km
        if (empty($pets) && $allowAllProfiles) {
            $searchStrategy = 'all';
            // Recherche sans filtre de distance (tous les profils disponibles)
            $pets = $this->db->fetchAll(
                "SELECT p.id, p.user_id, p.name, p.type, p.gender, p.breed, p.age, p.weight, p.height, 
                        p.color, p.description, p.is_sterilized, p.has_vaccines, p.is_dominant, 
                        p.is_active, p.is_pedigree, p.profile_picture_url, p.created_at, p.updated_at,
                        COALESCE(p.is_matching_active, 0) as is_matching_active,
                        u.id as owner_user_id 
                 FROM pets p 
                 JOIN users u ON p.user_id = u.id 
                 WHERE $where
                 ORDER BY p.created_at DESC 
                 LIMIT ? OFFSET ?",
                array_merge($params, [$limit * 2, $offset])
            );
        }

        // Fusionner le pool ville + pool élargi (en évitant les doublons)
        if (!empty($additionalPool)) {
            $seen = [];
            foreach ($pets as $p) {
                $seen[(int)($p['id'] ?? 0)] = true;
            }
            foreach ($additionalPool as $p) {
                $pid = (int)($p['id'] ?? 0);
                if ($pid && empty($seen[$pid])) {
                    $pets[] = $p;
                    $seen[$pid] = true;
                }
            }
        }

        // ============================================================
        // Mise en avant Premium (visibilité) — sans changer la logique métier
        // ============================================================
        // Objectif: donner une priorité subtile mais réelle aux profils Premium/Éleveur dans le tri,
        // sans impacter les règles de distance/compatibilité ni supprimer des profils.
        //
        // Implémentation: enrichir les candidats avec owner_is_premium (best-effort, sans crash).
        $ownerPlanMap = [];
        try {
            $ownerUserIds = array_values(array_unique(array_column($pets, 'owner_user_id')));
            if (!empty($ownerUserIds)) {
                $placeholders = implode(',', array_fill(0, count($ownerUserIds), '?'));
                $subs = $this->db->fetchAll(
                    "SELECT user_id, plan_type, started_at
                     FROM subscriptions
                     WHERE user_id IN ($placeholders)
                       AND status IN ('active', 'trial')
                       AND (expires_at IS NULL OR expires_at > NOW())
                     ORDER BY started_at DESC",
                    $ownerUserIds
                );
                foreach ($subs as $s) {
                    $uid = (int)$s['user_id'];
                    if (!isset($ownerPlanMap[$uid])) {
                        $ownerPlanMap[$uid] = $s['plan_type'] ?? 'free';
                    }
                }
            }
        } catch (Exception $e) {
            // best-effort : pas de crash si table/colonnes indisponibles
            $ownerPlanMap = [];
        }

        // Calculer le score de compatibilité pour chaque animal avec distance
        $petsWithScores = [];
        foreach ($pets as $potentialPet) {
            $distanceKm = null;
            
            // Calculer la distance si les deux utilisateurs ont une localisation
            // Utilise la formule Haversine pour calculer la distance géographique
            if ($userLocation && $userLocation['latitude'] && $userLocation['longitude']) {
                $otherLocation = $this->db->fetchOne(
                    "SELECT latitude, longitude, city, address_validated FROM locations WHERE user_id = ?",
                    [$potentialPet['owner_user_id']]
                );
                
                if ($otherLocation) {
                    $otherLat = null;
                    $otherLng = null;
                    $decLat = SecurityService::decrypt($otherLocation['latitude'] ?? null);
                    $decLng = SecurityService::decrypt($otherLocation['longitude'] ?? null);

                    if ($decLat !== false && is_numeric($decLat)) $otherLat = (float)$decLat;
                    elseif (isset($otherLocation['latitude']) && is_numeric($otherLocation['latitude'])) $otherLat = (float)$otherLocation['latitude'];

                    if ($decLng !== false && is_numeric($decLng)) $otherLng = (float)$decLng;
                    elseif (isset($otherLocation['longitude']) && is_numeric($otherLocation['longitude'])) $otherLng = (float)$otherLocation['longitude'];

                    $otherLocation['latitude'] = $otherLat;
                    $otherLocation['longitude'] = $otherLng;
                }

                // Toujours exposer la ville du propriétaire (localisation matching) si elle existe
                if ($otherLocation && isset($otherLocation['city']) && trim((string)$otherLocation['city']) !== '') {
                    $potentialPet['owner_city'] = trim($otherLocation['city']);
                }

                if ($otherLocation && $otherLocation['latitude'] && $otherLocation['longitude']) {
                    // Calcul de la distance en kilomètres via Haversine
                    $distanceKm = haversineDistanceKm(
                        (float)$userLocation['latitude'],
                        (float)$userLocation['longitude'],
                        (float)$otherLocation['latitude'],
                        (float)$otherLocation['longitude']
                    );
                    
                    // IMPORTANT (UX): la distance ne doit jamais bloquer l'affichage.
                    // On conserve le paramètre maxDistance comme signal de préférence (priorisation),
                    // mais on n'exclut pas les profils "au-delà".
                    $potentialPet['__within_preferred_distance'] = ($maxDistance !== null && $distanceKm !== null && $distanceKm <= (float)$maxDistance);
                    // Signal de précision (additif): utile pour l'affichage (km exact vs libellé neutre)
                    $potentialPet['distance_is_precise'] = !empty($userLocation['address_validated']) && !empty($otherLocation['address_validated']);
                    // Bucket interne "secteur" (utile surtout quand la localisation est ville-only)
                    if ($distanceKm !== null) {
                        if ($distanceKm <= self::GEO_NEAR_KM) {
                            $potentialPet['__geo_bucket'] = 1;
                        } elseif ($distanceKm <= self::GEO_MID_KM) {
                            $potentialPet['__geo_bucket'] = 2;
                        } elseif ($distanceKm <= self::GEO_FAR_KM) {
                            $potentialPet['__geo_bucket'] = 3;
                        } else {
                            $potentialPet['__geo_bucket'] = 4;
                        }
                    } else {
                        $potentialPet['__geo_bucket'] = 9;
                    }
                }
            } else {
                // Si pas de localisation GPS, essayer de récupérer la ville depuis la table locations
                $otherLocation = $this->db->fetchOne(
                    "SELECT city FROM locations WHERE user_id = ?",
                    [$potentialPet['owner_user_id']]
                );
                if ($otherLocation) {
                    $potentialPet['owner_city'] = $otherLocation['city'] ?? null;
                }
                $potentialPet['distance_is_precise'] = false;
                $potentialPet['__geo_bucket'] = 9;
            }
            
            // NOUVEAU : Pour les nouveaux utilisateurs, on relâche aussi le filtre d'âge
            // pour garantir qu'ils voient des profils dès la première session
            if (!$isNewUser && $preferences && $preferences['preferred_age_min'] !== null && $preferences['preferred_age_max'] !== null) {
                $age = $this->extractAgeFromString($potentialPet['age']);
                if ($age !== null) {
                    // Vérifie si l'âge est dans la plage préférée
                    if ($age < $preferences['preferred_age_min'] || $age > $preferences['preferred_age_max']) {
                        continue; // Ignorer si l'âge ne correspond pas
                    }
                }
            }
            
            // Calculer le score de compatibilité global (0-100)
            $compatibilityScore = $this->calculateCompatibility($petId, $potentialPet['id'], $distanceKm);
            
            // Convertir les booléens MySQL (0/1) en booléens PHP
            $potentialPet['is_sterilized'] = (bool)$potentialPet['is_sterilized'];
            $potentialPet['has_vaccines'] = (bool)$potentialPet['has_vaccines'];
            $potentialPet['is_dominant'] = (bool)$potentialPet['is_dominant'];
            $potentialPet['is_active'] = (bool)$potentialPet['is_active'];
            $potentialPet['is_pedigree'] = isset($potentialPet['is_pedigree']) ? (bool)$potentialPet['is_pedigree'] : false;
            $potentialPet['is_matching_active'] = isset($potentialPet['is_matching_active']) ? (bool)$potentialPet['is_matching_active'] : false;
            
            // Ajouter les métadonnées au résultat
            $potentialPet['compatibility_score'] = $compatibilityScore;
            $potentialPet['distance_km'] = $distanceKm;

            // Visibilité Premium : enrichir avec statut du propriétaire (subtil, non bloquant)
            $plan = $ownerPlanMap[(int)$potentialPet['owner_user_id']] ?? 'free';
            $potentialPet['owner_plan_type'] = $plan;
            $potentialPet['owner_is_premium'] = in_array($plan, ['premium', 'breeder'], true);

            // Optimisation : sélectionner uniquement les colonnes nécessaires
            $potentialPet['images'] = $this->db->fetchAll(
                "SELECT id, pet_id, image_url, is_primary, created_at FROM pet_images WHERE pet_id = ? ORDER BY is_primary DESC, created_at ASC",
                [$potentialPet['id']]
            );
            
            // Convertir les booléens des images
            foreach ($potentialPet['images'] as &$img) {
                $img['is_primary'] = (bool)$img['is_primary'];
            }
            unset($img);
            
            // Définir profile_picture_url depuis l'image principale ou la première image
            if (!empty($potentialPet['images'])) {
                $primaryImage = null;
                foreach ($potentialPet['images'] as $img) {
                    if ($img['is_primary']) {
                        $primaryImage = $img;
                        break;
                    }
                }
                if (!$primaryImage) {
                    $primaryImage = $potentialPet['images'][0];
                }
                $potentialPet['profile_picture_url'] = $primaryImage['image_url'];
            } else {
                $potentialPet['profile_picture_url'] = null;
            }
            
            // Ne pas ajouter si le score est trop faible (< 20) sauf si :
            // 1. C'est le seul résultat disponible (fallback)
            // 2. On est en mode fallback (searchStrategy = 'fallback') - pour garantir des profils aux nouveaux utilisateurs
            // Cela évite de proposer des matches vraiment incompatibles, mais garantit toujours des résultats
            $isFallbackMode = ($searchStrategy === 'fallback' || $searchStrategy === 'all');
            if ($compatibilityScore < 20 && count($petsWithScores) > 0 && !$isFallbackMode) {
                continue; // Ignorer les matches avec score très faible (sauf en fallback)
            }
            
            $petsWithScores[] = $potentialPet;
            
            // Limiter le nombre de résultats (après filtres)
            if (count($petsWithScores) >= $limit) {
                break;
            }
        }
        
        // Appliquer le tri final (distance = signal, jamais barrière) + priorisation légère premium (visibilité)
        $postProcessResult = $this->applyDistanceMonetizationAndSorting(
            $userId,
            $petsWithScores,
            $userLocation,
            $maxDistance,
            $isPremiumUser,
            $allowAllProfiles
        );
        $petsWithScores = $postProcessResult['pets'];
        $hasNearbyTeaser = $postProcessResult['has_nearby_teaser'];

        // Construire la réponse avec métadonnées améliorées
        $result = [
            'pets' => $petsWithScores,
            'metadata' => [
                'city_filter_applied' => $citySearchAttempted,
                'radius_search_attempted' => $radiusSearchAttempted,
                'search_strategy' => $searchStrategy, // 'city', 'radius', 'extended', 'all', 'none'
                'fallback_to_radius' => $citySearchAttempted && $radiusSearchAttempted && !empty($petsWithScores),
                'allow_all_profiles' => $allowAllProfiles,
                'total_found' => count($petsWithScores),
                'max_distance_used' => $maxDistance,
                'has_nearby_teaser' => $hasNearbyTeaser,
                'is_premium_user' => $isPremiumUser,
            ]
        ];

        // Mettre en cache les résultats (5 minutes) seulement si on n'a pas forcé le refresh
        // Note: on cache seulement les pets, pas les métadonnées (qui dépendent du contexte)
        if (!$forceRefresh) {
            Cache::set($cacheKey, $petsWithScores, 300);
        }

        // Retourner les résultats avec métadonnées
        return $result;
    }

    /**
     * ============================================================
     * Mode alternatif (flag `PHASE_1`) : feed “deux couches”
     * ============================================================
     *
     * Caractéristiques :
     * - Réponse plafonnée (sécurité produit) : maximum de profils retournés par appel.
     * - Deux pools : profils “locaux” (même ville ou proximité) + profils plus éloignés.
     * - Les profils “pass” peuvent réapparaître (on n’exclut que les likes positifs, comme l’existant).
     * - Pondération possible lors de la sélection locale (ex. selon le plan du propriétaire du profil).
     *
     * Note : cette méthode ne doit être appelée que si le flag `PHASE_1` est activé.
     */
    private function findPotentialMatchesPhase1($petId, $limit = 10, $cityFilter = null, $maxDistanceFilter = null, $forceRefresh = false) {
        $phase1 = $this->getPhase1Config();
        $maxProfiles = (int)($phase1['max_profiles_per_session'] ?? 10);
        $maxProfiles = max(1, min(10, $maxProfiles)); // hard cap sécurité produit

        $limit = (int)$limit;
        if ($limit <= 0) $limit = $maxProfiles;
        $limit = min($limit, $maxProfiles);

        $localRadiusKm = (int)($phase1['local_radius_km'] ?? 15);
        $localRadiusKm = max(1, min(50, $localRadiusKm)); // garde-fou

        $localMin = (int)($phase1['local_min'] ?? 2);
        $localMax = (int)($phase1['local_max'] ?? 4);
        $localMin = max(0, min($localMin, $maxProfiles));
        $localMax = max($localMin, min($localMax, $maxProfiles));

        $maxDistance = (int)($phase1['max_distance_km'] ?? self::ABSOLUTE_MAX_DISTANCE_KM);
        $maxDistance = max(1, min(self::ABSOLUTE_MAX_DISTANCE_KM, $maxDistance));
        if ($maxDistanceFilter !== null) {
            // Mode alternatif : mêmes bornes pour tous les plans. On accepte le filtre user, mais on applique un clamp.
            $maxDistance = max(0, min((int)$maxDistanceFilter, self::ABSOLUTE_MAX_DISTANCE_KM));
        }

        // Cache key dédiée au mode alternatif (évite collision avec le chemin principal)
        $cacheKey = "potential_matches_phase1_{$petId}_{$limit}_" . md5(($cityFilter ?? '') . '_' . ($maxDistance ?? '') . '_' . $localRadiusKm);
        if (!$forceRefresh) {
            $cached = Cache::get($cacheKey);
            if ($cached !== null) {
                return [
                    'pets' => $cached,
                    'metadata' => [
                        'phase_1' => true,
                        'total_found' => count($cached),
                        'max_distance_used' => $maxDistance,
                        'local_radius_km' => $localRadiusKm,
                    ]
                ];
            }
        }

        // Pet + user context
        $pet = $this->db->fetchOne(
            "SELECT id, user_id, type, gender, breed, age, weight, is_sterilized, has_vaccines, is_dominant, is_pedigree 
             FROM pets WHERE id = ?",
            [$petId]
        );
        if (!$pet) {
            return ['pets' => [], 'metadata' => ['phase_1' => true, 'total_found' => 0]];
        }
        $userId = $pet['user_id'];

        // Préférences (inchangé)
        $sqlPrefsWithActivities = "SELECT id, pet_id, preferred_size, preferred_age_min, preferred_age_max, preferred_type, 
                    preferred_gender, preferred_breeds, preferred_activities 
             FROM pet_preferences WHERE pet_id = ?";
        $sqlPrefsWithoutActivities = "SELECT id, pet_id, preferred_size, preferred_age_min, preferred_age_max, preferred_type, 
                    preferred_gender, preferred_breeds 
             FROM pet_preferences WHERE pet_id = ?";

        $preferences = $this->db->fetchOneSafe(
            $sqlPrefsWithActivities,
            $sqlPrefsWithoutActivities,
            [$petId],
            'pet_preferences',
            'preferred_activities'
        );
        if ($preferences && !isset($preferences['preferred_activities'])) {
            $preferences['preferred_activities'] = [];
        }

        $userLocation = $this->db->fetchOne(
            "SELECT latitude, longitude, city FROM locations WHERE user_id = ?",
            [$userId]
        );

        // Base query (très proche de l'existant, sans la monétisation distance)
        $where = "p.id != ? AND p.user_id != ? AND p.is_active = 1";
        $params = [$petId, $userId];

        // Exclure utilisateurs bloqués
        $blockedUserIds = BlockController::getBlockedUserIds($userId);
        if (!empty($blockedUserIds)) {
            $placeholders = implode(',', array_fill(0, count($blockedUserIds), '?'));
            $where .= " AND p.user_id NOT IN ($placeholders)";
            $params = array_merge($params, $blockedUserIds);
        }

        // Filtres préférences (inchangé)
        if ($preferences && $preferences['preferred_type'] !== 'any') {
            $where .= " AND p.type = ?";
            $params[] = $preferences['preferred_type'];
        }
        if ($preferences && isset($preferences['preferred_gender']) && $preferences['preferred_gender'] !== 'any') {
            $where .= " AND p.gender = ?";
            $params[] = $preferences['preferred_gender'];
        }

        // Exclure uniquement likes positifs (is_liked=1) – les pass peuvent réapparaître
        $swipedPets = $this->db->fetchAll(
            "SELECT to_pet_id FROM likes WHERE from_pet_id = ? AND is_liked = 1",
            [$petId]
        );
        $swipedIds = array_column($swipedPets, 'to_pet_id');
        if (!empty($swipedIds)) {
            $placeholders = implode(',', array_fill(0, count($swipedIds), '?'));
            $where .= " AND p.id NOT IN ($placeholders)";
            $params = array_merge($params, $swipedIds);
        }

        // Récupérer un pool plus large pour pouvoir garantir le local + mix aléatoire
        $fetchLimit = max(60, $limit * 12); // garde-fou: on veut assez de candidats, mais pas énorme
        $fetchLimit = min(200, $fetchLimit);

        $candidates = $this->db->fetchAll(
            "SELECT p.id, p.user_id, p.name, p.type, p.gender, p.breed, p.age, p.weight, p.height, 
                    p.color, p.description, p.is_sterilized, p.has_vaccines, p.is_dominant, 
                    p.is_active, p.is_pedigree, p.profile_picture_url, p.created_at, p.updated_at,
                    COALESCE(p.is_matching_active, 0) as is_matching_active,
                    u.id as owner_user_id 
             FROM pets p 
             JOIN users u ON p.user_id = u.id 
             WHERE $where
             ORDER BY p.created_at DESC 
             LIMIT ?",
            array_merge($params, [$fetchLimit])
        );

        // Fallback "anti app vide": si aucun candidat, on élargit à tous les profils (sauf likes positifs)
        if (empty($candidates)) {
            // Relâcher les filtres de préférences pour garantir des résultats
            $fallbackWhere = "p.id != ? AND p.user_id != ? AND p.is_active = 1";
            $fallbackParams = [$petId, $userId];
            
            // Exclure uniquement les utilisateurs bloqués et les likes positifs
            if (!empty($blockedUserIds)) {
                $placeholders = implode(',', array_fill(0, count($blockedUserIds), '?'));
                $fallbackWhere .= " AND p.user_id NOT IN ($placeholders)";
                $fallbackParams = array_merge($fallbackParams, $blockedUserIds);
            }
            
            if (!empty($swipedIds)) {
                $placeholders = implode(',', array_fill(0, count($swipedIds), '?'));
                $fallbackWhere .= " AND p.id NOT IN ($placeholders)";
                $fallbackParams = array_merge($fallbackParams, $swipedIds);
            }
            
            // Ne plus filtrer par type/gender si aucun résultat
            $candidates = $this->db->fetchAll(
                "SELECT p.id, p.user_id, p.name, p.type, p.gender, p.breed, p.age, p.weight, p.height, 
                        p.color, p.description, p.is_sterilized, p.has_vaccines, p.is_dominant, 
                        p.is_active, p.is_pedigree, p.profile_picture_url, p.created_at, p.updated_at,
                        COALESCE(p.is_matching_active, 0) as is_matching_active,
                        u.id as owner_user_id 
                 FROM pets p 
                 JOIN users u ON p.user_id = u.id 
                 WHERE $fallbackWhere
                 ORDER BY p.created_at DESC 
                 LIMIT ?",
                array_merge($fallbackParams, [$fetchLimit])
            );
        }

        // Récupérer d'un coup le statut d’abonnement des propriétaires (utilisé comme signal de pondération)
        $ownerUserIds = array_values(array_unique(array_column($candidates, 'owner_user_id')));
        $ownerPlanMap = [];
        if (!empty($ownerUserIds)) {
            $placeholders = implode(',', array_fill(0, count($ownerUserIds), '?'));
            $subs = $this->db->fetchAll(
                "SELECT user_id, plan_type, started_at
                 FROM subscriptions
                 WHERE user_id IN ($placeholders)
                   AND status IN ('active', 'trial')
                   AND (expires_at IS NULL OR expires_at > NOW())
                 ORDER BY started_at DESC",
                $ownerUserIds
            );
            foreach ($subs as $s) {
                $uid = (int)$s['user_id'];
                if (!isset($ownerPlanMap[$uid])) {
                    $ownerPlanMap[$uid] = $s['plan_type'] ?? 'free';
                }
            }
        }

        // Enrichissement + filtres distance/âge
        $petsWithScores = [];
        $userCity = null;
        if ($userLocation && isset($userLocation['city']) && trim($userLocation['city']) !== '') {
            $userCity = trim($userLocation['city']);
        }

        foreach ($candidates as $potentialPet) {
            $distanceKm = null;

            if ($userLocation && $userLocation['latitude'] && $userLocation['longitude']) {
                $otherLocation = $this->db->fetchOne(
                    "SELECT latitude, longitude, city FROM locations WHERE user_id = ?",
                    [$potentialPet['owner_user_id']]
                );
                if ($otherLocation && isset($otherLocation['city']) && trim((string)$otherLocation['city']) !== '') {
                    $potentialPet['owner_city'] = trim($otherLocation['city']);
                }
                if ($otherLocation && $otherLocation['latitude'] && $otherLocation['longitude']) {
                    $distanceKm = haversineDistanceKm(
                        (float)$userLocation['latitude'],
                        (float)$userLocation['longitude'],
                        (float)$otherLocation['latitude'],
                        (float)$otherLocation['longitude']
                    );
                    // Ne pas exclure par distance : la distance sert au tri uniquement (évite l’asymétrie
                    // où A voit B mais B ne voit pas A selon le max_distance de chacun).
                }
            } else {
                // Sans GPS, on peut au moins comparer la ville (si dispo)
                $otherLocation = $this->db->fetchOne(
                    "SELECT city FROM locations WHERE user_id = ?",
                    [$potentialPet['owner_user_id']]
                );
                if ($otherLocation && isset($otherLocation['city']) && trim((string)$otherLocation['city']) !== '') {
                    $potentialPet['owner_city'] = trim($otherLocation['city']);
                }
            }

            // Filtre âge (inchangé)
            if ($preferences && $preferences['preferred_age_min'] !== null && $preferences['preferred_age_max'] !== null) {
                $age = $this->extractAgeFromString($potentialPet['age']);
                if ($age !== null) {
                    if ($age < $preferences['preferred_age_min'] || $age > $preferences['preferred_age_max']) {
                        continue;
                    }
                }
            }

            $compatibilityScore = $this->calculateCompatibility($petId, $potentialPet['id'], $distanceKm);

            $potentialPet['is_sterilized'] = (bool)$potentialPet['is_sterilized'];
            $potentialPet['has_vaccines'] = (bool)$potentialPet['has_vaccines'];
            $potentialPet['is_dominant'] = (bool)$potentialPet['is_dominant'];
            $potentialPet['is_active'] = (bool)$potentialPet['is_active'];
            $potentialPet['is_pedigree'] = isset($potentialPet['is_pedigree']) ? (bool)$potentialPet['is_pedigree'] : false;
            $potentialPet['is_matching_active'] = isset($potentialPet['is_matching_active']) ? (bool)$potentialPet['is_matching_active'] : false;

            $potentialPet['compatibility_score'] = $compatibilityScore;
            $potentialPet['distance_km'] = $distanceKm;

            // Statut d’abonnement du propriétaire (signal de pondération / affichage)
            $plan = $ownerPlanMap[(int)$potentialPet['owner_user_id']] ?? 'free';
            $potentialPet['owner_plan_type'] = $plan;
            $potentialPet['owner_is_premium'] = in_array($plan, ['premium', 'breeder'], true);

            $potentialPet['images'] = $this->db->fetchAll(
                "SELECT id, pet_id, image_url, is_primary, created_at FROM pet_images WHERE pet_id = ? ORDER BY is_primary DESC, created_at ASC",
                [$potentialPet['id']]
            );
            foreach ($potentialPet['images'] as &$img) {
                $img['is_primary'] = (bool)$img['is_primary'];
            }
            unset($img);

            if (!empty($potentialPet['images'])) {
                $primaryImage = null;
                foreach ($potentialPet['images'] as $img) {
                    if ($img['is_primary']) {
                        $primaryImage = $img;
                        break;
                    }
                }
                if (!$primaryImage) {
                    $primaryImage = $potentialPet['images'][0];
                }
                $potentialPet['profile_picture_url'] = $primaryImage['image_url'];
            } else {
                $potentialPet['profile_picture_url'] = null;
            }

            $petsWithScores[] = $potentialPet;
            if (count($petsWithScores) >= $fetchLimit) {
                break;
            }
        }

        // Couche 1: local (<= localRadiusKm OU même ville) – 2 à 4 garantis si dispo
        $localCandidates = [];
        $farCandidates = [];

        foreach ($petsWithScores as $p) {
            $distanceKm = $p['distance_km'] ?? null;
            $ownerCity = isset($p['owner_city']) ? trim((string)$p['owner_city']) : null;

            $isSameCity = false;
            if ($userCity && $ownerCity && $ownerCity !== '') {
                $isSameCity = (mb_strtolower($userCity) === mb_strtolower($ownerCity));
            }

            $isLocalByDistance = ($distanceKm !== null && $distanceKm >= 0 && $distanceKm <= $localRadiusKm);
            if ($isSameCity || $isLocalByDistance) {
                $localCandidates[] = $p;
            } else {
                $farCandidates[] = $p;
            }
        }

        // Nombre de locaux à sélectionner (2-4), mais jamais plus que le maxProfiles/limit
        $desiredLocal = $localMax;
        if ($localMax > $localMin) {
            $desiredLocal = random_int($localMin, $localMax);
        }
        $desiredLocal = min($desiredLocal, $limit);
        $localToPick = min($desiredLocal, count($localCandidates));

        // Pondération lors de la sélection locale
        $selectedLocal = $this->weightedSample(
            $localCandidates,
            $localToPick,
            function($item) {
                // Pondération: profils dont le propriétaire est Premium/Éleveur
                return !empty($item['owner_is_premium']) ? 3 : 1;
            }
        );

        // Retirer les locaux sélectionnés des autres candidats
        $selectedIds = array_flip(array_map(function($p) { return (int)$p['id']; }, $selectedLocal));
        $farCandidates = array_values(array_filter($farCandidates, function($p) use ($selectedIds) {
            return !isset($selectedIds[(int)$p['id']]);
        }));

        // Couche 2: éloignés (jusqu'à maxDistance, déjà filtré) – aléatoire
        shuffle($farCandidates);
        $remaining = max(0, $limit - count($selectedLocal));
        $selectedFar = $remaining > 0 ? array_slice($farCandidates, 0, $remaining) : [];

        // Mix final aléatoire
        $final = array_merge($selectedLocal, $selectedFar);
        shuffle($final);

        $metadata = [
            'phase_1' => true,
            'total_found' => count($final),
            'max_distance_used' => $maxDistance,
            'local_radius_km' => $localRadiusKm,
            'local_selected' => count($selectedLocal),
            'local_available' => count($localCandidates),
            'max_profiles_per_session' => $maxProfiles,
        ];

        if (!$forceRefresh) {
            Cache::set($cacheKey, $final, 120); // TTL court (varier les résultats)
        }

        return [
            'pets' => $final,
            'metadata' => $metadata,
        ];
    }

    /**
     * Trouve les animaux potentiellement compatibles avec vector DB (V2)
     * 
     * Version améliorée avec vector DB et fallback automatique vers heuristique.
     * 
     * @param int $petId ID de l'animal pour lequel chercher des matches
     * @param int $limit Nombre maximum de résultats à retourner
     * @param int $offset Offset pour la pagination
     * @param string|null $cityFilter Nom de la ville pour filtrer
     * @param int|null $maxDistanceFilter Distance maximale en km
     * @param bool $forceRefresh Forcer le refresh du cache
     * @param bool $allowAllProfiles Si true, ignore la distance
     * @return array Liste des animaux potentiels avec leur score de compatibilité
     */
    public function findPotentialMatchesV2($petId, $limit = 20, $offset = 0, $cityFilter = null, $maxDistanceFilter = null, $forceRefresh = false, $allowAllProfiles = false) {
        // Garde-fou d’activation (activation partielle possible via configuration)
        if (!$this->shouldUseVectorMatching($petId)) {
            return $this->findPotentialMatches($petId, $limit, $offset, $cityFilter, $maxDistanceFilter, $forceRefresh, $allowAllProfiles);
        }
        
        try {
            require_once __DIR__ . '/VectorDBService.php';
            require_once __DIR__ . '/RankerService.php';
            require_once __DIR__ . '/EmbeddingService.php';
            
            // Récupérer l'embedding du pet
            $pet = $this->db->fetchOne(
                "SELECT embedding_v2 FROM pets WHERE id = ?",
                [$petId]
            );
            
            if (!$pet || !$pet['embedding_v2']) {
                // Pas d'embedding, fallback heuristique
                Logger::info('No embedding for pet, using heuristic fallback', ['pet_id' => $petId]);
                return $this->findPotentialMatches($petId, $limit, $offset, $cityFilter, $maxDistanceFilter, $forceRefresh, $allowAllProfiles);
            }
            
            $embedding = json_decode($pet['embedding_v2'], true);
            if (!is_array($embedding) || empty($embedding)) {
                return $this->findPotentialMatches($petId, $limit, $offset, $cityFilter, $maxDistanceFilter, $forceRefresh, $allowAllProfiles);
            }
            
            // Vérifier si vector DB est disponible
            if (!VectorDBService::isAvailable()) {
                Logger::info('Vector DB not available, using heuristic fallback', ['pet_id' => $petId]);
                return $this->findPotentialMatches($petId, $limit, $offset, $cityFilter, $maxDistanceFilter, $forceRefresh, $allowAllProfiles);
            }
            
            // Récupérer les IDs exclus (likés, bloqués, etc.)
            $excludedIds = $this->getExcludedPetIds($petId);
            
            // Query vector DB
            $vectorResults = VectorDBService::searchSimilar(
                $embedding,
                $limit * 2, // Récupérer plus pour filtres
                $excludedIds
            );
            
            if (empty($vectorResults)) {
                // Pas de résultats vector DB, fallback heuristique
                return $this->findPotentialMatches($petId, $limit, $offset, $cityFilter, $maxDistanceFilter, $forceRefresh, $allowAllProfiles);
            }
            
            // Récupérer les profils complets depuis la DB
            $petIds = array_column($vectorResults, 'id');
            if (empty($petIds)) {
                return $this->findPotentialMatches($petId, $limit, $offset, $cityFilter, $maxDistanceFilter, $forceRefresh, $allowAllProfiles);
            }
            
            $placeholders = implode(',', array_fill(0, count($petIds), '?'));
            $candidates = $this->db->fetchAll(
                "SELECT p.id, p.user_id, p.name, p.type, p.gender, p.breed, p.age, p.weight, p.height, 
                        p.color, p.description, p.is_sterilized, p.has_vaccines, p.is_dominant, 
                        p.is_active, p.is_pedigree, p.profile_picture_url, p.created_at, p.updated_at,
                        COALESCE(p.is_matching_active, 0) as is_matching_active,
                        u.id as owner_user_id 
                 FROM pets p 
                 JOIN users u ON p.user_id = u.id 
                 WHERE p.id IN ($placeholders) AND p.is_active = 1
                 ORDER BY FIELD(p.id, $placeholders)",
                array_merge($petIds, $petIds)
            );
            
            // Enrichir avec distance et autres métadonnées
            // Récupérer l'utilisateur et sa localisation complète (lat/lng + ville)
            $petOwner = $this->db->fetchOne("SELECT user_id FROM pets WHERE id = ?", [$petId]);
            if (!$petOwner) {
                return $this->findPotentialMatches($petId, $limit, $offset, $cityFilter, $maxDistanceFilter, $forceRefresh, $allowAllProfiles);
            }
            $userId = $petOwner['user_id'];

            $userLocation = $this->db->fetchOne(
                "SELECT latitude, longitude, city FROM locations WHERE user_id = ?",
                [$userId]
            );

            // Récupérer les paramètres de distance de l'utilisateur pour appliquer les mêmes règles
            $userSettings = $this->db->fetchOne(
                "SELECT max_distance FROM user_settings WHERE user_id = ?",
                [$userId]
            );
            $maxDistance = $maxDistanceFilter ?? ($userSettings['max_distance'] ?? 50);
            $maxDistance = $this->clampMaxSearchDistance($maxDistance);

            // Monétisation : déterminer si l'utilisateur est Premium / Éleveur
            require_once __DIR__ . '/SubscriptionService.php';
            $subscriptionService = new SubscriptionService();
            $isPremiumUser = $subscriptionService->isPremium($userId);
            
            foreach ($candidates as &$candidate) {
                // Calculer distance
                if ($userLocation) {
                    $otherLocation = $this->db->fetchOne(
                        "SELECT latitude, longitude, city FROM locations WHERE user_id = ?",
                        [$candidate['owner_user_id']]
                    );
                    if ($otherLocation && isset($otherLocation['city']) && trim((string)$otherLocation['city']) !== '') {
                        $candidate['owner_city'] = trim($otherLocation['city']);
                    }
                    if ($otherLocation && isset($otherLocation['latitude'], $otherLocation['longitude'])) {
                        require_once __DIR__ . '/../utils/Geo.php';
                        $candidate['distance_km'] = haversineDistanceKm(
                            (float)$userLocation['latitude'],
                            (float)$userLocation['longitude'],
                            (float)$otherLocation['latitude'],
                            (float)$otherLocation['longitude']
                        );
                    }
                } else {
                    $otherLocation = $this->db->fetchOne(
                        "SELECT city FROM locations WHERE user_id = ?",
                        [$candidate['owner_user_id']]
                    );
                    if ($otherLocation && isset($otherLocation['city']) && trim((string)$otherLocation['city']) !== '') {
                        $candidate['owner_city'] = trim($otherLocation['city']);
                    }
                }
                
                // Images
                $candidate['images'] = $this->db->fetchAll(
                    "SELECT id, pet_id, image_url, is_primary, created_at FROM pet_images WHERE pet_id = ? ORDER BY is_primary DESC, created_at ASC",
                    [$candidate['id']]
                );
                
                if (!empty($candidate['images'])) {
                    $primaryImage = null;
                    foreach ($candidate['images'] as $img) {
                        if ($img['is_primary']) {
                            $primaryImage = $img;
                            break;
                        }
                    }
                    $candidate['profile_picture_url'] = $primaryImage ? $primaryImage['image_url'] : $candidate['images'][0]['image_url'];
                }
            }
            unset($candidate);
            
            // Ranker les résultats
            $ranked = RankerService::scoreBatch($petId, $candidates);

            // Appliquer les mêmes règles de distance + monétisation + tri que pour l'heuristique
            $postProcessResult = $this->applyDistanceMonetizationAndSorting(
                $userId,
                $ranked,
                $userLocation,
                $maxDistance,
                $isPremiumUser,
                $allowAllProfiles
            );
            $rankedProcessed = $postProcessResult['pets'];
            $hasNearbyTeaser = $postProcessResult['has_nearby_teaser'];

            // Appliquer offset et limit après post-traitement
            $rankedProcessed = array_slice($rankedProcessed, $offset, $limit);
            
            return [
                'pets' => $rankedProcessed,
                'metadata' => [
                    'source' => 'vector',
                    'total_found' => count($rankedProcessed),
                    'vector_db_used' => true,
                    'has_nearby_teaser' => $hasNearbyTeaser,
                    'is_premium_user' => $isPremiumUser,
                    'max_distance_used' => $maxDistance,
                ]
            ];
            
        } catch (Exception $e) {
            Logger::error('Vector matching failed, falling back to heuristic', [
                'pet_id' => $petId,
                'error' => $e->getMessage()
            ]);
            return $this->findPotentialMatches($petId, $limit, $offset, $cityFilter, $maxDistanceFilter, $forceRefresh, $allowAllProfiles);
        }
    }
    
    /**
     * Clamp une préférence de proximité à une valeur raisonnable (0-200 km)
     */
    private function clampMaxSearchDistance($distance) {
        $value = (int)$distance;
        if ($value < 0) {
            $value = 0;
        }
        return min($value, self::ABSOLUTE_MAX_DISTANCE_KM);
    }

    /**
     * Détermine si le chemin “vector matching” doit être utilisé.
     *
     * L’activation peut être totale ou partielle via configuration, afin de limiter l’usage
     * du moteur vectoriel dans certains contextes (tests, observation, validation).
     *
     * @param int $petId ID du pet
     * @return bool
     */
    private function shouldUseVectorMatching($petId) {
        try {
            $config = require __DIR__ . '/../config/config.php';
            $canaryPercent = $config['features']['vector_matching_canary_percent'] ?? 0;
            
            if ($canaryPercent === 0) {
                return false;
            }
            
            // Hash pet_id pour déterminer si utiliser le chemin vectoriel (activation partielle)
            $hash = crc32((string)$petId);
            return ($hash % 100) < $canaryPercent;
            
        } catch (Exception $e) {
            return false;
        }
    }
    
    /**
     * Récupère les IDs de pets exclus (likés, bloqués, etc.)
     * 
     * @param int $petId ID du pet
     * @return array Liste des IDs exclus
     */
    private function getExcludedPetIds($petId) {
        $excluded = [];
        
        // Pets déjà likés
        $liked = $this->db->fetchAll(
            "SELECT to_pet_id FROM likes WHERE from_pet_id = ? AND is_liked = 1",
            [$petId]
        );
        $excluded = array_merge($excluded, array_column($liked, 'to_pet_id'));
        
        // Pets de l'utilisateur
        $userPets = $this->db->fetchAll(
            "SELECT id FROM pets WHERE user_id = (SELECT user_id FROM pets WHERE id = ?)",
            [$petId]
        );
        $excluded = array_merge($excluded, array_column($userPets, 'id'));
        
        return array_unique($excluded);
    }

    /**
     * Tri final des profils (distance = signal interne, jamais barrière).
     *
     * Principes :
     * - La localisation peut être exacte (GPS) ou approximative (ville). Dans tous les cas: aucun blocage.
     * - La distance sert à construire un feed "en couches" (ville → secteur → reste), puis à départager.
     * - Différence Free/Premium : uniquement la priorisation (Premium met davantage en avant la compatibilité),
     *   sans dépendre d'une logique de rayon strict.
     *
     * @param int   $userId
     * @param array $petsWithScores
     * @param array|null $userLocation
     * @param int|null $maxDistance
     * @param bool $isPremiumUser
     * @param bool $allowAllProfiles
     * @return array ['pets' => array, 'has_nearby_teaser' => bool]
     */
    private function applyDistanceMonetizationAndSorting($userId, array $petsWithScores, $userLocation, $maxDistance, $isPremiumUser, $allowAllProfiles = false) {
        if (empty($petsWithScores)) {
            return [
                'pets' => $petsWithScores,
                'has_nearby_teaser' => false,
            ];
        }

        $userCity = null;
        if ($userLocation && isset($userLocation['city']) && trim($userLocation['city']) !== '') {
            $userCity = trim($userLocation['city']);
        }

        // Distance = signal de tri uniquement (pas de filtrage Free/Premium).
        $visiblePets = [];

        foreach ($petsWithScores as $pet) {
            $distanceKm = isset($pet['distance_km']) ? $pet['distance_km'] : null;
            $ownerCity = isset($pet['owner_city']) ? $pet['owner_city'] : null;

            $isSameCity = false;
            if ($userCity && $ownerCity && trim($ownerCity) !== '') {
                $isSameCity = (mb_strtolower(trim($ownerCity)) === mb_strtolower($userCity));
            }

            // Bucket proximité (signal interne)
            $isWithin30 = ($distanceKm !== null && $distanceKm < self::FREE_MIN_DISTANCE_KM);
            $isWithinPreferred = false;
            if ($maxDistance !== null && $distanceKm !== null) {
                $isWithinPreferred = ((float)$distanceKm <= (float)$maxDistance);
            }

            // Stocker les infos pour le tri
            $pet['__is_same_city'] = $isSameCity;
            $pet['__is_within_30'] = $isWithin30;
            $pet['__is_within_preferred_distance'] = !empty($pet['__within_preferred_distance']) || $isWithinPreferred;
            $visiblePets[] = $pet;
        }

        // Ancienne mécanique "aperçu proche" (monétisation distance) neutralisée:
        // on conserve la distance comme signal, mais on n'exclut plus les profils proches pour Free.
        $hasNearbyTeaser = false;

        // Supprimer les doublons basés sur l'ID de l'animal (sécurité supplémentaire)
        $seenIds = [];
        $visiblePets = array_filter($visiblePets, function($pet) use (&$seenIds) {
            if (in_array($pet['id'], $seenIds)) {
                return false; // Doublon, on l'exclut
            }
            $seenIds[] = $pet['id'];
            return true;
        });

        // Réindexer
        $visiblePets = array_values($visiblePets);

        // Tri final : ville → préférence → secteur (bucket) → reste
        // Free vs Premium :
        // - Hors-ville : Free privilégie davantage la compatibilité ; Premium combine compatibilité puis proximité.
        // - Dans la ville : on conserve un ressenti "autour de moi" (proximité utile pour départager).
        usort($visiblePets, function($a, $b) use ($isPremiumUser) {
            $scoreA = $a['compatibility_score'] ?? 0;
            $scoreB = $b['compatibility_score'] ?? 0;
            $distA = isset($a['distance_km']) ? $a['distance_km'] : PHP_INT_MAX;
            $distB = isset($b['distance_km']) ? $b['distance_km'] : PHP_INT_MAX;

            $isSameCityA = !empty($a['__is_same_city']);
            $isSameCityB = !empty($b['__is_same_city']);
            $withinPrefA = !empty($a['__is_within_preferred_distance']);
            $withinPrefB = !empty($b['__is_within_preferred_distance']);
            $geoBucketA = isset($a['__geo_bucket']) ? (int)$a['__geo_bucket'] : 9;
            $geoBucketB = isset($b['__geo_bucket']) ? (int)$b['__geo_bucket'] : 9;

            $bucketA = 99;
            $bucketB = 99;
            if ($isSameCityA) $bucketA = 0;
            else if ($withinPrefA) $bucketA = 1;
            else if ($geoBucketA >= 1 && $geoBucketA <= 4) $bucketA = 2 + $geoBucketA; // 3..6
            else if ($distA !== PHP_INT_MAX) $bucketA = 10;

            if ($isSameCityB) $bucketB = 0;
            else if ($withinPrefB) $bucketB = 1;
            else if ($geoBucketB >= 1 && $geoBucketB <= 4) $bucketB = 2 + $geoBucketB; // 3..6
            else if ($distB !== PHP_INT_MAX) $bucketB = 10;

            if ($bucketA !== $bucketB) {
                return $bucketA <=> $bucketB;
            }

            // Visibilité Premium (subtil) : si buckets identiques, mettre légèrement en avant les profils Premium/Éleveur.
            // Ne change pas la distance/compatibilité, agit seulement comme tie-breaker.
            $ownerPremiumA = !empty($a['owner_is_premium']);
            $ownerPremiumB = !empty($b['owner_is_premium']);
            if ($ownerPremiumA !== $ownerPremiumB) {
                return $ownerPremiumB <=> $ownerPremiumA; // true d'abord
            }

            // Tie-breakers
            // - Premium : compatibilité puis proximité (plus précis, y compris hors-ville).
            // - Free :
            //    - hors-ville : compatibilité avant proximité (proximité seulement en tie-break)
            //    - dans la ville : proximité avant compatibilité (ressenti "autour de moi")
            $bothOutOfCity = (!$isSameCityA && !$isSameCityB);

            if ($isPremiumUser || $bothOutOfCity) {
                // Premium (toujours) + Free (hors-ville)
                if ($scoreB !== $scoreA) return $scoreB <=> $scoreA;
                if ($distA !== $distB) return $distA <=> $distB;
            } else {
                // Free (dans la ville)
                if ($distA !== $distB) return $distA <=> $distB;
                if ($scoreB !== $scoreA) return $scoreB <=> $scoreA;
            }

            // Stabilité de tri
            return ((int)($a['id'] ?? 0)) <=> ((int)($b['id'] ?? 0));
        });

        return [
            'pets' => $visiblePets,
            'has_nearby_teaser' => $hasNearbyTeaser,
        ];
    }

    private function getNearbyTeaserState($userId) {
        $state = Cache::get($this->getNearbyTeaserCacheKey($userId));
        if (!is_array($state)) {
            $state = ['city' => 0, 'nearby' => 0];
        }
        return array_merge(['city' => 0, 'nearby' => 0], $state);
    }

    private function persistNearbyTeaserState($userId, array $state) {
        Cache::set(
            $this->getNearbyTeaserCacheKey($userId),
            ['city' => $state['city'] ?? 0, 'nearby' => $state['nearby'] ?? 0],
            7200
        );
    }

    private function getNearbyTeaserCacheKey($userId) {
        return "matching_free_nearby_teaser_state_{$userId}";
    }

    /**
     * Extrait l'âge numérique depuis une chaîne de caractères
     * 
     * Exemples :
     * - "3 ans" -> 3
     * - "5 années" -> 5
     * - "1 an" -> 1
     * 
     * @param string|null $ageString Chaîne contenant l'âge
     * @return int|null Âge en années, ou null si non trouvé
     */
    private function extractAgeFromString($ageString) {
        if (!$ageString) {
            return null;
        }
        // Utilise une expression régulière pour trouver le premier nombre
        preg_match('/(\d+)/', $ageString, $matches);
        return !empty($matches) ? (int)$matches[1] : null;
    }
}

