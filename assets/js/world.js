/* smk-1995 · the world: a live terrain of points. Each chapter lights its own part of the network:
   origin (about), Aura Checkin hub with ~30 daily check-ins (featured), four projects, a skills cluster. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const ACCENT = new THREE.Color('#9db4ff');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/* one height function, mirrored in GLSL below */
const H = (x, z, t) => Math.sin(x * 0.23 + t * 0.15) * 1.1 + Math.sin(z * 0.31 - t * 0.1) * 0.9 + Math.sin((x + z) * 0.11) * 1.6 + Math.sin(x * 0.6 + z * 0.4) * 0.25;
const H_GLSL = `float h(vec2 p){ return sin(p.x*.23+uTime*.15)*1.1 + sin(p.y*.31-uTime*.1)*.9 + sin((p.x+p.y)*.11)*1.6 + sin(p.x*.6+p.y*.4)*.25; }`;

/* chapter ledger */
const CH = [
  { pos: [5, 5.5, 33],    tgt: [-2, 0, 4],    fov: 42, focus: null },
  { pos: [-14.5, 3.4, 19], tgt: [-10, 0.6, 7],  fov: 42, focus: [-6, 9] },
  { pos: [14.5, 3.4, 6.5], tgt: [10, 0.4, -5],  fov: 42, focus: [6, -4] },
  { pos: [-17, 5.2, -3],   tgt: [-11, 0, -17],  fov: 44, focus: [-1, -17] },
  { pos: [22.5, 4.4, -17], tgt: [19, 0, -29],   fov: 44, focus: [12, -29] },
  { pos: [2, 21, 27],      tgt: [0, 0, -14],    fov: 46, focus: null },
];

/* nodes: [x, z, group, size, label, id] — group 1 about, 2 featured, 3 projects, 4 skills */
const NODES = [
  [-6, 9, 1, 1.25, 'Chennai · where it started'],
  [6, -4, 2, 1.4, 'Aura Checkin · on Google Play'],
  [9.5, -7.5, 2, 0.95, 'Aura Admin'],
  // placed so they stand to the right of the project cards from the chapter 3 camera
  [-1.5, -14, 3, 1.05, 'Employee Directory', 'employee'],
  [1, -18.25, 3, 1.05, 'Coinscope', 'coinscope'],
  [4.5, -22.75, 3, 0.9, 'HRMS & Payroll · planning', 'hrms'],
  [10, -28, 4, 0.9, 'Laravel'], [14, -31, 4, 0.9, 'Flutter'], [11, -33.5, 4, 0.8, 'React'],
  [16.5, -27, 4, 0.8, 'Node.js'], [7.5, -31, 4, 0.75, 'MySQL'], [13.5, -25, 4, 0.8, 'Filament'],
  [-5.5, -12.75, 3, 1.15, 'HuntMate', 'huntmate'],
];
const PATH = [0, 1, 12, 3, 4, 5, 6];                        // the career line pulses travel along
const EDGES = [[0, 1, 0], [1, 2, 2], [1, 12, 0], [12, 3, 0], [3, 4, 0], [4, 5, 0], [5, 6, 0], [6, 7, 4], [6, 10, 4], [6, 11, 4], [7, 8, 4], [7, 9, 4], [8, 10, 4], [9, 11, 4]];

export async function createWorld(canvas, { reduce = false, fine = true, labels, projects } = {}) {
  const mobile = !fine || Math.min(innerWidth, innerHeight) < 600;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const dpr = () => Math.min(devicePixelRatio || 1, mobile ? 1.5 : 1.75);
  renderer.setPixelRatio(dpr()); renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x040405);
  const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 300);

  /* satellites: ~30 small nodes around the Aura Checkin hub (one per daily check-in) */
  const nodes = NODES.map(([x, z, g, s, label, id]) => ({ x, z, g, s, label, id, hot: 0 }));
  let seed = 30;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const hub = 1;
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2 + rnd() * 0.2, r = 1.6 + rnd() * 1.9;
    nodes.push({ x: nodes[hub].x + Math.cos(a) * r, z: nodes[hub].z + Math.sin(a) * r, g: 2, s: 0.32 + rnd() * 0.18, sat: true });
    EDGES.push([hub, nodes.length - 1, 2, 'sat']);
  }

  /* terrain of points */
  const uniforms = { uTime: { value: 0 }, uAccent: { value: ACCENT }, uFocus: { value: new THREE.Vector2(0, 0) }, uFocusI: { value: 0 }, uPx: { value: 1 } };
  {
    const SP = mobile ? 0.46 : 0.36, X0 = -44, X1 = 44, Z0 = -58, Z1 = 40;
    const nx = Math.floor((X1 - X0) / SP), nz = Math.floor((Z1 - Z0) / SP);
    const p = new Float32Array(nx * nz * 3);
    let k = 0;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      p[k++] = X0 + (i + rnd() - 0.5) * SP; p[k++] = 0; p[k++] = Z0 + (j + rnd() - 0.5) * SP;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    scene.add(new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false,
      vertexShader: `uniform float uTime; uniform vec2 uFocus; uniform float uFocusI; uniform float uPx; varying float vA; varying float vG; varying float vR;
        ${H_GLSL}
        void main(){ vec3 q = position; q.y = h(q.xz);
          vec4 mv = modelViewMatrix*vec4(q,1.); float d = -mv.z;
          vA = smoothstep(70., 10., d) * smoothstep(1.2, 4., d);
          vG = uFocusI * smoothstep(7.5, 0., distance(q.xz, uFocus));
          vR = smoothstep(2.2, 3.2, q.y);
          gl_PointSize = clamp((30. + vG*18.) * uPx / d, 1., 3.6*uPx); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uAccent; varying float vA; varying float vG; varying float vR;
        void main(){ vec2 c = gl_PointCoord-.5; if(dot(c,c)>.25) discard;
          vec3 col = mix(vec3(.9), uAccent*1.5, max(vG, vR*.6));
          gl_FragColor = vec4(col, vA*(.42 + vG*.5 + vR*.3)); }`,
    })));
  }

  /* nodes */
  const nPos = new Float32Array(nodes.length * 3), nSize = new Float32Array(nodes.length), nI = new Float32Array(nodes.length);
  nodes.forEach((n, i) => (nSize[i] = n.s));
  const ng = new THREE.BufferGeometry();
  ng.setAttribute('position', new THREE.BufferAttribute(nPos, 3));
  ng.setAttribute('aSize', new THREE.BufferAttribute(nSize, 1));
  ng.setAttribute('aI', new THREE.BufferAttribute(nI, 1));
  scene.add(new THREE.Points(ng, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aSize; attribute float aI; uniform float uPx; uniform float uTime; varying float vI;
      void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vI = aI;
        float beat = 1. + .08*sin(uTime*2.2 + position.x);
        gl_PointSize = clamp(aSize * (70. + aI*90.) * beat * uPx / -mv.z, 2., 90.*uPx); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uAccent; varying float vI;
      void main(){ float d = length(gl_PointCoord-.5)*2.; if(d>1.) discard;
        float core = smoothstep(.32, .0, d), halo = pow(1.-d, 2.4);
        vec3 col = mix(uAccent, vec3(1.), core);
        gl_FragColor = vec4(col * (core*1.8 + halo*.9) * (.25 + vI*.95), 1.); }`,
  })));

  /* edges */
  const ePos = new Float32Array(EDGES.length * 6), eCol = new Float32Array(EDGES.length * 6);
  const eg = new THREE.BufferGeometry();
  eg.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
  eg.setAttribute('color', new THREE.BufferAttribute(eCol, 3));
  scene.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })));

  /* pulses travelling the career line */
  const PULSES = 5, pPos = new Float32Array(PULSES * 3);
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  scene.add(new THREE.Points(pg, new THREE.PointsMaterial({ color: ACCENT.clone().multiplyScalar(3), size: mobile ? 0.22 : 0.18, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));

  /* labels */
  const tags = nodes.map((n) => {
    if (n.id) return projects?.querySelector(`[data-node="${n.id}"]`) ?? null;
    if (!n.label || !labels) return null;
    const s = document.createElement('span'); s.textContent = n.label; labels.appendChild(s); return s;
  });

  /* post */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.7, 0.55, 0.78);
  composer.addPass(bloom); composer.addPass(new OutputPass());

  const portrait = () => innerWidth / innerHeight < 0.9;
  function resize() {
    renderer.setPixelRatio(dpr()); renderer.setSize(innerWidth, innerHeight, false);
    composer.setPixelRatio(dpr()); composer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
  }
  addEventListener('resize', resize, { passive: true });

  const v2 = new THREE.Vector2(), A = new THREE.Vector3(), B = new THREE.Vector3(), look = new THREE.Vector3(), v = new THREE.Vector3(), par = { x: 0, y: 0 };
  const shot = (c, out, key) => {
    out.set(...c[key]);
    if (key === 'pos' && portrait()) { const t = new THREE.Vector3(...c.tgt); out.sub(t).multiplyScalar(1.45).add(t); out.y += 2; }
    return out;
  };
  let time = 0, active = null, hot = 0;
  const hotAt = new THREE.Vector2(); let edge = 0;
  const groupI = (g, p) => (p > 4.4 ? lerp(Math.max(0.22, 1 - Math.abs(p - g)), 0.85, clamp((p - 4.4) / 0.6, 0, 1)) : Math.max(0.22, 1 - Math.abs(p - g)));

  /* a project tag is a real button, so it shows only where nothing covers it: right of the cards.
     `spots` comes lowest first; each tag keeps clear of the one below it as the terrain moves. */
  function place(spots, near) {
    let below = Infinity;
    spots.sort((a, b) => b.y - a.y).forEach((s) => { s.y = Math.min(s.y, below - 44); below = s.y; });
    spots.forEach((s) => placeOne(s.tag, s.n, s.x, s.y, near && s.ahead && innerWidth - edge > 285));
  }
  function placeOne(tag, n, x, y, near) {
    const w = (tag.w ||= tag.offsetWidth);
    const limit = innerWidth - 104;   // the chapter dots start here
    const flip = x + 14 + w > limit && x - 14 - w > edge + 12, left = flip ? x - 14 - w : Math.min(x + 14, limit - w);
    const on = near && x > edge + 12 && left > edge + 12 && y > 110 && y < innerHeight - 40;
    tag.classList.toggle('on', on); tag.classList.toggle('active', n.id === active); tag.classList.toggle('dim', !!active && n.id !== active);
    if (on) tag.style.transform = `translate(${left}px, ${y - 17}px)`;
  }

  function render(progress, exact, pointer, dt) {
    if (!reduce) time += dt;
    const p = clamp(progress, 0, CH.length - 1);
    const i = Math.min(CH.length - 2, Math.floor(p)), t = ease(p - i), a = CH[i], b = CH[i + 1];

    shot(a, A, 'pos'); shot(b, B, 'pos'); camera.position.lerpVectors(A, B, t);
    look.lerpVectors(A.set(...a.tgt), B.set(...b.tgt), t);
    camera.fov = lerp(a.fov, b.fov, t) + (portrait() ? 12 : 0);
    if (!reduce) {
      par.x += ((pointer?.x || 0) - par.x) * 0.04; par.y += ((pointer?.y || 0) - par.y) * 0.04;
      camera.position.x += par.x * 0.5 + Math.sin(time * 0.1) * 0.2; camera.position.y += -par.y * 0.25;
    }
    camera.position.y = Math.max(camera.position.y, H(camera.position.x, camera.position.z, time) + 1.6);
    camera.lookAt(look); camera.updateProjectionMatrix();

    // focus pool under the active chapter's cluster
    const fa = a.focus, fb = b.focus;
    if (fa && fb) uniforms.uFocus.value.set(lerp(fa[0], fb[0], t), lerp(fa[1], fb[1], t));
    else if (fa || fb) uniforms.uFocus.value.set(...(fa || fb));
    uniforms.uFocusI.value = (fa ? 1 - t : 0) + (fb ? t : 0);
    // the light pool moves to the project being read, and the other projects step back
    const act = nodes.find((n) => n.id && n.id === active), k4 = reduce ? 1 : 1 - Math.exp(-5 * dt);
    if (act) { if (hot < 0.02) hotAt.set(act.x, act.z); else hotAt.lerp(v2.set(act.x, act.z), k4); }
    hot += ((act ? 1 : 0) - hot) * k4;
    uniforms.uFocus.value.lerp(hotAt, hot * Math.max(0, 1 - Math.abs(p - 3)));
    uniforms.uTime.value = time;
    uniforms.uPx.value = renderer.getPixelRatio() * (innerHeight / 900);

    // nodes ride the terrain; brightness follows the chapter
    nodes.forEach((n, k) => {
      const y = H(n.x, n.z, time) + (n.sat ? 0.35 : 0.7);
      nPos.set([n.x, y, n.z], k * 3); n.y = y;
      if (n.id) n.hot += ((n.id === active ? 1 : 0) - n.hot) * k4;
      nI[k] = groupI(n.g, p) * (n.sat ? 0.8 : 1) * (n.id ? lerp(1, 0.45, hot) + n.hot * 1.05 : 1);
    });
    ng.attributes.position.needsUpdate = true; ng.attributes.aI.needsUpdate = true;

    EDGES.forEach(([u, w, g, kind], k) => {
      const nu = nodes[u], nw = nodes[w];
      ePos.set([nu.x, nu.y, nu.z, nw.x, nw.y, nw.z], k * 6);
      const I = g === 0 ? 0.42 + 0.3 * Math.max(groupI(nu.g, p), groupI(nw.g, p)) : groupI(g, p) * (kind === 'sat' ? 0.45 : 0.85);
      const c = [ACCENT.r * I, ACCENT.g * I, ACCENT.b * I];
      eCol.set([...c, ...c], k * 6);
    });
    eg.attributes.position.needsUpdate = true; eg.attributes.color.needsUpdate = true;

    for (let q = 0; q < PULSES; q++) {
      const u = (((time * 0.16 + q / PULSES) % 1) + 1) % 1 * (PATH.length - 1);
      const s = Math.floor(u), f = u - s, n0 = nodes[PATH[s]], n1 = nodes[PATH[s + 1]];
      pPos.set([lerp(n0.x, n1.x, f), lerp(n0.y, n1.y, f), lerp(n0.z, n1.z, f)], q * 3);
    }
    pg.attributes.position.needsUpdate = true;

    bloom.strength = 0.6 + 0.2 * uniforms.uFocusI.value;
    composer.render();

    // labels: show for the cluster in focus (exact chapter), placed beside the node
    const ex = Math.round(clamp(exact, 0, CH.length - 1));
    const spots = [];
    nodes.forEach((n, k) => {
      const tag = tags[k]; if (!tag) return;
      v.set(n.x, n.y, n.z).project(camera);
      if (n.id) return void spots.push({ tag, n, x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight, ahead: v.z < 1 });
      const on = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 && n.g === ex;
      tag.style.opacity = on ? 1 : 0;
      if (on) tag.style.transform = `translate(${((v.x + 1) / 2) * innerWidth + 14}px, ${((1 - v.y) / 2) * innerHeight - 12}px)`;
    });
    place(spots, ex === 3);
  }

  render(0, 0, { x: 0, y: 0 }, 0);
  if (renderer.compileAsync) { try { await renderer.compileAsync(scene, camera); } catch {} }
  return { render, resize, setActive: (id) => { active = id; }, setEdge: (px) => { edge = px; } };
}
