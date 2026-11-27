// M2a 卡皮樣品頁：給製作人看 3D 卡皮可不可愛
import * as THREE from 'three';
import { COL, TAU, makeRng, damp, clamp, mixC, RGB } from './render/00-util';
import { mesh, makeMat, Soup } from './render/10-gfx';
import { Post } from './render/20-post';
import { Fx, TAG } from './render/40-fx';
import { Capy } from './render/50-rig';
import { WaterGunTower } from './render/60-towers';

const Q = new URLSearchParams(location.search);
const rng = makeRng(Number(Q.get('seed') ?? 7));

// ---------- 場景 ----------
const app = document.getElementById('app')!;
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
app.prepend(renderer.domElement);
const post = new Post(renderer);
post.enabled = Q.get('post') !== '0';

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcdeeff);
const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

scene.add(new THREE.HemisphereLight(0xe6f6ff, 0x7fb069, 1.25));
const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
sun.position.set(5, 10, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 });
sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03;
scene.add(sun);

const mat = makeMat();
const ISLAND = 5.4, PATH_R = 3.0;

// 小島：草地＋土層側面，做出桌上微縮模型感
scene.add(mesh(s => {
  s.cyl(ISLAND, ISLAND, 0.3, 0, -0.15, 0, COL.grass, { n: 28, jit: 0.06 });
  s.cyl(ISLAND - 0.05, ISLAND - 0.5, 1.1, 0, -0.85, 0, COL.pathD, { n: 28, jit: 0.1 });
  s.cyl(ISLAND - 0.5, ISLAND - 1.3, 0.6, 0, -1.7, 0, COL.stoneD, { n: 28, jit: 0.12 });
}, mat));
// 石板小路
scene.add(mesh(s => {
  const n = 46;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    s.box(0.7, 0.04, 0.38, Math.cos(a) * PATH_R, 0.015, Math.sin(a) * PATH_R, i % 3 ? COL.path : COL.pathD, { r: [0, -a, 0], jit: 0.08 });
  }
}, mat, false));
// 花、草叢、石頭
scene.add(mesh(s => {
  const free = (x: number, z: number) => { const r = Math.hypot(x, z); return Math.abs(r - PATH_R) > 0.6 && r > 1.0 && r < ISLAND - 0.3; };
  for (let i = 0; i < 70; i++) {
    const a = rng() * TAU, r = rng.range(0.5, ISLAND - 0.3), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!free(x, z)) continue;
    if (i % 3 === 0) { s.sph(0.06, x, 0.07, z, rng() < 0.5 ? COL.flowerP : COL.flowerY, { w: 5, h: 3 }); s.cyl(0.012, 0.012, 0.07, x, 0.03, z, COL.leaf, { n: 4 }); }
    else s.cone(0.05, rng.range(0.12, 0.22), x, 0.06, z, rng() < 0.5 ? COL.grassD : COL.grassL, { n: 4 });
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.4, r = rng.range(4.3, 4.9), x = Math.cos(a) * r, z = Math.sin(a) * r;
    for (let k = 0; k < 4; k++) s.sph(rng.range(0.22, 0.36), x + rng.range(-0.3, 0.3), rng.range(0.18, 0.32), z + rng.range(-0.3, 0.3), k % 2 ? COL.leafL : COL.leaf, { w: 7, h: 5, jit: 0.08 });
  }
  for (let i = 0; i < 6; i++) {
    const a = rng() * TAU, r = rng.range(1.4, 2.2);
    s.sph(rng.range(0.12, 0.22), Math.cos(a) * r, 0.06, Math.sin(a) * r, COL.stone, { s: [1.2, 0.6, 1], w: 6, h: 4, jit: 0.1 });
  }
}, mat));
// 橘子樹（玩家要守護的那棵）
const tree = new THREE.Group();
tree.add(mesh(s => {
  s.cyl(0.14, 0.2, 1.1, 0, 0.55, 0, COL.woodD, { n: 7 });
  for (let k = 0; k < 6; k++) s.sph(rng.range(0.45, 0.6), rng.range(-0.4, 0.4), rng.range(1.3, 1.7), rng.range(-0.4, 0.4), k % 2 ? COL.leaf : COL.leafL, { w: 8, h: 6, jit: 0.08 });
  for (let k = 0; k < 13; k++) { const a = (k / 13) * TAU, y = rng.range(1.05, 1.95); s.sph(0.1, Math.cos(a) * 0.62, y, Math.sin(a) * 0.62, COL.orange, { w: 6, h: 4 }); }
}, mat));
tree.position.set(-3.6, 0, -3.3);
scene.add(tree);

// ---------- 角色 ----------
const tower = new WaterGunTower();
scene.add(tower.root);
const fx = new Fx(scene);

type Walker = { c: Capy; a: number; state: 'walk' | 'hop' | 'away'; vy: number; y: number; out: number; t: number; respawn: number; lastHit: number };
const walkers: Walker[] = [];
const DIRTS = [1, 0.55, 0, 1, 0.7];
DIRTS.forEach((d, i) => {
  const c = new Capy(10 + i, d);
  scene.add(c.root);
  walkers.push({ c, a: (i / DIRTS.length) * TAU, state: 'walk', vy: 0, y: 0, out: 0, t: 0, respawn: 0, lastHit: 0 });
});

const lineup: Capy[] = [];
const LINEUP_DIRT = [0, 0.55, 1];
LINEUP_DIRT.forEach((d, i) => { const c = new Capy(30 + i, d, 1.0); c.root.position.set((i - 1) * 1.3, 0, 1.2 + (i === 1 ? -0.35 : 0)); c.root.visible = false; scene.add(c.root); lineup.push(c); });

// 水滴幣
const coinGeo = (() => { const s = new Soup(); s.sph(0.13, 0, 0, 0, COL.water, { w: 8, h: 6 }); s.cone(0.1, 0.16, 0, 0.14, 0, COL.water, { n: 8 }); s.sph(0.035, 0.05, 0.05, 0.1, COL.waterW, { w: 4, h: 3 }); return s.build(); })();
const coins: { m: THREE.Mesh; t: number }[] = [];
for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(coinGeo, makeMat({ rough: 0.3 })); m.visible = false; scene.add(m); coins.push({ m, t: 0 }); }

// ---------- UI ----------
const labels = document.getElementById('labels')!;
const floatTexts: { el: HTMLElement; p: THREE.Vector3; t: number }[] = [];
function floatText(p: THREE.Vector3, text: string) {
  const el = document.createElement('div'); el.className = 'float'; el.textContent = text; labels.appendChild(el);
  floatTexts.push({ el, p: p.clone(), t: 1.1 });
}
const lineupLabels = ['乾淨', '半髒', '全髒'].map(t => { const el = document.createElement('div'); el.className = 'tag'; el.textContent = t; el.hidden = true; labels.appendChild(el); return el; });
let mode: 'demo' | 'lineup' = Q.get('mode') === 'lineup' ? 'lineup' : 'demo';
let yaw = 0.35, yawV = 0;
const btnDemo = document.getElementById('bDemo')!, btnLine = document.getElementById('bLine')!, btnPost = document.getElementById('bPost')!;
function setMode(m: typeof mode) {
  mode = m;
  btnDemo.classList.toggle('on', m === 'demo'); btnLine.classList.toggle('on', m === 'lineup');
  for (const w of walkers) w.c.root.visible = m === 'demo' && w.state !== 'away';
  lineup.forEach((c, i) => { c.root.visible = m === 'lineup'; lineupLabels[i].hidden = m !== 'lineup'; });
  tower.root.visible = m === 'demo';
}
btnDemo.onclick = () => setMode('demo');
btnLine.onclick = () => setMode('lineup');
btnPost.onclick = () => { post.enabled = !post.enabled; btnPost.textContent = `像素後製：${post.enabled ? '開' : '關'}`; resize(); };
btnPost.textContent = `像素後製：${post.enabled ? '開' : '關'}`;
setMode(mode);

// 拖曳旋轉視角
let dragX: number | null = null;
renderer.domElement.addEventListener('pointerdown', e => { dragX = e.clientX; });
addEventListener('pointerup', () => { dragX = null; });
addEventListener('pointermove', e => { if (dragX == null) return; const dx = e.clientX - dragX; dragX = e.clientX; yawV = 0; yaw -= dx * 0.008; });

function resize() {
  const w = app.clientWidth, h = app.clientHeight;
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px';
  cam.aspect = w / h; cam.updateProjectionMatrix();
  post.resize(w, h);
  // 直式畫面：試玩模式讓小路塞進寬度，並排模式讓三隻卡皮塞進寬度
  const hf = 2 * Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect);
  camDist = Math.max(9, (PATH_R + 1.3) / Math.tan(hf / 2));
  lineDist = Math.max(5, 2.35 / Math.tan(hf / 2));
}
let camDist = 16, lineDist = 8;
addEventListener('resize', resize);
resize();

// ---------- 遊戲迴圈 ----------
const tmp = new THREE.Vector3(), tgt = new THREE.Vector3(), muz = new THREE.Vector3();
let fireT = 0;
function capyCenter(w: Walker, out: THREE.Vector3) { return out.set(w.c.root.position.x, 0.5 + w.y, w.c.root.position.z); }

function onClean(w: Walker) {
  w.state = 'hop'; w.vy = 3.4; w.t = 0; w.c.happy = 1;
  const p = capyCenter(w, tmp);
  for (let i = 0; i < 18; i++) {
    const a = rng() * TAU;
    fx.spawn({ x: p.x, y: p.y + 0.4, z: p.z, vx: Math.cos(a) * 1.6, vy: rng.range(1.5, 3.2), vz: Math.sin(a) * 1.6, c: i % 2 ? COL.flowerY : COL.waterW, size: 0.05, life: 0.8, g: -4, drag: 1.5 });
  }
  const coin = coins.find(c => !c.m.visible);
  if (coin) { coin.m.visible = true; coin.t = 0; coin.m.position.set(p.x, p.y + 0.6, p.z); }
  floatText(tmp.set(p.x, p.y + 1.2, p.z), '+6 洗香香！');
}

function step(dt: number) {
  const t = performance.now() / 1000;
  // 視角：沒在拖曳時緩慢自轉
  if (dragX == null && mode === 'demo') yaw += dt * 0.05;
  yaw += yawV * dt; yawV = damp(yawV, 0, 3, dt);
  const lineYaw = clamp(yaw - Math.round(yaw / TAU) * TAU, -0.6, 0.6) + Math.sin(t * 0.4) * 0.12;
  const pitch = mode === 'lineup' ? 0.36 : 0.86;
  const look = new THREE.Vector3(0, mode === 'lineup' ? 0.55 : 0.2, mode === 'lineup' ? 1.0 : 0.25);
  const dist = mode === 'lineup' ? lineDist : camDist;
  const cy = mode === 'lineup' ? lineYaw : yaw;
  cam.position.set(look.x + Math.sin(cy) * Math.cos(pitch) * dist, look.y + Math.sin(pitch) * dist, look.z + Math.cos(cy) * Math.cos(pitch) * dist);
  cam.lookAt(look);

  if (mode === 'lineup') {
    lineup.forEach((c, i) => { c.speed = 0; c.root.rotation.y = 0.5 + Math.sin(t * 0.6 + i * 2) * 0.45; c.update(dt); });
  }

  // 走路的卡皮
  let target: Walker | null = null, best = 1e9;
  for (const w of walkers) {
    const c = w.c;
    if (w.state === 'walk') {
      w.a += dt * 0.2;
      const x = Math.cos(w.a) * PATH_R, z = Math.sin(w.a) * PATH_R;
      c.root.position.set(x, 0, z);
      c.root.rotation.y = Math.atan2(-Math.sin(w.a), Math.cos(w.a));
      c.speed = 0.6;
      if (c.dirt > 0.01) { const d = Math.hypot(x, z - 0.1) + c.dirt * -0.5; if (d < best) { best = d; target = w; } }
    } else if (w.state === 'hop') {
      w.t += dt; w.vy -= 12 * dt; w.y += w.vy * dt;
      if (w.y <= 0) { w.y = 0; w.vy = w.t < 2 ? 3.2 : 0; }
      w.out += dt * 1.1;
      const r = PATH_R + w.out;
      c.root.position.set(Math.cos(w.a) * r, w.y, Math.sin(w.a) * r);
      c.root.rotation.y = Math.atan2(Math.cos(w.a), Math.sin(w.a)) + Math.sin(w.t * 12) * 0.15;
      c.speed = 0.9;
      if (w.t > 2.3) { const k = clamp(1 - (w.t - 2.3) / 0.4, 0, 1); c.root.scale.setScalar(k); if (k <= 0) { w.state = 'away'; w.respawn = 1.8; c.root.visible = false; } }
    } else if (w.state === 'away') {
      w.respawn -= dt;
      if (w.respawn <= 0) {
        w.state = 'walk'; w.out = 0; w.y = 0; w.a = rng() * TAU; c.setDirt(rng.range(0.5, 1)); c.root.scale.setScalar(1);
        c.root.visible = mode === 'demo';
      }
    }
    if (mode === 'demo' && w.state !== 'away') c.update(dt);
  }

  // 塔：瞄準並噴水（彈道水滴）
  if (mode === 'demo') {
    const tw = target as Walker | null;
    tower.aim(tw ? capyCenter(tw, tgt) : null, dt);
    if (tw) {
      fireT -= dt;
      while (fireT <= 0) {
        fireT += 0.045;
        tower.muzzleWorld(muz);
        const lead = tgt.clone();
        const flight = muz.distanceTo(lead) / 7;
        lead.x += -Math.sin(tw.a) * PATH_R * 0.2 * flight; lead.z += Math.cos(tw.a) * PATH_R * 0.2 * flight;
        const vx = (lead.x - muz.x) / flight + rng.range(-0.25, 0.25), vz = (lead.z - muz.z) / flight + rng.range(-0.25, 0.25);
        const vy = (lead.y - muz.y) / flight + 0.5 * 9.8 * flight + rng.range(-0.2, 0.2);
        fx.spawn({ x: muz.x, y: muz.y, z: muz.z, vx, vy, vz, c: rng() < 0.7 ? COL.waterL : COL.waterW, size: rng.range(0.045, 0.075), life: flight * 1.8, g: -9.8, tag: TAG.JET });
        tower.recoil = 1;
      }
    }
  }

  // 水滴命中
  for (const p of fx.ps) {
    if (!p.alive || p.tag !== TAG.JET) continue;
    for (const w of walkers) {
      if (w.state !== 'walk' || w.c.dirt <= 0) continue;
      const c = capyCenter(w, tmp);
      if ((p.x - c.x) ** 2 + (p.y - c.y) ** 2 + (p.z - c.z) ** 2 < 0.2) {
        p.alive = false;
        w.c.setDirt(w.c.dirt - 0.02);
        if (t - w.lastHit > 0.22) { w.c.hit(); w.lastHit = t; }
        for (let k = 0; k < 2; k++) fx.spawn({ x: p.x, y: p.y, z: p.z, vx: rng.range(-1.2, 1.2), vy: rng.range(0.8, 2), vz: rng.range(-1.2, 1.2), c: COL.waterW, size: 0.035, life: 0.35, g: -9 });
        if (rng() < 0.4) {
          const mc: RGB = mixC(COL.mud, COL.mudD, rng());
          fx.spawn({ x: c.x + rng.range(-0.25, 0.25), y: c.y + 0.1, z: c.z + rng.range(-0.25, 0.25), vx: rng.range(-0.8, 0.8), vy: rng.range(0.5, 1.5), vz: rng.range(-0.8, 0.8), c: mc, size: rng.range(0.04, 0.07), life: 1.4, g: -9.8, bounce: true });
        }
        if (w.c.dirt <= 0) { w.c.setDirt(0); onClean(w); }
        break;
      }
    }
  }
  fx.update(dt);

  for (const c of coins) {
    if (!c.m.visible) continue;
    c.t += dt; c.m.position.y += dt * 0.9; c.m.rotation.y += dt * 6;
    c.m.scale.setScalar(clamp(1.2 - c.t * 0.6, 0, 1.2));
    if (c.t > 1.6) c.m.visible = false;
  }
}

function drawLabels() {
  const w = app.clientWidth, h = app.clientHeight;
  const proj = (p: THREE.Vector3, el: HTMLElement) => { const v = p.clone().project(cam); el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -50%)`; };
  lineup.forEach((c, i) => { if (!lineupLabels[i].hidden) proj(tmp.copy(c.root.position).setY(-0.05).setZ(c.root.position.z + 0.75), lineupLabels[i]); });
  for (const f of floatTexts) { f.t -= 1 / 60; f.p.y += 0.012; proj(f.p, f.el); f.el.style.opacity = String(clamp(f.t * 2, 0, 1)); if (f.t <= 0) f.el.remove(); }
  for (let i = floatTexts.length - 1; i >= 0; i--) if (floatTexts[i].t <= 0) floatTexts.splice(i, 1);
}

let last = performance.now(), acc = 0;
function frame(now: number) {
  const dtMs = Math.min(100, now - last); last = now;
  acc += dtMs / 1000;
  while (acc >= 1 / 60) { step(1 / 60); acc -= 1 / 60; }
  post.render(scene, cam);
  post.adapt(dtMs, app.clientWidth, app.clientHeight);
  drawLabels();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

(window as any).__sample = { walkers, lineup, setMode, post, fx };
