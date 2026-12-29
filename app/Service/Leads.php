<?php
declare(strict_types=1);

namespace Cut\Service;

use Cut\Core\{App, Crypto, HttpError, Text};

/** Reader details and product enquiries. */
final class Leads
{
    public static function store(array $b, array $a, array $d): array
    {
        $kind = ($d['kind'] ?? '') === 'enquiry' ? 'enquiry' : 'gate';
        $values = (array) ($d['values'] ?? []);
        $labels = ['name' => 'Name', 'email' => 'Email', 'phone' => 'Phone', 'company' => 'Company', 'city' => 'City', 'message' => 'Message', 'note' => 'Note'];
        $defs = $kind === 'gate' ? $b['gate']['fields'] : array_map(static fn ($k) => ['key' => $k, 'label' => $labels[$k], 'required' => false], array_keys($labels));
        $fields = [];
        $main = ['name' => '', 'email' => '', 'phone' => ''];
        foreach ($defs as $f) {
            $v = Text::clean((string) (is_scalar($values[$f['key']] ?? '') ? $values[$f['key']] ?? '' : ''), 2000, true);
            if ($v === '') {
                if (!empty($f['required'])) {
                    throw new HttpError(422, 'Please fill in every required field');
                }
                continue;
            }
            $label = $f['label'] ?: ($labels[$f['key']] ?? ucfirst($f['key']));
            $fields[] = ['key' => $f['key'], 'label' => $label, 'value' => $v];
            $type = $f['type'] ?? '';
            if (($f['key'] === 'email' || $type === 'email') && $main['email'] === '') {
                $main['email'] = Text::email($v) ?: throw new HttpError(422, 'Check the email address');
            } elseif (($f['key'] === 'phone' || $type === 'tel') && $main['phone'] === '') {
                $main['phone'] = Text::phone($v);
            } elseif ($f['key'] === 'name') {
                $main['name'] = mb_substr($v, 0, 190);
            }
        }
        $items = [];
        foreach (array_slice((array) ($d['items'] ?? []), 0, 100) as $i) {
            if (is_array($i) && ($n = Text::clean((string) ($i['name'] ?? ''), 200)) !== '') {
                $items[] = ['name' => $n, 'code' => Text::clean((string) ($i['code'] ?? ''), 80), 'price' => Text::clean((string) ($i['price'] ?? ''), 60), 'qty' => max(1, min(9999, (int) ($i['qty'] ?? 1))), 'page' => (int) ($i['page'] ?? 0)];
            }
        }
        if (!$fields && !$items) {
            throw new HttpError(422, 'Please fill in the form');
        }
        $row = ['uid' => Crypto::id(14), 'account_id' => $a['id'], 'book_id' => $b['id'], 'kind' => $kind] + $main + ['fields' => jenc($fields), 'items' => jenc($items), 'page' => max(0, (int) ($d['page'] ?? 0)), 'country' => Stats::country((string) ($d['tz'] ?? '')), 'created_at' => time()];
        App::db()->insert('leads', $row);
        Accounts::log($a['id'], 'lead', ($main['name'] ?: $main['email'] ?: 'A reader') . ($items ? ' sent an enquiry' : ' left their details'), '/admin/leads');
        return ['fields' => $fields, 'items' => $items] + $row;
    }

    public static function out(array $l): array
    {
        return ['uid' => $l['uid'], 'kind' => $l['kind'], 'name' => $l['name'], 'email' => $l['email'], 'phone' => $l['phone'], 'fields' => jdec($l['fields']), 'items' => jdec($l['items']), 'page' => (int) $l['page'], 'status' => $l['status'], 'country' => $l['country'], 'book' => $l['title'] ?? null, 'book_uid' => $l['book_uid'] ?? null, 'created_at' => (int) $l['created_at']];
    }

    public static function list(int $account, string $status = '', string $q = '', ?string $book = null, int $limit = 100, int $offset = 0): array
    {
        $w = 'l.account_id=?';
        $p = [$account];
        if ($status !== '') {
            $w .= ' AND l.status=?';
            $p[] = $status;
        }
        if ($book) {
            $w .= ' AND b.uid=?';
            $p[] = $book;
        }
        if ($q !== '') {
            $w .= ' AND (l.name LIKE ? OR l.email LIKE ? OR l.phone LIKE ? OR l.fields LIKE ?)';
            $like = '%' . strtr($q, ['%' => '', '_' => '']) . '%';
            array_push($p, $like, $like, $like, $like);
        }
        $db = App::db();
        return ['total' => (int) $db->val("SELECT COUNT(*) FROM leads l LEFT JOIN books b ON b.id=l.book_id WHERE $w", $p), 'items' => array_map(self::out(...), $db->all("SELECT l.*, b.title, b.uid book_uid FROM leads l LEFT JOIN books b ON b.id=l.book_id WHERE $w ORDER BY l.created_at DESC, l.id DESC LIMIT " . min(5000, $limit) . ' OFFSET ' . max(0, $offset), $p))];
    }

    public static function csv(int $account): string
    {
        $rows = self::list($account, '', '', null, 5000)['items'];
        $extra = [];
        foreach ($rows as $r) {
            foreach ($r['fields'] as $f) {
                if (!in_array($f['key'], ['name', 'email', 'phone'], true)) {
                    $extra[$f['label']] = true;
                }
            }
        }
        $extra = array_keys($extra);
        $f = fopen('php://temp', 'r+');
        fwrite($f, "\xEF\xBB\xBF");
        // A leading = + - @ would run as a formula in a spreadsheet.
        $safe = static fn (string $s) => preg_match('/^[=+\-@\t\r]/', $s) && !preg_match('/^\+?[\d\s()\-]+$/', $s) ? "'" . $s : $s;
        fputcsv($f, ['Date', 'Flipbook', 'Kind', 'Name', 'Email', 'Phone', ...$extra, 'Products', 'Page', 'Country', 'Status'], escape: '');
        $tz = new \DateTimeZone(App::setting('timezone'));
        foreach ($rows as $r) {
            $by = array_column($r['fields'], 'value', 'label');
            fputcsv($f, array_map($safe, [(new \DateTimeImmutable('@' . $r['created_at']))->setTimezone($tz)->format('Y-m-d H:i'), (string) $r['book'], $r['kind'] === 'enquiry' ? 'Enquiry' : 'Reader form', $r['name'], $r['email'], $r['phone'], ...array_map(static fn ($l) => (string) ($by[$l] ?? ''), $extra), implode('; ', array_map(static fn ($i) => $i['qty'] . ' x ' . trim($i['name'] . ' ' . $i['code'] . ' ' . $i['price']), $r['items'])), (string) $r['page'], $r['country'], $r['status']]), escape: '');
        }
        rewind($f);
        return (string) stream_get_contents($f);
    }

    /** Passes the lead on to Zapier, Make, Pabbly or any other https address. */
    public static function forward(array $a, array $b, array $lead): void
    {
        $url = $a['brand']['hook'];
        $host = (string) parse_url($url, PHP_URL_HOST);
        if (!str_starts_with($url, 'https://') || $host === '') {
            return;
        }
        $ips = array_column(@dns_get_record($host, DNS_A) ?: [], 'ip') ?: array_filter([gethostbyname($host)], static fn ($x) => $x !== $host);
        foreach ($ips as $ip) {
            if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
                return;
            }
        }
        if (!$ips) {
            return;
        }
        $c = curl_init($url);
        curl_setopt_array($c, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => jenc(['type' => $lead['kind'], 'id' => $lead['uid'], 'flipbook' => $b['title'], 'link' => Books::url($b, $a), 'name' => $lead['name'], 'email' => $lead['email'], 'phone' => $lead['phone'], 'fields' => array_column($lead['fields'], 'value', 'key'), 'items' => $lead['items'], 'page' => $lead['page'], 'time' => date('c', $lead['created_at'])]), CURLOPT_HTTPHEADER => ['Content-Type: application/json'], CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 6, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_RESOLVE => ["$host:443:" . $ips[array_key_first($ips)]]]);
        curl_exec($c);
        if (curl_errno($c)) {
            App::log('Lead forwarding failed: ' . curl_error($c));
        }
    }
}
