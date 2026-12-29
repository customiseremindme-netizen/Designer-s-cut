<?php
declare(strict_types=1);

namespace Cut\Core;

use PDO;
use PDOStatement;

/** A thin PDO wrapper that speaks SQLite and MySQL. Values always travel as bound parameters. */
final class DB
{
    private int $depth = 0;

    private function __construct(public readonly PDO $pdo, public readonly string $driver)
    {
    }

    public static function connect(array $c): self
    {
        $opt = [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false];
        if (($c['driver'] ?? 'sqlite') === 'mysql') {
            $dsn = 'mysql:host=' . ($c['host'] ?? '127.0.0.1') . ';port=' . (int) ($c['port'] ?? 3306) . ';dbname=' . $c['name'] . ';charset=utf8mb4';
            $pdo = new PDO($dsn, (string) $c['user'], (string) ($c['password'] ?? ''), $opt);
            $pdo->exec("SET SESSION sql_mode='STRICT_TRANS_TABLES,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO', time_zone='+00:00'");
            return new self($pdo, 'mysql');
        }
        $pdo = new PDO('sqlite:' . ($c['path'] ?? App::dataDir() . '/app.sqlite'), null, null, $opt);
        $pdo->exec('PRAGMA busy_timeout=8000');
        $pdo->exec('PRAGMA journal_mode=WAL');
        $pdo->exec('PRAGMA synchronous=NORMAL');
        $pdo->exec('PRAGMA foreign_keys=ON');
        $pdo->exec('PRAGMA temp_store=MEMORY');
        return new self($pdo, 'sqlite');
    }

    public function q(string $sql, array $params = []): PDOStatement
    {
        $st = $this->pdo->prepare($sql);
        $i = 1;
        foreach ($params as $k => $v) {
            $type = is_int($v) ? PDO::PARAM_INT : (is_bool($v) ? PDO::PARAM_INT : ($v === null ? PDO::PARAM_NULL : PDO::PARAM_STR));
            $st->bindValue(is_int($k) ? $i++ : $k, is_bool($v) ? (int) $v : (is_float($v) ? (string) $v : $v), $type);
        }
        $st->execute();
        return $st;
    }

    public function all(string $sql, array $params = []): array
    {
        return $this->q($sql, $params)->fetchAll();
    }

    public function one(string $sql, array $params = []): ?array
    {
        $r = $this->q($sql, $params)->fetch();
        return $r === false ? null : $r;
    }

    public function val(string $sql, array $params = []): mixed
    {
        $r = $this->q($sql, $params)->fetchColumn();
        return $r === false ? null : $r;
    }

    public function insert(string $table, array $data): int
    {
        $cols = implode(',', array_map($this->id(...), array_keys($data)));
        $this->q('INSERT INTO ' . $this->id($table) . " ($cols) VALUES (" . rtrim(str_repeat('?,', count($data)), ',') . ')', array_values($data));
        return (int) $this->pdo->lastInsertId();
    }

    public function update(string $table, array $data, string $where, array $params = []): int
    {
        if (!$data) {
            return 0;
        }
        $set = implode(',', array_map(fn ($k) => $this->id($k) . '=?', array_keys($data)));
        return $this->q('UPDATE ' . $this->id($table) . " SET $set WHERE $where", [...array_values($data), ...$params])->rowCount();
    }

    public function delete(string $table, string $where, array $params = []): int
    {
        return $this->q('DELETE FROM ' . $this->id($table) . " WHERE $where", $params)->rowCount();
    }

    /**
     * Insert or update by unique key.
     * $add holds counters that are increased when the row already exists.
     */
    public function upsert(string $table, array $keys, array $values = [], array $add = []): void
    {
        $all = $keys + $values + $add;
        $cols = implode(',', array_map($this->id(...), array_keys($all)));
        $marks = rtrim(str_repeat('?,', count($all)), ',');
        $sql = 'INSERT INTO ' . $this->id($table) . " ($cols) VALUES ($marks)";
        $sets = [];
        foreach (array_keys($values) as $c) {
            $sets[] = $this->id($c) . '=' . $this->incoming($c);
        }
        foreach (array_keys($add) as $c) {
            $sets[] = $this->id($c) . '=' . ($this->driver === 'mysql' ? '' : $this->id($table) . '.') . $this->id($c) . '+' . $this->incoming($c);
        }
        if ($this->driver === 'mysql') {
            $sql .= ' ON DUPLICATE KEY UPDATE ' . ($sets ? implode(',', $sets) : $this->id(array_key_first($keys)) . '=' . $this->id(array_key_first($keys)));
        } else {
            $sql .= ' ON CONFLICT (' . implode(',', array_map($this->id(...), array_keys($keys))) . ') DO ' . ($sets ? 'UPDATE SET ' . implode(',', $sets) : 'NOTHING');
        }
        $this->q($sql, array_values($all));
    }

    private function incoming(string $c): string
    {
        return $this->driver === 'mysql' ? 'VALUES(' . $this->id($c) . ')' : 'excluded.' . $this->id($c);
    }

    public function tx(callable $f): mixed
    {
        if ($this->depth++ === 0) {
            $this->driver === 'sqlite' ? $this->pdo->exec('BEGIN IMMEDIATE') : $this->pdo->beginTransaction();
        }
        try {
            $r = $f($this);
            if (--$this->depth === 0) {
                $this->driver === 'sqlite' ? $this->pdo->exec('COMMIT') : $this->pdo->commit();
            }
            return $r;
        } catch (\Throwable $x) {
            if (--$this->depth === 0) {
                $this->driver === 'sqlite' ? $this->pdo->exec('ROLLBACK') : $this->pdo->rollBack();
            }
            throw $x;
        }
    }

    public function id(string $name): string
    {
        if (!preg_match('/^[a-z_][a-z0-9_]*$/i', $name)) {
            throw new \InvalidArgumentException('Bad column name');
        }
        return $this->driver === 'mysql' ? "`$name`" : "\"$name\"";
    }

    /** ?,?,? for IN lists. */
    public static function marks(array $a): string
    {
        return rtrim(str_repeat('?,', max(1, count($a))), ',');
    }
}
