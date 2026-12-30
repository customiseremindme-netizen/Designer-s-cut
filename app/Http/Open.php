<?php
declare(strict_types=1);

namespace Cut\Http;

use Cut\Core\{App, Crypto, HttpError, Request, Response, Text, Throttle};
use Cut\Service\{Accounts, Billing, Books, Leads, Media, Notes, Notices, Razorpay, Stats, Upkeep};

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
        if ($path === 'code' && $post) {
            self::code();
        }
        if ($path === 'notes' && $post) {
            self::notes();
        }
        if ($path === 'razorpay' && $post) {
            Razorpay::webhook(Request::raw(1048576), Request::header('X-Razorpay-Signature'));
            Response::json(['ok' => true]);
        }
        if (preg_match('#^pdf/([a-z0-9]+)$#', $path, $m)) {
            self::pdf($m[1]);
        }
        if (preg_match('#^cover/([a-z0-9]+)\.jpg$#', $path, $m)) {
            self::cover($m[1]);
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

    /**
     * The cover as a picture at an address that never changes, for emails and newsletters.
     * The addresses of the pages do change, whenever access to a flipbook does.
     */
    private static function cover(string $uid): never
    {
        [$b] = self::book($uid);
        $f = Media::dir($b['token']) . '/og.jpg';
        if ($b['visibility'] !== 'password' && !is_file($f)) {
            Media::social($b, $f);
        }
        if ($b['visibility'] === 'password' || !is_file($f)) {
            throw new HttpError(404);
        }
        Response::file($f, 'image/jpeg', 'public, max-age=3600');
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
        self::answer(['ok' => true]);
        Notices::lead($a, $b, $lead);
        Leads::forward($a, $b, $lead);
        exit;
    }

    /** Replies first, so that sending an email afterwards does not keep the reader waiting. */
    private static function answer(array $o): void
    {
        http_response_code(200);
        header('Content-Type: application/json');
        header('Cache-Control: no-store');
        echo jenc($o);
        Upkeep::finish();
    }

    private static function notes(): never
    {
        Throttle::hit('notes', 400, 300);
        $d = Request::body();
        [$b, $a] = self::book(txt($d['book'] ?? ''));
        // The key came with the pages, so it also works in a frame where the browser keeps no cookies.
        if ($b['visibility'] === 'password' && Crypto::verify(txt($_GET['k'] ?? '')) !== 'notes:' . $b['uid'] . ':' . $b['token']) {
            throw new HttpError(403);
        }
        if (!in_array(Notes::mode($b, $a), ['studio', 'shared'], true) || !preg_match('/^[a-z0-9]{16,40}$/', txt($d['reader'] ?? ''))) {
            throw new HttpError(404);
        }
        $r = Notes::sync($b, $a, txt($d['reader']), $d);
        self::answer(['items' => $r['items']]);
        if ($r['new'] && !isset($_COOKIE['cut_self'])) {
            try {
                // One email per reader and hour, however much they draw.
                Throttle::hit('notes-mail', 1, 3600, $b['uid'] . $r['reader']);
                Notices::notes($a, $b, Text::clean(txt($d['name'] ?? ''), 80));
            } catch (HttpError) {
                // Already told.
            }
        }
        exit;
    }

    /** Six digits that only this address can receive, for this catalogue, in these ten minutes. */
    private static function digits(array $b, string $mail, int $ago = 0): string
    {
        return str_pad((string) (hexdec(substr(Crypto::hash($b['uid'] . '|' . $b['token'] . '|' . $mail . '|' . (intdiv(time(), 600) - $ago), 'code'), 0, 12)) % 1000000), 6, '0', STR_PAD_LEFT);
    }

    /** Sends a code to people on the list. The answer never tells who is on it. */
    private static function code(): never
    {
        $d = Request::body();
        [$b, $a] = self::book(txt($d['book'] ?? ''));
        $mail = strtolower(Text::email(txt($d['email'] ?? '')));
        if ($b['visibility'] !== 'password' || $b['access']['by'] !== 'email') {
            throw new HttpError(404);
        }
        if ($mail === '') {
            throw new HttpError(422, 'Check the email address', ['field' => 'email']);
        }
        Throttle::hit('code', 20, 900, Request::ip() . $b['uid']);
        Throttle::hit('code-to', 4, 900, $mail . $b['uid']);
        self::answer(['ok' => true]);
        if (Books::invited($b, $mail)) {
            Notices::code($a, $b, $mail, self::digits($b, $mail));
        }
        exit;
    }

    private static function unlock(): never
    {
        $d = Request::body();
        $uid = txt($d['book'] ?? '');
        [$b, $a] = self::book($uid);
        Throttle::hit('unlock', 20, 300, Request::ip() . $uid);
        $mail = '';
        if ($b['visibility'] === 'password' && $b['access']['by'] === 'email') {
            $mail = strtolower(Text::email(txt($d['email'] ?? '')));
            $code = preg_replace('/\D/', '', txt($d['code'] ?? ''));
            Throttle::hit('code-try', 8, 900, $mail . $uid);
            if (!Books::invited($b, $mail) || !(hash_equals(self::digits($b, $mail), $code) || hash_equals(self::digits($b, $mail, 1), $code))) {
                throw new HttpError(403, 'That code is not right');
            }
            Throttle::clear('code-try', $mail . $uid);
        } elseif ($b['visibility'] !== 'password' || !password_verify(txt($d['password'] ?? ''), $b['password'])) {
            throw new HttpError(403, 'That password is not right');
        }
        Throttle::clear('unlock', Request::ip() . $uid);
        self::remember($b, $mail);
        Response::json(['data' => Books::config($b, $a, ['embedded' => isset($_GET['embed']), 'source' => isset($_GET['embed']) ? 'embed' : 'link', 'track' => !isset($_COOKIE['cut_self'])])]);
    }

    /** Readers do not type the password again for thirty days, unless it changes. */
    public static function remember(array $b, string $mail = ''): void
    {
        setcookie('cut_k_' . $b['uid'], Crypto::sign($mail !== '' ? 'mail:' . $b['uid'] . ':' . $mail : 'open:' . $b['uid'] . ':' . $b['token'], 86400 * 30), ['expires' => time() + 86400 * 30, 'path' => '/', 'secure' => Request::https(), 'httponly' => true, 'samesite' => Request::https() ? 'None' : 'Lax']);
    }

    public static function remembered(array $b): bool
    {
        $v = (string) Crypto::verify(txt($_COOKIE['cut_k_' . $b['uid']] ?? ''));
        if ($b['access']['by'] === 'email') {
            $at = 'mail:' . $b['uid'] . ':';
            return str_starts_with($v, $at) && Books::invited($b, substr($v, strlen($at)));
        }
        return $v === 'open:' . $b['uid'] . ':' . $b['token'];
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
