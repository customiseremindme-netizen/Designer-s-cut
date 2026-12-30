<?php
declare(strict_types=1);

namespace Cut\Http;

use Cut\Core\{App, Auth, Crypto, Defaults, HttpError, Mailer, Request, Response, Schema, Text, Throttle};
use Cut\Service\{Accounts, Billing, Books, Exporter, Hotspots, Leads, Media, Notes, Notices, Razorpay, Samples, Shelves, Stats, Upkeep};

/** JSON for the admin panel. Every write needs the session's CSRF token. */
final class Api
{
    /** method, pattern, handler, least role in the workspace (or staff / owner / any) */
    private const ROUTES = [
        ['GET', 'boot', 'boot', 'any'], ['POST', 'logout', 'logout', 'any'], ['PATCH', 'me', 'me', 'any'], ['POST', 'me/confirm', 'meConfirm', 'any'], ['GET', 'home', 'home', 'viewer'],
        ['GET', 'books', 'books', 'viewer'], ['POST', 'books', 'bookCreate', 'editor'], ['POST', 'books/order', 'bookOrder', 'editor'],
        ['GET', 'books/:id', 'book', 'viewer'], ['PATCH', 'books/:id', 'bookUpdate', 'editor'], ['DELETE', 'books/:id', 'bookDelete', 'editor'], ['POST', 'books/:id/duplicate', 'bookCopy', 'editor'],
        ['POST', 'books/:id/pages', 'bookPage', 'editor'], ['POST', 'books/:id/arrange', 'bookArrange', 'editor'], ['POST', 'books/:id/source', 'bookSource', 'editor'], ['GET', 'books/:id/source', 'bookSourceGet', 'editor'],
        ['PUT', 'books/:id/hotspots', 'bookHotspots', 'editor'], ['GET', 'books/:id/stats', 'bookStats', 'viewer'], ['GET', 'books/:id/stats.csv', 'bookStatsCsv', 'viewer'], ['POST', 'books/:id/report', 'bookReport', 'editor'], ['GET', 'books/:id/export', 'bookExport', 'editor'],
        ['GET', 'books/:id/notes', 'bookNotes', 'viewer'], ['PATCH', 'books/:id/notes', 'notesDone', 'editor'], ['DELETE', 'books/:id/notes', 'notesDrop', 'editor'],
        ['GET', 'assets', 'assets', 'viewer'], ['POST', 'assets', 'assetAdd', 'editor'], ['POST', 'assets/media', 'assetPart', 'editor'], ['DELETE', 'assets/:id', 'assetDelete', 'editor'],
        ['GET', 'shelves', 'shelves', 'viewer'], ['POST', 'shelves', 'shelfSave', 'editor'], ['POST', 'shelves/order', 'shelfOrder', 'editor'], ['PATCH', 'shelves/:id', 'shelfSave', 'editor'], ['DELETE', 'shelves/:id', 'shelfDelete', 'editor'],
        ['GET', 'leads', 'leads', 'viewer'], ['GET', 'leads.csv', 'leadsCsv', 'viewer'], ['PATCH', 'leads/:id', 'leadUpdate', 'editor'], ['DELETE', 'leads/:id', 'leadDelete', 'editor'],
        ['GET', 'stats', 'stats', 'viewer'],
        ['GET', 'account', 'account', 'viewer'], ['PATCH', 'account', 'accountUpdate', 'admin'], ['POST', 'account/domain', 'domainCheck', 'admin'],
        ['GET', 'team', 'team', 'admin'], ['POST', 'team', 'teamAdd', 'admin'], ['PATCH', 'team/:id', 'teamUpdate', 'admin'], ['DELETE', 'team/:id', 'teamRemove', 'admin'], ['POST', 'team/:id/link', 'teamLink', 'admin'],
        ['GET', 'billing', 'billing', 'admin'], ['POST', 'billing/checkout', 'payStart', 'admin'], ['POST', 'billing/confirm', 'payConfirm', 'admin'], ['POST', 'billing/claim', 'payClaim', 'admin'], ['POST', 'billing/cancel', 'payCancel', 'admin'],
        ['GET', 'customers', 'customers', 'staff'], ['POST', 'customers', 'customerAdd', 'staff'], ['GET', 'customers/:id', 'customer', 'staff'], ['PATCH', 'customers/:id', 'customerUpdate', 'staff'], ['DELETE', 'customers/:id', 'customerDelete', 'owner'],
        ['POST', 'customers/:id/approve', 'customerApprove', 'staff'], ['POST', 'customers/:id/plan', 'customerPlan', 'staff'], ['POST', 'customers/:id/payment', 'customerPayment', 'staff'],
        ['GET', 'plans', 'plans', 'staff'], ['POST', 'plans', 'planSave', 'owner'], ['PATCH', 'plans/:id', 'planSave', 'owner'], ['DELETE', 'plans/:id', 'planDelete', 'owner'], ['POST', 'plans/order', 'planOrder', 'owner'],
        ['GET', 'payments', 'payments', 'staff'], ['POST', 'payments/:id/confirm', 'paymentConfirm', 'staff'], ['POST', 'payments/:id/reject', 'paymentReject', 'staff'],
        ['GET', 'settings', 'settings', 'owner'], ['PATCH', 'settings', 'settingsSave', 'owner'], ['POST', 'settings/mail-test', 'mailTest', 'owner'],
        ['GET', 'staff', 'staff', 'owner'], ['POST', 'staff', 'staffAdd', 'owner'], ['DELETE', 'staff/:id', 'staffRemove', 'owner'],
        ['GET', 'system', 'system', 'owner'], ['POST', 'system/samples', 'samples', 'owner'], ['POST', 'system/clear', 'clearCache', 'owner'], ['GET', 'system/backup', 'backup', 'owner'],
    ];

    public static function handle(string $path): never
    {
        $m = Request::method();
        $path = trim($path, '/');
        $seen = false;
        foreach (self::ROUTES as [$method, $pat, $fn, $role]) {
            if (!preg_match('#^' . str_replace([':id', '.'], ['([a-z0-9]{4,40})', '\.'], $pat) . '$#', $path, $x)) {
                continue;
            }
            $seen = true;
            if ($method !== $m) {
                continue;
            }
            Auth::require();
            if ($m !== 'GET') {
                Auth::checkCsrf();
            }
            match ($role) {
                'any' => null, 'staff' => Auth::requireStaff(), 'owner' => Auth::requireOwner(), default => Auth::can($role)
            };
            // Page uploads run side by side: do not hold the session file while they work.
            if ($m === 'GET' || in_array($fn, ['bookPage', 'bookSource', 'bookArrange', 'assetAdd', 'assetPart'], true)) {
                Auth::account();
                session_write_close();
            }
            Response::json(self::$fn(...array_slice($x, 1)) ?? ['ok' => true]);
        }
        throw new HttpError($seen ? 400 : 404);
    }

    // ---------------------------------------------------------------- session

    private static function accountOut(array $a): array
    {
        $b = $a['billing'];
        return ['uid' => $a['uid'], 'name' => $a['name'], 'handle' => $a['handle'], 'kind' => $a['kind'], 'status' => $a['status'], 'url' => Accounts::url($a), 'domain' => $a['domain'], 'domain_ok' => (bool) (int) $a['domain_ok'], 'brand' => $a['brand'], 'bill' => $a['bill'],
            'billing' => ['state' => $b['state'], 'plan' => $b['plan'] ? ['uid' => $b['plan']['uid'], 'name' => $b['plan']['name']] : null, 'until' => $b['until'], 'grace' => $b['grace'], 'ending' => $b['ending'], 'comp' => $b['comp'], 'cycle' => $b['sub']['cycle'] ?? null, 'provider' => $b['sub']['provider'] ?? null],
            'features' => $b['features'], 'limits' => ['books' => Accounts::limit($a, 'books'), 'pages' => Accounts::limit($a, 'pages'), 'storage' => Accounts::limit($a, 'storage'), 'members' => Accounts::limit($a, 'members')], 'usage' => Accounts::usage($a)];
    }

    private static function boot(): array
    {
        $u = Auth::require();
        $a = Auth::account();
        $db = App::db();
        $staff = Auth::isStaff();
        $langs = [];
        foreach (Books::languages() as $k => $n) {
            $langs[] = ['id' => $k, 'name' => $n];
        }
        return ['user' => ['uid' => $u['uid'], 'name' => $u['name'], 'email' => $u['email'], 'platform' => $u['platform'], 'verified' => (bool) (int) $u['verified'] || !Mailer::ready()], 'role' => Auth::role($a), 'account' => self::accountOut($a),
            'workspaces' => array_map(static fn ($w) => ['uid' => $w['uid'], 'name' => $w['name'], 'handle' => $w['handle'], 'kind' => $w['kind'], 'status' => $w['status'], 'logo' => jdec($w['brand'])['logo'] ?? '', 'accent' => jdec($w['brand'])['accent'] ?? ''], Auth::workspaces()),
            'site' => ['name' => App::name(), 'url' => App::baseUrl(), 'accent' => App::setting('accent'), 'currency' => App::setting('currency'), 'maxUpload' => (int) App::setting('max_upload_mb'), 'timezone' => App::setting('timezone'), 'mail' => Mailer::ready(), 'pay' => Razorpay::ready()],
            'viewer' => Books::viewer((array) App::setting('viewer', [])), 'choices' => Defaults::CHOICES, 'featureNames' => Defaults::FEATURES, 'languages' => $langs,
            'counts' => ['leads' => (int) $db->val("SELECT COUNT(*) FROM leads WHERE account_id=? AND status='new'", [$a['id']])] + ($staff ? ['pending' => (int) $db->val("SELECT COUNT(*) FROM accounts WHERE status='pending'"), 'claims' => (int) $db->val("SELECT COUNT(*) FROM payments WHERE status='pending'")] : []),
            'version' => \Cut\VERSION];
    }

    private static function logout(): void
    {
        Auth::logout();
    }

    private static function me(): array
    {
        $u = Auth::require();
        $db = App::db();
        $set = [];
        if (($n = Request::str('name', 120)) !== '') {
            $set['name'] = $n;
        }
        $email = Request::str('email', 190);
        $new = txt(Request::input('password', ''));
        if (($email !== '' && $email !== $u['email']) || $new !== '') {
            Throttle::hit('me', 10, 600);
            if (!password_verify(txt(Request::input('current', '')), $u['password'])) {
                throw new HttpError(422, 'Your current password does not match', ['field' => 'current']);
            }
        }
        if ($email !== '' && $email !== $u['email']) {
            $set['email'] = Text::email($email) ?: throw new HttpError(422, 'Check the email address', ['field' => 'email']);
            if ($db->val('SELECT 1 FROM users WHERE email=? AND id<>?', [$set['email'], (int) $u['id']])) {
                throw new HttpError(422, 'Another account uses that email', ['field' => 'email']);
            }
            $set['verified'] = 0;
            $db->delete('tickets', "user_id=? AND kind='confirm'", [(int) $u['id']]);
        }
        $db->update('users', $set, 'id=?', [(int) $u['id']]);
        if ($new !== '') {
            Auth::setPassword((int) $u['id'], $new);
        }
        return ['ok' => true, 'sent' => isset($set['verified']) && Notices::confirm(['email' => $set['email']] + $set + $u)];
    }

    private static function meConfirm(): array
    {
        $u = Auth::require();
        Throttle::hit('confirm', 5, 3600, $u['uid']);
        return ['sent' => !(int) $u['verified'] && Notices::confirm($u)];
    }

    private static function home(): array
    {
        $a = Auth::account();
        $db = App::db();
        $books = array_map(static fn ($b) => Books::card($b, $a), $db->all('SELECT * FROM books WHERE account_id=? ORDER BY updated_at DESC LIMIT 6', [$a['id']]));
        $o = ['stats' => Stats::overall(30, $a['id']), 'books' => $books, 'leads' => Leads::list($a['id'], '', '', null, 5)['items'],
            'start' => ['book' => (bool) $db->val('SELECT 1 FROM books WHERE account_id=? AND sample=0', [$a['id']]), 'live' => (bool) $db->val("SELECT 1 FROM books WHERE account_id=? AND sample=0 AND status='live'", [$a['id']]), 'brand' => $a['brand']['logo'] !== '', 'contact' => $a['brand']['whatsapp'] !== '' || $a['brand']['email'] !== '']];
        $n = Notes::counts((int) $a['id']);
        $o['notes'] = $n ? array_map(static fn ($r) => ['uid' => $r['uid'], 'title' => $r['title'], 'notes' => $n[(int) $r['id']] ?? 0, 'at' => (int) $r['latest']], $db->all('SELECT k.id, k.uid, k.title, MAX(n.created_at) AS latest FROM books k JOIN notes n ON n.book_id=k.id AND n.done=0 WHERE k.account_id=? GROUP BY k.id, k.uid, k.title ORDER BY latest DESC LIMIT 5', [$a['id']])) : [];
        if (!(int) Auth::require()['verified'] && !Auth::isStaff() && Mailer::ready()) {
            $o['start']['email'] = false;
        }
        if (Auth::isOwner() && $a['kind'] === 'owner') {
            $o['start']['site'] = App::setting('contact_email') !== '' || App::setting('contact_phone') !== '' || App::setting('contact_whatsapp') !== '';
        }
        if (Auth::isStaff() && $a['kind'] === 'owner') {
            $m = strtotime(date('Y-m-01'));
            $o['platform'] = ['customers' => (int) $db->val("SELECT COUNT(*) FROM accounts WHERE kind='customer' AND status='active'"), 'pending' => array_map(static fn ($r) => ['uid' => $r['uid'], 'name' => $r['name'], 'created_at' => (int) $r['created_at']], $db->all("SELECT uid, name, created_at FROM accounts WHERE status='pending' ORDER BY created_at LIMIT 5")), 'claims' => (int) $db->val("SELECT COUNT(*) FROM payments WHERE status='pending'"), 'month' => (int) $db->val("SELECT COALESCE(SUM(amount),0) FROM payments WHERE status='paid' AND paid_at>=?", [$m]), 'books' => (int) $db->val("SELECT COUNT(*) FROM books WHERE status='live'"),
                'ending' => array_map(static fn ($r) => ['uid' => $r['uid'], 'name' => $r['name'], 'until' => (int) $r['period_end'], 'trial' => $r['status'] === 'trial'], $db->all("SELECT a.uid, a.name, s.period_end, s.status FROM subscriptions s JOIN accounts a ON a.id=s.account_id WHERE a.status='active' AND s.provider='manual' AND s.period_end BETWEEN ? AND ? ORDER BY s.period_end LIMIT 6", [time() - 86400 * 14, time() + 86400 * 7])),
                'activity' => array_map(static fn ($r) => ['type' => $r['type'], 'text' => $r['text'], 'link' => $r['link'], 'at' => (int) $r['created_at'], 'who' => $r['name']], $db->all('SELECT v.*, a.name FROM activity v LEFT JOIN accounts a ON a.id=v.account_id ORDER BY v.id DESC LIMIT 12'))];
        }
        return $o;
    }

    // ---------------------------------------------------------------- flipbooks

    private static function books(): array
    {
        $a = Auth::account();
        $rows = App::db()->all('SELECT * FROM books WHERE account_id=? ORDER BY position, created_at DESC, id DESC', [$a['id']]);
        $notes = Notes::counts((int) $a['id']);
        return ['books' => array_map(static fn ($b) => Books::card($b, $a) + ['notes' => $notes[(int) $b['id']] ?? 0], $rows)];
    }

    private static function mine(string $uid): array
    {
        $a = Auth::account();
        try {
            return [Books::byUid($uid, $a['id']), $a];
        } catch (HttpError $e) {
            // A link into another workspace this person can open: name it, so the panel can go there.
            $o = App::db()->one('SELECT a.id, a.uid FROM books b JOIN accounts a ON a.id=b.account_id WHERE b.uid=?', [$uid]);
            if ($o && (Auth::isStaff() || App::db()->val('SELECT 1 FROM members WHERE account_id=? AND user_id=?', [(int) $o['id'], (int) Auth::require()['id']]))) {
                throw new HttpError(404, $e->getMessage(), ['workspace' => $o['uid']]);
            }
            throw $e;
        }
    }

    private static function bookOut(array $b, array $a): array
    {
        $db = App::db();
        $src = Books::source($b);
        return Books::card($b, $a) + ['intro' => (string) $b['intro'], 'phase' => Books::phase($b), 'live' => $b['status'] === 'live', 'has_password' => $b['password'] !== '', 'hint' => $b['hint'], 'publish_at' => $b['publish_at'], 'expires_at' => $b['expires_at'], 'settings' => $b['settings'], 'gate' => $b['gate'], 'outline' => $b['outline'], 'seo' => $b['seo'], 'access' => $b['access'], 'notes' => Notes::waiting($b), 'lang' => $b['lang'], 'source' => $src ? ['name' => $b['source_name'], 'size' => $b['source_size']] : null, 'bytes' => $b['bytes'], 'report' => $b['report'] ? App::url('/report/' . $b['report']) : null, 'short' => App::url('/q/' . $b['uid']), 'hotspots' => Hotspots::all($b['id']),
            'sheets' => array_map(static fn ($p) => ['file' => $p['file'], 's' => "/media/{$b['token']}/{$p['file']}_s.{$p['ext']}", 'm' => "/media/{$b['token']}/{$p['file']}_m.{$p['ext']}", 'w' => (int) $p['mw'], 'h' => (int) $p['mh']], $db->all('SELECT * FROM pages WHERE book_id=? ORDER BY n', [$b['id']]))];
    }

    private static function bookCreate(): array
    {
        $a = Auth::account();
        $b = Books::create($a, ['title' => Request::str('title', 200), 'source' => Request::str('source', 200), 'key' => Request::str('key', 40), 'user' => (int) Auth::require()['id']]);
        return self::bookOut($b, $a);
    }

    private static function book(string $uid): array
    {
        return self::bookOut(...self::mine($uid));
    }

    private static function bookUpdate(string $uid): array
    {
        [$b, $a] = self::mine($uid);
        return self::bookOut(Books::update($b, $a, Request::body()), $a);
    }

    private static function bookDelete(string $uid): void
    {
        [$b, $a] = self::mine($uid);
        Books::remove($b);
        Accounts::log($a['id'], 'delete', $b['title'] . ' was deleted');
    }

    private static function bookCopy(string $uid): array
    {
        [$b, $a] = self::mine($uid);
        set_time_limit(180);
        return Books::card(Books::duplicate($b, $a, (int) Auth::require()['id']), $a);
    }

    private static function bookOrder(): void
    {
        $a = Auth::account();
        foreach (array_slice(array_values((array) Request::input('uids', [])), 0, 2000) as $i => $u) {
            App::db()->update('books', ['position' => $i + 1], 'uid=? AND account_id=?', [txt($u), $a['id']]);
        }
    }

    private static function bookPage(string $uid): array
    {
        [$b, $a] = self::mine($uid);
        Accounts::room($a, 'storage');
        return Books::storePage($b, $a, jdec(txt($_POST['meta'] ?? '')));
    }

    private static function bookArrange(string $uid): array
    {
        [$b, $a] = self::mine($uid);
        set_time_limit(180);
        return self::bookOut(Books::arrange($b, $a, Request::body()), $a);
    }

    /** Pieces of the original PDF. With done=1 the last one makes it the stored original straight away. */
    private static function bookSource(string $uid): void
    {
        [$b, $a] = self::mine($uid);
        Books::storeSource($b, $a, (int) ($_GET['i'] ?? -1), (int) ($_GET['of'] ?? 0), self::place(), Request::raw(16777216), !empty($_GET['done']));
    }

    private static function bookSourceGet(string $uid): never
    {
        [$b] = self::mine($uid);
        Response::file(Books::source($b) ?? throw new HttpError(404, 'The original PDF is not stored'), 'application/pdf', 'private, no-store', slugify($b['title'], 'catalogue') . '.pdf');
    }

    private static function bookNotes(string $uid): array
    {
        [$b] = self::mine($uid);
        return ['notes' => Notes::all($b)];
    }

    /** Ticks notes off, or puts them back. */
    private static function notesDone(string $uid): array
    {
        [$b] = self::mine($uid);
        Notes::done($b, (array) Request::input('ids', []), (bool) Request::input('done', true));
        return ['waiting' => Notes::waiting($b)];
    }

    private static function notesDrop(string $uid): array
    {
        [$b] = self::mine($uid);
        ($_GET['only'] ?? '') === 'done' ? Notes::clear($b) : Notes::drop($b, (array) Request::input('ids', []));
        return ['waiting' => Notes::waiting($b)];
    }

    private static function bookHotspots(string $uid): array
    {
        [$b, $a] = self::mine($uid);
        Hotspots::save($b, $a, (array) Request::input('hotspots', []));
        return ['hotspots' => Hotspots::all($b['id'])];
    }

    private static function days(): int
    {
        $d = (int) ($_GET['days'] ?? 30);
        return in_array($d, [7, 30, 90, 365], true) ? $d : 30;
    }

    private static function bookStats(string $uid): array
    {
        [$b, $a] = self::mine($uid);
        $r = Stats::report(self::days(), $b['id']);
        if (!Accounts::has($a, 'analytics')) {
            return ['basic' => true] + array_intersect_key($r, array_flip(['days', 'total', 'before', 'series', 'leads']));
        }
        return $r;
    }

    private static function bookStatsCsv(string $uid): never
    {
        [$b, $a] = self::mine($uid);
        Accounts::need($a, 'analytics');
        header('Content-Disposition: attachment; filename="' . $b['slug'] . '-reading-report.csv"');
        Response::text(Stats::csv(self::days(), $b['id']), 'text/csv');
    }

    private static function bookReport(string $uid): array
    {
        [$b, $a] = self::mine($uid);
        $on = (bool) Request::input('on', true);
        if ($on) {
            Accounts::need($a, 'analytics');
        }
        App::db()->update('books', ['report' => $on ? ($b['report'] ?: Crypto::id(24)) : null], 'id=?', [$b['id']]);
        return self::bookOut(Books::byUid($uid), $a);
    }

    private static function bookExport(string $uid): never
    {
        [$b, $a] = self::mine($uid);
        Accounts::need($a, 'export');
        if (!$b['page_count']) {
            throw new HttpError(422, 'Add pages first');
        }
        set_time_limit(300);
        Exporter::send($b, $a);
    }

    // ---------------------------------------------------------------- pictures, shelves, leads, numbers

    /** Pictures, or with kind=media the sounds and films. */
    private static function assets(): array
    {
        $a = Auth::account();
        $media = "file LIKE '%.mp3' OR file LIKE '%.m4a' OR file LIKE '%.mp4' OR file LIKE '%.webm'";
        return ['assets' => array_map(static fn ($r) => Media::assetOut($a, $r), App::db()->all('SELECT * FROM assets WHERE account_id=? AND ' . (($_GET['kind'] ?? '') === 'media' ? '(' . $media . ')' : 'NOT (' . $media . ')') . ' ORDER BY id DESC LIMIT 300', [$a['id']]))];
    }

    private static function assetAdd(): array
    {
        return Media::storeAsset(Auth::account(), Media::upload('file'), txt($_FILES['file']['name'] ?? 'picture'));
    }

    /** Where in the file a piece belongs. Only the first may leave it out. */
    private static function place(): int
    {
        return isset($_GET['at']) ? (int) $_GET['at'] : ((int) ($_GET['i'] ?? 0) === 0 ? 0 : -1);
    }

    /** One part of a sound or film. The last one answers with the stored file. */
    private static function assetPart(): array
    {
        return ['file' => Media::storePart(Auth::account(), txt($_GET['id'] ?? ''), (int) ($_GET['i'] ?? -1), (int) ($_GET['of'] ?? 0), self::place(), Request::raw(16777216), txt($_GET['name'] ?? 'file'))];
    }

    private static function assetDelete(string $uid): void
    {
        $a = Auth::account();
        $r = App::db()->one('SELECT * FROM assets WHERE uid=? AND account_id=?', [$uid, $a['id']]) ?? throw new HttpError(404);
        Media::drop("a/{$a['uid']}/{$r['file']}");
        App::db()->delete('assets', 'id=?', [(int) $r['id']]);
    }

    private static function shelves(): array
    {
        return ['shelves' => Shelves::list(Auth::account()['id'])];
    }

    private static function shelfSave(?string $uid = null): array
    {
        return Shelves::save(Auth::account(), $uid, Request::body());
    }

    private static function shelfDelete(string $uid): void
    {
        App::db()->delete('shelves', 'uid=? AND account_id=?', [$uid, Auth::account()['id']]);
    }

    private static function shelfOrder(): void
    {
        $a = Auth::account();
        foreach (array_slice(array_values((array) Request::input('uids', [])), 0, 500) as $i => $u) {
            App::db()->update('shelves', ['position' => $i + 1], 'uid=? AND account_id=?', [txt($u), $a['id']]);
        }
    }

    private static function leads(): array
    {
        return Leads::list(Auth::account()['id'], in_array($_GET['status'] ?? '', ['new', 'done'], true) ? $_GET['status'] : '', Request::query('q'), Request::query('book') ?: null, 50, (int) ($_GET['offset'] ?? 0));
    }

    private static function leadsCsv(): never
    {
        header('Content-Disposition: attachment; filename="enquiries-' . date('Y-m-d') . '.csv"');
        Response::text(Leads::csv(Auth::account()['id']), 'text/csv');
    }

    private static function leadUpdate(string $uid): void
    {
        App::db()->update('leads', ['status' => Request::str('status') === 'done' ? 'done' : 'new'], 'uid=? AND account_id=?', [$uid, Auth::account()['id']]);
    }

    private static function leadDelete(string $uid): void
    {
        App::db()->delete('leads', 'uid=? AND account_id=?', [$uid, Auth::account()['id']]);
    }

    private static function stats(): array
    {
        $a = Auth::account();
        $r = Stats::overall(self::days(), $a['id']);
        return Accounts::has($a, 'analytics') ? $r : ['basic' => true] + array_intersect_key($r, array_flip(['days', 'total', 'before', 'series', 'leads', 'books']));
    }

    // ---------------------------------------------------------------- workspace

    private static function account(): array
    {
        return self::accountOut(Auth::account());
    }

    private static function accountUpdate(): array
    {
        return self::accountOut(Accounts::update(Auth::account(), array_intersect_key(Request::body(), array_flip(['name', 'handle', 'brand', 'bill', 'domain']))));
    }

    /** Has the customer's domain been pointed here yet? */
    private static function domainCheck(): array
    {
        $a = Auth::account();
        $host = (string) $a['domain'];
        if ($host === '') {
            throw new HttpError(422, 'Save a domain first');
        }
        $main = (string) parse_url(App::baseUrl(), PHP_URL_HOST);
        $ip = static fn (string $h) => array_column(@dns_get_record($h, DNS_A) ?: [], 'ip');
        $here = $ip($main) ?: array_filter([txt($_SERVER['SERVER_ADDR'] ?? '')]);
        $there = $ip($host);
        return ['host' => $host, 'target' => $main, 'ip' => $here[0] ?? '', 'points' => (bool) array_intersect($here, $there), 'found' => $there, 'connected' => (bool) (int) $a['domain_ok']];
    }

    private static function team(): array
    {
        $a = Auth::account();
        return ['people' => array_map(static fn ($u) => ['uid' => $u['uid'], 'name' => $u['name'], 'email' => $u['email'], 'role' => $u['role'], 'waiting' => $u['password'] === '', 'last' => $u['last_login'] !== null ? (int) $u['last_login'] : null, 'you' => (int) $u['id'] === (int) Auth::require()['id'], 'platform' => $u['platform']], App::db()->all('SELECT u.*, m.role FROM users u JOIN members m ON m.user_id=u.id WHERE m.account_id=? ORDER BY m.role, u.name', [$a['id']]))];
    }

    private static function invite(array $a, array $u): array
    {
        if ($u['password'] !== '') {
            return ['link' => null, 'sent' => false, 'waiting' => false];
        }
        $sent = Notices::invite($u, App::url('/reset/' . Auth::ticket((int) $u['id'], 'welcome', 86400 * 7)), $a['name']);
        return ['link' => self::mayHold($a, $u) ? App::url('/reset/' . Auth::ticket((int) $u['id'], 'invite', 86400 * 7)) : null, 'sent' => $sent, 'waiting' => true];
    }

    /** Whoever holds an invitation link can choose the password. So it is shown only when nobody else has invited this person; otherwise it goes to their mailbox alone. */
    private static function mayHold(array $a, array $u): bool
    {
        return Auth::isOwner() || ($u['platform'] === '' && !App::db()->val('SELECT 1 FROM members WHERE user_id=? AND account_id<>?', [(int) $u['id'], $a['id']]));
    }

    private static function teamAdd(): array
    {
        $a = Auth::account();
        Accounts::room($a, 'members');
        $u = Accounts::addUser($a, Request::str('email', 190), Request::str('name', 120), Request::str('role'));
        return self::invite($a, $u) + self::team();
    }

    private static function member(string $uid): array
    {
        $a = Auth::account();
        return App::db()->one('SELECT u.*, m.role FROM users u JOIN members m ON m.user_id=u.id WHERE m.account_id=? AND u.uid=?', [$a['id'], $uid]) ?? throw new HttpError(404);
    }

    private static function lastAdmin(array $a, array $u): void
    {
        if ($u['role'] === 'admin' && !App::db()->val("SELECT 1 FROM members WHERE account_id=? AND role='admin' AND user_id<>?", [$a['id'], (int) $u['id']])) {
            throw new HttpError(422, 'A workspace needs at least one admin');
        }
    }

    private static function teamUpdate(string $uid): array
    {
        $a = Auth::account();
        $u = self::member($uid);
        $role = in_array(Request::str('role'), ['viewer', 'editor', 'admin'], true) ? Request::str('role') : 'editor';
        if ($role !== 'admin') {
            self::lastAdmin($a, $u);
        }
        App::db()->update('members', ['role' => $role], 'account_id=? AND user_id=?', [$a['id'], (int) $u['id']]);
        return self::team();
    }

    private static function teamRemove(string $uid): array
    {
        $a = Auth::account();
        $u = self::member($uid);
        self::lastAdmin($a, $u);
        $db = App::db();
        $db->delete('members', 'account_id=? AND user_id=?', [$a['id'], (int) $u['id']]);
        if ($u['platform'] === '' && !$db->val('SELECT 1 FROM members WHERE user_id=?', [(int) $u['id']])) {
            $db->delete('users', 'id=?', [(int) $u['id']]);
        }
        return self::team();
    }

    private static function teamLink(string $uid): array
    {
        $a = Auth::account();
        $u = self::member($uid);
        // Only people who have never signed in, so an admin cannot take over somebody's account.
        if ($u['password'] !== '' && !Auth::isOwner()) {
            throw new HttpError(422, 'They already have a password. They can use “Forgot password” on the sign-in page');
        }
        if (!self::mayHold($a, $u)) {
            throw new HttpError(422, 'Somebody else invited them too. They can use “Forgot password” on the sign-in page');
        }
        return ['link' => App::url('/reset/' . Auth::ticket((int) $u['id'], 'invite', 86400 * 7))];
    }

    // ---------------------------------------------------------------- the customer's own billing

    private static function planPublic(array $p, array $a): array
    {
        return ['uid' => $p['uid'], 'name' => $p['name'], 'tagline' => $p['tagline'], 'monthly' => $p['monthly'], 'yearly' => $p['yearly'], 'limits' => $p['limits'], 'features' => $p['features'], 'highlight' => (bool) $p['highlight'], 'due' => ['monthly' => Billing::tax($p['monthly'], $a), 'yearly' => Billing::tax($p['yearly'], $a)]];
    }

    private static function billing(): array
    {
        $a = Auth::account();
        $plans = Billing::plans(true);
        $cur = $a['billing']['plan'];
        if ($cur && !in_array($cur['uid'], array_column($plans, 'uid'), true)) {
            array_unshift($plans, $cur);
        }
        return ['account' => self::accountOut($a), 'plans' => array_map(static fn ($p) => self::planPublic($p, $a), $plans), 'payments' => array_map(Billing::paymentOut(...), App::db()->all('SELECT * FROM payments WHERE account_id=? ORDER BY created_at DESC, id DESC LIMIT 100', [$a['id']])), 'upi' => App::setting('upi_id') !== '' ? ['id' => App::setting('upi_id'), 'name' => App::setting('upi_name') ?: App::name()] : null, 'bank' => (string) App::setting('bank'), 'online' => Razorpay::ready(), 'gst' => App::setting('seller_gstin') !== '', 'contact' => ['email' => App::setting('contact_email'), 'whatsapp' => App::setting('contact_whatsapp')]];
    }

    private static function pickPlan(): array
    {
        $p = App::db()->one('SELECT * FROM plans WHERE uid=?', [Request::str('plan', 40)]) ?? throw new HttpError(422, 'Choose a plan');
        return Billing::planOut($p);
    }

    private static function cycle(): string
    {
        return Request::str('cycle') === 'yearly' ? 'yearly' : 'monthly';
    }

    private static function payStart(): array
    {
        $p = self::pickPlan();
        if (!$p['visible'] && ($a = Auth::account())['billing']['plan']['uid'] !== $p['uid']) {
            throw new HttpError(422, 'That plan is not on offer');
        }
        return Razorpay::start(Auth::account(), $p, self::cycle(), Auth::require());
    }

    private static function payConfirm(): array
    {
        Razorpay::confirm(Auth::account(), Request::body());
        return self::accountOut(Accounts::byUid(Auth::account()['uid']));
    }

    private static function payClaim(): array
    {
        $a = Auth::account();
        Throttle::hit('claim', 10, 3600);
        $ref = Request::str('ref', 120);
        if ($ref === '') {
            throw new HttpError(422, 'Enter the payment reference, so we can find it', ['field' => 'ref']);
        }
        $p = Billing::claim($a, self::pickPlan(), self::cycle(), Request::str('method', 20), $ref);
        Accounts::log($a['id'], 'claim', $a['name'] . ' reports a payment of ' . money((int) $p['amount'], $p['currency']), '/admin/payments');
        Notices::claimed($a, $p);
        return self::billing();
    }

    private static function payCancel(): array
    {
        $a = Auth::account();
        if (!$a['billing']['sub']) {
            throw new HttpError(422, 'There is no plan to stop');
        }
        if (Request::input('resume')) {
            if ($a['billing']['sub']['provider'] === 'razorpay') {
                throw new HttpError(422, 'Start the plan again with a new payment');
            }
            Billing::set($a, ['cancel_at_end' => 0]);
        } else {
            Razorpay::cancel($a);
            Billing::set($a, ['cancel_at_end' => 1]);
            Accounts::log($a['id'], 'cancel', $a['name'] . ' will not renew', '/admin/customers/' . $a['uid']);
        }
        return self::accountOut(Accounts::byUid($a['uid']));
    }

    // ---------------------------------------------------------------- the studio's customers

    private static function customers(): array
    {
        $db = App::db();
        $n = array_column($db->all('SELECT account_id, COUNT(*) n, SUM(bytes) b, SUM(views) v FROM books GROUP BY account_id'), null, 'account_id');
        $rows = [];
        foreach ($db->all("SELECT * FROM accounts WHERE kind='customer' ORDER BY CASE WHEN status='pending' THEN 0 ELSE 1 END, created_at DESC, id DESC") as $r) {
            $a = Accounts::hydrate($r);
            $x = $n[$a['id']] ?? null;
            $rows[] = ['uid' => $a['uid'], 'name' => $a['name'], 'handle' => $a['handle'], 'status' => $a['status'], 'logo' => $a['brand']['logo'], 'accent' => $a['brand']['accent'], 'url' => Accounts::url($a), 'domain' => $a['domain'], 'state' => $a['billing']['state'], 'plan' => $a['billing']['plan']['name'] ?? null, 'until' => $a['billing']['until'], 'comp' => $a['billing']['comp'], 'books' => (int) ($x['n'] ?? 0), 'bytes' => (int) ($x['b'] ?? 0), 'views' => (int) ($x['v'] ?? 0), 'sample' => (bool) (int) $a['sample'], 'created_at' => (int) $a['created_at']];
        }
        return ['customers' => $rows];
    }

    private static function customerOut(array $a): array
    {
        $db = App::db();
        return self::accountOut($a) + ['note' => (string) $a['note'], 'sample' => (bool) (int) $a['sample'], 'created_at' => (int) $a['created_at'], 'people' => array_map(static fn ($u) => ['uid' => $u['uid'], 'name' => $u['name'], 'email' => $u['email'], 'role' => $u['role'], 'status' => $u['status'], 'waiting' => $u['password'] === '', 'last' => $u['last_login'] !== null ? (int) $u['last_login'] : null], $db->all('SELECT u.*, m.role FROM users u JOIN members m ON m.user_id=u.id WHERE m.account_id=? ORDER BY u.id', [$a['id']])), 'payments' => array_map(Billing::paymentOut(...), $db->all('SELECT * FROM payments WHERE account_id=? ORDER BY created_at DESC, id DESC LIMIT 100', [$a['id']])), 'books' => array_map(static fn ($b) => Books::card($b, $a), $db->all('SELECT * FROM books WHERE account_id=? ORDER BY created_at DESC, id DESC LIMIT 60', [$a['id']]))];
    }

    private static function customer(string $uid): array
    {
        return self::customerOut(Accounts::byUid($uid)) + ['plans' => self::plans()['plans']];
    }

    private static function customerAdd(): array
    {
        $a = App::db()->tx(static function () {
            $a = Accounts::create(['name' => Request::str('name', 120), 'handle' => Request::str('handle', 60), 'note' => txt(Request::input('note', ''))]);
            self::applyPlan($a);
            return Accounts::byUid($a['uid']);
        });
        $o = ['link' => null, 'sent' => false];
        if (Request::str('email') !== '') {
            try {
                $u = Accounts::addUser($a, Request::str('email', 190), Request::str('person', 120), 'admin');
                $o = self::invite($a, $u);
            } catch (HttpError $x) {
                Accounts::remove($a);
                throw $x;
            }
        }
        Accounts::log($a['id'], 'customer', $a['name'] . ' was added', '/admin/customers/' . $a['uid']);
        return self::customerOut($a) + $o;
    }

    /** kind: trial | free | none */
    private static function applyPlan(array $a): void
    {
        $kind = Request::str('kind') ?: 'trial';
        if ($kind === 'none' || Request::str('plan') === '') {
            return;
        }
        $p = self::pickPlan();
        $until = Request::input('until') ? (int) Request::input('until') : null;
        if ($kind === 'free') {
            Billing::giveFree($a, $p, $until);
        } elseif ($kind === 'trial') {
            Billing::startTrial($a, $p, $until ? max(1, (int) ceil(($until - time()) / 86400)) : null);
        }
    }

    private static function customerUpdate(string $uid): array
    {
        $a = Accounts::byUid($uid);
        $in = Request::body();
        $a = Accounts::update($a, array_intersect_key($in, array_flip(['name', 'handle', 'brand', 'bill', 'domain'])));
        $set = [];
        if (isset($in['note'])) {
            $set['note'] = Text::clean(txt($in['note']), 4000, true);
        }
        if (isset($in['status']) && in_array($in['status'], ['active', 'suspended'], true) && $a['kind'] !== 'owner') {
            $set['status'] = $in['status'];
            Accounts::log($a['id'], 'status', $a['name'] . ($in['status'] === 'active' ? ' was switched on' : ' was paused'), '/admin/customers/' . $uid);
        }
        if ($set) {
            App::db()->update('accounts', $set, 'id=?', [$a['id']]);
        }
        return self::customerOut(Accounts::byUid($uid));
    }

    private static function customerDelete(string $uid): void
    {
        $a = Accounts::byUid($uid);
        if (Request::str('confirm', 190) !== $a['name']) {
            throw new HttpError(422, 'Type the customer’s name to confirm', ['field' => 'confirm']);
        }
        Accounts::remove($a);
        Accounts::log(null, 'customer', $a['name'] . ' was deleted with all catalogues');
    }

    private static function customerApprove(string $uid): array
    {
        $a = Accounts::byUid($uid);
        $db = App::db();
        $db->update('accounts', ['status' => 'active'], 'id=?', [$a['id']]);
        $b = $a['billing'];
        if ($b['plan'] && $b['sub']['status'] === 'trial') {
            Billing::startTrial($a, $b['plan']); // The trial starts on the day they are let in.
        }
        foreach ($db->all("SELECT u.* FROM users u JOIN members m ON m.user_id=u.id WHERE m.account_id=? AND u.status='pending'", [$a['id']]) as $u) {
            $db->update('users', ['status' => 'active'], 'id=?', [(int) $u['id']]);
            Notices::approved($a, $u);
        }
        Accounts::log($a['id'], 'approve', $a['name'] . ' was approved', '/admin/customers/' . $uid);
        return self::customerOut(Accounts::byUid($uid));
    }

    private static function customerPlan(string $uid): array
    {
        $a = Accounts::byUid($uid);
        if (Request::str('kind') === 'end') {
            Billing::set($a, ['cancel_at_end' => 1, 'period_end' => time()]);
        } elseif (Request::str('kind') === 'move') {
            Billing::set($a, ['plan_id' => self::pickPlan()['id']]);
        } else {
            self::applyPlan($a);
        }
        return self::customerOut(Accounts::byUid($uid));
    }

    private static function customerPayment(string $uid): array
    {
        $a = Accounts::byUid($uid);
        $p = Billing::record($a, ['plan' => self::pickPlan(), 'cycle' => self::cycle(), 'times' => (int) Request::input('times', 1), 'method' => isset(Billing::METHODS[Request::str('method')]) ? Request::str('method') : 'other', 'note' => Request::str('note', 200), 'paid_at' => (int) Request::input('paid_at', 0) ?: time(), 'amount' => Request::input('amount')]);
        if (Request::input('notify')) {
            Notices::paid($a, $p);
        }
        return self::customerOut(Accounts::byUid($uid));
    }

    // ---------------------------------------------------------------- plans and payments

    private static function plans(): array
    {
        $n = array_column(App::db()->all('SELECT plan_id, COUNT(*) n FROM subscriptions GROUP BY plan_id'), 'n', 'plan_id');
        return ['plans' => array_map(static fn ($p) => array_diff_key($p, ['remote' => 1, 'id' => 1]) + ['used' => (int) ($n[$p['id']] ?? 0)], Billing::plans())];
    }

    private static function planSave(?string $uid = null): array
    {
        Billing::savePlan($uid, Request::body());
        return self::plans();
    }

    private static function planDelete(string $uid): array
    {
        $db = App::db();
        $p = $db->one('SELECT * FROM plans WHERE uid=?', [$uid]) ?? throw new HttpError(404);
        if ($db->val('SELECT 1 FROM subscriptions WHERE plan_id=?', [(int) $p['id']])) {
            throw new HttpError(422, 'Customers are on this plan. Hide it instead, or move them first');
        }
        $db->delete('plans', 'id=?', [(int) $p['id']]);
        return self::plans();
    }

    private static function planOrder(): array
    {
        foreach (array_slice(array_values((array) Request::input('uids', [])), 0, 500) as $i => $u) {
            App::db()->update('plans', ['position' => $i + 1], 'uid=?', [txt($u)]);
        }
        return self::plans();
    }

    private static function payments(): array
    {
        $db = App::db();
        $rows = $db->all('SELECT p.*, a.uid auid FROM payments p LEFT JOIN accounts a ON a.id=p.account_id ORDER BY CASE WHEN p.status=\'pending\' THEN 0 ELSE 1 END, p.created_at DESC, p.id DESC LIMIT 400');
        $names = array_column($db->all('SELECT uid, name FROM plans'), 'name', 'uid');
        $m = strtotime(date('Y-m-01'));
        return ['payments' => array_map(static fn ($p) => ['plan' => $names[$p['plan_name']] ?? $p['plan_name'], 'account_uid' => $p['auid']] + Billing::paymentOut($p), $rows), 'month' => (int) $db->val("SELECT COALESCE(SUM(amount),0) FROM payments WHERE status='paid' AND paid_at>=?", [$m]), 'year' => (int) $db->val("SELECT COALESCE(SUM(amount),0) FROM payments WHERE status='paid' AND paid_at>=?", [time() - 86400 * 365])];
    }

    private static function paymentConfirm(string $uid): array
    {
        $db = App::db();
        $p = $db->one("SELECT * FROM payments WHERE uid=? AND status='pending'", [$uid]) ?? throw new HttpError(409, 'That payment was already handled');
        $a = Accounts::find((int) $p['account_id']) ?? throw new HttpError(404);
        $plan = $db->one('SELECT * FROM plans WHERE uid=?', [$p['plan_name']]) ?? throw new HttpError(422, 'That plan no longer exists. Record the payment on the customer’s page');
        $r = Billing::record($a, ['plan' => Billing::planOut($plan), 'cycle' => $p['cycle'], 'method' => $p['method'], 'note' => $p['note'], 'amount' => (int) $p['amount'], 'claim' => $uid]);
        Notices::paid($a, $r);
        return self::payments();
    }

    private static function paymentReject(string $uid): array
    {
        App::db()->update('payments', ['status' => 'failed'], "uid=? AND status='pending'", [$uid]);
        return self::payments();
    }

    // ---------------------------------------------------------------- platform settings

    private static function settings(): array
    {
        $o = [];
        foreach (Defaults::SETTINGS as $k => $d) {
            $v = App::setting($k);
            $o[$k] = in_array($k, Defaults::SECRETS, true) ? ($v !== '' && $v !== null) : $v;
        }
        $o['content'] = array_merge(Defaults::CONTENT, array_filter((array) App::setting('content', []), static fn ($x) => $x !== ''));
        $o['viewer'] = Books::viewer((array) App::setting('viewer', []));
        return ['settings' => $o, 'defaults' => ['content' => Defaults::CONTENT], 'timezones' => \DateTimeZone::listIdentifiers(), 'webhook' => App::url('/open/razorpay'), 'url' => App::baseUrl(), 'demos' => array_map(static fn ($r) => ['uid' => $r[0]['uid'], 'title' => $r[0]['title'], 'by' => $r[1]['name'], 'thumb' => Books::thumb($r[0])], Front::listed(60))];
    }

    private static function settingsSave(): array
    {
        $in = Request::body();
        $set = [];
        foreach (Defaults::SETTINGS as $k => $d) {
            if (!array_key_exists($k, $in)) {
                continue;
            }
            $v = $in[$k];
            if (in_array($k, Defaults::SECRETS, true)) {
                if (is_string($v)) {
                    $set[$k] = Crypto::encrypt(trim($v));
                }
                continue;
            }
            $set[$k] = match (true) {
                $k === 'viewer' => Books::viewer((array) $v),
                $k === 'content' => array_filter(array_map(static fn ($x) => Text::clean(txt($x), 1200, true), array_intersect_key((array) $v, Defaults::CONTENT)), static fn ($x) => $x !== ''),
                $k === 'home_parts' => array_values(array_intersect($d, array_filter((array) $v, 'is_string'))),
                $k === 'home_books' => array_values(array_filter(array_slice((array) $v, 0, 4), static fn ($x) => is_string($x) && preg_match('/^[a-z0-9]{6,20}$/', $x))),
                in_array($k, ['terms', 'privacy'], true) => Text::clean(txt($v), 60000, true),
                in_array($k, ['bank', 'seller_address'], true) => Text::clean(txt($v), 1000, true),
                is_bool($d) => (bool) $v, is_int($d) => max(0, (int) $v), is_float($d) => max(0.0, round((float) $v, 2)),
                $k === 'accent' => Text::color(txt($v), txt($d)),
                $k === 'signup' => in_array($v, ['open', 'approval', 'closed'], true) ? $v : $d,
                $k === 'lapse' => $v === 'brand' ? 'brand' : 'pause',
                $k === 'mail_driver' => in_array($v, ['php', 'smtp', 'off'], true) ? $v : $d,
                $k === 'timezone' => in_array($v, \DateTimeZone::listIdentifiers(), true) ? $v : $d,
                in_array($k, ['contact_email', 'mail_from'], true) => trim(txt($v)) === '' ? '' : (Text::email(txt($v)) ?: throw new HttpError(422, 'Check the email address', ['field' => $k])),
                $k === 'logo' => preg_match('#^/media/a/[\w/.\-]+$#', txt($v)) ? txt($v) : '',
                default => Text::clean(txt($v), 400),
            };
        }
        if (($set['name'] ?? 'x') === '') {
            throw new HttpError(422, 'Give the website a name', ['field' => 'name']);
        }
        App::saveSettings($set);
        if (isset($in['url'])) {
            $u = rtrim(trim(txt($in['url'])), '/');
            if (!preg_match('#^https?://[a-z0-9.\-]+(:\d+)?$#i', $u)) {
                throw new HttpError(422, 'Enter the full address, for example https://catalogues.example.com', ['field' => 'url']);
            }
            App::writeConfig(['url' => strtolower($u)] + App::config());
        }
        return self::settings();
    }

    private static function mailTest(): array
    {
        $to = Auth::require()['email'];
        Mailer::send($to, 'Email works', '<p>This is a test from ' . e(App::name()) . '. Customers will get invitations, receipts and enquiry alerts from this address.</p>', '', true);
        return ['to' => $to];
    }

    private static function staff(): array
    {
        return ['people' => array_map(static fn ($u) => ['uid' => $u['uid'], 'name' => $u['name'], 'email' => $u['email'], 'platform' => $u['platform'], 'waiting' => $u['password'] === '', 'last' => $u['last_login'] !== null ? (int) $u['last_login'] : null, 'you' => (int) $u['id'] === (int) Auth::require()['id']], App::db()->all("SELECT * FROM users WHERE platform<>'' ORDER BY id"))];
    }

    private static function staffAdd(): array
    {
        $db = App::db();
        $a = Accounts::hydrate($db->one("SELECT * FROM accounts WHERE kind='owner' ORDER BY id LIMIT 1"));
        $u = Accounts::addUser($a, Request::str('email', 190), Request::str('name', 120), 'admin', 'active', true);
        $db->update('users', ['platform' => Request::str('platform') === 'owner' ? 'owner' : 'staff'], 'id=?', [(int) $u['id']]);
        return self::invite($a, $u) + self::staff();
    }

    private static function staffRemove(string $uid): array
    {
        $db = App::db();
        $u = $db->one("SELECT * FROM users WHERE uid=? AND platform<>''", [$uid]) ?? throw new HttpError(404);
        if ((int) $u['id'] === (int) Auth::require()['id']) {
            throw new HttpError(422, 'You cannot remove yourself');
        }
        $db->update('users', ['platform' => ''], 'id=?', [(int) $u['id']]);
        $db->q("DELETE FROM members WHERE user_id=? AND account_id IN (SELECT id FROM accounts WHERE kind='owner')", [(int) $u['id']]);
        if (!$db->val('SELECT 1 FROM members WHERE user_id=?', [(int) $u['id']])) {
            $db->delete('users', 'id=?', [(int) $u['id']]);
        }
        return self::staff();
    }

    private static function system(): array
    {
        $db = App::db();
        $dir = App::dataDir();
        $log = $dir . '/logs/app-' . date('Y-m') . '.log';
        return ['version' => \Cut\VERSION, 'php' => PHP_VERSION, 'database' => $db->driver === 'mysql' ? 'MySQL ' . $db->val('SELECT VERSION()') : 'SQLite ' . $db->val('SELECT sqlite_version()'), 'data' => $dir, 'outside' => !str_starts_with($dir, CUT_ROOT), 'checks' => Setup::checks(), 'books' => (int) $db->val('SELECT COUNT(*) FROM books'), 'bytes' => (int) $db->val('SELECT COALESCE(SUM(bytes),0) FROM books') + (int) $db->val('SELECT COALESCE(SUM(bytes),0) FROM assets'), 'visits' => (int) $db->val('SELECT COUNT(*) FROM visits'), 'free' => (int) @disk_free_space($dir), 'upload' => ini_get('upload_max_filesize'), 'samples' => (bool) $db->val('SELECT 1 FROM accounts WHERE sample=1') || (bool) $db->val('SELECT 1 FROM books WHERE sample=1'), 'canSample' => Samples::available(), 'log' => is_file($log) ? array_slice(file($log, FILE_IGNORE_NEW_LINES) ?: [], -30) : []];
    }

    private static function samples(): array
    {
        set_time_limit(180);
        Request::input('on') ? Samples::add() : Samples::remove();
        return self::system();
    }

    private static function clearCache(): array
    {
        foreach (glob(CUT_ROOT . '/public/media/*', GLOB_ONLYDIR) ?: [] as $d) {
            Media::removeTree($d);
        }
        Upkeep::run();
        return self::system();
    }

    /** A copy of the database. Page images and PDFs are in the data folder beside it. */
    private static function backup(): never
    {
        $db = App::db();
        $tmp = App::dataDir('tmp') . '/backup-' . Crypto::id(8);
        if ($db->driver === 'sqlite') {
            $db->q('VACUUM INTO ?', [$tmp]);
            $name = 'backup-' . date('Y-m-d') . '.sqlite';
        } else {
            $f = fopen($tmp, 'w');
            // Import it with phpMyAdmin, into an empty database or an installed one. It replaces what is there.
            fwrite($f, "SET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\n");
            foreach (Schema::tables() as $t) {
                fwrite($f, preg_replace('/^CREATE TABLE/', 'CREATE TABLE IF NOT EXISTS', $db->one("SHOW CREATE TABLE `$t`")['Create Table']) . ";\n");
            }
            foreach (['settings', 'accounts', 'users', 'members', 'plans', 'subscriptions', 'payments', 'books', 'pages', 'hotspots', 'notes', 'slugs', 'handles', 'shelves', 'shelf_books', 'leads', 'visits', 'page_stats', 'event_stats', 'assets', 'activity'] as $t) {
                fwrite($f, "DELETE FROM `$t`;\n");
                foreach ($db->q("SELECT * FROM $t") as $r) {
                    fwrite($f, "INSERT INTO `$t` (`" . implode('`,`', array_keys($r)) . '`) VALUES (' . implode(',', array_map(static fn ($v) => $v === null ? 'NULL' : $db->pdo->quote(txt($v)), $r)) . ");\n");
                }
            }
            fwrite($f, "SET FOREIGN_KEY_CHECKS=1;\n");
            fclose($f);
            $name = 'backup-' . date('Y-m-d') . '.sql';
        }
        register_shutdown_function(static fn () => @unlink($tmp));
        Response::file($tmp, 'application/octet-stream', 'private, no-store', $name);
    }
}
