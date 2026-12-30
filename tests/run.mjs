/** End-to-end tests of the server. Run with `npm test`. Starts its own copy with an empty data folder. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Client, done, is, ok, png, postbox, root, section, server, silence } from './lib.mjs';

const mysql = process.env.TEST_MYSQL ? JSON.parse(process.env.TEST_MYSQL) : null;
const s = await server();
const guest = () => new Client(s.base);
const owner = guest();
const pages = {};
const flip = (html) => JSON.parse(html.match(/id="flip-data">(.*?)<\/script>/s)?.[1] || 'null');
const media = (u) => path.join(root, 'public', u);

/** Uploads n pages and arranges them. */
async function fill(c, uid, n, extra = {}, texts = []) {
  const files = [];
  for (let i = 0; i < n; i++) {
    const r = await c.api('POST', `books/${uid}/pages`, undefined, { files: { m: png(70, 100, [i * 20, 90, 120]), s: png(35, 50), l: png(140, 200), meta: JSON.stringify({ text: [[texts[i] || `Page ${i + 1} words`, 0.1, 0.1, 0.5, 0.03]], links: i === 0 ? [{ x: 0.1, y: 0.5, w: 0.3, h: 0.05, url: 'https://example.com/a' }, { x: 0.1, y: 0.6, w: 0.3, h: 0.05, to: 3 }] : [] }) } });
    if (r.status !== 200) throw new Error('page upload failed: ' + r.text);
    files.push(r.json.file);
  }
  const r = await c.api('POST', `books/${uid}/arrange`, { files, outline: [{ title: 'Start', page: 1, level: 0 }, { title: 'Middle', page: 3, level: 1 }], trim: { w: 210, h: 297 }, tint: '#884422', ...extra });
  return [r, files];
}

try {
  section('Install');
  let r = await guest().get('/');
  is([r.status, r.headers.location], [302, '/install'], 'the first visit goes to the installer');
  r = await guest().get('/install'); ok(r.text.includes('name="email"') && r.text.includes('name="site"'), 'the installer shows its fields');
  is((await guest().get('/api/boot')).status, 503, 'the API waits for the installation');
  const first = { site: 'Test Studio', name: 'Asha', email: 'owner@example.com', password: 'short', driver: mysql ? 'mysql' : 'sqlite', ...(mysql ? { host: mysql.host, port: mysql.port, db: mysql.db, user: mysql.user, dbpass: mysql.password } : {}) };
  r = await owner.go('POST', '/install', { form: first }); is(r.status, 422, 'a short password is refused');
  r = await owner.go('POST', '/install', { form: { ...first, password: 'long enough 1' }, headers: { Origin: 'https://evil.example' } }); is(r.status, 403, 'another site cannot submit the installer');
  r = await owner.go('POST', '/install', { form: { ...first, password: 'long enough 1' } }); is([r.status, r.headers.location], [302, '/admin?welcome=1'], 'installation finishes');
  is((await guest().go('POST', '/install', { form: first })).headers.location, '/admin', 'it cannot run twice');
  // A stand-in for Razorpay. Its address goes into the settings file now, because PHP looks for changes to that file only every other second.
  let razorpay = null; const mock = http.createServer((q, a) => razorpay(q, a)).listen(0);
  await new Promise((f) => mock.once('listening', f)); s.php('$c = Cut\\Core\\App::config(); Cut\\Core\\App::writeConfig(["razorpay_api" => $argv[1]] + $c);', `http://127.0.0.1:${mock.address().port}`);
  await owner.token('/admin'); ok(owner.csrf, 'the owner is signed in');

  section('Sign-in');
  const boot = (await owner.api('GET', 'boot')).json;
  is([boot.user.platform, boot.role, boot.account.kind, boot.account.handle], ['owner', 'admin', 'owner', 'test-studio'], 'boot describes the owner');
  is((await guest().api('GET', 'boot')).status, 401, 'guests are refused');
  is((await owner.go('POST', '/api/books', { json: { title: 'x' } })).status, 419, 'writes need the security token');
  const wrong = guest(); is((await wrong.login('owner@example.com', 'nope nope nope')).status, 422, 'a wrong password is refused');
  is((await wrong.login('owner@example.com', 'long enough 1')).status, 302, 'the right one works');
  is((await wrong.api('POST', 'logout', {})).status, 200, 'sign out'); is((await wrong.api('GET', 'boot')).status, 401, 'and stay signed out');
  is((await guest().get('/admin/books')).headers.location, '/login?next=%2Fadmin%2Fbooks', 'the admin panel asks for a sign-in');

  section('Flipbook');
  r = await owner.api('POST', 'books', { title: 'Spring <Edit> 2027', source: 'spring.pdf' }); is(r.status, 200, 'create'); let b = r.json;
  is([b.slug, b.status, b.pages], ['spring-edit-2027', 'draft', 0], 'a new flipbook is an empty draft');
  is((await owner.api('PATCH', `books/${b.uid}`, { status: 'live' })).status, 422, 'it cannot go live without pages');
  const key = { title: 'Asked twice', key: 'k'.repeat(16) }, twice = [(await owner.api('POST', 'books', key)).json, (await owner.api('POST', 'books', key)).json]; is([twice[0].uid === twice[1].uid, (await owner.api('GET', 'books')).json.books.length], [true, 2], 'asking twice, after a lost answer, creates it once'); await owner.api('DELETE', `books/${twice[0].uid}`);
  const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), crypto.randomBytes(5000)]);
  is((await owner.api('POST', `books/${b.uid}/source?i=0&of=2`, undefined, { body: Buffer.from('MZ not a pdf'), headers: { 'Content-Type': 'application/octet-stream' } })).status, 422, 'only PDFs are kept as the original');
  const raw = (body) => ({ body, headers: { 'Content-Type': 'application/octet-stream' } }), piece = (who, id, i, at, end, more = '') => who.api('POST', `books/${id}/source?i=${i}&of=2&at=${at}${more}`, undefined, raw(pdf.subarray(at, end)));
  is([(await piece(owner, b.uid, 0, 0, 3000)).status, (await piece(owner, b.uid, 0, 0, 3000)).status, (await piece(owner, b.uid, 1, 4000)).status, (await owner.api('POST', `books/${b.uid}/source?i=1&of=2`, undefined, raw(pdf.subarray(3000)))).status, (await piece(owner, b.uid, 1, 3000)).status, (await piece(owner, b.uid, 1, 3000)).status], [200, 200, 409, 409, 200, 200], 'the PDF arrives in pieces: one sent twice counts once, one out of place is refused');
  let files; [r, files] = await fill(owner, b.uid, 6, { source: 'spring.pdf', source_ready: true }); b = r.json;
  is([r.status, b.pages, b.trim, b.tint, b.source?.size], [200, 6, [210, 297], '#884422', 5009], 'pages, size, colour and original are stored');
  is(b.hotspots.map((h) => [h.type, h.page, h.data.url || h.data.page]), [['link', 1, 'https://example.com/a'], ['page', 1, 3]], 'links in the PDF become areas');
  is((await guest().get(`/test-studio/${b.slug}`)).status, 404, 'drafts are not public');
  is((await owner.get(`/admin/preview/${b.uid}`)).status, 200, 'but the owner can preview them');
  r = await owner.api('PATCH', `books/${b.uid}`, { status: 'live', settings: { ...b.settings, effect: 'nonsense', speed: 99999, controls: { ...b.settings.controls, download: true } } }); b = r.json;
  is([r.status, b.status, b.settings.effect, b.settings.speed], [200, 'live', 'magazine', 2000], 'publish; impossible settings are corrected');
  r = await guest().get(`/test-studio/${b.slug}`); let c = flip(r.text);
  is([r.status, c.book.pages.length, c.book.trim], [200, 6, { w: 210, h: 297 }], 'the public page works');
  ok(r.text.includes('Spring &lt;Edit&gt; 2027') && !r.text.includes('<Edit>'), 'titles are escaped');
  ok(r.text.includes('Page 2 words'), 'the text is there for search engines');
  ok(!/frame-ancestors/.test(r.headers['content-security-policy']) && !r.headers['x-frame-options'], 'other sites may embed it');
  ok(r.headers['content-security-policy'].includes("script-src 'self' 'nonce-"), 'scripts are limited to our own');
  r = await guest().get(c.book.pages[0].m); is([r.status, r.headers['content-type'], r.headers['cache-control']], [200, 'image/png', 'public, max-age=31536000, immutable'], 'pages load and may be cached for good');
  ok(fs.existsSync(media(c.book.pages[0].m)), 'the page image is now a plain file for the web server');
  is((await guest().get(c.text)).json?.[1]?.t?.[0]?.[0], 'Page 2 words', 'search text loads');
  r = await guest().get(c.book.pages[0].m.replace(/[^/]+$/, 'og.jpg')); is([r.status, r.headers['content-type'], r.buf[0]], [200, 'image/jpeg', 0xff], 'a share picture is made');
  r = await guest().get(`/open/cover/${b.uid}.jpg`); is([r.status, r.headers['content-type'], r.headers['cache-control']], [200, 'image/jpeg', 'public, max-age=3600'], 'and has a lasting address for emails');
  r = await guest().get(c.download); is([r.status, r.buf.length, r.headers['content-disposition']?.includes('spring-edit-2027.pdf')], [200, 5009, true], 'the PDF downloads');
  r = await guest().get(c.download, { headers: { Range: 'bytes=0-7' } }); is([r.status, r.text], [206, '%PDF-1.7'], 'and in ranges');
  is((await guest().get(c.download.replace(/k=.*/, 'k=x.9999999999.y'))).status, 403, 'not without a valid link');
  for (const p of ['/media/../config.php', '/media/%2e%2e/config.php', '/media/a/../../config.php', `/media/${'x'.repeat(22)}/a_m.png`]) is((await guest().get(p)).status, 404, 'no way out of the media folder: ' + p);

  section('Editing');
  r = await owner.api('PUT', `books/${b.uid}/hotspots`, { hotspots: [...b.hotspots, { page: 3, type: 'product', style: 'marker', x: 0.2, y: 0.2, w: 0.2, h: 0.2, label: 'Vase', data: { name: 'Vase', code: 'V-1', price: '₹1,200', url: 'javascript:alert(1)', image: 'https://example.com/x.jpg' } }, { page: 2, type: 'evil', x: 0, y: 0, w: 1, h: 1 }] });
  const prod = r.json.hotspots.find((h) => h.type === 'product'); is([r.json.hotspots.length, prod.data.url, prod.data.name], [3, '', 'Vase'], 'areas are saved, bad links dropped');
  r = await owner.api('POST', `books/${b.uid}/arrange`, { files: [files[2], files[0], files[1], files[4], files[5]] }); b = r.json;
  is([b.pages, b.hotspots.find((h) => h.type === 'product').page, b.outline.map((o) => o.page)], [5, 1, [2, 1]], 'moving pages takes areas and contents along');
  ok(!fs.existsSync(path.join(s.data, 'media', c.book.pages[0].m.split('/')[2], files[3] + '_m.png')), 'files of removed pages are deleted');
  is((await owner.api('POST', `books/${b.uid}/arrange`, { files: ['zzzzzzzzz'] })).status, 422, 'unknown pages are refused');
  r = await owner.api('PATCH', `books/${b.uid}`, { slug: 'summer', title: 'Summer', intro: 'Linen and clay.' }); is(r.json.slug, 'summer', 'a new link');
  is((await guest().get('/test-studio/spring-edit-2027')).headers.location, `${s.base}/test-studio/summer`, 'the old link leads to the new one');
  is((await owner.api('PATCH', `books/${b.uid}`, { slug: 'admin' })).status, 422, 'reserved links are refused');
  is((await guest().get(`/q/${b.uid}`)).headers.location, `${s.base}/test-studio/summer?s=qr`, 'the QR address never changes');
  r = await owner.api('POST', `books/${b.uid}/duplicate`, {}); is([r.status, r.json.status, r.json.pages, r.json.title], [200, 'draft', 5, 'Summer copy'], 'duplicate'); const copy = r.json.uid;
  is((await owner.api('GET', `books/${copy}`)).json.hotspots.length, 3, 'with its areas');
  is((await owner.api('DELETE', `books/${copy}`)).status, 200, 'delete'); is((await owner.api('GET', `books/${copy}`)).status, 404, 'and gone');
  r = await owner.api('GET', `books/${b.uid}/export`); ok(r.status === 200 && r.text.startsWith('<!doctype html>') && r.text.includes('data:image/png;base64,') && !/"\/media\//.test(r.text) && !r.text.includes('/open/track'), 'the offline copy holds its pages', r.text.slice(0, 200));

  section('Privacy');
  c = flip((await guest().get('/test-studio/summer')).text); const old = c.book.pages[0].m;
  is((await owner.api('PATCH', `books/${b.uid}`, { visibility: 'password' })).status, 422, 'a password is required');
  r = await owner.api('PATCH', `books/${b.uid}`, { visibility: 'password', password: 'terracotta', hint: 'Ask Asha' }); is([r.json.visibility, r.json.has_password, 'password' in r.json], ['password', true, false], 'protect with a password');
  const reader = guest(); r = await reader.get('/test-studio/summer'); c = flip(r.text);
  is([c.book.pages.length, c.locked.hint, r.text.includes('/media/')], [0, 'Ask Asha', false], 'a locked page gives nothing away');
  is([(await guest().get(old)).status, fs.existsSync(media(old)), (await guest().get(`/open/cover/${b.uid}.jpg`)).status], [404, false, 404], 'old picture addresses stop working, and so does the cover for emails');
  is((await reader.go('POST', '/open/unlock', { json: { book: b.uid, password: 'x' } })).status, 403, 'wrong password');
  r = await reader.go('POST', '/open/unlock', { json: { book: b.uid, password: 'terracotta' } }); is([r.status, r.json.data.book.pages.length], [200, 5], 'right password');
  is(flip((await reader.get('/test-studio/summer')).text).book.pages.length, 5, 'and it is remembered');
  is((await guest().get(`/oembed?url=${encodeURIComponent(s.base + '/test-studio/summer')}`)).status, 404, 'protected catalogues have no embed card');
  await owner.api('PATCH', `books/${b.uid}`, { visibility: 'public', access: { domains: ['https://www.shop.example/path', 'nope'] } });
  r = await guest().get('/test-studio/summer'); ok(r.headers['content-security-policy'].includes("frame-ancestors 'self' https://shop.example https://*.shop.example"), 'embedding can be limited to named sites');
  const soon = Math.floor(Date.now() / 1000) + 9000; await owner.api('PATCH', `books/${b.uid}`, { publish_at: soon, access: { domains: [] } }); r = await guest().get('/test-studio/summer'); ok(r.status === 404 && r.text.includes('opens on'), 'scheduled');
  await owner.api('PATCH', `books/${b.uid}`, { publish_at: null, expires_at: soon - 20000 }); is((await guest().get('/test-studio/summer')).status, 410, 'expired');
  await owner.api('PATCH', `books/${b.uid}`, { expires_at: null, visibility: 'unlisted' }); r = await guest().get('/test-studio/summer'); is([r.status, r.headers['x-robots-tag']], [200, 'noindex'], 'unlisted pages stay out of search engines');
  ok(!(await guest().get('/test-studio')).text.includes('/test-studio/summer'), 'and off the bookshelf');
  await owner.api('PATCH', `books/${b.uid}`, { visibility: 'public' });

  section('Statistics');
  c = flip((await guest().get('/test-studio/summer')).text); const beat = (over = {}) => guest().go('POST', '/open/track', { body: JSON.stringify({ b: b.uid, v: 'visit0000001', k: c.track.key, m: { tz: 'Asia/Calcutta', w: 390, touch: 1, ref: 'https://www.instagram.com/x', src: 'embed' }, e: [['open', 1, '', 0], ['view', 1, '9000', 0], ['view', 2, '4000', 0], ['view', 3, '4000', 0], ['click', 1, prod.id, 0], ['search', 0, 'Vase', 0]], ...over }), headers: { 'Content-Type': 'text/plain' } });
  is((await beat()).status, 204, 'a visit is recorded'); await beat({ e: [['stay', 1, '3000', 0]] }); await beat({ v: 'visit0000002', k: 'forged' });
  r = (await owner.api('GET', `books/${b.uid}/stats?days=7`)).json;
  is([r.total.visits, r.total.pages, r.total.seconds, r.devices[0], r.countries[0], r.sources[0], r.referrers[0]], [1, 3, 16, { name: 'phone', n: 1 }, { name: 'IN', n: 1 }, { name: 'embed', n: 1 }, { name: 'instagram.com', n: 1 }], 'who, where and how long; forged beats ignored');
  is([r.heat[0], r.spots[0]?.name, r.searches[0]], [{ page: 1, views: 1, seconds: 12, clicks: 1 }, 'Vase', { name: 'vase', n: 1 }], 'page by page');
  is([r.series.length, r.series[6].n], [7, 1], 'day by day');
  ok(!('track' in flip((await owner.get('/test-studio/summer')).text)), 'your own visits are not counted');
  ok((await owner.api('GET', `books/${b.uid}/stats.csv?days=7`)).text.startsWith('Page,Views'), 'CSV');
  r = await owner.api('POST', `books/${b.uid}/report`, { on: true }); is((await guest().get(new URL(r.json.report).pathname)).status, 200, 'a report link for the client'); await owner.api('POST', `books/${b.uid}/report`, { on: false }); is((await guest().get(new URL(r.json.report).pathname)).status, 404, 'that can be withdrawn');

  section('Enquiries');
  const ask = (json) => guest().go('POST', '/open/lead', { json });
  r = await ask({ book: b.uid, kind: 'enquiry', values: { name: '=HYPERLINK("x")', email: 'reader@example.com', phone: '+91 98765 43210', message: 'Price for 50?' }, items: [{ name: 'Vase', code: 'V-1', price: '₹1,200', qty: 2 }], page: 1, tz: 'Asia/Kolkata' }); is(r.status, 200, 'an enquiry arrives');
  is((await ask({ book: b.uid, kind: 'enquiry', values: { name: 'x', email: 'nope' } })).status, 422, 'a bad email is refused');
  r = (await owner.api('GET', 'leads')).json; is([r.total, r.items[0].items[0].qty, r.items[0].country, r.items[0].phone], [1, 2, 'IN', '+919876543210'], 'and shows in the list'); const lead = r.items[0].uid;
  r = await owner.api('GET', 'leads.csv'); ok(r.text.includes(`"'=HYPERLINK`), 'the spreadsheet cannot run formulas', r.text);
  await owner.api('PATCH', `leads/${lead}`, { status: 'done' }); is((await owner.api('GET', 'leads?status=new')).json.total, 0, 'mark as done');
  await owner.api('PATCH', `books/${b.uid}`, { gate: { enabled: true, when: 'page', page: 3, fields: [{ key: 'email', type: 'email', required: true, label: '' }, { key: 'city', type: 'select', label: 'City', options: ['Chennai', 'Kochi'] }] } });
  c = flip((await guest().get('/test-studio/summer')).text); is([c.gate.page, c.gate.fields[1].options], [3, ['Chennai', 'Kochi']], 'a reader form can be switched on');
  is((await ask({ book: b.uid, kind: 'gate', values: { city: 'Kochi' } })).status, 422, 'its required fields are checked'); is((await ask({ book: b.uid, kind: 'gate', values: { email: 'a@b.co', city: 'Kochi' } })).status, 200, 'and stored');

  section('Customers');
  let plans = (await owner.api('GET', 'plans')).json.plans; is(plans.length, 3, 'three starting plans'); const [starter, studio, brand] = plans;
  r = await owner.api('POST', 'customers', { name: 'Kumaran Silks', email: 'kumaran@example.com', person: 'Kumaran', plan: starter.uid, kind: 'trial' }); is([r.status, r.json.handle, r.json.billing.state, /\/reset\//.test(r.json.link)], [200, 'kumaran-silks', 'trial', true], 'add a customer with an invitation link'); const cust = r.json;
  const kum = guest(); const setUrl = new URL(cust.link).pathname; await kum.token(setUrl); r = await kum.go('POST', setUrl, { form: { _csrf: kum.csrf, password: 'silk and gold' } }); is(r.headers.location, '/admin', 'they choose a password'); await kum.token('/admin');
  is((await guest().get(setUrl)).text.includes('no longer works'), true, 'the invitation works once');
  r = (await kum.api('GET', 'boot')).json; is([r.role, r.account.name, r.workspaces.length, r.user.platform], ['admin', 'Kumaran Silks', 1, ''], 'they see only their own space');
  r = await kum.api('POST', 'books', { title: 'Kanchipuram' }); const kb = r.json; [r] = await fill(kum, kb.uid, 3); is(r.status, 200, 'they can add a flipbook');
  is([(await kum.api('GET', `books/${b.uid}`)).status, (await kum.api('PATCH', `books/${b.uid}`, { title: 'mine' })).status, (await kum.get(`/admin/preview/${b.uid}`)).status], [404, 404, 404], 'but never reach someone else’s');
  is([(await kum.api('GET', 'customers')).status, (await kum.api('GET', 'settings')).status, (await kum.api('GET', 'system')).status, (await kum.api('GET', 'plans')).status], [403, 403, 403, 403], 'nor the studio’s pages');
  r = await kum.go('GET', '/api/boot', { headers: { 'X-Workspace': boot.account.uid } }); is(r.json.account.name, 'Kumaran Silks', 'asking for another workspace changes nothing');
  is((await kum.api('PATCH', `books/${kb.uid}`, { gate: { enabled: true } })).status, 402, 'features outside the plan are refused');
  is((await kum.api('PATCH', 'account', { domain: 'catalogue.kumaran.example' })).status, 402, 'own domain needs the right plan');
  await kum.api('PATCH', `books/${kb.uid}`, { status: 'live' }); r = await guest().get('/kumaran-silks/kanchipuram'); is([r.status, flip(r.text).credit?.text], [200, 'Made with Test Studio'], 'their catalogue is online with a small credit');
  for (let i = 0; i < 4; i++) await kum.api('POST', 'books', { title: 'More ' + i }); is((await kum.api('POST', 'books', { title: 'One too many' })).status, 402, 'the plan’s limit holds');
  is((await kum.api('PATCH', 'account', { handle: 'login' })).status, 422, 'reserved names are refused'); is((await kum.api('PATCH', 'account', { handle: 'test-studio' })).status, 422, 'taken names are refused');
  r = await kum.api('PATCH', 'account', { handle: 'kumaran', brand: { accent: '#7a1f3d', whatsapp: '+91 90000 00000', website: 'javascript:x' } }); is([r.json.handle, r.json.brand.accent, r.json.brand.website], ['kumaran', '#7a1f3d', ''], 'they can change their name and colours'); is(flip((await guest().get('/kumaran/kanchipuram')).text).settings.accent, '#7a1f3d', 'and flipbooks made before follow the new colour');
  is((await guest().get('/kumaran-silks/kanchipuram?page=2')).headers.location, '/kumaran/kanchipuram?page=2', 'old links still work');
  r = await owner.api('GET', 'books', undefined, { headers: { 'X-Workspace': cust.uid } }); is(r.json.books.length, 5, 'the studio can open a customer’s workspace');

  section('Team');
  await owner.api('POST', `customers/${cust.uid}/plan`, { kind: 'free', plan: brand.uid }); r = await kum.api('POST', 'team', { email: 'priya@example.com', name: 'Priya', role: 'viewer' }); is([r.status, r.json.people.length], [200, 2], 'invite a colleague');
  const pri = guest(); const pl = new URL(r.json.link).pathname; await pri.token(pl); await pri.go('POST', pl, { form: { _csrf: pri.csrf, password: 'another pass 1' } }); await pri.token('/admin');
  is([(await pri.api('GET', 'books')).status, (await pri.api('POST', 'books', { title: 'no' })).status, (await pri.api('GET', 'team')).status], [200, 403, 403], 'viewers can look but not change');
  const me = (await kum.api('GET', 'team')).json.people.find((p) => p.you); is((await kum.api('DELETE', `team/${me.uid}`)).status, 422, 'the last admin stays');

  section('Email');
  const post = await postbox(), way = (link) => new URL(link).pathname, dead = async (link) => (await guest().get(way(link))).text.includes('no longer works');
  const choose = async (link, password) => { const c = guest(); await c.token(way(link)); await c.go('POST', way(link), { form: { _csrf: c.csrf, password } }); await c.token('/admin'); return c; };
  await owner.api('PATCH', 'settings', { mail_driver: 'smtp', smtp_host: '127.0.0.1', smtp_port: post.port, smtp_secure: 'none', smtp_user: 'studio', smtp_pass: 's3cret pass', mail_from: 'hello@studio.example', mail_name: 'Silks, "Gold" & Co' });
  r = await owner.api('POST', 'settings/mail-test', {}); let mail = await post.next('owner@example.com'); is([r.status, mail.user, mail.pass, mail.head.from], [200, 'studio', 's3cret pass', '"Silks, \\"Gold\\" & Co" <hello@studio.example>'], 'a test message goes out, with the name in quotes');
  const tamil = 'குமரன் சில்க்ஸ் பட்டு நிலையம், காஞ்சிபுரம் 🪔🪔🪔🪔🪔🪔🪔🪔🪔🪔🪔🪔'; await owner.api('PATCH', 'settings', { mail_name: tamil }); await owner.api('POST', 'settings/mail-test', {}); mail = await post.next('owner@example.com');
  ok(mail.sender === `${tamil} <hello@studio.example>` && mail.head.from.split(/\s+/).every((w) => w.length <= 75), 'names in other scripts arrive whole', mail.sender); await owner.api('PATCH', 'settings', { mail_name: '' });
  r = await owner.api('POST', 'customers', { name: 'Nila Homes', email: 'nila@example.com', person: 'Nila <b>', plan: brand.uid, kind: 'free' }); const nilaHomes = r.json; mail = await post.next('nila@example.com'); ok(mail.link?.includes('/reset/') && mail.link !== r.json.link && mail.html.includes('Nila &lt;b&gt;'), 'an invitation is emailed', mail.text);
  const nila = await choose(mail.link, 'moon and river'); is((await nila.api('GET', 'boot')).json.user.verified, true, 'a link from the mailbox confirms the address');
  const team = (c, email, name = 'Someone') => c.api('POST', 'team', { email, name, role: 'editor' });
  r = await team(kum, 'sara@example.com'); const shown = r.json.link; ok(shown && r.json.sent, 'whoever invites somebody first can also pass the link on'); r = await team(nila, 'sara@example.com'); is([r.status, r.json.link, r.json.sent, r.json.waiting], [200, null, true, true], 'for the next one it goes to the mailbox alone'); is(await dead(shown), true, 'and the first link ends');
  const sara = r.json.people.find((p) => p.email === 'sara@example.com').uid; is([(await kum.api('POST', `team/${sara}/link`, {})).status, (await nila.api('POST', `team/${sara}/link`, {})).status, (await owner.api('POST', `team/${sara}/link`, {}, { headers: { 'X-Workspace': nilaHomes.uid } })).status], [422, 422, 200], 'only the studio can make another');
  r = await team(kum, 'dev@example.com'); const early = r.json.link, dev = r.json.people.find((p) => p.email === 'dev@example.com').uid; r = await owner.api('POST', 'staff', { email: 'dev@example.com', name: 'Dev', platform: 'staff' }); is([r.status, await dead(early), (await kum.api('POST', `team/${dev}/link`, {})).status], [200, true, 422], 'nobody can slip into the studio through an old invitation'); await owner.api('DELETE', `staff/${dev}`);
  const fake = await choose((await team(kum, 'lila@example.com')).json.link, 'not really lila'); is((await fake.api('GET', 'boot')).json.user.verified, false, 'a link passed on by hand confirms nothing');
  is([(await team(nila, 'lila@example.com')).status, (await owner.api('POST', 'staff', { email: 'lila@example.com', platform: 'staff' })).status], [422, 422], 'such an account gets no further access');
  const forgot = async (email) => { const c = guest(); await c.token('/forgot'); return (await c.go('POST', '/forgot', { form: { _csrf: c.csrf, email } })).text.replaceAll(email, '').replace(/value="[^"]*"/g, ''); }; const same = await forgot('lila@example.com') === await forgot('nobody@example.com'); mail = await post.next('lila@example.com', /new password/); ok(same && mail.link && !post.all.some((m) => m.to === 'nobody@example.com'), 'a forgotten password: the page does not tell who has an account');
  const lila = await choose(mail.link, 'the real lila 1'); is([(await fake.api('GET', 'boot')).status, (await lila.api('GET', 'boot')).json.user.verified, await dead(mail.link)], [401, true, true], 'the owner of the mailbox takes the account back'); r = await team(nila, 'lila@example.com'); is([r.status, r.json.link, r.json.waiting], [200, null, false], 'and can be invited again');
  r = await pri.api('POST', 'me/confirm', {}); mail = await post.next('priya@example.com', /Confirm/); is([r.json.sent, await dead(mail.link.replace('/confirm/', '/reset/')), (await guest().get(way(mail.link))).text.includes('is confirmed'), (await pri.api('GET', 'boot')).json.user.verified], [true, true, true, true], 'confirm an address later'); is(await dead('http://x/confirm/abcdefghijklmnopqrstuvwxyz'), true, 'made-up links do nothing');
  await pri.api('PATCH', 'me', { email: 'priya.new@example.com', current: 'another pass 1' }); mail = await post.next('priya.new@example.com', /Confirm/); is([(await pri.api('GET', 'boot')).json.user.verified, !!mail.link], [false, true], 'a new address has to be confirmed again');
  await ask({ book: kb.uid, kind: 'enquiry', values: { name: 'Ravi, Sons', email: 'ravi@example.com', message: 'Hello <i>there</i>' }, items: [{ name: 'Saree', code: 'K-7', price: '₹18,000', qty: 3 }] }); mail = await post.next('kumaran@example.com', /Enquiry/); ok(mail.subject === 'Enquiry from Ravi, Sons' && mail.head['reply-to'] === 'ravi@example.com' && mail.text.includes('3 × Saree K-7') && mail.html.includes('&lt;i&gt;there') && !mail.html.includes('<i>there'), 'an enquiry reaches the customer, and a reply reaches the reader', mail.text);

  section('Notes');
  const mode = async (m) => { const f = (await kum.api('GET', `books/${kb.uid}`)).json; await kum.api('PATCH', `books/${kb.uid}`, { settings: { ...f.settings, notes: { ...f.settings.notes, mode: m } } }); return flip((await guest().get('/kumaran/kanchipuram')).text).api.notes; };
  const mark = (id, page, kind = 'pen', over = {}) => ({ id, page, kind, color: '#2563c9', pts: [0.1, 0.1, 0.4, 0.3], ...over }), ann = 'annreader000000001', ben = 'benreader000000002', leave = (reader, o = {}) => guest().go('POST', '/open/notes', { json: { book: kb.uid, reader, ...o } }), tell = (x) => x.json.items.map((n) => [n.page, n.kind, n.mine]);
  is([await mode('private'), (await leave(ann, { add: [mark('notea001', 1)] })).status], [undefined, 404], 'private notes never reach the server'); ok((await mode('studio')).startsWith('/open/notes'), 'the reader learns where to send them');
  r = await leave(ann, { name: 'Ann <b>', add: [mark('notea001', 1), mark('notea002', 1), mark('notea003', 2, 'text', { pts: [0.5, 0.5], text: 'Wrong price <script>' }), mark('notea004', 9), mark('notea005', 1, 'virus'), mark('x', 1), mark('notea006', 1, 'pen', { pts: ['a'] }), 'no'] });
  is([r.status, tell(r), r.json.items[2].text], [200, [[1, 'pen', true], [1, 'pen', true], [2, 'text', true]], 'Wrong price <script>'], 'notes arrive, impossible ones are left out');
  mail = await post.next('kumaran@example.com', /notes/); ok(mail.subject === 'Ann <b> left notes in “Kanchipuram”' && mail.html.includes('Ann &lt;b&gt;') && mail.link?.endsWith(`/admin/books/${kb.uid}#notes`), 'an email tells about them', mail.subject + mail.link);
  is([tell(await leave(ann, { add: [mark('notea001', 1), mark('notea007', 3)] })).length, tell(await leave(ann, { drop: ['notea007'] })).length, (await leave(ben)).json.items, tell(await leave(ben, { drop: ['notea001'], add: [mark('notea002', 3)] }))], [4, 3, [], []], 'sent twice they count once, and other readers neither see nor change them'); is(post.all.some((m) => m.to === 'kumaran@example.com'), false, 'one email an hour is enough');
  await mode('shared'); is([tell(await leave(ben)), JSON.stringify((await leave(ben)).json).includes('annreader')], [[[1, 'pen', false], [1, 'pen', false], [2, 'text', false]], false], 'shared notes are for everybody');
  const waits = async () => [(await kum.api('GET', 'books')).json.books.find((x) => x.uid === kb.uid).notes, (await kum.api('GET', 'home')).json.notes[0]?.notes]; r = (await kum.api('GET', `books/${kb.uid}/notes`)).json; is([r.notes?.length ?? r.items?.length, await waits()], [3, [2, 2]], 'the editor lists them; strokes made in one go count as one');
  is([(await kum.api('PATCH', `books/${kb.uid}/notes`, { ids: ['notea001', 'notea002'], done: true })).json, (await kum.api('DELETE', `books/${kb.uid}/notes?only=done`)).json, tell(await leave(ann)).length], [{ waiting: 1 }, { waiting: 1 }, 1], 'tick off, and clear what is done');
  is([(await owner.api('DELETE', `books/${kb.uid}/notes`, { ids: ['notea003'] })).status, (await pri.api('DELETE', `books/${kb.uid}/notes`, { ids: ['notea003'] })).status, tell(await leave(ann)).length], [404, 403, 1], 'strangers and viewers cannot'); is([(await kum.api('DELETE', `books/${kb.uid}/notes`, { ids: ['notea003'] })).json, await waits()], [{ waiting: 0 }, [0, undefined]], 'remove one');

  section('By invitation');
  r = await kum.api('PATCH', `books/${kb.uid}`, { visibility: 'password', access: { by: 'email', people: ['Meera@Brand.example', '@kolam.example', 'nonsense', '@x'] } }); is([r.status, r.json.access.people, r.json.invited], [200, ['meera@brand.example', '@kolam.example'], true], 'only people on a list');
  const meera = guest(); c = flip((await meera.get('/kumaran/kanchipuram')).text); is([c.book.pages.length, c.locked.by ?? !!c.locked.code, JSON.stringify(c).includes('meera@')], [0, true, false], 'the page asks for an email address and does not say who is invited');
  const ring = (email) => guest().go('POST', '/open/code', { json: { book: kb.uid, email } }), enter = (who, email, code) => who.go('POST', '/open/unlock', { json: { book: kb.uid, email, code } });
  is([(await ring('stranger@example.com')).text, (await ring('meera@brand.example')).text, (await ring('nope')).status], ['{"ok":true}', '{"ok":true}', 422], 'the answer is the same for everybody'); mail = await post.next('meera@brand.example'); const digits = mail.subject.match(/^\d{6}/)?.[0]; ok(digits && mail.text.includes(digits) && mail.head.from.startsWith('"Kumaran Silks"') && mail.html.includes('#7a1f3d') && !mail.html.includes('Test Studio'), 'the code comes by email, in the customer’s name and colour', mail.subject + ' ' + mail.sender);
  is([(await enter(guest(), 'meera@brand.example', '000000')).status, (await enter(guest(), 'stranger@example.com', digits)).status, (await enter(meera, 'Meera@brand.example', digits)).json?.data?.book.pages.length], [403, 403, 3], 'it opens the catalogue for that address only'); is([flip((await meera.get('/kumaran/kanchipuram')).text).book.pages.length, post.all.some((m) => m.to === 'stranger@example.com')], [3, false], 'and is remembered');
  await ring('anyone@kolam.example'); ok(/^\d{6}/.test((await post.next('anyone@kolam.example')).subject), 'a whole company can be invited'); const tries = []; for (let i = 0; i < 10; i++) tries.push((await enter(guest(), 'anyone@kolam.example', '00000' + i)).status); is([tries[0], tries.at(-1)], [403, 429], 'guessing ends quickly');
  await kum.api('PATCH', `books/${kb.uid}`, { access: { by: 'email', people: ['@kolam.example'] } }); is(flip((await meera.get('/kumaran/kanchipuram')).text).book.pages.length, 0, 'off the list, the door closes again'); await kum.api('PATCH', `books/${kb.uid}`, { visibility: 'public', access: { by: 'password', people: [] } }); await mode('off');

  section('Own domain');
  r = await kum.api('PATCH', 'account', { domain: 'https://www.catalogue.kumaran.example/' }); is(r.json.domain, 'catalogue.kumaran.example', 'save a domain');
  r = await guest().get('/kanchipuram', { host: 'catalogue.kumaran.example', headers: { 'X-Forwarded-Proto': 'https' } }); c = flip(r.text); is([r.status, c?.links.share, c?.credit], [200, 'https://catalogue.kumaran.example/kanchipuram', undefined], 'catalogues answer on it, without our name');
  is((await guest().get('/kumaran/kanchipuram')).headers.location, 'https://catalogue.kumaran.example/kanchipuram', 'and it becomes the main address');
  is((await guest().get('/kumaran/kanchipuram?embed=1')).status, 200, 'existing embeds keep working');
  ok((await guest().get('/', { host: 'catalogue.kumaran.example' })).text.includes('Kumaran Silks'), 'its first page is their bookshelf');
  is((await guest().get('/admin', { host: 'catalogue.kumaran.example' })).headers.location, `${s.base}/admin`, 'signing in happens on ours');
  await kum.api('PATCH', 'account', { domain: '' });

  section('Shelves');
  const own = (await kum.api('GET', 'books')).json.books; r = await kum.api('POST', 'shelves', { title: 'Bridal', visible: true, books: [kb.uid, b.uid] }); is([r.status, r.json.slug, r.json.books], [200, 'bridal', [kb.uid]], 'a shelf holds only your own flipbooks');
  ok((await guest().get('/kumaran/shelf/bridal')).text.includes('Kanchipuram'), 'the shelf has its own page'); is((await kum.api('DELETE', `shelves/${r.json.uid}`)).status, 200, 'delete a shelf'); ok(own.length === 5, 'nothing else changes');

  r = await kum.api('POST', 'shelves', { title: 'Trade only', visible: false, books: [kb.uid] }); const quietShelf = r.json; r = await guest().get('/kumaran/shelf/trade-only'); is([r.status, r.text.includes('Kanchipuram'), r.headers['x-robots-tag']], [200, true, 'noindex'], 'a hidden shelf opens for people with its link'); ok(!(await guest().get('/kumaran')).text.includes('Trade only'), 'and is not shown on the bookshelf'); await kum.api('DELETE', `shelves/${quietShelf.uid}`);
  for (const u of ['/kumaran/not-here', '/kumaran/shelf/not-here', '/kumaran/kanchipuram/more']) { r = await guest().get(u); ok(r.status === 404 && r.text.includes('href="' + s.base + '/kumaran"'), 'a wrong address leads back to the customer: ' + u, r.text.match(/<a [^>]*>/)?.[0]); }
  r = await owner.api('GET', `books/${kb.uid}`, undefined, { headers: { 'X-Workspace': boot.account.uid } }); is([r.status, r.json.workspace], [404, cust.uid], 'the owner is told which workspace a flipbook belongs to'); is((await kum.api('GET', `books/${b.uid}`)).json.workspace, undefined, 'a customer is not');
  is([(await piece(kum, kb.uid, 0, 0, 3000, '&done=1')).status, (await piece(kum, kb.uid, 1, 3000, 5009, '&done=1')).status, (await piece(kum, kb.uid, 1, 3000, 5009, '&done=1')).status], [200, 200, 200], 'its last piece may come twice as well');
  r = await kum.api('GET', `books/${kb.uid}`); is([r.json.source?.size, r.json.pages], [5009, 3], 'the original can follow after the pages'); r = await kum.api('GET', `books/${kb.uid}/source`); ok(r.status === 200 && r.buf.equals(pdf), 'and comes back unchanged');

  section('Billing');
  await owner.api('PATCH', 'settings', { upi_id: 'studio@upi', seller_gstin: '33ABCDE1234F1Z5', seller_state: 'Tamil Nadu', seller_name: 'Test Studio LLP' });
  r = (await kum.api('GET', 'billing')).json; is([r.upi.id, r.plans.length, r.plans[1].due.monthly.total, r.plans[1].due.monthly.lines.length], ['studio@upi', 3, 176882, 2], 'prices with GST');
  r = await kum.api('POST', 'billing/claim', { plan: studio.uid, cycle: 'monthly', method: 'upi', ref: 'UTR123' }); is([r.status, r.json.payments[0].status], [200, 'pending'], 'a customer reports a UPI payment');
  r = (await owner.api('GET', 'payments')).json; is([r.payments[0].account, r.payments[0].plan, r.payments[0].note], ['Kumaran Silks', 'Studio', 'UTR123'], 'the studio sees it'); const claim = r.payments[0].uid;
  is((await kum.api('POST', `payments/${claim}/confirm`, {})).status, 403, 'customers cannot confirm their own payment');
  r = (await owner.api('POST', `payments/${claim}/confirm`, {})).json; ok(/^DC\/\d\d-\d\d\/0001$/.test(r.payments[0].number), 'confirming creates invoice 1', r.payments[0].number); is((await owner.api('POST', `payments/${claim}/confirm`, {})).status, 409, 'only once');
  r = (await kum.api('GET', 'account')).json; is([r.billing.state, r.billing.plan.name, Math.round((r.billing.until - Date.now() / 1000) / 86400) > 27], ['active', 'Studio', true], 'the plan runs for a month'); const until = r.billing.until;
  r = (await owner.api('POST', `customers/${cust.uid}/payment`, { plan: studio.uid, cycle: 'yearly', method: 'bank', note: 'NEFT' })).json; ok(r.billing.until > until + 364 * 86400, 'paying early adds to the time left');
  const inv = r.payments[0].invoice; r = await kum.get(inv); ok(r.status === 200 && r.text.includes('CGST 9%') && r.text.includes('33ABCDE1234F1Z5'), 'a GST invoice'); is((await guest().get(inv)).status, 302, 'not for strangers'); is((await pri.get(inv)).status, 404, 'nor for viewers');
  s.sql('UPDATE subscriptions SET period_end=? WHERE account_id=(SELECT id FROM accounts WHERE uid=?)', Math.floor(Date.now() / 1000) - 3600, cust.uid);
  is([(await kum.api('GET', 'account')).json.billing.state, (await guest().get('/kumaran/kanchipuram')).status], ['due', 200], 'a missed renewal has a grace period');
  s.sql('UPDATE subscriptions SET period_end=? WHERE account_id=(SELECT id FROM accounts WHERE uid=?)', Math.floor(Date.now() / 1000) - 86400 * 9, cust.uid);
  is([(await kum.api('GET', 'account')).json.billing.state, (await guest().get('/kumaran/kanchipuram')).status, (await kum.api('POST', 'books', { title: 'x' })).status], ['lapsed', 503, 402], 'then the catalogues pause');
  is((await kum.api('GET', 'books')).status, 200, 'but nothing is lost'); await owner.api('PATCH', 'settings', { lapse: 'brand' }); is((await guest().get('/kumaran/kanchipuram')).status, 200, 'or stay online with our name, if you prefer'); await owner.api('PATCH', 'settings', { lapse: 'pause' });
  await owner.api('POST', `customers/${cust.uid}/plan`, { kind: 'free', plan: studio.uid }); await owner.api('PATCH', `customers/${cust.uid}`, { status: 'suspended' }); is((await guest().get('/kumaran/kanchipuram')).status, 503, 'the studio can pause a customer'); await owner.api('PATCH', `customers/${cust.uid}`, { status: 'active' });

  section('Razorpay');
  const calls = []; const now = () => Math.floor(Date.now() / 1000); const subs = {};
  razorpay = (q, a) => { let d = ''; q.on('data', (x) => { d += x; }); q.on('end', () => { const j = d ? JSON.parse(d) : {}; calls.push([q.method, q.url, j]); const send = (o, st = 200) => { a.writeHead(st, { 'Content-Type': 'application/json' }); a.end(JSON.stringify(o)); }; if (q.headers.authorization !== 'Basic ' + Buffer.from('rzp_test:sekret').toString('base64')) return send({ error: { description: 'Authentication failed' } }, 401); if (q.url === '/plans') return send({ id: 'plan_' + calls.length }); if (q.method === 'POST' && q.url === '/subscriptions') { const id = 'sub_' + calls.length; subs[id] = { id, status: 'created', notes: j.notes, plan_id: j.plan_id, start_at: j.start_at || null, current_start: now(), current_end: now() + 30 * 86400 }; return send(subs[id]); } const m = q.url.match(/^\/subscriptions\/(\w+)(\/cancel)?$/); return m && subs[m[1]] ? send(subs[m[1]]) : send({}, 404); }); };
  await owner.api('PATCH', 'settings', { razorpay_on: true, razorpay_key: 'rzp_test', razorpay_secret: 'sekret', razorpay_webhook: 'hooksecret' });
  r = await owner.api('GET', 'settings'); is([r.json.settings.razorpay_secret, r.json.settings.razorpay_webhook, r.json.settings.smtp_pass, r.text.includes('s3cret')], [true, true, true, false], 'secrets never come back');
  s.sql("UPDATE subscriptions SET provider='manual', status='trial', period_end=? WHERE account_id=(SELECT id FROM accounts WHERE uid=?)", now() - 60, cust.uid);
  r = await kum.api('POST', 'billing/checkout', { plan: studio.uid, cycle: 'monthly' }); is([r.status, r.json.key, r.json.amount], [200, 'rzp_test', 176882], 'checkout opens'); const sub = r.json.subscription_id;
  const sign = (p) => crypto.createHmac('sha256', 'sekret').update(p + '|' + sub).digest('hex');
  is((await kum.api('POST', 'billing/confirm', { razorpay_payment_id: 'pay_1', razorpay_subscription_id: sub, razorpay_signature: 'bad' })).status, 422, 'a forged confirmation is refused');
  r = await kum.api('POST', 'billing/confirm', { razorpay_payment_id: 'pay_1', razorpay_subscription_id: sub, razorpay_signature: sign('pay_1') }); is([r.status, r.json.billing.state, r.json.billing.provider], [200, 'active', 'razorpay'], 'a signed one starts the plan');
  const hook = (event, pay, over = {}) => { const raw = JSON.stringify({ event, payload: { subscription: { entity: { ...subs[sub], ...over } }, payment: { entity: { id: pay, amount: 176882 } } } }); return guest().go('POST', '/open/razorpay', { body: raw, headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': crypto.createHmac('sha256', 'hooksecret').update(raw).digest('hex') } }); };
  is((await hook('subscription.charged', 'pay_1')).status, 200, 'the webhook for the same payment'); const count = () => (s.sql("SELECT COUNT(*) n FROM payments WHERE provider_id LIKE 'pay_%'"))[0].n; is(+count(), 1, 'does not count it twice');
  await hook('subscription.charged', 'pay_2', { current_start: now() + 30 * 86400, current_end: now() + 60 * 86400 }); r = (await kum.api('GET', 'account')).json; is([+count(), Math.round((r.billing.until - now()) / 86400)], [2, 60], 'a renewal extends the plan');
  is((await guest().go('POST', '/open/razorpay', { json: { event: 'subscription.charged' } })).status, 400, 'unsigned webhooks are refused');
  r = await kum.api('POST', 'billing/cancel', {}); is([r.json.billing.ending, calls.at(-1)[1]], [true, `/subscriptions/${sub}/cancel`], 'cancelling stops the renewals'); mock.close();

  section('Sign-up');
  const nu = guest(); await nu.token('/signup'); const form = { _csrf: nu.csrf, brand: 'Meera Clay', handle: 'meera', name: 'Meera', email: 'meera@example.com', password: 'clay and water', plan: studio.uid, website: '' };
  r = await nu.go('POST', '/signup', { form: { ...form, website: 'http://spam' } }); is(r.status, 422, 'robots are turned away'); r = await nu.go('POST', '/signup', { form: { ...form, handle: 'kumaran' } }); ok(r.status === 422 && r.text.includes('taken'), 'a taken link is reported');
  r = await nu.go('POST', '/signup', { form }); ok(r.status === 200 && r.text.includes('on the list'), 'new accounts wait for approval'); mail = await post.next('owner@example.com', /Approve/); ok(mail.subject.includes('Meera Clay'), 'the studio hears about it', mail.subject); is((await nu.login('meera@example.com', 'clay and water')).status, 403, 'they cannot sign in yet');
  r = (await owner.api('GET', 'customers')).json.customers; is([r[0].name, r[0].status], ['Meera Clay', 'pending'], 'they are first in the list'); is((await guest().get('/meera')).status, 503, 'and not public'); await owner.api('POST', `customers/${r[0].uid}/approve`, {}); is((await nu.login('meera@example.com', 'clay and water')).status, 302, 'after approval they can'); mail = await post.next('meera@example.com', /ready/); is((await guest().get(way(mail.link))).text.includes('is confirmed'), true, 'the welcome message confirms their address');
  is((await nu.api('GET', 'boot')).json.account.billing.state, 'trial', 'with their trial running'); await owner.api('PATCH', 'settings', { signup: 'closed' }); ok((await guest().get('/signup')).text.includes('invitation'), 'sign-up can be closed'); await owner.api('PATCH', 'settings', { signup: 'open' });
  is((await owner.api('DELETE', `customers/${r[0].uid}`, { confirm: 'wrong' })).status, 422, 'deleting asks for the name'); is((await owner.api('DELETE', `customers/${r[0].uid}`, { confirm: 'Meera Clay' })).status, 200, 'then removes everything'); is((await nu.api('GET', 'boot')).status, 401, 'and signs them out');

  const op = guest(); await op.token('/signup'); r = await op.go('POST', '/signup', { form: { ...form, _csrf: op.csrf, brand: 'Open Door', handle: 'open-door', email: 'open@example.com' } }); mail = await post.next('open@example.com', /Confirm/); is([r.status, way(mail.link).startsWith('/confirm/')], [302, true], 'with sign-up open they start at once and confirm later');
  post.close(); await owner.api('PATCH', 'settings', { mail_driver: 'off' });

  section('Files');
  r = await owner.api('POST', 'assets', undefined, { files: { file: png(60, 40) } }); is([r.status, (await guest().get(r.json.url)).status], [200, 200], 'upload a picture');
  is((await owner.api('POST', 'assets', undefined, { files: { file: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>') } })).status, 422, 'SVG and scripts are refused'); is((await owner.api('DELETE', `assets/${r.json.uid}`)).status, 200, 'delete it'); is((await guest().get(r.json.url)).status, 404, 'and it is gone');

  const tune = silence(12), send = (i, of, at, body, id = 'uploadtune01', name = 'Evening raga.mp3') => owner.api('POST', `assets/media?id=${id}&i=${i}&of=${of}&at=${at}&name=${encodeURIComponent(name)}`, undefined, raw(body)), cut = 20000;
  is([(await send(0, 2, 0, tune.subarray(0, cut))).json, (await send(0, 2, 0, tune.subarray(0, cut))).json, (await send(1, 2, cut + 9, tune.subarray(cut))).status], [{ file: null }, { file: null }, 409], 'a sound arrives in pieces'); r = await send(1, 2, cut, tune.subarray(cut)); const song = r.json.file; is([song?.name, song?.bytes, (await send(1, 2, cut, tune.subarray(cut))).json.file?.url === song?.url], ['Evening raga.mp3', tune.length, true], 'a last piece sent twice gives the same file');
  r = await guest().get(song.url); is([r.status, r.headers['content-type'], r.buf.equals(tune)], [200, 'audio/mpeg', true], 'it plays unchanged'); is([(await owner.api('GET', 'assets')).json.assets.length, (await owner.api('GET', 'assets?kind=media')).json.assets.map((x) => x.uid)], [0, [song.uid]], 'and is kept apart from the pictures');
  is([(await send(0, 1, 0, Buffer.from('<html><script>alert(1)</script></html>'), 'uploadevil01', 'song.mp3')).status, (await send(0, 1, 0, Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from('ftypqt  '), Buffer.alloc(40)]), 'uploadevil02', 'film.mov')).status, (await send(0, 1, 0, tune, '../../up')).status, (await kum.api('DELETE', `assets/${song.uid}`)).status], [422, 422, 400, 404], 'other files, odd names and other customers are refused');
  const with_ = async (src) => { const f = (await owner.api('GET', `books/${b.uid}`)).json; return (await owner.api('PATCH', `books/${b.uid}`, { settings: { ...f.settings, music: { src, volume: 9, loop: true, from: 2, to: 3 } } })).json.settings.music; };
  is([(await with_('https://evil.example/x.mp3')).src, (await with_('/media/../config.php')).src, await with_(song.url)], ['', '', { src: song.url, volume: 1, loop: true, from: 2, to: 3 }], 'music comes from your own uploads'); r = await owner.api('GET', `books/${b.uid}/export`); ok(r.text.includes('data:audio/mpeg;base64,') && !r.text.includes(song.url), 'the offline copy takes it along');
  await owner.api('DELETE', `assets/${song.uid}`); is((await guest().get(song.url)).status, 404, 'delete it'); await with_('');

  section('Website');
  for (const p of ['/', '/library', '/pricing', '/login', '/signup', '/forgot', '/test-studio', '/favicon.svg', '/manifest.webmanifest', '/robots.txt', '/sitemap.xml', '/embed.js']) { r = await guest().get(p); is(r.status, 200, p); }
  ok((await guest().get('/sitemap.xml')).text.includes('/test-studio/summer'), 'the sitemap lists public catalogues'); r = await guest().get(`/oembed?url=${encodeURIComponent(s.base + '/test-studio/summer')}`); ok(r.json?.html?.includes('?embed=1'), 'oEmbed'); is((await guest().get('/nothing-here')).status, 404, 'unknown addresses');
  await owner.api('PATCH', 'settings', { name: 'Atelier', content: { hero_title: 'Hello <b>there</b>' }, terms: '# Payment\n\nPay on time.' }); r = await guest().get('/'); ok(r.text.includes('Hello &lt;b&gt;there&lt;/b&gt;') && r.text.includes('Atelier'), 'the copy can be edited');
  const parts = async (v) => { await owner.api('PATCH', 'settings', v); return [...(await guest().get('/')).text.matchAll(/<div class="demo[^>]*><div class="demo-text"><h3>([^<]*)/g)].map((m) => m[1]); };
  is(await parts({ home_parts: ['notes', 'zoom', 'made-up', 7], content: { zoom_title: 'Closer <i>' } }), ['Closer &lt;i&gt;', 'Hand them the red pen'], 'the parts of the home page can be chosen and reworded'); is(await parts({ home_parts: [] }), [], 'or all be left out'); is((await parts({ home_parts: ['zoom', 'shop', 'report', 'notes', 'name'], content: {} })).length, 5, 'and brought back');
  ok((await guest().get('/terms')).text.includes('<h2>Payment</h2>'), 'so can the terms');
  for (const p of ['home', 'stats', 'shelves', 'assets', 'team', 'billing', 'staff', 'system', 'payments', 'customers', `customers/${cust.uid}`]) { r = await owner.api('GET', p); is(r.status, 200, 'GET ' + p); }
  r = await owner.api('GET', 'system/backup'); ok(r.status === 200 && r.buf.length > 5000, 'backup'); const kept = path.join(s.data, 'tmp', 'kept'); fs.writeFileSync(kept, r.buf); fs.chmodSync(kept, 0o644);
  const rows = () => JSON.stringify(['accounts', 'users', 'books', 'pages', 'leads', 'payments'].map((t) => s.sql(`SELECT COUNT(*) n FROM ${t}`)[0].n)), before = rows();
  if (mysql) { await owner.api('PATCH', 'settings', { name: 'Changed later' }); s.sql('DELETE FROM pages'); s.sql('DROP TABLE hotspots'); s.php('Cut\\Core\\App::db()->pdo->exec(file_get_contents($argv[1]));', kept); is([rows(), (await owner.api('GET', 'boot')).json.site.name], [before, 'Atelier'], 'importing it brings everything back'); }
  else is(s.php('$d = new PDO("sqlite:" . $argv[1]); echo json_encode([$d->query("PRAGMA integrity_check")->fetchColumn(), (string) json_encode(array_map(fn ($t) => (int) $d->query("SELECT COUNT(*) FROM $t")->fetchColumn(), ["accounts", "users", "books", "pages", "leads", "payments"]))]);', kept), JSON.stringify(['ok', before]), 'the copy is complete');
  s.sql("UPDATE settings SET value='1' WHERE name='schema'"); const olds = await Promise.all(Array.from({ length: 6 }, () => guest().get('/'))); is([olds.map((x) => x.status), s.sql("SELECT value FROM settings WHERE name='schema'")[0].value], [[200, 200, 200, 200, 200, 200], '3'], 'an older backup in newer tables updates itself');
  s.sql("UPDATE settings SET value='1' WHERE name='schema'"); s.sql('ALTER TABLE users DROP COLUMN verified'); s.sql('DROP TABLE notes'); await guest().get('/'); is((await guest().login('owner@example.com', 'long enough 1')).status, 302, 'so does an older database, while people visit');

  const flood = []; for (let i = 0; i < 10; i++) flood.push(...(await Promise.all(Array.from({ length: 10 }, () => guest().go('POST', '/open/lead', { json: { book: b.uid, kind: 'gate', values: { email: 'a@b.co' } } })))).map((x) => x.status)); ok(flood.slice(0, 40).every((x) => x === 200) && flood.at(-1) === 429, 'a busy stall can send forms, a flood cannot', flood.join(' '));
  ok(!/\[[0-9a-f]{7}\]/.test(s.log()), 'no unexpected errors in the log', s.log());
} catch (x) {
  ok(false, 'stopped early', x.stack);
  console.log(s.log().slice(-1500));
} finally {
  globalThis.LOG = s.log();
  for (const r of s.sql('SELECT token FROM books')) fs.rmSync(path.join(root, 'public/media', r.token), { recursive: true, force: true });
  for (const r of s.sql('SELECT uid FROM accounts')) fs.rmSync(path.join(root, 'public/media/a', r.uid), { recursive: true, force: true });
  s.stop();
}
if (process.env.SHOW_LOG) console.log(LOG);
process.exit(done() ? 1 : 0);
