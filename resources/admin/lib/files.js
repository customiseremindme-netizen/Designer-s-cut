/** Large files go up in pieces, so a lost connection costs one piece and not the whole file. */
import { request, workspace, ApiError } from './api.js';
import { boot } from './store.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const newId = (n = 12) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
export const PIECE = 8388608;

/** Tries again when the connection drops or the server is busy; stops at once for anything a retry cannot fix. */
export async function steady(send) {
  for (let n = 0; ; n++) {
    try { return await send(); } catch (e) {
      if (e.name === 'AbortError' || !(e instanceof ApiError) || ![0, 429, 500, 502, 503, 504].includes(e.status) || n >= 6) throw e;
      await wait(Math.min(20000, 700 * 2 ** n) * (0.7 + Math.random() * 0.6));
    }
  }
}

export const SOUND = { accept: '.mp3,.m4a,audio/mpeg,audio/mp4', is: /\.(mp3|m4a)(\?|$)/i };
export const FILM = { accept: '.mp4,.webm,video/mp4,video/webm', is: /\.(mp4|webm)(\?|$)/i };

/** Sends a sound or a film and answers with the stored file. The server looks at what is in it, not at its name. */
export async function sendMedia(file, { signal, progress } = {}) {
  const max = boot.value.site.maxUpload, ws = workspace.value, id = newId(16);
  if (file.size > max * 1048576) throw new Error(`“${file.name}” is larger than ${max} MB.`);
  if (!file.size) throw new Error(`“${file.name}” is empty.`);
  // Small enough to show how far it is, large enough not to ask the server a hundred times.
  const piece = Math.min(PIECE, Math.max(1048576, Math.ceil(file.size / 40))), of = Math.ceil(file.size / piece);
  for (let i = 0; i < of; i++) {
    progress?.(i / of);
    const at = i * piece, r = await steady(() => request('POST', 'assets/media', { raw: file.slice(at, at + piece), query: { id, i, of, at, name: file.name }, signal, ws }));
    if (r.file) return r.file;
  }
  throw new Error('That did not work. Try again.');
}
