/** Helpers for the tests: a throwaway server, a small HTTP client with cookies, and generated pictures. */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

/** The project under test: this one, or with TEST_ROOT a copy that another web server is showing (see TEST_URL below). */
export const root = path.resolve(process.env.TEST_ROOT || path.join(import.meta.dirname, '..'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Starts PHP's own small server with an empty data folder. To test a real web server instead, give TEST_URL (a copy not yet installed) and TEST_DATA (its data folder). */
export async function server(env = {}) {
  const { TEST_URL: url, TEST_DATA } = process.env, data = url ? TEST_DATA : fs.mkdtempSync(path.join(os.tmpdir(), 'cut-test-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = url ? null : spawn('php', ['-d', 'upload_max_filesize=64M', '-d', 'post_max_size=80M', '-d', 'memory_limit=512M', '-d', 'sendmail_path=/bin/true', '-S', `127.0.0.1:${port}`, '-t', 'public', 'scripts/dev-router.php'], { cwd: root, env: { ...process.env, ...env, APP_DATA_DIR: data, PHP_CLI_SERVER_WORKERS: '6' }, stdio: 'ignore', detached: true });
  const base = url || `http://127.0.0.1:${port}`;
  if (!url) for (let i = 0; i < 60; i++) { try { await call(base, 'GET', '/install'); break; } catch { await wait(50); } }
  return {
    base, data, port,
    // On a real web server the helper has to run as the site's own user: TEST_AS=www-data
    php: (code, ...args) => execFileSync(process.env.TEST_AS ? 'runuser' : 'php', [...(process.env.TEST_AS ? ['-u', process.env.TEST_AS, '--', 'php'] : []), '-r', `require '${root}/app/bootstrap.php'; ${code}`, ...args], { env: { ...process.env, APP_DATA_DIR: data }, encoding: 'utf8' }),
    sql(q, ...p) { return JSON.parse(this.php('$q = $argv[1]; $r = Cut\\Core\\App::db()->q($q, array_slice($argv, 2)); echo json_encode($r->columnCount() ? $r->fetchAll() : $r->rowCount());', q, ...p.map(String))); },
    log: () => { const d = path.join(data, 'logs'); return fs.existsSync(d) ? fs.readdirSync(d).map((f) => fs.readFileSync(path.join(d, f), 'utf8')).join('') : ''; },
    stop() { if (url) return; try { process.kill(-child.pid); } catch { /* gone */ } fs.rmSync(data, { recursive: true, force: true }); }
  };
}

export function call(base, method, url, { headers = {}, body = null, host = null } = {}) {
  const u = new URL(url, base);
  return new Promise((ok, no) => {
    const q = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: { ...headers, ...(host ? { Host: host } : {}), ...(body ? { 'Content-Length': Buffer.byteLength(body) } : {}) }, agent: false }, (r) => {
      const c = []; r.on('data', (x) => c.push(x)); r.on('end', () => { const buf = Buffer.concat(c); ok({ status: r.statusCode, headers: r.headers, buf, text: buf.toString('utf8') }); });
    });
    q.on('error', no); if (body) q.write(body); q.end();
  });
}

/** One browser: keeps cookies and the security token. */
export class Client {
  constructor(base) { this.base = base; this.jar = {}; this.csrf = ''; this.ws = ''; this.agent = 'Mozilla/5.0 (Test) Chrome/130'; }
  async go(method, url, o = {}) {
    const headers = { 'User-Agent': this.agent, ...(Object.keys(this.jar).length ? { Cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; ') } : {}), ...(o.headers || {}) };
    let body = o.body ?? null;
    if (o.json !== undefined) { body = JSON.stringify(o.json); headers['Content-Type'] = 'application/json'; }
    if (o.form) { body = new URLSearchParams(o.form).toString(); headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
    if (o.files) { const b = 'x' + Math.random().toString(16).slice(2); const parts = []; for (const [k, v] of Object.entries(o.files)) { parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"${Buffer.isBuffer(v) ? `; filename="${k}.png"` : ''}\r\n\r\n`), Buffer.isBuffer(v) ? v : Buffer.from(String(v)), Buffer.from('\r\n')); } parts.push(Buffer.from(`--${b}--\r\n`)); body = Buffer.concat(parts); headers['Content-Type'] = 'multipart/form-data; boundary=' + b; }
    const r = await call(this.base, method, url, { headers, body, host: o.host });
    for (const c of r.headers['set-cookie'] || []) { const [kv] = c.split(';'); const i = kv.indexOf('='); if (/expires=Thu, 01.Jan.1970|Max-Age=0/i.test(c) || kv.slice(i + 1) === '') delete this.jar[kv.slice(0, i)]; else this.jar[kv.slice(0, i)] = kv.slice(i + 1); }
    try { r.json = JSON.parse(r.text); } catch { r.json = null; }
    return r;
  }
  get(url, o) { return this.go('GET', url, o); }
  async token(url = '/login') { const r = await this.get(url); this.csrf = r.text.match(/(?:name="_csrf" value|data-csrf)="([^"]+)"/)?.[1] || ''; return this.csrf; }
  async login(email, password) { await this.token(); const r = await this.go('POST', '/login', { form: { _csrf: this.csrf, email, password } }); if (r.status === 302) await this.token('/admin'); return r; }
  api(method, url, json, o = {}) { return this.go(method, '/api/' + url, { ...(json !== undefined ? { json } : {}), ...o, headers: { 'X-CSRF': this.csrf, ...(this.ws ? { 'X-Workspace': this.ws } : {}), ...(o.headers || {}) } }); }
}

/** A stand-in mail server that keeps every message the site sends. */
export async function postbox() {
  const all = [], words = (s) => s.replace(/\?=\s+=\?/g, '?==?').replace(/=\?UTF-8\?B\?([^?]*)\?=/g, (_, b) => Buffer.from(b, 'base64').toString('utf8'));
  const read = (raw) => {
    const at = raw.indexOf('\r\n\r\n'), head = Object.fromEntries(raw.slice(0, at).split(/\r\n(?![ \t])/).map((l) => { const i = l.indexOf(':'); return [l.slice(0, i).toLowerCase(), l.slice(i + 1).trim()]; }));
    const mark = head['content-type'].match(/boundary="([^"]+)"/)[1], [text, html] = raw.slice(at).split('--' + mark).slice(1, 3).map((p) => Buffer.from(p.slice(p.indexOf('\r\n\r\n')).replace(/\s/g, ''), 'base64').toString('utf8'));
    return { head, subject: words(head.subject), sender: words(head.from), text, html, link: text.match(/https?:\/\/\S+\/(?:reset|confirm|invoice|admin)[^\s)]*/)?.[0] };
  };
  const server = net.createServer((c) => {
    let buf = '', step = '', m = {}; const say = (l) => c.write(l + '\r\n'); say('220 test');
    c.on('error', () => {}); c.on('data', (d) => {
      buf += d.toString('latin1');
      for (;;) {
        const end = step === 'data' ? '\r\n.\r\n' : '\r\n', i = buf.indexOf(end); if (i < 0) return;
        const l = buf.slice(0, i); buf = buf.slice(i + end.length);
        if (step === 'data') { all.push({ ...m, ...read(l.replace(/\r\n\.\./g, '\r\n.')) }); step = ''; say('250 kept'); }
        else if (step === 'user') { m.user = Buffer.from(l, 'base64').toString(); step = 'pass'; say('334 UGFzc3dvcmQ6'); }
        else if (step === 'pass') { m.pass = Buffer.from(l, 'base64').toString(); step = ''; say('235 welcome'); }
        else if (/^EHLO/.test(l)) c.write('250-test\r\n250 AUTH LOGIN\r\n');
        else if (/^AUTH LOGIN/.test(l)) { step = 'user'; say('334 VXNlcm5hbWU6'); }
        else if (/^RCPT TO:/.test(l)) { m.to = l.match(/<(.+)>/)[1]; say('250 ok'); }
        else if (/^DATA/.test(l)) { step = 'data'; say('354 go on'); }
        else if (/^QUIT/.test(l)) c.end('221 bye\r\n'); else say('250 ok');
      }
    });
  });
  await new Promise((f) => server.listen(0, '127.0.0.1', f));
  return {
    all, port: server.address().port, close: () => server.close(),
    /** The next message to this address, waiting for it up to four seconds. Messages are handed out once. */
    async next(to, about = /./) { for (let i = 0; i < 80; i++) { const at = all.findIndex((x) => x.to === to && about.test(x.subject)); if (at >= 0) return all.splice(at, 1)[0]; await wait(50); } return { subject: 'nothing arrived', head: {}, text: '', html: '', sender: '' }; }
  };
}

/** A flat-colour PNG, so tests need no picture files. */
export function png(w, h, [r, g, b] = [40, 110, 90]) {
  const crc = (buf) => { let c = ~0; for (const x of buf) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const e = Buffer.alloc(4); e.writeUInt32BE(crc(td)); return Buffer.concat([l, td, e]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3).map((_, i) => [r, g, b][i % 3])]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}

let pass = 0; const fails = []; let group = '';
export const section = (n) => { group = n; };
export function ok(cond, name, info = '') { if (cond) pass++; else { fails.push(`${group}: ${name}${info !== '' ? '\n      ' + String(info).slice(0, 400) : ''}`); } }
export const is = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), name, `got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`);
export function done() { for (const f of fails) console.log('FAIL  ' + f); console.log(`${pass} passed, ${fails.length} failed`); return fails.length; }

/** A silent MP3 of about this many seconds, built frame by frame. */
export function silence(seconds = 3) {
  const frame = Buffer.alloc(104); frame.set([0xff, 0xfb, 0x10, 0xc4]); // 32 kbit/s, 44.1 kHz, one channel
  return Buffer.concat(Array(Math.round(seconds / (1152 / 44100))).fill(frame));
}
