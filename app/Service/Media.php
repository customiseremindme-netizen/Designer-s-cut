<?php
declare(strict_types=1);

namespace Cut\Service;

use Cut\Core\{App, Crypto, HttpError, Response};

/**
 * Page images and logos. The originals stay in the private data folder; the first request
 * copies a file into public/media, so the web server sends it directly from then on.
 */
final class Media
{
    private const TYPES = ['webp' => 'image/webp', 'jpg' => 'image/jpeg', 'png' => 'image/png', 'json' => 'application/json; charset=utf-8', 'gif' => 'image/gif', 'mp4' => 'video/mp4', 'webm' => 'video/webm', 'mp3' => 'audio/mpeg', 'm4a' => 'audio/mp4'];

    public static function dir(string $token): string
    {
        return App::dataDir('media/' . $token);
    }

    public static function serve(string $rel): never
    {
        if (!preg_match('#^((?:a/)?[a-z0-9]{8,40})/([a-z0-9_\-]{1,60})\.([a-z0-9]{2,5})$#', $rel, $m) || !isset(self::TYPES[$m[3]])) {
            throw new HttpError(404);
        }
        $src = App::dataDir('media') . '/' . $rel;
        if (!is_file($src)) {
            if ($m[2] === 'og' && $m[3] === 'jpg' && ($b = App::db()->one('SELECT * FROM books WHERE token=?', [$m[1]]))) {
                self::social($b, $src);
            }
            if (!is_file($src)) {
                throw new HttpError(404);
            }
        }
        if (App::config('static_media', true) && filesize($src) < 40 * 1048576) {
            $dst = CUT_ROOT . '/public/media/' . $rel;
            if (is_dir(dirname($dst)) || @mkdir(dirname($dst), 0755, true)) {
                $tmp = $dst . '.' . Crypto::id(6);
                if (@copy($src, $tmp)) {
                    @chmod($tmp, 0644);
                    @rename($tmp, $dst);
                }
            }
        }
        Response::file($src, self::TYPES[$m[3]], 'public, max-age=31536000, immutable');
    }

    /** New address for a book's files, so old copies of the links stop working. */
    public static function rotate(array $book): string
    {
        $new = Crypto::id(22);
        $root = App::dataDir('media');
        if (is_dir($root . '/' . $book['token'])) {
            rename($root . '/' . $book['token'], $root . '/' . $new);
        }
        self::removeTree(CUT_ROOT . '/public/media/' . $book['token']);
        App::db()->update('books', ['token' => $new], 'id=?', [(int) $book['id']]);
        return $new;
    }

    public static function removeTree(string $dir): void
    {
        $real = realpath($dir);
        $ok = [realpath(App::dataDir()), realpath(CUT_ROOT . '/public/media')];
        if ($real === false || !is_dir($real) || !array_filter($ok, static fn ($r) => $r && str_starts_with($real, $r . '/'))) {
            return;
        }
        foreach (new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($real, \FilesystemIterator::SKIP_DOTS), \RecursiveIteratorIterator::CHILD_FIRST) as $f) {
            $f->isDir() && !$f->isLink() ? @rmdir($f->getPathname()) : @unlink($f->getPathname());
        }
        @rmdir($real);
    }

    public static function drop(string $rel): void
    {
        @unlink(App::dataDir('media') . '/' . $rel);
        @unlink(CUT_ROOT . '/public/media/' . $rel);
    }

    /** Checks an uploaded image by its content and returns [extension, width, height]. */
    public static function check(string $file, int $maxBytes = 12582912, array $allow = ['webp', 'jpg', 'png']): array
    {
        if (filesize($file) > $maxBytes) {
            throw new HttpError(413);
        }
        $i = @getimagesize($file);
        $ext = [IMAGETYPE_WEBP => 'webp', IMAGETYPE_JPEG => 'jpg', IMAGETYPE_PNG => 'png', IMAGETYPE_GIF => 'gif'][$i[2] ?? 0] ?? '';
        if (!in_array($ext, $allow, true) || $i[0] < 1 || $i[1] < 1 || $i[0] > 12000 || $i[1] > 12000) {
            throw new HttpError(422, 'That file is not a picture this can use. Try JPG, PNG or WebP');
        }
        return [$ext, (int) $i[0], (int) $i[1]];
    }

    /** One file from the current upload, by field name. */
    public static function upload(string $field, bool $need = true): ?string
    {
        $f = $_FILES[$field] ?? null;
        if (!$f || $f['error'] === UPLOAD_ERR_NO_FILE) {
            return $need ? throw new HttpError(422, 'No file arrived') : null;
        }
        if ($f['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) {
            throw new HttpError($f['error'] === UPLOAD_ERR_INI_SIZE ? 413 : 422, $f['error'] === UPLOAD_ERR_INI_SIZE ? 'That file is larger than the server accepts' : 'The upload was cut off. Try again');
        }
        return $f['tmp_name'];
    }

    /** Pictures for logos, products and backgrounds. */
    public static function storeAsset(array $a, string $tmp, string $name): array
    {
        [$ext, $w, $h] = self::check($tmp);
        Accounts::room($a, 'storage', (int) ceil(filesize($tmp) / 1048576));
        $uid = Crypto::id(16);
        $dir = App::dataDir('media/a/' . $a['uid']);
        $file = "$uid.$ext";
        if (!(is_uploaded_file($tmp) ? move_uploaded_file($tmp, "$dir/$file") : copy($tmp, "$dir/$file"))) {
            throw new HttpError(503, 'The file could not be saved');
        }
        chmod("$dir/$file", 0644);
        App::db()->insert('assets', ['uid' => $uid, 'account_id' => $a['id'], 'name' => \Cut\Core\Text::clean($name, 180), 'file' => $file, 'bytes' => filesize("$dir/$file"), 'w' => $w, 'h' => $h, 'created_at' => time()]);
        return ['uid' => $uid, 'url' => "/media/a/{$a['uid']}/$file", 'w' => $w, 'h' => $h, 'name' => $name];
    }

    /** Sound or film, by its first bytes. */
    private static function kind(string $head): ?string
    {
        $b = array_values(unpack('C2', $head . "\0\0") ?: [0, 0]);
        if (substr($head, 4, 4) === 'ftyp') {
            $brand = substr($head, 8, 4);
            return $brand === 'qt  ' ? null : (in_array($brand, ['M4A ', 'M4B '], true) ? 'm4a' : 'mp4');
        }
        return match (true) {
            str_starts_with($head, 'ID3') || ($b[0] === 0xFF && ($b[1] & 0xE6) === 0xE2) => 'mp3',
            str_starts_with($head, "\x1A\x45\xDF\xA3") => 'webm',
            default => null
        };
    }

    /**
     * Writes one piece of an upload at its place. When the connection drops, the browser cannot know whether
     * a piece arrived and sends it again, so the same piece twice counts once. The last piece also ends the file.
     */
    public static function piece(string $f, int $at, string $chunk, bool $last, string $what): int
    {
        $max = (int) App::setting('max_upload_mb');
        $end = $at + strlen($chunk);
        if ($at < 0 || ($at > 0 && !is_file($f))) {
            throw new HttpError(409, 'The upload was interrupted. Start it again');
        }
        if ($end > 1048576 * $max) {
            @unlink($f);
            throw new HttpError(413, "$what is larger than $max MB");
        }
        $h = fopen($f, 'c+b') ?: throw new HttpError(500);
        try {
            flock($h, LOCK_EX);
            $have = fstat($h)['size'];
            if ($have < $at) {
                throw new HttpError(409, 'The upload was interrupted. Start it again');
            }
            fseek($h, $at);
            // A late copy of an old piece must not cut off what came after it.
            if ($have < $end || stream_get_contents($h, strlen($chunk)) !== $chunk) {
                ftruncate($h, $at);
                fseek($h, $at);
                if (fwrite($h, $chunk) !== strlen($chunk) || !fflush($h)) {
                    throw new HttpError(507, 'The server has no room left for this file');
                }
            }
            $last && ftruncate($h, $end);
        } finally {
            flock($h, LOCK_UN);
            fclose($h);
        }
        clearstatcache(true, $f);
        return $end;
    }

    /** One piece of a sound or film. Null until the last one, then the stored file. */
    public static function storePart(array $a, string $id, int $index, int $total, int $at, string $chunk, string $name): ?array
    {
        if (!preg_match('/^[a-z0-9]{8,24}$/', $id) || $index < 0 || $total < 1 || $total > 400 || $index >= $total) {
            throw new HttpError(400);
        }
        // The stored file keeps a name that follows from the upload, so a repeated last piece finds it.
        $uid = Crypto::idFor("asset:{$a['uid']}:$id", 16);
        if ($was = App::db()->one('SELECT * FROM assets WHERE uid=? AND account_id=?', [$uid, $a['id']])) {
            return self::assetOut($a, $was);
        }
        $dir = App::dataDir('tmp');
        $f = "$dir/media-{$a['uid']}-$id";
        if ($index === 0) {
            foreach (glob("$dir/media-*") ?: [] as $old) {
                if (filemtime($old) < time() - 86400) {
                    @unlink($old);
                }
            }
            if (self::kind(substr($chunk, 0, 32)) === null) {
                throw new HttpError(422, substr($chunk, 4, 8) === 'ftypqt  ' ? 'That film is a MOV file, which many browsers do not play. Save it as MP4' : 'That file does not play in every browser. Use MP3 or M4A for sound, MP4 or WebM for film');
            }
        }
        $last = $index === $total - 1;
        $size = self::piece($f, $at, $chunk, $last, 'That file');
        if (!$last) {
            return null;
        }
        try {
            Accounts::room($a, 'storage', (int) ceil($size / 1048576));
        } catch (HttpError $e) {
            @unlink($f);
            throw $e;
        }
        $file = $uid . '.' . self::kind((string) file_get_contents($f, false, null, 0, 32));
        rename($f, App::dataDir('media/a/' . $a['uid']) . "/$file");
        $row = ['uid' => $uid, 'account_id' => $a['id'], 'name' => \Cut\Core\Text::clean($name, 180), 'file' => $file, 'bytes' => $size, 'created_at' => time()];
        App::db()->insert('assets', $row);
        return self::assetOut($a, $row + ['w' => 0, 'h' => 0]);
    }

    /** What the panel knows about a picture, sound or film. */
    public static function assetOut(array $a, array $r): array
    {
        return ['uid' => $r['uid'], 'url' => "/media/a/{$a['uid']}/{$r['file']}", 'name' => $r['name'], 'w' => (int) $r['w'], 'h' => (int) $r['h'], 'bytes' => (int) $r['bytes']];
    }

    /** Preview picture for WhatsApp, Facebook and others: the cover lying on its own colour. */
    public static function social(array $b, string $dst): void
    {
        if (!function_exists('imagecreatetruecolor')) {
            return;
        }
        $p = App::db()->one('SELECT file, ext FROM pages WHERE book_id=? AND n=1', [(int) $b['id']]);
        $src = $p ? self::dir($b['token']) . "/{$p['file']}_m.{$p['ext']}" : '';
        $im = $p && is_file($src) ? match ($p['ext']) {
            'webp' => function_exists('imagecreatefromwebp') ? @imagecreatefromwebp($src) : false, 'jpg' => @imagecreatefromjpeg($src), default => @imagecreatefrompng($src)
        } : false;
        if (!$im) {
            return;
        }
        [$W, $H] = [1200, 630];
        $s = min(536 / imagesy($im), 940 / imagesx($im));
        [$w, $h] = [(int) round(imagesx($im) * $s), (int) round(imagesy($im) * $s)];
        [$x, $y] = [intdiv($W - $w, 2), intdiv($H - $h, 2) - 5];
        // The ground has the colour of the cover and two shadows, one wide and one close to the paper. The shadow of
        // a rectangle is the product of its two directions, so a quarter of the size is enough: enlarging keeps it soft.
        [$gw, $gh] = [intdiv($W, 4), (int) ceil($H / 4)];
        $soft = static fn (int $n, float $a, float $b, float $blur): array => array_map(static fn ($v) => (tanh(($v * 4 + 2 - $a) / $blur) - tanh(($v * 4 + 2 - $b) / $blur)) / 2, range(0, $n - 1));
        $far = [$soft($gw, $x + 10, $x + $w - 10, 46), $soft($gh, $y + 40, $y + $h + 26, 40)];
        $near = [$soft($gw, $x + 1, $x + $w + 3, 9), $soft($gh, $y + 6, $y + $h + 6, 9)];
        [$r, $g, $l] = sscanf($b['tint'] ?: '#17614e', '#%02x%02x%02x');
        $ground = imagecreatetruecolor($gw, $gh);
        for ($v = 0; $v < $gh; $v++) {
            $light = 1.05 - 0.09 * $v / $gh;
            for ($u = 0; $u < $gw; $u++) {
                $k = $light * (1 - 0.4 * $far[0][$u] * $far[1][$v]) * (1 - 0.34 * $near[0][$u] * $near[1][$v]);
                imagesetpixel($ground, $u, $v, (min(255, (int) ($r * $k)) << 16) | (min(255, (int) ($g * $k)) << 8) | min(255, (int) ($l * $k)));
            }
        }
        $o = imagescale($ground, $W, $H, IMG_BICUBIC);
        imagealphablending($o, true);
        // The edges of the pages behind the cover.
        for ($n = (int) $b['page_count'] > 2 ? 4 : 0; $n > 0; $n--) {
            imagefilledrectangle($o, $x + 8, $y + $n - 1, $x + $w - 1 + $n, $y + $h - 1 + intdiv($n, 2), imagecolorallocate($o, ...($n % 2 ? [246, 244, 240] : [196, 190, 182])));
        }
        imagecopyresampled($o, $im, $x, $y, 0, 0, $w, $h, imagesx($im), imagesy($im));
        // The fold beside the spine: a shadow, light on the bend, and the crease.
        $fold = (int) round(min($w, $h) * 0.075);
        for ($n = 0; $n < $fold; $n++) {
            $t = $n / $fold;
            foreach ([[0, 0.26 * exp(-(($t / 0.2) ** 2)) + 0.17 * exp(-((($t - 0.66) / 0.13) ** 2))], [255, 0.2 * exp(-((($t - 0.36) / 0.13) ** 2))]] as [$c, $k]) {
                imageline($o, $x + $n, $y, $x + $n, $y + $h - 1, imagecolorallocatealpha($o, $c, $c, $c, (int) round(127 * (1 - $k))));
            }
        }
        imagejpeg($o, $dst, 88);
    }
}
