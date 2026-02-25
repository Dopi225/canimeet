<?php
/**
 * Fichier de debug pour diagnostiquer les problèmes de routage
 */
@require_once __DIR__ . '/../config/load_env.php';
$isProduction = ($_ENV['APP_ENV'] ?? 'production') === 'production';
if ($isProduction) {
    http_response_code(404);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['success' => false, 'error' => 'Not found']);
    exit;
}

header('Content-Type: application/json');

$debug = [
    'REQUEST_URI' => $_SERVER['REQUEST_URI'] ?? 'N/A',
    'SCRIPT_NAME' => $_SERVER['SCRIPT_NAME'] ?? 'N/A',
    'PHP_SELF' => $_SERVER['PHP_SELF'] ?? 'N/A',
    'PATH_INFO' => $_SERVER['PATH_INFO'] ?? 'N/A',
    'REQUEST_METHOD' => $_SERVER['REQUEST_METHOD'] ?? 'N/A',
    'QUERY_STRING' => $_SERVER['QUERY_STRING'] ?? 'N/A',
    'DOCUMENT_ROOT' => $_SERVER['DOCUMENT_ROOT'] ?? 'N/A',
    'parsed_path' => parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH),
    'cleaned_path_1' => preg_replace('#^/backend/public#', '', parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH)),
    'cleaned_path_2' => preg_replace('#^/api#', '', preg_replace('#^/backend/public#', '', parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH))),
];

echo json_encode($debug, JSON_PRETTY_PRINT);

