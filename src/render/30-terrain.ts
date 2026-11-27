// 30 地形：依 data/map.json 生成 3D 戰場（草地台座、石板路、塔位、裝飾、橘子樹）
import * as THREE from 'three';
import { COL, TAU, makeRng, mixC } from './00-util';
import { mesh, makeMat, Soup } from './10-gfx';

/** 邏輯座標（像素，720×960）→ 世界座標：80 像素 = 1 單位，畫面中心為原點 */
export const PX = 80;
export const toWorld = (x: number, y: number, out = new THREE.Vector3()) => out.set((x - 360) / PX, 0, (y - 480) / PX);
export const FIELD_W = 720 / PX, FIELD_H = 960 / PX;

function distToPath(px: number, pz: number, pts: THREE.Vector3[]) {
  let best = 1e9;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / L));
    best = Math.min(best, Math.hypot(px - (a.x + dx * t), pz - (a.z + dz * t)));
  }
  return best;
}

export class Terrain {
  root = new THREE.Group();
  oranges: THREE.Mesh[] = [];
  tree = new THREE.Group();
  treeShake = 0;
  slots: THREE.Vector3[] = [];

  constructor(map: any, seed = 3) {
    const rng = makeRng(seed), mat = makeMat();
    const pts = (map.path as number[][]).map(([x, y]) => toWorld(x, y));
    this.slots = (map.slots as number[][]).map(([x, y]) => toWorld(x, y));
    const hw = FIELD_W / 2 + 0.35, hh = FIELD_H / 2 + 0.35;

    // 台座：草地頂＋土層＋石層，像桌上的微縮模型
    this.root.add(mesh(s => {
      s.box(hw * 2, 0.3, hh * 2, 0, -0.15, 0, COL.grass, { jit: 0.04 });
      s.box(hw * 2 - 0.1, 0.9, hh * 2 - 0.1, 0, -0.75, 0, COL.pathD, { jit: 0.06 });
      s.box(hw * 2 - 0.5, 0.5, hh * 2 - 0.5, 0, -1.45, 0, COL.stoneD, { jit: 0.08 });
      // 草地色塊，讓地面不單調
      for (let i = 0; i < 90; i++) {
        const x = rng.range(-hw + 0.3, hw - 0.3), z = rng.range(-hh + 0.3, hh - 0.3);
        s.box(rng.range(0.4, 0.9), 0.02, rng.range(0.4, 0.9), x, 0.005, z, rng() < 0.5 ? COL.grassL : COL.grassD, { r: [0, rng() * TAU, 0], jit: 0.04 });
      }
    }, mat, false));

    // 石板小路：沿折線每 0.36 單位鋪一塊
    this.root.add(mesh(s => {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], len = a.distanceTo(b), n = Math.max(1, Math.round(len / 0.36));
        const ang = Math.atan2(b.x - a.x, b.z - a.z);
        for (let k = 0; k <= n; k++) {
          const t = k / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
          if (z < -hh) continue;
          s.box(0.82, 0.05, 0.32, x + rng.range(-0.03, 0.03), 0.02, z, rng() < 0.3 ? COL.pathD : COL.path, { r: [0, ang + rng.range(-0.08, 0.08), 0], jit: 0.07 });
          for (const side of [-1, 1]) if (rng() < 0.35) {
            const ox = Math.cos(ang) * 0.5 * side, oz = -Math.sin(ang) * 0.5 * side;
            s.sph(rng.range(0.04, 0.08), x + ox, 0.03, z + oz, COL.stone, { s: [1.3, 0.6, 1], w: 5, h: 3, jit: 0.1 });
          }
        }
      }
    }, mat, false));

    // 塔位：圓形石台
    this.root.add(mesh(s => {
      for (const p of this.slots) {
        s.cyl(0.48, 0.52, 0.08, p.x, 0.04, p.z, COL.stone, { n: 12, jit: 0.06 });
        s.cyl(0.38, 0.38, 0.02, p.x, 0.09, p.z, mixC(COL.stone, COL.white, 0.25), { n: 12, jit: 0.04 });
      }
    }, mat));

    // 裝飾：花、草、草叢、石頭（避開小路與塔位）
    const free = (x: number, z: number, r: number) => distToPath(x, z, pts) > 0.55 + r && this.slots.every(p => Math.hypot(p.x - x, p.z - z) > 0.65 + r);
    this.root.add(mesh(s => {
      for (let i = 0; i < 160; i++) {
        const x = rng.range(-hw + 0.2, hw - 0.2), z = rng.range(-hh + 0.2, hh - 0.2);
        if (!free(x, z, 0)) continue;
        if (i % 3 === 0) { s.sph(0.055, x, 0.07, z, rng() < 0.5 ? COL.flowerP : COL.flowerY, { w: 5, h: 3 }); s.cyl(0.012, 0.012, 0.07, x, 0.03, z, COL.leaf, { n: 4 }); }
        else s.cone(0.045, rng.range(0.1, 0.2), x, 0.05, z, rng() < 0.5 ? COL.grassD : COL.grassL, { n: 4 });
      }
      for (let i = 0; i < 26; i++) {
        const x = rng() < 0.5 ? rng.range(-hw + 0.3, -hw + 0.9) * (rng() < 0.3 ? 0.2 : 1) : rng.range(hw - 0.9, hw - 0.3);
        const z = rng.range(-hh + 0.5, hh - 0.5);
        if (!free(x, z, 0.3)) continue;
        for (let k = 0; k < 3; k++) s.sph(rng.range(0.18, 0.3), x + rng.range(-0.2, 0.2), rng.range(0.15, 0.26), z + rng.range(-0.2, 0.2), k % 2 ? COL.leafL : COL.leaf, { w: 7, h: 5, jit: 0.08 });
      }
      for (let i = 0; i < 18; i++) {
        const x = rng.range(-hw + 0.3, hw - 0.3), z = rng.range(-hh + 0.3, hh - 0.3);
        if (!free(x, z, 0.1)) continue;
        s.sph(rng.range(0.08, 0.17), x, 0.05, z, COL.stone, { s: [1.3, 0.6, 1], w: 6, h: 4, jit: 0.1 });
      }
    }, mat));

    // 橘子樹：13 顆橘子＝生命值
    const t = toWorld(map.tree.x, map.tree.y);
    this.tree.position.set(t.x, 0, t.z + 0.15);
    this.tree.add(mesh(s => {
      s.cyl(0.13, 0.19, 0.9, 0, 0.45, 0, COL.woodD, { n: 7 });
      for (let k = 0; k < 6; k++) s.sph(rng.range(0.38, 0.5), rng.range(-0.35, 0.35), rng.range(1.05, 1.4), rng.range(-0.3, 0.3), k % 2 ? COL.leaf : COL.leafL, { w: 8, h: 6, jit: 0.08 });
      s.cyl(0.5, 0.6, 0.06, 0, 0.03, 0, COL.pathD, { n: 10 });
    }, mat));
    const og = (() => { const s = new Soup(); s.sph(0.09, 0, 0, 0, COL.orange, { w: 6, h: 4 }); s.box(0.04, 0.02, 0.02, 0, 0.09, 0, COL.leaf); return s.build(); })();
    for (let k = 0; k < 13; k++) {
      const a = (k / 13) * TAU, r = k % 2 ? 0.5 : 0.38, y = 1.0 + (k % 3) * 0.2;
      const m = new THREE.Mesh(og, mat); m.castShadow = true;
      m.position.set(Math.cos(a) * r, y, Math.sin(a) * r + 0.12);
      this.tree.add(m); this.oranges.push(m);
    }
    this.root.add(this.tree);
  }

  /** 剩幾顆橘子就顯示幾顆；被撞時搖晃 */
  update(oranges: number, dt: number) {
    this.oranges.forEach((m, i) => { m.visible = i < oranges; });
    this.treeShake = Math.max(0, this.treeShake - dt * 3);
    const k = this.treeShake;
    this.tree.rotation.z = Math.sin(performance.now() / 40) * 0.08 * k;
    this.tree.rotation.x = Math.cos(performance.now() / 55) * 0.05 * k;
  }

  nearestSlot(p: THREE.Vector3, maxD = 0.8) {
    let best = -1, bd = maxD;
    this.slots.forEach((s, i) => { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < bd) { bd = d; best = i; } });
    return best;
  }
}
