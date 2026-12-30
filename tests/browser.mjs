/**
 * Checks in a real browser: uploading a PDF, the live editor, reading on a computer and on a phone,
 * enquiries, the reader form, passwords, embedding on another website, signing up.
 * Run with `npm run test:browser` (needs Playwright with Chromium). `npm run test:browser -- reader phone` runs only those parts.
 * Results are compared with what the server stored, not only with what the screen shows.
 */
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { Client, postbox, server, silence } from './lib.mjs';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { console.error('Playwright is not installed. Install it with: npm install --no-save playwright && npx playwright install chromium'); process.exit(1); }
const only = process.argv.slice(2), out = path.join(import.meta.dirname, 'out'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(out, { recursive: true });

/** Six pages with known words, a chapter list and a link. */
async function pdf(name, pages, word) {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); d.setTitle(name);
  for (let i = 1; i <= pages; i++) { const p = d.addPage([420, 594]); p.drawRectangle({ x: 0, y: 0, width: 420, height: 594, color: rgb(0.94 - i * 0.03, 0.95, 0.9) }); p.drawText(`${word} ${i}`, { x: 40, y: 500, size: 34, font: f, color: rgb(0.1, 0.2, 0.18) }); p.drawText(i === 4 ? 'The zebra lamp, code ZB-44' : 'A line of small text about nothing in particular', { x: 40, y: 440, size: 13, font: f }); }
  const file = path.join(out, `${name}.pdf`); fs.writeFileSync(file, await d.save()); return file;
}

const mysql = process.env.TEST_MYSQL ? JSON.parse(process.env.TEST_MYSQL) : null;
let passed = 0; const failed = [];
const s = await server(), owner = new Client(s.base);
let post; const shared = {}, b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

/** One part of the checks: its own browser window, its own list of problems the page reported. */
async function part(name, options, run) {
  if (only.length && !only.includes(name)) return;
  const c = await b.newContext({ viewport: { width: 1280, height: 800 }, ...options }), p = await c.newPage(), t0 = Date.now(), noise = [];
  c.setDefaultTimeout(12000);
  const listen = (q) => { q.on('pageerror', (e) => noise.push('page error: ' + (e.stack || e.message).slice(0, 300))); q.on('console', (m) => { if (m.type() === 'error') noise.push('console: ' + m.text().slice(0, 240)); }); };
  listen(p); c.on('page', listen);
  const ok = (cond, what, info) => { if (cond) passed++; else failed.push(`${name}: ${what}${info === undefined ? '' : '\n      ' + JSON.stringify(info).slice(0, 400)}`); };
  const until = async (what, fn, ms = 8000) => { const end = Date.now() + ms; let v; do { v = await fn(); if (v) { passed++; return v; } await wait(60); } while (Date.now() < end); failed.push(`${name}: ${what}`); return v; };
  try { await run({ c, p, ok, until, quiet: (re) => { for (let i = noise.length; i--;) if (re.test(noise[i])) noise.splice(i, 1); } }); } catch (e) { failed.push(`${name}: stopped, ${String(e.message || e).split('\n').slice(0, 6).join(' | ').slice(0, 500)}`); await p.screenshot({ path: path.join(out, `${name}-stopped.png`) }).catch(() => {}); }
  ok(!noise.length, 'the pages report no errors', noise);
  await c.close();
  console.log(`${name} ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
const state = (p) => p.evaluate(() => { const v = window.flipbookViewer; return { page: v.pages.join(','), zoom: +v.stage.z.toFixed(2), air: v.stage.engine.air?.length || 0, panel: v.panels.name || '' }; });
const still = (p, want) => p.waitForFunction((w) => { const v = window.flipbookViewer; return v?.root.classList.contains('is-ready') && !(v.stage.engine.air?.length) && !v.stage.anim && (w === undefined || v.pages.join(',') === w); }, want, { timeout: 6000 }).then(() => true, () => false);
/** Waits until page n is on screen and nothing moves any more. */
const reach = (p, n) => p.waitForFunction((w) => { const v = window.flipbookViewer; return v?.pages.includes(w) && !(v.stage.engine.air?.length) && !v.stage.anim; }, +n, { timeout: 6000 }).then(() => true, () => false);
const read = async (p, url) => { await p.goto(url); await still(p); };
const signIn = async (p, email, password) => { await p.goto(s.base + '/login'); await p.fill('[name=email]', email); await p.fill('[name=password]', password); await Promise.all([p.waitForURL(/\/admin/), p.click('form .btn')]); };
/** Signs in as the studio and opens a customer's workspace. */
const enter = async (p, account) => { await signIn(p, 'owner@example.com', 'long enough 1'); await p.waitForSelector('.start-mat'); await p.evaluate((w) => sessionStorage.setItem('ws', w), account); };
/** A published copy of a sample flipbook for one part alone, with a signed-in client for its customer. */
const copyOf = async (x, title) => {
  const me = new Client(s.base); await me.login('owner@example.com', 'long enough 1'); me.ws = x.account;
  const { uid } = (await me.api('POST', `books/${x.uid}/duplicate`, {})).json; await me.api('PATCH', 'books/' + uid, { title, status: 'live' });
  const set = async (more) => { const { settings } = (await me.api('GET', 'books/' + uid)).json; for (const k in more) settings[k] = typeof more[k] === 'object' ? { ...settings[k], ...more[k] } : more[k]; return me.api('PATCH', 'books/' + uid, { settings }); };
  return { me, uid, set, account: x.account, url: (await me.api('GET', 'books/' + uid)).json.url };
};
const sample = async (brand) => (await s.sql('SELECT b.uid, b.slug, b.title, a.handle, a.uid AS account FROM books b JOIN accounts a ON a.id=b.account_id WHERE a.sample=1 AND a.name=?', brand))[0];

try {
  // ---------------------------------------------------------------- set up, once, like a new owner
  await owner.go('POST', '/install', { form: { site: 'Test Studio', name: 'Asha', email: 'owner@example.com', password: 'long enough 1', samples: '1', ...(mysql ? { driver: 'mysql', host: mysql.host, port: mysql.port, db: mysql.db, user: mysql.user, dbpass: mysql.password } : { driver: 'sqlite' }) } });
  await owner.token('/admin');
  const books = [await sample('Ghatam'), await sample('Vaidurya'), await sample('Kolam Tile Works')], link = (x) => `${s.base}/${x.handle}/${x.slug}`;
  const file = await pdf('Lamps 2027', 6, 'Lamp'); post = await postbox();
  await owner.api('PATCH', 'settings', { mail_driver: 'smtp', smtp_host: '127.0.0.1', smtp_port: post.port, smtp_secure: 'none', mail_from: 'studio@example.com' });

  await Promise.all([
    part('upload', {}, async ({ c, p, ok, until }) => {
      await signIn(p, 'owner@example.com', 'long enough 1');
      const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('.start-mat .btn')]); await fc.setFiles(file);
      await p.waitForURL(/\/admin\/books\/\w+/); const uid = p.url().split('/').pop().split('#')[0];
      await p.waitForSelector('.preview', { timeout: 40000 });
      const get = async () => (await owner.api('GET', 'books/' + uid)).json, live = (q) => p.frameLocator('iframe.preview').locator(q);
      await p.waitForFunction(() => !document.querySelector('.ed-top .is-main')?.disabled); await p.click('.ed-top .btn.is-main'); await p.waitForSelector('.notice.is-good');
      let x = await get(); ok(x.status === 'live' && x.pages === 6 && x.title === 'Lamps 2027', 'the PDF is online under its file name', [x.status, x.pages, x.title]);
      await until('the original PDF is kept', async () => (await get()).source);

      const g = await c.newPage(); await read(g, x.url);
      ok(await g.evaluate(() => window.flipbookViewer.book.pages.length) === 6, 'the public page has every page');
      await g.click('[data-tool=search]'); await g.fill('.fv-searchbox input', 'zebra'); await g.waitForSelector('.fv-hit'); ok((await g.textContent('.fv-note')).includes('1'), 'search finds a word in the PDF', await g.textContent('.fv-note'));
      await g.click('.fv-hit'); ok(await reach(g, 4), 'and opens its page', await state(g)); ok(await g.locator('.fv-mark').count() > 0, 'with the word marked');

      // the editor changes the preview as you go, and saves by itself
      await p.click('#tab-design'); await p.waitForSelector('.preview'); await p.waitForTimeout(700);
      await p.click('.effects label:has-text("Slider")'); await until('the preview changes with the page effect', () => live('.fb-stage[data-fx=slider]').count());
      await p.fill('.ed-name input', 'Lamps and shades'); await until('the title is saved', async () => (await get()).title === 'Lamps and shades');
      await until('so is the effect', async () => (await get()).settings.effect === 'slider'); await p.keyboard.press('Escape');
      await p.click('#tab-controls'); await p.click('label:has-text("Download")'); await until('download is switched on', async () => (await get()).settings.controls.download === true);

      // draw a product on a page
      await p.click('#tab-spots'); await p.click('.strip button:nth-child(2)'); await p.click('.kinds button:has-text("Product")');
      const r = await p.locator('.paper').boundingBox(); await p.mouse.move(r.x + r.width * 0.3, r.y + r.height * 0.4); await p.mouse.down(); await p.mouse.move(r.x + r.width * 0.55, r.y + r.height * 0.55, { steps: 6 }); await p.mouse.up();
      await p.getByLabel('Name', { exact: true }).fill('Zebra lamp'); await p.getByLabel('Price', { exact: true }).fill('₹4,200');
      const spot = await until('the product is saved on its page', async () => (await get()).hotspots.find((h) => h.type === 'product' && h.data.name === 'Zebra lamp' && h.data.price === '₹4,200' && h.page === 2)); ok(spot && spot.x > 0.2 && spot.x < 0.4 && spot.w > 0.15, 'where it was drawn', spot);
      await g.reload(); await still(g); await g.keyboard.press('ArrowRight'); await still(g); ok(await g.locator('.hs-t-product').count() === 1, 'and readers see it');
      const [d] = await Promise.all([g.waitForEvent('download'), g.click('[data-tool=download]')]); ok(fs.statSync(await d.path()).size === fs.statSync(file).size, 'readers can download the original PDF', d.suggestedFilename());

      // a new edition behind the same link
      const more = await pdf('Lamps 2028', 4, 'New'); await p.click('#tab-pages');
      const [f2] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Replace with a new PDF' }).click()]); await f2.setFiles(more);
      const y = await until('a new PDF replaces the pages', async () => { const n = await get(); return n.pages === 4 && n; }, 30000); ok(y && y.url === x.url && y.status === 'live' && y.title === 'Lamps and shades' && y.hotspots.length >= 1, 'link, title, status and products stay', y && [y.url, y.status, y.title, y.hotspots.length]);
      await g.reload(); await still(g); await until('readers get the new pages', () => g.evaluate(() => window.flipbookViewer.book.pages.length === 4)); ok(JSON.stringify(await g.evaluate(() => window.flipbookViewer.loadText())).includes('New 1'), 'with the new words');
    }),

    part('reader', {}, async ({ p, ok }) => {
      await read(p, link(books[0])); let v = await state(p); const n = await p.evaluate(() => window.flipbookViewer.book.pages.length), press = async (k, want) => { await p.keyboard.press(k); await still(p, want); return state(p); };
      ok(v.page === '1' && await p.locator('.fv-arrow.is-left').isDisabled(), 'opens on the cover');
      v = await press('ArrowRight', '2,3'); ok(v.page === '2,3', 'the arrow key turns', v); ok(p.url().endsWith('#page=2'), 'the address follows', p.url());
      const box = await p.evaluate(() => { const g = window.flipbookViewer.stage.geometry, r = document.querySelector('.fv-stagebox').getBoundingClientRect(); return { l: r.left + g.cx - g.pageW, r: r.left + g.cx + g.pageW, t: r.top + g.cy - g.pageH / 2, b: r.top + g.cy + g.pageH / 2, cx: r.left + g.cx, cy: r.top + g.cy, w: g.pageW }; });
      const drag = async (x0, x1, y = box.b - 30) => { await p.mouse.move(x0, y); await p.mouse.down(); await p.mouse.move((x0 + x1) / 2, y - 14, { steps: 5 }); await p.mouse.move(x1, y - 20, { steps: 5 }); await wait(90); const air = (await state(p)).air; await p.mouse.up(); await still(p); return air; };
      ok(await drag(box.r - 50, box.l + 60) === 1, 'a page follows the pointer'); v = await state(p); ok(v.page === '4,5', 'and lands on the other side', v);
      await drag(box.r - 50, box.r - 130); v = await state(p); ok(v.page === '4,5', 'a short pull lets it fall back', v);
      await p.mouse.click(box.r - 10, box.b - 10); await still(p, '6,7'); v = await state(p); ok(v.page === '6,7', 'a click on the corner turns', v);
      for (let i = 0; i < 3; i++) { await p.keyboard.press('ArrowLeft'); await wait(70); } await still(p, '1'); v = await state(p); ok(v.page === '1', 'quick turns all land', v);
      v = await press('End'); ok(v.page.split(',').includes(String(n)), 'End', v); v = await press('Home', '1'); ok(v.page === '1', 'Home', v);
      await press('ArrowRight', '2,3'); await p.mouse.move(box.cx + 90, box.cy); await p.mouse.wheel(0, 120); await still(p, '4,5'); v = await state(p); ok(v.page === '4,5', 'the wheel turns', v);

      // zoom
      const empty = await p.evaluate(({ cx, cy, w, t, b: bottom }) => { for (let y = t + 60; y < bottom - 60; y += 24) for (let x = cx + 40; x < cx + w * 0.6; x += 24) if (!document.elementFromPoint(x, y)?.closest('a,button,[data-hs]')) return { x, y }; return { x: cx + 60, y: cy }; }, box);
      await p.mouse.click(empty.x, empty.y); await still(p); v = await state(p); ok(v.zoom > 2, 'a click zooms in', v);
      const px = () => p.evaluate(() => window.flipbookViewer.stage.px), before = await px(); await p.mouse.move(640, 380); await p.mouse.down(); await p.mouse.move(560, 340, { steps: 6 }); await p.mouse.up(); await wait(500); ok(Math.abs((await px()) - before) > 20, 'dragging moves the page while zoomed', [before, await px()]);
      const free = await p.evaluate(() => { for (let y = 200; y < 600; y += 30) for (let x = 300; x < 1000; x += 30) if (!document.elementFromPoint(x, y)?.closest('a,button,[data-hs]')) return { x, y }; }); await p.mouse.click(free.x, free.y); await still(p); v = await state(p); ok(v.zoom === 1, 'a click zooms out', v);
      await p.keyboard.press('+'); await still(p); ok((await state(p)).zoom > 1.2, '+ zooms in'); await p.keyboard.press('0'); await still(p); ok((await state(p)).zoom === 1, '0 fits');

      await p.keyboard.press('End'); await p.keyboard.press('ArrowLeft'); ok(await p.waitForFunction((k) => { const v = window.flipbookViewer; return !v.stage.engine.air.length && !v.stage.engine.jumping && v.pages.join() === `${k - 2},${k - 1}`; }, n, { timeout: 6000 }).then(() => true, () => false), 'a key pressed during a far jump counts when it lands', await state(p));
    }),

    part('finding', { permissions: ['clipboard-read', 'clipboard-write'] }, async ({ p, ok, until }) => {
      await read(p, link(books[0])); let v; const n = await p.evaluate(() => window.flipbookViewer.book.pages.length);
      await p.click('.fv-page'); await p.keyboard.type('9'); await p.keyboard.press('Enter'); await still(p, '8,9'); v = await state(p); ok(v.page === '8,9', 'typing a page number goes there', v);
      await p.click('[data-tool=contents]'); await p.locator('.fv-toc button').nth(1).click(); ok(await reach(p, await p.evaluate(() => window.flipbookViewer.book.outline[1].page)), 'the contents list goes to a chapter', await state(p));
      await p.click('[data-tool=pages]'); await p.locator('.fv-thumb').nth(1).click(); await still(p, '2,3'); ok((await state(p)).page === '2,3', 'the page overview goes to a page'); await p.keyboard.press('Escape'); ok((await state(p)).panel === '', 'Escape closes the panel');
      const rule = await p.locator('.fv-ruler, .ruler').first().boundingBox().catch(() => null); if (rule) { await p.mouse.click(rule.x + rule.width * 0.97, rule.y + rule.height / 2); await still(p); ok(+(await state(p)).page.split(',')[0] >= n - 4, 'the ruler goes near the end', await state(p)); } else ok(false, 'the ruler is there');

      // sharing
      await p.click('[data-tool=share]'); await p.locator('.fv-share .fv-agree').click(); await p.locator('.fv-copybtn').first().click(); const copied = await p.evaluate(() => navigator.clipboard.readText()); ok(copied.startsWith(link(books[0])) && /#page=\d+$/.test(copied), 'the copied link opens the same page', copied);
      ok(await p.locator('.fv-qr svg').count() === 1 && (await p.inputValue('.fv-embed textarea')).includes('embed=1'), 'QR code and embed code'); await p.keyboard.press('Escape');
      const q = await p.context().newPage(); await read(q, copied); ok((await state(q)).page.split(',').includes(copied.split('=').pop()), 'and it does', await state(q)); await q.close();

      // full screen, automatic turning, printing
      await p.keyboard.press('f'); await until('full screen', () => p.evaluate(() => !!document.fullscreenElement)); await p.keyboard.press('f'); await until('and back', () => p.evaluate(() => !document.fullscreenElement));
      await p.keyboard.press('Home'); await still(p, '1'); await p.evaluate(() => { window.flipbookViewer.settings.autoplay.seconds = 1; }); await p.click('[data-tool=play]'); await until('pages turn by themselves', async () => (await state(p)).page !== '1', 6000); await p.click('[data-tool=play]'); ok(await p.evaluate(() => !window.flipbookViewer.playing), 'and stop');
      await p.evaluate(() => { const f = HTMLIFrameElement.prototype, o = Object.getOwnPropertyDescriptor(f, 'contentWindow'); Object.defineProperty(f, 'contentWindow', { get() { const w = o.get.call(this); if (w) w.print = () => { window.printed = [...w.document.images].filter((i) => i.naturalWidth > 0).length; }; return w; } }); });
      await still(p); await p.click('[data-tool=print], .fv-more'); if (await p.locator('.fv-menu button:has-text("Print")').count()) await p.click('.fv-menu button:has-text("Print")'); await p.click('.fv-print .fv-cta.is-quiet'); await until('every page is prepared for printing', () => p.evaluate((k) => window.printed === k, n), 15000);
    }),

    part('enquiry', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' }, async ({ p, ok, until }) => {
      await read(p, link(books[0])); const at = await p.evaluate(() => window.flipbookViewer.book.hotspots.filter((h) => h.type === 'product').map((h) => ({ page: h.page, name: h.data.name })));
      await p.goto(link(books[0]) + '#page=' + at[0].page); await p.reload(); await still(p);
      await p.locator('.hs-t-product').first().click(); await p.waitForSelector('.fv-dialog.is-product'); const name = await p.textContent('.fv-product h2'); ok(at.some((x) => x.name === name), 'a product opens', name);
      await p.click('.fv-ctas button.fv-cta'); ok(await p.locator('.fv-badge').textContent() === '1', 'it goes on the list'); await p.click('.fv-ctas button.fv-cta'); await p.waitForSelector('.fv-list li'); await p.click('.fv-qty button >> nth=1'); ok(await p.textContent('.fv-qty output') === '2', 'the quantity changes');
      ok(/wa\.me\/\d+\?text=/.test(await p.getAttribute('.fv-list-foot a.fv-cta', 'href')), 'WhatsApp gets the list');
      await p.click('.fv-list-foot button'); await p.click('.fv-form button[type=submit]'); ok(await p.locator('.fv-err:not(:empty)').count() === 1, 'an empty name is pointed out'); ok(await p.locator('.fv-field label small').count() === 2, 'optional fields say so');
      await p.fill('.fv-form [name=name]', 'Meera'); await p.fill('.fv-form [name=phone]', '98400 12345'); await p.fill('.fv-form [name=message]', 'For a café'); await p.click('.fv-form button[type=submit]'); await p.waitForSelector('.fv-done');
      const row = (await s.sql("SELECT l.*, b.uid AS book FROM leads l JOIN books b ON b.id=l.book_id WHERE l.kind='enquiry' AND l.name='Meera'"))[0]; ok(row && row.book === books[0].uid && JSON.stringify(row).includes(name.replace(/"/g, '\\"')) && JSON.stringify(row).includes('caf'), 'the enquiry arrives with its products', row);
      await until('the visit is counted', async () => (await s.sql('SELECT COUNT(*) AS n FROM visits v JOIN books b ON b.id=v.book_id WHERE b.uid=?', books[0].uid))[0].n > 0);
    }),

    part('phone', { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, async ({ c, p, ok, until }) => {
      await read(p, link(books[2])); const t = await c.newCDPSession(p), touch = (type, pts) => t.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
      const swipe = async (x0, x1, y = 400) => { await touch('touchStart', [[x0, y]]); for (let i = 1; i <= 8; i++) { await touch('touchMove', [[x0 + ((x1 - x0) * i) / 8, y]]); await wait(14); } await touch('touchEnd', []); await still(p); };
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.fv').clientWidth === 390), 'fits the screen');
      await swipe(320, 60); let v = await state(p); ok(v.page === '2', 'a swipe turns, one page at a time', v); await swipe(60, 330); v = await state(p); ok(v.page === '1', 'and back', v); await swipe(320, 60);
      await touch('touchStart', [[160, 380], [230, 420]]); for (let i = 1; i <= 8; i++) { await touch('touchMove', [[160 - i * 9, 380 - i * 9], [230 + i * 9, 420 + i * 9]]); await wait(16); } await touch('touchEnd', []); await still(p); v = await state(p); ok(v.zoom > 1.6 && v.page === '2', 'two fingers zoom in', v);
      await swipe(250, 150); ok((await state(p)).page === '2', 'one finger then moves the page instead of turning', await state(p));
      const tap = async (x, y) => { await touch('touchStart', [[x, y]]); await touch('touchEnd', []); }; await tap(200, 400); await wait(90); await tap(200, 400); await still(p); v = await state(p); ok(v.zoom === 1, 'a double tap goes back', v);
      const quiet = await p.evaluate(() => { for (let y = 260; y < 560; y += 20) for (let x = 100; x < 290; x += 20) if (!document.elementFromPoint(x, y)?.closest('a,button,[data-hs]')) return [x, y]; }); await tap(...quiet); await until('a tap hides the controls', () => p.evaluate(() => document.querySelector('.fv').classList.contains('is-bare'))); await tap(...quiet); await until('and brings them back', () => p.evaluate(() => !document.querySelector('.fv').classList.contains('is-bare')));
      await p.locator('.fv-more').tap(); await p.waitForSelector('.fv-panel-body.is-menu'); await p.waitForTimeout(450); const r = await p.locator('.fv-panel').boundingBox(); ok(r.x === 0 && Math.round(r.width) === 390 && r.y > 100 && r.y + r.height <= 781, 'the menu is a sheet at the bottom', r);
      await p.getByRole('button', { name: 'Pages', exact: true }).tap(); await p.waitForSelector('.is-pages'); await p.locator('.fv-thumb').nth(4).tap(); await still(p, '5'); v = await state(p); ok(v.page === '5' && v.panel === '', 'choosing a page closes the sheet', v);
      const small = await p.evaluate(() => [...document.querySelectorAll('.fv-chrome button, .fv-chrome a')].filter((e) => e.offsetParent && !e.closest('.fv-credit') && !e.matches('.fv-credit')).map((e) => ({ t: e.getAttribute('aria-label') || e.textContent, w: e.offsetWidth, h: e.offsetHeight })).filter((x) => x.w < 38 || x.h < 38)); ok(!small.length, 'every button is big enough for a finger', small);
      await p.setViewportSize({ width: 780, height: 390 }); await still(p); await wait(400); v = await state(p); ok(v.page.split(',').includes('5'), 'turning the phone keeps the page', v);
      const cdp = await c.newCDPSession(p), notch = { top: 0, left: 59, right: 59, bottom: 21 }; await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: notch }); await p.setViewportSize({ width: 844, height: 390 }); await p.reload(); await still(p); await wait(400);
      const hidden = () => p.evaluate(({ left, right, bottom }) => [...document.querySelectorAll('.fv-chrome button, .fv-chrome img, .fv-ruler, .top a, .hero a, h1')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).opacity !== '0' && r.top < innerHeight && !e.closest('.fb-stage, .hero-book') && (r.left < left || r.right > innerWidth - right || (e.closest('.fv-dock') && r.bottom > innerHeight - bottom)); }).map((e) => (e.title || e.ariaLabel || e.className || e.textContent).toString().slice(0, 40)), notch);
      let out = await hidden(); ok(!out.length, 'no control sits under the notch or the home bar', out); await p.goto(s.base + '/'); await wait(500); out = await hidden(); ok(!out.length, 'nor on the website', out);
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: {} });
    }),

    part('guarded', {}, async ({ c, p, ok, until }) => {
      const me = new Client(s.base); await me.login('owner@example.com', 'long enough 1'); me.ws = books[1].account;
      const b1 = (await me.api('GET', 'books/' + books[1].uid)).json; let r = await me.api('PATCH', 'books/' + books[1].uid, { gate: { ...b1.gate, enabled: true, when: 'page', page: 4, consent: 'You may write to me.' } }); ok(r.status === 200, 'the reader form is switched on', r.text);
      await read(p, link(books[1])); ok(await p.locator('dialog[open]').count() === 0, 'the first pages are free'); await p.keyboard.press('ArrowRight'); await still(p); await p.keyboard.press('ArrowRight'); await p.waitForSelector('.fv-dialog.is-gate');
      await p.keyboard.press('Escape'); await wait(250); ok(await p.locator('.fv-dialog.is-gate').isVisible(), 'the form stays until it is answered');
      await p.fill('.is-gate [name=name]', 'Ravi'); await p.fill('.is-gate [name=email]', 'not an address'); await p.click('.is-gate button[type=submit]'); ok((await p.locator('.is-gate .fv-err:not(:empty)').first().textContent()).length > 3, 'a wrong address is pointed out');
      await p.fill('.is-gate [name=email]', 'ravi@example.com'); await p.click('.is-gate button[type=submit]'); ok(await p.locator('.is-gate').count() === 1, 'the consent line has to be ticked'); await p.check('.is-gate .fv-agree input'); await p.click('.is-gate button[type=submit]'); await p.waitForSelector('.is-gate', { state: 'detached' });
      ok((await s.sql("SELECT kind FROM leads WHERE email='ravi@example.com'"))[0]?.kind === 'gate', 'the answer is stored'); await p.keyboard.press('End'); await still(p); ok(+(await state(p)).page.split(',').pop() > 6, 'and the rest is open', await state(p)); await p.reload(); await still(p); await p.keyboard.press('End'); await still(p); ok(await p.locator('dialog[open]').count() === 0, 'nobody is asked twice');
      // password
      r = await me.api('PATCH', 'books/' + books[1].uid, { visibility: 'password', password: 'moonstone', hint: 'Ask Anita', gate: { ...b1.gate, enabled: false } }); ok(r.status === 200, 'a password is set', r.text);
      const g = await (await b.newContext()).newPage(); await g.goto(link(books[1])); await g.waitForSelector('.fv-lock'); ok(!(await g.content()).includes('_m.webp') && (await g.textContent('.fv-lock')).includes('Ask Anita'), 'a locked catalogue shows no pages, only the hint');
      await g.fill('.fv-lock input', 'pearl'); await g.click('.fv-lock button[type=submit]'); await g.waitForSelector('.fv-err:not(:empty)'); await g.fill('.fv-lock input', 'moonstone'); await g.click('.fv-lock button[type=submit]'); ok(await still(g), 'the right password opens it'); await g.context().close();
    }),

    part('embed', {}, async ({ p, ok, until, quiet }) => {
      const u = link(books[2]), page = (body) => `<!doctype html><title>Shop</title><style>body{margin:40px;font:16px sans-serif}main{max-width:900px}</style><main><h1>Our shop</h1>${body}<p style="height:1200px">More</p></main><script async src="${s.base}/embed.js"></script>`;
      const pages = { '/in': page(`<div data-flipbook="${u}" data-title="Pattern book"></div>`), '/cover': page(`<div data-flipbook="${u}" data-view="cover"></div>`), '/link': page(`<a href="${u}" data-flipbook>Read it</a>`), '/shelf': page(`<div data-flipbook="${s.base}/${books[2].handle}"></div>`), '/frame': page(`<iframe src="${u}?embed=1" width="100%" height="600"></iframe>`) };
      const shop = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(pages[q.url] || ''); }); await new Promise((r) => shop.listen(0, '127.0.0.1', r)); const at = `http://localhost:${shop.address().port}`;
      const inside = (sel) => p.frameLocator('iframe').first().locator(sel);
      try {
        await p.goto(at + '/in'); await inside('.fv.is-ready').waitFor(); const h = await p.locator('.flipbook-in').evaluate((e) => [e.clientWidth, e.clientHeight]); ok(h[0] === 900 && h[1] > 380 && h[1] < 800, 'it sizes itself on the page', h);
        const heard = p.evaluate(() => new Promise((r) => document.querySelector('[data-flipbook]').addEventListener('flipbook', (e) => { if (e.detail.flipbook === 'page' && e.detail.page > 1) r(e.detail.pages); }))); await inside('.fv-arrow.is-right').click(); ok((await heard).length === 2, 'the website hears about turned pages');
        await p.mouse.move(400, 400); await p.mouse.wheel(0, 300); await until('the page around it still scrolls', () => p.evaluate(() => scrollY > 100));
        await p.setViewportSize({ width: 390, height: 780 }); await wait(700); const m = await p.locator('.flipbook-in').evaluate((e) => [e.clientWidth, e.clientHeight]); ok(m[1] >= 340 && m[1] < 720, 'and on a narrow one', m); await p.setViewportSize({ width: 1280, height: 800 });
        await p.goto(at + '/cover'); await p.waitForFunction(() => document.querySelector('.flipbook-cover img')?.naturalWidth > 0); await p.click('.flipbook-cover'); await inside('.fv.is-ready').waitFor(); ok(await p.locator('dialog.flipbook-over[open]').count() === 1, 'the cover opens the catalogue over the page'); await inside('.fb-stage').press('Escape'); await until('Escape closes it', async () => !(await p.locator('dialog.flipbook-over').count()));
        await p.goto(at + '/link'); await p.waitForFunction(() => window.Flipbook); await p.click('a[data-flipbook]'); await inside('.fv.is-ready').waitFor(); await p.click('dialog.flipbook-over button'); await until('any link can open it', async () => p.url().endsWith('/link') && !(await p.locator('dialog.flipbook-over').count()));
        await p.goto(at + '/shelf'); await inside('a').first().waitFor(); ok(await inside('a img').count() > 0, 'a bookshelf can be embedded too'); await p.goto(at + '/frame'); await inside('.fv.is-ready').waitFor(); ok(true, 'and a plain frame');
        // only on named websites
        const me = new Client(s.base); await me.login('owner@example.com', 'long enough 1'); me.ws = books[2].account; await me.api('PATCH', 'books/' + books[2].uid, { access: { domains: ['shop.example'] } });
        await p.goto(at + '/frame'); await wait(900); ok(!(p.frames()[1]?.url() || '').startsWith(s.base) || !(await p.frames()[1].evaluate(() => !!window.flipbookViewer).catch(() => false)), 'other websites can be kept out'); quiet(/frame-ancestors|Framing|Refused to frame/i); await me.api('PATCH', 'books/' + books[2].uid, { access: { domains: [] } });
        // a page opened from a folder
        const f = path.join(out, 'folder.html'); fs.writeFileSync(f, pages['/in']); await p.goto('file://' + f); await inside('.fv.is-ready').waitFor(); ok(true, 'a page opened from a folder may show it');
      } finally { shop.close(); }
    }),

    part('notes', { permissions: ['clipboard-read', 'clipboard-write'] }, async ({ c, p, ok, until }) => {
      const x = await copyOf(books[0], 'Proof'), { me, set } = x;
      await set({ controls: { copy: true }, notes: { mode: 'shared' } });
      const kept = () => p.evaluate(() => window.flipbookViewer.notes.items.map((n) => [n.kind, !!n.sent, !!n.mine, n.name || ''].join())), rows = () => s.sql('SELECT n.* FROM notes n JOIN books b ON b.id=n.book_id WHERE b.uid=? ORDER BY n.id', x.uid);
      const at = (q, i, fx, fy) => q.evaluate(([i, fx, fy]) => { const r = document.querySelectorAll('.fb-page.is-live')[i].getBoundingClientRect(); return [r.x + r.width * fx, r.y + r.height * fy]; }, [i, fx, fy]);
      const drag = async (q, a, z) => { await q.mouse.move(...a); await q.mouse.down(); await q.mouse.move(...z, { steps: 9 }); await q.mouse.up(); };
      // saved pages
      await read(p, x.url + '#page=4'); await p.keyboard.press('b'); ok(await p.locator('.fv-ribbon').count() === 1 && await p.getAttribute('[data-tool=save]', 'aria-pressed') === 'true', 'a page can be saved');
      await p.reload(); await still(p); ok(await p.locator('.fv-ribbon').count() === 1 && await p.locator('.fv-ruler path.k').count() === 1, 'and is still saved on the next visit'); await p.click('[data-tool=pages]'); await p.waitForSelector('.fv-panel h3'); const first = p.locator('.fv-thumbs').first(); ok(await first.locator('.fv-thumb').count() === 1, 'it is listed on top of the pages');
      await p.click('[data-tool=pages]'); await p.keyboard.press('End'); await wait(900); await p.click('[data-tool=pages]'); await p.locator('.fv-thumbs').first().locator('.fv-thumb').click(); ok(await reach(p, 4), 'and opens from there', await state(p)); await p.keyboard.press('b'); ok(await p.locator('.fv-ribbon').count() === 0, 'and can be let go'); if ((await state(p)).panel) await p.keyboard.press('Escape'); await wait(400);
      // copying text
      await p.click('[data-tool=select]'); const words = p.locator('.fb-page.is-live .fv-words span'); await words.first().waitFor(); const long = await words.evaluateAll((l) => l.findIndex((n) => n.textContent.trim().length > 12)), w = await words.nth(long).boundingBox(), said = (await words.nth(long).textContent()).trim();
      await drag(p, [w.x + 1, w.y + w.height / 2], [w.x + w.width - 1, w.y + w.height / 2]); await p.click('.fv-copyfloat'); const got = await p.evaluate(() => navigator.clipboard.readText()); ok(got.trim().slice(0, 10) === said.slice(0, 10), 'text can be copied from a page', [said, got]); ok((await state(p)).page.includes('4'), 'without turning it'); await p.keyboard.press('Escape'); ok(await p.locator('.fv-words').count() === 0, 'Escape ends it'); ok(await p.evaluate(() => { const r = window.flipbookViewer.root; r.scrollLeft = 200; return new Promise((f) => setTimeout(() => f(r.scrollLeft === 0), 120)); }), 'and nothing has moved');
      // drawing and writing
      await p.click('[data-tool=notes]'); await p.fill('.fv-dialog input', 'Meena'); await p.keyboard.press('Enter'); await p.waitForSelector('.fv-notebar'); await wait(450);
      await drag(p, await at(p, 0, 0.2, 0.3), await at(p, 0, 0.7, 0.45)); await p.click('[data-pick=text]'); await p.mouse.click(...await at(p, 0, 0.5, 0.6)); await p.fill('.fv-card textarea', 'Price is ₹2,400 now'); await p.click('.fv-card .fv-cta');
      ok((await state(p)).page.includes('4'), 'drawing does not turn the page'); await until('both notes reach the server', async () => (await rows()).length === 2); const r = await rows(); ok(r.map((n) => n.kind).join() === 'pen,text' && r.every((n) => n.name === 'Meena' && n.page === 4) && r[1].data.includes('2,400'), 'with their page, kind and words', r);
      // a second reader, for a while without a connection
      const c2 = await b.newContext({ viewport: { width: 1280, height: 800 } }), q = await c2.newPage(); await read(q, x.url + '#page=4'); await until('another reader sees them', async () => await q.locator('.fv-pin').count() === 1 && await q.locator('.fv-ink g').count() === 1);
      await q.click('[data-tool=notes]'); await q.fill('.fv-dialog input', 'Joseph'); await q.keyboard.press('Enter'); await q.waitForSelector('.fv-notebar'); await wait(450); await c2.setOffline(true); await q.click('[data-pick=arrow]'); await drag(q, await at(q, 0, 0.8, 0.8), await at(q, 0, 0.5, 0.62)); await wait(1200); ok((await rows()).length === 2 && await q.locator('.fv-ink g').count() === 2, 'notes made without a connection wait'); await c2.setOffline(false); await until('and are sent when it is back', async () => (await rows()).length === 3);
      await q.click('[data-pick=eraser]'); await drag(q, await at(q, 0, 0.45, 0.33), await at(q, 0, 0.45, 0.42)); await wait(200); ok(await q.locator('.fv-ink g').count() === 2, 'the eraser leaves other people’s notes alone'); await drag(q, await at(q, 0, 0.7, 0.66), await at(q, 0, 0.6, 0.78)); await until('and removes your own', async () => (await rows()).length === 2); await q.locator('.fv-tools.is-done .fv-btn').first().click(); await until('undo brings it back', async () => (await rows()).length === 3); await c2.close();
      // done, and done by the studio
      await p.click('.fv-tools.is-done .fv-cta'); await p.keyboard.press('ArrowRight'); await wait(900); ok(!(await state(p)).page.includes('4'), 'pages turn again after Done', await state(p));
      await me.api('PATCH', `books/${x.uid}/notes`, { ids: [r[1].uid], done: true }); await p.goto(x.url + '#page=4'); await p.reload(); await still(p); await until('a note the studio has dealt with gets a tick', async () => await p.locator('.fv-pin.is-done').count() === 1); ok((await kept()).filter((k) => k.endsWith('Meena')).length === 2, 'your notes are there on the next visit', await kept());
      // only for yourself
      await set({ notes: { mode: 'private' } }); const c3 = await b.newContext({ viewport: { width: 1280, height: 800 } }), z = await c3.newPage(); await read(z, x.url + '#page=4'); ok(await z.locator('.fv-pin').count() === 0, 'private notes show nobody else’s'); await z.click('[data-tool=notes]'); await z.waitForSelector('.fv-notebar'); await wait(400); await drag(z, await at(z, 0, 0.2, 0.2), await at(z, 0, 0.6, 0.25)); await wait(1300); ok((await rows()).length === 3, 'and are not sent anywhere'); await z.reload(); await still(z); ok(await z.locator('.fv-ink g').count() === 1, 'but stay in the browser'); await c3.close();
    }),

    part('music', {}, async ({ c, p, ok, until }) => {
      const x = await copyOf(books[2], 'With music'), { me, set } = x;
      const up = await me.go('POST', '/api/assets/media?id=silence0001&i=0&of=1&name=quiet.mp3', { body: silence(4), headers: { 'X-CSRF': me.csrf, 'X-Workspace': x.account, 'Content-Type': 'application/octet-stream' } }), src = up.json?.file?.url; ok(!!src, 'a sound can be uploaded', up.text.slice(0, 200));
      await set({ music: { src, volume: 0.5, from: 1, to: 3 } }); const plays = (q = p) => q.evaluate(() => { const m = window.flipbookViewer.music.audio; return !!m && !m.paused; });
      await read(p, x.url); ok(!(await plays()), 'music waits for the first touch'); await p.keyboard.press('ArrowRight'); await until('then it starts', () => plays());
      await p.click('[data-tool=sound]'); await until('the sound button stops it', async () => !(await plays())); await p.click('[data-tool=sound]'); await until('and starts it again', () => plays());
      await p.keyboard.press('End'); await until('it pauses after its last page', async () => !(await plays())); await p.keyboard.press('Home'); await until('and comes back with its pages', () => plays());
      await p.keyboard.press('m'); await until('the choice', async () => !(await plays())); await p.reload(); await still(p); await p.keyboard.press('ArrowRight'); await wait(500); ok(!(await plays()), 'is remembered on the next visit');
      const c3 = await b.newContext({ viewport: { width: 1280, height: 800 } }), z = await c3.newPage(); await z.route('**/*.mp3', async (r) => { await wait(650); await r.continue(); }); await read(z, x.url); await z.keyboard.press('ArrowRight'); await wait(150); await z.keyboard.press('m'); await wait(1900); ok(!(await plays(z)), 'switched off while it is still loading, it stays silent'); await c3.close();
      await set({ toolbar: 'none' }); const c2 = await b.newContext({ viewport: { width: 1000, height: 700 } }), q = await c2.newPage(); await read(q, x.url); await q.keyboard.press('ArrowRight'); await until('without a toolbar it plays as well', () => plays(q)); await q.click('.fv-solo [data-tool=sound]'); await until('and can still be silenced', async () => !(await plays(q))); await c2.close();
    }),

    part('codes', {}, async ({ p, ok, until, quiet }) => {
      const x = await copyOf(books[1], 'For a few people'), { me } = x;
      const r = await me.api('PATCH', 'books/' + x.uid, { visibility: 'password', access: { domains: [], by: 'email', people: ['guest@example.com', '@neelam.example'] } }); ok(r.status === 200, 'a flipbook can be for certain people', r.text.slice(0, 200));
      await p.goto(x.url); await p.waitForSelector('.fv-lock'); ok(!(await p.content()).includes('/media/b/'), 'nobody else gets the page pictures'); await p.fill('.fv-lock input', 'stranger@example.com'); await p.keyboard.press('Enter'); await p.waitForSelector('.fv-lock input[autocomplete="one-time-code"]'); ok((await p.textContent('.fv-lock p')).includes('stranger@example.com'), 'a stranger is not told that they are not on the list');
      await p.click('.fv-lock .fv-link'); await p.fill('.fv-lock input', 'Guest@Example.com'); await p.keyboard.press('Enter'); await p.waitForSelector('.fv-lock input[autocomplete="one-time-code"]'); const mail = await post.next('guest@example.com'), code = mail.text?.match(/\b\d{3} ?\d{3}\b/)?.[0] || ''; ok(code.length > 5, 'someone on the list gets a code', [mail.subject, mail.text?.slice(0, 200)]); ok(!post.all.some((m) => m.to === 'stranger@example.com'), 'a stranger does not');
      await p.fill('.fv-lock input', '000000'); await p.keyboard.press('Enter'); await until('a wrong code is refused', async () => await p.locator('.fv-lock .fv-field [role=alert], .fv-lock .is-bad').count() > 0); await p.screenshot({ path: path.join(out, 'code.png') });
      await p.fill('.fv-lock input', code); await p.keyboard.press('Enter'); await p.waitForSelector('.fv.is-ready'); ok(await p.locator('.fv-lock').count() === 0 || await until('the screen goes', async () => !(await p.locator('.fv-lock').count())), 'the code opens it'); await p.reload(); await still(p); ok(await p.locator('.fv.is-ready').count() === 1 && !(await p.locator('.fv-lock').count()), 'this browser stays open');
      await me.api('PATCH', 'books/' + x.uid, { access: { domains: [], by: 'email', people: ['@neelam.example'] } }); await p.reload(); await p.waitForSelector('.fv-lock'); ok(true, 'until the person is taken off the list'); quiet(/403/);
    }),

    part('proofing', {}, async ({ p, ok, until, quiet }) => {
      const x = await copyOf(books[0], 'Proof for the studio'), { set } = x, rows = () => s.sql('SELECT n.uid, n.done FROM notes n JOIN books b ON b.id=n.book_id WHERE b.uid=? ORDER BY n.id', x.uid); await set({ notes: { mode: 'studio' } });
      const g = new Client(s.base), to = JSON.parse((await g.get(new URL(x.url).pathname)).text.match(/id="flip-data">(.*?)<\/script>/s)[1]).api.notes, pen = (id, pts) => ({ id, page: 3, kind: 'pen', color: '#d3342b', pts });
      await g.go('POST', to, { json: { book: x.uid, reader: 'testreader00000001', name: 'Meena', add: [pen('stroke01', [0.3, 0.4, 0.45, 0.42, 0.6, 0.4]), pen('stroke02', [0.3, 0.45, 0.6, 0.45]), { id: 'comment1', page: 5, kind: 'text', color: '#2563c9', pts: [0.5, 0.3], text: 'Price is ₹2,400 now' }] } });
      const cards = p.locator('.note-card'); await p.goto(`${s.base}/admin/books/${x.uid}#notes`); await p.fill('[name=email]', 'owner@example.com'); await p.fill('[name=password]', 'long enough 1'); await p.click('form .btn'); await cards.first().waitFor(); ok(await cards.count() === 2, 'the link in the email leads to the notes, through signing in and into the customer’s workspace'); quiet(/404/);
      await p.goto(s.base + '/admin'); await p.waitForSelector('.feed a[href$="#notes"]'); await p.goto(s.base + '/admin/books'); const hint = p.locator('.book-notes'); await hint.waitFor(); ok(await hint.textContent() === '2 notes to look at', 'the list says that notes wait', await hint.textContent()); await hint.click();
      const inside = (f) => p.frames().find((q) => q.url().includes('/admin/preview/')).evaluate(f); await cards.first().waitFor(); ok(await cards.count() === 2, 'and leads there; strokes made in one go are one note'); await p.frameLocator('iframe.preview').locator('.fv.is-ready').waitFor();
      await cards.nth(1).locator('.note-see').click(); await until('a note opens its page in the preview', () => inside(() => window.flipbookViewer.pages.includes(5))); await cards.nth(0).locator('.note-see').click(); await until('with what was drawn there', () => inside(() => window.flipbookViewer.pages.includes(3) && document.querySelectorAll('.fv-ink g').length === 2)); await p.screenshot({ path: path.join(out, 'proofing.png') });
      await cards.nth(0).getByRole('button', { name: 'Done' }).click(); await until('ticking it off takes all its strokes', async () => (await rows()).filter((n) => +n.done).length === 2); ok(await cards.count() === 1 && await p.locator('.ed-tabs [aria-selected=true]').textContent().then((t) => /1/.test(t)), 'one is left to do');
      await p.locator('.segment input[value=done]').check(); await cards.getByRole('button', { name: 'Open again' }).click(); await until('and opening it again brings them back', async () => (await rows()).every((n) => !+n.done)); await p.locator('.segment input[value=open]').check();
      await cards.nth(1).getByRole('button', { name: 'Delete note' }).click(); await p.locator('dialog').getByRole('button', { name: 'Delete', exact: true }).click(); await until('a note can be deleted', async () => (await rows()).length === 2); ok(await cards.count() === 1, 'and leaves the list');
    }),

    part('options', { permissions: ['clipboard-read', 'clipboard-write'] }, async ({ p, ok, until, quiet }) => {
      const x = await copyOf(books[1], 'Every option'), { me } = x, get = async () => (await me.api('GET', 'books/' + x.uid)).json, make = (name, data) => { const f = path.join(out, name); fs.writeFileSync(f, data); return f; };
      await enter(p, x.account); await p.goto(`${s.base}/admin/books/${x.uid}#controls`); await p.locator('.ed-panel .group').first().waitFor();
      // music
      const song = make('Evening raga.mp3', silence(20)), sound = p.locator('.ed-panel input[type=file]'); await sound.setInputFiles(make('Fake.mp3', '<html>')); await until('a file that is no sound is refused', async () => /MP3/.test(await p.locator('.toast, .note-bad, [role=alert], [role=status]').allTextContents().then((t) => t.join(' ')))); quiet(/422/);
      await sound.setInputFiles(song); await p.locator('.file b', { hasText: 'Evening raga.mp3' }).waitFor(); await p.getByLabel('From page').fill('3'); await p.getByLabel('To page').fill('6'); await p.keyboard.press('Tab'); await until('music is uploaded and stored with its pages', async () => { const m = (await get()).settings.music; return m.src.endsWith('.mp3') && m.from === 3 && m.to === 6; });
      const { src } = (await get()).settings.music; await p.getByRole('button', { name: 'Remove' }).click(); await until('it can be removed', async () => (await get()).settings.music.src === ''); await p.getByRole('button', { name: 'Your sounds' }).click(); await p.locator('.is-files li > button:not(.btn)').first().click(); await until('and chosen again from your sounds', async () => (await get()).settings.music.src === src);
      // a film on a page
      await p.evaluate(() => { location.hash = '#spots'; }); await p.locator('.kinds button', { hasText: 'Video' }).click(); const paper = await p.locator('.paper').boundingBox(); await p.mouse.click(paper.x + paper.width * 0.2, paper.y + paper.height * 0.85);
      await p.locator('.one input[type=file]').first().setInputFiles(make('Workshop.mp4', Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(4000, 7)]))); await p.locator('.file b', { hasText: 'Workshop.mp4' }).waitFor(); await until('a film can be uploaded onto a page', async () => (await get()).hotspots.some((h) => h.type === 'video' && h.data.url.endsWith('.mp4')));
      // people
      await p.evaluate(() => { location.hash = '#access'; }); await p.locator('.cards label', { hasText: 'People you choose' }).click(); const list = p.getByLabel('Email addresses'); await list.fill('Meera <Meera@brand.example>; arun@shop.example\nnot@address'); ok((await p.locator('.ed-panel').textContent()).includes('Not an email address: not@address'), 'a wrong address is pointed out');
      await list.fill('Meera <Meera@brand.example>; arun@shop.example\n@kolam.example'); await p.getByRole('button', { name: 'Let only them in' }).click(); await until('only the people on the list get in', async () => { const f = await get(); return f.visibility === 'password' && f.access.by === 'email' && f.access.people.join() === 'meera@brand.example,arun@shop.example,@kolam.example'; });
      await list.fill('arun@shop.example'); await p.keyboard.press('Tab'); await until('the list can change later', async () => (await get()).access.people.join() === 'arun@shop.example'); await p.evaluate(() => { location.hash = '#share'; }); await p.locator('.ed-tabs [aria-selected=true]', { hasText: 'Share' }).waitFor(); ok(await p.getByText('In an email').count() === 0 || (await p.locator('.ed-panel').textContent()).includes('Protected flipbooks'), 'a protected flipbook offers no cover for emails');
      // the cover in an email
      await p.evaluate(() => { location.hash = '#access'; }); await p.locator('.cards label', { hasText: 'Everyone' }).click(); await until('open to everybody again', async () => (await get()).visibility === 'public'); await p.evaluate(() => { location.hash = '#share'; }); await p.getByRole('button', { name: 'In an email' }).click(); await p.getByRole('button', { name: 'Copy for an email' }).click();
      const html = await until('the cover can be copied into an email', () => p.evaluate(async () => { const i = (await navigator.clipboard.read())[0]; return i.types.includes('text/html') ? (await i.getType('text/html')).text() : ''; }).catch(() => '')), pic = html.match(/src="([^"]+)"/)?.[1]; ok(html.includes(`href="${(await get()).url}"`) && (await new Client(s.base).get(new URL(pic).pathname)).headers['content-type'] === 'image/jpeg', 'with its picture and link', html);
    }),

    part('customers', {}, async ({ c, p, ok, until }) => {
      await p.goto(s.base + '/pricing'); await p.locator('a[href^="/signup"]').first().click(); await p.waitForSelector('form[action="/signup"]');
      for (const [k, v] of Object.entries({ brand: 'Neem & Clay', handle: 'neem', name: 'Divya', email: 'divya@example.com', password: 'a quiet river 9' })) await p.fill(`[name=${k}]`, v);
      await p.click('form .btn.is-wide'); await until('a new customer waits for approval', async () => (await p.textContent('.slip')).includes('on the list'));
      const o = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); await signIn(o, 'owner@example.com', 'long enough 1'); await o.goto(s.base + '/admin/customers'); await o.getByText('Neem & Clay').first().click(); await o.getByRole('button', { name: /Approve|Let them in/ }).first().click(); await until('the owner lets them in', async () => (await s.sql("SELECT status FROM accounts WHERE handle='neem'"))[0].status === 'active'); await o.context().close();
      await signIn(p, 'divya@example.com', 'a quiet river 9'); await p.waitForSelector('.start-mat'); ok(await p.locator('.side a[href="/admin/customers"]').count() === 0, 'customers do not see the studio’s pages');
      await p.goto(s.base + '/admin/brand'); await p.getByLabel(/Brand name|^Name$/).first().fill('Neem and Clay Studio'); await p.keyboard.press('Tab'); const save = p.locator('.savebar .is-main, .savebar .btn').last(); await save.click(); await until('they can rename their brand', async () => (await s.sql("SELECT name FROM accounts WHERE handle='neem'"))[0].name === 'Neem and Clay Studio');
      const g = await c.newPage(); await g.goto(s.base + '/neem'); ok((await g.textContent('body')).includes('Neem and Clay Studio'), 'their bookshelf carries their name');
    }),

    part('languages', {}, async ({ p, ok }) => {
      const me = new Client(s.base); await me.login('owner@example.com', 'long enough 1'); const copy = {}; me.ws = books[0].account;
      for (const l of ['ta', 'ar']) { const r = await me.api('POST', `books/${books[0].uid}/duplicate`, {}); copy[l] = r.json; await me.api('PATCH', 'books/' + r.json.uid, { lang: l, status: 'live' }); copy[l].url = (await me.api('GET', 'books/' + r.json.uid)).json.url; }
      await read(p, copy.ta.url); ok(await p.getAttribute('html', 'lang') === 'ta' && await p.getAttribute('[data-tool=search]', 'aria-label') === 'தேடு', 'Tamil buttons');
      await read(p, copy.ar.url); ok(await p.getAttribute('.fv', 'dir') === 'rtl', 'Arabic runs from the right'); await p.click('[data-tool=search]'); await wait(500); const r = await p.locator('.fv-panel').boundingBox(); ok(Math.round(r.x) <= 24, 'with the panel on the left', r); await p.screenshot({ path: path.join(out, 'arabic.png') });
    })
  ]);
} catch (e) { failed.push('stopped: ' + (e.stack || e).slice(0, 600)); }
await b.close(); post?.close(); const log = s.log(); s.stop();
for (const f of failed) console.log('FAIL  ' + f);
if (log.trim()) console.log('Server log:\n' + log.slice(0, 1500));
console.log(`${passed} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
