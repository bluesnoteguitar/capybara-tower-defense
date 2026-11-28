// 74 怪物圖鑑頭像：用離屏 WebGLRenderer 拍 50-rig 卡皮的 3/4 側面頭像並快取（拍完立即 dispose）
import * as THREE from 'three';
import { COL, RGB, TAU } from './00-util';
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

const listCache = new Map<string, string>();
const turnCache = new Map<string, string[]>();

function shoot(type: string, size: number, angles: number[], silhouette: boolean): string[] {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(size, size, false);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xeef6ff, 0x6a7860, 1.45));
  const key = new THREE.DirectionalLight(0xfff1d6, 2.2);
  key.position.set(2.5, 4, 3);
  scene.add(key);

  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  cam.position.set(1.75, 1.32, 2.65);
  cam.lookAt(0, 0.52, 0);

  const c = new Capy(4242, DIRT[type] ?? 0.6, 1);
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

  let silMat: THREE.MeshBasicMaterial | null = null;
  if (silhouette) {
    silMat = new THREE.MeshBasicMaterial({ color: 0x050505 });
    c.root.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = silMat!; });
  }
  scene.add(c.root);

  const out: string[] = [];
  for (const a of angles) {
    c.root.rotation.y = a;
    renderer.render(scene, cam);
    out.push(renderer.domElement.toDataURL('image/png'));
  }

  // 立即釋放離屏 WebGL 材質與渲染器（不釋放 50-rig 共用幾何），避免記憶體累積
  c.mat.dispose();
  silMat?.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}

/** 列表用 96px 3/4 側面頭像（同一隻只拍一次並快取） */
export function getPortrait(type: string, silhouette: boolean): string {
  const k = `${type}:${silhouette ? 1 : 0}`;
  let url = listCache.get(k);
  if (!url) {
    url = shoot(type, 96, [0.15], silhouette)[0];
    listCache.set(k, url);
  }
  return url;
}

/** 介紹頁用 240px 8 角度輪播頭像 */
export function getTurntable(type: string, silhouette: boolean): string[] {
  const k = `${type}:${silhouette ? 1 : 0}`;
  let frames = turnCache.get(k);
  if (!frames) {
    const angles = Array.from({ length: 8 }, (_, i) => 0.15 + (i * TAU) / 8);
    frames = shoot(type, 240, angles, silhouette);
    turnCache.set(k, frames);
  }
  return frames;
}
