<?php
declare(strict_types=1);

namespace Cut\Http;

use Cut\Core\{App, Auth, Crypto, DB, Defaults, HttpError, Request, Response, Schema, Text, View};
use Cut\Service\{Accounts, Billing, Samples};

/** First run: checks the server, creates the database and the owner's account. */
final class Setup
{
    public static function checks(): array
    {
        $dir = App::dataDir();
        $db = array_values(array_filter([extension_loaded('pdo_sqlite') ? 'SQLite' : null, extension_loaded('pdo_mysql') ? 'MySQL' : null]));
        $c = [
            // name, passed, what it means when it passed, what to do when it did not, required
            ['PHP 8.1 or newer', PHP_VERSION_ID >= 80100, 'This server runs PHP ' . PHP_VERSION, 'This server runs PHP ' . PHP_VERSION . '. Choose 8.1 or newer in your hosting panel.', true],
            ['Private data folder', is_writable($dir), 'Uploads and settings are kept in ' . $dir, 'The website cannot write to ' . $dir . '. Allow it, or set APP_DATA_DIR to another folder.', true],
            ['Database', $db !== [], implode(' and ', $db) . ' ' . (count($db) > 1 ? 'are' : 'is') . ' available', 'Switch on the PHP extension pdo_sqlite or pdo_mysql.', true],
            ['Text and encryption', extension_loaded('mbstring') && extension_loaded('openssl'), 'Every language, and encrypted passwords and keys', 'Switch on the PHP extensions mbstring and openssl.', true],
            ['Fast page images', is_writable(CUT_ROOT . '/public'), 'The web server sends them directly', 'Allow writing to the public folder. Until then PHP sends the pages, which is slower.', false],
            ['Link previews', extension_loaded('gd'), 'Links show the cover on WhatsApp and Facebook', 'Switch on the PHP extension gd to show the cover when a link is shared.', false],
        ];
        return array_map(static fn ($x) => ['name' => $x[0], 'ok' => $x[1], 'text' => $x[1] ? $x[2] : $x[3], 'must' => $x[4]], $c);
    }

    public static function handle(): never
    {
        $checks = self::checks();
        $blocked = (bool) array_filter($checks, static fn ($c) => $c['must'] && !$c['ok']);
        $v = ['site' => Defaults::SETTINGS['name'], 'name' => '', 'email' => '', 'driver' => extension_loaded('pdo_sqlite') ? 'sqlite' : 'mysql', 'host' => 'localhost', 'port' => '3306', 'db' => '', 'user' => '', 'samples' => '1'];
        $errs = [];
        if (Request::method() === 'POST' && !$blocked) {
            // The form only works from this page, on this site.
            $o = txt($_SERVER['HTTP_ORIGIN'] ?? '');
            if ($o !== '' && $o !== 'null' && parse_url($o, PHP_URL_HOST) !== preg_replace('/:\d+$/', '', Request::host())) {
                throw new HttpError(403);
            }
            foreach ($v as $k => $_) {
                $v[$k] = Text::clean(txt($_POST[$k] ?? ''), 190);
            }
            try {
                self::install($v, txt($_POST['password'] ?? ''), txt($_POST['dbpass'] ?? ''));
                Response::redirect('/admin?welcome=1');
            } catch (HttpError $x) {
                http_response_code($x->status);
                $errs[$x->extra['field'] ?? 'form'] = $x->getMessage();
            }
        }
        Response::guard("'none'");
        View::page('install', ['checks' => $checks, 'blocked' => $blocked, 'v' => $v, 'errs' => $errs]);
    }

    public static function install(array $v, string $password, string $dbPassword = ''): void
    {
        $lock = fopen(App::dataDir() . '/install.lock', 'c');
        if (!$lock || !flock($lock, LOCK_EX | LOCK_NB) || App::installed()) {
            throw new HttpError(409, 'The installation is already running or finished');
        }
        $email = Text::email($v['email']) ?: throw new HttpError(422, 'Check the email address', ['field' => 'email']);
        if ($v['name'] === '') {
            throw new HttpError(422, 'Enter your name', ['field' => 'name']);
        }
        if (mb_strlen($password) < 10) {
            throw new HttpError(422, 'Use at least 10 characters', ['field' => 'password']);
        }
        $db = $v['driver'] === 'mysql'
            ? ['driver' => 'mysql', 'host' => $v['host'] ?: 'localhost', 'port' => (int) $v['port'] ?: 3306, 'name' => $v['db'], 'user' => $v['user'], 'password' => $dbPassword]
            : ['driver' => 'sqlite', 'path' => App::dataDir() . '/app.sqlite'];
        try {
            $c = DB::connect($db);
            if ($c->driver === 'mysql' && $c->all('SHOW TABLES')) {
                throw new HttpError(422, 'That database is not empty. Create a new one for this website', ['field' => 'db']);
            }
            Schema::migrate($c);
            if ($c->driver === 'sqlite') {
                @chmod($db['path'], 0600);
            }
        } catch (\PDOException $x) {
            App::log('Install: ' . $x->getMessage());
            throw new HttpError(422, 'The database did not accept the connection. Check the name, user and password', ['field' => 'db']);
        }
        App::writeConfig(['url' => Request::origin(), 'key' => bin2hex(random_bytes(32)), 'db' => $db, 'static_media' => true, 'installed' => date('c')]);
        try {
            // Mail from an address on another domain, such as Gmail, tends to end up in spam.
            $host = preg_replace('/^www\.|:\d+$/', '', Request::host()) ?? '';
            $own = str_contains($host, '.') && !filter_var($host, FILTER_VALIDATE_IP) && !str_ends_with($email, '@' . $host);
            App::saveSettings(['name' => $v['site'] ?: Defaults::SETTINGS['name'], 'mail_from' => $own ? 'noreply@' . $host : $email]);
            $d = App::db();
            foreach (Defaults::PLANS as $i => $p) {
                $d->insert('plans', ['uid' => Crypto::id(10), 'limits' => jenc($p['limits']), 'features' => jenc($p['features']), 'position' => $i + 1, 'remote' => '{}', 'created_at' => time()] + $p);
            }
            $a = Accounts::create(['name' => $v['site'] ?: Defaults::SETTINGS['name'], 'handle' => slugify($v['site'], 'studio') === '' ? 'studio' : '', 'kind' => 'owner', 'brand' => ['listed' => true]]);
            $u = Accounts::addUser($a, $email, $v['name'], 'admin');
            $d->update('users', ['platform' => 'owner', 'verified' => 1, 'password' => password_hash($password, PASSWORD_DEFAULT)], 'id=?', [(int) $u['id']]);
        } catch (\Throwable $x) {
            @unlink(App::dataDir() . '/config.php');
            $db['driver'] === 'sqlite' ? @unlink($db['path']) : Schema::drop($c); // So that the next try starts afresh
            throw $x;
        }
        Auth::login($d->one('SELECT * FROM users WHERE id=?', [(int) $u['id']]));
        Front::markSelf();
        if ($v['samples'] !== '') {
            try {
                Samples::add();
            } catch (\Throwable $x) {
                App::log('Samples: ' . $x->getMessage());
            }
        }
    }
}
