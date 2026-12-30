/** Small form builder shared by the reader gate, the enquiry list and the password screen. */
import { h } from './dom.js';
export function form(app, fields, { submit, onsubmit, consent, extra }) {
  const t = app.t, inputs = {};
  const rows = fields.map((f) => {
    const id = 'fv-' + f.key + Math.random().toString(36).slice(2, 6);
    const label = f.label || t(f.key);
    const auto = { name: 'name', email: 'email', phone: 'tel', company: 'organization', city: 'address-level2', password: 'current-password', code: 'one-time-code' }[f.key] || 'off';
    const input = f.type === 'textarea' ? h('textarea', { id, rows: 3, name: f.key }) : f.type === 'select' ? h('select', { id, name: f.key }, h('option', { value: '', text: '' }), (f.options || []).map((o) => h('option', { value: o, text: o })))
      : h('input', { id, name: f.key, type: f.type || ({ email: 'email', phone: 'tel', password: 'password' }[f.key] || 'text'), autocomplete: auto, inputmode: { phone: 'tel', code: 'numeric' }[f.key] || null, maxlength: f.key === 'code' ? 10 : 300 });
    if (f.value) input.value = f.value;
    input.required = !!f.required;
    const err = h('p.fv-err', { id: id + 'e', role: 'alert' });
    inputs[f.key] = { f, input, err };
    input.addEventListener('input', () => { err.textContent = ''; input.removeAttribute('aria-invalid'); });
    return h('div.fv-field', {}, h('label', { for: id }, label, f.required ? '' : h('small', { text: t('optional') })), input, err);
  });
  let agree = null;
  if (consent) { agree = h('input', { type: 'checkbox', required: true }); rows.push(h('label.fv-agree', {}, agree, h('span', { text: consent }))); }
  const problem = h('p.fv-err.is-form', { role: 'alert' }), btn = h('button.fv-cta', { type: 'submit' }, h('span', { text: submit }));
  const el = h('form.fv-form', { novalidate: true }, rows, problem, h('div.fv-form-foot', {}, btn, extra || ''));
  const flag = (k, msg) => { const { input, err } = inputs[k]; err.textContent = msg; input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', err.id); input.focus(); };
  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    const values = {}; let bad = null;
    for (const [k, { f, input }] of Object.entries(inputs)) {
      const v = values[k] = input.value.trim();
      const wrong = f.required && !v ? t('required') : v && f.key === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? t('badEmail') : v && f.key === 'phone' && v.replace(/\D/g, '').length < 7 ? t('badPhone') : '';
      if (wrong && !bad) bad = [k, wrong];
    }
    if (bad) return flag(...bad);
    if (agree && !agree.checked) { problem.textContent = t('required'); agree.focus(); return; }
    problem.textContent = ''; btn.disabled = true; const old = btn.textContent; btn.firstChild.textContent = t('sending');
    try { await onsubmit(values, { flag, problem }); } catch (x) { problem.textContent = x.message && x.known ? x.message : t('failed'); }
    btn.disabled = false; btn.firstChild.textContent = old;
  });
  return el;
}

export async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || ''); e.known = !!j.error; e.status = r.status; throw e; }
  return j;
}
