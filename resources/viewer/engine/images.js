/**
 * Page image loading. Three sizes per page: s (thumbnail), m (reading), l (zoom).
 * Images are fully decoded before they are handed out, so swapping one in never flashes.
 */
export class ImageStore {
  constructor(book) {
    this.book = book;
    this.cache = new Map();
    this.done = new Map();
    this.queue = [];
    this.active = 0;
  }

  url(n, size) {
    const p = this.book.pages[n - 1];
    return p ? p[size] || p.m || p.s : null;
  }

  ready(n, size = 'm') { return this.done.get(size + n) || null; }

  load(n, size = 'm', urgent = false) {
    const key = size + n;
    let job = this.cache.get(key);
    if (job) {
      if (urgent && !job.started) this.start(job);
      return job.promise;
    }
    const url = this.url(n, size);
    if (!url) return Promise.reject(new Error('No image for page ' + n));
    job = { key, url, started: false };
    job.promise = new Promise((res, rej) => { job.res = res; job.rej = rej; });
    job.promise.catch(() => {});
    this.cache.set(key, job);
    if (urgent) this.start(job); else { this.queue.push(job); this.pump(); }
    return job.promise;
  }

  start(job) {
    if (job.started) return;
    job.started = true;
    this.active++;
    const img = new Image();
    img.decoding = 'async';
    img.draggable = false;
    if (/^https?:/.test(job.url) && new URL(job.url).origin !== location.origin) img.crossOrigin = 'anonymous';
    img.src = job.url;
    const finish = () => { this.active--; this.pump(); };
    const loaded = img.decode ? img.decode() : new Promise((r, j) => { img.onload = r; img.onerror = j; });
    loaded.catch(() => new Promise((r, j) => { // decode() can reject on an aborted decode while the image is fine
      if (img.complete && img.naturalWidth) r(); else { img.onload = r; img.onerror = j; }
    })).then(() => { this.done.set(job.key, img); job.res(img); finish(); }, (e) => { this.cache.delete(job.key); job.rej(e); finish(); });
  }

  pump() {
    while (this.active < 4 && this.queue.length) this.start(this.queue.shift());
  }

  /** Fetch these pages next, dropping older background requests that have not begun. */
  prefetch(pages, size = 'm') {
    for (const j of this.queue) this.cache.delete(j.key);
    this.queue = [];
    for (const n of pages) if (n >= 1 && n <= this.book.pages.length) this.load(n, size);
  }

  /** A decoded copy sized for the screen, ready for the GPU. */
  async bitmap(n, w, h) {
    const img = await this.load(n, 'm', true);
    const k = Math.min(1, w / img.naturalWidth);
    const W = Math.max(1, Math.round(img.naturalWidth * k)), H = Math.max(1, Math.round(img.naturalHeight * k));
    if (self.createImageBitmap) {
      try { return await createImageBitmap(img, k < 1 ? { resizeWidth: W, resizeHeight: H, resizeQuality: 'high' } : undefined); } catch { /* fall through */ }
    }
    return this.scaled(img, W, H);
  }

  scaled(img, W, H) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(img, 0, 0, W, H);
    return c;
  }
}
