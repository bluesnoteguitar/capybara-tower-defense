// 90 主迴圈：渲染器、攝影機、輸入、固定 1/60 秒步進（概念參考 Cinderwatch 90-main.js，MIT）
import * as THREE from 'three';
import { Sim, DEFAULT_LOADOUT, defaultData } from '../logic/sim';
import type { TowerType, EnemyType } from '../logic/sim';
import { Meta, sanitizeMeta, applyEvents, newlyUnlocked } from '../logic/meta';
import { LoadoutScreen } from './73-loadout';
import { getPortrait } from './74-portrait';
import { parseFlags } from '../debug/flags';
import { damp } from './00-util';
import { Post } from './20-post';
import { Terrain, FIELD_W, FIELD_H, toWorld } from './30-terrain';
import { Fx } from './40-fx';
import { Actors } from './61-actors';
import { Weather } from './41-weather';
import { UI } from './72-ui';
import { DevPanel } from './75-dev';
import { TitleScreen } from './76-title';
import { SlotMachineUI } from './77-slot';
import { VictoryScreen } from './78-victory';
import * as audio from '../audio/80-audio';

export function startGame() {
  const flags = parseFlags(location.search);
  let seed = flags.seed ?? (Date.now() % 100000);
  let sim = new Sim(seed);
  if (flags.wave && flags.wave > 1) {
    sim.debugJumpTo(flags.wave);
    sim.startWave();
  }
  if (flags.ff && flags.ff > 0) {
    if (sim.phase === 'build') sim.startWave();
    const ticks = Math.round(flags.ff * 60);
    for (let i = 0; i < ticks; i++) sim.step(1 / 60);
    sim.drainEvents();
  }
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
  post.enabled = flags.post ?? true;
  // 戰場要看得清楚：清晰帶放寬、模糊減弱（樣品頁用的是較強的微縮感）
  post.mat.uniforms.uTilt.value.set(0.5, 0.38, 0.25, 1.4);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xcdeeff);
  const hemi = new THREE.HemisphereLight(0xe6f6ff, 0x7fb069, 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
  sun.position.set(4, 11, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 8, bottom: -8, near: 1, far: 30 });
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03;
  scene.add(sun);

  let terrain = new Terrain(sim.map, sim.level);
  const weather = new Weather(scene);
  weather.setBiome(terrain.biome.weather);
  weather.onChange = name => ui.toast(`天氣變化：${name}`);
  let gameTime = 0;
  scene.add(terrain.root);
  (scene.background as THREE.Color).setHex(terrain.biome.sky);

  // 火光：每個火盆／燈籠一盞閃爍的點光源＋一圈加亮的光暈（Cinderwatch 夜戰的火把感）
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,200,120,1)'); gr.addColorStop(0.35, 'rgba(255,140,50,0.45)'); gr.addColorStop(1, 'rgba(255,90,20,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  // 火光：固定 6 盞點光源（每 0.5 秒平滑指派給離鏡頭最近的 6 支火炬）＋全火炬火焰 glow 與地上 additive 暖色光圈
  const MAX_FIRES = 16;
  const fires: { light: THREE.PointLight; curIdx: number; targetIdx: number; fade: number; ph: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const light = new THREE.PointLight(0xff9a48, 0, 5.2, 1.6);
    scene.add(light);
    fires.push({ light, curIdx: -1, targetIdx: -1, fade: 0, ph: i * 1.7 });
  }
  const fireGlows: THREE.Sprite[] = [];
  for (let i = 0; i < MAX_FIRES; i++) {
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    glow.scale.setScalar(1.1); scene.add(glow);
    fireGlows.push(glow);
  }
  const torchDiscMat = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffa652, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.42 });
  const torchDiscs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), torchDiscMat, MAX_FIRES);
  torchDiscs.frustumCulled = false;
  scene.add(torchDiscs);
  const torchM4 = new THREE.Matrix4();
  let fireRetargetT = 0;
  let fireOn = 1;
  const baseLight = { hemi: 1, sun: 1 };
  const applyBiome = () => {
    const B = terrain.biome;
    hemi.color.setHex(B.hemi[0]); hemi.groundColor.setHex(B.hemi[1]); baseLight.hemi = B.hemi[2];
    sun.color.setHex(B.moon[0]); baseLight.sun = B.moon[1];
    post.mat.uniforms.uExpo.value = B.expo;
    // 白天：暗角變淺、冷暖色偏與顆粒減弱；夜戰維持火光下的氛圍
    const U = post.mat.uniforms;
    U.uGrade.value.set(B.day ? 1.08 : 1.05, B.day ? 1.04 : 1.08, B.day ? 0.42 : 0.72);
    U.uShadow.value.set(B.day ? 0.0 : -0.01, B.day ? 0.004 : 0.0, B.day ? 0.012 : 0.035);
    U.uHigh.value.set(B.day ? 0.02 : 0.05, B.day ? 0.012 : 0.02, B.day ? -0.01 : -0.03);
    U.uGrain.value.x = B.day ? 0.035 : 0.055;
    const fc = Math.min(MAX_FIRES, terrain.fires.length);
    for (let i = 0; i < MAX_FIRES; i++) {
      const p = i < fc ? terrain.fires[i] : null;
      fireGlows[i].visible = !!p;
      if (p) {
        fireGlows[i].position.copy(p);
        torchM4.makeScale(2.5, 1, 2.5).setPosition(p.x, terrain.heightAt(p.x, p.z) + 0.03, p.z);
        torchDiscs.setMatrixAt(i, torchM4);
      }
    }
    torchDiscs.count = B.day ? 0 : fc;
    torchDiscs.instanceMatrix.needsUpdate = true;
    fires.forEach((f, i) => {
      const idx = i < fc ? i : -1;
      f.curIdx = f.targetIdx = idx;
      f.fade = idx >= 0 ? 1 : 0;
      f.light.visible = idx >= 0;
      if (idx >= 0) f.light.position.copy(terrain.fires[idx]);
    });
    fireRetargetT = 0;
    document.body.classList.toggle('day', B.day);
    audio.setBiome(B.key);
  };
  applyBiome();
  const fx = new Fx(scene);
  let actors = new Actors(scene, fx, terrain);
  actors.setNight(!terrain.biome.day);
  const ui = new UI(() => sim);
  if (flags.speed != null) ui.speed = flags.speed;
  const dev = new DevPanel(() => sim, ui);
  const fpsEl = flags.fps ? document.createElement('div') : null;
  if (fpsEl) {
    Object.assign(fpsEl.style, {
      position: 'fixed', right: '8px', bottom: '8px', zIndex: '999',
      padding: '3px 7px', borderRadius: '6px', background: 'rgba(0,0,0,0.65)',
      color: '#bfefff', font: '600 12px/1.2 monospace', pointerEvents: 'none',
    });
    document.body.appendChild(fpsEl);
  }

  // 選取框與射程圈
  const selRing = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.58, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false }));
  const rangeRing = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }));
  for (const r of [selRing, rangeRing]) { r.rotation.x = -Math.PI / 2; r.visible = false; scene.add(r); }

  // 攝影機：正交俯視（Cinderwatch 的做法：沒有透視縮小、仰角 38°），可拖曳平移、雙指／滾輪縮放
  const CAM = {
    yaw: ((flags.yaw ?? 45) * Math.PI) / 180, elev: ((flags.elev ?? 42) * Math.PI) / 180, dist: 40,
    x: 0, z: 0, zoom: 1, base: 12, aspect: 1, manual: false, tx: 0, tz: 0, tzoom: 1,
  };
  // 雙指縮放範圍：製作人要能放大到很接近怪物本體（怪物縮成 0.5 倍後，原本上限 3.7 太遠）
  const ZOOM_MIN = 0.52, ZOOM_MAX = 14;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 90);
  const cd = new THREE.Vector3(), cr = new THREE.Vector3(), cu = new THREE.Vector3(), ct = new THREE.Vector3();
  const BOARD_W = FIELD_W + 0.7, BOARD_D = FIELD_H + 0.7;
  // 取景：只框住「會用到的範圍」（小路、塔位、橘子樹），斜 45° 時空的台座角落可以裁掉，畫面上的卡皮才夠大
  const home = { x: 0, z: 0 };
  function fitBase(aspect: number) {
    const e = CAM.elev, sy = Math.sin(CAM.yaw), cy = Math.cos(CAM.yaw);
    // 僅以板塊上表面四個角取景（不含瀑布往下延伸），山巒只算一半高
    const corners: [number, number][] = [
      [-BOARD_W / 2, -BOARD_D / 2],
      [BOARD_W / 2, -BOARD_D / 2],
      [-BOARD_W / 2, BOARD_D / 2],
      [BOARD_W / 2, BOARD_D / 2],
    ];
    let u0 = 1e9, u1 = -1e9, g0 = 1e9, g1 = -1e9;
    for (const [cx, cz] of corners) {
      const u = cx * cy - cz * sy, g = cx * sy + cz * cy;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u);
      g0 = Math.min(g0, g); g1 = Math.max(g1, g);
    }
    const HALF_MTN_H = 0.55, se = Math.sin(e);
    const um = (u0 + u1) / 2, gm = (g0 + g1) / 2 - 0.25; // 略往遠側保留上方 HUD 安全區
    home.x = cy * um + sy * gm; home.z = -sy * um + cy * gm;
    const free = Math.max(0.5, (stage.clientHeight - 160) / stage.clientHeight);
    return Math.max(((u1 - u0) / 0.9) / aspect, ((g1 - g0) * se + HALF_MTN_H * Math.cos(e) + 0.6) / free);
  }
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px';
    post.resize(w, h);
    CAM.aspect = w / h; CAM.base = fitBase(CAM.aspect);
    if (!CAM.manual) { CAM.tx = CAM.x = home.x; CAM.tz = CAM.z = home.z; }
  }
  addEventListener('resize', resize);
  resize();

  function applyCamera(shakeX: number, shakeY: number) {
    const e = CAM.elev, sy = Math.sin(CAM.yaw), cy = Math.cos(CAM.yaw);
    cd.set(Math.cos(e) * sy, Math.sin(e), Math.cos(e) * cy); cr.set(cy, 0, -sy); cu.set(-Math.sin(e) * sy, Math.cos(e), -Math.sin(e) * cy);
    const vh = CAM.base / CAM.zoom;
    ct.set(CAM.x, 0, CAM.z).addScaledVector(cr, shakeX).addScaledVector(cu, shakeY);
    // 像素對齊：低解析度畫面平移時不會閃爍（Cinderwatch 90-main 的做法）
    const px = vh / post.rt.height, u = ct.dot(cr), v = ct.dot(cu);
    ct.addScaledVector(cr, Math.round(u / px) * px - u).addScaledVector(cu, Math.round(v / px) * px - v);
    cam.left = (-vh * CAM.aspect) / 2; cam.right = (vh * CAM.aspect) / 2; cam.top = vh / 2; cam.bottom = -vh / 2;
    cam.position.copy(ct).addScaledVector(cd, CAM.dist); cam.up.set(0, 1, 0); cam.lookAt(ct);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    post.setDof(cam, CAM.dist, Math.max(2.2, 3.4 + (CAM.zoom - 1) * 2.2));
  }

  // 螢幕點 → 地面座標
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function groundAt(clientX: number, clientY: number, out = new THREE.Vector3()) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    return ray.ray.intersectPlane(ground, out);
  }
  const clampCam = () => {
    CAM.tzoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, CAM.tzoom));
    CAM.tx = Math.max(-BOARD_W / 2, Math.min(BOARD_W / 2, CAM.tx));
    CAM.tz = Math.max(-BOARD_D / 2, Math.min(BOARD_D / 2, CAM.tz));
  };
  let savedCam: { x: number; z: number; zoom: number; manual: boolean } | null = null;
  let camFocus = false;
  let camReturn = false;
  let bossIntro: { id: number; type: EnemyType; t: number; saved: { x: number; z: number; zoom: number; manual: boolean }; canSkip: boolean } | null = null;
  let introFlash = 0;
  const seenBossesInRun = new Set<string>();
  const endBossIntro = () => {
    if (!bossIntro) return;
    actors.stopBossIntro(bossIntro.id);
    introFlash = 0;
    post.mat.uniforms.uExpo.value = terrain.biome.expo;
    CAM.tx = bossIntro.saved.x; CAM.tz = bossIntro.saved.z; CAM.tzoom = bossIntro.saved.zoom; CAM.manual = bossIntro.saved.manual;
    bossIntro = null; camReturn = true;
    ui.hideBossIntro();
    ui.setToastHold(false);
  };
  function zoomAt(f: number, clientX: number, clientY: number) {
    savedCam = null; camFocus = false;
    CAM.manual = true;
    const before = groundAt(clientX, clientY);
    const z0 = CAM.tzoom; CAM.tzoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z0 * f));
    CAM.zoom = CAM.tzoom; CAM.x = CAM.tx; CAM.z = CAM.tz; applyCamera(0, 0);
    const after = groundAt(clientX, clientY);
    if (before && after) { CAM.tx += before.x - after.x; CAM.tz += before.z - after.z; }
    clampCam(); CAM.x = CAM.tx; CAM.z = CAM.tz;
  }
  function panBy(dx: number, dy: number) {
    savedCam = null; camFocus = false;
    CAM.manual = true;
    const upp = CAM.base / CAM.zoom / stage.clientHeight, se = Math.sin(CAM.elev), sy = Math.sin(CAM.yaw), cy = Math.cos(CAM.yaw);
    const du = dx * upp, dv = (-dy * upp) / se;
    CAM.tx -= cy * du - sy * dv; CAM.tz -= -sy * du - cy * dv;
    clampCam(); CAM.x = CAM.tx; CAM.z = CAM.tz;
  }
  function resetCam() { savedCam = null; camFocus = false; CAM.manual = false; CAM.tx = home.x; CAM.tz = home.z; CAM.tzoom = 1; }

  // 手勢：點一下＝選塔位；拖曳＝平移；雙指＝縮放；滾輪＝縮放；點兩下＝回到全圖
  const ptrs = new Map<number, { x: number; y: number; x0: number; y0: number }>();
  let gesture: 'tap' | 'pan' | 'pinch' | null = null, pinchD = 1, lastTap = 0;
  const el = renderer.domElement;
  let wakeLock: { release(): Promise<void> } | null = null;
  const keepAwake = () => {
    if (document.visibilityState !== 'visible') return;
    (navigator as any).wakeLock?.request?.('screen').then((w: any) => { wakeLock = w; }).catch(() => {});
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { wakeLock?.release?.().catch(() => {}); wakeLock = null; }
    else keepAwake();
  });
  keepAwake();
  // 手機瀏覽器要在「放開手指」（pointerup／touchend／click）時才允許開聲音；解鎖成功前每次互動都再試
  const tryUnlock = () => {
    if (audio.unlock()) for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.removeEventListener(ev, tryUnlock);
  };
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(ev, tryUnlock, { passive: true });
  // 切到背景再回來時，手機會暫停聲音；回來後重新恢復
  document.addEventListener('visibilitychange', () => { if (!document.hidden) audio.unlock(); });
  window.addEventListener('pointerup', () => { if (!audio.isReady()) audio.unlock(); }, { passive: true });
  el.addEventListener('pointerdown', e => {
    el.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    if (ptrs.size === 1) gesture = 'tap';
    else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y) || 1; gesture = 'pinch'; }
  });
  el.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (gesture === 'pinch' && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      zoomAt(d / pinchD, (a.x + b.x) / 2, (a.y + b.y) / 2); pinchD = d;
      panBy(dx / 2, dy / 2);
    } else if (gesture === 'tap' && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 9) gesture = 'pan';
    else if (gesture === 'pan') panBy(dx, dy);
  });
  const up = (e: PointerEvent) => {
    const p = ptrs.get(e.pointerId); ptrs.delete(e.pointerId);
    if (!p) return;
    if (gesture === 'tap' && ptrs.size === 0) {
      if (bossIntro) { if (bossIntro.canSkip) endBossIntro(); ptrs.clear(); gesture = null; return; }
      const now = performance.now();
      if (now - lastTap < 300) { resetCam(); lastTap = 0; }
      else {
        lastTap = now;
        if (sim.phase === 'build' || sim.phase === 'wave') {
          // 勇士澡堂的集合點改為自動（製作人：大 U 路形＋Cinderwatch 塔位分布後不需要讓玩家選）
          const handled = false;
          if (!handled) {
            // 塔位在高低不同的土丘上，用「螢幕距離」找最近的石台才準
            let best = -1, bd = 48;
            terrain.slots.forEach((p, i) => { const [sx, sy] = toScreen(p.clone().setY(terrain.slotTop[i])); const d = Math.hypot(sx - e.clientX, sy - e.clientY); if (d < bd) { bd = d; best = i; } });
            ui.select(best >= 0 ? best : null);
          }
        }
      }
    }
    if (ptrs.size === 0) gesture = null;
    else if (ptrs.size === 1) gesture = 'pan';
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', e => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
  ui.onResetView = resetCam;
  ui.onSelectChange = slot => {
    if (slot != null) {
      if (!savedCam) savedCam = { x: CAM.tx, z: CAM.tz, zoom: CAM.tzoom, manual: CAM.manual };
      const p = terrain.slots[slot];
      CAM.manual = true; camFocus = true;
      CAM.tx = p.x; CAM.tz = p.z;
      CAM.tzoom = Math.max(CAM.zoom, 1.45);
      clampCam();
    } else if (savedCam) {
      CAM.tx = savedCam.x; CAM.tz = savedCam.z; CAM.tzoom = savedCam.zoom; CAM.manual = savedCam.manual;
      savedCam = null; camFocus = true;
    }
  };
  addEventListener('keydown', e => {
    if (e.key === 'p' || e.key === 'P' || e.key === ' ') { e.preventDefault(); ui.togglePause(); }
    else if (e.key >= '1' && e.key <= '4') ui.key14(Number(e.key) - 1);
  });
  const toScreen = (p: THREE.Vector3) => { const v = p.clone().project(cam), r = renderer.domElement.getBoundingClientRect(); return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height]; };
  ui.slotScreen = i => toScreen(terrain.slots[i].clone().setY(terrain.slotTop[i]));
  ui.distScreen = dist => { const q = sim.posAt(dist), w = toWorld(q.x, q.y); return toScreen(w.setY(terrain.heightAt(w.x, w.z) + 0.04)); };
  const wireActors = () => { actors.cam = cam; actors.onNotice = t => ui.toast(t, 4200); actors.onFloat = (p, text, kind) => { const [x, y] = toScreen(p); ui.float(x, y, text, kind); }; };
  wireActors();
  // ── 局外紀錄（圖鑑、解鎖）：存在這台裝置；存不了（無痕模式等）就只在這次遊玩有效 ──
  const store = {
    get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* 略過 */ } },
  };
  let meta: Meta = (() => { try { return sanitizeMeta(JSON.parse(store.get('capy-meta') ?? 'null')); } catch { return sanitizeMeta(null); } })();
  let metaDirty = false, metaSaveT = 0;
  let lastLoadout = (() => { try { return JSON.parse(store.get('capy-loadout') ?? 'null') as TowerType[]; } catch { return null; } })() ?? DEFAULT_LOADOUT;
  const dexNew = new Set<string>((() => { try { const r = JSON.parse(store.get('capy-dex-new') ?? '[]'); return Array.isArray(r) ? r.filter((x): x is string => typeof x === 'string') : []; } catch { return []; } })());
  const saveDexNew = () => store.set('capy-dex-new', JSON.stringify([...dexNew]));
  const loadout = new LoadoutScreen(defaultData);
  loadout.dexNew = dexNew;
  loadout.onDexSeen = () => saveDexNew();
  dev.onUnlockAll = on => { loadout.unlockAll = on; };
  dev.onBookAll = on => { loadout.bookAll = on; };
  /** 開新的一局：用選好的四塔重建 Sim 與戰場 */
  const startRun = (lo: TowerType[], carry = 1) => {
    seed++; sim = new Sim(seed, undefined, carry, lo);
    scene.remove(actors.group);
    scene.remove(terrain.root); terrain = new Terrain(sim.map, sim.level); scene.add(terrain.root);
    (scene.background as THREE.Color).setHex(terrain.biome.sky);
    applyBiome();
    actors = new Actors(scene, fx, terrain); actors.setNight(!terrain.biome.day); wireActors();
    weather.setBiome(terrain.biome.weather);
    seenBossesInRun.clear(); bossIntro = null; introFlash = 0; ui.hideBossIntro(); ui.setToastHold(false); ui.clearFlyingCoins();
    CAM.base = fitBase(CAM.aspect); resetCam();
    ui.selected = null;
    ui.paused = false;
  };
  /** 開局畫面：挑塔，選好才開始；畫面打開時遊戲暫停 */
  const pickTowers = (carry = 1) => {
    ui.paused = true;
    loadout.show(meta, lastLoadout, lo => { lastLoadout = lo; store.set('capy-loadout', JSON.stringify(lo)); startRun(lo, carry); });
  };
  ui.onRestart = () => pickTowers(sim.phase === 'lost' ? sim.nextRunPress() : 1);
  // 輸了在同一張地圖重來：塔拆光、金幣與橘子樹重置，地圖和挑好的塔種不變
  ui.onRetry = () => {
    if (!sim.retryLevel()) return;
    if (slot.isOpen) slot.close(false);
    slotWait = -1;
    bossIntro = null; introFlash = 0; ui.hideBossIntro(); ui.setToastHold(false); ui.clearFlyingCoins();
    seenBossesInRun.clear();
    ui.selected = null; ui.paused = false;
    resetCam();
    ui.banner(`${sim.levelName}・重新開始`);
  };
  // 惡搞拉霸機：每波結束跳出來，開著的時候戰場暫停
  const slot = new SlotMachineUI();
  let slotWait = -1;
  // 通關：五張地圖第一次全部守住時，暫停戰場、跳出恭喜畫面與分享卡
  const victory = new VictoryScreen();
  let victoryWait = -1, victoryTime = 0;
  victory.onContinue = () => { victoryWait = -1; };
  victory.onRestart = () => { victoryWait = -1; pickTowers(1); };
  // 結果文字直接顯示在拉霸機下方；這裡只放音效
  slot.onResult = r => audio.play(r.prize === 'nothing' ? 'card' : r.prize === 'monster' ? 'warn' : 'coin');
  // 開啟網頁先看到進入遊戲畫面（遊戲名稱＋三句簡介），按下才進到挑塔
  if (!flags.wave && !flags.ff) { ui.paused = true; new TitleScreen().show(() => pickTowers()); }

  let last = performance.now(), acc = 0;
  function frame(now: number) {
    const dtMs = Math.min(100, now - last); last = now;
    // 暫停或 Boss 出場特寫：規則層步進停住
    const run = (ui.paused || bossIntro || slot.isOpen || victory.isOpen || victoryWait >= 0) ? 0 : ui.speed;
    acc += (dtMs / 1000) * run;
    const step = 1 / 60;
    let steps = 0;
    while (acc >= step && steps < Math.max(8, Math.ceil(run * 3))) { sim.step(step); acc -= step; steps++; }
    dev.update();
    const dt = (dtMs / 1000) * run;
    gameTime += dt;
    // 關卡轉場：碎裂 → 換新地圖並從下方升起
    if (sim.phase === 'rise' && terrain.level !== sim.level) {
      scene.remove(terrain.root);
      terrain = new Terrain(sim.map, sim.level); terrain.hideAll(); scene.add(terrain.root);
      actors.terrain = terrain;
      actors.setNight(!terrain.biome.day);
      CAM.base = fitBase(CAM.aspect); resetCam();
      ui.banner(`第 ${sim.level + 1} 張地圖・${sim.levelName}・難度 ${'★'.repeat(sim.mapStars)}${'☆'.repeat(5 - sim.mapStars)}`);
      weather.setBiome(terrain.biome.weather);
      applyBiome();
    }
    // 火光：碎裂時熄滅、新地圖組好後點亮；每 0.5 秒將 6 盞點光源指派給離鏡頭最近的 6 支火炬並以 0.3 秒漸變
    const rdt = (dtMs / 1000) || 0.016;
    const wantFire = sim.phase === 'crumble' || (sim.phase === 'rise' && sim.phaseT < 2.6) ? 0 : 1;
    fireOn += (wantFire - fireOn) * (1 - Math.exp(-4 * dt));
    const fc = Math.min(MAX_FIRES, terrain.fires.length);
    fireRetargetT -= rdt;
    if (fireRetargetT <= 0 && fc > 0) {
      fireRetargetT = 0.5;
      const top = Array.from({ length: fc }, (_, i) => i)
        .sort((a, b) => Math.hypot(terrain.fires[a].x - CAM.x, terrain.fires[a].z - CAM.z) - Math.hypot(terrain.fires[b].x - CAM.x, terrain.fires[b].z - CAM.z))
        .slice(0, 6);
      const topSet = new Set(top);
      const used = new Set<number>();
      for (const f of fires) if (topSet.has(f.curIdx)) { f.targetIdx = f.curIdx; used.add(f.curIdx); }
      const freeTop = top.filter(i => !used.has(i));
      for (const f of fires) if (!topSet.has(f.curIdx)) f.targetIdx = freeTop.shift() ?? -1;
    }
    for (const f of fires) {
      if (f.curIdx !== f.targetIdx) {
        f.fade = Math.max(0, f.fade - rdt / 0.15);
        if (f.fade === 0) {
          f.curIdx = f.targetIdx;
          f.light.visible = f.curIdx >= 0;
          if (f.curIdx >= 0) f.light.position.copy(terrain.fires[f.curIdx]);
        }
      } else if (f.curIdx >= 0) {
        f.fade = Math.min(1, f.fade + rdt / 0.15);
      }
      const fl = 0.82 + Math.sin(gameTime * 9 + f.ph) * 0.08 + Math.sin(gameTime * 23 + f.ph * 3) * 0.06 + (Math.random() - 0.5) * 0.06;
      f.light.intensity = 9 * terrain.biome.fire * fl * fireOn * f.fade;
    }
    for (let i = 0; i < fc; i++) {
      const fl = 0.85 + Math.sin(gameTime * 9 + i * 1.7) * 0.08 + Math.sin(gameTime * 23 + i * 5.1) * 0.06;
      (fireGlows[i].material as THREE.SpriteMaterial).opacity = 0.55 * fl * fireOn;
      fireGlows[i].scale.setScalar(1.0 + fl * 0.25);
    }
    torchDiscMat.opacity = (terrain.biome.day ? 0 : 0.44) * fireOn;
    // 天氣：粒子跟著鏡頭焦點；下雨時日光變暗、天色變灰；雨天地面濺起小水花
    weather.update(dt, gameTime, new THREE.Vector3(CAM.x, 0, CAM.z));
    const gl = weather.gloom;
    sun.intensity = baseLight.sun * (1 - 0.5 * gl); hemi.intensity = baseLight.hemi * (1 - 0.22 * gl);
    const sky = scene.background as THREE.Color, wantSky = new THREE.Color(terrain.biome.sky).lerp(new THREE.Color(terrain.biome.skyGloom), gl);
    sky.lerp(wantSky, 1 - Math.exp(-2 * (dtMs / 1000)));
    const splash = { 大雨: 45, 暴風雨: 70, 毛毛雨: 10 }[weather.current] ?? 0;
    for (let k = Math.floor(splash * dt + Math.random()); k > 0; k--) {
      const x = CAM.x + (Math.random() - 0.5) * 11, z = CAM.z + (Math.random() - 0.5) * 11, y = terrain.heightAt(x, z) + 0.03;
      for (let j = 0; j < 2; j++) fx.spawn({ x, y, z, vx: (Math.random() - 0.5) * 0.8, vy: 0.8 + Math.random() * 0.6, vz: (Math.random() - 0.5) * 0.8, c: [0.85, 0.92, 1], size: 0.025, life: 0.25, g: -9 });
    }
    const evs = sim.drainEvents();
    let newBossIntro: { id: number; type: EnemyType } | null = null;
    if (evs.length) {
      for (const ev of evs) {
        if (ev.t === 'clean' && ev.reward > 0) {
          const [sx, sy] = toScreen(toWorld(ev.x, ev.y));
          ui.flyCoins(sx, sy, ev.reward);
        } else if (ev.t === 'income' && ev.amount > 0) {
          const [sx, sy] = toScreen(toWorld(ev.x, ev.y));
          ui.flyCoins(sx, sy, ev.amount);
        } else if (ev.t === 'victory') {
          victoryWait = 1.2; victoryTime = ev.time; // 先讓「守住了」的橫幅跑一下
          audio.play('wave'); setTimeout(() => audio.play('coin'), 250); setTimeout(() => audio.play('coin'), 450);
        } else if (ev.t === 'slotOpen') {
          if (!flags.ff) slotWait = 0.9; // 等結算金幣飛完再跳出來
        } else if (ev.t === 'regen') {
          ui.toast(`拉霸機加成：橘子回復 +${ev.amount}`, 2000);
        } else if (ev.t === 'waveEnd') {
          const bonus = 45 + ev.wave * 12;
          ui.flyCoins(window.innerWidth * 0.5, window.innerHeight * 0.65, bonus);
        }
      }
      const bi = evs.find(e => e.t === 'bossIntro') as { t: 'bossIntro'; id: number; type: EnemyType } | undefined;
      if (bi) {
        newBossIntro = bi;
        ui.forceCloseMenu();
        const saved = { x: CAM.tx, z: CAM.tz, zoom: CAM.tzoom, manual: CAM.manual };
        bossIntro = { id: bi.id, type: bi.type, t: 0, saved, canSkip: seenBossesInRun.has(bi.type) };
        seenBossesInRun.add(bi.type);
        const def = sim.d.enemies[bi.type];
        ui.setToastHold(true);
        ui.showBossIntro(def.name, def.tip ?? '');
        const b = sim.enemies.find(e => e.id === bi.id);
        if (b) { const p = toWorld(b.x, b.y); CAM.tx = p.x; CAM.tz = p.z; }
        CAM.tzoom = 3.2; CAM.manual = true; // 怪物縮成 0.5 倍後特寫要拉更近 camFocus = true; camReturn = false;
      }
      const before = meta;
      meta = applyEvents(meta, evs, sim.d);
      if (meta !== before) {
        metaDirty = true;
        for (const [type, entry] of Object.entries(meta.bestiary)) {
          if ((before.bestiary[type]?.cleaned ?? 0) === 0 && entry.cleaned > 0) {
            dexNew.add(type);
            saveDexNew();
            const def = sim.d.enemies[type];
            if (def) ui.toast(`圖鑑更新：${def.name}`, 2800, getPortrait(type, false));
          }
        }
      }
      for (const t of newlyUnlocked(meta, sim.d)) {
        ui.toast(`新塔解鎖：${sim.d.towers[t].name}！下一局開局時可以選`, 4200);
        meta = { ...meta, announced: [...meta.announced, t] };
      }
    }
    if (victoryWait >= 0 && !victory.isOpen) {
      victoryWait -= dtMs / 1000;
      if (victoryWait < 0) { victoryWait = 0; ui.forceCloseMenu(); if (slot.isOpen) slot.close(true); victory.show(sim, victoryTime); }
    }
    if (slotWait >= 0) {
      slotWait -= dtMs / 1000;
      if (slotWait < 0 && sim.slotOpen && sim.phase === 'build' && !slot.isOpen) { ui.forceCloseMenu(); slot.open(() => sim); }
    }
    if (slot.isOpen && !sim.slotOpen && sim.phase !== 'build') slot.close(false);
    metaSaveT -= dtMs / 1000;
    if (metaDirty && metaSaveT <= 0) { store.set('capy-meta', JSON.stringify(meta)); metaDirty = false; metaSaveT = 2; }
    actors.sync(sim, evs, dt);
    if (newBossIntro) actors.startBossIntro(newBossIntro.id, newBossIntro.type);
    if (sim.phase === 'crumble') { const n = terrain.crumble(sim.phaseT, fx); if (n) actors.shake = Math.min(1, actors.shake + n * 0.12); }
    else if (sim.phase === 'rise') { const n = terrain.rise(sim.phaseT, fx); if (n) actors.shake = Math.min(1, actors.shake + 0.5); }
    else if (sim.phase === 'build' && terrain.pieces[0].mesh.position.y !== 0) terrain.settle();

    fx.update(bossIntro ? rdt : dt);
    ui.updateCoins(dt);
    terrain.update(Math.ceil(sim.oranges / sim.maxHp * 13), dt, fx); // 樹上 13 顆模型依比例顯示
    if (bossIntro) {
      const prevT = bossIntro.t;
      bossIntro.t += rdt;
      actors.updateBossIntro(bossIntro.id, rdt, bossIntro.t, prevT, CAM.yaw, type => {
        ui.pulseBossIntro();
        if (type === 'magma') introFlash = 0.2;
      });
      const b = sim.enemies.find(e => e.id === bossIntro!.id);
      if (b) { const p = toWorld(b.x, b.y); CAM.tx = p.x; CAM.tz = p.z; }
      if (bossIntro.t >= 2.0) endBossIntro();
    }
    if (introFlash > 0) {
      introFlash = Math.max(0, introFlash - rdt);
      post.mat.uniforms.uExpo.value = terrain.biome.expo + 0.55 * (introFlash / 0.2);
    }
    const sel = ui.selected;
    const rallyT = ui.rallyTowerId != null ? sim.towers.find(q => q.id === ui.rallyTowerId) ?? null : null;
    const activeSlot = sel ?? rallyT?.slot ?? null;
    const wasRangeVis = rangeRing.visible;
    selRing.visible = rangeRing.visible = false;
    if (activeSlot != null) {
      const p = terrain.slots[activeSlot];
      if (sel != null) {
        selRing.visible = true; selRing.position.set(p.x, terrain.slotTop[sel] + 0.01, p.z);
        selRing.scale.setScalar(1 + Math.sin(now / 200) * 0.04);
      }
      const t = sim.towerAt(activeSlot) ?? rallyT;
      // 射程圈：已蓋的塔，或建塔選單裡正在看的那一種；勇士澡堂畫在選中的集合點並平滑移動
      const type = t?.type ?? ui.pending;
      if (type) {
        const st = t ? sim.towerStats(t) : sim.d.towers[type].levels[0];
        rangeRing.visible = true; rangeRing.scale.setScalar(st.range / 80);
        if (sim.d.towers[type].kind === 'barracks') {
          const [sx, sy] = sim.map.slots[activeSlot];
          const dist = t ? t.rallyDist : (ui.pendingRally ?? sim.rallyOptionsAt(sx, sy, type)[0] ?? sim.nearestDist(sx, sy));
          const q = sim.posAt(dist), w = toWorld(q.x, q.y), ty = terrain.heightAt(w.x, w.z) + 0.02;
          if (!wasRangeVis) rangeRing.position.set(w.x, ty, w.z);
          else rangeRing.position.set(damp(rangeRing.position.x, w.x, 18, rdt), damp(rangeRing.position.y, ty, 18, rdt), damp(rangeRing.position.z, w.z, 18, rdt));
        } else rangeRing.position.set(p.x, terrain.slotTop[activeSlot] + 0.005, p.z);
      }
    }

    // 鏡頭跟著戰況（Cinderwatch updateCamera）：怪越接近終點權重越高、Boss ×16；
    // Boss 在場拉近到 1.14 倍；換地圖時拉遠到 0.62 倍看整塊台座碎裂；手動操作後就不自動跟
    const away = sim.phase === 'clear' || sim.phase === 'crumble' || sim.phase === 'rise';
    if (away) CAM.manual = false;
    if (!CAM.manual) {
      let wx = home.x * 7, wz = home.z * 7, ws = 7, boss = false;
      if (sim.phase === 'wave') for (const e of sim.enemies) {
        let w = 1 + 2.5 * Math.min(1, e.dist / sim.pathLength);
        if (e.boss) { w *= 16; boss = true; }
        const p = toWorld(e.x, Math.max(0, e.y)); wx += p.x * w; wz += p.z * w; ws += w;
      }
      let fx = wx / ws - home.x, fz = wz / ws - home.z;
      const l = Math.hypot(fx, fz), lim = 2.2; if (l > lim) { fx *= lim / l; fz *= lim / l; }
      CAM.tx = away ? 0 : home.x + fx; CAM.tz = away ? 0 : home.z + fz;
      CAM.tzoom = away ? 0.62 : boss ? 1.14 : 1;
    }
    const pr = camFocus ? 12 : camReturn ? 6 : CAM.manual ? 30 : 1.5, zr = camFocus ? 12 : camReturn ? 6 : CAM.manual ? 30 : 1.5;
    CAM.x = damp(CAM.x, CAM.tx, pr, rdt);
    CAM.z = damp(CAM.z, CAM.tz, pr, rdt);
    CAM.zoom = damp(CAM.zoom, CAM.tzoom, zr, rdt);
    if ((camFocus || camReturn) && Math.hypot(CAM.x - CAM.tx, CAM.z - CAM.tz) < 0.01 && Math.abs(CAM.zoom - CAM.tzoom) < 0.01) { camFocus = false; camReturn = false; }
    applyCamera((Math.random() - 0.5) * actors.shake * 0.22, (Math.random() - 0.5) * actors.shake * 0.22);

    post.render(scene, cam);
    post.adapt(dtMs, stage.clientWidth, stage.clientHeight);
    audio.setMuted(ui.paused);
    audio.setWeather(weather.current);
    audio.update(dtMs / 1000);
    if (fpsEl) fpsEl.textContent = `${dtMs.toFixed(1)} ms (${Math.round(1000 / Math.max(1, dtMs))} fps)`;
    ui.refresh();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  (window as any).__game = { get sim() { return sim; }, ui, post, actors: () => actors, cam, CAM, weather, get terrain() { return terrain; } };
}
