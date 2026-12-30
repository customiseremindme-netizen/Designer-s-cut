<?php
declare(strict_types=1);

namespace Cut\Service;

use Cut\Core\{App, Auth, Mailer, View};

/** Emails the platform sends. */
final class Notices
{
    /** $lines: paragraphs. $button: [text, url]. $rows: [label, value] pairs. */
    private static function mail(string $to, string $subject, array $lines, ?array $button = null, array $rows = [], string $reply = ''): bool
    {
        return Mailer::send($to, $subject, View::render('mail/plain', ['subject' => $subject, 'lines' => $lines, 'button' => $button, 'rows' => $rows]), $reply);
    }

    private static function owner(): string
    {
        return (string) (App::setting('contact_email') ?: App::db()->val("SELECT email FROM users WHERE platform='owner' ORDER BY id LIMIT 1"));
    }

    public static function invite(array $user, string $link, string $workspace): bool
    {
        return self::mail($user['email'], 'Your ' . App::name() . ' account', ["Hello {$user['name']},", "You have been added to $workspace. Choose a password to sign in. The link works for 7 days."], ['Choose a password', $link]);
    }

    public static function reset(array $user, string $link): bool
    {
        return self::mail($user['email'], 'Set a new password', ["Hello {$user['name']},", 'Use this link to set a new password. It works for one hour. If you did not ask for it, you can ignore this message.'], ['Set a new password', $link]);
    }

    /** A link that only their mailbox receives. */
    public static function confirm(array $user): bool
    {
        if (!Mailer::ready()) {
            return false;
        }
        return self::mail($user['email'], 'Confirm your email', ["Hello {$user['name']},", 'Please confirm that this address is yours. Messages about your account and enquiries from your readers come here.'], ['Confirm your email', self::confirmLink($user)]);
    }

    private static function confirmLink(array $user): string
    {
        return App::url('/confirm/' . Auth::ticket((int) $user['id'], 'confirm', 86400 * 14));
    }

    public static function signedUp(array $a, array $user, bool $waiting): void
    {
        self::mail(self::owner(), ($waiting ? 'Approve a new customer: ' : 'New customer: ') . $a['name'], ["{$a['name']} just signed up." . ($waiting ? ' They can sign in once you approve them.' : '')], ['Open customers', App::url('/admin/customers')], [['Brand', $a['name']], ['Name', $user['name']], ['Email', $user['email']]], $user['email']);
    }

    public static function approved(array $a, array $user): void
    {
        self::mail($user['email'], 'Your account is ready', ["Hello {$user['name']},", "{$a['name']} is ready on " . App::name() . '. Open it and drop in your first PDF.'], ['Open your workspace', self::confirmLink($user)]);
    }

    public static function lead(array $a, ?array $book, array $lead): void
    {
        $to = Accounts::inbox($a);
        if ($to === '') {
            return;
        }
        $rows = [];
        foreach ($lead['fields'] as $f) {
            $rows[] = [$f['label'], $f['value']];
        }
        foreach ($lead['items'] as $i) {
            $rows[] = [($i['qty'] ?? 1) . ' × ' . trim($i['name'] . ' ' . ($i['code'] ?? '')), $i['price'] ?? ''];
        }
        $who = $lead['name'] ?: $lead['email'] ?: $lead['phone'] ?: 'A reader';
        self::mail($to, ($lead['items'] ? 'Enquiry from ' : 'New contact: ') . $who, [$lead['items'] ? "$who sent an enquiry from “" . ($book['title'] ?? '') . '”.' : "$who left their details in “" . ($book['title'] ?? '') . '”.'], ['Open enquiries', App::url('/admin/leads')], $rows, $lead['email']);
    }

    public static function notes(array $a, array $book, string $name): void
    {
        if (($to = Accounts::inbox($a)) !== '') {
            $who = $name ?: 'A reader';
            self::mail($to, "$who left notes in “{$book['title']}”", ["$who is marking pages in “{$book['title']}”.", 'You see every note on the page it belongs to, and can tick it off when it is done.'], ['See the notes', App::url('/admin/books/' . $book['uid'] . '#notes')]);
        }
    }

    /** The code that opens a catalogue for people on its list. Readers know the customer, not us, so it carries their name. */
    public static function code(array $a, array $book, string $to, string $code): void
    {
        $as = Books::brand($a, $book);
        $lines = ['Type this code where you were asked for it. It works for ten minutes.', 'If you did not ask for a code, you can ignore this email.'];
        Mailer::send($to, "$code opens “{$book['title']}”", View::render('mail/plain', ['subject' => "Your code for “{$book['title']}”", 'lines' => $lines, 'button' => null, 'rows' => [], 'as' => $as, 'code' => $code]), $as['email'], false, $as['name']);
    }

    public static function claimed(array $a, array $p): void
    {
        self::mail(self::owner(), 'Check a payment from ' . $a['name'], ["{$a['name']} says they paid. Check your account, then confirm it to extend their plan."], ['Open payments', App::url('/admin/payments')], [['Amount', money((int) $p['amount'], $p['currency'])], ['Method', Billing::METHODS[$p['method']] ?? $p['method']], ['Reference', $p['note']]]);
    }

    public static function paid(array $a, array $p): void
    {
        $to = $a['bill']['email'] ?: Accounts::inbox($a);
        $doc = App::setting('seller_gstin') !== '' ? 'invoice' : 'receipt';
        self::mail($to, 'Payment received, thank you', ["Your payment for {$p['plan_name']} has arrived. Your plan runs until " . day_label((int) $p['period_end']) . '.'], ["Open your $doc", App::url('/invoice/' . $p['uid'] . '?k=' . Documents::key($p['uid']))], [[ucfirst($doc), $p['number']], ['Amount', money((int) $p['amount'], $p['currency'])]]);
    }

    public static function paymentFailed(array $a): void
    {
        self::mail($a['bill']['email'] ?: Accounts::inbox($a), 'Your renewal did not go through', ['The latest payment for your plan was not completed. Your catalogues stay online for ' . App::setting('grace_days') . ' days while you sort it out.'], ['Open billing', App::url('/admin/billing')]);
    }

    public static function ending(array $a, bool $trial, int $until, bool $over): void
    {
        $what = $trial ? 'trial' : 'plan';
        self::mail($a['bill']['email'] ?: Accounts::inbox($a), $over ? "Your $what has ended" : "Your $what ends on " . day_label($until), [$over ? 'Your catalogues stay online for ' . App::setting('grace_days') . ' more days. Renew to keep your links working.' : "Renew before then to keep your links working without a break."], ['Open billing', App::url('/admin/billing')]);
    }
}
