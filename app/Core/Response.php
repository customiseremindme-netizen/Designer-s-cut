<?php
declare(strict_types=1);

namespace Cut\Core;

final class Response
{
    public static function json(mixed $data, int $status = 200): never
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        echo jenc($data);
        exit;
    }

    public static function text(string $body, string $type = 'text/plain', int $cache = 0): never
    {
        header('Content-Type: ' . $type . '; charset=utf-8');
        header('Cache-Control: ' . ($cache ? 'public, max-age=' . $cache : 'no-store'));
        echo $body;
        exit;
    }

    public static function redirect(string $url, int $status = 302): never
    {
        header('Location: ' . $url, true, $status);
        header('Cache-Control: ' . ($status === 301 ? 'public, max-age=3600' : 'no-store'));
        exit;
    }

    /** Security headers for every page. $frame: who may show the page in a frame. For '*' nothing is sent, because browsers read a star as "any website" and would still refuse apps and pages opened from a folder. */
    public static function guard(string $frame = "'self'", array $script = [], array $extra = []): void
    {
        Request::$nonce = Request::$nonce ?: Crypto::token(12);
        $s = implode(' ', ["'self'", "'nonce-" . Request::$nonce . "'", ...$script]);
        $csp = ["default-src 'self'", "script-src $s", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob: https:", "media-src 'self' blob: https:", "font-src 'self' data:", "connect-src 'self' " . implode(' ', $extra['connect'] ?? []), "frame-src 'self' https:", "worker-src 'self' blob:", "object-src 'none'", "base-uri 'self'", "form-action 'self'", ...($frame === '*' ? [] : ['frame-ancestors ' . $frame])];
        header('Content-Security-Policy: ' . implode('; ', $csp));
        header('X-Content-Type-Options: nosniff');
        header('Referrer-Policy: strict-origin-when-cross-origin');
        header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
        if ($frame === "'none'" || $frame === "'self'") {
            header('X-Frame-Options: ' . ($frame === "'none'" ? 'DENY' : 'SAMEORIGIN'));
        }
        if (Request::https()) {
            header('Strict-Transport-Security: max-age=15552000');
        }
    }

    /** Send a file, with range support for large PDFs. */
    public static function file(string $path, string $type, string $cache = 'private, max-age=0', ?string $download = null): never
    {
        $size = (int) filesize($path);
        header('Content-Type: ' . $type);
        header('Cache-Control: ' . $cache);
        header('X-Content-Type-Options: nosniff');
        header('Accept-Ranges: bytes');
        if ($download !== null) {
            $ascii = preg_replace('/[^\w.\- ]+/', '-', $download);
            header('Content-Disposition: attachment; filename="' . $ascii . '"; filename*=UTF-8\'\'' . rawurlencode($download));
        }
        $from = 0;
        $to = $size - 1;
        if (preg_match('/^bytes=(\d*)-(\d*)$/', (string) ($_SERVER['HTTP_RANGE'] ?? ''), $m) && ($m[1] !== '' || $m[2] !== '')) {
            $from = $m[1] === '' ? max(0, $size - (int) $m[2]) : (int) $m[1];
            $to = $m[1] !== '' && $m[2] !== '' ? min($to, (int) $m[2]) : $to;
            if ($from > $to || $from >= $size) {
                http_response_code(416);
                header('Content-Range: bytes */' . $size);
                exit;
            }
            http_response_code(206);
            header("Content-Range: bytes $from-$to/$size");
        }
        header('Content-Length: ' . ($to - $from + 1));
        if (Request::method() === 'HEAD') {
            exit;
        }
        while (ob_get_level()) {
            ob_end_clean();
        }
        $f = fopen($path, 'rb');
        fseek($f, $from);
        $left = $to - $from + 1;
        while ($left > 0 && !feof($f) && !connection_aborted()) {
            $chunk = (string) fread($f, min(262144, $left));
            $left -= strlen($chunk);
            echo $chunk;
            flush();
        }
        exit;
    }
}
