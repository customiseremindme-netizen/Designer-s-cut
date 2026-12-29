/** Drag to put things in order: mouse, touch (hold first) and keyboard (Alt and the arrows). */
import { useRef, useState, useEffect } from 'preact/hooks';
import { cx } from './kit.jsx';

export function Sortable({ items, id = (x) => x.uid, onChange, children, class: c, grip, off, tag: Tag = 'ul', item: Item = 'li', itemProps }) {
  const box = useRef(), now = useRef(items), [drag, setDrag] = useState(null), [list, setList] = useState(null);
  const shown = list || items; now.current = shown;
  useEffect(() => setList(null), [items]);
  const move = (from, to) => { const n = [...now.current]; n.splice(to, 0, ...n.splice(from, 1)); now.current = n; setList(n); };
  const start = (e, k) => {
    if (off || e.button > 0 || (grip ? !e.target.closest('[data-grip]') : e.target.closest('button, input, select, textarea, a[href]:not([data-drag])'))) return;
    const el = box.current.querySelector(`[data-key="${CSS.escape(k)}"]`), touch = e.pointerType !== 'mouse' && !grip, x0 = e.clientX, y0 = e.clientY; let ghost = null, hold = null, moved = false, scroll = 0, px = x0, py = y0;
    const lift = () => {
      const r = el.getBoundingClientRect(); moved = true; setDrag(k); navigator.vibrate?.(8);
      ghost = el.cloneNode(true); ghost.classList.add('sort-ghost'); Object.assign(ghost.style, { width: r.width + 'px', height: r.height + 'px', left: r.left + 'px', top: r.top + 'px' }); (el.closest('dialog') || document.body).append(ghost);
      const step = () => { const s = box.current?.closest('[data-scroll]') || document.scrollingElement, b = s === document.scrollingElement ? { top: 0, bottom: innerHeight } : s.getBoundingClientRect(), v = py < b.top + 60 ? py - b.top - 60 : py > b.bottom - 60 ? py - b.bottom + 60 : 0; if (v) s.scrollBy(0, v / 5); scroll = requestAnimationFrame(step); }; scroll = requestAnimationFrame(step);
    };
    const go = (ev) => {
      px = ev.clientX; py = ev.clientY;
      if (!ghost) { const d = Math.hypot(px - x0, py - y0); if (touch) { if (d > 9) end(); return; } if (d < 5) return; lift(); }
      ev.preventDefault(); ghost.style.transform = `translate(${px - x0}px, ${py - y0}px) scale(1.03)`;
      const all = [...box.current.querySelectorAll('[data-key]')], from = all.findIndex((n) => n.dataset.key === k); let best = from, near = Infinity;
      all.forEach((n, i) => { const r = n.getBoundingClientRect(), d = Math.hypot(px - r.left - r.width / 2, (py - r.top - r.height / 2) * 1.4); if (d < near) { near = d; best = i; } });
      if (best !== from) move(from, best);
    };
    const end = () => { clearTimeout(hold); cancelAnimationFrame(scroll); removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); removeEventListener('touchmove', still, { passive: false }); ghost?.remove(); if (moved) { setDrag(null); const n = now.current; addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 50); if (n.some((x, i) => id(x) !== id(items[i]))) onChange(n); } };
    const eat = (ev) => { ev.preventDefault(); ev.stopPropagation(); }, still = (ev) => { if (ghost) ev.preventDefault(); };
    addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end); addEventListener('touchmove', still, { passive: false });
    if (touch) hold = setTimeout(lift, 260);
  };
  const key = (e, i) => {
    if (off || !e.altKey) return;
    const d = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key], n = shown.length;
    if (!d || i + d < 0 || i + d >= n) return;
    e.preventDefault(); const k = id(shown[i]); move(i, i + d); onChange(now.current); requestAnimationFrame(() => box.current?.querySelector(`[data-key="${CSS.escape(k)}"]`)?.focus());
  };
  return <Tag ref={box} class={cx('sort', c, drag && 'is-sorting')}>{shown.map((x, i) => { const k = String(id(x)); return <Item key={k} data-key={k} tabIndex={off ? undefined : 0} {...(itemProps?.(x, i) || {})} class={cx(itemProps?.(x, i)?.class, drag === k && 'is-held')} onPointerDown={(e) => start(e, k)} onKeyDown={(e) => key(e, i)} onDragStart={(e) => e.preventDefault()}>{children(x, i)}</Item>; })}</Tag>;
}
