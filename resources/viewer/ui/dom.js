/** Tiny element builder: h('button.cls', { onclick, html }, children) */
export function h(tag, attrs, ...kids) {
  const [name, ...cls] = tag.split('.');
  const n = document.createElement(name || 'div');
  if (cls.length) n.className = cls.join(' ');
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'html') n.innerHTML = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') { for (const [p, x] of Object.entries(v)) p.startsWith('--') ? n.style.setProperty(p, x) : (n.style[p] = x); }
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(3)) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
export const button = (cls, icon, label, onclick, more = {}) => h('button.' + cls, { type: 'button', 'aria-label': label, 'data-tip': label, html: icon, onclick, ...more });
export const digits = (n) => Number(n).toLocaleString('en-IN');

/** Only web, mail and phone links ever become clickable. */
export function safeUrl(u) {
  u = String(u || '').trim();
  if (!u) return '';
  if (/^(https?:|mailto:|tel:|sms:|whatsapp:)/i.test(u)) return u;
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return '';
  return u.startsWith('/') || u.startsWith('#') ? u : 'https://' + u;
}
/** Lower case without accents, one character for one character, so positions still match the original. */
export const fold = (s) => { let o = ''; for (const c of String(s).split('')) { const f = c.toLowerCase().normalize('NFKD'); o += f[0] && !/[\u0300-\u036f]/.test(f[0]) ? f[0] : c; } return o; };
