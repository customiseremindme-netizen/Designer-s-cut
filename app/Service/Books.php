<?php
declare(strict_types=1);

namespace Cut\Service;

use Cut\Core\{App, Crypto, Defaults, HttpError, Request, Text};

/** Flipbooks: storing them, and turning them into what the viewer needs. */
final class Books
{
    public const GATE = ['enabled' => false, 'when' => 'page', 'page' => 4, 'fields' => [['key' => 'name', 'label' => '', 'type' => 'text', 'required' => true], ['key' => 'email', 'label' => '', 'type' => 'email', 'required' => true]], 'title' => '', 'text' => '', 'button' => '', 'consent' => '', 'skippable' => false];
    public const SEO = ['title' => '', 'description' => '', 'index' => true, 'ga4' => '', 'pixel' => ''];
    public const ACCESS = ['domains' => [], 'note' => '', 'by' => 'password', 'people' => []];

    public static function hydrate(array $b): array
    {
        if (is_array($b['settings'] ?? null)) {
            return $b;
        }
        foreach (['id', 'account_id', 'page_count', 'text_rev', 'cover_rev', 'source_size', 'bytes', 'listed', 'position', 'views', 'created_at', 'updated_at'] as $k) {
            $b[$k] = (int) $b[$k];
        }
        foreach (['publish_at', 'expires_at'] as $k) {
            $b[$k] = $b[$k] !== null ? (int) $b[$k] : null;
        }
        $b['ratio'] = (float) $b['ratio'];
        $b['settings'] = self::viewer(jdec($b['settings']));
        $b['gate'] = array_merge(self::GATE, jdec($b['gate']));
        $b['outline'] = jdec($b['outline']);
        $b['seo'] = array_merge(self::SEO, jdec($b['seo']));
        $b['access'] = array_merge(self::ACCESS, jdec($b['access']));
        return $b;
    }

    public static function byUid(string $uid, ?int $account = null): array
    {
        $b = App::db()->one('SELECT * FROM books WHERE uid=?' . ($account ? ' AND account_id=?' : ''), $account ? [$uid, $account] : [$uid]);
        return $b ? self::hydrate($b) : throw new HttpError(404, 'That flipbook does not exist');
    }

    public static function bySlug(int $account, string $slug): ?array
    {
        $db = App::db();
        $b = $db->one('SELECT * FROM books WHERE account_id=? AND slug=?', [$account, $slug]) ?? $db->one('SELECT b.* FROM books b JOIN slugs s ON s.book_id=b.id WHERE s.account_id=? AND s.slug=?', [$account, $slug]);
        return $b ? self::hydrate($b) : null;
    }

    public static function url(array $b, array $a): string
    {
        return Accounts::url($a, $b['slug']);
    }

    /** live | draft | scheduled | expired */
    public static function phase(array $b): string
    {
        if ($b['status'] !== 'live') {
            return 'draft';
        }
        $now = time();
        if ($b['publish_at'] !== null && (int) $b['publish_at'] > $now) {
            return 'scheduled';
        }
        return $b['expires_at'] !== null && (int) $b['expires_at'] <= $now ? 'expired' : 'live';
    }

    public static function thumb(array $b, string $size = 's'): ?string
    {
        static $first = [];
        if (!(int) $b['page_count']) {
            return null;
        }
        $p = $first[$b['id']] ??= App::db()->one('SELECT file, ext, mw FROM pages WHERE book_id=? AND n=1', [(int) $b['id']]) ?? [];
        return $p ? "/media/{$b['token']}/{$p['file']}_$size.{$p['ext']}" : null;
    }

    // ---------------------------------------------------------------- settings

    /** Keeps known keys with allowed values only. */
    public static function viewer(array $in, ?array $base = null): array
    {
        $base ??= Defaults::VIEWER;
        $walk = static function (array $def, array $in, string $at) use (&$walk): array {
            $o = [];
            foreach ($def as $k => $d) {
                $v = $in[$k] ?? null;
                $key = $at . $k;
                if (is_array($d)) {
                    $o[$k] = $walk($d, is_array($v) ? $v : [], $key . '.');
                } elseif ($v === null || !is_scalar($v)) {
                    $o[$k] = $d;
                } elseif (is_bool($d)) {
                    $o[$k] = (bool) $v;
                } elseif (isset(Defaults::CHOICES[$key])) {
                    $o[$k] = in_array($v, Defaults::CHOICES[$key], true) ? $v : $d;
                } elseif (isset(Defaults::RANGES[$key])) {
                    [$lo, $hi] = Defaults::RANGES[$key];
                    $n = max($lo, min($hi, (float) $v));
                    $o[$k] = floor($n) === $n ? (int) $n : round($n, 3);
                } elseif (in_array($k, ['color', 'color2', 'accent'], true)) {
                    $o[$k] = Text::color(txt($v), txt($d));
                } elseif ($k === 'src') {
                    $o[$k] = preg_match('#^/media/a/[\w/.\-]+\.(mp3|m4a)$#', txt($v)) ? txt($v) : '';
                } elseif ($k === 'image') {
                    $o[$k] = preg_match('#^(/media/[\w/.\-]+|/assets/[\w/.\-]+)$#', txt($v)) ? txt($v) : '';
                } else {
                    $o[$k] = Text::clean(txt($v), 200);
                }
            }
            return $o;
        };
        return $walk($base, $in, '');
    }

    /** Only what differs from the defaults is worth storing. */
    private static function diff(array $v, array $d): array
    {
        $o = [];
        foreach ($v as $k => $x) {
            if (is_array($x)) {
                if ($s = self::diff($x, $d[$k] ?? [])) {
                    $o[$k] = $s;
                }
            } elseif (!array_key_exists($k, $d) || $x !== $d[$k]) {
                $o[$k] = $x;
            }
        }
        return $o;
    }

    public static function cleanGate(array $in): array
    {
        $o = self::GATE;
        $o['enabled'] = !empty($in['enabled']);
        $o['when'] = in_array($in['when'] ?? '', ['start', 'page', 'download'], true) ? $in['when'] : 'page';
        $o['page'] = max(2, min(5000, (int) ($in['page'] ?? 4)));
        $o['skippable'] = !empty($in['skippable']);
        foreach (['title' => 120, 'text' => 400, 'button' => 40, 'consent' => 300] as $k => $max) {
            $o[$k] = Text::clean(txt($in[$k] ?? ''), $max);
        }
        $fields = [];
        foreach (array_slice((array) ($in['fields'] ?? []), 0, 8) as $f) {
            $label = Text::clean(txt($f['label'] ?? ''), 80);
            $key = preg_replace('/[^a-z0-9_]/', '', strtolower(txt($f['key'] ?? ''))) ?: 'f' . (count($fields) + 1);
            $type = in_array($f['type'] ?? '', ['text', 'email', 'tel', 'textarea', 'select', 'number'], true) ? $f['type'] : 'text';
            $row = ['key' => substr($key, 0, 24), 'label' => $label, 'type' => $type, 'required' => !empty($f['required'])];
            if ($type === 'select') {
                $row['options'] = array_values(array_filter(array_map(static fn ($x) => Text::clean(txt($x), 80), array_slice((array) ($f['options'] ?? []), 0, 30))));
            }
            $fields[$row['key']] ??= $row;
        }
        $o['fields'] = array_values($fields) ?: self::GATE['fields'];
        return $o;
    }

    public static function cleanOutline(array $in, int $pages): array
    {
        $o = [];
        foreach (array_slice($in, 0, 400) as $x) {
            $t = Text::clean(txt($x['title'] ?? ''), 160);
            if ($t !== '') {
                $o[] = ['title' => $t, 'page' => max(1, min(max(1, $pages), (int) ($x['page'] ?? 1))), 'level' => max(0, min(3, (int) ($x['level'] ?? 0)))];
            }
        }
        return $o;
    }

    public static function cleanSlug(string $s, int $account, int $self = 0): string
    {
        $s = slugify($s, '');
        if ($s === '') {
            throw new HttpError(422, 'Use letters and numbers for the link', ['field' => 'slug']);
        }
        if (in_array($s, ['shelf', ...Defaults::RESERVED], true)) {
            throw new HttpError(422, 'That link is reserved', ['field' => 'slug']);
        }
        if (App::db()->val('SELECT 1 FROM books WHERE account_id=? AND slug=? AND id<>?', [$account, $s, $self])) {
            throw new HttpError(422, 'Another flipbook uses that link', ['field' => 'slug']);
        }
        return $s;
    }

    private static function freeSlug(string $title, int $account): string
    {
        $base = substr(slugify($title, 'catalogue'), 0, 60);
        for ($i = 1; $i < 60; $i++) {
            $t = $base . ($i > 1 ? '-' . ($i < 40 ? $i : Crypto::id(5)) : '');
            try {
                return self::cleanSlug($t, $account);
            } catch (HttpError) {
                continue;
            }
        }
        return Crypto::id(10);
    }

    // ---------------------------------------------------------------- create and change

    public static function create(array $a, array $d): array
    {
        // With a key the same request twice, after a lost connection, makes one flipbook.
        $key = txt($d['key'] ?? '');
        $uid = preg_match('/^[a-z0-9]{12,40}$/', $key) ? Crypto::idFor("book:{$a['uid']}:$key") : Crypto::id(10);
        if ($key !== '' && App::db()->val('SELECT 1 FROM books WHERE uid=? AND account_id=?', [$uid, $a['id']])) {
            return self::byUid($uid);
        }
        Accounts::room($a, 'books');
        $title = Text::clean(txt($d['title'] ?? ''), 200) ?: 'Untitled catalogue';
        $set = self::viewer(array_replace_recursive((array) App::setting('viewer', []), (array) ($d['settings'] ?? [])));
        if (empty($d['settings']['background']) && !App::setting('viewer')) {
            $set['background']['color'] = $a['brand']['tint'];
        }
        $now = time();
        App::db()->insert('books', ['uid' => $uid, 'account_id' => $a['id'], 'slug' => ($d['slug'] ?? '') !== '' ? self::cleanSlug(txt($d['slug']), $a['id']) : self::freeSlug($title, $a['id']), 'title' => $title, 'intro' => '', 'status' => 'draft', 'settings' => jenc(self::diff($set, Defaults::VIEWER)), 'gate' => '{}', 'outline' => '[]', 'seo' => '{}', 'access' => '{}', 'token' => Crypto::id(22), 'source_name' => Text::clean(txt($d['source'] ?? ''), 200), 'sample' => (int) ($d['sample'] ?? 0), 'created_by' => $d['user'] ?? null, 'created_at' => $now, 'updated_at' => $now]);
        return self::byUid($uid);
    }

    public static function update(array $b, array $a, array $in): array
    {
        $db = App::db();
        $set = [];
        $rotate = false;
        if (isset($in['title'])) {
            $set['title'] = Text::clean(txt($in['title']), 200) ?: throw new HttpError(422, 'Give the flipbook a title', ['field' => 'title']);
        }
        if (isset($in['intro'])) {
            $set['intro'] = Text::clean(txt($in['intro']), 2000, true);
        }
        if (isset($in['slug']) && $in['slug'] !== $b['slug']) {
            $set['slug'] = self::cleanSlug(txt($in['slug']), $a['id'], $b['id']);
            $db->delete('slugs', 'account_id=? AND slug=?', [$a['id'], $set['slug']]);
            $db->upsert('slugs', ['account_id' => $a['id'], 'slug' => $b['slug']], ['book_id' => $b['id']]);
        }
        if (isset($in['lang'])) {
            $set['lang'] = isset(self::languages()[txt($in['lang'])]) ? txt($in['lang']) : 'en';
        }
        if (isset($in['settings'])) {
            $set['settings'] = jenc(self::diff(self::viewer((array) $in['settings']), Defaults::VIEWER));
        }
        if (isset($in['outline'])) {
            $set['outline'] = jenc(self::cleanOutline((array) $in['outline'], $b['page_count']));
        }
        if (isset($in['gate'])) {
            $g = self::cleanGate((array) $in['gate']);
            if ($g['enabled']) {
                Accounts::need($a, 'leads');
            }
            $set['gate'] = jenc($g);
        }
        if (isset($in['seo'])) {
            $s = array_merge($b['seo'], array_intersect_key((array) $in['seo'], self::SEO));
            $clean = ['title' => Text::clean(txt($s['title']), 120), 'description' => Text::clean(txt($s['description']), 300), 'index' => (bool) $s['index']];
            if ($s['ga4'] !== '' || $s['pixel'] !== '') {
                Accounts::need($a, 'seo');
            }
            $ids = Accounts::cleanBrand(['ga4' => $s['ga4'], 'pixel' => $s['pixel']], []);
            $set['seo'] = jenc($clean + ['ga4' => $ids['ga4'], 'pixel' => $ids['pixel']]);
        }
        if (isset($in['access'])) {
            $d = array_values(array_unique(array_filter(array_map(static fn ($x) => Text::host(txt($x)), array_slice((array) ($in['access']['domains'] ?? []), 0, 30)))));
            $people = self::cleanPeople((array) ($in['access']['people'] ?? $b['access']['people']));
            $by = ($in['access']['by'] ?? $b['access']['by']) === 'email' ? 'email' : 'password';
            $set['access'] = jenc(['domains' => $d, 'note' => Text::clean(txt($in['access']['note'] ?? ''), 200), 'by' => $by, 'people' => $people]);
            if ($b['visibility'] === 'password') {
                if ($by === 'password' && $b['password'] === '' && ($in['password'] ?? '') === '' && ($in['visibility'] ?? 'password') === 'password') {
                    throw new HttpError(422, 'Choose a password for readers', ['field' => 'password']);
                }
                // Whoever is no longer invited also loses the page images.
                $rotate = $by !== $b['access']['by'] || ($by === 'email' && array_diff($b['access']['people'], $people));
            }
            $b['access'] = ['by' => $by, 'people' => $people] + $b['access'];
        }
        if (isset($in['visibility']) && in_array($in['visibility'], ['public', 'unlisted', 'password'], true)) {
            if ($in['visibility'] === 'password') {
                Accounts::need($a, 'password');
                if ($b['access']['by'] !== 'email' && ($in['password'] ?? '') === '' && $b['password'] === '') {
                    throw new HttpError(422, 'Choose a password for readers', ['field' => 'password']);
                }
            }
            $rotate = $rotate || $in['visibility'] !== $b['visibility'];
            $set['visibility'] = $in['visibility'];
        }
        if (($in['password'] ?? '') !== '') {
            $set['password'] = password_hash(mb_substr(txt($in['password']), 0, 200), PASSWORD_DEFAULT);
            $rotate = true;
        }
        if (isset($in['hint'])) {
            $set['hint'] = Text::clean(txt($in['hint']), 200);
        }
        foreach (['publish_at', 'expires_at'] as $k) {
            if (array_key_exists($k, $in)) {
                $set[$k] = $in[$k] ? max(0, (int) $in[$k]) : null;
            }
        }
        if (isset($in['listed'])) {
            $set['listed'] = $in['listed'] ? 1 : 0;
        }
        if (isset($in['status']) && in_array($in['status'], ['live', 'draft'], true) && $in['status'] !== $b['status']) {
            if ($in['status'] === 'live') {
                if (!$b['page_count']) {
                    throw new HttpError(422, 'Add pages before publishing');
                }
                if (!Billing::open($a)) {
                    throw new HttpError(402, 'Choose a plan to publish');
                }
            } else {
                $rotate = true;
            }
            $set['status'] = $in['status'];
            Accounts::log($a['id'], $in['status'] === 'live' ? 'publish' : 'unpublish', $b['title'] . ($in['status'] === 'live' ? ' was published' : ' was taken offline'), '/admin/books/' . $b['uid']);
        }
        if ($set) {
            $db->update('books', $set + ['updated_at' => time()], 'id=?', [$b['id']]);
        }
        if ($rotate) {
            Media::rotate($b);
        }
        return self::byUid($b['uid']);
    }

    public static function duplicate(array $b, array $a, ?int $user): array
    {
        Accounts::room($a, 'books');
        Accounts::room($a, 'storage', (int) ceil($b['bytes'] / 1048576));
        $n = self::create($a, ['title' => mb_substr($b['title'], 0, 190) . ' copy', 'user' => $user, 'source' => $b['source_name']]);
        $db = App::db();
        $keep = ['intro', 'visibility', 'password', 'hint', 'page_count', 'trim_w', 'trim_h', 'lang', 'text_rev', 'tint', 'source_size', 'bytes'];
        $row = $db->one('SELECT * FROM books WHERE id=?', [$b['id']]);
        $db->update('books', array_intersect_key($row, array_flip([...$keep, 'ratio', 'settings', 'gate', 'outline', 'seo', 'access'])), 'id=?', [$n['id']]);
        self::copyTree(Media::dir($b['token']), Media::dir($n['token']));
        self::copyTree(App::dataDir('flipbooks/' . $b['uid']), App::dataDir('flipbooks/' . $n['uid']));
        foreach ($db->all('SELECT * FROM pages WHERE book_id=?', [$b['id']]) as $p) {
            $db->insert('pages', ['book_id' => $n['id']] + $p);
        }
        foreach ($db->all('SELECT * FROM hotspots WHERE book_id=?', [$b['id']]) as $h) {
            unset($h['id']);
            $db->insert('hotspots', ['book_id' => $n['id'], 'uid' => Crypto::id(12)] + $h);
        }
        return self::byUid($n['uid']);
    }

    private static function copyTree(string $from, string $to): void
    {
        if (!is_dir($from)) {
            return;
        }
        @mkdir($to, 0750, true);
        foreach (scandir($from) ?: [] as $f) {
            if ($f !== '.' && $f !== '..') {
                is_dir("$from/$f") ? self::copyTree("$from/$f", "$to/$f") : copy("$from/$f", "$to/$f");
            }
        }
    }

    public static function remove(array $b): void
    {
        self::removeFiles($b);
        App::db()->delete('books', 'id=?', [(int) $b['id']]);
    }

    public static function removeFiles(array $b): void
    {
        Media::removeTree(App::dataDir('media') . '/' . $b['token']);
        Media::removeTree(CUT_ROOT . '/public/media/' . $b['token']);
        Media::removeTree(App::dataDir('flipbooks') . '/' . $b['uid']);
    }

    // ---------------------------------------------------------------- pages

    /** Stores one converted page. It joins the flipbook when arrange() lists it. */
    public static function storePage(array $b, array $a, array $meta): array
    {
        $file = Crypto::id(9);
        $dir = Media::dir($b['token']);
        if (count(glob(App::dataDir('flipbooks/' . $b['uid'] . '/pages') . '/*.json', GLOB_NOSORT) ?: []) > 2 * max($b['page_count'], Accounts::limit($a, 'pages') ?? 3000) + 200) {
            throw new HttpError(429, 'Too many unfinished uploads. Try again tomorrow');
        }
        $out = ['bytes' => 0];
        $ext = null;
        foreach (['m', 's', 'l'] as $size) {
            $tmp = Media::upload($size, $size === 'm');
            if (!$tmp) {
                continue;
            }
            [$x, $w, $h] = Media::check($tmp);
            $ext ??= $x;
            if ($x !== $ext) {
                throw new HttpError(422, 'The page sizes do not match');
            }
            $out += [$size . 'w' => $w, $size . 'h' => $h];
            $out['bytes'] += (int) filesize($tmp);
            if (!move_uploaded_file($tmp, "$dir/{$file}_$size.$ext")) {
                throw new HttpError(503, 'The page could not be saved');
            }
            chmod("$dir/{$file}_$size.$ext", 0644);
        }
        return self::keepPage($b, $file, (string) $ext, $out, $meta);
    }

    /** Shared by uploads and the sample catalogues. */
    public static function keepPage(array $b, string $file, string $ext, array $size, array $meta): array
    {
        $text = [];
        foreach (array_slice((array) ($meta['text'] ?? []), 0, 4000) as $t) {
            if (is_array($t) && isset($t[4]) && ($s = Text::clean(txt($t[0]), 400)) !== '') {
                $text[] = [$s, round((float) $t[1], 4), round((float) $t[2], 4), round((float) $t[3], 4), round((float) $t[4], 4)];
            }
        }
        $links = [];
        foreach (array_slice((array) ($meta['links'] ?? []), 0, 200) as $l) {
            if (is_array($l) && isset($l['w'], $l['h'])) {
                $links[] = $l;
            }
        }
        $row = ['file' => $file, 'ext' => $ext, 'mw' => $size['mw'], 'mh' => $size['mh'], 'lw' => $size['lw'] ?? 0, 'bytes' => $size['bytes'], 'text' => $text, 'links' => $links];
        file_put_contents(App::dataDir('flipbooks/' . $b['uid'] . '/pages') . "/$file.json", jenc($row));
        return ['file' => $file];
    }

    /** Pages that were uploaded but never became part of the flipbook, for example because the window was closed. */
    public static function sweep(string $uid): void
    {
        $b = App::db()->one('SELECT id, token FROM books WHERE uid=?', [$uid]);
        $keep = $b ? array_flip(array_column(App::db()->all('SELECT file FROM pages WHERE book_id=?', [(int) $b['id']]), 'file')) : [];
        foreach ($b ? glob(App::dataDir('flipbooks') . "/$uid/pages/*.json", GLOB_NOSORT) ?: [] : [] as $j) {
            $f = basename($j, '.json');
            if (!isset($keep[$f]) && filemtime($j) < time() - 86400) {
                foreach (glob(Media::dir($b['token']) . "/{$f}_*", GLOB_NOSORT) ?: [] as $x) {
                    Media::drop($b['token'] . '/' . basename($x));
                }
                @unlink($j);
            }
        }
    }

    /**
     * Sets the pages, in order. New files come from storePage(). Pages that are no longer listed are deleted.
     * $d: files, and for a fresh PDF also outline, ratio, trim, source, source_size, tint
     */
    public static function arrange(array $b, array $a, array $d): array
    {
        $db = App::db();
        $files = array_values(array_unique(array_filter((array) ($d['files'] ?? []), static fn ($f) => is_string($f) && preg_match('/^[a-z0-9]{6,20}$/', $f))));
        if (!$files) {
            throw new HttpError(422, 'A flipbook needs at least one page');
        }
        $max = Accounts::limit($a, 'pages');
        if ($max !== null && count($files) > $max) {
            throw new HttpError(402, $max ? "This plan allows $max pages in one flipbook. This one has " . count($files) : 'Choose a plan to add pages', ['limit' => 'pages']);
        }
        $dir = App::dataDir('flipbooks/' . $b['uid'] . '/pages');
        $old = array_column($db->all('SELECT * FROM pages WHERE book_id=? ORDER BY n', [$b['id']]), null, 'file');
        $rows = [];
        $texts = [];
        $links = [];
        $bytes = 0;
        foreach ($files as $i => $f) {
            $j = is_file("$dir/$f.json") ? jdec((string) file_get_contents("$dir/$f.json")) : null;
            if (!$j) {
                throw new HttpError(422, 'Page ' . ($i + 1) . ' is missing. Upload it again');
            }
            $body = implode(' ', array_column($j['text'], 0));
            $rows[] = ['book_id' => $b['id'], 'n' => $i + 1, 'file' => $f, 'ext' => $j['ext'], 'mw' => $j['mw'], 'mh' => $j['mh'], 'lw' => $j['lw'], 'bytes' => $j['bytes'], 'body' => mb_substr($body, 0, 60000)];
            $bytes += (int) $j['bytes'];
            if ($j['text']) {
                $texts[] = ['n' => $i + 1, 't' => $j['text']];
            }
            if (!isset($old[$f])) {
                foreach ($j['links'] as $l) {
                    $links[] = ['page' => $i + 1] + $l;
                }
            }
        }
        $src = App::dataDir('flipbooks/' . $b['uid']) . '/source.pdf';
        $more = $bytes - array_sum(array_map('intval', array_column($old, 'bytes'))) + (!empty($d['source_ready']) && is_file("$src.new") ? (int) filesize("$src.new") - $b['source_size'] : 0);
        if ($more > 0) {
            Accounts::room($a, 'storage', (int) ceil($more / 1048576));
        }
        $fresh = !array_intersect($files, array_keys($old));
        $moved = [];
        foreach ($files as $i => $f) {
            if (isset($old[$f])) {
                $moved[(int) $old[$f]['n']] = $i + 1;
            }
        }
        $db->tx(function () use ($db, $b, $d, $rows, $links, $bytes, $fresh, $moved, $files, $texts) {
            $db->delete('pages', 'book_id=?', [$b['id']]);
            foreach ($rows as $r) {
                $db->insert('pages', $r);
            }
            // Areas you placed stay on their page; links found in the old file go with it.
            foreach ($db->all('SELECT id, page, auto FROM hotspots WHERE book_id=?', [$b['id']]) as $h) {
                $to = $fresh ? ((int) $h['auto'] || (int) $h['page'] > count($files) ? null : (int) $h['page']) : ($moved[(int) $h['page']] ?? null);
                $to === null ? $db->delete('hotspots', 'id=?', [(int) $h['id']]) : ($to !== (int) $h['page'] ? $db->update('hotspots', ['page' => $to], 'id=?', [(int) $h['id']]) : null);
            }
            foreach ($db->all('SELECT id, page FROM notes WHERE book_id=?', [$b['id']]) as $h) {
                $to = $fresh ? min((int) $h['page'], count($files)) : ($moved[(int) $h['page']] ?? null);
                $to === null ? $db->delete('notes', 'id=?', [(int) $h['id']]) : ($to !== (int) $h['page'] ? $db->update('notes', ['page' => $to], 'id=?', [(int) $h['id']]) : null);
            }
            foreach ($links as $l) {
                if ($h = Hotspots::clean($l + ['type' => isset($l['to']) ? 'page' : 'link', 'style' => 'area', 'animate' => false, 'data' => isset($l['to']) ? ['page' => $l['to']] : ['url' => $l['url'] ?? '']], count($files))) {
                    if ($h['type'] !== 'link' || $h['data']['url'] !== '') {
                        $db->insert('hotspots', ['uid' => Crypto::id(12), 'book_id' => $b['id'], 'auto' => 1, 'data' => jenc($h['data']), 'animate' => (int) $h['animate']] + $h);
                    }
                }
            }
            $set = ['page_count' => count($rows), 'ratio' => (string) round($rows[0]['mw'] / max(1, $rows[0]['mh']), 5), 'text_rev' => $b['text_rev'] + 1, 'cover_rev' => $b['cover_rev'] + 1, 'updated_at' => time()];
            if (isset($d['outline'])) {
                $set['outline'] = jenc(self::cleanOutline((array) $d['outline'], count($rows)));
            } elseif (!$fresh) {
                $o = [];
                foreach ($b['outline'] as $x) {
                    if ($to = $moved[$x['page']] ?? null) {
                        $o[] = ['page' => $to] + $x;
                    }
                }
                $set['outline'] = jenc($o);
            }
            if (!empty($d['trim']['w']) && !empty($d['trim']['h'])) {
                $set['trim_w'] = (string) round(max(1, min(5000, (float) $d['trim']['w'])), 1);
                $set['trim_h'] = (string) round(max(1, min(5000, (float) $d['trim']['h'])), 1);
            }
            if (isset($d['tint'])) {
                $set['tint'] = Text::color(txt($d['tint']));
            }
            if (isset($d['source'])) {
                $set['source_name'] = Text::clean(txt($d['source']), 200);
            }
            $db->update('books', $set, 'id=?', [$b['id']]);
        });
        $media = Media::dir($b['token']);
        $rev = $b['text_rev'] + 1;
        @unlink("$media/text-{$b['text_rev']}.json");
        if ($texts) {
            file_put_contents("$media/text-$rev.json", jenc($texts));
        }
        Media::drop($b['token'] . '/og.jpg');
        // Clear files that no page uses any more, but leave uploads that may still be in progress.
        $keep = array_flip($files);
        foreach (glob("$media/*_m.*") ?: [] as $p) {
            $f = substr(basename($p), 0, strpos(basename($p), '_'));
            if (!isset($keep[$f]) && (isset($old[$f]) || filemtime($p) < time() - 86400)) {
                foreach (glob("$media/{$f}_*") ?: [] as $x) {
                    Media::drop($b['token'] . '/' . basename($x));
                }
                @unlink("$dir/$f.json");
            }
        }
        if (!empty($d['source_ready']) && is_file("$src.new")) {
            rename("$src.new", $src);
        } elseif ($fresh && isset($d['source'])) {
            @unlink($src);
        }
        $size = is_file($src) ? (int) filesize($src) : 0;
        $db->update('books', ['source_size' => $size, 'bytes' => $bytes + $size], 'id=?', [$b['id']]);
        return self::byUid($b['uid']);
    }

    /** The original PDF arrives in pieces, so size limits on shared hosting do not matter. */
    public static function storeSource(array $b, array $a, int $index, int $total, int $at, string $chunk, bool $done = false): void
    {
        if ($index < 0 || $total < 1 || $total > 400 || $index >= $total) {
            throw new HttpError(400);
        }
        $pdf = App::dataDir('flipbooks/' . $b['uid']) . '/source.pdf';
        $f = $pdf . '.new';
        $last = $index === $total - 1;
        if ($index === 0 && !str_contains(substr($chunk, 0, 1024), '%PDF-')) {
            throw new HttpError(422, 'That file is not a PDF');
        }
        // The last piece once more, because the answer to it got lost: the file is already in its place.
        if ($last && $done && $index && !is_file($f) && is_file($pdf) && filesize($pdf) === $at + strlen($chunk) && filemtime($pdf) > time() - 900) {
            return;
        }
        $size = Media::piece($f, $at, $chunk, $last, 'That PDF');
        if (!$last) {
            return;
        }
        try {
            Accounts::room($a, 'storage', (int) ceil(($size - $b['source_size']) / 1048576));
        } catch (HttpError $e) {
            @unlink($f);
            throw $e;
        }
        if ($done) {
            rename($f, $pdf);
            App::db()->update('books', ['source_size' => $size, 'bytes' => max(0, $b['bytes'] - $b['source_size']) + $size], 'id=?', [$b['id']]);
        }
    }

    public static function source(array $b): ?string
    {
        $f = App::dataDir('flipbooks') . '/' . $b['uid'] . '/source.pdf';
        return is_file($f) ? $f : null;
    }

    // ---------------------------------------------------------------- for the viewer

    public static function languages(): array
    {
        static $l = null;
        if ($l === null) {
            $l = ['en' => 'English'];
            foreach (glob(CUT_ROOT . '/app/lang/viewer/*.json') ?: [] as $f) {
                $l[basename($f, '.json')] = txt(jdec((string) file_get_contents($f))['_name'] ?? basename($f, '.json'));
            }
        }
        return $l;
    }

    public static function strings(string $lang): ?array
    {
        $f = CUT_ROOT . '/app/lang/viewer/' . basename($lang) . '.json';
        if ($lang === 'en' || !is_file($f)) {
            return null;
        }
        return array_diff_key(jdec((string) file_get_contents($f)), ['_name' => 1]);
    }

    public static function brand(array $a, array $b): array
    {
        $br = $a['brand'];
        return ['name' => $a['name'], 'logo' => $br['logo'], 'url' => $br['website'], 'whatsapp' => $br['whatsapp'], 'email' => $br['email'] ?: '', 'accent' => $b['settings']['accent'] ?: $br['accent']];
    }

    /**
     * Everything the viewer needs, as one array.
     * $o: embedded, preview (editor), track, source
     */
    public static function config(array $b, array $a, array $o = []): array
    {
        $db = App::db();
        $base = '/media/' . $b['token'] . '/';
        $pages = [];
        foreach ($db->all('SELECT file, ext, mw, lw FROM pages WHERE book_id=? ORDER BY n', [$b['id']]) as $p) {
            $x = ['s' => $base . $p['file'] . '_s.' . $p['ext'], 'm' => $base . $p['file'] . '_m.' . $p['ext'], 'mw' => (int) $p['mw']];
            if ((int) $p['lw'] > (int) $p['mw']) {
                $x['l'] = $base . $p['file'] . '_l.' . $p['ext'];
            }
            $pages[] = $x;
        }
        $s = $b['settings'];
        $s['accent'] = $s['accent'] ?: $a['brand']['accent'];
        $rich = Accounts::has($a, 'interactive') || !empty($o['preview']);
        $s['notes']['mode'] = Notes::mode($b, $a);
        $url = self::url($b, $a);
        $canDownload = $s['controls']['download'] && Accounts::has($a, 'download') && self::source($b);
        $s['controls']['embed'] = $s['controls']['embed'] && Accounts::has($a, 'embed') && $b['visibility'] !== 'password';
        $leads = Accounts::has($a, 'leads');
        $s['enquiry']['whatsapp'] = $s['enquiry']['whatsapp'] && $a['brand']['whatsapp'] !== '';
        $s['enquiry']['form'] = $s['enquiry']['form'] && $leads;
        $c = [
            'book' => ['id' => $b['uid'], 'title' => $b['title'], 'pages' => $pages, 'ratio' => round($b['ratio'], 5), 'outline' => $b['outline'], 'hotspots' => $rich ? Hotspots::all($b['id']) : Hotspots::all($b['id'], true)] + ($b['trim_w'] ? ['trim' => ['w' => (float) $b['trim_w'], 'h' => (float) $b['trim_h']]] : []),
            'brand' => self::brand($a, $b), 'settings' => $s, 'lang' => $b['lang'],
            'text' => $db->val("SELECT 1 FROM pages WHERE book_id=? AND body<>'' LIMIT 1", [$b['id']]) ? $base . 'text-' . $b['text_rev'] . '.json' : null,
            'download' => $canDownload ? '/open/pdf/' . $b['uid'] . '?k=' . Crypto::sign('pdf:' . $b['uid'], 86400) : null,
            'links' => ['share' => $url, 'embed' => $url . '?embed=1'],
            'api' => ['lead' => '/open/lead'] + (in_array($s['notes']['mode'], ['studio', 'shared'], true) && empty($o['preview']) ? ['notes' => '/open/notes?k=' . Crypto::sign('notes:' . $b['uid'] . ':' . $b['token'], 86400 * 30)] : []),
        ];
        if ($st = self::strings($b['lang'])) {
            $c['strings'] = $st;
        }
        if ($b['gate']['enabled'] && $leads && empty($o['preview'])) {
            $c['gate'] = $b['gate'];
        }
        if (!Accounts::has($a, 'unbranded')) {
            $c['credit'] = ['text' => App::setting('credit_text') ?: 'Made with ' . App::name(), 'url' => App::url('/')];
        }
        if (!empty($o['embedded'])) {
            $c['embedded'] = true;
        }
        if (!empty($o['preview'])) {
            $c['preview'] = true;
        } elseif ($o['track'] ?? true) {
            $c['track'] = ['url' => '/open/track', 'id' => $b['uid'], 'key' => self::trackKey($b['uid']), 'source' => $o['source'] ?? 'link'];
        }
        return $c;
    }

    /** Addresses that may read: people@brand.com, or @brand.com for everyone there. */
    private static function cleanPeople(array $in): array
    {
        $o = [];
        foreach (array_slice($in, 0, 2000) as $x) {
            $x = strtolower(trim(txt($x)));
            $x = str_starts_with($x, '@') ? (preg_match('/^@[a-z0-9.\-]+\.[a-z]{2,24}$/', $x) ? $x : '') : Text::email($x);
            if ($x !== '') {
                $o[$x] = true;
            }
        }
        return array_map('strval', array_keys($o));
    }

    public static function invited(array $b, string $mail): bool
    {
        $mail = strtolower($mail);
        return $mail !== '' && (in_array($mail, $b['access']['people'], true) || in_array('@' . substr((string) strrchr($mail, '@'), 1), $b['access']['people'], true));
    }

    /** What a locked catalogue may show before the password. */
    public static function lockedConfig(array $b, array $a, array $o = []): array
    {
        return ['book' => ['id' => $b['uid'], 'title' => $b['title'], 'pages' => [], 'ratio' => $b['ratio']], 'brand' => self::brand($a, $b), 'settings' => ['accent' => $b['settings']['accent'] ?: $a['brand']['accent']] + $b['settings'], 'lang' => $b['lang'], 'strings' => self::strings($b['lang']), 'embedded' => !empty($o['embedded']), 'locked' => ['url' => '/open/unlock' . (!empty($o['embedded']) ? '?embed=1' : ''), 'hint' => $b['hint']] + ($b['access']['by'] === 'email' ? ['code' => '/open/code'] : [])];
    }

    public static function trackKey(string $uid): string
    {
        return substr(Crypto::hash($uid, 'track'), 0, 16);
    }

    /** Short form for lists in the admin panel and on public shelves. */
    public static function card(array $b, array $a): array
    {
        return ['uid' => $b['uid'], 'slug' => $b['slug'], 'title' => $b['title'], 'status' => self::phase($b), 'visibility' => $b['visibility'], 'pages' => (int) $b['page_count'], 'ratio' => (float) $b['ratio'], 'trim' => $b['trim_w'] ? [(float) $b['trim_w'], (float) $b['trim_h']] : null, 'thumb' => self::thumb($b), 'cover' => self::thumb($b, 'm'), 'tint' => $b['tint'], 'views' => (int) $b['views'], 'listed' => (bool) (int) $b['listed'], 'sample' => (bool) (int) $b['sample'], 'pdf' => (int) $b['source_size'] > 0, 'invited' => $b['visibility'] === 'password' && ((is_array($b['access']) ? $b['access'] : jdec((string) $b['access']))['by'] ?? '') === 'email', 'url' => self::url($b, $a), 'created_at' => (int) $b['created_at'], 'updated_at' => (int) $b['updated_at']];
    }

    /** Listed, live catalogues of one customer. */
    public static function shown(array $a): array
    {
        $now = time();
        return App::db()->all("SELECT * FROM books WHERE account_id=? AND status='live' AND visibility='public' AND listed=1 AND page_count>0 AND (publish_at IS NULL OR publish_at<=?) AND (expires_at IS NULL OR expires_at>?) ORDER BY position, created_at DESC, id DESC", [$a['id'], $now, $now]);
    }
}
