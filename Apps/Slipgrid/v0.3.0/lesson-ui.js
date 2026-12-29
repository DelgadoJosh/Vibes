// The Lessons panel: two sets to pick from, and the original lessons one step at a time (the follow-along track is track-ui.js). Your own setup is put aside during a lesson and comes back after.
import { LESSONS, passes } from './lessons.js';
import { Scene, clone } from './scene.js';
import { legalCorner } from './physics.js';
import { startTrack } from './track-ui.js';

export function startLessons(app) {
  const box = document.getElementById('learn'), { V, store } = app, saved = store.get('lessons'), done = new Set(Array.isArray(saved) ? saved.filter((x) => typeof x === 'string') : []); let L = null, at = 0, picked = null, solved = [];
  const el = (tag, text, cls, fn) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; if (fn) n.onclick = fn; return n; };
  const state = () => ({ phi: V.phi, now: V.now, items: app.scene.items });

  app.el = el; let set = store.get('set') === 'original' ? 'original' : 'track';
  app.putAside = () => { if (!app.lesson) { app.saveNow(); app.lesson = { scene: app.scene, view: { phi: V.target, R: V.R, now: V.now }, show: { ...app.S.show } }; } else Object.assign(app.S.show, app.lesson.show); };
  app.bringBack = (keep) => {
    const mine = app.lesson, items = app.scene.items; app.lesson = null; app.S.show = mine.show; app.showUI(); app.scene = mine.scene; app.sel = app.other = app.tool = null;
    if (keep) { app.scene.replace(items); app.go('build'); app.toast('Yours to play with. Undo brings your old setup back.'); } else { V.R = mine.view.R; V.now = mine.view.now; app.turnTo(mine.view.phi); }
    list(); app.changed();
  };
  function list() {
    const sets = el('div', undefined, 'sets'); sets.setAttribute('role', 'group'); sets.setAttribute('aria-label', 'Lesson set'); for (const [id, t] of [['track', 'Follow along'], ['original', 'Original lessons']]) { const b = el('button', t, '', () => { set = id; store.set('set', id); list(); box.querySelector(`[data-set=${id}]`).focus(); }); b.dataset.set = id; b.setAttribute('aria-pressed', set === id); sets.append(b); }
    if (set === 'track') { box.replaceChildren(el('h2', 'Lessons'), sets); app.trackUI.list(box); return; }
    const o = el('ol', undefined, 'lessons'); o.append(...LESSONS.map((l, i) => { const li = el('li'), b = el('button', undefined, '', () => open(i)); b.append(el('i', done.has(l.id) ? '✓' : String(i + 1), done.has(l.id) ? 'done' : ''), el('b', l.title), el('small', l.about)); b.dataset.lesson = l.id; if (done.has(l.id)) b.setAttribute('aria-label', `${l.title}, done`); li.append(b); return li; }));
    box.replaceChildren(el('h2', 'Lessons'), sets, o);
  }
  function open(i) {
    app.putAside();
    L = LESSONS[i]; Object.assign(app.S.show, { grid: true, cone: true, home: true, hyper: false }, L.show); app.showUI();
    app.scene = new Scene(clone(L.items)); app.tool = null; app.measuring = false; V.playing = false; V.R = L.R; V.now = L.view?.now ?? 0; V.phi = V.target = L.view?.phi ?? 0; pair(L.pair); picked = null; solved = []; at = 0; go(0);
  }
  function pair(p) { app.sel = p ? { id: p[0] } : null; app.other = p ? { id: p[1] } : null; }
  function close(keep) {
    L = null; app.bringBack(keep);
  }
  function go(n) {
    at = n; const s = L.steps[n];
    if (s) { if (s.from) { if (s.from.now !== undefined) V.now = s.from.now; if (s.from.phi !== undefined) app.turnTo(s.from.phi); } if (s.pair) pair(s.pair); for (const i of s.add || []) if (!app.scene.items.some((x) => x.name === i.name)) app.scene.add(i.type, clone(i)); }
    else { done.add(L.id); store.set('lessons', [...done]); app.hooks.sound('finish'); } show(); app.changed();
  }
  function show(focus) {
    const s = L.steps[at], i = LESSONS.indexOf(L), head = el('div', undefined, 'crumbs'); head.append(el('button', 'All lessons', '', () => close(false)), el('b', `${i + 1}. ${L.title}`), el('span', s ? `${at + 1} of ${L.steps.length}` : 'Done'));
    const out = [head, el('h2', `${i + 1}. ${L.title}`)], nav = el('div', undefined, 'chips steps'), next = (label = 'Next') => el('button', label, 'primary', () => go(at + 1)); if (at && s) nav.append(el('button', 'Back', '', () => go(at - 1)));
    if (!s) {
      out.push(el('p', 'That’s the lesson. Everything on the glass is live, so try your own what-ifs.', 'step')); if (LESSONS[i + 1]) nav.append(el('button', `Next: ${LESSONS[i + 1].title}`, 'primary', () => open(i + 1))); nav.append(el('button', 'Play with this setup', '', () => close(true)), el('button', 'Start again', '', () => open(i)));
    } else if (s.say) { out.push(el('p', s.say, 'step')); nav.append(next()); } else if (s.ask) {
      out.push(el('p', s.ask, 'step')); const o = el('div', undefined, 'options'); o.setAttribute('role', 'group'); o.setAttribute('aria-label', 'Your prediction'); s.options.forEach((t, k) => { const b = el('button', t, '', () => { picked = k; app.hooks.sound('pick'); show('.primary'); }); b.setAttribute('aria-pressed', picked === k); o.append(b); }); out.push(o);
      if (picked !== null) { out.push(el('p', 'Alright. Now let’s test it on the globe to check.', 'say')); nav.append(next('Test it')); }
    } else {
      out.push(el('p', s.task, 'step task')); if (solved[at]) {
        const a = el('p', undefined, 'answer'), q = s.verdict && L.steps.slice(0, at).findLast((x) => x.ask); if (q && picked !== null) a.append(el('b', picked === q.right ? `You said “${q.options[picked]}”. Right! ` : `You said “${q.options[picked]}”. Surprise: `)); a.append(s.then); a.tabIndex = -1; out.push(a); nav.append(next());
      } else nav.append(el('button', 'Show me', '', demo));
    }
    out.push(nav); box.replaceChildren(...out); if (focus) box.querySelector(focus)?.focus(); box.parentElement.scrollTop = 0;
    if (focus === '.answer') box.querySelector('.answer').scrollIntoView({ block: 'nearest' });
  }
  function demo() {
    const s = L.steps[at], w = s.show || {}; if (s.goal !== undefined) app.turnTo(s.goal); if (w.phi !== undefined) app.turnTo(w.phi); if (w.now !== undefined) V.now = w.now;
    if (w.corner) { const [name, k, p] = w.corner, i = app.scene.items.find((x) => x.name === name); if (i) { app.scene.mark(); i.pts[k] = legalCorner(i.pts, k, p); } else return open(LESSONS.indexOf(L)); } app.changed();
  }
  app.hooks.change.push(() => { // a task is done once the globe has settled on an answer
    const s = L?.steps[at]; if (!s?.task || solved[at] || app.busy() || V.playing || V.phi !== V.target || !passes(s, state())) return;
    solved[at] = true; if (s.goal !== undefined) app.turnTo(s.goal); if (s.after) V.now = s.after.now; app.hooks.sound('right'); show('.answer');
  });
  startTrack(app); app.lessons = { open, close, get now() { return L && { id: L.id, at, solved: !!solved[at] }; } }; list();
}
