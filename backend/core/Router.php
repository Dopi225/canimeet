<?php

class Router {
    private $routes = [];
    private $middlewares = [];

    public function addRoute($method, $path, $handler, $middleware = []) {
        $this->routes[] = [
            'method' => strtoupper($method),
            'path' => $path,
            'handler' => $handler,
            'middleware' => $middleware
        ];
    }

    public function get($path, $handler, $middleware = []) {
        $this->addRoute('GET', $path, $handler, $middleware);
    }

    public function post($path, $handler, $middleware = []) {
        $this->addRoute('POST', $path, $handler, $middleware);
    }

    public function put($path, $handler, $middleware = []) {
        $this->addRoute('PUT', $path, $handler, $middleware);
    }

    public function patch($path, $handler, $middleware = []) {
        $this->addRoute('PATCH', $path, $handler, $middleware);
    }

    public function delete($path, $handler, $middleware = []) {
        $this->addRoute('DELETE', $path, $handler, $middleware);
    }

    public function dispatch() {
        $startTime = microtime(true);
        $method = $_SERVER['REQUEST_METHOD'];
        $path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
        // Enlever le préfixe /backend/public ou /api si présent
        $path = preg_replace('#^/backend/public#', '', $path);
        $path = preg_replace('#^/api#', '', $path);
        // Normaliser le chemin : garder le slash initial, enlever le trailing slash sauf pour la racine
        $path = rtrim($path, '/') ?: '/';

        $userId = $GLOBALS['current_user_id'] ?? null;
        $statusCode = 404;

        foreach ($this->routes as $route) {
            if ($route['method'] === $method && $this->matchPath($route['path'], $path, $params)) {
                // Exécuter les middlewares
                foreach ($route['middleware'] as $middleware) {
                    $result = null;
                    
                    if (is_string($middleware) && strpos($middleware, '::') !== false) {
                        [$class, $method] = explode('::', $middleware);
                        if (class_exists($class) && method_exists($class, $method)) {
                            $result = call_user_func([$class, $method]);
                        } else {
                            // Middleware non trouvé, logger et continuer (ne pas bloquer)
                            Logger::warning("Router: Middleware not found: $class::$method");
                            continue;
                        }
                    } elseif (is_array($middleware) && count($middleware) === 2 && is_object($middleware[0]) && is_string($middleware[1])) {
                        // Format [object, 'method']
                        if (method_exists($middleware[0], $middleware[1])) {
                            $result = call_user_func($middleware);
                        }
                    } elseif (is_callable($middleware)) {
                        $result = $middleware();
                    } else {
                        // Format non reconnu, logger et continuer
                        Logger::warning("Router: Unknown middleware format", ['middleware' => $middleware]);
                        continue;
                    }
                    
                    if ($result !== true) {
                        $statusCode = http_response_code();
                        $duration = microtime(true) - $startTime;
                        Logger::api($method, $path, $statusCode, $userId, $duration);
                        return;
                    }
                }

                // Exécuter le handler
                if (is_callable($route['handler'])) {
                    call_user_func($route['handler'], $params);
                } else {
                    $this->callController($route['handler'], $params);
                }
                
                $statusCode = http_response_code() ?: 200;
                $duration = microtime(true) - $startTime;
                Logger::api($method, $path, $statusCode, $userId, $duration);
                return;
            }
        }

        http_response_code(404);
        echo json_encode(['error' => 'Route not found']);
        $duration = microtime(true) - $startTime;
        Logger::api($method, $path, 404, $userId, $duration);
    }

    private function matchPath($routePath, $requestPath, &$params) {
        $params = [];
        $routeParts = explode('/', trim($routePath, '/'));
        $requestParts = explode('/', trim($requestPath, '/'));

        if (count($routeParts) !== count($requestParts)) {
            return false;
        }

        foreach ($routeParts as $index => $routePart) {
            if (preg_match('/^\{(\w+)\}$/', $routePart, $matches)) {
                $params[$matches[1]] = $requestParts[$index];
            } elseif ($routePart !== $requestParts[$index]) {
                return false;
            }
        }

        return true;
    }

    private function callController($handler, $params) {
        if (is_string($handler) && strpos($handler, '@') !== false) {
            [$controller, $method] = explode('@', $handler);
            $controllerFile = __DIR__ . '/../controllers/' . $controller . '.php';

            if (file_exists($controllerFile)) {
                require_once $controllerFile;
                $controllerInstance = new $controller();
                if (method_exists($controllerInstance, $method)) {
                    // Passer $params comme un seul argument (tableau associatif)
                    call_user_func_array([$controllerInstance, $method], [$params]);
                } else {
                    http_response_code(404);
                    echo json_encode(['error' => 'Method not found']);
                }
            } else {
                http_response_code(404);
                echo json_encode(['error' => 'Controller not found']);
            }
        }
    }
}

