/** Reading statistics. No cookies: a visit is a random id that lives as long as the tab. */
export class Track {
  constructor(app, cfg) {
    this.app = app; this.cfg = cfg; this.q = []; this.seen = null;
    if (!cfg?.url) return;
    this.id = cfg.visit || Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 16);
    let tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* old browser */ }
    this.meta = { tz, lang: navigator.language, w: screen.width, touch: matchMedia('(pointer: coarse)').matches ? 1 : 0, ref: cfg.source === 'embed' ? document.referrer : document.referrer, src: cfg.source || 'link' };
    this.event('open', app.book.start || 1);
    this.timer = setInterval(() => { this.lap(); this.flush(); }, 15000);
    addEventListener('visibilitychange', () => { if (document.hidden) { this.lap(); this.paused = true; this.flush(true); } else { this.paused = false; if (this.seen) this.seen.t = performance.now(); } });
    addEventListener('pagehide', () => { this.lap(); this.flush(true); });
    setTimeout(() => this.flush(), 1200);
  }
  event(type, page = 0, ref = '') { if (this.cfg?.url) { this.q.push([type, page || 0, String(ref ?? ''), Date.now()]); if (this.q.length > 40) this.flush(); } }
  /** Pages now on screen; time on the previous ones is counted. */
  pages(list) { if (!this.cfg?.url) return; this.lap(); this.seen = { list, t: performance.now(), fresh: true }; }
  lap() {
    const s = this.seen;
    if (!s || this.paused) return;
    const now = performance.now(), ms = Math.min(120000, Math.round(now - s.t));
    s.t = now;
    if (ms < 400) return;
    for (const n of s.list) this.q.push([s.fresh ? 'view' : 'stay', n, String(ms), Date.now()]);
    s.fresh = false;
  }
  flush(leaving = false) {
    if (!this.cfg?.url || !this.q.length) return;
    const body = JSON.stringify({ b: this.cfg.id, v: this.id, k: this.cfg.key || '', m: this.meta, e: this.q.splice(0, 200) });
    if (leaving && navigator.sendBeacon?.(this.cfg.url, new Blob([body], { type: 'text/plain' }))) return;
    fetch(this.cfg.url, { method: 'POST', body, headers: { 'Content-Type': 'text/plain' }, keepalive: true, credentials: 'omit' }).catch(() => {});
  }
}
