<?php
/**
 * Stub PHPUnit pour Intelephense
 * Ce fichier permet à Intelephense de reconnaître les classes et méthodes PHPUnit
 * sans avoir besoin d'installer PHPUnit dans le projet
 */

namespace PHPUnit\Framework;

/**
 * Classe de base pour tous les tests PHPUnit
 */
class TestCase {
    /**
     * @param mixed $condition
     * @param string $message
     * @return void
     */
    public function assertTrue($condition, $message = '') {}
    
    /**
     * @param mixed $condition
     * @param string $message
     * @return void
     */
    public function assertFalse($condition, $message = '') {}
    
    /**
     * @param mixed $expected
     * @param mixed $actual
     * @param string $message
     * @return void
     */
    public function assertEquals($expected, $actual, $message = '') {}
    
    /**
     * @param mixed $expected
     * @param mixed $actual
     * @param string $message
     * @return void
     */
    public function assertNotEquals($expected, $actual, $message = '') {}
    
    /**
     * @param string $needle
     * @param string $haystack
     * @param string $message
     * @return void
     */
    public function assertStringContainsString($needle, $haystack, $message = '') {}
    
    /**
     * @param string $needle
     * @param string $haystack
     * @param string $message
     * @return void
     */
    public function assertStringNotContainsString($needle, $haystack, $message = '') {}
    
    /**
     * @param mixed $expected
     * @param mixed $actual
     * @param float $delta
     * @param string $message
     * @return void
     */
    public function assertEqualsWithDelta($expected, $actual, $delta, $message = '') {}
    
    /**
     * @param mixed $expected
     * @param mixed $actual
     * @param string $message
     * @return void
     */
    public function assertGreaterThan($expected, $actual, $message = '') {} 
    
    /**
     * @param mixed $expected
     * @param mixed $actual
     * @param string $message
     * @return void
     */
    public function assertLessThan($expected, $actual, $message = '') {}
    
    /**
     * @param mixed $expected
     * @param mixed $actual
     * @param string $message
     * @return void
     */
    public function assertGreaterThanOrEqual($expected, $actual, $message = '') {}
    
    /**
     * @param mixed $expected
     * @param mixed $actual
     * @param string $message
     * @return void
     */
    public function assertLessThanOrEqual($expected, $actual, $message = '') {}
    
    /**
     * @param object $object
     * @param string $attributeName
     * @param string $message
     * @return void
     */
    public function assertObjectHasAttribute($attributeName, $object, $message = '') {}
    
    /**
     * @param string $exception
     * @param callable $callback
     * @param string $message
     * @return void
     */
    public function expectException($exception, $message = '') {}
    
    /**
     * @return void
     */
    protected function setUp(): void {}
    
    /**
     * @return void
     */
    protected function tearDown(): void {}
}

