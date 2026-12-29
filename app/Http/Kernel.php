<?php
declare(strict_types=1);

namespace Cut\Http;

use Cut\Core\{App, HttpError, Request, Response, Schema, View};
use Cut\Service\{Accounts, Upkeep};

/** Decides what answers a request, and turns every failure into a proper page. */
final class Kernel
{
    public static function run(): void
    {
        ini_set('display_errors', '0');
        error_reporting(E_ALL);
        set_error_handler(static function (int $no, string $msg, string $file, int $line): bool {
            if (!(error_reporting() & $no)) {
                return false;
            }
            if ($no & (E_DEPRECATED | E_USER_DEPRECATED)) {
                return true;
            }
            throw new \ErrorException($msg, 0, $no, $file, $line);
        });
        header_remove('X-Powered-By');
        try {
            self::route();
        } catch (HttpError $x) {
            self::fail($x->status, $x->getMessage(), $x->extra);
        } catch (\Throwable $x) {
            $id = substr(bin2hex(random_bytes(4)), 0, 7);
            App::log("[$id] " . $x::class . ': ' . $x->getMessage() . ' at ' . str_replace(CUT_ROOT . '/', '', $x->getFile()) . ':' . $x->getLine());
            self::fail(500, "Something went wrong on our side. Quote reference $id if you contact us");
        }
    }

    private static function fail(int $status, string $message, array $extra = []): void
    {
        while (ob_get_level()) {
            ob_end_clean();
        }
        http_response_code($status);
        if (Request::wantsJson() || str_starts_with(Request::path(), '/open/')) {
            header('Content-Type: application/json; charset=utf-8');
            header('Cache-Control: no-store');
            echo jenc(['error' => $message] + $extra);
            return;
        }
        header('Content-Type: text/html; charset=utf-8');
        try {
            Response::guard("'self'");
            echo View::render('notice', ['title' => ['404' => 'There is nothing at this address', '429' => 'Slow down a little'][$status] ?? $message, 'text' => $status === 404 ? 'The link may have changed. Check it for typing mistakes, or go back to the start.' : ($status === 429 ? $message . '.' : ''), 'button' => ['Go to the start', '/']]);
        } catch (\Throwable) {
            echo '<!doctype html><title>Error</title><p>' . e($message) . '</p>';
        }
    }

    private static function route(): void
    {
        $path = Request::path();
        if (!App::installed()) {
            if ($path === '/install') {
                Setup::handle();
            }
            if (Request::wantsJson()) {
                throw new HttpError(503, 'Finish the installation first');
            }
            Response::redirect('/install');
        }
        if (str_starts_with($path, '/media/')) {
            \Cut\Service\Media::serve(substr($path, 7));
        }
        $mark = App::dataDir('cache') . '/schema-' . Schema::VERSION;
        if (!is_file($mark)) {
            if (!Schema::current(App::db())) {
                Schema::migrate(App::db());
            }
            touch($mark);
        }
        if ($path === '/install') {
            Response::redirect('/admin');
        }
        if (str_starts_with($path, '/api/')) {
            Api::handle(substr($path, 5));
        }
        if (str_starts_with($path, '/open/')) {
            Open::handle(substr($path, 6));
        }
        Front::handle($path);
    }
}
