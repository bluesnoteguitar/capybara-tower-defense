// 74 怪物圖鑑頭像：列表 96px 靜態快取圖＋介紹頁即時 3D 絲滑旋轉（依外接球自動取景，360° 不裁切）
import * as THREE from 'three';
import { COL, RGB, TAU, damp } from './00-util';
import { mesh, makeMat } from './10-gfx';
import { Capy } from './50-rig';

const DIRT: Record<string, number> = {
  clean: 0.25, half: 0.62, full: 1, okapika: 1,
  frostking: 0.3, queen: 0, magma: 1, pharaoh: 0.28,
  pup: 0.4, bird: 0.5, otter: 0.5, frog: 0.6,
  angry: 0.7, bomber: 0.8, digger: 0.9, mother: 0.9, drummer: 0.7, onsen: 1,
};
const CROWN: Record<string, RGB> = { okapika: COL.flowerY, queen: COL.flowerY };
const BOSSES = new Set(['okapika', 'frostking', 'queen', 'magma', 'pharaoh']);
const CAM_DIR = new THREE.Vector3(0.55, 0.36, 0.75).normalize();

const listCache = new Map<string, string>();

function buildModel(type: string, silhouette: boolean) {
  const c = new Capy(4242, DIRT[type] ?? 0.6, 1);
  // 只保留 50-rig 全域共用的 4 個基本幾何（body/head/leg/orange），其餘（泥巴塊、變種、王冠）釋放時全清
  const baseGeos = new Set<THREE.BufferGeometry>();
  for (const o of [c.torso.children[0], c.head.children[0], c.legs[0]?.children[0], c.orange]) {
    if ((o as THREE.Mesh)?.isMesh) baseGeos.add((o as THREE.Mesh).geometry);
  }
  c.setVariant(type);
  if (CROWN[type]) {
    const gold = CROWN[type];
    c.head.add(mesh(s => {
      s.cyl(0.17, 0.19, 0.09, 0, 0.34, 0.14, gold, { n: 8 });
      for (let i = 0; i < 5; i++) {
        const g = (i / 5) * TAU;
        s.cone(0.04, 0.12, Math.cos(g) * 0.16, 0.44, 0.14 + Math.sin(g) * 0.16, gold, { n: 4 });
      }
    }, makeMat({ rough: 0.4, metal: 0.3 })));
  }
  c.showOrange = !BOSSES.has(type);
  c.update(0.016);
  c.shadow.visible = false;

  const extraMats = new Set<THREE.Material>([c.mat]);
  let silMat: THREE.MeshBasicMaterial | null = null;
  if (silhouette) {
    silMat = new THREE.MeshBasicMaterial({ color: 0x050505 });
    extraMats.add(silMat);
  }
  const extraGeos: THREE.BufferGeometry[] = [];
  c.root.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (!baseGeos.has(m.geometry)) extraGeos.push(m.geometry);
    if (silhouette) m.material = silMat!;
    else {
      const mts = Array.isArray(m.material) ? m.material : [m.material];
      for (const mt of mts) extraMats.add(mt);
    }
  });

  // 以模型幾何中心當旋轉軸心，並計算外接球半徑（保證 360° 旋轉不甩出邊界）
  const pivot = new THREE.Group();
  pivot.add(c.root);
  c.root.updateMatrixWorld(true);
  const center = new THREE.Box3().setFromObject(c.root).getCenter(new THREE.Vector3());
  c.root.position.sub(center);
  pivot.updateMatrixWorld(true);
  const radius = new THREE.Box3().setFromObject(pivot).getBoundingSphere(new THREE.Sphere()).radius;

  return { root: pivot, radius, extraGeos, extraMats: [...extraMats] };
}

function frameCamera(cam: THREE.PerspectiveCamera, radius: number, aspect: number) {
  const vHalf = THREE.MathUtils.degToRad(cam.fov) / 2;
  const hHalf = Math.atan(Math.tan(vHalf) * aspect);
  const minHalf = Math.min(vHalf, hHalf);
  // 四周至少留 8% 邊距（可用半徑比例 ≤ 0.84 → 距離乘上 1.2）
  const dist = (radius / Math.sin(minHalf)) * 1.2;
  cam.aspect = aspect;
  cam.position.copy(CAM_DIR).multiplyScalar(dist);
  cam.lookAt(0, 0, 0);
  cam.updateProjectionMatrix();
}

function disposeModel(model: ReturnType<typeof buildModel> | null, scene: THREE.Scene) {
  if (!model) return;
  scene.remove(model.root);
  for (const g of model.extraGeos) g.dispose();
  for (const m of model.extraMats) m.dispose();
}

function setupScene() {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xeef6ff, 0x6a7860, 1.45));
  const key = new THREE.DirectionalLight(0xfff1d6, 2.2);
  key.position.set(2.5, 4, 3);
  scene.add(key);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  return { scene, cam };
}

/** 列表用 96px 固定 3/4 側面取景：投影實際可見頂點，使 2D 外接框最長邊佔畫面 80% */
function frameBoxTight(cam: THREE.PerspectiveCamera, root: THREE.Object3D, fill = 0.8) {
  root.updateMatrixWorld(true);
  const D0 = 10;
  cam.aspect = 1;
  cam.position.copy(CAM_DIR).multiplyScalar(D0);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld(true);

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const pts: [number, number, number][] = [];
  const v = new THREE.Vector3();
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible) return;
    const pos = m.geometry.attributes.position;
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
      if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
      pts.push([v.x, v.y, v.z + D0]);
    }
  });
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
  let need = 0.5;
  for (const [px, py, dz] of pts) {
    const d = Math.max(Math.abs(px - cx), Math.abs(py - cy)) / (tanHalf * fill) + dz;
    if (d > need) need = d;
  }
  const shift = new THREE.Vector3(cx, cy, 0).applyMatrix4(cam.matrixWorld).sub(cam.position);
  cam.position.copy(CAM_DIR).multiplyScalar(need).add(shift);
  cam.lookAt(shift);
  cam.updateProjectionMatrix();
}

/** 列表用 96px 3/4 側面靜態頭像（固定角度外接框填滿約 80%） */
export function getPortrait(type: string, silhouette: boolean): string {
  const k = `${type}:${silhouette ? 1 : 0}`;
  let url = listCache.get(k);
  if (!url) {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(96, 96, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const { scene, cam } = setupScene();
    const model = buildModel(type, silhouette);
    model.root.rotation.y = 0.15;
    scene.add(model.root);
    frameBoxTight(cam, model.root, 0.94);
    renderer.render(scene, cam);
    url = renderer.domElement.toDataURL('image/png');
    disposeModel(model, scene);
    renderer.dispose();
    renderer.forceContextLoss();
    listCache.set(k, url);
  }
  return url;
}

/** 介紹頁用即時 3D 絲滑旋轉舞台（寬撐滿容器、高 240、依外接球取景、拖曳慣性、1.5 秒回自動旋轉） */
export class PortraitStage {
  canvas = document.createElement('canvas');
  private renderer: THREE.WebGLRenderer | null = null;
  private scene!: THREE.Scene;
  private cam!: THREE.PerspectiveCamera;
  private model: ReturnType<typeof buildModel> | null = null;
  private raf = 0;
  private last = 0;
  private rotY = 0.15;
  private vel = 0;
  private idleT = 1.5;
  private curAuto = 0;
  private bobT = 0;
  private drag = false;
  private lastX = 0;
  private lastMoveT = 0;
  private viewW = 360;
  rafCount = 0;

  constructor() {
    this.canvas.className = 'det-canvas';
    (this.canvas as any).__stage = this;
    this.canvas.width = 360;
    this.canvas.height = 240;
    this.canvas.addEventListener('pointerdown', e => {
      e.stopPropagation();
      this.drag = true; this.lastX = e.clientX; this.lastMoveT = performance.now();
      this.vel = 0; this.idleT = 0; this.curAuto = 0;
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', e => {
      if (!this.drag) return;
      e.stopPropagation();
      const now = performance.now(), dx = e.clientX - this.lastX;
      const dt = Math.max(0.008, (now - this.lastMoveT) / 1000);
      this.lastX = e.clientX; this.lastMoveT = now;
      const dRot = dx * 0.012;
      this.rotY += dRot;
      this.vel = damp(this.vel, dRot / dt, 18, dt);
      this.idleT = 0;
    });
    const end = (e: PointerEvent) => {
      if (!this.drag) return;
      e.stopPropagation();
      this.drag = false; this.idleT = 0;
    };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
    this.canvas.addEventListener('click', e => e.stopPropagation());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.raf) this.last = performance.now();
    });
  }

  private ensureRenderer() {
    if (!this.renderer) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
      this.renderer.setPixelRatio(dpr);
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      const sc = setupScene();
      this.scene = sc.scene; this.cam = sc.cam;
    }
    const w = Math.min(400, Math.max(240, Math.round(this.canvas.clientWidth || 360)));
    if (w !== this.viewW || this.canvas.width === 360) {
      this.viewW = w;
      this.renderer.setSize(w, 240, false);
    }
  }

  get memory() { return this.renderer?.info.memory ?? { geometries: 0, textures: 0 }; }

  /** 測試用：設定角度並立即重繪一幀 */
  setAngle(rad: number) {
    if (!this.model || !this.renderer) return;
    this.rotY = rad;
    this.model.root.rotation.y = rad;
    this.renderer.render(this.scene, this.cam);
  }

  show(type: string, silhouette: boolean) {
    this.ensureRenderer();
    disposeModel(this.model, this.scene);
    this.model = buildModel(type, silhouette);
    frameCamera(this.cam, this.model.radius, this.viewW / 240);
    this.scene.add(this.model.root);
    this.rotY = 0.15; this.vel = 0; this.idleT = 1.5; this.bobT = 0;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.curAuto = reduced ? 0 : 0.6;
    if (!this.raf) {
      this.last = performance.now();
      const tick = (now: number) => {
        this.raf = requestAnimationFrame(tick);
        if (document.hidden || !this.model || !this.renderer) return;
        this.rafCount++;
        const dt = Math.min(0.1, (now - this.last) / 1000);
        this.last = now;
        const red = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (!this.drag) {
          this.idleT += dt;
          if (Math.abs(this.vel) > 0.001) {
            this.rotY += this.vel * dt;
            this.vel *= Math.exp(-6 * dt);
          } else this.vel = 0;
          const targetAuto = !red && this.idleT >= 1.5 ? 0.6 : 0;
          this.curAuto = damp(this.curAuto, targetAuto, 4, dt);
          this.rotY += this.curAuto * dt;
        }
        this.model.root.rotation.y = this.rotY;
        if (!red) {
          this.bobT += dt;
          this.model.root.position.y = Math.sin(this.bobT * 1.8) * 0.02;
        } else this.model.root.position.y = 0;
        this.renderer.render(this.scene, this.cam);
      };
      this.raf = requestAnimationFrame(tick);
    }
  }

  stop() {
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    if (this.renderer) { disposeModel(this.model, this.scene); this.model = null; }
  }

  dispose() {
    this.stop();
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer = null;
    }
  }
}
