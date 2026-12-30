<?php
declare(strict_types=1);

namespace Cut\Core;

/** Paths, configuration, settings and the database connection. */
final class App
{
    private static ?string $data = null;
    private static ?array $config = null;
    private static ?DB $db = null;
    private static ?array $settings = null;

    /**
     * Where uploads, the database and configuration live. Kept beside the web folder, not
     * inside it, so files cannot be downloaded directly and a redeploy never deletes them.
     */
    public static function dataDir(string $sub = ''): string
    {
        if (self::$data === null) {
            $env = getenv('APP_DATA_DIR') ?: ($_SERVER['APP_DATA_DIR'] ?? '');
            $beside = dirname(CUT_ROOT) . '/designers-cut-data';
            // A subdomain's folder can lie inside another website's folder. The data goes beside that one, or a deploy of the other website could delete it.
            if (preg_match('#^(.*?)/public_html/(.+)$#', CUT_ROOT, $m)) {
                $beside = $m[1] . '/designers-cut-data-' . trim(preg_replace('/[^a-z0-9]+/', '-', strtolower($m[2])) ?? '', '-');
            }
            $inside = CUT_ROOT . '/storage';
            if ($env !== '') {
                self::$data = rtrim((string) $env, '/');
            } elseif (is_dir($beside) || (!is_file($inside . '/config.php') && @mkdir($beside, 0750, true))) {
                self::$data = $beside;
            } else {
                self::$data = $inside;
            }
            if (!is_dir(self::$data)) {
                @mkdir(self::$data, 0750, true);
            }
            // On some hosts this folder still lies inside another website's folder, so it always says no itself.
            if (is_dir(self::$data) && !is_file(self::$data . '/.htaccess')) {
                @file_put_contents(self::$data . '/.htaccess', "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n<IfModule mod_rewrite.c>\nRewriteEngine On\nRewriteRule ^ - [F]\n</IfModule>\n");
            }
        }
        $dir = self::$data . ($sub !== '' ? '/' . $sub : '');
        if ($sub !== '' && !is_dir($dir)) {
            @mkdir($dir, 0750, true);
        }
        return $dir;
    }

    public static function installed(): bool
    {
        return is_file(self::dataDir() . '/config.php');
    }

    public static function config(?string $key = null, mixed $default = null): mixed
    {
        if (self::$config === null) {
            $f = self::dataDir() . '/config.php';
            self::$config = is_file($f) ? (array) require $f : [];
        }
        return $key === null ? self::$config : (self::$config[$key] ?? $default);
    }

    public static function writeConfig(array $config): void
    {
        $f = self::dataDir() . '/config.php';
        $tmp = $f . '.tmp';
        file_put_contents($tmp, "<?php\n// Written by the installer. Keep this file private.\nreturn " . var_export($config, true) . ";\n");
        chmod($tmp, 0600);
        rename($tmp, $f);
        if (function_exists('opcache_invalidate')) {
            @opcache_invalidate($f, true);
        }
        self::$config = $config;
        self::$db = null;
    }

    public static function db(): DB
    {
        return self::$db ??= DB::connect((array) self::config('db', []));
    }

    public static function key(): string
    {
        return (string) self::config('key', '');
    }

    // ---------------------------------------------------------------- settings

    public static function setting(string $name, mixed $default = null): mixed
    {
        if (self::$settings === null) {
            self::$settings = [];
            if (self::installed()) {
                foreach (self::db()->all('SELECT name, value FROM settings') as $r) {
                    self::$settings[$r['name']] = json_decode((string) $r['value'], true);
                }
            }
        }
        return self::$settings[$name] ?? $default ?? Defaults::SETTINGS[$name] ?? null;
    }

    public static function saveSettings(array $values): void
    {
        foreach ($values as $k => $v) {
            self::db()->upsert('settings', ['name' => $k], ['value' => jenc($v)]);
        }
        self::$settings = null;
    }

    /** Secrets are stored encrypted and only ever leave as "set" or "not set". */
    public static function secret(string $name): string
    {
        return Crypto::decrypt((string) self::setting($name, ''));
    }

    public static function name(): string
    {
        return (string) self::setting('name', 'Designer’s Cut');
    }

    // ---------------------------------------------------------------- addresses

    public static function baseUrl(): string
    {
        $url = (string) self::config('url', '');
        return $url !== '' ? rtrim($url, '/') : Request::origin();
    }

    public static function url(string $path = '/'): string
    {
        return self::baseUrl() . '/' . ltrim($path, '/');
    }

    public static function log(string $line): void
    {
        $f = self::dataDir('logs') . '/app-' . date('Y-m') . '.log';
        @file_put_contents($f, '[' . date('c') . '] ' . str_replace(["\r", "\n"], ' ', $line) . "\n", FILE_APPEND | LOCK_EX);
    }
}
