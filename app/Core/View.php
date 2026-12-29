<?php
declare(strict_types=1);

namespace Cut\Core;

final class View
{
    public static function render(string $__view, array $__data = []): string
    {
        extract($__data, EXTR_SKIP);
        ob_start();
        try {
            require CUT_ROOT . '/views/' . $__view . '.php';
            return (string) ob_get_clean();
        } catch (\Throwable $x) {
            ob_end_clean();
            throw $x;
        }
    }

    public static function page(string $name, array $data = [], ?int $status = null): never
    {
        http_response_code($status ?? (http_response_code() ?: 200));
        header('Content-Type: text/html; charset=utf-8');
        echo self::render($name, $data);
        exit;
    }
}
