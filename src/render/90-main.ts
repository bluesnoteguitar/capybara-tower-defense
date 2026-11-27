// 90 主迴圈：渲染器、攝影機、輸入、固定 1/60 秒步進（概念參考 Cinderwatch 90-main.js，MIT）
import * as THREE from 'three';
import { Sim } from '../logic/sim';
import { damp } from './00-util';
import { Post } from './20-post';
import { Terrain, FIELD_W, FIELD_H } from './30-terrain';
import { Fx } from './40-fx';
import { Actors } from './61-actors';
import { UI } from './72-ui';

export function startGame() {
  const Q = new URLSearchParams(location.search);
  let seed = Number(Q.get('seed') ?? Date.now() % 100000);
  let sim = new Sim(seed);
  const stage = document.getElementById('stage')!;

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setPixelRatio(1);
  stage.appendChild(renderer.domElement);
  const post = new Post(renderer);
  post.enabled = Q.get('post') !== '0';
  // 戰場要看得清楚：清晰帶放寬、模糊減弱（樣品頁用的是較強的微縮感）
  post.mat.uniforms.uTilt.value.set(0.5, 0.38, 0.25, 1.4);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xcdeeff);
  scene.add(new THREE.HemisphereLight(0xe6f6ff, 0x7fb069, 1.25));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
  sun.position.set(4, 11, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 8, bottom: -8, near: 1, far: 30 });
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03;
  scene.add(sun);

  let terrain = new Terrain(sim.map, sim.level);
  scene.add(terrain.root);
  (scene.background as THREE.Color).setHex(terrain.biome.sky);
  const fx = new Fx(scene);
  let actors = new Actors(scene, fx, terrain);
  const ui = new UI(() => sim);

  // 選取框與射程圈
  const selRing = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.58, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false }));
  const rangeRing = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }));
  for (const r of [selRing, rangeRing]) { r.rotation.x = -Math.PI / 2; r.visible = false; scene.add(r); }

  // 攝影機：從畫面下方斜看整個戰場，直式畫面讓寬度剛好塞滿
  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  const look = new THREE.Vector3(0, 0, 0.25);
  const PITCH = 1.0;
  let dist = 18;
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px';
    cam.aspect = w / h; cam.updateProjectionMatrix();
    post.resize(w, h);
    const hf = 2 * Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect);
    const vf = (cam.fov * Math.PI) / 180;
    const byW = (FIELD_W / 2 + 0.25) / Math.tan(hf / 2);
    const byH = (FIELD_H * Math.sin(PITCH) / 2 + 0.9) / Math.tan(vf / 2);
    dist = Math.max(byW, byH);
  }
  addEventListener('resize', resize);
  resize();

  // 點選：射線打到地面 → 最近的塔位
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  renderer.domElement.addEventListener('pointerdown', e => {
    if (!(sim.phase === 'build' || sim.phase === 'wave')) return;
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    if (!ray.ray.intersectPlane(ground, hit)) return;
    const slot = terrain.nearestSlot(hit, 0.85);
    ui.select(slot >= 0 ? slot : null);
  });

  const toScreen = (p: THREE.Vector3) => { const v = p.clone().project(cam), r = renderer.domElement.getBoundingClientRect(); return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height]; };
  const wireActors = () => { actors.onFloat = (p, text, kind) => { const [x, y] = toScreen(p); ui.float(x, y, text, kind); }; };
  wireActors();
  ui.onRestart = () => {
    seed++; sim = new Sim(seed);
    scene.remove(actors.group);
    scene.remove(terrain.root); terrain = new Terrain(sim.map, sim.level); scene.add(terrain.root);
    (scene.background as THREE.Color).setHex(terrain.biome.sky);
    actors = new Actors(scene, fx, terrain); wireActors();
    ui.selected = null;
  };

  let last = performance.now(), acc = 0;
  const shakeOff = new THREE.Vector3();
  function frame(now: number) {
    const dtMs = Math.min(100, now - last); last = now;
    acc += (dtMs / 1000) * ui.speed;
    const step = 1 / 60;
    let steps = 0;
    while (acc >= step && steps < 8) { sim.step(step); acc -= step; steps++; }
    const dt = (dtMs / 1000) * ui.speed;
    // 關卡轉場：碎裂 → 換新地圖並從下方升起
    if (sim.phase === 'rise' && terrain.level !== sim.level) {
      scene.remove(terrain.root);
      terrain = new Terrain(sim.map, sim.level); terrain.hideAll(); scene.add(terrain.root);
      actors.terrain = terrain;
      ui.banner(`第 ${sim.level + 1} 張地圖・${sim.levelName}`);
    }
    const sky = scene.background as THREE.Color, wantSky = new THREE.Color(terrain.biome.sky);
    sky.lerp(wantSky, 1 - Math.exp(-2 * dt));
    actors.sync(sim, sim.drainEvents(), dt);
    if (sim.phase === 'crumble') { const n = terrain.crumble(sim.phaseT, fx); if (n) actors.shake = Math.min(1, actors.shake + n * 0.12); }
    else if (sim.phase === 'rise') { const n = terrain.rise(sim.phaseT, fx); if (n) actors.shake = Math.min(1, actors.shake + 0.5); }
    else if (sim.phase === 'build' && terrain.pieces[0].mesh.position.y !== 0) terrain.settle();
    fx.update(dt);
    terrain.update(sim.oranges, dt);

    const sel = ui.selected;
    selRing.visible = rangeRing.visible = false;
    if (sel != null) {
      const p = terrain.slots[sel];
      selRing.visible = true; selRing.position.set(p.x, 0.12, p.z);
      selRing.scale.setScalar(1 + Math.sin(now / 200) * 0.04);
      const t = sim.towerAt(sel);
      if (t) { const r = sim.towerStats(t).range / 80; rangeRing.visible = true; rangeRing.position.set(p.x, 0.11, p.z); rangeRing.scale.setScalar(r); }
    }

    shakeOff.set((Math.random() - 0.5) * actors.shake * 0.25, 0, (Math.random() - 0.5) * actors.shake * 0.25);
    cam.position.set(look.x + shakeOff.x, look.y + Math.sin(PITCH) * dist, look.z + Math.cos(PITCH) * dist + shakeOff.z);
    cam.lookAt(look.x + shakeOff.x, look.y, look.z + shakeOff.z);

    post.render(scene, cam);
    post.adapt(dtMs, stage.clientWidth, stage.clientHeight);
    ui.refresh();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  (window as any).__game = { get sim() { return sim; }, ui, post, actors: () => actors };
  void damp;
}
