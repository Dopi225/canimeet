<?php

require_once __DIR__ . '/../controllers/SupportController.php';

$supportController = new SupportController();

// Routes support
$router->post('/support/tickets', function() use ($supportController) {
    $supportController->createTicket();
});

$router->get('/support/tickets', function() use ($supportController) {
    $supportController->getTickets();
});

$router->get('/support/faq', function() use ($supportController) {
    $supportController->getFaq($_GET);
});

$router->get('/support/faq/search', function() use ($supportController) {
    $supportController->searchFaq($_GET);
});

