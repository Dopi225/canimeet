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

                // Exécuter le handler avec gestion d'exceptions
                try {
                    if (is_array($route['handler']) && count($route['handler']) === 2) {
                        // 🔥 FIX PROD : Format array [$controllerInstance, 'method']
                        [$controllerInstance, $method] = $route['handler'];
                        if (is_object($controllerInstance) && method_exists($controllerInstance, $method)) {
                            // Vérifier le nombre de paramètres de la méthode
                            try {
                                $reflection = new ReflectionMethod($controllerInstance, $method);
                                $numParams = $reflection->getNumberOfParameters();
                                
                                if ($numParams === 0) {
                                    // Méthode sans paramètres
                                    call_user_func([$controllerInstance, $method]);
                                } else {
                                    // Méthode avec paramètres - passer $params
                                    call_user_func_array([$controllerInstance, $method], [$params]);
                                }
                            } catch (ReflectionException $e) {
                                // Si reflection échoue, essayer avec params (fallback)
                                call_user_func_array([$controllerInstance, $method], [$params]);
                            }
                        } else {
                            throw new Exception("Handler array invalid: controller or method not found");
                        }
                    } elseif (is_callable($route['handler'])) {
                        // Handler callable directement (closure, etc.) - passer params par défaut
                        call_user_func($route['handler'], $params);
                    } else {
                        // Format string 'Controller@method'
                        $this->callController($route['handler'], $params);
                    }
                    
                    $statusCode = http_response_code() ?: 200;
                    $duration = microtime(true) - $startTime;
                    Logger::api($method, $path, $statusCode, $userId, $duration);
                    return;
                } catch (Exception $e) {
                    // Logger l'erreur avant de la propager
                    Logger::error('Router::dispatch - Exception in handler', [
                        'error' => $e->getMessage(),
                        'file' => $e->getFile(),
                        'line' => $e->getLine(),
                        'trace' => $e->getTraceAsString(),
                        'path' => $path,
                        'method' => $method
                    ]);
                    // Propager l'exception pour qu'elle soit gérée par le gestionnaire global
                    throw $e;
                } catch (Error $e) {
                    // Logger les erreurs fatales aussi
                    Logger::error('Router::dispatch - Fatal error in handler', [
                        'error' => $e->getMessage(),
                        'file' => $e->getFile(),
                        'line' => $e->getLine(),
                        'trace' => $e->getTraceAsString(),
                        'path' => $path,
                        'method' => $method
                    ]);
                    throw $e;
                }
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
                try {
                    $controllerInstance = new $controller();
                    if (method_exists($controllerInstance, $method)) {
                        // 🔥 FIX PROD : Vérifier le nombre de paramètres de la méthode
                        $reflection = new ReflectionMethod($controllerInstance, $method);
                        $numParams = $reflection->getNumberOfParameters();
                        
                        if ($numParams === 0) {
                            // Méthode sans paramètres
                            call_user_func([$controllerInstance, $method]);
                        } else {
                            // Méthode avec paramètres - passer $params
                            call_user_func_array([$controllerInstance, $method], [$params]);
                        }
                    } else {
                        Logger::error('Router::callController - Method not found', [
                            'controller' => $controller,
                            'method' => $method
                        ]);
                        http_response_code(404);
                        Response::error('Method not found', 404);
                    }
                } catch (Exception $e) {
                    // Logger et propager
                    Logger::error('Router::callController - Exception in controller', [
                        'controller' => $controller,
                        'method' => $method,
                        'error' => $e->getMessage(),
                        'file' => $e->getFile(),
                        'line' => $e->getLine()
                    ]);
                    throw $e;
                } catch (Error $e) {
                    Logger::error('Router::callController - Fatal error in controller', [
                        'controller' => $controller,
                        'method' => $method,
                        'error' => $e->getMessage(),
                        'file' => $e->getFile(),
                        'line' => $e->getLine()
                    ]);
                    throw $e;
                }
            } else {
                Logger::error('Router::callController - Controller file not found', [
                    'controller' => $controller,
                    'file' => $controllerFile
                ]);
                http_response_code(404);
                Response::error('Controller not found', 404);
            }
        } elseif (is_array($handler) && count($handler) === 2) {
            // 🔥 FIX PROD : Gérer les handlers en format array [$controllerInstance, 'method']
            [$controllerInstance, $method] = $handler;
            try {
                if (is_object($controllerInstance) && method_exists($controllerInstance, $method)) {
                    // Vérifier le nombre de paramètres de la méthode
                    $reflection = new ReflectionMethod($controllerInstance, $method);
                    $numParams = $reflection->getNumberOfParameters();
                    
                    if ($numParams === 0) {
                        // Méthode sans paramètres
                        call_user_func([$controllerInstance, $method]);
                    } else {
                        // Méthode avec paramètres - passer $params
                        call_user_func_array([$controllerInstance, $method], [$params]);
                    }
                } else {
                    Logger::error('Router::callController - Invalid handler array', [
                        'handler' => $handler
                    ]);
                    http_response_code(500);
                    Response::error('Invalid handler', 500);
                }
            } catch (Exception $e) {
                Logger::error('Router::callController - Exception in array handler', [
                    'error' => $e->getMessage(),
                    'file' => $e->getFile(),
                    'line' => $e->getLine()
                ]);
                throw $e;
            } catch (Error $e) {
                Logger::error('Router::callController - Fatal error in array handler', [
                    'error' => $e->getMessage(),
                    'file' => $e->getFile(),
                    'line' => $e->getLine()
                ]);
                throw $e;
            }
        }
    }
}

