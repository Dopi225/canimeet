<?php
/**
 * Stub Sentry pour Intelephense
 * Ce fichier permet à Intelephense de reconnaître les classes et fonctions Sentry
 * sans avoir besoin d'installer Sentry dans le projet
 */

namespace Sentry;

class SentrySdk {}

class Event {
    public function getRequest() {
        return [];
    }
}

class EventHint {}

namespace Sentry\State;

class Scope {
    public function setUser(array $user): void {}
    public function setContext(string $key, array $context): void {}
}

namespace Sentry;

class Severity {
    public static function debug(): Severity { return new self(); }
    public static function info(): Severity { return new self(); }
    public static function warning(): Severity { return new self(); }
    public static function error(): Severity { return new self(); }
    public static function fatal(): Severity { return new self(); }
}

function init(array $options): void {}
function captureException(\Throwable $exception): void {}
function captureMessage(string $message, ?Severity $level = null): void {}
function configureScope(callable $callback): void {}

