<?php
declare(strict_types=1);

namespace Cut\Core;

/** Simple fixed-window limits, kept in the database so they work on shared hosting. */
final class Throttle
{
    public static function hit(string $what, int $max, int $seconds, ?string $who = null): void
    {
        $db = App::db();
        $key = substr(Crypto::hash($what . '|' . ($who ?? Request::ip()), 'throttle'), 0, 40);
        $now = time();
        $row = $db->one('SELECT hits, resets_at FROM throttle WHERE bucket=?', [$key]);
        if ($row && (int) $row['resets_at'] > $now) {
            if ((int) $row['hits'] >= $max) {
                // A limit can also be met by work that goes on after the answer.
                headers_sent() || header('Retry-After: ' . ((int) $row['resets_at'] - $now));
                throw new HttpError(429);
            }
            $db->q('UPDATE throttle SET hits=hits+1 WHERE bucket=?', [$key]);
            return;
        }
        $db->upsert('throttle', ['bucket' => $key], ['hits' => 1, 'resets_at' => $now + $seconds]);
        if (random_int(1, 200) === 1) {
            $db->delete('throttle', 'resets_at<?', [$now]);
        }
    }

    public static function clear(string $what, ?string $who = null): void
    {
        App::db()->delete('throttle', 'bucket=?', [substr(Crypto::hash($what . '|' . ($who ?? Request::ip()), 'throttle'), 0, 40)]);
    }
}
