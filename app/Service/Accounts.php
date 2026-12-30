<?php
declare(strict_types=1);

namespace Cut\Service;

use Cut\Core\{App, Crypto, Defaults, HttpError, Mailer, Request, Text};

/** Customers' workspaces: name, link, brand, plan features and limits. */
final class Accounts
{
    public const BRAND = ['logo' => '', 'accent' => '#0f4d3f', 'tint' => '#e4e7e3', 'about' => '', 'website' => '', 'email' => '', 'phone' => '', 'whatsapp' => '', 'address' => '', 'instagram' => '', 'facebook' => '', 'linkedin' => '', 'youtube' => '', 'notify' => '', 'hook' => '', 'ga4' => '', 'pixel' => '', 'shelf' => 'grid', 'listed' => false];
    public const BILL = ['name' => '', 'gstin' => '', 'address' => '', 'state' => '', 'email' => ''];

    public static function hydrate(array $a): array
    {
        if (is_array($a['brand'] ?? null)) {
            return $a;
        }
        $a['id'] = (int) $a['id'];
        $a['brand'] = array_merge(self::BRAND, jdec($a['brand'] ?? null));
        $a['bill'] = array_merge(self::BILL, jdec($a['bill'] ?? null));
        $a['billing'] = Billing::state($a);
        return $a;
    }

    public static function find(int $id): ?array
    {
        static $c = [];
        return $c[$id] ??= ($a = App::db()->one('SELECT * FROM accounts WHERE id=?', [$id])) ? self::hydrate($a) : null;
    }

    public static function byUid(string $uid): array
    {
        $a = App::db()->one('SELECT * FROM accounts WHERE uid=?', [$uid]);
        return $a ? self::hydrate($a) : throw new HttpError(404, 'That workspace does not exist');
    }

    /** Current or former handle. */
    public static function byHandle(string $h): ?array
    {
        $db = App::db();
        $a = $db->one('SELECT * FROM accounts WHERE handle=?', [$h]) ?? $db->one('SELECT a.* FROM accounts a JOIN handles h ON h.account_id=a.id WHERE h.handle=?', [$h]);
        return $a ? self::hydrate($a) : null;
    }

    /** The customer whose own domain this request came in on, if any. */
    public static function byDomain(string $host): ?array
    {
        $host = preg_replace(['/:\d+$/', '/^www\./'], '', $host) ?? '';
        $main = preg_replace('/^www\./', '', (string) parse_url(App::baseUrl(), PHP_URL_HOST));
        if ($host === '' || $host === $main) {
            return null;
        }
        $a = App::db()->one('SELECT * FROM accounts WHERE domain=?', [$host]);
        if (!$a) {
            return null;
        }
        $a = self::hydrate($a);
        // Links switch to the customer's domain once it works over https.
        if (!(int) $a['domain_ok'] && Request::https()) {
            App::db()->update('accounts', ['domain_ok' => 1], 'id=?', [$a['id']]);
            $a['domain_ok'] = 1;
        }
        return self::has($a, 'domain') ? $a : null;
    }

    public static function url(array $a, string $path = ''): string
    {
        $path = ltrim($path, '/');
        if ($a['domain'] && (int) $a['domain_ok'] && self::has($a, 'domain')) {
            return 'https://' . $a['domain'] . '/' . $path;
        }
        return App::url($a['handle'] . ($path !== '' ? '/' . $path : ''));
    }

    // ---------------------------------------------------------------- plan

    public static function has(array $a, string $feature): bool
    {
        $b = $a['billing'];
        return $b['state'] === 'owner' || in_array($feature, $b['features'], true);
    }

    public static function need(array $a, string $feature): void
    {
        if (!self::has($a, $feature)) {
            throw new HttpError(402, Defaults::FEATURES[$feature] . ' is not part of this plan', ['feature' => $feature]);
        }
    }

    /** null means unlimited. Storage is in megabytes. */
    public static function limit(array $a, string $what): ?int
    {
        $b = $a['billing'];
        if ($b['state'] === 'owner') {
            return null;
        }
        if (array_key_exists($what, $b['limits'])) {
            return $b['limits'][$what] === null ? null : (int) $b['limits'][$what];
        }
        return in_array($b['state'], ['lapsed', 'none'], true) ? 0 : null;
    }

    public static function usage(array $a): array
    {
        $db = App::db();
        $r = $db->one('SELECT COUNT(*) books, COALESCE(SUM(bytes),0) bytes FROM books WHERE account_id=?', [$a['id']]);
        $assets = (int) $db->val('SELECT COALESCE(SUM(bytes),0) FROM assets WHERE account_id=?', [$a['id']]);
        return ['books' => (int) $r['books'], 'storage' => (int) round(((int) $r['bytes'] + $assets) / 1048576), 'members' => (int) $db->val('SELECT COUNT(*) FROM members WHERE account_id=?', [$a['id']])];
    }

    public static function room(array $a, string $what, int $extra = 1): void
    {
        $max = self::limit($a, $what);
        if ($max === null) {
            return;
        }
        $have = self::usage($a)[$what];
        if ($have + $extra > $max) {
            $text = ['books' => "This plan holds $max flipbooks and all of them are used", 'storage' => 'This plan’s storage is full', 'members' => "This plan includes $max team members"][$what];
            throw new HttpError(402, $max === 0 ? 'Choose a plan to start adding catalogues' : $text, ['limit' => $what]);
        }
    }

    // ---------------------------------------------------------------- changes

    public static function cleanHandle(string $h, int $self = 0): string
    {
        $h = slugify($h, '');
        if (strlen($h) < 2 || strlen($h) > 50) {
            throw new HttpError(422, 'Use 2 to 50 letters and numbers', ['field' => 'handle']);
        }
        if (in_array($h, Defaults::RESERVED, true)) {
            throw new HttpError(422, 'That link name is reserved', ['field' => 'handle']);
        }
        $db = App::db();
        if ($db->val('SELECT 1 FROM accounts WHERE handle=? AND id<>?', [$h, $self]) || $db->val('SELECT 1 FROM handles WHERE handle=? AND account_id<>?', [$h, $self])) {
            throw new HttpError(422, 'That link name is taken', ['field' => 'handle']);
        }
        return $h;
    }

    public static function freeHandle(string $name): string
    {
        $base = substr(slugify($name, 'brand'), 0, 40);
        for ($i = 0; ; $i++) {
            $try = $base . ($i ? '-' . ($i < 9 ? $i + 1 : Crypto::id(4)) : '');
            try {
                return self::cleanHandle($try);
            } catch (HttpError $x) {
                if ($i > 20) {
                    throw $x;
                }
            }
        }
    }

    public static function create(array $d): array
    {
        $now = time();
        $name = Text::clean(txt($d['name'] ?? ''), 120);
        if ($name === '') {
            throw new HttpError(422, 'Give the brand a name', ['field' => 'name']);
        }
        $handle = ($d['handle'] ?? '') !== '' ? self::cleanHandle(txt($d['handle'])) : self::freeHandle($name);
        $id = App::db()->insert('accounts', ['uid' => Crypto::id(12), 'handle' => $handle, 'name' => $name, 'kind' => $d['kind'] ?? 'customer', 'status' => $d['status'] ?? 'active', 'brand' => jenc(self::cleanBrand($d['brand'] ?? [], self::BRAND)), 'bill' => jenc(self::BILL), 'note' => Text::clean(txt($d['note'] ?? ''), 2000, true), 'sample' => (int) ($d['sample'] ?? 0), 'created_at' => $now, 'updated_at' => $now]);
        return self::find($id);
    }

    public static function cleanBrand(array $in, array $old): array
    {
        $o = array_merge(self::BRAND, $old);
        foreach (['about' => 1200] as $k => $max) {
            if (isset($in[$k])) {
                $o[$k] = Text::clean(txt($in[$k]), $max, true);
            }
        }
        foreach (['address' => 400, 'ga4' => 40, 'pixel' => 40] as $k => $max) {
            if (isset($in[$k])) {
                $o[$k] = Text::clean(txt($in[$k]), $max);
            }
        }
        if ($o['ga4'] !== '' && !preg_match('/^G-[A-Z0-9]{4,20}$/i', $o['ga4'])) {
            throw new HttpError(422, 'A GA4 measurement ID looks like G-XXXXXXX', ['field' => 'ga4']);
        }
        if ($o['pixel'] !== '' && !preg_match('/^\d{6,20}$/', $o['pixel'])) {
            throw new HttpError(422, 'A Meta Pixel ID is a long number', ['field' => 'pixel']);
        }
        foreach (['website', 'instagram', 'facebook', 'linkedin', 'youtube', 'hook'] as $k) {
            if (isset($in[$k])) {
                $o[$k] = Text::url(txt($in[$k]), 400);
            }
        }
        foreach (['email', 'notify'] as $k) {
            if (isset($in[$k])) {
                $v = trim(txt($in[$k]));
                $o[$k] = $v === '' ? '' : (Text::email($v) ?: throw new HttpError(422, 'Check the email address', ['field' => $k]));
            }
        }
        foreach (['phone', 'whatsapp'] as $k) {
            if (isset($in[$k])) {
                $v = trim(txt($in[$k]));
                $o[$k] = $v === '' ? '' : (Text::phone($v) ?: throw new HttpError(422, 'Check the phone number', ['field' => $k]));
            }
        }
        foreach (['accent', 'tint'] as $k) {
            if (isset($in[$k])) {
                $o[$k] = Text::color(txt($in[$k]), $o[$k]);
            }
        }
        if (isset($in['logo'])) {
            $o['logo'] = preg_match('#^/media/a/[\w/.\-]+$#', txt($in['logo'])) ? txt($in['logo']) : '';
        }
        if (isset($in['shelf'])) {
            $o['shelf'] = in_array($in['shelf'], ['grid', 'shelf', 'list'], true) ? $in['shelf'] : 'grid';
        }
        if (isset($in['listed'])) {
            $o['listed'] = (bool) $in['listed'];
        }
        return $o;
    }

    public static function update(array $a, array $in): array
    {
        $db = App::db();
        $set = ['updated_at' => time()];
        if (isset($in['name'])) {
            $set['name'] = Text::clean(txt($in['name']), 120) ?: throw new HttpError(422, 'Give the brand a name', ['field' => 'name']);
        }
        if (isset($in['handle']) && $in['handle'] !== $a['handle']) {
            $set['handle'] = self::cleanHandle(txt($in['handle']), $a['id']);
            $db->delete('handles', 'handle=?', [$set['handle']]);
            $db->upsert('handles', ['handle' => $a['handle']], ['account_id' => $a['id']]);
        }
        if (isset($in['brand'])) {
            $set['brand'] = jenc(self::cleanBrand((array) $in['brand'], $a['brand']));
        }
        if (isset($in['bill'])) {
            $b = $a['bill'];
            foreach (['name' => 190, 'address' => 400, 'state' => 60] as $k => $max) {
                $b[$k] = Text::clean(txt($in['bill'][$k] ?? $b[$k]), $max, $k === 'address');
            }
            $b['gstin'] = strtoupper(preg_replace('/\s/', '', txt($in['bill']['gstin'] ?? $b['gstin'])) ?? '');
            if ($b['gstin'] !== '' && !preg_match('/^\d{2}[A-Z0-9]{13}$/', $b['gstin'])) {
                throw new HttpError(422, 'A GSTIN has 15 characters and starts with the state code', ['field' => 'gstin']);
            }
            $b['email'] = Text::email(txt($in['bill']['email'] ?? $b['email']));
            $set['bill'] = jenc($b);
        }
        if (array_key_exists('domain', $in)) {
            $raw = trim(txt($in['domain']));
            if ($raw === '') {
                $set += ['domain' => null, 'domain_ok' => 0];
            } else {
                self::need($a, 'domain');
                $host = Text::host($raw) ?: throw new HttpError(422, 'Enter a domain such as catalogue.yourbrand.com', ['field' => 'domain']);
                if ($host === preg_replace('/^www\./', '', (string) parse_url(App::baseUrl(), PHP_URL_HOST)) || $db->val('SELECT 1 FROM accounts WHERE domain=? AND id<>?', [$host, $a['id']])) {
                    throw new HttpError(422, 'That domain is already in use here', ['field' => 'domain']);
                }
                if ($host !== $a['domain']) {
                    $set += ['domain' => $host, 'domain_ok' => 0];
                }
            }
        }
        $db->update('accounts', $set, 'id=?', [$a['id']]);
        return self::hydrate($db->one('SELECT * FROM accounts WHERE id=?', [$a['id']]));
    }

    public static function remove(array $a): void
    {
        if ($a['kind'] === 'owner') {
            throw new HttpError(422, 'The studio workspace cannot be deleted');
        }
        $db = App::db();
        foreach ($db->all('SELECT * FROM books WHERE account_id=?', [$a['id']]) as $b) {
            Books::removeFiles($b);
        }
        Media::removeTree(App::dataDir('media') . '/a/' . $a['uid']);
        Media::removeTree(CUT_ROOT . '/public/media/a/' . $a['uid']);
        $users = array_column($db->all("SELECT u.id FROM users u JOIN members m ON m.user_id=u.id WHERE m.account_id=? AND u.platform=''", [$a['id']]), 'id');
        $db->delete('accounts', 'id=?', [$a['id']]);
        foreach ($users as $id) {
            if (!$db->val('SELECT 1 FROM members WHERE user_id=?', [(int) $id])) {
                $db->delete('users', 'id=?', [(int) $id]);
            }
        }
    }

    // ---------------------------------------------------------------- people

    /** $sure: only addresses whose owner has confirmed them, even when mail is switched off. */
    public static function addUser(array $a, string $email, string $name, string $role, string $status = 'active', bool $sure = false): array
    {
        $db = App::db();
        $email = Text::email($email) ?: throw new HttpError(422, 'Check the email address', ['field' => 'email']);
        $role = in_array($role, ['viewer', 'editor', 'admin'], true) ? $role : 'editor';
        $u = $db->one('SELECT * FROM users WHERE email=?', [$email]);
        $new = !$u;
        if (!$u) {
            $id = $db->insert('users', ['uid' => Crypto::id(12), 'email' => $email, 'name' => Text::clean($name, 120) ?: strstr($email, '@', true), 'status' => $status, 'stamp' => Crypto::id(20), 'created_at' => time()]);
            $u = $db->one('SELECT * FROM users WHERE id=?', [$id]);
        } elseif ($db->val('SELECT 1 FROM members WHERE account_id=? AND user_id=?', [$a['id'], (int) $u['id']])) {
            throw new HttpError(422, 'They are already on this team', ['field' => 'email']);
        } elseif ($u['password'] !== '' && !(int) $u['verified'] && ($sure || Mailer::ready())) {
            // Anyone can type an address into a sign-up form. Access goes to its real owner only.
            throw new HttpError(422, 'That address has an account, but nobody has confirmed the address yet. Ask them to use “Forgot password” on the sign-in page, then invite them again', ['field' => 'email']);
        } else {
            // An earlier invitation link may be in somebody else's hands. It must not open this workspace too.
            $db->delete('tickets', "user_id=? AND kind='invite'", [(int) $u['id']]);
        }
        $db->insert('members', ['account_id' => $a['id'], 'user_id' => (int) $u['id'], 'role' => $role]);
        return $u + ['new' => $new];
    }

    public static function admins(array $a): array
    {
        return App::db()->all("SELECT u.* FROM users u JOIN members m ON m.user_id=u.id WHERE m.account_id=? AND m.role='admin' AND u.status<>'off'", [$a['id']]);
    }

    /** Where enquiries and account notices go. */
    public static function inbox(array $a): string
    {
        return $a['brand']['notify'] ?: $a['brand']['email'] ?: txt(self::admins($a)[0]['email'] ?? '');
    }

    public static function log(?int $account, string $type, string $text, string $link = ''): void
    {
        $u = session_status() === PHP_SESSION_ACTIVE ? (int) ($_SESSION['uid'] ?? 0) : 0;
        App::db()->insert('activity', ['account_id' => $account, 'user_id' => $u ?: null, 'type' => $type, 'text' => mb_substr($text, 0, 250), 'link' => $link, 'created_at' => time()]);
    }
}
