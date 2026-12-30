<?php
declare(strict_types=1);

namespace Cut\Core;

final class Crypto
{
    private const ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';

    /** Random id without look-alike characters. */
    public static function id(int $len = 10): string
    {
        $s = '';
        for ($i = 0; $i < $len; $i++) {
            $s .= self::ALPHABET[random_int(0, strlen(self::ALPHABET) - 1)];
        }
        return $s;
    }

    /** The same short name for the same words, so a request that arrives twice makes one thing. */
    public static function idFor(string $s, int $len = 10): string
    {
        $raw = hash_hmac('sha256', $s, self::sub('id'), true);
        $o = '';
        for ($i = 0; $i < min($len, 32); $i++) {
            $o .= self::ALPHABET[ord($raw[$i]) % strlen(self::ALPHABET)];
        }
        return $o;
    }

    public static function token(int $bytes = 24): string
    {
        return rtrim(strtr(base64_encode(random_bytes($bytes)), '+/', '-_'), '=');
    }

    private static function sub(string $purpose): string
    {
        return hash_hkdf('sha256', App::key(), 32, $purpose);
    }

    public static function encrypt(string $plain): string
    {
        if ($plain === '') {
            return '';
        }
        $iv = random_bytes(12);
        $c = openssl_encrypt($plain, 'aes-256-gcm', self::sub('secrets'), OPENSSL_RAW_DATA, $iv, $tag);
        return 'v1.' . base64_encode($iv . $tag . $c);
    }

    public static function decrypt(string $blob): string
    {
        if (!str_starts_with($blob, 'v1.')) {
            return '';
        }
        $raw = (string) base64_decode(substr($blob, 3), true);
        if (strlen($raw) < 29) {
            return '';
        }
        $p = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', self::sub('secrets'), OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16));
        return $p === false ? '' : $p;
    }

    /** Short-lived signed value: data.expiry.signature */
    public static function sign(string $data, int $ttl): string
    {
        $exp = time() + $ttl;
        return rtrim(strtr(base64_encode($data), '+/', '-_'), '=') . '.' . $exp . '.' . substr(hash_hmac('sha256', $data . '|' . $exp, self::sub('signed')), 0, 40);
    }

    public static function verify(string $token): ?string
    {
        $p = explode('.', $token);
        if (count($p) !== 3 || (int) $p[1] < time()) {
            return null;
        }
        $data = (string) base64_decode(strtr($p[0], '-_', '+/'), true);
        return hash_equals(substr(hash_hmac('sha256', $data . '|' . $p[1], self::sub('signed')), 0, 40), $p[2]) ? $data : null;
    }

    public static function hash(string $s, string $purpose = 'hash'): string
    {
        return hash_hmac('sha256', $s, self::sub($purpose));
    }
}
