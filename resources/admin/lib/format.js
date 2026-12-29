/** Dates, money and sizes, said the way people say them. */
import { boot } from './store.js';

const zone = () => boot.value?.site.timezone;
const fmt = (o) => { try { return new Intl.DateTimeFormat('en-GB', { timeZone: zone(), ...o }); } catch { return new Intl.DateTimeFormat('en-GB', o); } };
export const num = (n) => Number(n || 0).toLocaleString('en-IN');
export const day = (t) => (t ? fmt({ day: 'numeric', month: 'short', year: 'numeric' }).format(t * 1000) : '');
export const dayTime = (t) => (t ? fmt({ day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(t * 1000) : '');
export function ago(t) {
  if (!t) return 'never';
  const s = Date.now() / 1000 - t;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) { const h = Math.floor(s / 3600); return `${h} hour${h > 1 ? 's' : ''} ago`; }
  if (s < 86400 * 2) return 'yesterday';
  if (s < 86400 * 14) return `${Math.floor(s / 86400)} days ago`;
  return day(t);
}
/** "in 3 days", "today", "2 days ago", for dates that matter by the day. */
export function when(t) {
  const d = Math.ceil((t - Date.now() / 1000) / 86400);
  return d > 1 ? `in ${d} days` : d === 1 ? 'within a day' : d === 0 ? 'today' : d === -1 ? 'yesterday' : d < -60 ? day(t) : `${-d} days ago`;
}
export function money(paise, cur = boot.value?.site.currency || 'INR') {
  const v = (paise || 0) / 100;
  try { return new Intl.NumberFormat(cur === 'INR' ? 'en-IN' : 'en', { style: 'currency', currency: cur, minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(v); } catch { return `${cur} ${v}`; }
}
export const size = (b) => (b >= 1073741824 ? (b / 1073741824).toFixed(1).replace('.0', '') + ' GB' : b >= 1048576 ? Math.round(b / 1048576) + ' MB' : Math.max(1, Math.round((b || 0) / 1024)) + ' KB');
export const megabytes = (mb) => (mb === null ? 'Unlimited' : size(mb * 1048576));
export const plural = (n, one, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;
export const bare = (u) => String(u || '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
/** A moment as the text a date-and-time field wants, in this computer's own time zone, and back. */
export const toField = (t) => { if (!t) return ''; const d = new Date(t * 1000); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
export const fromField = (s) => (s ? Math.floor(new Date(s).getTime() / 1000) : null);
