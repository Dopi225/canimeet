<?php
/**
 * Script de test des endpoints critiques
 * Usage: php scripts/test_endpoints_critiques.php [base_url]
 * Exemple: php scripts/test_endpoints_critiques.php http://localhost
 */

$baseUrl = $argv[1] ?? 'http://localhost';
$baseUrl = rtrim($baseUrl, '/');

function testEndpoint($url, $method = 'GET', $data = null, $headers = []) {
    $ch = curl_init($url);
    
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => array_merge([
            'Content-Type: application/json',
            'Accept: application/json'
        ], $headers),
        CURLOPT_TIMEOUT => 10,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_SSL_VERIFYPEER => false,
        CURLOPT_SSL_VERIFYHOST => false
    ]);
    
    if ($data !== null && in_array($method, ['POST', 'PUT', 'PATCH'])) {
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($data));
    }
    
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $error = curl_error($ch);
    curl_close($ch);
    
    return [
        'http_code' => $httpCode,
        'response' => $response,
        'error' => $error
    ];
}

function printResult($name, $result) {
    $status = $result['http_code'];
    $isSuccess = $status >= 200 && $status < 300;
    $isError = $status >= 500;
    
    $icon = $isSuccess ? '✓' : ($isError ? '✗' : '⚠');
    $color = $isSuccess ? 'green' : ($isError ? 'red' : 'yellow');
    
    echo sprintf(
        "[%s] %s %s - HTTP %d\n",
        date('H:i:s'),
        $icon,
        $name,
        $status
    );
    
    if ($result['error']) {
        echo "  Erreur CURL: {$result['error']}\n";
    }
    
    if ($isError) {
        $responseData = json_decode($result['response'], true);
        if ($responseData && isset($responseData['error'])) {
            echo "  Message: {$responseData['error']}\n";
        }
    }
}

echo "=========================================\n";
echo "TEST DES ENDPOINTS CRITIQUES\n";
echo "Base URL: $baseUrl\n";
echo "=========================================\n\n";

$endpoints = [
    'Healthcheck' => [
        'url' => "$baseUrl/api/healthz",
        'method' => 'GET'
    ],
    'Captcha Check' => [
        'url' => "$baseUrl/api/captcha/check?action=login",
        'method' => 'GET'
    ],
    'Captcha Challenge' => [
        'url' => "$baseUrl/api/captcha/challenge",
        'method' => 'POST'
    ],
    'Auth Login (sans credentials)' => [
        'url' => "$baseUrl/api/auth/login",
        'method' => 'POST',
        'data' => ['email' => 'test@example.com', 'password' => 'test']
    ],
    'CSRF Token' => [
        'url' => "$baseUrl/api/csrf/token",
        'method' => 'GET'
    ]
];

$results = [];
$errors = 0;

foreach ($endpoints as $name => $config) {
    $result = testEndpoint(
        $config['url'],
        $config['method'] ?? 'GET',
        $config['data'] ?? null
    );
    
    printResult($name, $result);
    $results[$name] = $result;
    
    if ($result['http_code'] >= 500) {
        $errors++;
    }
    
    echo "\n";
}

echo "=========================================\n";
echo "RÉSUMÉ\n";
echo "=========================================\n";
echo "Endpoints testés: " . count($endpoints) . "\n";
echo "Erreurs 500: $errors\n";
echo "Statut: " . ($errors === 0 ? "✓ TOUS LES ENDPOINTS FONCTIONNENT" : "✗ ERREURS DÉTECTÉES") . "\n";
echo "=========================================\n";

exit($errors > 0 ? 1 : 0);

