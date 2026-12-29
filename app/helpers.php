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

/** Black or white, whichever reads better on the given colour. */
function ink_on(string $hex): string
{
    if (sscanf($hex, '#%2x%2x%2x', $r, $g, $b) !== 3) {
        return '#ffffff';
    }
    $l = 0;
    foreach ([[$r, 0.2126], [$g, 0.7152], [$b, 0.0722]] as [$v, $w]) {
        $v /= 255;
        $l += $w * ($v <= 0.04045 ? $v / 12.92 : (($v + 0.055) / 1.055) ** 2.4);
    }
    return $l > 0.36 ? '#10201b' : '#ffffff';
}
