<?php
declare(strict_types=1);

namespace Cut\Service;

use Cut\Core\{App, Crypto, HttpError, Text};

final class Shelves
{
    public static function out(array $s, bool $books = false): array
    {
        $db = App::db();
        $o = ['uid' => $s['uid'], 'slug' => $s['slug'], 'title' => $s['title'], 'intro' => (string) $s['intro'], 'visible' => (bool) (int) $s['visible'], 'settings' => jdec($s['settings']), 'count' => (int) $db->val('SELECT COUNT(*) FROM shelf_books WHERE shelf_id=?', [(int) $s['id']])];
        if ($books) {
            $o['books'] = array_column($db->all('SELECT b.uid FROM shelf_books x JOIN books b ON b.id=x.book_id WHERE x.shelf_id=? ORDER BY x.position', [(int) $s['id']]), 'uid');
        }
        return $o;
    }

    public static function list(int $account): array
    {
        return array_map(static fn ($s) => self::out($s, true), App::db()->all('SELECT * FROM shelves WHERE account_id=? ORDER BY position, id', [$account]));
    }

    public static function save(array $a, ?string $uid, array $d): array
    {
        Accounts::need($a, 'shelves');
        $db = App::db();
        $title = Text::clean((string) ($d['title'] ?? ''), 120) ?: throw new HttpError(422, 'Give the shelf a name', ['field' => 'title']);
        $old = $uid ? ($db->one('SELECT * FROM shelves WHERE uid=? AND account_id=?', [$uid, $a['id']]) ?? throw new HttpError(404)) : null;
        $slug = slugify((string) ($d['slug'] ?? '') ?: ($old['slug'] ?? $title), 'shelf');
        $base = $slug;
        for ($i = 2; $db->val('SELECT 1 FROM shelves WHERE account_id=? AND slug=? AND id<>?', [$a['id'], $slug, (int) ($old['id'] ?? 0)]); $i++) {
            $slug = $base . '-' . $i;
        }
        $row = ['title' => $title, 'slug' => $slug, 'intro' => Text::clean((string) ($d['intro'] ?? ''), 1000, true), 'visible' => !empty($d['visible']) ? 1 : 0, 'settings' => '{}'];
        return $db->tx(function () use ($db, $a, $old, $row, $d) {
            if ($old) {
                $db->update('shelves', $row, 'id=?', [(int) $old['id']]);
                $id = (int) $old['id'];
            } else {
                $id = $db->insert('shelves', $row + ['uid' => Crypto::id(12), 'account_id' => $a['id'], 'position' => (int) $db->val('SELECT COALESCE(MAX(position),0)+1 FROM shelves WHERE account_id=?', [$a['id']]), 'created_at' => time()]);
            }
            if (isset($d['books'])) {
                $db->delete('shelf_books', 'shelf_id=?', [$id]);
                foreach (array_values(array_unique(array_map('strval', array_slice((array) $d['books'], 0, 500)))) as $i => $b) {
                    if ($bid = (int) $db->val('SELECT id FROM books WHERE uid=? AND account_id=?', [$b, $a['id']])) {
                        $db->insert('shelf_books', ['shelf_id' => $id, 'book_id' => $bid, 'position' => $i]);
                    }
                }
            }
            return self::out($db->one('SELECT * FROM shelves WHERE id=?', [$id]), true);
        });
    }

    /** Live catalogues on a shelf. */
    public static function books(int $shelf): array
    {
        $now = time();
        return App::db()->all("SELECT b.* FROM shelf_books x JOIN books b ON b.id=x.book_id WHERE x.shelf_id=? AND b.status='live' AND b.visibility='public' AND b.page_count>0 AND (b.publish_at IS NULL OR b.publish_at<=?) AND (b.expires_at IS NULL OR b.expires_at>?) ORDER BY x.position", [$shelf, $now, $now]);
    }
}
