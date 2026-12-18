/* manfolio · DOM layer: scroll conductor, chapter state, reveals, nav, ID badge.
   Scroll conductor approach from MengTo/Skills (build-threejs-scroll-worlds/references/scroll-conductor.js),
   MIT License, Copyright (c) 2026 Meng To — https://github.com/MengTo/skills/blob/main/LICENSE */

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(pointer: fine)').matches;
const sections = [...document.querySelectorAll('[data-chapter]')];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (c, t, l, dt) => c + (t - c) * (1 - Math.exp(-l * dt));

/* reveals */
const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add('in')), { threshold: 0.1, rootMargin: '0px 0px -8% 0px' });
sections.forEach((s) => (reduce ? s.classList.add('in') : io.observe(s)));

/* nav */
const top = document.getElementById('top'), menuBtn = document.getElementById('menuBtn'), nav = document.getElementById('nav');
menuBtn.addEventListener('click', () => {
  const open = nav.classList.toggle('open');
  menuBtn.setAttribute('aria-expanded', open); menuBtn.textContent = open ? 'Close' : 'Menu';
});
nav.addEventListener('click', (e) => { if (e.target.closest('a') && nav.classList.contains('open')) menuBtn.click(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) { menuBtn.click(); menuBtn.focus(); } });
document.getElementById('copyMail')?.addEventListener('click', async (e) => {
  try { await navigator.clipboard.writeText('smanikumar95@gmail.com'); e.target.textContent = 'Copied ✓'; }
  catch { e.target.textContent = 'smanikumar95@gmail.com'; }
  setTimeout(() => (e.target.textContent = 'Copy address'), 2200);
});

/* chapter state */
const rail = [...document.querySelectorAll('[data-rail]')], navs = [...document.querySelectorAll('[data-nav]')];
const navFor = [null, 1, 2, 2, 4, 5];
function setChapter(i) {
  rail.forEach((a) => a.setAttribute('aria-current', +a.dataset.rail === i ? 'true' : 'false'));
  navs.forEach((a) => a.setAttribute('aria-current', +a.dataset.nav === navFor[i] ? 'true' : 'false'));
}

/* scroll conductor: native scroll is the source of truth */
let anchors = [];
function measure() {
  const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
  anchors = sections.map((el, i) => {
    if (i === 0) return 0;
    if (i === sections.length - 1) return clamp(el.offsetTop + Math.min(el.offsetHeight, innerHeight) * 0.25, 0, max);
    return clamp(el.offsetTop + el.offsetHeight * 0.5 - innerHeight * 0.5, 0, max);
  });
  for (let i = 1; i < anchors.length; i++) anchors[i] = Math.max(anchors[i], anchors[i - 1] + 1);
}
function progressAt(y) {
  if (y <= anchors[0]) return 0;
  for (let i = 0; i < anchors.length - 1; i++) if (y <= anchors[i + 1]) return i + clamp((y - anchors[i]) / Math.max(1, anchors[i + 1] - anchors[i]), 0, 1);
  return anchors.length - 1;
}
let exact = 0, smooth = 0, active = -1, last = 0;
const pointer = { x: 0, y: 0 };
const read = () => { exact = progressAt(scrollY); top.classList.toggle('scrolled', scrollY > 30); };
measure(); read(); smooth = exact;
addEventListener('scroll', read, { passive: true });
let lastW = innerWidth;
addEventListener('resize', () => { if (!fine && innerWidth === lastW) return; lastW = innerWidth; measure(); read(); }, { passive: true });
if ('ResizeObserver' in window) new ResizeObserver(() => { measure(); read(); }).observe(document.body);
document.fonts?.ready.then(() => { measure(); read(); });
if (fine) addEventListener('pointermove', (e) => { pointer.x = (e.clientX / innerWidth) * 2 - 1; pointer.y = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });

/* world */
let world = null;
const loader = document.getElementById('loader');
const hideLoader = () => loader.classList.add('done');
setTimeout(hideLoader, 3500);
const gl = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } })();
if (gl) {
  import('./world.js').then(async (m) => {
    world = await m.createWorld(document.getElementById('gl'), { reduce, fine, labels: document.getElementById('labels') });
    requestAnimationFrame(hideLoader);
  }).catch((err) => { console.error(err); document.documentElement.classList.add('no-webgl'); hideLoader(); });
} else { document.documentElement.classList.add('no-webgl'); hideLoader(); }

let running = true;
document.addEventListener('visibilitychange', () => { running = !document.hidden; last = 0; if (running) requestAnimationFrame(tick); });
function tick(now) {
  if (!running) return;
  const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60; last = now;
  smooth = reduce ? exact : damp(smooth, exact, 4.0, dt);
  if (Math.abs(smooth - exact) < 1e-4) smooth = exact;
  const idx = clamp(Math.round(exact), 0, sections.length - 1);
  if (idx !== active) { active = idx; setChapter(idx); }
  if (world) world.render(smooth, exact, pointer, dt);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

/* hanging ID badge: idle sway, drag to swing, springs back */
(function badge() {
  const el = document.getElementById('swing'); if (!el) return;
  let angle = 0, vel = 0, drag = false, t = 0;
  const angleAt = (e) => {
    const r = el.getBoundingClientRect(), ox = r.left + r.width / 2, oy = r.top;
    return clamp((Math.atan2(e.clientX - ox, e.clientY - oy) * -180) / Math.PI, -35, 35);
  };
  el.addEventListener('pointerdown', (e) => { drag = true; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', (e) => { if (!drag) return; const a = angleAt(e); vel = a - angle; angle = a; });
  const up = () => { drag = false; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  (function frame() {
    if (!drag) { const target = reduce ? 0 : Math.sin(t / 95) * 2.2; vel += (target - angle) * 0.02; vel *= 0.94; angle += vel; t++; }
    el.style.transform = `rotate(${angle.toFixed(2)}deg)`;
    requestAnimationFrame(frame);
  })();
})();

/* footer: dot-matrix name; dots swirl away from the pointer and spring back */
(function giantName() {
  const wrap = document.getElementById('giant'), c = document.getElementById('giantCanvas'); if (!wrap || !c) return;
  const ctx = c.getContext('2d');
  let dpr = Math.min(devicePixelRatio || 1, 2), W = 0, H = 0, pts = [], gap = 5, R = 90, visible = false, raf = null, t = 0;
  const mouse = { x: -9999, y: -9999, active: false, last: 0 };
  function build() {
    W = wrap.clientWidth; H = wrap.clientHeight; if (!W || !H) return;
    c.width = W * dpr; c.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    gap = W < 600 ? 3 : 4; R = Math.max(60, Math.min(120, W * 0.07));
    const off = document.createElement('canvas'); off.width = W; off.height = H; const o = off.getContext('2d');
    const text = 'MANI KUMAR'; let size = H * 1.02;
    o.font = '800 ' + size + 'px "Plus Jakarta Sans", sans-serif';
    size = size * Math.min(1, (W * 0.96) / o.measureText(text).width);
    o.font = '800 ' + size + 'px "Plus Jakarta Sans", sans-serif'; o.textAlign = 'center'; o.textBaseline = 'alphabetic'; o.fillStyle = '#fff';
    o.fillText(text, W / 2, H * 0.86);
    const d = o.getImageData(0, 0, W, H).data; pts = [];
    for (let y = 0; y < H; y += gap) for (let x = 0; x < W; x += gap) if (d[(y * W + x) * 4 + 3] > 128) pts.push({ hx: x, hy: y, x, y, vx: 0, vy: 0 });
    draw();
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    const r = Math.max(0.8, gap * 0.28);
    for (const p of pts) {
      const dx = p.x - p.hx, dy = p.y - p.hy, m = Math.min(1, Math.sqrt(dx * dx + dy * dy) / 22);
      ctx.fillStyle = m > 0.04 ? `rgba(${Math.round(238 - 6 * m)},${Math.round(240 - 77 * m)},${Math.round(243 - 166 * m)},0.95)` : 'rgba(238,240,243,.88)';
      ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
    }
  }
  function step() {
    raf = null; if (!visible) return; t++;
    let mx = mouse.x, my = mouse.y;
    if (!mouse.active || performance.now() - mouse.last > 2500) { mx = W * 0.5 + Math.sin(t / 140) * W * 0.42; my = H * 0.55 + Math.sin(t / 57) * H * 0.25; }
    for (const p of pts) {
      const dx = p.x - mx, dy = p.y - my, d2 = dx * dx + dy * dy;
      if (d2 < R * R) { const d = Math.sqrt(d2) || 1, f = (1 - d / R) * 2.2; p.vx += (dx / d) * f + (-dy / d) * f * 0.9; p.vy += (dy / d) * f + (dx / d) * f * 0.9; }
      p.vx += (p.hx - p.x) * 0.06; p.vy += (p.hy - p.y) * 0.06; p.vx *= 0.84; p.vy *= 0.84; p.x += p.vx; p.y += p.vy;
    }
    draw(); raf = requestAnimationFrame(step);
  }
  const start = () => { if (!raf && !reduce) raf = requestAnimationFrame(step); };
  wrap.addEventListener('pointermove', (e) => { const b = c.getBoundingClientRect(); mouse.x = e.clientX - b.left; mouse.y = e.clientY - b.top; mouse.active = true; mouse.last = performance.now(); });
  wrap.addEventListener('pointerleave', () => { mouse.active = false; mouse.x = mouse.y = -9999; });
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) start(); }).observe(wrap);
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(build, 150); });
  (document.fonts ? document.fonts.load('800 40px "Plus Jakarta Sans"').then(() => document.fonts.ready) : Promise.resolve()).then(build);
})();
