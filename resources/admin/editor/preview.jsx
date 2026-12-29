/** The reader's own view, fed with what is being edited. */
import { useEffect, useRef } from 'preact/hooks';

const MOVES = ['speed', 'shading', 'gloss', 'edges'];

export function Preview({ uid, state, stamp = '', page = 1, onPage, goTo }) {
  const frame = useRef(), sent = useRef({}), ready = useRef(false), now = useRef(state), at = useRef(page), heard = useRef(onPage), raf = useRef(0), show = useRef(0);
  now.current = state; heard.current = onPage;
  const post = (m) => frame.current?.contentWindow?.postMessage({ editor: true, ...m }, location.origin);
  // Only what changed is sent, at most once a frame.
  const push = () => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      if (!ready.current) return;
      const m = {}, s = now.current, was = sent.current.settings && JSON.parse(sent.current.settings); let any = false;
      for (const k of ['settings', 'title', 'outline', 'hotspots']) { const j = JSON.stringify(s[k]); if (j !== sent.current[k]) { m[k] = s[k]; sent.current[k] = j; any = true; } }
      if (!any) return;
      post(m);
      // Turn a page to show what the change does.
      if (was && m.settings && (was.effect !== m.settings.effect || MOVES.some((k) => was[k] !== m.settings[k]))) { clearTimeout(show.current); show.current = setTimeout(() => post({ demo: true }), was.effect !== m.settings.effect ? 420 : 380); }
    });
  };
  useEffect(() => {
    const on = (e) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow || !e.data?.flipbook) return;
      if (e.data.flipbook === 'ready') { ready.current = true; sent.current = {}; push(); if (at.current > 1) requestAnimationFrame(() => post({ page: at.current })); }
      if (e.data.flipbook === 'page') { at.current = e.data.page; heard.current?.(e.data.page); }
    };
    addEventListener('message', on);
    return () => { removeEventListener('message', on); cancelAnimationFrame(raf.current); clearTimeout(show.current); };
  }, []);
  useEffect(() => { ready.current = false; sent.current = {}; }, [uid, stamp]);
  useEffect(push, [state]);
  useEffect(() => { if (goTo && ready.current) { at.current = goTo.page; post({ page: goTo.page }); } }, [goTo]);
  return <iframe key={uid + stamp} ref={frame} class="preview" src={`/admin/preview/${uid}`} title="Preview of the flipbook" allow="fullscreen; autoplay; clipboard-write" />;
}
