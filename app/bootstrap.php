<?php
declare(strict_types=1);

namespace Cut;

const VERSION = '1.0.0';
define('CUT_ROOT', dirname(__DIR__));
mb_internal_encoding('UTF-8');
date_default_timezone_set('UTC');

spl_autoload_register(static function (string $class): void {
    if (str_starts_with($class, 'Cut\\')) {
        $file = CUT_ROOT . '/app/' . str_replace('\\', '/', substr($class, 4)) . '.php';
        if (is_file($file)) {
            require $file;
        }
    }
});

require __DIR__ . '/helpers.php';
