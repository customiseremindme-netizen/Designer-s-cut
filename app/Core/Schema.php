<?php
declare(strict_types=1);

namespace Cut\Core;

/** Database tables for SQLite and MySQL, with numbered upgrades. */
final class Schema
{
    public const VERSION = 3;

    public static function migrate(DB $db): void
    {
        $my = $db->driver === 'mysql';
        $end = $my ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
        $db->q("CREATE TABLE IF NOT EXISTS settings (name VARCHAR(64) NOT NULL PRIMARY KEY, value " . ($my ? 'LONGTEXT' : 'TEXT') . ")$end");
        $at = (int) json_decode((string) $db->val("SELECT value FROM settings WHERE name='schema'"), true);
        for ($v = $at + 1; $v <= self::VERSION; $v++) {
            foreach (self::{'v' . $v}() as $sql) {
                try {
                    $db->q(self::dialect($sql, $my) . (str_starts_with($sql, 'CREATE TABLE') ? $end : ''));
                } catch (\PDOException $x) {
                    // An interrupted update, or an older backup in newer tables: it is there already.
                    if ($v === 1 || !preg_match('/duplicate (column|key name)|already exists/i', $x->getMessage())) {
                        throw $x;
                    }
                }
            }
            $db->upsert('settings', ['name' => 'schema'], ['value' => (string) $v]);
        }
    }

    /** The version is one of the settings, which every page reads anyway. So a restored backup is noticed too. */
    public static function current(): bool
    {
        try {
            return (int) App::setting('schema') >= self::VERSION;
        } catch (\PDOException) {
            return false; // Nothing in the database yet
        }
    }

    /** One visitor brings the database up to date while the others wait. */
    public static function upgrade(): void
    {
        $lock = fopen(App::dataDir('cache') . '/upgrade.lock', 'c');
        flock($lock, LOCK_EX);
        App::saveSettings([]); // Reads them again
        if (!self::current()) {
            self::migrate(App::db());
            App::saveSettings([]);
        }
        flock($lock, LOCK_UN);
    }

    public static function drop(DB $db): void
    {
        $db->q('SET FOREIGN_KEY_CHECKS=0');
        foreach (self::tables() as $t) {
            $db->q("DROP TABLE IF EXISTS `$t`");
        }
        $db->q('SET FOREIGN_KEY_CHECKS=1');
    }

    /** @return string[] */
    public static function tables(): array
    {
        preg_match_all('/CREATE TABLE (\w+)/', implode("\n", [...self::v1(), ...self::v2(), ...self::v3()]), $m);
        return ['settings', ...$m[1]];
    }

    private static function dialect(string $sql, bool $my): string
    {
        return strtr($sql, $my
            ? ['#ID' => 'BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY', '#REF' => 'BIGINT UNSIGNED', '#INT' => 'BIGINT', '#BIG' => 'LONGTEXT', '#REAL' => 'DOUBLE', '#BIN' => 'VARCHAR(190) CHARACTER SET ascii COLLATE ascii_bin']
            : ['#ID' => 'INTEGER PRIMARY KEY AUTOINCREMENT', '#REF' => 'INTEGER', '#INT' => 'INTEGER', '#BIG' => 'TEXT', '#REAL' => 'REAL', '#BIN' => 'VARCHAR(190)']);
    }

    private static function v1(): array
    {
        return [
            'CREATE TABLE accounts (id #ID, uid #BIN NOT NULL UNIQUE, handle VARCHAR(64) NOT NULL UNIQUE, name VARCHAR(190) NOT NULL, kind VARCHAR(16) NOT NULL DEFAULT \'customer\', status VARCHAR(16) NOT NULL DEFAULT \'active\', brand #BIG, bill #BIG, domain VARCHAR(190) NULL UNIQUE, domain_ok SMALLINT NOT NULL DEFAULT 0, note #BIG, sample SMALLINT NOT NULL DEFAULT 0, created_at #INT NOT NULL, updated_at #INT NOT NULL)',
            'CREATE TABLE users (id #ID, uid #BIN NOT NULL UNIQUE, email VARCHAR(190) NOT NULL UNIQUE, name VARCHAR(190) NOT NULL, password VARCHAR(255) NOT NULL DEFAULT \'\', platform VARCHAR(16) NOT NULL DEFAULT \'\', status VARCHAR(16) NOT NULL DEFAULT \'active\', stamp VARCHAR(32) NOT NULL DEFAULT \'\', last_login #INT NULL, created_at #INT NOT NULL)',
            'CREATE TABLE members (account_id #REF NOT NULL, user_id #REF NOT NULL, role VARCHAR(16) NOT NULL DEFAULT \'editor\', PRIMARY KEY (account_id, user_id), FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE)',
            'CREATE INDEX members_user ON members (user_id)',
            'CREATE TABLE plans (id #ID, uid #BIN NOT NULL UNIQUE, name VARCHAR(120) NOT NULL, tagline VARCHAR(255) NOT NULL DEFAULT \'\', monthly #INT NOT NULL DEFAULT 0, yearly #INT NOT NULL DEFAULT 0, trial_days INT NOT NULL DEFAULT 0, limits #BIG, features #BIG, highlight SMALLINT NOT NULL DEFAULT 0, visible SMALLINT NOT NULL DEFAULT 1, position INT NOT NULL DEFAULT 0, remote #BIG, created_at #INT NOT NULL)',
            'CREATE TABLE subscriptions (id #ID, account_id #REF NOT NULL UNIQUE, plan_id #REF NOT NULL, status VARCHAR(16) NOT NULL, cycle VARCHAR(16) NOT NULL DEFAULT \'monthly\', provider VARCHAR(16) NOT NULL DEFAULT \'manual\', provider_id VARCHAR(120) NOT NULL DEFAULT \'\', period_start #INT NULL, period_end #INT NULL, cancel_at_end SMALLINT NOT NULL DEFAULT 0, next_plan #REF NULL, notified #INT NOT NULL DEFAULT 0, created_at #INT NOT NULL, updated_at #INT NOT NULL, FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE)',
            'CREATE INDEX subs_provider ON subscriptions (provider_id)',
            'CREATE TABLE payments (id #ID, uid #BIN NOT NULL UNIQUE, number VARCHAR(40) NULL UNIQUE, account_id #REF NULL, account_name VARCHAR(190) NOT NULL DEFAULT \'\', plan_name VARCHAR(120) NOT NULL DEFAULT \'\', cycle VARCHAR(16) NOT NULL DEFAULT \'\', amount #INT NOT NULL, net #INT NOT NULL, tax #BIG, currency VARCHAR(8) NOT NULL DEFAULT \'INR\', method VARCHAR(32) NOT NULL DEFAULT \'\', provider_id VARCHAR(120) NULL UNIQUE, status VARCHAR(16) NOT NULL DEFAULT \'paid\', period_start #INT NULL, period_end #INT NULL, note VARCHAR(255) NOT NULL DEFAULT \'\', buyer #BIG, seller #BIG, paid_at #INT NULL, created_at #INT NOT NULL, FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE SET NULL)',
            'CREATE INDEX payments_account ON payments (account_id, created_at)',
            'CREATE TABLE books (id #ID, uid #BIN NOT NULL UNIQUE, account_id #REF NOT NULL, slug VARCHAR(80) NOT NULL, title VARCHAR(255) NOT NULL, intro #BIG, status VARCHAR(16) NOT NULL DEFAULT \'draft\', visibility VARCHAR(16) NOT NULL DEFAULT \'public\', password VARCHAR(255) NOT NULL DEFAULT \'\', hint VARCHAR(255) NOT NULL DEFAULT \'\', publish_at #INT NULL, expires_at #INT NULL, page_count INT NOT NULL DEFAULT 0, ratio #REAL NOT NULL DEFAULT 0.7071, trim_w #REAL NULL, trim_h #REAL NULL, settings #BIG, gate #BIG, outline #BIG, seo #BIG, access #BIG, lang VARCHAR(8) NOT NULL DEFAULT \'en\', token #BIN NOT NULL UNIQUE, text_rev INT NOT NULL DEFAULT 0, cover_rev INT NOT NULL DEFAULT 0, source_name VARCHAR(255) NOT NULL DEFAULT \'\', source_size #INT NOT NULL DEFAULT 0, bytes #INT NOT NULL DEFAULT 0, tint VARCHAR(9) NOT NULL DEFAULT \'\', report #BIN NULL UNIQUE, listed SMALLINT NOT NULL DEFAULT 1, position INT NOT NULL DEFAULT 0, views #INT NOT NULL DEFAULT 0, sample SMALLINT NOT NULL DEFAULT 0, created_by #REF NULL, created_at #INT NOT NULL, updated_at #INT NOT NULL, UNIQUE (account_id, slug), FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE)',
            'CREATE TABLE pages (book_id #REF NOT NULL, n INT NOT NULL, file VARCHAR(40) NOT NULL, ext VARCHAR(8) NOT NULL DEFAULT \'webp\', mw INT NOT NULL DEFAULT 0, mh INT NOT NULL DEFAULT 0, lw INT NOT NULL DEFAULT 0, bytes #INT NOT NULL DEFAULT 0, body #BIG, PRIMARY KEY (book_id, n), FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE)',
            'CREATE TABLE hotspots (id #ID, uid #BIN NOT NULL UNIQUE, book_id #REF NOT NULL, page INT NOT NULL, type VARCHAR(16) NOT NULL, style VARCHAR(16) NOT NULL DEFAULT \'area\', x #REAL NOT NULL, y #REAL NOT NULL, w #REAL NOT NULL, h #REAL NOT NULL, label VARCHAR(255) NOT NULL DEFAULT \'\', color VARCHAR(9) NOT NULL DEFAULT \'\', animate SMALLINT NOT NULL DEFAULT 1, data #BIG, auto SMALLINT NOT NULL DEFAULT 0, FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE)',
            'CREATE INDEX hotspots_book ON hotspots (book_id, page)',
            'CREATE TABLE slugs (account_id #REF NOT NULL, slug VARCHAR(80) NOT NULL, book_id #REF NOT NULL, PRIMARY KEY (account_id, slug), FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE)',
            'CREATE TABLE handles (handle VARCHAR(64) NOT NULL PRIMARY KEY, account_id #REF NOT NULL, FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE)',
            'CREATE TABLE shelves (id #ID, uid #BIN NOT NULL UNIQUE, account_id #REF NOT NULL, slug VARCHAR(80) NOT NULL, title VARCHAR(190) NOT NULL, intro #BIG, settings #BIG, visible SMALLINT NOT NULL DEFAULT 1, position INT NOT NULL DEFAULT 0, created_at #INT NOT NULL, UNIQUE (account_id, slug), FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE)',
            'CREATE TABLE shelf_books (shelf_id #REF NOT NULL, book_id #REF NOT NULL, position INT NOT NULL DEFAULT 0, PRIMARY KEY (shelf_id, book_id), FOREIGN KEY (shelf_id) REFERENCES shelves(id) ON DELETE CASCADE, FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE)',
            'CREATE TABLE leads (id #ID, uid #BIN NOT NULL UNIQUE, account_id #REF NOT NULL, book_id #REF NULL, kind VARCHAR(16) NOT NULL, name VARCHAR(190) NOT NULL DEFAULT \'\', email VARCHAR(190) NOT NULL DEFAULT \'\', phone VARCHAR(40) NOT NULL DEFAULT \'\', fields #BIG, items #BIG, page INT NOT NULL DEFAULT 0, status VARCHAR(16) NOT NULL DEFAULT \'new\', country VARCHAR(2) NOT NULL DEFAULT \'\', created_at #INT NOT NULL, FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE, FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE SET NULL)',
            'CREATE INDEX leads_account ON leads (account_id, created_at)',
            'CREATE TABLE visits (id #ID, book_id #REF NOT NULL, vkey #BIN NOT NULL, day INT NOT NULL, visitor #BIN NOT NULL, device VARCHAR(8) NOT NULL DEFAULT \'\', browser VARCHAR(24) NOT NULL DEFAULT \'\', country VARCHAR(2) NOT NULL DEFAULT \'\', source VARCHAR(16) NOT NULL DEFAULT \'\', referrer VARCHAR(190) NOT NULL DEFAULT \'\', pages INT NOT NULL DEFAULT 0, ms #INT NOT NULL DEFAULT 0, created_at #INT NOT NULL, seen_at #INT NOT NULL, UNIQUE (book_id, vkey), FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE)',
            'CREATE INDEX visits_day ON visits (book_id, day)',
            'CREATE TABLE page_stats (book_id #REF NOT NULL, day INT NOT NULL, page INT NOT NULL, views #INT NOT NULL DEFAULT 0, ms #INT NOT NULL DEFAULT 0, clicks #INT NOT NULL DEFAULT 0, PRIMARY KEY (book_id, day, page), FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE)',
            'CREATE TABLE event_stats (book_id #REF NOT NULL, day INT NOT NULL, type VARCHAR(16) NOT NULL, ref #BIN NOT NULL DEFAULT \'\', hits #INT NOT NULL DEFAULT 0, PRIMARY KEY (book_id, day, type, ref), FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE)',
            'CREATE TABLE throttle (bucket #BIN NOT NULL PRIMARY KEY, hits INT NOT NULL DEFAULT 0, resets_at #INT NOT NULL)',
            'CREATE TABLE tickets (hash #BIN NOT NULL PRIMARY KEY, kind VARCHAR(16) NOT NULL, user_id #REF NOT NULL, expires_at #INT NOT NULL, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE)',
            'CREATE TABLE assets (id #ID, uid #BIN NOT NULL UNIQUE, account_id #REF NOT NULL, name VARCHAR(190) NOT NULL DEFAULT \'\', file VARCHAR(80) NOT NULL, bytes #INT NOT NULL DEFAULT 0, w INT NOT NULL DEFAULT 0, h INT NOT NULL DEFAULT 0, created_at #INT NOT NULL, FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE)',
            'CREATE TABLE activity (id #ID, account_id #REF NULL, user_id #REF NULL, type VARCHAR(32) NOT NULL, text VARCHAR(255) NOT NULL, link VARCHAR(190) NOT NULL DEFAULT \'\', created_at #INT NOT NULL)',
            'CREATE INDEX activity_account ON activity (account_id, created_at)',
        ];
    }

    /** Whether somebody has opened a link that only their mailbox received. */
    private static function v2(): array
    {
        return ['ALTER TABLE users ADD COLUMN verified SMALLINT NOT NULL DEFAULT 0', 'UPDATE users SET verified=1'];
    }

    /** What readers draw and write on the pages. */
    private static function v3(): array
    {
        return [
            'CREATE TABLE notes (id #ID, uid #BIN NOT NULL, book_id #REF NOT NULL, reader #BIN NOT NULL, name VARCHAR(80) NOT NULL DEFAULT \'\', page INT NOT NULL, kind VARCHAR(10) NOT NULL, color VARCHAR(9) NOT NULL DEFAULT \'\', data #BIG, done SMALLINT NOT NULL DEFAULT 0, created_at #INT NOT NULL, UNIQUE (book_id, uid), FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE)',
            'CREATE INDEX notes_page ON notes (book_id, page)',
        ];
    }
}
