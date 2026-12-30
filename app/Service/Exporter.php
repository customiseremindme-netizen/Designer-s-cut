<?php
declare(strict_types=1);

namespace Cut\Service;

use Cut\Core\App;

/** One HTML file that holds the whole flipbook, for tablets, stands and places without internet. */
final class Exporter
{
    private const MIME = ['webp' => 'image/webp', 'jpg' => 'image/jpeg', 'png' => 'image/png', 'gif' => 'image/gif', 'woff2' => 'font/woff2', 'mp3' => 'audio/mpeg', 'm4a' => 'audio/mp4', 'mp4' => 'video/mp4', 'webm' => 'video/webm'];
    /** Larger films stay online and need a connection. */
    private const LARGEST = 62914560;

    public static function send(array $b, array $a): never
    {
        $c = Books::config($b, $a, ['track' => false]);
        unset($c['api'], $c['download'], $c['gate'], $c['track']);
        $c['settings']['deepLink'] = false;
        $c['settings']['enquiry']['form'] = false;
        $c['settings']['notes']['mode'] = $c['settings']['notes']['mode'] === 'off' ? 'off' : 'private';
        $text = Media::dir($b['token']) . '/text-' . $b['text_rev'] . '.json';
        $c['text'] = is_file($text) ? jdec((string) file_get_contents($text)) : null;
        foreach ($c['book']['pages'] as &$p) {
            unset($p['s']); // The normal size doubles as the preview.
            $p['s'] = $p['m'];
        }
        unset($p);
        $build = CUT_ROOT . '/public/assets/build';
        header('Content-Type: text/html; charset=utf-8');
        header('Content-Disposition: attachment; filename="' . slugify($b['title'], 'catalogue') . '.html"');
        header('Cache-Control: private, no-store');
        while (ob_get_level()) {
            ob_end_clean();
        }
        echo '<!doctype html><html lang="' . e($b['lang']) . '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>' . e($b['title']) . '</title><style>';
        self::inline((string) file_get_contents("$build/viewer.css"), '#(?<=url\()["\']?(/assets/[\w/.\-]+)["\']?(?=\))#');
        echo '</style></head><body><div id="flipbook"></div><script type="application/json" id="flip-data">';
        self::inline(jhtml($c), '#(?<=")(/media/[\w/.\-]+)(?=")#');
        echo '</script><script>';
        readfile("$build/viewer.js");
        echo '</script></body></html>';
        exit;
    }

    /** Prints $s with every matched file replaced by its contents. */
    private static function inline(string $s, string $find): void
    {
        $at = 0;
        preg_match_all($find, $s, $m, PREG_OFFSET_CAPTURE);
        foreach ($m[0] as $i => [$whole, $pos]) {
            $url = $m[1][$i][0];
            $f = str_starts_with($url, '/media/') ? App::dataDir('media') . '/' . substr($url, 7) : CUT_ROOT . '/public' . $url;
            $ext = pathinfo($f, PATHINFO_EXTENSION);
            echo substr($s, $at, $pos - $at);
            if (is_file($f) && isset(self::MIME[$ext]) && !str_contains($url, '..') && filesize($f) <= self::LARGEST) {
                echo 'data:' . self::MIME[$ext] . ';base64,';
                $h = fopen($f, 'rb');
                while (!feof($h)) {
                    echo base64_encode((string) fread($h, 57 * 4096));
                }
                fclose($h);
                flush();
            } else {
                echo str_starts_with($url, '/media/') ? App::url($url) : $whole;
            }
            $at = $pos + strlen($whole);
        }
        echo substr($s, $at);
    }
}
