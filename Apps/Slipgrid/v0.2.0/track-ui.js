// The follow-along track's panel: chapters, one step at a time, with the instrument's parts brought in as they're introduced.
import { TRACK, arrive, settle, passed, MINE } from './track.js';
import { LESSONS } from './lessons.js';
import { Scene, clone, fmt } from './scene.js';
import { clampPhi } from './physics.js';

export function startTrack(app) {
  const box = document.getElementById('learn'), { V, store } = app, el = app.el, raw = store.get('track') || {}, ids = TRACK.map((c) => c.id);
  const log = { done: Array.isArray(raw.done) ? raw.done.filter((x) => ids.includes(x)) : [], at: {}, last: ids.includes(raw.last) ? raw.last : null, open: raw.open === true };
  for (const c of TRACK) { const n = raw.at?.[c.id]; if (Number.isInteger(n) && n > 0 && n <= c.steps.length) log.at[c.id] = n; }
  let L = null, at = 0, solved = false, m = null, guess = {}, tried = new Set(), again = null; // guess[k] is the option picked at step k; again is the second try after a wrong guess
  const save = () => store.set('track', log), say = (t, cls) => el('p', t, cls);
  const state = () => ({ phi: V.phi, now: V.now, slide: V.slide, chart: V.chart, items: app.scene.items, base: V.base, R: V.R });

  function list(host) {
    host.append(say('Eight short chapters, starting from how to read the glass. Each one goes with a video in a YouTube series, or works by itself.', 'say'));
    const c = TRACK.find((x) => x.id === log.last); if (c && !log.done.includes(c.id) && log.at[c.id]) host.append(el('button', `Carry on: chapter ${ids.indexOf(c.id) + 1}, step ${Math.min(log.at[c.id], c.steps.length - 1) + 1}`, 'primary carry', () => open(ids.indexOf(c.id))));
    const o = el('ol', undefined, 'lessons'); o.append(...TRACK.map((l, i) => { const li = el('li'), b = el('button', undefined, '', () => open(i)), done = log.done.includes(l.id); b.append(el('i', done ? '✓' : String(i + 1), done ? 'done' : ''), el('b', l.title), el('small', l.about)); b.dataset.chapter = l.id; if (done) b.setAttribute('aria-label', `${l.title}, done`); li.append(b); return li; })); host.append(o);
  }
  function open(i, fresh) { app.putAside(); L = TRACK[i]; guess = {}; log.last = L.id; log.open = true; document.body.classList.add('track'); let k = fresh || log.done.includes(L.id) ? 0 : log.at[L.id] || 0; if (k >= L.steps.length) k = 0; go(k, true); app.resize(); }
  function leave(keep) { L = null; app.track = null; log.open = false; save(); document.body.classList.remove('track'); Object.assign(V, { base: 0, slide: 0, slideTarget: 0 }); app.bringBack(keep); app.resize(); }
  app.closeTrack = () => { if (L) leave(false); };
  function go(k, jump) {
    at = k; log.at[L.id] = k; solved = false; tried = new Set(); again = null; V.playing = false; const s = L.steps[k];
    if (!s) { if (!log.done.includes(L.id)) log.done.push(L.id); delete log.at[L.id]; log.open = false; save(); app.hooks.sound('finish'); show(); app.changed(); return; }
    save(); const had = app.scene.items, a = arrive(L, k), before = app.track?.parts, was = JSON.stringify(app.track?.setup); let items = a.items;
    if (s.keep && had.some((i) => i.name === MINE)) { items = clone(had); a.now = items.find((i) => i.name === MINE).pts[0].t; } else if (s.play === 'trip') a.now = items[0].pts[0].t;
    if (!s.keep && !jump && was === JSON.stringify(a.items)) items = null; // same things on the glass: leave them be
    if (items) app.scene = new Scene(clone(items)); app.sel = app.other = null; app.measuring = false; app.tool = s.tool || null;
    const from = Array.isArray(s.play) ? s.play[0] : s.play === 'trip' ? a.now : -Infinity, to = Array.isArray(s.play) ? s.play[1] : s.play === 'trip' ? items.find((i) => i.name === MINE).pts.at(-1).t : Infinity;
    app.track = { parts: a.parts, unit: a.unit, light: a.light, stage: L.stage || 'glass', move: s.move || [], setup: a.items, play: s.play ? [from, to] : null, slider: !!s.slider, turn: a.parts.has('crank') };
    Object.assign(V, { R: a.R, base: a.base, now: a.now }); V.chart = { ...a.chart }; V.slideTarget = a.slide; if (jump || !before) { V.phi = V.target = a.phi; V.slide = a.slide; } else app.turnTo(a.phi); if (s.slider || a.unit !== L.steps[k - 1]?.view?.unit) V.slide = V.slideTarget;
    if (s.spot && !(jump && k)) app.spot = { part: s.spot, a: 1.6 }; else app.spot = null;
    m = { phi0: a.phi, now0: a.now, turned: 0, a0: a.chart.a }; show(); app.resize(); app.changed();
  }
  const quizNow = () => again ?? (L.steps[at].quiz ? { q: L.steps[at], right: false } : null);
  function options(o, chosen, pick, off = new Set()) { const d = el('div', undefined, 'options'); d.setAttribute('role', 'group'); d.setAttribute('aria-label', 'Answers'); o.forEach((x, k) => { const b = el('button', x.t, '', () => pick(k)); b.setAttribute('aria-pressed', chosen === k); b.disabled = off.has(k); d.append(b); }); return d; }
  function show(focus) {
    const s = L.steps[at], i = TRACK.indexOf(L), head = el('div', undefined, 'crumbs'), nav = el('div', undefined, 'chips steps'), next = (t = 'Next') => el('button', t, 'primary', () => go(at + 1)), out = [head, el('h2', `${i + 1}. ${L.title}`)];
    head.append(el('button', 'All lessons', '', () => leave(false)), el('b', `${i + 1}. ${L.title}`), el('span', s ? `${at + 1} of ${L.steps.length}` : 'Done'));
    const watch = () => { const a = el('a', `Watch chapter ${i + 1} on YouTube ↗`, 'watch'); a.href = L.video; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
    if (at === 0) out.push(watch());
    const fresh = () => { if (at && s) nav.append(el('button', 'Back', '', () => go(at - 1))); };
    if (!s) {
      out.push(say(i === 7 ? 'That’s the last chapter. You can read a space-time diagram, and turn one, too.' : 'That’s the chapter. Nicely done.', 'step'), watch());
      if (TRACK[i + 1]) nav.append(el('button', `Next: ${TRACK[i + 1].title}`, 'primary', () => open(i + 1, !log.at[ids[i + 1]])));
      for (const id of L.compare || []) { const n = LESSONS.findIndex((x) => x.id === id); nav.append(el('button', `Compare with the original lesson: ${LESSONS[n].title}`, '', () => { leave(false); app.lessons.open(n); })); }
      if (!L.stage) nav.append(el('button', 'Play with this setup', '', () => leave(true))); nav.append(el('button', 'Start again', '', () => open(i, true)));
    } else if (s.say) { out.push(say(s.say, 'step')); if (s.play) out.push(say('Press Play or drag the white tab to see it move.', 'say')); fresh(); nav.append(next()); }
    else if (s.ask) {
      out.push(say(s.ask, 'step'), options(s.options, guess[at], (k) => { guess[at] = k; app.hooks.sound('pick'); show('.primary'); })); fresh();
      if (guess[at] !== undefined) { out.push(say(`Alright. Now let’s test it on the ${L.stage === 'chart' ? 'chart' : 'globe'} to check.`, 'say hold')); nav.append(next('Test it')); }
    } else if (s.quiz) {
      out.push(say(s.quiz, 'step'), rows(s)); quiz(out, s, solved, (k) => { if (s.options[k].ok) { solved = true; app.hooks.sound('right'); show('.answer'); } else { tried.add(k); app.hooks.sound('pick'); show('.why'); } }); fresh(); if (solved) { out.push(answer([s.yes])); nav.append(next()); }
    } else {
      out.push(say(s.do, 'step task')); if (s.slider) out.push(slider()); out.push(rows(s)); fresh();
      if (!solved) nav.append(el('button', 'Show me', '', demo)); else {
        const ask = s.verdict ? L.steps.slice(0, at).findLastIndex((x) => x.ask) : -1, q = L.steps[ask], g = guess[ask], wrong = q && g !== undefined && !q.options[g].ok;
        out.push(answer([q && g !== undefined && el('b', `You guessed “${q.options[g].t}”. ${wrong ? '' : 'Right! '}`), wrong && `${q.options[g].why} `, s.then]));
        if (wrong && !again) again = { right: false, tried: new Set([g]) };
        if (wrong && !again.right) { const bad = again.last; out.push(say('So, now that you’ve seen it, which is it?', 'say'), options(q.options, undefined, (k) => { if (q.options[k].ok) { again.right = true; app.hooks.sound('right'); show('.primary'); } else { again.last = k; again.tried.add(k); app.hooks.sound('pick'); show('.why'); } }, again.tried)); if (bad !== undefined) out.push(why(q.options[bad].why)); } else { if (wrong) out.push(say(`“${q.options.find((x) => x.ok).t}”. That’s it.`, 'say')); nav.append(next()); }
      }
    }
    out.push(nav); box.replaceChildren(...out.filter(Boolean)); box.parentElement.scrollTop = 0; if (focus) { const f = box.querySelector(focus); f?.focus({ preventScroll: focus !== '.primary' }); if (focus !== '.primary') f?.scrollIntoView({ block: 'nearest' }); } readings();
  }
  const why = (t) => { const p = say(t, 'why'); p.tabIndex = -1; return p; };
  function answer(bits) { const a = el('p', undefined, 'answer'); a.append(...bits.filter(Boolean)); a.tabIndex = -1; return a; }
  function quiz(out, s, ok, pick) { out.push(options(s.options, ok ? s.options.findIndex((x) => x.ok) : undefined, ok ? () => {} : pick, ok ? new Set() : tried)); const last = [...tried].at(-1); if (!ok && last !== undefined) out.push(why(`${s.options[last].why} Have another try.`)); }
  function rows(s) { if (!s.read) return null; const d = el('dl', undefined, 'rows live'); for (const [l] of s.read(state())) d.append(el('dt', l), el('dd')); return d; }
  function readings() { const s = L?.steps[at], d = s?.read && box.querySelector('.live'); if (d) s.read(state()).forEach(([, v], k) => { const n = d.querySelectorAll('dd')[k]; if (n.textContent !== v) n.textContent = v; }); const i = box.querySelector('#ride'); if (i) { if (document.activeElement !== i || app.busySlide) i.value = V.slideTarget; const t = speed(V.slideTarget); box.querySelector('#ride-says').textContent = t; i.setAttribute('aria-valuetext', t); } }
  const speed = (v) => (app.track?.unit.speed ? `${fmt(v * app.track.unit.x, 1)} ${app.track.unit.speed}` : `${fmt(v, 2)}c`);
  function slider() { const w = el('label', undefined, 'slider'), o = el('output'), i = el('input'); o.id = 'ride-says'; Object.assign(i, { id: 'ride', type: 'range', min: 0, max: 0.8, step: 0.05 }); i.value = V.slideTarget; i.oninput = () => { V.slide = V.slideTarget = +i.value; app.busySlide = true; app.wake(); }; i.onchange = () => { app.busySlide = false; app.wake(); }; w.append(el('span', 'Your speed, to the right'), o, i); return w; }
  function demo() {
    const s = L.steps[at], view = { phi: V.target, now: V.now, slide: V.slideTarget, chart: { ...V.chart }, base: V.base, R: V.R }, items = settle(s, view, app.scene.items); if (items !== app.scene.items) app.scene = new Scene(clone(items)); app.tool = null; V.now = view.now; V.slideTarget = view.slide; m.turned = Math.max(m.turned, Math.abs(view.chart.a - V.chart.a)); app.chartTo(view.chart); app.turnTo(clampPhi(view.phi)); if (s.keep) { solve(s); return; } app.changed();
  }
  function solve(s) { solved = true; if (s.goal !== undefined) app.turnTo(s.goal); if (s.settle?.chart) app.chartTo(s.settle.chart); if (s.after?.now !== undefined) V.now = s.after.now; app.hooks.sound('right'); show('.answer'); app.changed(); }
  app.hooks.change.push(() => {
    if (!L) return; const s = L.steps[at]; m.turned = Math.max(m.turned, Math.abs(V.chart.a - m.a0)); for (const i of app.scene.items) if (s?.tool && i.type === 'path' && i.name !== MINE) { i.name = MINE; i.icon = 'boat'; }
    readings(); if (!s?.do || solved || app.busy() || app.busySlide || V.playing || V.phi !== V.target || V.slide !== V.slideTarget || app.chartMoving?.() || !passed(s, state(), m)) return; solve(s);
  });
  app.trackUI = { list, open, leave, resume: () => { if (log.open && log.last) { open(ids.indexOf(log.last)); return true; } return false; }, get now() { return L && { id: L.id, at, solved, step: L.steps[at] }; } };
}
