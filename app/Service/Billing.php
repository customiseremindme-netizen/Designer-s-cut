<?php
declare(strict_types=1);

namespace Cut\Service;

use Cut\Core\{App, Crypto, Defaults, HttpError, Text};

/**
 * Plans, subscriptions and payments. Everything works with payments you record yourself
 * (UPI, bank transfer, cash); Razorpay adds automatic renewals when its keys are set.
 */
final class Billing
{
    public const METHODS = ['upi' => 'UPI', 'bank' => 'Bank transfer', 'cash' => 'Cash', 'card' => 'Card', 'cheque' => 'Cheque', 'razorpay' => 'Razorpay', 'other' => 'Other'];

    // ---------------------------------------------------------------- plans

    public static function plan(?int $id): ?array
    {
        static $c = [];
        if (!$id) {
            return null;
        }
        return $c[$id] ??= ($p = App::db()->one('SELECT * FROM plans WHERE id=?', [$id])) ? self::planOut($p) : null;
    }

    public static function planOut(array $p): array
    {
        $p['id'] = (int) $p['id'];
        foreach (['monthly', 'yearly', 'trial_days', 'highlight', 'visible', 'position'] as $k) {
            $p[$k] = (int) $p[$k];
        }
        $p['limits'] = jdec($p['limits']);
        $p['features'] = jdec($p['features']);
        $p['remote'] = jdec($p['remote']);
        return $p;
    }

    public static function plans(bool $visible = false): array
    {
        return array_map(self::planOut(...), App::db()->all('SELECT * FROM plans' . ($visible ? ' WHERE visible=1' : '') . ' ORDER BY position, id'));
    }

    public static function savePlan(?string $uid, array $d): array
    {
        $db = App::db();
        $name = Text::clean(txt($d['name'] ?? ''), 80) ?: throw new HttpError(422, 'Give the plan a name', ['field' => 'name']);
        $limits = [];
        foreach (['books', 'pages', 'storage', 'members'] as $k) {
            $v = $d['limits'][$k] ?? null;
            $limits[$k] = $v === null || $v === '' ? null : max(0, (int) $v);
        }
        $row = ['name' => $name, 'tagline' => Text::clean(txt($d['tagline'] ?? ''), 200), 'monthly' => max(0, (int) ($d['monthly'] ?? 0)), 'yearly' => max(0, (int) ($d['yearly'] ?? 0)), 'trial_days' => min(365, max(0, (int) ($d['trial_days'] ?? 0))), 'limits' => jenc($limits), 'features' => jenc(array_values(array_intersect(array_keys(Defaults::FEATURES), (array) ($d['features'] ?? [])))), 'highlight' => !empty($d['highlight']) ? 1 : 0, 'visible' => !empty($d['visible']) ? 1 : 0, 'position' => (int) ($d['position'] ?? 0)];
        if ($uid) {
            $db->update('plans', $row, 'uid=?', [$uid]);
        } else {
            $row['position'] = (int) $db->val('SELECT COALESCE(MAX(position),0)+1 FROM plans');
            $db->insert('plans', $row + ['uid' => $uid = Crypto::id(10), 'remote' => '{}', 'created_at' => time()]);
        }
        if ($row['highlight']) {
            $db->update('plans', ['highlight' => 0], 'uid<>?', [$uid]);
        }
        return self::planOut($db->one('SELECT * FROM plans WHERE uid=?', [$uid]) ?? throw new HttpError(404));
    }

    public static function price(array $plan, string $cycle): int
    {
        return $cycle === 'yearly' ? $plan['yearly'] : $plan['monthly'];
    }

    // ---------------------------------------------------------------- where an account stands

    /**
     * state: owner | free | trial | active | due | lapsed | none
     * "due" is the grace period after a missed renewal; everything still works.
     */
    public static function state(array $a): array
    {
        $r = ['state' => 'none', 'plan' => null, 'sub' => null, 'until' => null, 'grace' => null, 'features' => [], 'limits' => [], 'ending' => false, 'comp' => false];
        if ($a['kind'] === 'owner') {
            return ['state' => 'owner', 'features' => array_keys(Defaults::FEATURES)] + $r;
        }
        $s = App::db()->one('SELECT * FROM subscriptions WHERE account_id=?', [(int) $a['id']]);
        $plan = $s ? self::plan((int) $s['plan_id']) : null;
        if (!$s || !$plan) {
            return $r;
        }
        $now = time();
        $end = $s['period_end'] !== null ? (int) $s['period_end'] : null;
        $grace = $end !== null ? $end + 86400 * (int) App::setting('grace_days') : null;
        $r = ['plan' => $plan, 'sub' => $s, 'until' => $end, 'grace' => $grace, 'ending' => (bool) (int) $s['cancel_at_end'], 'comp' => $s['provider'] === 'comp'] + $r;
        if ($s['provider'] === 'comp' && ($end === null || $end > $now)) {
            $r['state'] = 'active';
        } elseif (!$plan['monthly'] && !$plan['yearly']) {
            $r['state'] = 'free';
        } elseif ($end !== null && $end > $now) {
            $r['state'] = $s['status'] === 'trial' ? 'trial' : 'active';
        } elseif ($grace !== null && $grace > $now && !$r['ending']) {
            $r['state'] = 'due';
        } else {
            $r['state'] = 'lapsed';
        }
        if (!in_array($r['state'], ['lapsed', 'none'], true)) {
            $r['features'] = $plan['features'];
            $r['limits'] = $plan['limits'];
        } elseif (App::setting('lapse') === 'brand') {
            $r['features'] = array_values(array_intersect($plan['features'], ['embed', 'interactive', 'password']));
            $r['limits'] = ['books' => 0] + $plan['limits'];
        }
        return $r;
    }

    /** Can the public open this customer's catalogues? */
    public static function open(array $a): bool
    {
        if ($a['status'] !== 'active') {
            return false;
        }
        return !in_array($a['billing']['state'], ['lapsed', 'none'], true) || App::setting('lapse') === 'brand';
    }

    public static function startTrial(array $a, array $plan, ?int $days = null): void
    {
        $days ??= $plan['trial_days'];
        self::put($a, ['plan_id' => $plan['id'], 'status' => 'trial', 'cycle' => 'monthly', 'provider' => 'manual', 'provider_id' => '', 'period_start' => time(), 'period_end' => time() + 86400 * $days, 'cancel_at_end' => 0, 'notified' => 0]);
    }

    /** Free use of a plan, with or without an end date. */
    public static function giveFree(array $a, array $plan, ?int $until = null): void
    {
        self::put($a, ['plan_id' => $plan['id'], 'status' => 'active', 'cycle' => 'none', 'provider' => 'comp', 'provider_id' => '', 'period_start' => time(), 'period_end' => $until, 'cancel_at_end' => 0, 'notified' => 0]);
    }

    private static function put(array $a, array $d): void
    {
        $now = time();
        $db = App::db();
        if ($db->val('SELECT 1 FROM subscriptions WHERE account_id=?', [$a['id']])) {
            $db->update('subscriptions', $d + ['updated_at' => $now], 'account_id=?', [$a['id']]);
        } else {
            $db->insert('subscriptions', $d + ['account_id' => $a['id'], 'created_at' => $now, 'updated_at' => $now]);
        }
    }

    public static function set(array $a, array $d): void
    {
        self::put($a, $d);
    }

    public static function addPeriod(int $from, string $cycle, int $times = 1): int
    {
        $tz = new \DateTimeZone(App::setting('timezone'));
        $d = (new \DateTimeImmutable('@' . $from))->setTimezone($tz);
        $months = ($cycle === 'yearly' ? 12 : 1) * $times;
        $day = (int) $d->format('j');
        $first = $d->modify('first day of this month')->modify("+$months months");
        return $first->setDate((int) $first->format('Y'), (int) $first->format('n'), min($day, (int) $first->format('t')))->getTimestamp();
    }

    // ---------------------------------------------------------------- tax and documents

    /** Splits a plan price into net, tax and total. */
    public static function tax(int $price, array $a): array
    {
        $gst = (string) App::setting('seller_gstin');
        $rate = $gst !== '' ? (float) App::setting('gst_rate') : 0.0;
        if ($rate <= 0) {
            return ['net' => $price, 'total' => $price, 'lines' => []];
        }
        if (App::setting('gst_inclusive')) {
            $net = (int) round($price * 100 / (100 + $rate));
            $tax = $price - $net;
        } else {
            $net = $price;
            $tax = (int) round($price * $rate / 100);
        }
        $from = strtolower((string) App::setting('seller_state'));
        $to = strtolower($a['bill']['state'] ?: $from);
        if ($from === $to) {
            $half = intdiv($tax, 2);
            $lines = [['CGST ' . self::rate($rate / 2), $half], ['SGST ' . self::rate($rate / 2), $tax - $half]];
        } else {
            $lines = [['IGST ' . self::rate($rate), $tax]];
        }
        return ['net' => $net, 'total' => $net + $tax, 'lines' => $lines];
    }

    private static function rate(float $r): string
    {
        return rtrim(rtrim(number_format($r, 2, '.', ''), '0'), '.') . '%';
    }

    /** DC/26-27/0001, starting again each financial year. */
    private static function number(): string
    {
        $d = new \DateTimeImmutable('now', new \DateTimeZone(App::setting('timezone')));
        $y = (int) $d->format('Y') - ((int) $d->format('n') < 4 ? 1 : 0);
        $fy = sprintf('%02d-%02d', $y % 100, ($y + 1) % 100);
        $db = App::db();
        $key = 'counter_' . $fy;
        // Counting up first locks the row, so two payments at the same moment get two numbers.
        $db->upsert('settings', ['name' => $key], [], ['value' => 1]);
        $n = (int) $db->val('SELECT value FROM settings WHERE name=?', [$key]);
        $prefix = trim((string) App::setting('invoice_prefix'), '/ ') ?: 'INV';
        return "$prefix/$fy/" . str_pad((string) $n, 4, '0', STR_PAD_LEFT);
    }

    // ---------------------------------------------------------------- payments

    /** A customer says they have paid. The owner checks and confirms. */
    public static function claim(array $a, array $plan, string $cycle, string $method, string $ref): array
    {
        $t = self::tax(self::price($plan, $cycle), $a);
        if ($t['total'] <= 0) {
            throw new HttpError(422, 'This plan is free');
        }
        $db = App::db();
        if ((int) $db->val("SELECT COUNT(*) FROM payments WHERE account_id=? AND status='pending'", [$a['id']]) > 2) {
            throw new HttpError(422, 'We already have your payment details and will confirm them soon');
        }
        $uid = Crypto::id(14);
        $db->insert('payments', ['uid' => $uid, 'account_id' => $a['id'], 'account_name' => $a['name'], 'plan_name' => $plan['uid'], 'cycle' => $cycle, 'amount' => $t['total'], 'net' => $t['net'], 'tax' => jenc($t['lines']), 'currency' => App::setting('currency'), 'method' => isset(self::METHODS[$method]) ? $method : 'other', 'status' => 'pending', 'note' => Text::clean($ref, 200), 'created_at' => time()]);
        return $db->one('SELECT * FROM payments WHERE uid=?', [$uid]);
    }

    /**
     * Record money received and extend the plan.
     * $d: plan, cycle, times, method, note, paid_at, amount (total, optional), provider_id, start, end, claim (uid)
     */
    public static function record(array $a, array $d): array
    {
        $db = App::db();
        return $db->tx(function () use ($a, $d, $db) {
            if (!empty($d['provider_id']) && ($old = $db->one('SELECT * FROM payments WHERE provider_id=?', [$d['provider_id']]))) {
                return $old;
            }
            $plan = $d['plan'];
            $cycle = ($d['cycle'] ?? '') === 'yearly' ? 'yearly' : 'monthly';
            $times = max(1, min(36, (int) ($d['times'] ?? 1)));
            $t = self::tax(self::price($plan, $cycle) * $times, $a);
            if (isset($d['amount']) && $d['amount'] !== '' && (int) $d['amount'] !== $t['total']) {
                $t = self::fromTotal((int) $d['amount'], $a);
            }
            $now = time();
            $s = $db->one('SELECT * FROM subscriptions WHERE account_id=?', [$a['id']]);
            $end = (int) ($s['period_end'] ?? 0);
            $samePlan = $s && (int) $s['plan_id'] === $plan['id'];
            // Paid time is added after what is left. Trials and a change of plan start straight away.
            $start = $d['start'] ?? ($s && $end > $now && $samePlan && $s['status'] !== 'trial' && $s['provider'] !== 'comp' ? $end : $now);
            $until = $d['end'] ?? self::addPeriod($start, $cycle, $times);
            $row = ['account_id' => $a['id'], 'account_name' => $a['name'], 'plan_name' => $plan['name'], 'cycle' => $cycle, 'amount' => $t['total'], 'net' => $t['net'], 'tax' => jenc($t['lines']), 'currency' => App::setting('currency'), 'method' => $d['method'] ?? 'other', 'provider_id' => $d['provider_id'] ?? null, 'status' => 'paid', 'period_start' => $start, 'period_end' => $until, 'note' => Text::clean(txt($d['note'] ?? ''), 200), 'buyer' => jenc(['name' => $a['bill']['name'] ?: $a['name']] + $a['bill']), 'seller' => jenc(['name' => App::setting('seller_name') ?: App::name(), 'address' => App::setting('seller_address'), 'state' => App::setting('seller_state'), 'gstin' => App::setting('seller_gstin'), 'sac' => App::setting('sac')]), 'paid_at' => $d['paid_at'] ?? $now, 'number' => self::number()];
            if (!empty($d['claim'])) {
                if (!$db->update('payments', $row, "uid=? AND status='pending'", [$uid = txt($d['claim'])])) {
                    throw new HttpError(409, 'That payment was already handled');
                }
            } else {
                $db->insert('payments', $row + ['uid' => $uid = Crypto::id(14), 'created_at' => $now]);
            }
            self::put($a, ['plan_id' => $plan['id'], 'status' => 'active', 'cycle' => $cycle, 'provider' => $d['provider'] ?? 'manual', 'provider_id' => $d['provider_sub'] ?? '', 'period_start' => $start, 'period_end' => max($until, $samePlan ? $end : 0), 'cancel_at_end' => 0, 'notified' => 0]);
            Accounts::log($a['id'], 'payment', $a['name'] . ' paid ' . money($t['total'], (string) App::setting('currency')), '/admin/payments');
            return $db->one('SELECT * FROM payments WHERE uid=?', [$uid]);
        });
    }

    private static function fromTotal(int $total, array $a): array
    {
        $gst = (string) App::setting('seller_gstin') !== '' ? (float) App::setting('gst_rate') : 0.0;
        if ($gst <= 0) {
            return ['net' => $total, 'total' => $total, 'lines' => []];
        }
        $net = (int) round($total * 100 / (100 + $gst));
        $probe = self::tax($net, $a);
        $tax = $total - $net;
        $lines = count($probe['lines']) === 2 ? [[$probe['lines'][0][0], intdiv($tax, 2)], [$probe['lines'][1][0], $tax - intdiv($tax, 2)]] : [[$probe['lines'][0][0] ?? 'IGST', $tax]];
        return ['net' => $net, 'total' => $total, 'lines' => $lines];
    }

    public static function paymentOut(array $p): array
    {
        return ['uid' => $p['uid'], 'number' => $p['number'], 'account' => $p['account_name'], 'plan' => $p['plan_name'], 'cycle' => $p['cycle'], 'amount' => (int) $p['amount'], 'net' => (int) $p['net'], 'tax' => jdec($p['tax']), 'currency' => $p['currency'], 'method' => self::METHODS[$p['method']] ?? $p['method'], 'status' => $p['status'], 'from' => $p['period_start'] !== null ? (int) $p['period_start'] : null, 'to' => $p['period_end'] !== null ? (int) $p['period_end'] : null, 'note' => $p['note'], 'paid_at' => $p['paid_at'] !== null ? (int) $p['paid_at'] : null, 'created_at' => (int) $p['created_at'], 'invoice' => $p['number'] ? '/invoice/' . $p['uid'] : null];
    }
}
