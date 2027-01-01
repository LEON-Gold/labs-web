// How LABS moves (owner, 2026-12-25; after Vellor 2). Styles: the part «motion» of look.css. The rules: a figure never counts through
// wrong amounts, nothing waits for a movement to end, a pane that is written again does not play again, and «کاهش حرکت» sees none of it.
const MOVE = (() => {
  const root = document.documentElement, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), wide = matchMedia('(min-width: 900px)'), EASE = 'cubic-bezier(.22,1,.3,1)', wait = ms => new Promise(r => setTimeout(r, ms));
  const still = () => !!window.DOTS || calm.matches || document.hidden || !root.animate;

  // ---------- a page arrives: what is on the screen comes one after another, the charts draw themselves ----------
  const NEST = '.home,.side,.plist,.kpis,.ulim,.ucols,.grid,.roster,.links,.mini,.gallery,.stages,.ndl,.pick,#pview,#needs,#owList,#stagebox,#pview>*:not([class])';
  let playT = 0;
  function play(sec) { if (!sec || still()) return; $$('.play').forEach(e => e.classList.remove('play')); void sec.offsetWidth; sec.classList.add('play'); clearTimeout(playT); playT = setTimeout(() => { sec.classList.remove('play'); $$('.quiet').forEach(e => e.classList.remove('quiet')); }, 2300); }
  function arrive(kind) { // «rise»: out of nothing, only on the first page; «settle»: whole from the first frame, so the screen never dips into the dark
    if (still()) return; const sec = $('.sec.on'); if (!sec) return; let k = 0; const list = [];
    const into = e => { if (e.matches(NEST)) [...e.children].forEach(into); else if (e.offsetParent && e.getBoundingClientRect().top < innerHeight && k < 26) { e.style.setProperty('--i', Math.min(k++, 11)); list.push(e); } };
    [...(kind === 'rise' ? $$('#pause>*,#strip>*') : []), ...sec.children].forEach(into); list.forEach(e => e.classList.add(kind)); setTimeout(() => list.forEach(e => { e.classList.remove(kind); e.style.removeProperty('--i'); }), 1700);
    play(sec);
  }

  // ---------- one page dissolves into the next; the menu stands still in front and its lens of glass springs to the open item ----------
  const lit = () => { const a = $('.nav a.on'); if (!a) return; const m = new DOMMatrix(getComputedStyle(a, '::before').transform); return { x: a.offsetLeft + a.offsetWidth / 2 + m.e, y: a.offsetTop + a.offsetHeight / 2 + m.f }; }; // where the lens is now, also on its way
  /** like a drop: long and flat on its way, a little past its place, short and high as it turns, then at rest */
  function slide(was) {
    const a = $('.nav a.on'); if (!a || !was) return; const dx = was.x - a.offsetLeft - a.offsetWidth / 2, dy = was.y - a.offsetTop - a.offsetHeight / 2, d = Math.hypot(dx, dy); if (d < 1) return;
    const past = Math.min(.15, 13 / d), z = -Math.log(past) / Math.hypot(Math.PI, Math.log(past)), T = 820, W = 13.5, wd = W * Math.sqrt(1 - z * z), flat = Math.abs(dx) > Math.abs(dy), far = Math.min(1, d / 110), N = 48; // past: the part of the way it goes too far, never over 13 px
    const at = t => 1 - Math.exp(-z * W * t) * (Math.cos(wd * t) + z * W / wd * Math.sin(wd * t)), top = W * Math.exp(-z / Math.sqrt(1 - z * z) * Math.acos(z));
    const frames = Array.from({ length: N + 1 }, (_, i) => { if (i === N) return 'none'; const t = i / N * T / 1000, p = at(t), v = W * W / wd * Math.exp(-z * W * t) * Math.sin(wd * t) / top, s = (1 + .42 * far * Math.abs(v) ** 1.3) * (1 - .09 * far * Math.max(0, p - 1) / past), o = s ** -.5; return `translate(${(dx * (1 - p)).toFixed(2)}px,${(dy * (1 - p)).toFixed(2)}px) scale(${(flat ? s : o).toFixed(3)},${(flat ? o : s).toFixed(3)})`; });
    a.animate({ transform: frames }, { duration: T, pseudoElement: '::before' });
  }
  /** paint() changes the page; the old one stays whole until the new one has covered it */
  function turn(paint) {
    if (window.DOTS) return DOTS.turn(paint);
    if (root.classList.contains('sp') || still()) return paint();
    const go = () => { const was = lit(); paint(); slide(was); arrive('settle'); };
    if (!document.startViewTransition) return go();
    root.classList.add('vt'); const t = document.startViewTransition(go), end = () => { if (!document.activeViewTransition || document.activeViewTransition === t) root.classList.remove('vt'); };
    t.updateCallbackDone.catch(e => console.error(e)); t.ready.catch(() => {}); t.finished.then(end, end);
  }
  /** a small picture grows into the large one and goes back; `on` opens or closes it */
  async function shot(small, big, on) {
    if (!small || still() || !document.startViewTransition) return on(); await big.decode?.().catch(() => {});
    const open = big.closest('.on'), from = open ? big : small, to = open ? small : big; from.style.viewTransitionName = 'shot';
    const t = document.startViewTransition(() => { from.style.viewTransitionName = ''; on(); if (to.isConnected) to.style.viewTransitionName = 'shot'; }); t.ready.catch(() => {}); const end = () => { small.style.viewTransitionName = big.style.viewTransitionName = ''; }; t.finished.then(end, end);
  }

  // ---------- a pane is written again: only what changed moves, from its old value to the new one ----------
  const PARTS = [['.bar i', e => e.style.width, 'width'], ['.ubars i', e => e.style.height, 'height'], ['.fg', e => e.getAttribute('stroke-dasharray'), 'strokeDasharray'], ['.dial b,.ln .t>span,.info-pill b,.kpi b', e => e.textContent, null]];
  const read = el => PARTS.map(([s, f]) => $$(s, el).map(f));
  function swap(el, html, first) {
    if (first || still() || !el.offsetParent) { el.innerHTML = html; return; }
    const was = read(el); el.innerHTML = html;
    if (el.closest('.play')) el.classList.add('quiet');
    PARTS.forEach(([s, f, prop], i) => { const now = $$(s, el); if (now.length !== was[i].length) return; now.forEach((e, n) => { const a = was[i][n], b = f(e); if (a === b || !a) return; prop ? e.animate({ [prop]: [a, b] }, { duration: 900, easing: EASE }) : e.animate({ color: ['#FFF3D6', '#F3D9A2', getComputedStyle(e).color], textShadow: ['0 0 18px rgb(240 206 138/.9)', '0 0 10px rgb(240 206 138/.4)', '0 0 0 transparent'] }, { duration: 1500, easing: 'ease-out' }); }); });
    el.getAnimations({ subtree: true }).forEach(a => { if (a.effect.getTiming().iterations === Infinity) a.startTime = 0; }); // what turns without end goes on from where it was
  }
  /** a list changes: what stays glides to its new place, what is new rises, what leaves is gone first */
  async function flip(box, change, leave) {
    if (still()) return change(); const at = () => new Map($$('[data-id]', box).map(e => [e.dataset.id, e]));
    if (leave) await leave.animate({ opacity: [1, 0], transform: ['none', 'scale(.96)'] }, { duration: 220, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
    const was = new Map([...at()].map(([k, e]) => [k, e.getBoundingClientRect()])); await change();
    for (const [k, e] of at()) { const a = was.get(k), b = e.getBoundingClientRect(); if (b.top > innerHeight * 1.5) continue; if (!a) e.animate({ opacity: [0, 1], transform: ['translateY(-14px)', 'none'] }, { duration: 520, easing: EASE }); else if (Math.abs(a.left - b.left) + Math.abs(a.top - b.top) > 1) e.animate({ transform: [`translate(${a.left - b.left}px,${a.top - b.top}px)`, 'none'] }, { duration: 560, easing: EASE }); }
  }
  /** one pass of light over the silk */
  function pass() { const s = $('.scene'); if (still() || !s) return; s.classList.remove('pass'); void s.offsetWidth; s.classList.add('pass'); }
  const shake = e => { if (!still()) e?.animate({ transform: ['none', 'translateX(-7px)', 'translateX(7px)', 'translateX(-5px)', 'translateX(5px)', 'none'] }, { duration: 380 }); };

  // ---------- the leaf flies from one place to another and becomes the leaf that stands there ----------
  const place = () => { // where it will stand on the page that is open
    if ($('#gate.on')) return $('#gate .door>img'); const b = $('[data-sec=overview] .leaf>span'), r = b?.getBoundingClientRect(); return r && r.height && r.top > 0 && r.top + r.height * .7 < innerHeight ? b : $$('.brand img').find(e => e.offsetParent || e.getClientRects().length); };
  function fly(leaf, to) { // leaf: an element of the same shape, lying in front
    const a = leaf.getBoundingClientRect(), b = to.getBoundingClientRect(); to.classList.add('away');
    return leaf.animate({ transform: ['none', `translate(${b.left + b.width / 2 - a.left - a.width / 2}px,${b.top + b.height / 2 - a.top - a.height / 2}px) scale(${b.height / a.height})`] }, { duration: 1050, easing: 'cubic-bezier(.65,0,.12,1)', fill: 'forwards' }).finished.catch(() => {}).then(() => to.classList.remove('away'));
  }
  const first = () => { root.classList.add('first'); arrive('rise'); pass(); setTimeout(() => root.classList.remove('first'), 1900); };

  // ---------- the opening screen: a line of gold draws the leaf, it grows from its foot to its tips, the name appears, and it flies to its place ----------
  let ready, isReady = false, door = null; const loaded = new Promise(r => { ready = () => { if (door) { const o = door; door = null; through(o); } if (!isReady) { isReady = true; r(); } }; }); // ready(): the page has been written, or the door stands there
  (async () => {
    if (window.DOTS) return DOTS.open(loaded);
    const s = $('#splash'); if (!s || calm.matches || !root.animate) { s?.remove(); await loaded; return first(); } // shown at every opening and every reload (the owner's wish)
    root.classList.add('sp'); let skip; const pressed = new Promise(r => { skip = () => r(true); }), on = ['pointerdown', 'keydown']; on.forEach(k => addEventListener(k, skip, true));
    await $('#splash img').decode?.().catch(() => {}); s.classList.add('go');
    const show = Promise.all(s.getAnimations({ subtree: true }).filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished)).then(() => false, () => false);
    const fast = await Promise.race([pressed, Promise.all([show, Promise.race([loaded, wait(7000)])]).then(() => false)]); on.forEach(k => removeEventListener(k, skip, true));
    s.classList.add('done'); const to = fast ? null : place(); root.classList.remove('sp'); first();
    if (to) { await fly($('.sp-leaf', s), to); } else { s.classList.add('cut'); await wait(280); }
    s.remove(); if (!isReady) { await loaded; first(); }
  })();
  /** the key fits: the door opens as soon as the page behind it is written, and its leaf flies to the page's leaf */
  const enter = open => { if (window.DOTS) { door = open; return; } still() || root.classList.contains('sp') ? open() : door = open; };
  async function through(open) {
    if (window.DOTS) return DOTS.turn(open);
    const l = $('#gate .door>img'), r = l.getBoundingClientRect(), c = l.cloneNode(); Object.assign(c.style, { position: 'fixed', zIndex: 60, left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', filter: getComputedStyle(l).filter }); c.className = 'flying'; document.body.append(c);
    open(); const to = place(); first(); if (to) await fly(c, to); c.remove();
  }

  // ---------- small answers: the silk leans after the pointer, a pane is lit where the pointer is, dust of gold around the leaf ----------
  let lean = 0; addEventListener('pointermove', e => { if (window.DOTS || lean || e.pointerType === 'touch' || calm.matches || !wide.matches) return;
    lean = requestAnimationFrame(() => { lean = 0; const x = e.clientX / innerWidth - .5, y = e.clientY / innerHeight - .5; root.style.setProperty('--dx', (x * -16).toFixed(1) + 'px'); root.style.setProperty('--dy', (y * -9).toFixed(1) + 'px');
      const g = e.target.closest?.('.pc,.pane,.lnk,.strip,.kpi,.tab'); if (g) { const r = g.getBoundingClientRect(); g.style.setProperty('--mx', (e.clientX - r.left | 0) + 'px'); g.style.setProperty('--my', (e.clientY - r.top | 0) + 'px'); } }); }, { passive: true });
  addEventListener('DOMContentLoaded', () => { if (window.DOTS || calm.matches) return; let q = 7; const rnd = () => (q = q * 16807 % 2147483647) / 2147483647;
    for (const h of $$('.leaf,#gate .door')) { const d = document.createElement('b'); d.className = 'dust'; d.setAttribute('aria-hidden', 'true'); d.innerHTML = Array.from({ length: 13 }, () => { const t = 7 + rnd() * 9; return `<i style="left:${(4 + rnd() * 92).toFixed(1)}%;top:${(38 + rnd() * 60).toFixed(1)}%;--s:${(1.6 + rnd() * 2.6).toFixed(1)}px;--x:${(rnd() * 46 - 23).toFixed(0)}px;animation-duration:${t.toFixed(1)}s;animation-delay:-${(rnd() * t).toFixed(1)}s"></i>`; }).join(''); h.prepend(d); } });
  return { turn, swap, flip, shot, pass, shake, enter, ready, play: () => play($('.sec.on')) };
})();
