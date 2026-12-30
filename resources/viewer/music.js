/**
 * Background music. It starts with the reader's first touch, plays on the pages it belongs to,
 * and steps aside for films, sounds on a page and other browser tabs.
 */
export class Music {
  constructor(app) {
    this.app = app; this.holds = new Set();
    const { signal } = app.off, root = app.root, start = () => this.wake();
    // Browsers accept different moments as a touch, so try each until one works.
    for (const e of ['pointerdown', 'pointerup', 'click']) root.addEventListener(e, start, { signal, passive: true });
    addEventListener('keydown', (e) => { if (!app.inline || root.contains(e.target)) start(); }, { signal });
    document.addEventListener('visibilitychange', () => this.update(), { signal });
    root.addEventListener('play', (e) => { if (e.target !== this.audio) this.hold(e.target); }, { signal, capture: true });
    for (const e of ['pause', 'ended']) root.addEventListener(e, (x) => { if (x.target !== this.audio) this.release(x.target); }, { signal, capture: true });
    signal.addEventListener('abort', () => { clearTimeout(this.end); this.audio?.pause(); });
  }

  get cfg() { return this.app.settings.music || {}; }
  get here() { const { from = 1, to = 0 } = this.cfg, last = +to || Infinity; return this.app.pages.some((p) => p >= from && p <= last); }
  hold(why) { this.holds.add(why); this.update(); }
  release(why) { if (this.holds.delete(why)) this.update(); }
  wake() { if (!this.awake && this.cfg.src) { this.touched = true; this.update(); } }

  update() {
    const { cfg } = this, a = this.audio;
    if (a && this.src !== cfg.src) { a.pause(); this.audio = null; this.awake = false; this.over = false; }
    // Elements that left the page no longer play.
    for (const n of this.holds) if (n?.nodeType && !n.isConnected) this.holds.delete(n);
    const want = !!cfg.src && this.touched && this.app.loud && !document.hidden && !this.holds.size && !this.over && this.here;
    if (want) this.play(); else if (this.audio && !this.audio.paused) this.fade(0, () => this.audio?.pause());
  }

  play() {
    const { cfg } = this;
    if (!this.audio) {
      const a = this.audio = new Audio(); this.src = cfg.src; a.preload = 'auto'; a.src = cfg.src;
      a.addEventListener('ended', () => { this.over = true; });
      // A phone ignores the volume of an audio element, so it goes through the mixer where there is one.
      this.gain = null;
      try { if (this.app.sound.ready()) { const c = this.app.sound.ctx; this.gain = c.createGain(); this.gain.gain.value = 0; c.createMediaElementSource(a).connect(this.gain).connect(c.destination); } } catch { this.gain = null; }
      if (!this.gain) a.volume = 0;
    }
    this.audio.loop = cfg.loop !== false;
    clearTimeout(this.end);
    if (this.gain) this.app.sound.ready();
    if (!this.audio.paused) return this.fade(+cfg.volume);
    // Loading takes a moment. Whoever switched the sound off meanwhile must not hear it start.
    this.audio.play().then(() => { this.awake = true; this.update(); }).catch(() => { /* not allowed yet: the next touch tries again */ });
  }

  fade(to, then) {
    clearTimeout(this.end); clearInterval(this.step);
    if (this.gain) { const g = this.gain.gain, t = this.gain.context.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(to, t + 0.7); } else {
      const a = this.audio, from = a.volume, t0 = performance.now();
      this.step = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / 700); a.volume = from + (to - from) * k; if (k === 1) clearInterval(this.step); }, 40);
    }
    if (then) this.end = setTimeout(then, 760);
  }
}
