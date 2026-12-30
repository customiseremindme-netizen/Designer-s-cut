/** What a reader leaves in their own browser. Everything still works when storage is blocked. */
export const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
export const write = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage blocked or full */ } };
export const readJson = (k) => { try { return JSON.parse(read(k)); } catch { return null; } };
export const newId = (n = 16) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
