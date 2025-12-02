<?php

// Routes feedback
$feedbackController = new FeedbackController();

// POST /api/feedback - Créer un feedback (accessible même sans auth pour les bugs)
$router->post('/feedback', [$feedbackController, 'create']);

// GET /api/feedback - Liste des feedbacks (admin uniquement)
$router->get('/feedback', [$feedbackController, 'getAll'], ['Middleware::auth']);

// PUT /api/feedback/{id} - Mettre à jour un feedback (admin uniquement)
$router->put('/feedback/:id', [$feedbackController, 'update'], ['Middleware::auth']);

