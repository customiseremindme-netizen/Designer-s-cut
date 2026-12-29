<?php
declare(strict_types=1);

namespace Cut\Core;

final class Request
{
    private static ?array $json = null;
    public static string $nonce = '';

    public static function method(): string
    {
        $m = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
        return $m === 'POST' && isset($_SERVER['HTTP_X_HTTP_METHOD_OVERRIDE']) ? strtoupper($_SERVER['HTTP_X_HTTP_METHOD_OVERRIDE']) : $m;
    }

    public static function path(): string
    {
        $p = rawurldecode((string) parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH));
        $p = '/' . trim(preg_replace('#/+#', '/', $p) ?? '', '/');
        return mb_check_encoding($p, 'UTF-8') && !str_contains($p, "\0") ? $p : '/';
    }

    public static function https(): bool
    {
        return (($_SERVER['HTTPS'] ?? '') !== '' && strtolower((string) $_SERVER['HTTPS']) !== 'off')
            || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https' || (int) ($_SERVER['SERVER_PORT'] ?? 0) === 443;
    }

    public static function host(): string
    {
        $h = strtolower((string) ($_SERVER['HTTP_HOST'] ?? 'localhost'));
        return preg_match('/^[a-z0-9.\-]+(:\d+)?$/', $h) ? $h : 'localhost';
    }

    public static function origin(): string
    {
        return (self::https() ? 'https://' : 'http://') . self::host();
    }

    public static function ip(): string
    {
        $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
        // Behind the host's own proxy the real address is the first forwarded one.
        if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) && !empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
            $f = trim(explode(',', (string) $_SERVER['HTTP_X_FORWARDED_FOR'])[0]);
            if (filter_var($f, FILTER_VALIDATE_IP)) {
                return $f;
            }
        }
        return $ip;
    }

    public static function agent(): string
    {
        return substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 400);
    }

    public static function header(string $name): string
    {
        return (string) ($_SERVER['HTTP_' . strtoupper(str_replace('-', '_', $name))] ?? '');
    }

    public static function raw(int $max = 33554432): string
    {
        $len = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
        if ($len > $max) {
            throw new HttpError(413);
        }
        return (string) file_get_contents('php://input', false, null, 0, $max + 1);
    }

    /** Body as an array, whatever way it was sent. */
    public static function body(): array
    {
        if (self::$json === null) {
            $type = strtolower((string) ($_SERVER['CONTENT_TYPE'] ?? ''));
            if (str_contains($type, 'json') || str_starts_with($type, 'text/plain')) {
                $v = json_decode(self::raw(), true, 64);
                self::$json = is_array($v) ? $v : [];
            } else {
                self::$json = $_POST;
            }
        }
        return self::$json;
    }

    public static function input(string $key, mixed $default = null): mixed
    {
        return self::body()[$key] ?? $default;
    }

    public static function str(string $key, int $max = 500, string $default = ''): string
    {
        $v = self::input($key, $default);
        return is_scalar($v) ? Text::clean((string) $v, $max) : $default;
    }

    public static function query(string $key, string $default = ''): string
    {
        $v = $_GET[$key] ?? $default;
        return is_string($v) ? Text::clean($v, 400) : $default;
    }

    public static function wantsJson(): bool
    {
        return str_starts_with(self::path(), '/api/') || str_contains((string) ($_SERVER['HTTP_ACCEPT'] ?? ''), 'application/json');
    }
}
