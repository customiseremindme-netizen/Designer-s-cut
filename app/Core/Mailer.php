<?php
declare(strict_types=1);

namespace Cut\Core;

/** Sends mail through the host's mail() or an SMTP account. */
final class Mailer
{
    public static function ready(): bool
    {
        return App::setting('mail_driver') !== 'off' && self::from() !== '';
    }

    private static function from(): string
    {
        return Text::email((string) (App::setting('mail_from') ?: App::setting('contact_email')));
    }

    /** Returns true when the message was handed over. Failures are logged, never shown to visitors. */
    /** $as: the name a reader knows, when the message comes from one of our customers. */
    public static function send(string $to, string $subject, string $html, string $replyTo = '', bool $throw = false, string $as = ''): bool
    {
        $to = Text::email($to);
        if ($to === '' || !self::ready()) {
            if ($throw) {
                throw new HttpError(422, 'Set a sender address under Settings, Email first');
            }
            return false;
        }
        $from = self::from();
        $name = $as !== '' ? $as : (string) (App::setting('mail_name') ?: App::name());
        // Words in other scripts are encoded in short pieces, as mail servers expect.
        $enc = static fn (string $s): string => preg_match('/[^\x20-\x7e]/', $s) ? implode("\r\n ", array_map(static fn ($x) => '=?UTF-8?B?' . base64_encode($x) . '?=', mb_str_split($s, 11))) : $s;
        $who = static fn (string $s): string => preg_match('/[^\x20-\x7e]/', $s) ? $enc($s) : '"' . addcslashes($s, '"\\') . '"';
        $flat = static fn (string $s): string => trim(preg_replace('/[\r\n]+/', ' ', $s) ?? '');
        $b = 'b' . bin2hex(random_bytes(12));
        $plain = trim(html_entity_decode(strip_tags(preg_replace(['#<(br|/p|/h\d|/tr|/div)[^>]*>#i', '#<a [^>]*href="([^"]+)"[^>]*>(.*?)</a>#is', '#<(style|title)[^>]*>.*?</\1>#is'], ["\n", '$2 ($1)', ''], $html) ?? ''), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        $plain = preg_replace("/[ \t]*\n\s*\n+/", "\n\n", preg_replace('/^[ \t]+/m', '', $plain) ?? '') ?? '';
        $head = ['From' => $who($flat($name)) . ' <' . $from . '>', 'Reply-To' => Text::email($replyTo) ?: Text::email((string) App::setting('contact_email')) ?: $from, 'Date' => date('r'), 'Message-ID' => '<' . bin2hex(random_bytes(12)) . '@' . substr(strrchr($from, '@'), 1) . '>', 'MIME-Version' => '1.0', 'Content-Type' => 'multipart/alternative; boundary="' . $b . '"', 'Auto-Submitted' => 'auto-generated'];
        $body = "--$b\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($plain)) . "--$b\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($html)) . "--$b--\r\n";
        $subject = $enc($flat($subject));
        try {
            if (App::setting('mail_driver') === 'smtp') {
                self::smtp($from, $to, $subject, $head, $body);
            } else {
                $lines = '';
                foreach ($head as $k => $v) {
                    $lines .= "$k: $v\r\n";
                }
                if (!function_exists('mail') || !@mail($to, $subject, $body, rtrim($lines), '-f' . $from)) {
                    throw new \RuntimeException('mail() did not accept the message');
                }
            }
            return true;
        } catch (\Throwable $x) {
            App::log('Mail failed: ' . $x->getMessage());
            if ($throw) {
                throw new HttpError(422, 'The message was not sent: ' . $x->getMessage());
            }
            return false;
        }
    }

    private static function smtp(string $from, string $to, string $subject, array $head, string $body): void
    {
        $host = (string) App::setting('smtp_host');
        $port = (int) App::setting('smtp_port');
        $mode = (string) App::setting('smtp_secure');
        if ($host === '') {
            throw new \RuntimeException('no SMTP server is set');
        }
        $s = @stream_socket_client(($mode === 'ssl' ? 'ssl://' : 'tcp://') . $host . ':' . $port, $no, $err, 10, STREAM_CLIENT_CONNECT, stream_context_create(['ssl' => ['peer_name' => $host]]));
        if (!$s) {
            throw new \RuntimeException("could not reach $host:$port");
        }
        stream_set_timeout($s, 15);
        $say = static function (?string $line, array $want) use ($s): string {
            if ($line !== null) {
                fwrite($s, $line . "\r\n");
            }
            $all = '';
            do {
                $l = (string) fgets($s, 2048);
                $all .= $l;
            } while (isset($l[3]) && $l[3] === '-');
            if (!in_array((int) substr($all, 0, 3), $want, true)) {
                throw new \RuntimeException('server answered: ' . trim(substr($all, 0, 160)));
            }
            return $all;
        };
        $me = preg_replace('/:\d+$/', '', Request::host()) ?: 'localhost';
        $say(null, [220]);
        $say('EHLO ' . $me, [250]);
        if ($mode === 'tls') {
            $say('STARTTLS', [220]);
            if (!stream_socket_enable_crypto($s, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT)) {
                throw new \RuntimeException('secure connection refused');
            }
            $say('EHLO ' . $me, [250]);
        }
        if (App::setting('smtp_user') !== '') {
            $say('AUTH LOGIN', [334]);
            $say(base64_encode((string) App::setting('smtp_user')), [334]);
            $say(base64_encode(App::secret('smtp_pass')), [235]);
        }
        $say("MAIL FROM:<$from>", [250]);
        $say("RCPT TO:<$to>", [250, 251]);
        $say('DATA', [354]);
        $msg = "To: $to\r\nSubject: $subject\r\n";
        foreach ($head as $k => $v) {
            $msg .= "$k: $v\r\n";
        }
        $say($msg . "\r\n" . preg_replace('/^\./m', '..', $body) . "\r\n.", [250]);
        fwrite($s, "QUIT\r\n");
        fclose($s);
    }
}
