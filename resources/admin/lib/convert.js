/**
 * Turns a PDF, or a stack of pictures, into flipbook pages without leaving the browser.
 *
 * pdf.js reads the file in workers. Each page is drawn once at full size and scaled down for the two smaller copies.
 * On machines with spare cores several pages are drawn at the same time, each with its own copy of the document.
 *
 *   const c = new Converter([file], { askPassword });
 *   const info = await c.open();              // page count, size, title, whether double pages were found
 *   await c.run(async (i, page) => { ... });  // page: { s, m, l, text, links }
 */
const BASE = '/assets/pdf/';
const V = '?v=' + __PDFJS__;
export const SIDE = { s: 420, m: 1600, l: 3000 };
const QUALITY = { s: 0.8, m: 0.86, l: 0.84 };

let lib = null;
function pdfjs() {
  if (!lib) {
    lib = import(BASE + 'pdf.min.mjs' + V).then((m) => {
      m.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.mjs' + V;
      m.GlobalWorkerOptions.rendererSrc = BASE + 'pdf.renderer.min.mjs' + V;
      return m;
    });
    lib.catch(() => { lib = null; });
  }
  return lib;
}

/** Fetch pdf.js early, for example when someone drags a file over the window. */
export const warm = () => { pdfjs().catch(() => {}); };

export class ConvertError extends Error {}

const isPdf = (f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
const isPicture = (f) => /^image\/(jpeg|png|webp|avif|gif|bmp)$/.test(f.type) || /\.(jpe?g|png|webp|avif|gif|bmp)$/i.test(f.name);
export const accepts = (f) => isPdf(f) || isPicture(f);

/** Dropped files: every PDF becomes a flipbook of its own, pictures dropped together become one. */
export function group(files) {
  const list = [...files], pics = list.filter((f) => !isPdf(f) && isPicture(f)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { jobs: [...list.filter(isPdf).map((f) => [f]), ...(pics.length ? [pics] : [])], refused: list.filter((f) => !accepts(f)) };
}

/** "Spring_Catalogue-2027 FINAL v3.pdf" → "Spring Catalogue 2027" */
export function titleFrom(name) {
  const t = name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_+]+/g, ' ').replace(/(\D)-+(?=\S)/g, '$1 ').replace(/\s*\(\d+\)$/, '').replace(/\b(final|print|web|lowres|low res|hires|highres|high res|compressed|copy|draft|rev\s*\d*|v\s*\d+(\.\d+)*)\b\s*/gi, '').replace(/\s+/g, ' ').trim() || name.replace(/\.[a-z0-9]{2,5}$/i, '');
  return (t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 120);
}

/** The title from the file's name, unless the name says nothing: "document (3).pdf", "scan0012.pdf", a string of digits. */
const named = (file) => { const t = titleFrom(file); return /[\p{L}\p{M}]{3}/u.test(t) && !/^(untitled|document|scan(ned)?|download|output|export|file|print|pdf|img|image|whatsapp( image| document)?|doc|new|final|attachment)s?[\s\d().-]*(at [\d. ]+([ap]m)?)?$/i.test(t) && !/^[\da-f]{12,}$/i.test(t.replace(/[\s-]/g, '')) ? t : ''; };

/** A rectangle in PDF units as it lies on the turned and flipped page. */
const rect = (vp, [x1, y1, x2, y2]) => { const [a, b] = vp.convertToViewportPoint(x1, y1), [c, d] = vp.convertToViewportPoint(x2, y2); return { x: Math.min(a, c), y: Math.min(b, d), w: Math.abs(c - a), h: Math.abs(d - b) }; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r4 = (n) => Math.round(n * 1e4) / 1e4;

export class Converter {
  constructor(files, { trim = true, spreads = 'auto', wrap = false, ratio = 0, askPassword = null, lanes = 0 } = {}) {
    this.files = files; this.opt = { trim, spreads, wrap, ratio, askPassword, lanes };
    this.kind = isPdf(files[0]) ? 'pdf' : 'pictures';
    this.docs = []; this.dests = new Map(); this.stopped = false;
  }

  async open() {
    if (this.kind === 'pictures') await this.#openPictures(); else await this.#openPdf();
    this.#layout();
    return this.info;
  }

  /** Change how pages are cut after open(), without reading the file again. */
  relayout(o) { Object.assign(this.opt, o); this.#layout(); return this.info; }

  stop() { this.stopped = true; for (const d of this.docs) d.loadingTask.destroy().catch(() => {}); this.docs = []; }

  // ------------------------------------------------------------------ reading

  async #load(first) {
    const m = await pdfjs(), file = this.files[0];
    const src = { cMapUrl: BASE + 'cmaps/', cMapPacked: true, iccUrl: BASE + 'iccs/', standardFontDataUrl: BASE + 'standard_fonts/', wasmUrl: BASE + 'wasm/', isEvalSupported: false, verbosity: 0, password: this.password };
    if (file.size > 32e6) {
      // Large files are read piece by piece from disk, so four copies do not fill the memory.
      const range = new m.PDFDataRangeTransport(file.size, null);
      range.requestDataRange = (a, b) => { file.slice(a, b).arrayBuffer().then((x) => range.onDataRange(a, new Uint8Array(x))); };
      Object.assign(src, { range, disableAutoFetch: true, disableStream: true, rangeChunkSize: 524288 });
    } else src.data = new Uint8Array(await file.arrayBuffer());
    const task = m.getDocument(src);
    let asked = false;
    task.onPassword = async (set, reason) => {
      if (!first || !this.opt.askPassword) return task.destroy();
      asked = true;
      const p = await this.opt.askPassword(reason === 2);
      if (p === null || p === undefined) return task.destroy();
      this.password = p; set(p);
    };
    try { const doc = await task.promise; this.docs.push(doc); return doc; } catch (e) {
      if (asked || /password/i.test(e?.name || '')) throw new ConvertError('This PDF is locked with a password. Enter it, or save a copy without one.');
      if (/InvalidPDF|MissingPDF|FormatError/i.test(e?.name || '')) throw new ConvertError('This file is damaged or is not a PDF. Export it again and try once more.');
      throw e;
    }
  }

  async #openPdf() {
    const doc = await this.#load(true);
    this.raw = [];
    for (let i = 1; i <= doc.numPages; i++) {
      if (this.stopped) throw new ConvertError('Stopped');
      const page = await doc.getPage(i), vp = page.getViewport({ scale: 1 }), t = page._pageInfo?.trim;
      const p = { src: i, w: vp.width, h: vp.height, trim: null };
      if (t) {
        const q = rect(vp, t), x = Math.max(0, q.x), y = Math.max(0, q.y), w = Math.min(p.w, q.x + q.w) - x, h = Math.min(p.h, q.y + q.h) - y;
        if (w > 20 && h > 20 && w * h > p.w * p.h * 0.3 && (p.w - w > 1.5 || p.h - h > 1.5)) p.trim = { x, y, w, h };
      }
      this.raw.push(p);
    }
    const meta = await doc.getMetadata().catch(() => null), own = String(meta?.info?.Title || '').trim();
    const inside = own.length > 3 && own.length < 120 && !/untitled|^microsoft|\.(indd|ai|docx?|pptx?|cdr|psd|pdf|qxd|pub)\b|^[\w-]*\d{4,}[\w-]*$|^document\s*\d*$/i.test(own) ? own : '';
    this.title = named(this.files[0].name) || (inside ? inside.charAt(0).toUpperCase() + inside.slice(1) : '') || titleFrom(this.files[0].name);
    this.outlineRaw = await doc.getOutline().catch(() => null);
  }

  async #openPictures() {
    this.raw = []; this.outlineRaw = null;
    for (const [i, f] of this.files.entries()) {
      let bmp;
      try { bmp = await createImageBitmap(f); } catch { throw new ConvertError(`“${f.name}” could not be opened. Save it as JPG or PNG first.`); }
      this.raw.push({ src: i + 1, w: bmp.width, h: bmp.height, trim: null }); bmp.close();
    }
    this.title = this.files.length > 1 ? titleFrom(this.files[0].name.replace(/[\s_-]*\d+(?=\.\w+$)/, '')) : titleFrom(this.files[0].name);
  }

  /** Decides the pages: trims printers' marks, cuts double pages, and settles on one page shape. */
  #layout() {
    const { trim, spreads, wrap, ratio } = this.opt;
    const box = (p) => (trim && p.trim) || { x: 0, y: 0, w: p.w, h: p.h }, r = (p) => { const b = box(p); return b.w / b.h; };
    const n = this.raw.length, first = r(this.raw[0]), wide = this.raw.map((p) => Math.abs(r(p) / first / 2 - 1) < 0.045);
    const found = n > 2 && first < 1.25 && wide.slice(1).filter(Boolean).length >= Math.max(1, (n - 1) * 0.55);
    const cut = spreads === 'cut' ? this.raw.map((p) => r(p) > 1.15) : spreads === 'auto' && found ? wide : this.raw.map(() => false);
    let out = [];
    for (const [i, p] of this.raw.entries()) {
      const b = box(p);
      if (!cut[i]) { out.push({ src: p.src, box: b }); continue; }
      const half = b.w / 2;
      out.push({ src: p.src, half: 0, box: { ...b, w: half } }, { src: p.src, half: 1, box: { ...b, x: b.x + half, w: half } });
    }
    if (wrap && cut[0] && out.length > 2) out.push(out.shift());   // the first sheet is the cover wrapped round: back on the left, front on the right
    // The commonest shape wins; the first page with that shape gives the size in millimetres.
    const kinds = new Map(); let shape = out[0].box, best = 0;
    for (const o of out) { const k = Math.round(o.box.w / o.box.h * 50), g = kinds.get(k) || { box: o.box, n: 0 }; kinds.set(k, g); if (++g.n > best) { best = g.n; shape = g.box; } }
    const R = ratio || shape.w / shape.h, side = (s) => (R >= 1 ? [s, Math.round(s / R)] : [Math.round(s * R), s]);
    this.out = out; this.size = { s: side(SIDE.s), m: side(SIDE.m), l: side(SIDE.l) };
    if (this.kind === 'pictures') { const long = Math.max(...this.raw.map((p) => Math.max(p.w, p.h))); if (long < SIDE.l * 0.94) this.size.l = long > SIDE.m * 1.2 ? side(long) : null; }
    const mm = 25.4 / 72, odd = out.filter((o) => Math.abs(o.box.w / o.box.h / R - 1) > 0.02).length;
    this.info = {
      kind: this.kind, title: this.title, pages: out.length, sheets: n, ratio: R, odd, trimmed: trim && this.raw.some((p) => p.trim), canTrim: this.raw.some((p) => p.trim),
      spreads: cut.some(Boolean), found, canCut: this.raw.some((p) => r(p) > 1.15), firstWide: r(this.raw[0]) > 1.15,
      mm: this.kind === 'pdf' ? { w: Math.round(shape.w * mm * 10) / 10, h: Math.round(shape.h * mm * 10) / 10 } : null
    };
  }

  /** The page number a link or a contents entry points at. */
  async #dest(d) {
    const doc = this.docs[0], key = typeof d === 'string' ? d : JSON.stringify(d);
    if (!this.dests.has(key)) this.dests.set(key, (async () => {
      const a = typeof d === 'string' ? await doc.getDestination(d) : d;
      if (!Array.isArray(a) || a[0] === null || a[0] === undefined) return 0;
      const i = typeof a[0] === 'object' ? await doc.getPageIndex(a[0]) : Number(a[0]);
      const hits = this.out.map((o, k) => [o, k]).filter(([o]) => o.src === i + 1);
      if (hits.length < 2) return hits.length ? hits[0][1] + 1 : 0;
      const x = a[1]?.name === 'XYZ' ? Number(a[2]) || 0 : 0, mid = this.raw[i].w / 2;
      return hits.find(([o]) => o.half === (x > mid ? 1 : 0))[1] + 1;
    })().catch(() => 0));
    return this.dests.get(key);
  }

  async outline() {
    const list = [];
    const walk = async (items, level) => {
      for (const it of items || []) {
        const page = it.dest ? await this.#dest(it.dest) : 0, title = String(it.title || '').replace(/\s+/g, ' ').trim();
        if (page && title && list.length < 400) list.push({ title: title.slice(0, 160), page, level });
        if (level < 3) await walk(it.items, level + 1);
      }
    };
    await walk(this.outlineRaw, 0);
    return list;
  }

  // ------------------------------------------------------------------ drawing

  /** Calls each(index, page) for every page. Waits for each() before the same lane draws again, so memory stays flat. */
  async run(each, only = null) {
    const todo = only ? [...only] : this.out.map((_, i) => i), cores = navigator.hardwareConcurrency || 4, small = (navigator.deviceMemory || 8) <= 4 || /Mobi|Android/i.test(navigator.userAgent);
    const lanes = this.opt.lanes || (this.kind === 'pictures' ? 2 : small ? 1 : clamp(Math.floor(cores / 2), 1, 4)), type = await encoder();
    let at = 0, failed = null;
    const lane = async (k) => {
      const canvas = document.createElement('canvas');
      let doc = null;
      try {
        while (at < todo.length && !failed && !this.stopped) {
          const i = todo[at++];
          if (this.kind === 'pdf') doc ||= k === 0 ? this.docs[0] : await this.#load(false);
          const page = this.kind === 'pdf' ? await this.#page(doc, this.out[i], canvas) : await this.#picture(this.out[i], canvas);
          if (this.stopped) return;
          Object.assign(page, await copies(canvas, this.size, type));
          await each(i, page);
        }
      } catch (e) { failed ||= e; } finally { canvas.width = canvas.height = 0; }
    };
    const n = Math.min(lanes, Math.max(1, Math.ceil(todo.length / 3)));
    await Promise.all(Array.from({ length: n }, (_, k) => lane(k)));
    if (this.stopped) throw new ConvertError('Stopped');
    if (failed) throw failed;
  }

  /** Where a page lands on the sheet. Nearly the right shape fills it; anything else is centred on white. */
  #fit(box) {
    const [W, H] = this.size.l || this.size.m, near = Math.abs(box.w / box.h / (W / H) - 1) < 0.02;
    const k = (near ? Math.max : Math.min)(W / box.w, H / box.h);
    return { W, H, k, near, x: (W - box.w * k) / 2, y: (H - box.h * k) / 2 };
  }

  async #page(doc, o, canvas) {
    const page = await doc.getPage(o.src), f = this.#fit(o.box);
    canvas.width = f.W; canvas.height = f.H;
    const viewport = page.getViewport({ scale: f.k, offsetX: f.x - o.box.x * f.k, offsetY: f.y - o.box.y * f.k });
    // "print" keeps drawing while the tab is in the background; "display" would pause with it.
    await page.render({ canvas, viewport, intent: 'print', background: '#ffffff' }).promise;
    if (!f.near) margins(canvas, f, o.box);
    const spot = (x, y, w, h) => [(x - o.box.x) * f.k + f.x, (y - o.box.y) * f.k + f.y, w * f.k, h * f.k].map((v, i) => r4(v / (i % 2 ? f.H : f.W)));
    const vp = page.getViewport({ scale: 1 }), text = await lines(page, vp, spot), links = [];
    for (const a of await page.getAnnotations().catch(() => [])) {
      if (a.annotationType !== 2 || !a.rect) continue;
      const q = rect(vp, a.rect), [x, y, w, h] = spot(q.x, q.y, q.w, q.h);
      const c = inside({ x, y, w, h }); if (!c) continue;
      if (a.url) links.push({ ...c, url: a.url }); else if (a.dest) { const to = await this.#dest(a.dest); if (to) links.push({ ...c, to }); }
    }
    for (const l of addresses(text)) if (!links.some((k) => over(k, l) > 0.3)) links.push(l);
    page.cleanup();
    return { text, links };
  }

  async #picture(o, canvas) {
    const f = this.#fit(o.box), bmp = await createImageBitmap(this.files[o.src - 1]), c = canvas.getContext('2d', { alpha: false });
    canvas.width = f.W; canvas.height = f.H;
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, f.W, f.H); c.imageSmoothingQuality = 'high';
    c.drawImage(bmp, o.box.x, o.box.y, o.box.w, o.box.h, f.x, f.y, o.box.w * f.k, o.box.h * f.k); bmp.close();
    return { text: [], links: [] };
  }
}

function margins(canvas, f, box) {
  const c = canvas.getContext('2d'), w = box.w * f.k, h = box.h * f.k;
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#ffffff';
  if (f.x > 0.5) { c.fillRect(0, 0, f.x, f.H); c.fillRect(f.x + w, 0, f.W, f.H); }
  if (f.y > 0.5) { c.fillRect(0, 0, f.W, f.y); c.fillRect(0, f.y + h, f.W, f.H); }
}

// ------------------------------------------------------------------ pictures

let type = null;
/** WebP where the browser can write it; Safari cannot, so it gets JPEG. */
async function encoder() {
  if (!type) {
    const c = document.createElement('canvas'); c.width = c.height = 2;
    const b = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.8));
    type = b && b.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
  }
  return type;
}

const blob = (canvas, mime, q) => new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new ConvertError('This device ran out of memory. Close other tabs, or use a computer.'))), mime, q));

async function copies(canvas, size, mime) {
  const small = (src, [w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { alpha: false }); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h); return c; };
  const same = canvas.width === size.m[0] && canvas.height === size.m[1], m = same ? canvas : small(canvas, size.m), s = small(m, size.s);
  const [bs, bm, bl] = await Promise.all([blob(s, mime, QUALITY.s), blob(m, mime, QUALITY.m), size.l ? blob(canvas, mime, QUALITY.l) : null]);
  const out = { s: bs, m: bm, l: bl, tint: tint(s) };
  if (!same) m.width = 0; s.width = 0;
  return out;
}

/** The colour of a page's border, used behind the closed book and for previews. */
function tint(canvas) {
  const n = 12, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(canvas, 0, 0, n, n);
  const d = x.getImageData(0, 0, n, n).data, sum = [0, 0, 0]; let k = 0;
  for (let i = 0; i < n * n; i++) { const px = i % n, py = (i - px) / n; if (px && py && px < n - 1 && py < n - 1) continue; for (let j = 0; j < 3; j++) sum[j] += d[i * 4 + j]; k++; }
  return '#' + sum.map((v) => Math.round(v / k).toString(16).padStart(2, '0')).join('');
}

// ------------------------------------------------------------------ words

/** Words with their places, joined into lines, so search can point at them and screen readers can read them. */
async function lines(page, vp, spot) {
  let items;
  try { items = (await page.getTextContent()).items; } catch { return []; }
  const out = [], u = vp.scale * (vp.userUnit || 1), t = vp.transform; let cur = null;
  const push = () => { if (cur) { const s = cur.s.replace(/[\u0000-\u001f\ue000-\uf8ff]/g, ' ').replace(/\s+/g, ' ').trim(); if (s) out.push([s.slice(0, 400), ...spot(cur.x, cur.y, cur.w, cur.h)]); } cur = null; };
  for (const it of items) {
    if (!it.str) { if (it.hasEOL) push(); continue; }
    const m = it.transform, a = t[0] * m[0] + t[2] * m[1], b = t[1] * m[0] + t[3] * m[1], c = t[0] * m[2] + t[2] * m[3], d = t[1] * m[2] + t[3] * m[3], e = t[0] * m[4] + t[2] * m[5] + t[4], f = t[1] * m[4] + t[3] * m[5] + t[5];
    const h = Math.hypot(c, d) || Math.hypot(a, b), w = it.width * u;
    if (!h) continue;
    if (!it.str.trim()) { if (w > h * 1.7) push(); else if (cur) cur.s += ' '; if (it.hasEOL) push(); continue; }   // the gap between two columns arrives as one wide space
    if (Math.abs(b) > Math.abs(a) * 0.02) {   // turned text keeps its own box
      push(); const ang = Math.atan2(b, a), cs = Math.cos(ang), sn = Math.sin(ang), xs = [e, e + w * cs, e + h * sn, e + w * cs + h * sn], ys = [f, f + w * sn, f - h * cs, f + w * sn - h * cs];
      cur = { s: it.str, x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; push(); continue;
    }
    const y = f - h * 0.86, gap = cur ? e - (cur.x + cur.w) : 0;
    if (cur && Math.abs(f - cur.f) < h * 0.35 && Math.abs(h - cur.h0) < h * 0.6 && gap > -h * 0.6 && gap < h * 1.7) {
      cur.s += (gap > h * 0.16 && !/\s$/.test(cur.s) && !/^\s/.test(it.str) ? ' ' : '') + it.str;
      cur.w = Math.max(cur.w, e + w - cur.x); cur.y = Math.min(cur.y, y); cur.h = Math.max(cur.h, h * 1.12);
    } else { push(); cur = { s: it.str, x: e, y, w, h: h * 1.12, h0: h, f }; }
    if (it.hasEOL) push();
  }
  push();
  return out.filter(([, x, y, w, h]) => x + w > 0 && y + h > 0 && x < 1 && y < 1).map(([s, x, y, w, h]) => [s, clamp(x, 0, 1), clamp(y, 0, 1), Math.min(w, 1 - clamp(x, 0, 1)), Math.min(h, 1 - clamp(y, 0, 1))].map((v) => (typeof v === 'number' ? r4(v) : v)));
}

const inside = (q) => { const x = clamp(q.x, 0, 1), y = clamp(q.y, 0, 1), w = Math.min(q.x + q.w, 1) - x, h = Math.min(q.y + q.h, 1) - y; return w > 0.004 && h > 0.003 ? { x: r4(x), y: r4(y), w: r4(w), h: r4(h) } : null; };
const over = (a, b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0; };

const ADDRESS = /(https?:\/\/[^\s<>"“”‘’()]+|www\.[^\s<>"“”‘’()]+\.[^\s<>"“”‘’()]+)|([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})|((?:[a-z0-9-]+\.)+(?:com|in|net|org|shop|store|studio|design|co)(?:\/[^\s<>"“”‘’()]*)?)(?![\w@])|(\+\d[\d\s()-]{8,16}\d)/gi;

/** Web, mail and phone numbers printed on the page become links, even when the PDF has none. */
export function addresses(text) {
  const out = [];
  for (const [s, x, y, w, h] of text) {
    for (const m of s.matchAll(ADDRESS)) {
      const str = m[0].replace(/[.,;:!?]+$/, ''), digits = m[4] ? str.replace(/[^\d+]/g, '') : '';
      if (m[4] && (digits.length < 11 || digits.length > 16)) continue;
      const url = m[1] ? (/^http/i.test(str) ? str : 'https://' + str) : m[2] ? 'mailto:' + str : m[4] ? 'tel:' + digits : 'https://' + str;
      const a = m.index / s.length, b = (m.index + str.length) / s.length, c = inside({ x: x + w * a - 0.004, y: y - 0.003, w: w * (b - a) + 0.008, h: h + 0.006 });
      if (c) out.push({ ...c, url });
    }
  }
  return out.slice(0, 40);
}
