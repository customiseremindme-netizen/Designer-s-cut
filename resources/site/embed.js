/**
 * Places catalogues on any website.
 *   <div data-flipbook="https://…/brand/catalogue"></div>            shown in the page
 *   <div data-flipbook="…" data-view="cover"></div>                  the cover, opens over the page
 *   <a href="…" data-flipbook>Read the catalogue</a>                 any link or button, opens over the page
 *   <script async src="https://…/embed.js"></script>                 once per page
 * Optional: data-height="640", data-page="3", data-title="…"
 */
(() => {
  if (window.Flipbook) return window.Flipbook.scan();
  const css = `.flipbook-in{position:relative;width:100%;overflow:hidden;border-radius:inherit}.flipbook-in iframe{display:block;width:100%;height:100%;border:0}.flipbook-cover{display:inline-block;position:relative;padding:0;border:0;background:none;cursor:pointer;max-width:100%;perspective:1200px}.flipbook-cover img{display:block;max-width:100%;height:auto;border-radius:1px 3px 3px 1px;box-shadow:0 1px 2px rgb(0 0 0/.25),0 22px 34px -18px rgb(0 0 0/.5);transform-origin:left;transition:transform .5s cubic-bezier(.2,.8,.2,1)}.flipbook-cover:hover img{transform:rotateY(-13deg)}.flipbook-over{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#e4e7e3;overflow:hidden}.flipbook-over::backdrop{background:rgb(0 0 0/.6)}.flipbook-over iframe{position:absolute;top:env(safe-area-inset-top,0px);left:env(safe-area-inset-left,0px);width:calc(100% - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px));height:calc(100% - env(safe-area-inset-top,0px));border:0}.flipbook-over button{position:absolute;z-index:2;left:50%;top:calc(10px + env(safe-area-inset-top,0px));margin-left:-24px;width:48px;height:48px;border:0;border-radius:50%;background:#fff;color:#10201b;box-shadow:0 2px 12px rgb(0 0 0/.24);cursor:pointer;display:grid;place-items:center}.flipbook-over svg{width:20px;height:20px}@media(prefers-reduced-motion:reduce){.flipbook-cover img{transition:none}}`;
  const style = document.createElement('style'); style.textContent = css; document.head.append(style);
  const frames = new Map();
  const url = (u) => { try { const x = new URL(u, location.href); return /^https?:$/.test(x.protocol) ? x : null; } catch { return null; } };
  const src = (u, page) => { const x = new URL(u); x.searchParams.set('embed', '1'); if (page > 1) x.searchParams.set('page', page); x.hash = ''; return x.href; };
  const frame = (u, title, page) => { const f = document.createElement('iframe'); f.src = src(u, page); f.title = title || 'Catalogue'; f.loading = 'lazy'; f.allow = 'fullscreen; autoplay; clipboard-write; web-share'; f.allowFullscreen = true; return f; };

  function inline(box, u) {
    const w = document.createElement('div'); w.className = 'flipbook-in';
    const f = frame(u, box.dataset.title, +box.dataset.page), fixed = box.dataset.height; let book = null;
    const size = () => {
      if (fixed) { w.style.height = /^\d+$/.test(fixed) ? fixed + 'px' : fixed; return; }
      if (book?.height) { w.style.height = book.height + 'px'; return; }
      const W = w.clientWidth, r = book?.ratio || 0.707, two = book ? book.spread : true, wide = W >= 720;
      const page = wide ? (W - 152) / (two && W * 0.5 > 300 ? 2 : 1) : W - 20;
      w.style.height = Math.round(Math.max(340, Math.min(page / r + (wide ? 150 : 124), Math.max(420, innerHeight * 0.92), 980))) + 'px';
    };
    w.append(f); box.replaceChildren(w); size(); new ResizeObserver(size).observe(w);
    frames.set(f, (m) => {
      if (m.flipbook === 'ready') { book = m; size(); }
      if (m.flipbook === 'height') { book = { height: m.height }; size(); f.contentWindow.postMessage({ flipbookCommand: 'hello' }, '*'); }
      if (m.flipbook === 'open' && url(m.url)) open(m.url, { title: m.title });
      box.dispatchEvent(new CustomEvent('flipbook', { detail: m, bubbles: true }));
    });
  }

  function cover(box, u) {
    const b = document.createElement('button'), i = new Image(); b.type = 'button'; b.className = 'flipbook-cover'; b.setAttribute('aria-label', box.dataset.title || 'Open the catalogue');
    i.alt = ''; i.width = +box.dataset.width || 260; b.append(i); box.replaceChildren(b); b.onclick = () => open(u.href, box.dataset);
    fetch(`${u.origin}/oembed?url=${encodeURIComponent(u.href)}`).then((r) => r.json()).then((d) => { i.src = d.cover_url || d.thumbnail_url; if (!box.dataset.title) b.setAttribute('aria-label', 'Open ' + d.title); }).catch(() => { b.textContent = box.dataset.title || 'Open the catalogue'; });
  }

  function open(u, o = {}) {
    const x = url(u); if (!x) return;
    const d = document.createElement('dialog'), f = frame(x.href, o.title, +o.page), c = document.createElement('button'); d.className = 'flipbook-over'; f.loading = 'eager';
    c.type = 'button'; c.setAttribute('aria-label', 'Close'); c.innerHTML = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 4l12 12M16 4L4 16"/></svg>';
    const root = document.documentElement, was = root.style.overflow, close = () => d.close();
    c.onclick = close; d.addEventListener('close', () => { root.style.overflow = was; frames.delete(f); d.remove(); });
    frames.set(f, (m) => { if (m.flipbook === 'escape') close(); if (m.flipbook === 'ready') f.focus(); window.dispatchEvent(new CustomEvent('flipbook', { detail: m })); });
    d.append(f, c); document.body.append(d); root.style.overflow = 'hidden'; d.showModal(); return { close };
  }

  function scan(r = document) {
    for (const el of r.querySelectorAll('[data-flipbook]:not([data-flipbook-on])')) {
      el.dataset.flipbookOn = '';
      if (el.matches('a,button')) { el.addEventListener('click', (e) => { const u = url(el.dataset.flipbook || el.href); if (u && !e.metaKey && !e.ctrlKey) { e.preventDefault(); open(u.href, el.dataset); } }); continue; }
      const u = url(el.dataset.flipbook); if (!u) continue;
      (el.dataset.view === 'cover' ? cover : inline)(el, u);
    }
  }
  addEventListener('message', (e) => { if (!e.data?.flipbook) return; for (const [f, run] of frames) if (f.contentWindow === e.source) run(e.data); });
  window.Flipbook = { open, scan };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => scan()); else scan();
})();
