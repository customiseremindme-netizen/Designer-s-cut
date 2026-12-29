/** Paper sounds, synthesised on the spot so there is no audio file to download. */
export class Sound {
  constructor() { this.on = false; this.volume = 0.5; }

  ready() {
    if (this.ctx) return this.ctx.state === 'running' || (this.ctx.resume(), true);
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return false;
    const c = this.ctx = new A();
    const len = c.sampleRate * 0.7, buf = this.noise = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let a = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; a = a * 0.86 + w * 0.14; const crackle = Math.random() < 0.0016 ? (Math.random() * 2 - 1) * 2.4 : 0; d[i] = w * 0.55 + a * 1.5 + crackle; }
    return true;
  }

  burst(t, { dur, from, to, q = 0.8, gain, attack = 0.25, type = 'bandpass' }) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.playbackRate.value = 0.9 + Math.random() * 0.25;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain * this.volume, t + dur * attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(c.destination);
    s.start(t, Math.random() * 0.2, dur + 0.02);
  }

  play({ hard = false, soft = false, drag = false } = {}) {
    if (!this.on || document.hidden || !this.ready()) return;
    const t = this.ctx.currentTime + 0.01, r = 0.92 + Math.random() * 0.16;
    if (soft) return this.burst(t, { dur: 0.16, from: 900 * r, to: 420, gain: 0.16, attack: 0.3 });
    if (hard) { this.burst(t, { dur: 0.34, from: 700 * r, to: 300, gain: 0.2 }); this.burst(t + 0.62, { dur: 0.12, from: 240, to: 90, gain: 0.9, attack: 0.08, type: 'lowpass' }); return; }
    this.burst(t, { dur: drag ? 0.22 : 0.42, from: 2100 * r, to: 5200 * r, q: 0.7, gain: 0.3, attack: 0.55 });
    if (!drag) this.burst(t + 0.34, { dur: 0.2, from: 3400 * r, to: 1100, q: 0.6, gain: 0.26, attack: 0.18 });
  }
}
