<?php
declare(strict_types=1);

namespace Cut\Service;

use Cut\Core\{App, Crypto, HttpError, Request, Text};

/**
 * Reading statistics without cookies or stored addresses. A reader is a hash of address and
 * browser that changes every day, so nobody can be followed from one day to the next.
 */
final class Stats
{
    private const EVENTS = ['click', 'jump', 'product', 'enquire', 'buy', 'whatsapp', 'search', 'share', 'download', 'print'];

    public static function day(?int $ts = null): int
    {
        return (int) (new \DateTimeImmutable('@' . ($ts ?? time())))->setTimezone(new \DateTimeZone(App::setting('timezone')))->format('Ymd');
    }

    public static function isBot(string $ua): bool
    {
        return $ua === '' || (bool) preg_match('/bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp\/|curl|wget|python|monitor/i', $ua);
    }

    public static function country(string $tz): string
    {
        $tz = ['Asia/Calcutta' => 'Asia/Kolkata', 'Asia/Katmandu' => 'Asia/Kathmandu', 'Asia/Saigon' => 'Asia/Ho_Chi_Minh', 'Asia/Rangoon' => 'Asia/Yangon', 'Europe/Kiev' => 'Europe/Kyiv'][$tz] ?? $tz;
        try {
            $c = (new \DateTimeZone($tz))->getLocation()['country_code'] ?? '';
            return preg_match('/^[A-Z]{2}$/', $c) && $c !== '??' ? $c : '';
        } catch (\Throwable) {
            return '';
        }
    }

    private static function browser(string $ua): string
    {
        foreach (['Edg' => 'Edge', 'SamsungBrowser' => 'Samsung', 'OPR' => 'Opera', 'Instagram' => 'Instagram', 'FBAN' => 'Facebook', 'FBAV' => 'Facebook', 'CriOS' => 'Chrome', 'FxiOS' => 'Firefox', 'Chrome' => 'Chrome', 'Firefox' => 'Firefox', 'Safari' => 'Safari'] as $k => $n) {
            if (str_contains($ua, $k)) {
                return $n;
            }
        }
        return 'Other';
    }

    public static function track(array $d): void
    {
        $ua = Request::agent();
        $uid = txt($d['b'] ?? '');
        $v = txt($d['v'] ?? '');
        if (self::isBot($ua) || !preg_match('/^[a-z0-9]{6,32}$/', $v) || !hash_equals(Books::trackKey($uid), txt($d['k'] ?? ''))) {
            return;
        }
        $db = App::db();
        $b = $db->one('SELECT id, page_count FROM books WHERE uid=?', [$uid]);
        if (!$b) {
            return;
        }
        $id = (int) $b['id'];
        $max = (int) $b['page_count'];
        $m = (array) ($d['m'] ?? []);
        $day = self::day();
        $now = time();
        $views = [];
        $hits = [];
        $pages = 0;
        $ms = 0;
        $open = false;
        $last = null;
        foreach (array_slice((array) ($d['e'] ?? []), 0, 260) as $e) {
            if (!is_array($e) || !is_string($e[0] ?? null)) {
                continue;
            }
            [$type, $page, $ref] = [$e[0], max(0, min($max, (int) ($e[1] ?? 0))), Text::clean(txt($e[2] ?? ''), 120)];
            if ($type === 'open') {
                $open = true;
            } elseif (($type === 'view' || $type === 'stay') && $page) {
                $t = max(0, min(120000, (int) $ref));
                $views[$page][0] = ($views[$page][0] ?? 0) + ($type === 'view' ? 1 : 0);
                $views[$page][1] = ($views[$page][1] ?? 0) + $t;
                $pages += $type === 'view' ? 1 : 0;
                // Two pages of a spread are read at the same time: count that time once.
                if ($last !== $type . $t) {
                    $ms += $t;
                    $last = $type . $t;
                } else {
                    $last = null;
                }
            } elseif (in_array($type, self::EVENTS, true)) {
                $ref = $type === 'search' ? mb_strtolower($ref) : $ref;
                $hits[$type . "\0" . $ref] = ($hits[$type . "\0" . $ref] ?? 0) + 1;
                if ($type === 'click' && $page) {
                    $views[$page][2] = ($views[$page][2] ?? 0) + 1;
                }
            }
        }
        if (!$open && !$views && !$hits) {
            return;
        }
        $ref = (string) parse_url(txt($m['ref'] ?? ''), PHP_URL_HOST);
        $ref = preg_match('/^[a-z0-9.\-]{1,180}$/i', $ref) ? preg_replace('/^www\./', '', strtolower($ref)) : '';
        $self = preg_replace(['/^www\./', '/:\d+$/'], '', Request::host());
        $visitor = substr(hash('sha256', Crypto::hash(Request::ip() . '|' . $ua, 'visitor' . $day)), 0, 24);
        $db->tx(function () use ($db, $id, $v, $day, $now, $visitor, $m, $ua, $ref, $self, $pages, $ms, $views, $hits) {
            $row = $db->one('SELECT id FROM visits WHERE book_id=? AND vkey=?', [$id, $v]);
            if ($row) {
                $db->q('UPDATE visits SET pages=pages+?, ms=ms+?, seen_at=? WHERE id=?', [$pages, $ms, $now, (int) $row['id']]);
            } else {
                $w = (int) ($m['w'] ?? 0);
                $db->insert('visits', ['book_id' => $id, 'vkey' => $v, 'day' => $day, 'visitor' => $visitor, 'device' => $w && $w < 600 ? 'phone' : (!empty($m['touch']) && $w < 1400 ? 'tablet' : 'desktop'), 'browser' => self::browser($ua), 'country' => self::country(txt($m['tz'] ?? '')), 'source' => in_array($m['src'] ?? '', ['link', 'embed', 'qr', 'shelf', 'library'], true) ? $m['src'] : 'link', 'referrer' => $ref === $self ? '' : $ref, 'pages' => $pages, 'ms' => $ms, 'created_at' => $now, 'seen_at' => $now]);
                $db->q('UPDATE books SET views=views+1 WHERE id=?', [$id]);
            }
            foreach ($views as $p => $x) {
                $db->upsert('page_stats', ['book_id' => $id, 'day' => $day, 'page' => $p], [], ['views' => $x[0] ?? 0, 'ms' => $x[1] ?? 0, 'clicks' => $x[2] ?? 0]);
            }
            foreach ($hits as $k => $n) {
                [$type, $r] = explode("\0", $k, 2);
                $db->upsert('event_stats', ['book_id' => $id, 'day' => $day, 'type' => $type, 'ref' => mb_substr(preg_replace('/[^\x20-\x7e]/', '?', $r) ?? '', 0, 120)], [], ['hits' => $n]);
            }
        });
    }

    /** @return array{0:int,1:int,2:string[]} first day, last day and every day between */
    public static function range(int $days): array
    {
        $days = max(1, min(730, $days));
        $d = (new \DateTimeImmutable('now', new \DateTimeZone(App::setting('timezone'))))->modify('-' . ($days - 1) . ' days');
        $list = [];
        for ($i = 0; $i < $days; $i++) {
            $list[] = (int) $d->modify("+$i days")->format('Ymd');
        }
        return [$list[0], $list[$days - 1], $list];
    }

    /** Numbers for one flipbook, or for every flipbook of an account, or the whole platform. */
    public static function report(int $days, ?int $book = null, ?int $account = null): array
    {
        $db = App::db();
        [$from, $to, $list] = self::range($days);
        [$w, $p] = $book ? ['v.book_id=?', [$book]] : ($account ? ['v.book_id IN (SELECT id FROM books WHERE account_id=?)', [$account]] : ['1=1', []]);
        $in = "$w AND v.day BETWEEN ? AND ?";
        $args = [...$p, $from, $to];
        $total = $db->one("SELECT COUNT(*) visits, COUNT(DISTINCT v.visitor) readers, COALESCE(SUM(v.pages),0) pages, COALESCE(SUM(v.ms),0) ms FROM visits v WHERE $in", $args);
        [$pf, , $prevList] = self::range($days * 2);
        $prev = $db->one("SELECT COUNT(*) visits, COUNT(DISTINCT v.visitor) readers, COALESCE(SUM(v.pages),0) pages, COALESCE(SUM(v.ms),0) ms FROM visits v WHERE $w AND v.day BETWEEN ? AND ?", [...$p, $pf, $prevList[$days - 1]]);
        $byDay = array_column($db->all("SELECT v.day, COUNT(*) n FROM visits v WHERE $in GROUP BY v.day", $args), 'n', 'day');
        $group = static fn (string $col, int $max = 8) => array_map(static fn ($r) => ['name' => $r['name'], 'n' => (int) $r['n']], $db->all("SELECT v.$col name, COUNT(*) n FROM visits v WHERE $in AND v.$col<>'' GROUP BY v.$col ORDER BY n DESC LIMIT $max", $args));
        $num = static fn (array $r) => ['visits' => (int) $r['visits'], 'readers' => (int) $r['readers'], 'pages' => (int) $r['pages'], 'seconds' => (int) $r['visits'] ? (int) round($r['ms'] / 1000 / $r['visits']) : 0];
        $o = ['days' => $days, 'total' => $num($total), 'before' => $num($prev), 'series' => array_map(static fn ($d) => ['day' => $d, 'n' => (int) ($byDay[$d] ?? 0)], $list), 'devices' => $group('device'), 'countries' => $group('country'), 'sources' => $group('source'), 'referrers' => $group('referrer'), 'browsers' => $group('browser')];
        $ew = str_replace('v.', '', $in);
        $o['events'] = array_map('intval', array_column($db->all("SELECT type, SUM(hits) n FROM event_stats WHERE $ew GROUP BY type", $args), 'n', 'type'));
        $o['searches'] = array_map(static fn ($r) => ['name' => $r['ref'], 'n' => (int) $r['n']], $db->all("SELECT ref, SUM(hits) n FROM event_stats WHERE $ew AND type='search' AND ref<>'' GROUP BY ref ORDER BY n DESC LIMIT 10", $args));
        $la = $db->val('SELECT COUNT(*) FROM leads WHERE created_at>=? AND ' . ($book ? 'book_id=?' : ($account ? 'account_id=?' : '1=1')), [(int) (new \DateTimeImmutable((string) $from, new \DateTimeZone(App::setting('timezone'))))->getTimestamp(), ...($book ? [$book] : ($account ? [$account] : []))]);
        $o['leads'] = (int) $la;
        if ($book) {
            $o['heat'] = array_map(static fn ($r) => ['page' => (int) $r['page'], 'views' => (int) $r['v'], 'seconds' => (int) $r['v'] ? round($r['m'] / 1000 / $r['v'], 1) : 0, 'clicks' => (int) $r['c']], $db->all("SELECT page, SUM(views) v, SUM(ms) m, SUM(clicks) c FROM page_stats WHERE book_id=? AND day BETWEEN ? AND ? GROUP BY page ORDER BY page", $args));
            $o['spots'] = array_map(static function ($r) {
                $d = jdec($r['data']);
                return ['name' => $r['label'] ?: ($d['name'] ?? '') ?: ($d['url'] ?? '') ?: ucfirst($r['type']), 'type' => $r['type'], 'page' => (int) $r['page'], 'n' => (int) $r['n']];
            }, $db->all("SELECT h.label, h.type, h.page, h.data, SUM(e.hits) n FROM event_stats e JOIN hotspots h ON h.uid=e.ref AND h.book_id=e.book_id WHERE e.book_id=? AND e.day BETWEEN ? AND ? AND e.type='click' GROUP BY h.id, h.label, h.type, h.page, h.data ORDER BY n DESC LIMIT 12", $args));
        } else {
            $o['books'] = array_map(static fn ($r) => ['uid' => $r['uid'], 'name' => $r['title'], 'n' => (int) $r['n'], 'seconds' => (int) round($r['ms'] / 1000 / max(1, $r['n']))], $db->all("SELECT b.uid, b.title, COUNT(*) n, SUM(v.ms) ms FROM visits v JOIN books b ON b.id=v.book_id WHERE $in GROUP BY b.id, b.uid, b.title ORDER BY n DESC LIMIT 10", $args));
        }
        return $o;
    }

    /** Numbers for a whole account. Counting takes a moment for very large ones, so a slow answer is kept for five minutes. */
    public static function overall(int $days, int $account): array
    {
        $f = App::dataDir('cache') . "/stats-$account-$days-" . self::day() . '.json';
        if (is_file($f) && filemtime($f) > time() - 300 && ($o = jdec((string) file_get_contents($f)))) {
            return $o;
        }
        $t = microtime(true);
        $o = self::report($days, null, $account);
        if (microtime(true) - $t > .25) {
            file_put_contents($f, jenc($o), LOCK_EX);
        }
        return $o;
    }

    public static function csv(int $days, int $book): string
    {
        $r = self::report($days, $book);
        $f = fopen('php://temp', 'r+');
        fputcsv($f, ['Page', 'Views', 'Average seconds', 'Clicks'], escape: '');
        foreach ($r['heat'] as $h) {
            fputcsv($f, [$h['page'], $h['views'], $h['seconds'], $h['clicks']], escape: '');
        }
        fputcsv($f, [], escape: '');
        fputcsv($f, ['Date', 'Visits'], escape: '');
        foreach ($r['series'] as $s) {
            fputcsv($f, [substr((string) $s['day'], 0, 4) . '-' . substr((string) $s['day'], 4, 2) . '-' . substr((string) $s['day'], 6, 2), $s['n']], escape: '');
        }
        rewind($f);
        return (string) stream_get_contents($f);
    }
}
