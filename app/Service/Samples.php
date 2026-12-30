<?php
declare(strict_types=1);

namespace Cut\Service;

use Cut\Core\{App, Crypto};

/** Three made-up brands with finished catalogues. They can be removed with one click under System. */
final class Samples
{
    private static function dir(): string
    {
        return CUT_ROOT . '/resources/samples';
    }

    public static function available(): bool
    {
        return is_file(self::dir() . '/samples.json');
    }

    public static function add(): void
    {
        if (!self::available()) {
            return;
        }
        $db = App::db();
        $plans = Billing::plans();
        $plan = array_values(array_filter($plans, static fn ($p) => in_array('unbranded', $p['features'], true)))[0] ?? $plans[0] ?? null;
        foreach (array_reverse(jdec((string) file_get_contents(self::dir() . '/samples.json'))) as $s) { // The newest comes first
            if (!$plan || $db->val('SELECT 1 FROM accounts WHERE sample=1 AND name=?', [$s['brand']['name']])) {
                continue;
            }
            $a = Accounts::create(['name' => $s['brand']['name'], 'handle' => '', 'sample' => 1, 'brand' => $s['brand'] + ['listed' => true], 'note' => 'Sample customer. Remove it under System when you no longer need it.']);
            Billing::giveFree($a, $plan);
            $a = Accounts::byUid($a['uid']);
            if (!empty($s['logo'])) {
                $logo = self::dir() . '/' . $s['dir'] . '/' . $s['logo'];
                $tmp = App::dataDir('tmp') . '/' . Crypto::id(8);
                copy($logo, $tmp);
                $up = Media::storeAsset($a, $tmp, 'Logo');
                @unlink($tmp);
                $a = Accounts::update($a, ['brand' => ['logo' => $up['url']]]);
            }
            self::book($a, $s);
        }
    }

    private static function book(array $a, array $s): void
    {
        $dir = self::dir() . '/' . $s['dir'];
        $b = Books::create($a, ['title' => $s['title'], 'settings' => $s['settings'], 'sample' => 1, 'source' => $s['dir'] . '.pdf']);
        $files = [];
        foreach ($s['pages'] as $i => $p) {
            $file = Crypto::id(9);
            $size = ['bytes' => 0];
            foreach (['s', 'm', 'l'] as $z) {
                $src = sprintf('%s/%02d_%s.webp', $dir, $i + 1, $z);
                if (!is_file($src)) {
                    continue;
                }
                copy($src, Media::dir($b['token']) . "/{$file}_$z.webp");
                $d = getimagesize($src);
                $size += [$z . 'w' => $d[0], $z . 'h' => $d[1]];
                $size['bytes'] += filesize($src);
            }
            Books::keepPage($b, $file, 'webp', $size, $p);
            $files[] = $file;
        }
        if (is_file("$dir/source.pdf")) {
            copy("$dir/source.pdf", App::dataDir('flipbooks/' . $b['uid']) . '/source.pdf.new');
        }
        $b = Books::arrange($b, $a, ['files' => $files, 'outline' => $s['outline'], 'trim' => $s['trim'], 'tint' => $s['tint'], 'source' => $s['dir'] . '.pdf', 'source_ready' => true]);
        Hotspots::save($b, $a, $s['hotspots'] ?? []);
        Books::update($b, $a, ['intro' => $s['intro'], 'status' => 'live']);
    }

    public static function remove(): void
    {
        foreach (App::db()->all('SELECT * FROM accounts WHERE sample=1') as $a) {
            Accounts::remove(Accounts::hydrate($a));
        }
        foreach (App::db()->all('SELECT * FROM books WHERE sample=1') as $b) {
            Books::remove($b);
        }
    }
}
