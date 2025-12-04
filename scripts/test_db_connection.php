<?php
/**
 * Script de diagnostic de connexion à la base de données
 * Teste différentes configurations possibles pour identifier le problème
 * Usage: php scripts/test_db_connection.php
 */

error_reporting(E_ALL);
ini_set('display_errors', 1);

echo "=========================================\n";
echo "DIAGNOSTIC CONNEXION BASE DE DONNÉES\n";
echo "=========================================\n\n";

// Charger les variables d'environnement
require_once __DIR__ . '/../backend/config/load_env.php';

// Charger la configuration
$configPath = __DIR__ . '/../backend/config/config.php';
if (file_exists($configPath)) {
    require_once $configPath;
}

// Récupérer les credentials
$dbHost = $_ENV['DB_HOST'] ?? 'localhost';
$dbName = $_ENV['DB_NAME'] ?? 'u403742144_mattingmatch';
$dbUser = $_ENV['DB_USER'] ?? '';
$dbPass = $_ENV['DB_PASS'] ?? '';

echo "Configuration actuelle:\n";
echo "  Host: " . ($dbHost ?: 'NON DÉFINI') . "\n";
echo "  Database: " . ($dbName ?: 'NON DÉFINI') . "\n";
echo "  User: " . ($dbUser ?: 'NON DÉFINI') . "\n";
echo "  Password: " . ($dbPass ? '***' . substr($dbPass, -3) : 'NON DÉFINI') . "\n\n";

// Vérifier que les credentials sont présents
if (empty($dbHost) || empty($dbName) || empty($dbUser)) {
    echo "❌ ERREUR: Configuration incomplète!\n";
    echo "Vérifiez que les variables suivantes sont définies:\n";
    echo "  - DB_HOST\n";
    echo "  - DB_NAME\n";
    echo "  - DB_USER\n";
    echo "  - DB_PASS\n\n";
    exit(1);
}

// Liste des configurations à tester
$configsToTest = [
    [
        'name' => 'Configuration actuelle (localhost)',
        'host' => $dbHost,
        'port' => 3306,
        'dbname' => $dbName,
        'username' => $dbUser,
        'password' => $dbPass
    ],
    [
        'name' => 'localhost avec port explicite',
        'host' => 'localhost',
        'port' => 3306,
        'dbname' => $dbName,
        'username' => $dbUser,
        'password' => $dbPass
    ],
    [
        'name' => '127.0.0.1 (au lieu de localhost)',
        'host' => '127.0.0.1',
        'port' => 3306,
        'dbname' => $dbName,
        'username' => $dbUser,
        'password' => $dbPass
    ],
    [
        'name' => 'Hostinger MySQL (mysql.hostinger.com)',
        'host' => 'mysql.hostinger.com',
        'port' => 3306,
        'dbname' => $dbName,
        'username' => $dbUser,
        'password' => $dbPass
    ],
    [
        'name' => 'Hostinger MySQL avec port 3306 explicite',
        'host' => 'mysql.hostinger.com',
        'port' => 3306,
        'dbname' => $dbName,
        'username' => $dbUser,
        'password' => $dbPass
    ],
    [
        'name' => 'Hostinger MySQL avec port 3307',
        'host' => 'mysql.hostinger.com',
        'port' => 3307,
        'dbname' => $dbName,
        'username' => $dbUser,
        'password' => $dbPass
    ]
];

// Si le host actuel n'est pas localhost, ajouter des variantes
if ($dbHost !== 'localhost' && $dbHost !== '127.0.0.1') {
    $configsToTest[] = [
        'name' => 'Host actuel avec port 3306 explicite',
        'host' => $dbHost,
        'port' => 3306,
        'dbname' => $dbName,
        'username' => $dbUser,
        'password' => $dbPass
    ];
}

echo "Test de connexion avec différentes configurations...\n\n";

$successfulConfig = null;
$errors = [];

foreach ($configsToTest as $config) {
    echo "Test: {$config['name']}\n";
    echo "  Host: {$config['host']}:{$config['port']}\n";
    
    try {
        // Tester d'abord si le port est accessible
        $socket = @fsockopen($config['host'], $config['port'], $errno, $errstr, 2);
        if (!$socket) {
            throw new Exception("Port {$config['port']} non accessible: $errstr ($errno)");
        }
        fclose($socket);
        echo "  ✓ Port {$config['port']} accessible\n";
        
        // Tester la connexion PDO
        $dsn = "mysql:host={$config['host']};port={$config['port']};dbname={$config['dbname']};charset=utf8mb4";
        $pdo = new PDO($dsn, $config['username'], $config['password'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_TIMEOUT => 5
        ]);
        
        // Tester une requête simple
        $stmt = $pdo->query("SELECT 1 as test, DATABASE() as current_db, VERSION() as mysql_version");
        $result = $stmt->fetch(PDO::FETCH_ASSOC);
        
        echo "  ✓ Connexion réussie!\n";
        echo "    Base de données: {$result['current_db']}\n";
        echo "    Version MySQL: {$result['mysql_version']}\n";
        
        $successfulConfig = $config;
        break;
        
    } catch (PDOException $e) {
        $errorMsg = $e->getMessage();
        echo "  ❌ Échec: $errorMsg\n";
        $errors[] = [
            'config' => $config['name'],
            'error' => $errorMsg
        ];
    } catch (Exception $e) {
        $errorMsg = $e->getMessage();
        echo "  ❌ Échec: $errorMsg\n";
        $errors[] = [
            'config' => $config['name'],
            'error' => $errorMsg
        ];
    }
    
    echo "\n";
}

echo "=========================================\n";
echo "RÉSUMÉ\n";
echo "=========================================\n\n";

if ($successfulConfig) {
    echo "✅ CONNEXION RÉUSSIE!\n\n";
    echo "Configuration qui fonctionne:\n";
    echo "  Host: {$successfulConfig['host']}\n";
    echo "  Port: {$successfulConfig['port']}\n";
    echo "  Database: {$successfulConfig['dbname']}\n";
    echo "  Username: {$successfulConfig['username']}\n\n";
    
    echo "ACTION REQUISE:\n";
    echo "Mettez à jour votre fichier .env ou config.php avec:\n";
    echo "  DB_HOST={$successfulConfig['host']}\n";
    if ($successfulConfig['port'] != 3306) {
        echo "  DB_PORT={$successfulConfig['port']}\n";
    }
    echo "\n";
    
    // Vérifier si le DSN doit inclure le port
    if ($successfulConfig['port'] != 3306 || $successfulConfig['host'] !== 'localhost') {
        echo "NOTE: Si vous utilisez Database.php, vous devrez peut-être modifier\n";
        echo "le DSN pour inclure le port explicitement:\n";
        echo "  \$dsn = \"mysql:host={$successfulConfig['host']};port={$successfulConfig['port']};dbname={$successfulConfig['dbname']};charset=utf8mb4\";\n\n";
    }
} else {
    echo "❌ AUCUNE CONNEXION RÉUSSIE\n\n";
    echo "Toutes les tentatives ont échoué. Causes possibles:\n";
    echo "  1. MySQL/MariaDB n'est pas démarré sur le serveur\n";
    echo "  2. Les credentials sont incorrects\n";
    echo "  3. Le firewall bloque la connexion\n";
    echo "  4. MySQL n'écoute pas sur le port attendu\n";
    echo "  5. L'hôte MySQL est différent (vérifiez avec votre hébergeur)\n\n";
    
    echo "Erreurs détaillées:\n";
    foreach ($errors as $error) {
        echo "  - {$error['config']}: {$error['error']}\n";
    }
    echo "\n";
    
    echo "ACTIONS RECOMMANDÉES:\n";
    echo "  1. Vérifiez que MySQL est démarré: systemctl status mysql (ou mariadb)\n";
    echo "  2. Vérifiez les logs MySQL: tail -f /var/log/mysql/error.log\n";
    echo "  3. Contactez votre hébergeur pour confirmer:\n";
    echo "     - L'hôte MySQL (peut être mysql.votre-hebergeur.com)\n";
    echo "     - Le port MySQL (généralement 3306)\n";
    echo "     - Que votre IP est autorisée à se connecter\n";
    echo "  4. Testez la connexion depuis la ligne de commande:\n";
    echo "     mysql -h {$dbHost} -u {$dbUser} -p {$dbName}\n";
}

echo "=========================================\n";

exit($successfulConfig ? 0 : 1);

