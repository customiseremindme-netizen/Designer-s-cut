<?php
declare(strict_types=1);

namespace Cut\Http;

use Cut\Core\{App, Crypto, HttpError, Request, Response, Throttle};
use Cut\Service\{Accounts, Billing, Books, Leads, Notices, Razorpay, Stats, Upkeep};

/** Addresses that readers' browsers call: statistics, forms, passwords, downloads, payment webhooks. */
final class Open
{
    public static function handle(string $path): never
    {
        $post = Request::method() === 'POST';
        if ($path === 'track' && $post) {
            self::track();
        }
        if ($path === 'lead' && $post) {
            self::lead();
        }
        if ($path === 'unlock' && $post) {
            self::unlock();
        }
        if ($path === 'razorpay' && $post) {
            Razorpay::webhook(Request::raw(1048576), Request::header('X-Razorpay-Signature'));
            Response::json(['ok' => true]);
        }
        if (preg_match('#^pdf/([a-z0-9]+)$#', $path, $m)) {
            self::pdf($m[1]);
        }
        throw new HttpError(404);
    }

    /** The live flipbook and its owner, or 404. */
    private static function book(string $uid): array
    {
        $b = Books::byUid($uid);
        $a = Accounts::find($b['account_id']);
        if (Books::phase($b) !== 'live' || !Billing::open($a)) {
            throw new HttpError(404);
        }
        return [$b, $a];
    }

    private static function track(): never
    {
        http_response_code(204);
        header('Cache-Control: no-store');
        try {
            Throttle::hit('track', 1500, 60);
            Stats::track(Request::body());
        } catch (HttpError) {
            // Statistics never disturb the reader.
        }
        Upkeep::maybe();
        exit;
    }

    private static function lead(): never
    {
        // Generous, because a whole exhibition hall can share one address.
        Throttle::hit('lead', 90, 600);
        $d = Request::body();
        [$b, $a] = self::book(txt($d['book'] ?? ''));
        Accounts::need($a, 'leads');
        $lead = Leads::store($b, $a, $d);
        http_response_code(200);
        header('Content-Type: application/json');
        header('Cache-Control: no-store');
        echo '{"ok":true}';
        Upkeep::finish();
        Notices::lead($a, $b, $lead);
        Leads::forward($a, $b, $lead);
        exit;
    }

    private static function unlock(): never
    {
        $d = Request::body();
        $uid = txt($d['book'] ?? '');
        [$b, $a] = self::book($uid);
        Throttle::hit('unlock', 20, 300, Request::ip() . $uid);
        if ($b['visibility'] !== 'password' || !password_verify(txt($d['password'] ?? ''), $b['password'])) {
            throw new HttpError(403, 'That password is not right');
        }
        Throttle::clear('unlock', Request::ip() . $uid);
        self::remember($b);
        Response::json(['data' => Books::config($b, $a, ['embedded' => isset($_GET['embed']), 'source' => isset($_GET['embed']) ? 'embed' : 'link', 'track' => !isset($_COOKIE['cut_self'])])]);
    }

    /** Readers do not type the password again for thirty days, unless it changes. */
    public static function remember(array $b): void
    {
        setcookie('cut_k_' . $b['uid'], Crypto::sign('open:' . $b['uid'] . ':' . $b['token'], 86400 * 30), ['expires' => time() + 86400 * 30, 'path' => '/', 'secure' => Request::https(), 'httponly' => true, 'samesite' => Request::https() ? 'None' : 'Lax']);
    }

    public static function remembered(array $b): bool
    {
        return Crypto::verify(txt($_COOKIE['cut_k_' . $b['uid']] ?? '')) === 'open:' . $b['uid'] . ':' . $b['token'];
    }

    private static function pdf(string $uid): never
    {
        [$b, $a] = self::book($uid);
        if (Crypto::verify(Request::query('k')) !== 'pdf:' . $uid || !$b['settings']['controls']['download'] || !Accounts::has($a, 'download')) {
            throw new HttpError(403, 'This download link has expired. Open the catalogue again');
        }
        $f = Books::source($b) ?? throw new HttpError(404);
        Response::file($f, 'application/pdf', 'private, max-age=0', slugify($b['title'], 'catalogue') . '.pdf');
    }
}
