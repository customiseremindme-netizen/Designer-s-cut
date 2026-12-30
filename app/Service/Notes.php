<?php
declare(strict_types=1);

namespace Cut\Service;

use Cut\Core\{App, Crypto, HttpError, Text};

/** What readers draw and write on the pages. It reaches the server only when the owner of the flipbook asks for it. */
final class Notes
{
    private const POINTS = ['pen' => 1600, 'marker' => 1600, 'arrow' => 4, 'circle' => 4, 'text' => 2];
    private const PER_READER = 400;
    private const PER_BOOK = 8000;

    /** off, private (stays with the reader), studio (the owner sees them) or shared (everybody does). */
    public static function mode(array $b, array $a): string
    {
        $m = $b['settings']['notes']['mode'];
        return in_array($m, ['studio', 'shared'], true) && !Accounts::has($a, 'notes') ? 'private' : $m;
    }

    private static function clean(array $n, int $pages): ?array
    {
        $kind = txt($n['kind'] ?? '');
        $id = txt($n['id'] ?? '');
        $page = is_numeric($n['page'] ?? null) ? (int) $n['page'] : 0;
        if (!isset(self::POINTS[$kind]) || $page < 1 || $page > $pages || !preg_match('/^[a-z0-9]{8,24}$/', $id)) {
            return null;
        }
        $pts = [];
        foreach (array_slice(array_values((array) ($n['pts'] ?? [])), 0, self::POINTS[$kind]) as $p) {
            if (!is_numeric($p)) {
                return null;
            }
            $pts[] = round(max(-0.05, min(1.05, (float) $p)), 4);
        }
        $text = $kind === 'text' ? Text::clean(txt($n['text'] ?? ''), 1000, true) : '';
        if (count($pts) < min(4, self::POINTS[$kind]) || count($pts) % 2 || ($kind === 'text' && $text === '')) {
            return null;
        }
        return ['uid' => $id, 'page' => $page, 'kind' => $kind, 'color' => Text::color(txt($n['color'] ?? ''), '#d3342b'), 'data' => jenc(['pts' => $pts] + ($text !== '' ? ['text' => $text] : []))];
    }

    private static function out(array $r, string $reader = ''): array
    {
        $d = jdec($r['data']);
        return ['id' => $r['uid'], 'page' => (int) $r['page'], 'kind' => $r['kind'], 'color' => $r['color'], 'pts' => $d['pts'] ?? [], 'text' => $d['text'] ?? '', 'name' => $r['name'], 'done' => (bool) (int) $r['done'], 'at' => (int) $r['created_at']] + ($reader !== '' ? ['mine' => $r['reader'] === $reader] : ['reader' => substr($r['reader'], 0, 12)]);
    }

    /** Takes in what a reader added and removed, and returns what this reader may see. */
    public static function sync(array $b, array $a, string $key, array $d): array
    {
        $db = App::db();
        $reader = substr(Crypto::hash($b['uid'] . ':' . $key, 'reader'), 0, 32);
        $name = Text::clean(txt($d['name'] ?? ''), 80);
        foreach (array_slice((array) ($d['drop'] ?? []), 0, 400) as $id) {
            $db->delete('notes', 'book_id=? AND reader=? AND uid=?', [$b['id'], $reader, txt($id)]);
        }
        $new = 0;
        if ($add = array_slice((array) ($d['add'] ?? []), 0, 200)) {
            $mine = (int) $db->val('SELECT COUNT(*) FROM notes WHERE book_id=? AND reader=?', [$b['id'], $reader]);
            $all = (int) $db->val('SELECT COUNT(*) FROM notes WHERE book_id=?', [$b['id']]);
            foreach ($add as $n) {
                if (!is_array($n) || !($c = self::clean($n, (int) $b['page_count']))) {
                    continue;
                }
                if ($was = $db->one('SELECT id, reader FROM notes WHERE book_id=? AND uid=?', [$b['id'], $c['uid']])) {
                    $was['reader'] === $reader && $db->update('notes', $c, 'id=?', [(int) $was['id']]);
                    continue;
                }
                if ($mine++ >= self::PER_READER || $all++ >= self::PER_BOOK) {
                    throw new HttpError(422, 'There is no room for more notes. Remove some first');
                }
                $db->insert('notes', $c + ['book_id' => $b['id'], 'reader' => $reader, 'name' => $name, 'created_at' => time()]);
                $new++;
            }
        }
        if ($name !== '') {
            $db->update('notes', ['name' => $name], 'book_id=? AND reader=? AND name<>?', [$b['id'], $reader, $name]);
        }
        $rows = self::mode($b, $a) === 'shared'
            ? $db->all('SELECT * FROM notes WHERE book_id=? ORDER BY id', [$b['id']])
            : $db->all('SELECT * FROM notes WHERE book_id=? AND reader=? ORDER BY id', [$b['id'], $reader]);
        return ['items' => array_map(static fn ($r) => self::out($r, $reader), $rows), 'new' => $new, 'reader' => $reader];
    }

    /** For the editor: everything, in page order. */
    public static function all(array $b): array
    {
        return array_map(static fn ($r) => self::out($r), App::db()->all('SELECT * FROM notes WHERE book_id=? ORDER BY page, id', [$b['id']]));
    }

    /** How many notes wait to be looked at, by flipbook. Strokes made in one go count as one, as they do in the list. */
    private static function tally(string $where, array $with): array
    {
        $o = $last = [];
        foreach (App::db()->all("SELECT n.book_id, n.reader, n.page, n.kind, n.created_at FROM notes n JOIN books k ON k.id=n.book_id WHERE $where AND n.done=0 ORDER BY n.book_id, n.page, n.created_at, n.id", $with) as $r) {
            $b = (int) $r['book_id'];
            $at = (int) $r['created_at'];
            $key = "$b:{$r['page']}:{$r['reader']}:{$r['kind']}";
            if (!in_array($r['kind'], ['pen', 'marker'], true) || !isset($last[$key]) || $at - $last[$key] >= 90) {
                $o[$b] = ($o[$b] ?? 0) + 1;
            }
            $last[$key] = $at;
        }
        return $o;
    }

    public static function waiting(array $b): int
    {
        return self::tally('n.book_id=?', [$b['id']])[(int) $b['id']] ?? 0;
    }

    /** For every flipbook of a customer: [book id => number]. */
    public static function counts(int $account): array
    {
        return self::tally('k.account_id=?', [$account]);
    }

    /** Runs a statement for a list of notes. A word in handwriting is many strokes, so they come in lists. */
    private static function each(array $b, array $uids, callable $do): void
    {
        $uids = array_values(array_filter(array_map('txt', array_slice($uids, 0, self::PER_BOOK)), static fn ($x) => $x !== ''));
        foreach (array_chunk($uids, 400) as $some) {
            $do('book_id=? AND uid IN (' . implode(',', array_fill(0, count($some), '?')) . ')', [$b['id'], ...$some]);
        }
    }

    public static function done(array $b, array $uids, bool $done): void
    {
        self::each($b, $uids, static fn ($where, $with) => App::db()->update('notes', ['done' => $done ? 1 : 0], $where, $with));
    }

    public static function drop(array $b, array $uids): void
    {
        self::each($b, $uids, static fn ($where, $with) => App::db()->delete('notes', $where, $with));
    }

    /** Everything that is ticked off. */
    public static function clear(array $b): void
    {
        App::db()->delete('notes', 'book_id=? AND done=1', [$b['id']]);
    }
}
