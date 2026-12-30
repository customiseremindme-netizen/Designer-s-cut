/** The working catalogue in the opening: the real viewer, on the mat, with its ruler underneath. */
import './hero.css';
import { Viewer, luminance, inkOn } from '../viewer/main.js';
import { Ruler } from '../viewer/ui/ruler.js';
import { h } from '../viewer/ui/dom.js';

const NAMES = { magazine: 'Magazine', book: 'Hardback', album: 'Album', notebook: 'Spiral bound', slider: 'Slider', coverflow: 'Cover flow', cards: 'Card stack', scroll: 'Scroll' };
const box = document.getElementById('hero'), demos = JSON.parse(box.dataset.demos), stage = box.querySelector('.hero-stage'), foot = box.querySelector('.hero-foot'), mat = box.closest('.mat');
/** Same rule as mat_ink() on the server: the brand's own colour when it is readable on the mat. */
const matInk = (mat, accent) => { const a = luminance(mat), b = accent ? luminance(accent) : 0; return accent && (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5 ? accent : inkOn(mat); };
let view = null, at = -1, effect = '';

const rule = h('div.fv.hero-rule');
const picks = h('div.picks', { role: 'group', 'aria-label': 'Choose a catalogue' }, demos.map((d, i) => h('button', { type: 'button', title: `${d.title}, ${d.by}`, 'aria-label': `${d.title}, ${d.by}`, onclick: () => show(i) }, h('img', { src: d.thumb, alt: '' }))));
const select = h('select', { id: 'effect', onchange: () => { effect = select.value; const s = view.settings; s.effect = effect; view.buildChrome(); view.measure(false); view.stage.setEffect(effect); ruler(); view.changed(true); setTimeout(() => view.stage.engine.canTurn?.(1) && view.turn(1), 350); } }, Object.entries(NAMES).filter(([k]) => k !== 'scroll').map(([k, v]) => h('option', { value: k, text: v })));
foot.append(rule, h('div.hero-row', {}, demos.length > 1 ? picks : h('p.hero-title', { text: demos[0].title }), h('label.effects', { for: 'effect' }, h('span', { text: 'Page effect' }), select)));

function ruler() { rule.replaceChildren(); view.ruler = new Ruler(view); rule.append(view.ruler.el); view.ruler.draw(); }

/** Leafs from the cover to page 4 by itself, and stops at the first touch. */
let touched = false;
for (const e of ['pointerdown', 'keydown', 'wheel']) box.addEventListener(e, () => { touched = true; }, { passive: true, capture: true });
function opening(v, wait) {
  touched = false;
  const on = () => { if (v === view && !touched && !document.hidden && Math.max(...v.pages) < 4) v.stage.engine.turn(1); };
  v.stage.on('settle', () => setTimeout(on, 420)); setTimeout(on, wait);
}

function show(i, first = false) {
  if (i === at) return;
  at = i;
  const d = demos[i], c = d.config, root = h('div'), old = view;
  stage.append(root);
  view = new Viewer(root, { book: c.book, brand: c.brand, inline: true, embedded: true, links: { share: d.url }, settings: { ...c.settings, effect: effect || c.settings.effect, toolbar: 'none', tone: luminance(d.tint || '#0f4d3f') > 0.2 ? 'light' : 'dark', deepLink: false, hint: false, wheel: 'none', background: { type: 'color', color: 'transparent' }, sound: { on: false }, controls: { ...c.settings.controls, sound: false }, autoplay: { on: false } } });
  select.value = view.settings.effect;
  [...picks.children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
  const tint = d.tint || '#0f4d3f', on = matInk(tint, c.brand.accent);
  mat.style.setProperty('--mat', tint); mat.style.setProperty('--mat-ink', on); mat.style.setProperty('--mat-on', inkOn(on));
  const ready = () => { stage.classList.add('is-on'); old?.destroy(); ruler(); if (!view.reduced) opening(view, first ? 700 : 450); };
  const wait = new MutationObserver(() => { if (root.classList.contains('is-ready')) { wait.disconnect(); ready(); } });
  if (root.classList.contains('is-ready')) ready(); else wait.observe(root, { attributes: true, attributeFilter: ['class'] });
}
show(0, true);
