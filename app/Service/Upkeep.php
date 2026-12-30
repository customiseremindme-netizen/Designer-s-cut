<?php
declare(strict_types=1);

namespace Cut\Service;

use Cut\Core\{App, Request};

/** Housekeeping that runs after a page has been sent, at most once an hour. No cron job needed. */
final class Upkeep
{
    public static function maybe(): void
    {
        $f = App::dataDir('cache') . '/upkeep';
        if (is_file($f) && filemtime($f) > time() - 3600) {
            return;
        }
        touch($f);
        self::finish();
        ignore_user_abort(true);
        try {
            self::run();
        } catch (\Throwable $x) {
            App::log('Upkeep: ' . $x->getMessage());
        }
    }

    /** Close the connection so nobody waits. */
    public static function finish(): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_write_close();
        }
        if (function_exists('fastcgi_finish_request')) {
            fastcgi_finish_request();
        } elseif (function_exists('litespeed_finish_request')) {
            litespeed_finish_request();
        }
    }

    /** Work for after the answer has gone out, such as sending mail. */
    public static function later(callable $do): void
    {
        register_shutdown_function(static function () use ($do) {
            self::finish();
            ignore_user_abort(true);
            try {
                $do();
            } catch (\Throwable $x) {
                App::log('Later: ' . $x->getMessage());
            }
        });
    }

    public static function run(): void
    {
        $db = App::db();
        $now = time();
        $db->delete('tickets', 'expires_at<?', [$now]);
        $db->delete('throttle', 'resets_at<?', [$now]);
        $db->delete('activity', 'created_at<?', [$now - 86400 * 400]);
        foreach ([...(glob(App::dataDir('flipbooks') . '/*/source.pdf.new') ?: []), ...(glob(App::dataDir('cache') . '/stats-*.json') ?: [])] as $f) {
            if (filemtime($f) < $now - 86400) {
                @unlink($f);
            }
        }
        // Flipbooks that somebody worked on in the last days may have left-over pages.
        foreach (glob(App::dataDir('flipbooks') . '/*/pages', GLOB_NOSORT | GLOB_ONLYDIR) ?: [] as $d) {
            if (filemtime($d) > $now - 86400 * 3) {
                Books::sweep(basename(dirname($d)));
            }
        }
        // Reminders: a week before the end, a day before, and once it is over.
        foreach ($db->all("SELECT a.*, s.notified, s.period_end pe, s.status st FROM subscriptions s JOIN accounts a ON a.id=s.account_id WHERE a.status='active' AND s.provider<>'comp' AND s.period_end IS NOT NULL AND s.period_end<? AND s.period_end>?", [$now + 86400 * 7, $now - 86400 * 30]) as $r) {
            $a = Accounts::hydrate(array_diff_key($r, ['notified' => 1, 'pe' => 1, 'st' => 1]));
            $end = (int) $r['pe'];
            if ($end < $now && ($a['billing']['sub']['provider'] ?? '') === 'razorpay' && !$a['billing']['ending']) {
                try {
                    Razorpay::sync($a);
                    if ((int) $db->val('SELECT period_end FROM subscriptions WHERE account_id=?', [$a['id']]) > $now) {
                        continue;
                    }
                } catch (\Throwable) {
                    // Try again in an hour.
                }
            }
            if (!$a['billing']['plan'] || $a['billing']['state'] === 'free' || (($a['billing']['sub']['provider'] ?? '') === 'razorpay' && $end > $now)) {
                continue;
            }
            $stage = $end < $now ? 3 : ($end < $now + 86400 ? 2 : 1);
            if ($stage > (int) $r['notified']) {
                $db->update('subscriptions', ['notified' => $stage], 'account_id=?', [$a['id']]);
                Notices::ending($a, $r['st'] === 'trial', $end, $stage === 3);
            }
        }
    }
}
