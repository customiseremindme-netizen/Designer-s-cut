<?php
declare(strict_types=1);

namespace Cut\Core;

/** Cleaning and checking of user input. */
final class Text
{
    public static function clean(string $s, int $max = 500, bool $lines = false): string
    {
        $s = mb_check_encoding($s, 'UTF-8') ? $s : mb_convert_encoding($s, 'UTF-8', 'UTF-8');
        $s = preg_replace($lines ? '/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u' : '/[\x00-\x1F\x7F]+/u', $lines ? '' : ' ', str_replace("\r\n", "\n", $s)) ?? '';
        return trim(mb_substr($s, 0, $max));
    }

    public static function email(string $s): string
    {
        $s = strtolower(trim($s));
        return strlen($s) <= 190 && filter_var($s, FILTER_VALIDATE_EMAIL) ? $s : '';
    }

    public static function phone(string $s): string
    {
        $d = preg_replace('/[^\d+]/', '', $s) ?? '';
        return strlen(preg_replace('/\D/', '', $d) ?? '') >= 7 ? substr($d, 0, 20) : '';
    }

    /** Only web, mail and phone addresses are kept. */
    public static function url(string $s, int $max = 2000): string
    {
        $s = self::clean($s, $max);
        if ($s === '') {
            return '';
        }
        if (preg_match('#^(https?://|mailto:|tel:|/(?!/)|\#)#i', $s)) {
            return $s;
        }
        return preg_match('/^[a-z][a-z0-9+.\-]*:/i', $s) ? '' : 'https://' . ltrim($s, '/');
    }

    public static function color(string $s, string $default = ''): string
    {
        return preg_match('/^#[0-9a-f]{6}$/i', $s) ? strtolower($s) : $default;
    }

    public static function host(string $s): string
    {
        $s = strtolower(trim($s));
        $s = preg_replace(['#^[a-z]+://#', '#[/?\#].*$#', '#:\d+$#', '/^www\./'], '', $s) ?? '';
        return preg_match('/^(?=.{4,190}$)([a-z0-9]([a-z0-9\-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/', $s) ? $s : '';
    }
}
