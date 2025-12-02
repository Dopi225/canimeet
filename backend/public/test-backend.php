<?php
/**
 * Script de test pour vérifier que le backend fonctionne
 * Accès: https://votre-domaine.com/api/test-backend.php
 */

header('Content-Type: application/json');

$response = [
    'status' => 'ok',
    'message' => 'Backend PHP fonctionne correctement',
    'timestamp' => date('Y-m-d H:i:s'),
    'server' => [
        'php_version' => PHP_VERSION,
        'request_uri' => $_SERVER['REQUEST_URI'] ?? 'N/A',
        'request_method' => $_SERVER['REQUEST_METHOD'] ?? 'N/A',
        'script_name' => $_SERVER['SCRIPT_NAME'] ?? 'N/A',
    ],
    'paths' => [
        'document_root' => $_SERVER['DOCUMENT_ROOT'] ?? 'N/A',
        'script_filename' => __FILE__,
    ]
];

// Test de connexion à la base de données
try {
    $config = require __DIR__ . '/../config/config.php';
    $db = $config['database'];
    
    $dsn = "mysql:host={$db['host']};dbname={$db['dbname']};charset={$db['charset']}";
    $pdo = new PDO($dsn, $db['username'], $db['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION
    ]);
    
    $response['database'] = [
        'status' => 'connected',
        'host' => $db['host'],
        'dbname' => $db['dbname']
    ];
} catch (Exception $e) {
    $response['database'] = [
        'status' => 'error',
        'message' => $e->getMessage()
    ];
}

echo json_encode($response, JSON_PRETTY_PRINT);


