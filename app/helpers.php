<?php
declare(strict_types=1);

use Cut\Core\App;

function e(mixed $s): string
{
    return htmlspecialchars((string) $s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** URL of a static file, with its content hash so browsers can cache it for good. */
function asset(string $path): string
{
    static $hashes = null;
    if ($hashes === null) {
        $m = CUT_ROOT . '/public/assets/build/manifest.json';
        $hashes = is_file($m) ? json_decode((string) file_get_contents($m), true) : [];
    }
    if (str_starts_with($path, 'build/')) {
        return '/assets/' . $path . '?v=' . ($hashes[substr($path, 6)] ?? '0');
    }
    $f = CUT_ROOT . '/public/assets/' . $path;
    return '/assets/' . $path . '?v=' . (is_file($f) ? dechex((int) filemtime($f)) : '0');
}

function jenc(mixed $v): string
{
    return json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR);
}

/** Text from a request. Anything that is neither text nor a number counts as empty. */
function txt(mixed $v): string
{
    return is_scalar($v) ? (string) $v : '';
}

/** JSON that is safe inside a script element. */
function jhtml(mixed $v): string
{
    return json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR);
}

function jdec(?string $s, array $default = []): array
{
    if ($s === null || $s === '') {
        return $default;
    }
    $v = json_decode($s, true);
    return is_array($v) ? $v : $default;
}

function slugify(string $s, string $fallback = 'item'): string
{
    $s = trim($s);
    if (class_exists(\Transliterator::class)) {
        $t = \Transliterator::create('Any-Latin; Latin-ASCII; Lower()');
        $s = $t ? (string) $t->transliterate($s) : $s;
    }
    $s = strtolower($s);
    $s = preg_replace(['/[\'’`]/u', '/[^a-z0-9]+/'], ['', '-'], $s) ?? '';
    $s = trim(substr($s, 0, 70), '-');
    return $s !== '' ? $s : $fallback;
}

/** 123456 paise becomes ₹1,234.56 in Indian grouping; whole rupees drop the decimals. */
function money(int $minor, string $currency = 'INR', bool $always = false): string
{
    $neg = $minor < 0 ? '−' : '';
    $minor = abs($minor);
    $whole = intdiv($minor, 100);
    $dec = $minor % 100;
    $s = (string) $whole;
    if ($currency === 'INR' && strlen($s) > 3) {
        $s = preg_replace('/\B(?=(\d{2})+(?!\d))/', ',', substr($s, 0, -3)) . ',' . substr($s, -3);
    } elseif ($currency !== 'INR') {
        $s = number_format($whole);
    }
    $sym = ['INR' => '₹', 'USD' => '$', 'EUR' => '€', 'GBP' => '£', 'AED' => 'AED ', 'SGD' => 'S$', 'AUD' => 'A$'][$currency] ?? $currency . ' ';
    return $neg . $sym . $s . ($dec || $always ? sprintf('.%02d', $dec) : '');
}

function day_label(int $ts): string
{
    return (new DateTimeImmutable('@' . $ts))->setTimezone(new DateTimeZone(App::setting('timezone', 'Asia/Kolkata')))->format('j M Y');
}

/** Inline icon from resources/shared/icons.js names, for server-rendered pages. */
function icon(string $name): string
{
    static $cache = [];
    if (!isset($cache[$name])) {
        $f = CUT_ROOT . '/public/assets/icons/' . basename($name) . '.svg';
        $cache[$name] = is_file($f) ? (string) file_get_contents($f) : '';
    }
    return $cache[$name];
}

/** Relative luminance of a colour, 0 to 1. */
function luminance(string $hex): float
{
    if (sscanf($hex, '#%2x%2x%2x', $r, $g, $b) !== 3) {
        return 0;
    }
    $l = 0;
    foreach ([[$r, 0.2126], [$g, 0.7152], [$b, 0.0722]] as [$v, $w]) {
        $v /= 255;
        $l += $w * ($v <= 0.04045 ? $v / 12.92 : (($v + 0.055) / 1.055) ** 2.4);
    }
    return $l;
}

/** Text colour for a button or panel in the given colour, whichever reads better. */
function ink_on(string $hex): string
{
    return luminance($hex) > 0.2 ? '#10201b' : '#ffffff';
}

/** Text colour for the mat: the brand's own colour when it is readable there, else dark or white. */
function mat_ink(string $mat, string $accent = ''): string
{
    [$a, $b] = [luminance($mat), luminance($accent)];
    return $accent !== '' && (max($a, $b) + 0.05) / (min($a, $b) + 0.05) >= 4.5 ? $accent : ink_on($mat);
}

/** Lets a row of covers grow until it fills the line: how many there are and their widths added up, in mm. */
function row_size(array $cards): string
{
    $w = array_sum(array_map(static fn ($c) => $c['trim'][0] ?? 210, $cards));
    return '--n:' . count($cards) . ';--sum:' . max(1, round($w));
}

/** A loop drawn by hand around a spot of a page, and the part of the page to show with it. Same units as the notes of the reader: 1000 across the page. */
function pen_loop(array $h, float $ratio): array
{
    $high = 1000 / $ratio;
    [$x, $y, $rx, $ry] = [($h['x'] + $h['w'] / 2) * 1000, ($h['y'] + $h['h'] / 2) * $high, max(60, $h['w'] * 590), max(60, $h['h'] * $high * 0.59)];
    $p = [];
    for ($i = 0; $i <= 20; $i++) {
        $a = deg2rad(-118 + $i * 20.5);
        $k = 0.96 + 0.006 * $i + 0.025 * sin(2.2 * $a);
        $p[] = [$x + $rx * $k * cos($a), $y + $ry * $k * sin($a)];
    }
    $d = sprintf('M%.1F %.1F', ...$p[0]);
    for ($i = 1; $i < 20; $i++) {
        $d .= sprintf('Q%.1F %.1F %.1F %.1F', $p[$i][0], $p[$i][1], ($p[$i][0] + $p[$i + 1][0]) / 2, ($p[$i][1] + $p[$i + 1][1]) / 2);
    }
    $zoom = max(1, 0.7 * $ratio, min(2.4, 170 / $rx));
    return ['path' => $d . sprintf('L%.1F %.1F', ...$p[20]), 'high' => round($high, 1), 'style' => sprintf('--z:%.3F;--x:%.4F;--y:%.4F;--r:%.4F', $zoom, $x / 1000, $y / $high, $ratio)];
}
