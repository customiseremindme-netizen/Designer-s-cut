<?php
declare(strict_types=1);

namespace Cut\Core;

use Cut\Service\Accounts;

/** Sign-in sessions, the current user and the workspace they are working in. */
final class Auth
{
    private static bool $open = false;
    private static ?array $user = null;
    private static bool $loaded = false;

    public static function start(): void
    {
        if (self::$open) {
            return;
        }
        self::$open = true;
        $life = 60 * 60 * 24 * 30;
        ini_set('session.gc_maxlifetime', (string) $life);
        ini_set('session.use_strict_mode', '1');
        ini_set('session.gc_probability', '1');
        ini_set('session.gc_divisor', '200');
        session_save_path(App::dataDir('sessions'));
        session_name(Request::https() ? '__Host-cut' : 'cut');
        session_set_cookie_params(['lifetime' => $life, 'path' => '/', 'secure' => Request::https(), 'httponly' => true, 'samesite' => 'Lax']);
        session_cache_limiter('');
        session_start();
        header('Cache-Control: no-store');
        $_SESSION['csrf'] ??= Crypto::token(18);
    }

    public static function csrf(): string
    {
        self::start();
        return $_SESSION['csrf'];
    }

    public static function checkCsrf(): void
    {
        self::start();
        $t = Request::header('X-CSRF') ?: txt($_POST['_csrf'] ?? '');
        if ($t === '' || !hash_equals($_SESSION['csrf'], $t)) {
            throw new HttpError(419);
        }
    }

    public static function user(): ?array
    {
        if (!self::$loaded) {
            self::$loaded = true;
            self::start();
            $id = (int) ($_SESSION['uid'] ?? 0);
            $u = $id ? App::db()->one('SELECT * FROM users WHERE id=?', [$id]) : null;
            self::$user = $u && $u['status'] === 'active' && hash_equals($u['stamp'], (string) ($_SESSION['stamp'] ?? '')) ? $u : null;
        }
        return self::$user;
    }

    public static function attempt(string $email, string $password): array
    {
        Throttle::hit('login', 30, 600);
        Throttle::hit('login-email', 8, 600, $email);
        $u = App::db()->one('SELECT * FROM users WHERE email=?', [$email]);
        $hash = $u['password'] ?? '';
        // An unknown address takes as long as a wrong password, so nobody can tell them apart.
        $ok = password_verify($password, $hash !== '' ? $hash : '$2y$' . (PHP_VERSION_ID >= 80400 ? 12 : 10) . '$' . str_repeat('x', 53));
        if (!$u || !$ok || $hash === '') {
            throw new HttpError(422, 'That email and password do not match', ['field' => 'password']);
        }
        if ($u['status'] !== 'active') {
            throw new HttpError(403, $u['status'] === 'pending' ? 'Your account is waiting for approval. You will get an email when it is ready' : 'This account has been switched off');
        }
        if (password_needs_rehash($hash, PASSWORD_DEFAULT)) {
            App::db()->update('users', ['password' => password_hash($password, PASSWORD_DEFAULT)], 'id=?', [$u['id']]);
        }
        Throttle::clear('login-email', $email);
        self::login($u);
        return $u;
    }

    public static function login(array $u): void
    {
        self::start();
        session_regenerate_id(true);
        if (($u['stamp'] ?? '') === '') {
            $u['stamp'] = Crypto::id(20);
            App::db()->update('users', ['stamp' => $u['stamp']], 'id=?', [$u['id']]);
        }
        $_SESSION['uid'] = (int) $u['id'];
        $_SESSION['stamp'] = $u['stamp'];
        $_SESSION['csrf'] = Crypto::token(18);
        unset($_SESSION['ws']);
        App::db()->update('users', ['last_login' => time()], 'id=?', [$u['id']]);
        self::$user = $u;
        self::$loaded = true;
    }

    public static function logout(): void
    {
        self::start();
        $_SESSION = [];
        setcookie(session_name(), '', ['expires' => 1, 'path' => '/', 'secure' => Request::https(), 'httponly' => true, 'samesite' => 'Lax']);
        session_destroy();
        self::$user = null;
    }

    public static function require(): array
    {
        return self::user() ?? throw new HttpError(401);
    }

    public static function isOwner(): bool
    {
        return (self::user()['platform'] ?? '') === 'owner';
    }

    /** Owner or studio staff: can open every customer's workspace. */
    public static function isStaff(): bool
    {
        return in_array(self::user()['platform'] ?? '', ['owner', 'staff'], true);
    }

    public static function requireStaff(): void
    {
        self::require();
        if (!self::isStaff()) {
            throw new HttpError(403);
        }
    }

    public static function requireOwner(): void
    {
        self::require();
        if (!self::isOwner()) {
            throw new HttpError(403);
        }
    }

    /** Workspaces the user can open. */
    public static function workspaces(): array
    {
        $u = self::require();
        if (self::isStaff()) {
            return App::db()->all("SELECT id, uid, handle, name, kind, status, brand, sample FROM accounts ORDER BY CASE WHEN kind='owner' THEN 0 ELSE 1 END, name");
        }
        return App::db()->all('SELECT a.id, a.uid, a.handle, a.name, a.kind, a.status, a.brand, a.sample FROM accounts a JOIN members m ON m.account_id=a.id WHERE m.user_id=? ORDER BY a.name', [(int) $u['id']]);
    }

    /** The account being worked in. The browser names it in X-Workspace. */
    public static function account(): array
    {
        static $found = [];
        $u = self::require();
        $want = Request::header('X-Workspace') ?: (string) ($_SESSION['ws'] ?? '');
        if (isset($found[$want])) {
            return $found[$want];
        }
        $db = App::db();
        $a = $want !== '' ? $db->one('SELECT * FROM accounts WHERE uid=?', [$want]) : null;
        if ($a && !self::isStaff() && !$db->val('SELECT 1 FROM members WHERE account_id=? AND user_id=?', [(int) $a['id'], (int) $u['id']])) {
            $a = null;
        }
        $a ??= $db->one('SELECT a.* FROM accounts a JOIN members m ON m.account_id=a.id WHERE m.user_id=? ORDER BY a.id LIMIT 1', [(int) $u['id']])
            ?? (self::isStaff() ? $db->one('SELECT * FROM accounts ORDER BY id LIMIT 1') : null);
        if (!$a) {
            throw new HttpError(403, 'You are not a member of any workspace');
        }
        if (($_SESSION['ws'] ?? '') !== $a['uid']) {
            $_SESSION['ws'] = $a['uid'];
        }
        return $found[$want] = Accounts::hydrate($a);
    }

    public static function role(array $account): string
    {
        if (self::isStaff()) {
            return 'admin';
        }
        return (string) App::db()->val('SELECT role FROM members WHERE account_id=? AND user_id=?', [(int) $account['id'], (int) self::require()['id']]);
    }

    /** viewer < editor < admin */
    public static function can(string $role): array
    {
        $a = self::account();
        $rank = ['viewer' => 1, 'editor' => 2, 'admin' => 3];
        if (($rank[self::role($a)] ?? 0) < $rank[$role]) {
            throw new HttpError(403, 'Your role in this workspace does not allow that');
        }
        return $a;
    }

    // ------------------------------------------------------------- one-time links

    public static function ticket(int $userId, string $kind, int $ttl): string
    {
        $t = Crypto::token(24);
        App::db()->delete('tickets', 'expires_at<? OR (user_id=? AND kind=?)', [time(), $userId, $kind]);
        App::db()->insert('tickets', ['hash' => hash('sha256', $t), 'kind' => $kind, 'user_id' => $userId, 'expires_at' => time() + $ttl]);
        return $t;
    }

    public static function redeem(string $token, bool $use = false): ?array
    {
        $h = hash('sha256', $token);
        $r = App::db()->one('SELECT t.kind, u.* FROM tickets t JOIN users u ON u.id=t.user_id WHERE t.hash=? AND t.expires_at>?', [$h, time()]);
        if ($r && $use) {
            App::db()->delete('tickets', 'hash=?', [$h]);
        }
        return $r;
    }

    /** Changing the password signs every other device out. */
    public static function setPassword(int $userId, string $password): void
    {
        if (mb_strlen($password) < 10) {
            throw new HttpError(422, 'Use at least 10 characters', ['field' => 'password']);
        }
        App::db()->update('users', ['password' => password_hash($password, PASSWORD_DEFAULT), 'stamp' => $s = Crypto::id(20), 'status' => 'active'], 'id=?', [$userId]);
        // Links that could still set a password end here, whoever holds them.
        App::db()->delete('tickets', "user_id=? AND kind<>'confirm'", [$userId]);
        if ((int) ($_SESSION['uid'] ?? 0) === $userId) {
            $_SESSION['stamp'] = $s;
        }
    }

    /** The address is really theirs: they opened a link that was only sent there. */
    public static function verified(int $userId): void
    {
        App::db()->update('users', ['verified' => 1], 'id=?', [$userId]);
    }
}
