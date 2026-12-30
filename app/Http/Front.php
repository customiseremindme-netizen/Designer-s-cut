<?php
declare(strict_types=1);

namespace Cut\Http;

use Cut\Core\{App, Auth, Crypto, Defaults, HttpError, Request, Response, Text, Throttle, View};
use Cut\Service\{Accounts, Billing, Books, Documents, Notices, Shelves, Stats, Upkeep};

/** Pages people see: the website, sign-in, customers' bookshelves and the flipbooks. */
final class Front
{
    public static function handle(string $path): never
    {
        $own = Accounts::byDomain(Request::host());
        if ($own) {
            self::onOwnDomain($own, $path);
        }
        $p = explode('/', trim($path, '/'));
        $get = in_array(Request::method(), ['GET', 'HEAD'], true);
        switch ($p[0]) {
            case '': self::home();
            case 'pricing': self::site('pricing', ['plans' => Billing::plans(true)], App::setting('show_pricing'));
            case 'library': self::library();
            case 'terms': case 'privacy': self::site('legal', ['which' => $p[0]], trim((string) App::setting($p[0])) !== '');
            case 'signup': self::signup();
            case 'login': self::login();
            case 'logout':
                if (!$get) {
                    Auth::checkCsrf();
                    Auth::logout();
                }
                Response::redirect('/login');
            case 'forgot': self::forgot();
            case 'reset': self::reset($p[1] ?? '');
            case 'confirm': self::confirm($p[1] ?? '');
            case 'admin': self::admin($p);
            case 'q': self::shortcut($p[1] ?? '');
            case 'report': self::report($p[1] ?? '');
            case 'invoice': self::invoice($p[1] ?? '');
            case 'embed.js': Response::text((string) @file_get_contents(CUT_ROOT . '/public/assets/build/embed.js'), 'text/javascript', 3600);
            case 'oembed': self::oembed();
            case 'sitemap.xml': self::sitemap();
            case 'robots.txt': Response::text(App::setting('index_site') ? "User-agent: *\nDisallow: /admin\nDisallow: /api/\nDisallow: /open/\nDisallow: /report/\nDisallow: /invoice/\nSitemap: " . App::url('/sitemap.xml') . "\n" : "User-agent: *\nDisallow: /\n", 'text/plain', 3600);
            case 'favicon.svg': case 'favicon.ico': Response::text(View::render('mark', ['size' => 64]), 'image/svg+xml', 86400);
            case 'manifest.webmanifest': Response::text(jenc(['name' => App::name(), 'short_name' => App::name(), 'start_url' => '/admin', 'display' => 'standalone', 'background_color' => '#f6f7f5', 'theme_color' => App::setting('accent'), 'icons' => [['src' => '/favicon.svg', 'sizes' => 'any', 'type' => 'image/svg+xml']]]), 'application/manifest+json', 86400);
        }
        $a = strlen($p[0]) <= 64 ? Accounts::byHandle(strtolower($p[0])) : null;
        if (!$a) {
            throw new HttpError(404);
        }
        if ($p[0] !== $a['handle']) {
            Response::redirect('/' . implode('/', [$a['handle'], ...array_slice(array_map('rawurlencode', $p), 1)]) . self::qs(), 301);
        }
        if ($a['domain'] && (int) $a['domain_ok'] && Accounts::has($a, 'domain') && !isset($_GET['embed'])) {
            Response::redirect('https://' . $a['domain'] . '/' . implode('/', array_map('rawurlencode', array_slice($p, 1))) . self::qs(), 302);
        }
        self::customer($a, array_slice($p, 1));
    }

    private static function qs(): string
    {
        $q = txt($_SERVER['QUERY_STRING'] ?? '');
        return $q !== '' ? '?' . $q : '';
    }

    private static function onOwnDomain(array $a, string $path): never
    {
        $p = array_values(array_filter(explode('/', trim($path, '/')), static fn ($x) => $x !== ''));
        $first = $p[0] ?? '';
        if ($first === 'robots.txt') {
            Response::text("User-agent: *\nDisallow: /open/\nSitemap: https://{$a['domain']}/sitemap.xml\n", 'text/plain', 3600);
        }
        if ($first === 'sitemap.xml') {
            self::sitemap($a);
        }
        if ($first === 'embed.js') {
            Response::text((string) @file_get_contents(CUT_ROOT . '/public/assets/build/embed.js'), 'text/javascript', 3600);
        }
        if ($first === 'oembed') {
            self::oembed();
        }
        if (in_array($first, ['admin', 'login', 'invoice', 'report', 'q'], true)) {
            Response::redirect(App::url($path) . self::qs());
        }
        if ($first === $a['handle']) {
            Response::redirect('/' . implode('/', array_map('rawurlencode', array_slice($p, 1))) . self::qs(), 301);
        }
        self::customer($a, $p);
    }

    // ---------------------------------------------------------------- customers' pages

    private static function customer(array $a, array $p): never
    {
        if (!Billing::open($a)) {
            Response::guard('*');
            View::page('notice', ['title' => $a['name'] . ' is taking a short break', 'text' => 'These catalogues are not available right now. Please contact ' . $a['name'] . ' directly.', 'account' => $a], 503);
        }
        if (!$p) {
            self::shelf($a, null);
        }
        if ($p[0] === 'shelf' && isset($p[1])) {
            $s = App::db()->one('SELECT * FROM shelves WHERE account_id=? AND slug=?', [$a['id'], $p[1]]);
            self::shelf($a, $s && Accounts::has($a, 'shelves') ? $s : self::lost($a));
        }
        $b = count($p) === 1 ? Books::bySlug($a['id'], strtolower($p[0])) : null;
        if (!$b) {
            self::lost($a);
        }
        if ($b['slug'] !== $p[0]) {
            Response::redirect(Books::url($b, $a) . self::qs(), 301);
        }
        self::flipbook($b, $a);
    }

    /** A wrong address under a customer's link leads back to that customer, not to the platform. */
    private static function lost(array $a): never
    {
        Response::guard('*');
        View::page('notice', ['title' => 'There is nothing at this address', 'text' => 'The link may have changed. Check it for typing mistakes.', 'account' => $a, 'button' => ['See everything from ' . $a['name'], Accounts::url($a)]], 404);
    }

    private static function shelf(array $a, ?array $shelf): never
    {
        $books = array_map(static fn ($b) => Books::card($b, $a), $shelf ? Shelves::books((int) $shelf['id']) : Books::shown($a));
        $shelves = $shelf || !Accounts::has($a, 'shelves') ? [] : array_filter(array_map(static function ($s) use ($a) {
            return ['title' => $s['title'], 'intro' => $s['intro'], 'slug' => $s['slug'], 'books' => array_map(static fn ($b) => Books::card($b, $a), Shelves::books((int) $s['id']))];
        }, App::db()->all('SELECT * FROM shelves WHERE account_id=? AND visible=1 ORDER BY position, id', [$a['id']])), static fn ($s) => (bool) $s['books']);
        $embed = isset($_GET['embed']);
        Response::guard('*');
        header('Cache-Control: private, no-cache');
        if ($embed || ($shelf && !(int) $shelf['visible'])) {
            header('X-Robots-Tag: noindex');
        }
        View::page('shelf', ['a' => $a, 'shelf' => $shelf, 'books' => $books, 'shelves' => $shelves, 'embed' => $embed]);
    }

    public static function flipbook(array $b, array $a, bool $preview = false): never
    {
        $embed = isset($_GET['embed']);
        $phase = Books::phase($b);
        if (!$preview && $phase !== 'live') {
            Response::guard('*');
            $t = ['draft' => ['This catalogue is not online', 'It may have been taken down or is still being prepared.'], 'scheduled' => ['This catalogue opens on ' . ($b['publish_at'] ? day_label((int) $b['publish_at']) : 'another day'), 'Come back then to read it.'], 'expired' => ['This catalogue is no longer available', 'Ask ' . $a['name'] . ' for the current edition.']][$phase];
            View::page('notice', ['title' => $t[0], 'text' => $t[1], 'account' => $a, 'button' => ['See everything from ' . $a['name'], Accounts::url($a)]], $phase === 'expired' ? 410 : 404);
        }
        $from = ['embed' => $embed ? 'embed' : null, 's' => in_array($_GET['s'] ?? '', ['qr', 'shelf', 'library'], true) ? $_GET['s'] : null];
        $locked = !$preview && $b['visibility'] === 'password' && !Open::remembered($b);
        $o = ['embedded' => $embed, 'preview' => $preview, 'source' => $from['embed'] ?? $from['s'] ?? 'link', 'track' => !isset($_COOKIE['cut_self'])];
        $c = $locked ? Books::lockedConfig($b, $a, $o) : Books::config($b, $a, $o);
        $seo = Accounts::has($a, 'seo');
        $ga = $seo && !$preview ? ($b['seo']['ga4'] ?: $a['brand']['ga4']) : '';
        $px = $seo && !$preview ? ($b['seo']['pixel'] ?: $a['brand']['pixel']) : '';
        $script = [];
        $connect = [];
        if ($ga) {
            $script[] = 'https://www.googletagmanager.com';
            array_push($connect, 'https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://*.googletagmanager.com');
        }
        if ($px) {
            $script[] = 'https://connect.facebook.net';
            array_push($connect, 'https://www.facebook.com', 'https://connect.facebook.net');
        }
        $frame = "'self'";
        if (!$preview && Accounts::has($a, 'embed')) {
            $d = $b['access']['domains'];
            $frame = $d ? "'self' " . implode(' ', array_map(static fn ($h) => "https://$h https://*.$h http://$h http://*.$h", $d)) : '*';
        }
        Response::guard($frame, $script, ['connect' => $connect]);
        header('Cache-Control: private, no-cache');
        if (!$b['seo']['index'] || $b['visibility'] !== 'public' || $embed || $preview) {
            header('X-Robots-Tag: noindex');
        }
        $text = [];
        if (!$locked && !$embed && !$preview) {
            foreach (App::db()->all("SELECT n, body FROM pages WHERE book_id=? AND body<>'' ORDER BY n LIMIT 60", [$b['id']]) as $r) {
                $text[(int) $r['n']] = mb_substr((string) $r['body'], 0, 900);
            }
        }
        View::page('flipbook', ['b' => $b, 'a' => $a, 'config' => $c, 'locked' => $locked, 'embed' => $embed, 'preview' => $preview, 'ga' => $ga, 'px' => $px, 'text' => $text, 'title' => ($seo ? $b['seo']['title'] : '') ?: $b['title'], 'about' => ($seo ? $b['seo']['description'] : '') ?: mb_substr(trim(preg_replace('/\s+/', ' ', (string) $b['intro']) ?? ''), 0, 200) ?: $b['title'] . ' from ' . $a['name'] . ', ' . $b['page_count'] . ' pages.']);
    }

    private static function shortcut(string $uid): never
    {
        $b = Books::byUid($uid);
        Response::redirect(Books::url($b, Accounts::find($b['account_id'])) . '?s=qr');
    }

    private static function report(string $key): never
    {
        $r = preg_match('/^[a-z0-9]{16,40}$/', $key) ? App::db()->one('SELECT * FROM books WHERE report=?', [$key]) : null;
        if (!$r) {
            throw new HttpError(404);
        }
        $b = Books::hydrate($r);
        $a = Accounts::find($b['account_id']);
        $days = in_array((int) ($_GET['days'] ?? 30), [7, 30, 90, 365], true) ? (int) ($_GET['days'] ?? 30) : 30;
        Response::guard("'self'");
        header('X-Robots-Tag: noindex');
        header('Cache-Control: private, no-cache');
        View::page('report', ['b' => $b, 'a' => $a, 'days' => $days, 'data' => ['report' => Stats::report($days, $b['id']), 'book' => Books::card($b, $a), 'config' => Books::config($b, $a, ['track' => false])['book']['pages'], 'brand' => $a['name'], 'days' => $days, 'url' => Books::url($b, $a)]]);
    }

    private static function invoice(string $uid): never
    {
        $p = App::db()->one("SELECT * FROM payments WHERE uid=? AND status='paid'", [$uid]) ?? throw new HttpError(404);
        if (!hash_equals(Documents::key($uid), Request::query('k'))) {
            $u = Auth::user();
            if (!$u) {
                Response::redirect('/login?next=' . rawurlencode('/invoice/' . $uid));
            }
            if (!Auth::isStaff() && !App::db()->val("SELECT 1 FROM members WHERE account_id=? AND user_id=? AND role='admin'", [(int) $p['account_id'], (int) $u['id']])) {
                throw new HttpError(404);
            }
        }
        Response::guard("'none'");
        header('X-Robots-Tag: noindex');
        header('Cache-Control: private, no-cache');
        View::page('invoice', ['p' => $p]);
    }

    private static function oembed(): never
    {
        $url = Request::query('url');
        $path = array_values(array_filter(explode('/', trim((string) parse_url($url, PHP_URL_PATH), '/'))));
        $host = strtolower((string) parse_url($url, PHP_URL_HOST));
        $a = Accounts::byDomain($host) ?? (isset($path[0]) && $host === strtolower((string) parse_url(App::baseUrl(), PHP_URL_HOST)) ? Accounts::byHandle((string) array_shift($path)) : null);
        $b = $a && isset($path[0]) ? Books::bySlug($a['id'], $path[0]) : null;
        if (!$b || Books::phase($b) !== 'live' || $b['visibility'] === 'password' || !Billing::open($a) || !Accounts::has($a, 'embed')) {
            throw new HttpError(404);
        }
        $w = max(200, min(1600, (int) ($_GET['maxwidth'] ?? 900)));
        $h = (int) min($w / ($b['ratio'] * 2) + 110, (int) ($_GET['maxheight'] ?? 900) ?: 900);
        header('Access-Control-Allow-Origin: *');
        Response::text(jenc(['version' => '1.0', 'type' => 'rich', 'provider_name' => Accounts::has($a, 'unbranded') ? $a['name'] : App::name(), 'provider_url' => Accounts::url($a), 'title' => $b['title'], 'author_name' => $a['name'], 'thumbnail_url' => App::url('/media/' . $b['token'] . '/og.jpg'), 'thumbnail_width' => 1200, 'thumbnail_height' => 630, 'cover_url' => App::url(Books::thumb($b, 'm')), 'width' => $w, 'height' => $h, 'html' => '<iframe src="' . e(Books::url($b, $a)) . '?embed=1" title="' . e($b['title']) . '" width="' . $w . '" height="' . $h . '" style="border:0" allow="fullscreen; clipboard-write" allowfullscreen loading="lazy"></iframe>']), 'application/json', 3600);
    }

    private static function sitemap(?array $only = null): never
    {
        $urls = [];
        if (!$only) {
            $urls[] = [App::url('/'), null];
            foreach (['pricing' => 'show_pricing', 'library' => 'show_library'] as $p => $s) {
                if (App::setting($s)) {
                    $urls[] = [App::url($p), null];
                }
            }
        }
        $now = time();
        foreach ($only ? [$only] : array_map(Accounts::hydrate(...), App::db()->all("SELECT * FROM accounts WHERE status='active'")) as $a) {
            if (!Billing::open($a) || (!$only && $a['domain'] && (int) $a['domain_ok'])) {
                continue;
            }
            $urls[] = [Accounts::url($a), null];
            foreach (App::db()->all("SELECT * FROM books WHERE account_id=? AND status='live' AND visibility='public' AND page_count>0 AND (publish_at IS NULL OR publish_at<=?) AND (expires_at IS NULL OR expires_at>?)", [$a['id'], $now, $now]) as $b) {
                if ((jdec($b['seo'])['index'] ?? true) !== false) {
                    $urls[] = [Books::url($b, $a), (int) $b['updated_at']];
                }
            }
        }
        $x = '<?xml version="1.0" encoding="UTF-8"?>' . "\n" . '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' . "\n";
        foreach (array_slice($urls, 0, 45000) as [$u, $t]) {
            $x .= '<url><loc>' . e($u) . '</loc>' . ($t ? '<lastmod>' . date('Y-m-d', $t) . '</lastmod>' : '') . "</url>\n";
        }
        Response::text($x . '</urlset>', 'application/xml', 3600);
    }

    // ---------------------------------------------------------------- the website

    public static function content(string $k): string
    {
        $c = (array) App::setting('content', []);
        return txt(($c[$k] ?? '') !== '' ? $c[$k] : (Defaults::CONTENT[$k] ?? ''));
    }

    private static function site(string $view, array $data = [], bool $on = true): never
    {
        if (!$on) {
            throw new HttpError(404);
        }
        $ga = (string) App::setting('ga4');
        $px = (string) App::setting('pixel');
        Response::guard("'none'", array_filter([$ga ? 'https://www.googletagmanager.com' : '', $px ? 'https://connect.facebook.net' : '']), ['connect' => [...($ga ? ['https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://*.googletagmanager.com'] : []), ...($px ? ['https://www.facebook.com'] : [])]]);
        if (!headers_sent() && session_status() !== PHP_SESSION_ACTIVE) {
            header('Cache-Control: private, no-cache');
        }
        if (!App::setting('index_site')) {
            header('X-Robots-Tag: noindex');
        }
        View::page($view, $data + ['ga' => $ga, 'px' => $px]);
    }

    /** Public catalogues from customers who agreed to be listed, newest first. */
    public static function listed(int $limit): array
    {
        $now = time();
        $o = [];
        foreach (App::db()->all("SELECT b.* FROM books b JOIN accounts a ON a.id=b.account_id WHERE b.status='live' AND b.visibility='public' AND b.listed=1 AND b.page_count>0 AND a.status='active' AND (b.publish_at IS NULL OR b.publish_at<=?) AND (b.expires_at IS NULL OR b.expires_at>?) ORDER BY b.created_at DESC, b.id DESC LIMIT 400", [$now, $now]) as $b) {
            $a = Accounts::find((int) $b['account_id']);
            if (($a['brand']['listed'] || $a['kind'] === 'owner') && Billing::open($a)) {
                $o[] = [$b, $a];
                if (count($o) >= $limit) {
                    break;
                }
            }
        }
        return $o;
    }

    /** The catalogues the platform shows as examples: the owner's choice, or else the newest listed ones. */
    public static function featured(int $limit): array
    {
        $pick = array_filter((array) App::setting('home_books', []));
        $rows = [];
        foreach ($pick as $uid) {
            try {
                $b = Books::byUid(txt($uid));
                $a = Accounts::find($b['account_id']);
                if (Books::phase($b) === 'live' && $b['visibility'] === 'public' && Billing::open($a)) {
                    $rows[] = [$b, $a];
                }
            } catch (HttpError) {
                continue;
            }
        }
        return array_slice($rows ?: self::listed($limit), 0, $limit);
    }

    private static function home(): never
    {
        $rows = array_filter((array) App::setting('home_books', [])) ? self::featured(4) : self::featured(3);
        $demos = array_map(static function ($r) {
            $b = Books::hydrate($r[0]);
            $c = Books::config($b, $r[1], ['track' => false]);
            return ['card' => Books::card($b, $r[1]), 'by' => $r[1]['name'], 'config' => ['book' => $c['book'], 'settings' => $c['settings'], 'brand' => $c['brand']], 'embed' => Books::url($b, $r[1])];
        }, $rows);
        self::site('home', ['demos' => $demos, 'plans' => App::setting('show_pricing') ? Billing::plans(true) : [], 'shelf' => array_map(static fn ($r) => Books::card($r[0], $r[1]) + ['by' => $r[1]['name']], self::listed(8))]);
    }

    private static function library(): never
    {
        self::site('library', ['books' => array_map(static fn ($r) => Books::card($r[0], $r[1]) + ['by' => $r[1]['name'], 'shelf' => Accounts::url($r[1])], self::listed(120))], (bool) App::setting('show_library'));
    }

    // ---------------------------------------------------------------- accounts

    private static function next(): string
    {
        $n = txt($_POST['next'] ?? $_GET['next'] ?? '');
        return preg_match('~^/(admin|invoice)(/[\w/\-]*)?(#[a-z]{1,20})?$~D', $n) ? $n : '/admin';
    }

    private static function login(): never
    {
        if (Auth::user()) {
            Response::redirect(self::next());
        }
        $err = null;
        if (Request::method() === 'POST') {
            try {
                Auth::checkCsrf();
                Auth::attempt(Text::email(txt($_POST['email'] ?? '')), txt($_POST['password'] ?? ''));
                self::markSelf();
                Response::redirect(self::next());
            } catch (HttpError $x) {
                http_response_code($x->status);
                $err = $x->getMessage();
            }
        }
        self::site('login', ['err' => $err, 'next' => self::next(), 'email' => txt($_POST['email'] ?? '')]);
    }

    /** Your own visits are left out of the statistics on this device. */
    public static function markSelf(): void
    {
        setcookie('cut_self', '1', ['expires' => time() + 86400 * 365, 'path' => '/', 'secure' => Request::https(), 'httponly' => true, 'samesite' => 'Lax']);
    }

    private static function signup(): never
    {
        $mode = App::setting('signup');
        if (Auth::user()) {
            Response::redirect('/admin');
        }
        $plans = Billing::plans(true);
        $v = ['brand' => '', 'handle' => '', 'name' => '', 'email' => '', 'plan' => Request::query('plan') ?: txt(array_values(array_filter($plans, static fn ($p) => $p['highlight']))[0]['uid'] ?? $plans[0]['uid'] ?? '')];
        $errs = [];
        if ($mode !== 'closed' && Request::method() === 'POST') {
            Auth::checkCsrf();
            foreach ($v as $k => $_) {
                $v[$k] = Text::clean(txt($_POST[$k] ?? ''), 190);
            }
            try {
                Throttle::hit('signup', 12, 3600);
                if (($_POST['website'] ?? '') !== '') { // Only robots fill in this hidden field.
                    throw new HttpError(422, 'Please try again');
                }
                $email = Text::email($v['email']) ?: throw new HttpError(422, 'Check the email address', ['field' => 'email']);
                if ($v['name'] === '') {
                    throw new HttpError(422, 'Enter your name', ['field' => 'name']);
                }
                $pass = txt($_POST['password'] ?? '');
                if (mb_strlen($pass) < 10) {
                    throw new HttpError(422, 'Use at least 10 characters', ['field' => 'password']);
                }
                $db = App::db();
                if ($db->val('SELECT 1 FROM users WHERE email=?', [$email])) {
                    throw new HttpError(422, 'That email already has an account. Sign in instead', ['field' => 'email']);
                }
                $wait = $mode === 'approval';
                $plan = array_values(array_filter($plans, static fn ($p) => $p['uid'] === $v['plan']))[0] ?? $plans[0] ?? null;
                [$a, $u] = $db->tx(function () use ($v, $email, $pass, $wait, $plan) {
                    $a = Accounts::create(['name' => $v['brand'], 'handle' => $v['handle'], 'status' => $wait ? 'pending' : 'active']);
                    $u = Accounts::addUser($a, $email, $v['name'], 'admin', $wait ? 'pending' : 'active');
                    App::db()->update('users', ['password' => password_hash($pass, PASSWORD_DEFAULT)], 'id=?', [(int) $u['id']]);
                    if ($plan) {
                        Billing::startTrial($a, $plan);
                    }
                    return [$a, App::db()->one('SELECT * FROM users WHERE id=?', [(int) $u['id']])];
                });
                Accounts::log($a['id'], 'signup', $a['name'] . ' signed up', '/admin/customers/' . $a['uid']);
                Upkeep::later(static function () use ($a, $u, $wait) {
                    Notices::signedUp($a, $u, $wait);
                    if (!$wait) {
                        Notices::confirm($u);
                    }
                });
                if ($wait) {
                    self::site('signup', ['done' => true, 'mode' => $mode, 'plans' => $plans, 'v' => $v, 'errs' => []]);
                }
                Auth::login($u);
                self::markSelf();
                Response::redirect('/admin');
            } catch (HttpError $x) {
                http_response_code($x->status);
                $field = $x->extra['field'] ?? 'form';
                $errs[$field === 'name' && str_contains($x->getMessage(), 'brand') ? 'brand' : $field] = $x->getMessage();
            }
        }
        Auth::csrf();
        self::site('signup', ['done' => false, 'mode' => $mode, 'plans' => $plans, 'v' => $v, 'errs' => $errs]);
    }

    private static function forgot(): never
    {
        $sent = false;
        $err = null;
        if (Request::method() === 'POST') {
            try {
                Auth::checkCsrf();
                Throttle::hit('forgot', 6, 3600);
                $u = App::db()->one("SELECT * FROM users WHERE email=? AND status='active'", [Text::email(txt($_POST['email'] ?? ''))]);
                if ($u) {
                    Upkeep::later(static fn () => Notices::reset($u, App::url('/reset/' . Auth::ticket((int) $u['id'], 'reset', 3600))));
                }
                $sent = true;
            } catch (HttpError $x) {
                $err = $x->getMessage();
            }
        }
        Auth::csrf();
        self::site('forgot', ['sent' => $sent, 'err' => $err]);
    }

    private static function reset(string $token): never
    {
        $u = Auth::redeem($token);
        $u = $u && $u['kind'] !== 'confirm' ? $u : null;
        $err = null;
        if ($u && Request::method() === 'POST') {
            try {
                Auth::checkCsrf();
                Auth::setPassword((int) $u['id'], txt($_POST['password'] ?? ''));
                if ($u['kind'] === 'invite') {
                    Upkeep::later(static fn () => Notices::confirm($u)); // This link may have travelled by hand, so it proves nothing about the mailbox.
                } else {
                    Auth::verified((int) $u['id']);
                }
                Auth::login(App::db()->one('SELECT * FROM users WHERE id=?', [(int) $u['id']]));
                self::markSelf();
                Response::redirect('/admin');
            } catch (HttpError $x) {
                $err = $x->getMessage();
            }
        }
        Auth::csrf();
        header('Referrer-Policy: no-referrer');
        self::site('reset', ['user' => $u, 'err' => $err]);
    }

    private static function confirm(string $token): never
    {
        $u = Auth::redeem($token); // Stays valid, because mail scanners open links before people do.
        if ($u && $u['kind'] === 'confirm') {
            Auth::verified((int) $u['id']);
        } else {
            $u = null;
        }
        Response::guard("'none'");
        header('Referrer-Policy: no-referrer');
        View::page('notice', $u ? ['title' => 'Your email is confirmed', 'text' => $u['email'] . ' belongs to you, and your workspace is ready.', 'button' => ['Open your workspace', '/admin']]
            : ['title' => 'This link no longer works', 'text' => 'It may have been used already or run out. You can send a new one from Your details.', 'button' => ['Sign in', '/admin/me']], $u ? 200 : 404);
    }

    private static function admin(array $p): never
    {
        if (!Auth::user()) {
            Response::redirect('/login?next=' . rawurlencode('/' . implode('/', $p)));
        }
        if (($p[1] ?? '') === 'preview' && isset($p[2])) {
            $b = Books::byUid($p[2]);
            $a = Accounts::find($b['account_id']);
            if (Auth::role($a) === '') {
                throw new HttpError(404);
            }
            self::flipbook($b, $a, true);
        }
        Response::guard("'none'", ["'wasm-unsafe-eval'", 'https://checkout.razorpay.com'], ['connect' => ['https://api.razorpay.com', 'https://lumberjack.razorpay.com']]);
        header('X-Robots-Tag: noindex');
        View::page('admin', ['csrf' => Auth::csrf()]);
    }
}
