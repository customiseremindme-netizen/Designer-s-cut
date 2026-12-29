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
        $o = imagecreatetruecolor($W, $H);
        [$r, $g, $bl] = sscanf($b['tint'] ?: '#17614e', '#%02x%02x%02x');
        for ($y = 0; $y < $H; $y++) {
            $k = 1.04 - 0.2 * $y / $H;
            imageline($o, 0, $y, $W, $y, imagecolorallocate($o, (int) min(255, $r * $k), (int) min(255, $g * $k), (int) min(255, $bl * $k)));
        }
        $w = imagesx($im);
        $h = imagesy($im);
        $s = min(540 / $h, 940 / $w);
        [$tw, $th] = [(int) ($w * $s), (int) ($h * $s)];
        [$x, $y] = [intdiv($W - $tw, 2), intdiv($H - $th, 2)];
        imagealphablending($o, true);
        for ($i = 26; $i > 0; $i--) {
            imagefilledrectangle($o, $x - $i, $y - $i + 14, $x + $tw + $i, $y + $th + $i + 14, imagecolorallocatealpha($o, 0, 0, 0, 125));
        }
        imagecopyresampled($o, $im, $x, $y, 0, 0, $tw, $th, $w, $h);
        imagejpeg($o, $dst, 86);
    }
}
