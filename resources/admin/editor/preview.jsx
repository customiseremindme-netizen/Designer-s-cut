/** The reader's own view, fed with what is being edited. */
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';

const MOVES = ['speed', 'shading', 'gloss', 'edges'];

export function Preview({ uid, state, notes, stamp = '', page = 1, onPage, goTo }) {
  const frame = useRef(), sent = useRef({}), ready = useRef(false), now = useRef(), at = useRef(page), heard = useRef(onPage), raf = useRef(0), show = useRef(0), want = useRef(0), late = useRef(0);
  now.current = { ...state, notes }; heard.current = onPage;
  /** Turn to a page. Reports about other pages do not count until it is there. */
  const turnTo = (n, note) => { at.current = want.current = n; clearTimeout(late.current); late.current = setTimeout(() => { want.current = 0; }, 1600); post(note ? { note } : { page: n }); };
  const post = (m) => frame.current?.contentWindow?.postMessage({ editor: true, ...m }, location.origin);
  // Only what changed is sent, at most once a frame.
  const push = () => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      if (!ready.current) return;
      const m = {}, s = now.current, was = sent.current.settings && JSON.parse(sent.current.settings); let any = false;
      for (const k of ['settings', 'title', 'outline', 'hotspots', 'notes']) { if (s[k] === undefined) continue; const j = JSON.stringify(s[k]); if (j !== sent.current[k]) { m[k] = s[k]; sent.current[k] = j; any = true; } }
      if (!any) return;
      post(m);
      // Turn a page to show what the change does.
      if (was && m.settings && (was.effect !== m.settings.effect || MOVES.some((k) => was[k] !== m.settings[k]))) { clearTimeout(show.current); show.current = setTimeout(() => post({ demo: true }), was.effect !== m.settings.effect ? 420 : 380); }
    });
  };
  // In place before the frame can load: a preview that is ready sooner than we listen would never hear from us.
  useLayoutEffect(() => {
    const on = (e) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow || !e.data?.flipbook) return;
      if (e.data.flipbook === 'ready') { ready.current = true; sent.current = {}; push(); if (at.current > 1) requestAnimationFrame(() => turnTo(at.current)); }
      // An open spread shows two pages. Keep the one being worked on when it is one of them.
      if (e.data.flipbook === 'page') {
        const open = e.data.pages || [e.data.page];
        if (want.current) { if (!open.includes(want.current)) return; want.current = 0; }
        if (!open.includes(at.current)) at.current = e.data.page;
        heard.current?.(at.current);
      }
    };
    addEventListener('message', on);
    return () => { removeEventListener('message', on); cancelAnimationFrame(raf.current); clearTimeout(show.current); clearTimeout(late.current); };
  }, []);
  useLayoutEffect(() => { ready.current = false; sent.current = {}; }, [uid, stamp]);
  useEffect(push, [state, notes]);
  useEffect(() => { if (goTo) { if (ready.current) turnTo(goTo.page, goTo.note); else at.current = goTo.page; } }, [goTo]);
  return <iframe key={uid + stamp} ref={frame} class="preview" src={`/admin/preview/${uid}`} title="Preview of the flipbook" allow="fullscreen; autoplay; clipboard-write" />;
}
