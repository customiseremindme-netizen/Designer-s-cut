<?php
declare(strict_types=1);

namespace Cut\Service;

use Cut\Core\{App, Crypto, HttpError, Text};

/** Interactive areas on pages: products, links, media, contact buttons. */
final class Hotspots
{
    public const TYPES = ['link', 'page', 'email', 'phone', 'whatsapp', 'product', 'image', 'gallery', 'video', 'audio', 'iframe', 'text'];

    public static function all(int $book, bool $plain = false): array
    {
        $o = [];
        foreach (App::db()->all('SELECT * FROM hotspots WHERE book_id=? ORDER BY page, id', [$book]) as $h) {
            if ($plain && !in_array($h['type'], ['link', 'page'], true)) {
                continue;
            }
            $o[] = ['id' => $h['uid'], 'page' => (int) $h['page'], 'type' => $h['type'], 'style' => $h['style'], 'x' => (float) $h['x'], 'y' => (float) $h['y'], 'w' => (float) $h['w'], 'h' => (float) $h['h'], 'label' => $h['label'], 'color' => $h['color'], 'animate' => (bool) (int) $h['animate'], 'data' => (object) jdec($h['data'])];
        }
        return $o;
    }

    private static function pic(mixed $v): string
    {
        $v = txt($v);
        return preg_match('#^/media/[\w/.\-]+$#', $v) ? $v : (preg_match('#^https://#i', $v) ? Text::url($v, 800) : '');
    }

    /** A web address, or a sound or film uploaded here. */
    private static function media(string $v): string
    {
        return preg_match('#^/media/a/[\w/.\-]+\.(mp4|webm|mp3|m4a)$#', $v) ? $v : Text::url($v, 1000);
    }

    public static function clean(array $h, int $pages): ?array
    {
        $type = $h['type'] ?? '';
        if (!in_array($type, self::TYPES, true)) {
            return null;
        }
        $f = static fn ($v) => round(max(0, min(1, (float) $v)), 5);
        $d = (array) ($h['data'] ?? []);
        $s = static fn (string $k, int $max = 300, bool $lines = false) => Text::clean(txt(is_scalar($d[$k] ?? '') ? $d[$k] ?? '' : ''), $max, $lines);
        $data = match ($type) {
            'link' => ['url' => Text::url($s('url', 1500), 1500), 'target' => ($d['target'] ?? '') === 'same' ? 'same' : 'new'],
            'page' => ['page' => max(1, min($pages, (int) ($d['page'] ?? 1)))],
            'email' => ['email' => Text::email($s('email')), 'subject' => $s('subject', 200)],
            'phone' => ['phone' => Text::phone($s('phone'))],
            'whatsapp' => ['phone' => Text::phone($s('phone')), 'text' => $s('text', 600, true)],
            'product' => ['name' => $s('name', 200), 'code' => $s('code', 80), 'price' => $s('price', 60), 'was' => $s('was', 60), 'text' => $s('text', 2000, true), 'image' => self::pic($d['image'] ?? ''), 'url' => Text::url($s('url', 1500), 1500), 'cta' => $s('cta', 40)] + (isset($d['crop']['w']) ? ['crop' => ['x' => $f($d['crop']['x'] ?? 0), 'y' => $f($d['crop']['y'] ?? 0), 'w' => $f($d['crop']['w']), 'h' => $f($d['crop']['h'] ?? 1)]] : []),
            'image' => ['src' => self::pic($d['src'] ?? ''), 'caption' => $s('caption', 300), 'fit' => ($d['fit'] ?? '') === 'contain' ? 'contain' : 'cover'],
            'gallery' => ['images' => array_values(array_filter(array_map(static fn ($i) => ['src' => self::pic(is_array($i) ? $i['src'] ?? '' : $i), 'caption' => Text::clean(txt(is_array($i) ? $i['caption'] ?? '' : ''), 300)], array_slice((array) ($d['images'] ?? []), 0, 40)), static fn ($i) => $i['src'] !== ''))],
            'video' => ['url' => self::media($s('url', 1000)), 'poster' => self::pic($d['poster'] ?? ''), 'autoplay' => !empty($d['autoplay'])],
            'audio' => ['url' => self::media($s('url', 1000))],
            'iframe' => ['url' => Text::url($s('url', 1000), 1000)],
            'text' => ['title' => $s('title', 200), 'text' => $s('text', 4000, true)],
        };
        $style = in_array($h['style'] ?? '', ['area', 'marker', 'button', 'embed'], true) ? $h['style'] : 'area';
        if ($style === 'embed' && !in_array($type, ['video', 'image', 'iframe', 'audio'], true)) {
            $style = 'area';
        }
        return ['page' => max(1, min($pages, (int) ($h['page'] ?? 1))), 'type' => $type, 'style' => $style, 'x' => $f($h['x'] ?? 0), 'y' => $f($h['y'] ?? 0), 'w' => $f($h['w'] ?? 0.1), 'h' => $f($h['h'] ?? 0.1), 'label' => Text::clean(txt($h['label'] ?? ''), 200), 'color' => Text::color(txt($h['color'] ?? '')), 'animate' => (bool) ($h['animate'] ?? true), 'data' => $data];
    }

    /** Replaces every area of a flipbook with the given list. */
    public static function save(array $b, array $a, array $list): void
    {
        $list = array_slice($list, 0, 3000);
        $rich = false;
        $rows = [];
        foreach ($list as $h) {
            if (!is_array($h) || !($c = self::clean($h, max(1, $b['page_count'])))) {
                continue;
            }
            $rich = $rich || !in_array($c['type'], ['link', 'page'], true);
            $id = preg_match('/^[a-z0-9]{8,16}$/', txt($h['id'] ?? '')) ? $h['id'] : Crypto::id(12);
            $rows[isset($rows[$id]) ? Crypto::id(12) : $id] = $c;
        }
        if ($rich) {
            Accounts::need($a, 'interactive');
        }
        $db = App::db();
        $db->tx(function () use ($db, $b, $rows) {
            $auto = array_column($db->all('SELECT uid, auto FROM hotspots WHERE book_id=?', [$b['id']]), 'auto', 'uid');
            $db->delete('hotspots', 'book_id=?', [$b['id']]);
            foreach ($rows as $uid => $r) {
                $uid = txt($uid);
                if (!isset($auto[$uid]) && $db->val('SELECT 1 FROM hotspots WHERE uid=?', [$uid])) {
                    $uid = Crypto::id(12);
                }
                $db->insert('hotspots', ['uid' => $uid, 'book_id' => $b['id'], 'auto' => (int) ($auto[$uid] ?? 0), 'data' => jenc($r['data']), 'animate' => (int) $r['animate']] + $r);
            }
            $db->update('books', ['updated_at' => time()], 'id=?', [$b['id']]);
        });
    }
}
