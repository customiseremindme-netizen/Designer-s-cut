<?php
declare(strict_types=1);

namespace Cut\Service;

use Cut\Core\{App, HttpError};

/** Razorpay subscriptions: hosted checkout, signed confirmations, webhooks. */
final class Razorpay
{
    public static function ready(): bool
    {
        return (bool) App::setting('razorpay_on') && App::setting('razorpay_key') !== '' && App::secret('razorpay_secret') !== '';
    }

    public static function call(string $method, string $path, array $body = []): array
    {
        $base = (string) App::config('razorpay_api', 'https://api.razorpay.com/v1');
        $c = curl_init($base . $path);
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CUSTOMREQUEST => $method, CURLOPT_USERPWD => App::setting('razorpay_key') . ':' . App::secret('razorpay_secret'), CURLOPT_TIMEOUT => 20, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_HTTPHEADER => ['Content-Type: application/json'], CURLOPT_FOLLOWLOCATION => false]);
        if ($body) {
            curl_setopt($c, CURLOPT_POSTFIELDS, jenc($body));
        }
        $raw = curl_exec($c);
        $code = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE);
        $err = curl_error($c);
        $j = is_string($raw) ? jdec($raw) : [];
        if ($code < 200 || $code > 299) {
            App::log("Razorpay $method $path failed: $code " . ($err ?: ($j['error']['description'] ?? '')));
            throw new HttpError(503, $code === 401 ? 'The Razorpay keys were not accepted' : 'Razorpay did not respond as expected. ' . ($j['error']['description'] ?? 'Try again in a minute'));
        }
        return $j;
    }

    private static function remotePlan(array $plan, string $cycle, int $amount): string
    {
        $cur = (string) App::setting('currency');
        $key = "$cycle:$amount:$cur:" . substr(hash('sha256', (string) App::setting('razorpay_key')), 0, 8);
        if (!empty($plan['remote'][$key])) {
            return $plan['remote'][$key];
        }
        $r = self::call('POST', '/plans', ['period' => $cycle, 'interval' => 1, 'item' => ['name' => mb_substr(App::name() . ' ' . $plan['name'], 0, 100), 'amount' => $amount, 'currency' => $cur]]);
        App::db()->update('plans', ['remote' => jenc([$key => $r['id']] + $plan['remote'])], 'id=?', [$plan['id']]);
        return (string) $r['id'];
    }

    /** Starts a subscription and returns what the checkout window needs. */
    public static function start(array $a, array $plan, string $cycle, array $user): array
    {
        if (!self::ready()) {
            throw new HttpError(422, 'Online payment is not switched on');
        }
        $t = Billing::tax(Billing::price($plan, $cycle), $a);
        if ($t['total'] < 100) {
            throw new HttpError(422, 'This plan cannot be paid online');
        }
        $b = $a['billing'];
        $body = ['plan_id' => self::remotePlan($plan, $cycle, $t['total']), 'total_count' => $cycle === 'yearly' ? 10 : 120, 'customer_notify' => 1, 'notes' => ['workspace' => $a['uid'], 'plan' => $plan['uid'], 'cycle' => $cycle]];
        // Time that is already paid for, or left in the trial, is not lost.
        $later = in_array($b['state'], ['trial', 'active'], true) && !$b['comp'] && $b['until'] > time() + 86400 && ($b['state'] === 'trial' || $b['plan']['id'] === $plan['id']);
        if ($later) {
            $body['start_at'] = $b['until'];
        }
        $r = self::call('POST', '/subscriptions', $body);
        return ['key' => App::setting('razorpay_key'), 'subscription_id' => $r['id'], 'name' => App::name(), 'description' => $plan['name'] . ', ' . $cycle, 'prefill' => ['name' => $user['name'], 'email' => $user['email'], 'contact' => $a['brand']['phone']], 'theme' => ['color' => App::setting('accent')], 'starts' => $later ? $b['until'] : null, 'amount' => $t['total']];
    }

    /** The browser reports success; trust it only when the signature matches. */
    public static function confirm(array $a, array $d): void
    {
        $pay = (string) ($d['razorpay_payment_id'] ?? '');
        $sub = (string) ($d['razorpay_subscription_id'] ?? '');
        if ($pay === '' || $sub === '' || !hash_equals(hash_hmac('sha256', $pay . '|' . $sub, App::secret('razorpay_secret')), (string) ($d['razorpay_signature'] ?? ''))) {
            throw new HttpError(422, 'The payment could not be verified. If money left your account, contact us');
        }
        $s = self::call('GET', '/subscriptions/' . rawurlencode($sub));
        if (($s['notes']['workspace'] ?? '') !== $a['uid']) {
            throw new HttpError(422, 'That payment belongs to another workspace');
        }
        $old = $a['billing']['sub'];
        self::apply($a, $s);
        if ($old && $old['provider'] === 'razorpay' && $old['provider_id'] !== '' && $old['provider_id'] !== $sub) {
            try {
                self::call('POST', '/subscriptions/' . rawurlencode($old['provider_id']) . '/cancel', ['cancel_at_cycle_end' => 0]);
            } catch (HttpError) {
                // Already ended on their side.
            }
        }
        if (empty($s['start_at']) || (int) $s['start_at'] <= time() + 3600) {
            self::charge($a, $s, $pay, null);
        }
    }

    /** Link the account to the remote subscription. */
    private static function apply(array $a, array $s): void
    {
        $plan = App::db()->one('SELECT * FROM plans WHERE uid=?', [(string) ($s['notes']['plan'] ?? '')]);
        $set = ['provider' => 'razorpay', 'provider_id' => (string) $s['id'], 'cancel_at_end' => 0];
        if ($plan) {
            $set['plan_id'] = (int) $plan['id'];
            $set['cycle'] = ($s['notes']['cycle'] ?? '') === 'yearly' ? 'yearly' : 'monthly';
        }
        Billing::set($a, $set);
    }

    private static function charge(array $a, array $s, string $paymentId, ?int $amount): void
    {
        $plan = App::db()->one('SELECT * FROM plans WHERE uid=?', [(string) ($s['notes']['plan'] ?? '')]);
        $plan = $plan ? Billing::planOut($plan) : $a['billing']['plan'];
        if (!$plan) {
            return;
        }
        $from = (int) ($s['current_start'] ?? 0) ?: time();
        $cycle = ($s['notes']['cycle'] ?? '') === 'yearly' ? 'yearly' : 'monthly';
        $p = Billing::record($a, ['plan' => $plan, 'cycle' => $cycle, 'method' => 'razorpay', 'provider' => 'razorpay', 'provider_sub' => (string) $s['id'], 'provider_id' => $paymentId, 'amount' => $amount, 'start' => $from, 'end' => (int) ($s['current_end'] ?? 0) ?: Billing::addPeriod($from, $cycle)]);
        if (time() - (int) $p['created_at'] < 5) {
            Notices::paid($a, $p);
        }
    }

    public static function cancel(array $a): void
    {
        $s = $a['billing']['sub'];
        if ($s && $s['provider'] === 'razorpay' && $s['provider_id'] !== '') {
            self::call('POST', '/subscriptions/' . rawurlencode($s['provider_id']) . '/cancel', ['cancel_at_cycle_end' => $a['billing']['state'] === 'trial' ? 0 : 1]);
        }
    }

    public static function webhook(string $raw, string $signature): void
    {
        $secret = App::secret('razorpay_webhook');
        if ($secret === '' || !hash_equals(hash_hmac('sha256', $raw, $secret), $signature)) {
            throw new HttpError(400, 'Bad signature');
        }
        $e = jdec($raw);
        $s = $e['payload']['subscription']['entity'] ?? null;
        if (!$s) {
            return;
        }
        $db = App::db();
        $row = $db->one('SELECT a.* FROM accounts a JOIN subscriptions s ON s.account_id=a.id WHERE s.provider_id=?', [(string) $s['id']])
            ?? $db->one('SELECT * FROM accounts WHERE uid=?', [(string) ($s['notes']['workspace'] ?? '')]);
        if (!$row) {
            return;
        }
        $a = Accounts::hydrate($row);
        $mine = ($a['billing']['sub']['provider_id'] ?? '') === $s['id'];
        switch ($e['event'] ?? '') {
            case 'subscription.charged':
                $p = $e['payload']['payment']['entity'] ?? [];
                if (!empty($p['id'])) {
                    self::charge($a, $s, (string) $p['id'], isset($p['amount']) ? (int) $p['amount'] : null);
                }
                break;
            case 'subscription.authenticated':
            case 'subscription.activated':
            case 'subscription.resumed':
                if (!$mine) {
                    self::apply($a, $s);
                }
                break;
            case 'subscription.pending':
            case 'subscription.halted':
                if ($mine) {
                    Notices::paymentFailed($a);
                }
                break;
            case 'subscription.cancelled':
            case 'subscription.completed':
                if ($mine) {
                    Billing::set($a, ['cancel_at_end' => 1]);
                }
                break;
        }
    }

    /** Used when a renewal is due and no webhook has arrived: ask Razorpay directly. */
    public static function sync(array $a): void
    {
        $s = $a['billing']['sub'];
        if (!self::ready() || !$s || $s['provider'] !== 'razorpay' || $s['provider_id'] === '') {
            return;
        }
        $r = self::call('GET', '/subscriptions/' . rawurlencode($s['provider_id']));
        if ((int) ($r['current_end'] ?? 0) > (int) $s['period_end']) {
            $inv = self::call('GET', '/invoices?subscription_id=' . rawurlencode($s['provider_id']));
            foreach ($inv['items'] ?? [] as $i) {
                if (($i['status'] ?? '') === 'paid' && !empty($i['payment_id'])) {
                    self::charge($a, $r, (string) $i['payment_id'], (int) $i['amount']);
                    break;
                }
            }
        }
        if (in_array($r['status'] ?? '', ['cancelled', 'completed', 'expired'], true)) {
            Billing::set($a, ['cancel_at_end' => 1]);
        }
    }
}
