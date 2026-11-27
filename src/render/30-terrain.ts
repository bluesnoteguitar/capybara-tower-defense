// 30 地形：依 data/map.json 生成 3D 戰場（草地台座、石板路、塔位、裝飾、橘子樹）
import * as THREE from 'three';
import { COL, TAU, makeRng, mixC, hex, RGB, clamp, fbm2 } from './00-util';
import { makeMat, Soup } from './10-gfx';
import type { Fx } from './40-fx';

/** 邏輯座標（像素，720×960）→ 世界座標：80 像素 = 1 單位，畫面中心為原點 */
export const PX = 80;
export const toWorld = (x: number, y: number, out = new THREE.Vector3()) => out.set((x - 360) / PX, 0, (y - 480) / PX);
export const FIELD_W = 720 / PX, FIELD_H = 960 / PX;

/** 地區外觀（Cinderwatch 29-biome 的做法）：每張地圖換一種 */
export interface Biome { sky: number; grass: RGB; grassD: RGB; grassL: RGB; dirt: RGB; flowers: number; puddles: number; bushes: number; weather: string[] }
export const BIOMES: Biome[] = [
  { sky: 0xcdeeff, grass: COL.grass, grassD: COL.grassD, grassL: COL.grassL, dirt: hex(0xb49c6c), flowers: 1, puddles: 0, bushes: 1, weather: ['pollen', 'pollen', 'drizzle'] },             // 寧靜草地
  { sky: 0xd8ead2, grass: hex(0x8fa35a), grassD: hex(0x6b7d40), grassL: hex(0xa9b874), dirt: hex(0x8f7650), flowers: 0.4, puddles: 9, bushes: 0.7, weather: ['leaves', 'drizzle', 'rain'] }, // 泥濘荒野
  { sky: 0xeadfca, grass: hex(0x7d8848), grassD: hex(0x5f6a34), grassL: hex(0x98a05e), dirt: hex(0x705a3c), flowers: 0.15, puddles: 20, bushes: 0.4, weather: ['rain', 'drizzle', 'storm'] }, // 泥潭狂歡
];

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const smooth01 = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
interface Piece { mesh: THREE.Mesh; cx: number; cz: number; delay: number; spin: THREE.Vector3; dusted: boolean; kind: 'chunk' | 'struct' }
const COLS = 4, ROWS = 5;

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
  pieces: Piece[] = [];
  biome: Biome;
  private chunkW: number; private chunkD: number; private hw: number; private hh: number;

  constructor(map: any, public level = 0, seed = 3) {
    const rng = makeRng(seed + level * 101), mat = makeMat();
    const B = this.biome = BIOMES[Math.min(level, BIOMES.length - 1)];
    const pts = (map.path as number[][]).map(([x, y]) => toWorld(x, y));
    this.slots = (map.slots as number[][]).map(([x, y]) => toWorld(x, y));
    const hw = this.hw = FIELD_W / 2 + 0.35, hh = this.hh = FIELD_H / 2 + 0.35;
    this.chunkW = (hw * 2) / COLS; this.chunkD = (hh * 2) / ROWS;

    // 戰場切成 4×5 塊，每塊是一個獨立網格：碎裂時一塊一塊掉落
    const soups: Soup[] = [];
    // 地面高度與顏色都用「世界座標」的雜訊算：相鄰兩塊在共用邊上算出同樣的值，接縫看不出來
    // 高低起伏：遠離小路的地方長出丘陵；小路壓平並略低；塔位是平頂小土丘；橘子樹周圍壓平
    const tw = toWorld(map.tree.x, map.tree.y);
    const raw = (x: number, z: number) => {
      const hill = fbm2(x * 0.3 + 5, z * 0.3 + 1, 3);
      return Math.max(0, hill - 0.38) * 1.9 + (fbm2(x * 0.55 + 3, z * 0.55 + 9) - 0.5) * 0.08;
    };
    const slotH = this.slots.map(p => Math.max(0.16, Math.min(0.85, raw(p.x, p.z))));
    const groundH = this.heightAt = (x: number, z: number) => {
      const k = smooth01((distToPath(x, z, pts) - 0.48) / 1.0);
      let h = raw(x, z) * k - 0.04 * (1 - k);
      this.slots.forEach((p, i) => { const w = smooth01((0.66 - Math.hypot(p.x - x, p.z - z)) / 0.2); if (w > 0) h += (slotH[i] - h) * w; });
      const wt = smooth01((0.95 - Math.hypot(tw.x - x, tw.z + 0.15 - z)) / 0.35);
      if (wt > 0) h += (0.02 - h) * wt;
      return h;
    };
    this.slotTop = slotH.map(h => h + 0.12);
    const groundC = (x: number, z: number): RGB => {
      const n = fbm2(x * 0.42, z * 0.42, 5), m = fbm2(x * 1.7, z * 1.7, 11);
      const c = n < 0.45 ? mixC(B.grassD, B.grass, n / 0.45) : mixC(B.grass, B.grassL, (n - 0.45) / 0.55);
      const g = mixC(c, B.grassD, m < 0.3 ? 0.25 : 0);
      // 小路：草地慢慢過渡成泥土，邊緣用雜訊打散，不畫出清楚的邊線
      const e = distToPath(x, z, pts) + (fbm2(x * 1.6, z * 1.6, 21) - 0.5) * 0.36;
      // 踩出來的泥土小徑：中間較窄、顏色偏草地、一段一段被草蓋住，邊緣不規則
      const worn = 0.62 + 0.38 * smooth01((fbm2(x * 0.9, z * 0.9, 41) - 0.32) / 0.4);
      const pm = (1 - smooth01((e - 0.2) / 0.36)) * worn;
      if (pm <= 0) return g;
      const dirt = mixC(mixC(B.dirt, B.grassD, 0.25), B.grassD, fbm2(x * 2.4, z * 2.4, 31) * 0.45);
      return mixC(g, dirt, pm * 0.86);
    };
    const CELL = 0.3;
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
      const S = new Soup(), cw = this.chunkW, cd = this.chunkD;
      const x0 = -hw + i * cw, z0 = -hh + j * cd, nx = Math.ceil(cw / CELL), nz = Math.ceil(cd / CELL);
      const cx = x0 + cw / 2, cz = z0 + cd / 2;
      const pos: number[] = [], col: number[] = [];
      for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) {
        const xa = x0 + (a / nx) * cw, xb = x0 + ((a + 1) / nx) * cw, za = z0 + (b / nz) * cd, zb = z0 + ((b + 1) / nz) * cd;
        const q = [[xa, za], [xb, za], [xb, zb], [xa, zb]].map(([x, z]) => [x - cx, groundH(x, z), z - cz]);
        // 對角線方向依格子交錯，讓平面著色的低多邊形更自然
        const tris = (a + b) % 2 ? [[0, 2, 1], [0, 3, 2]] : [[0, 3, 1], [1, 3, 2]];
        for (const t of tris) {
          const mx = (q[t[0]][0] + q[t[1]][0] + q[t[2]][0]) / 3 + cx, mz = (q[t[0]][2] + q[t[1]][2] + q[t[2]][2]) / 3 + cz;
          const c = groundC(mx, mz);
          for (const v of t) { pos.push(...q[v]); col.push(...c); }
        }
      }
      // 台座外緣：從地面邊緣往下補一道土牆，起伏的地面才不會懸空
      const wall = (xa: number, za: number, xb: number, zb: number) => {
        const ha = groundH(xa, za), hb = groundH(xb, zb), A = [xa - cx, ha, za - cz], Bv = [xb - cx, hb, zb - cz], C = [xb - cx, -0.6, zb - cz], D = [xa - cx, -0.6, za - cz];
        const c = mixC(COL.pathD, COL.mudL, 0.3);
        for (const t of [[A, D, C], [A, C, Bv], [A, C, D], [A, Bv, C]]) for (const v of t) { pos.push(...v); col.push(...c); }
      };
      const seg = 0.3;
      if (i === 0) for (let z = z0; z < z0 + cd - 1e-6; z += seg) wall(x0, z, x0, Math.min(z0 + cd, z + seg));
      if (i === COLS - 1) for (let z = z0; z < z0 + cd - 1e-6; z += seg) wall(x0 + cw, z, x0 + cw, Math.min(z0 + cd, z + seg));
      if (j === 0) for (let x = x0; x < x0 + cw - 1e-6; x += seg) wall(x, z0, Math.min(x0 + cw, x + seg), z0);
      if (j === ROWS - 1) for (let x = x0; x < x0 + cw - 1e-6; x += seg) wall(x, z0 + cd, Math.min(x0 + cw, x + seg), z0 + cd);
      S.raw(new Float32Array(pos), new Float32Array(col));
      // 土層側面：跟地塊同寬，相鄰兩塊的側面貼齊，台座外緣看不出縫
      S.box(cw, 0.9, cd, 0, -0.62, 0, COL.pathD, { jit: 0 }); // 頂面在 -0.17，比最低的路面（-0.04）還低，不會穿出地面
      S.box(cw * 0.86, 0.5, cd * 0.86, 0, -1.2, 0, COL.stoneD, { jit: 0.08 });
      S.cone(Math.min(cw, cd) * 0.32, 0.9, 0, -1.85, 0, COL.stoneD, { n: 5, r: [Math.PI, 0, 0], jit: 0.1 });
      soups.push(S);
    }
    const idx = (x: number, z: number) => clamp(Math.floor((z + hh) / this.chunkD), 0, ROWS - 1) * COLS + clamp(Math.floor((x + hw) / this.chunkW), 0, COLS - 1);
    const center = (k: number) => [-hw + ((k % COLS) + 0.5) * this.chunkW, -hh + (Math.floor(k / COLS) + 0.5) * this.chunkD];
    /** 把東西放到它所在的那一塊（座標轉成那塊的區域座標） */
    const put = (x: number, z: number) => { const k = idx(x, z), [cx, cz] = center(k); return { S: soups[k], x: x - cx, z: z - cz, h: groundH(x, z) }; };

    // 石板小路
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], len = a.distanceTo(b), n = Math.max(1, Math.round(len / 0.36));
      const ang = Math.atan2(b.x - a.x, b.z - a.z);
      for (let k = 0; k <= n; k++) {
        const t = k / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        if (z < -hh) continue;
        const q = put(x, z);
        // 零星踏腳石與小石子（不再鋪滿木板石板）
        if (rng() < 0.16) q.S.cyl(rng.range(0.1, 0.17), rng.range(0.12, 0.19), 0.04, q.x + rng.range(-0.22, 0.22), 0.0 + q.h, q.z + rng.range(-0.12, 0.12), mixC(COL.stone, B.dirt, rng.range(0.2, 0.5)), { n: 6, s: [1, 1, rng.range(0.6, 1)], jit: 0.08 });
        for (const side of [-1, 1]) if (rng() < 0.3) {
          const ox = Math.cos(ang) * 0.42 * side, oz = -Math.sin(ang) * 0.42 * side, r = put(x + ox, z + oz);
          r.S.sph(rng.range(0.035, 0.07), r.x, 0.02 + r.h, r.z, mixC(COL.stone, B.dirt, 0.3), { s: [1.3, 0.6, 1], w: 5, h: 3, jit: 0.1 });
        }
      }
    }
    // 塔位
    for (const p of this.slots) {
      const q = put(p.x, p.z);
      q.S.cyl(0.48, 0.52, 0.1, q.x, 0.06 + q.h, q.z, COL.stone, { n: 12, jit: 0.06 });
      q.S.cyl(0.38, 0.38, 0.02, q.x, 0.115 + q.h, q.z, mixC(COL.stone, COL.white, 0.25), { n: 12, jit: 0.04 });
    }
    // 裝飾（依地區調整花、泥坑、草叢的量）
    const free = (x: number, z: number, r: number) => distToPath(x, z, pts) > 0.55 + r && this.slots.every(p => Math.hypot(p.x - x, p.z - z) > 0.65 + r);
    for (let i = 0; i < 160; i++) {
      const x = rng.range(-hw + 0.2, hw - 0.2), z = rng.range(-hh + 0.2, hh - 0.2);
      if (!free(x, z, 0)) continue;
      const q = put(x, z);
      if (i % 3 === 0 && rng() < B.flowers) { q.S.sph(0.055, q.x, 0.07 + q.h, q.z, rng() < 0.5 ? COL.flowerP : COL.flowerY, { w: 5, h: 3 }); q.S.cyl(0.012, 0.012, 0.07, q.x, 0.03 + q.h, q.z, COL.leaf, { n: 4 }); }
      else q.S.cone(0.045, rng.range(0.1, 0.2), q.x, 0.05 + q.h, q.z, rng() < 0.5 ? B.grassD : B.grassL, { n: 4 });
    }
    for (let i = 0; i < B.puddles; i++) {
      const x = rng.range(-hw + 0.4, hw - 0.4), z = rng.range(-hh + 0.4, hh - 0.4);
      if (!free(x, z, 0.25)) continue;
      const q = put(x, z), r = rng.range(0.22, 0.42);
      q.S.cyl(r, r, 0.03, q.x, 0.03 + q.h, q.z, COL.mud, { n: 9, s: [1, 1, rng.range(0.6, 1)], jit: 0.08 });
      q.S.cyl(r * 0.6, r * 0.6, 0.03, q.x + 0.04, 0.04 + q.h, q.z, COL.mudL, { n: 8, jit: 0.06 });
    }
    for (let i = 0; i < 26 * B.bushes; i++) {
      const x = rng() < 0.5 ? rng.range(-hw + 0.3, -hw + 0.9) : rng.range(hw - 0.9, hw - 0.3);
      const z = rng.range(-hh + 0.5, hh - 0.5);
      if (!free(x, z, 0.3)) continue;
      for (let k = 0; k < 3; k++) { const q = put(x, z); q.S.sph(rng.range(0.18, 0.3), q.x + rng.range(-0.2, 0.2), rng.range(0.15, 0.26) + q.h, q.z + rng.range(-0.2, 0.2), k % 2 ? COL.leafL : COL.leaf, { w: 7, h: 5, jit: 0.08 }); }
    }
    for (let i = 0; i < 18; i++) {
      const x = rng.range(-hw + 0.3, hw - 0.3), z = rng.range(-hh + 0.3, hh - 0.3);
      if (!free(x, z, 0.1)) continue;
      const q = put(x, z);
      q.S.sph(rng.range(0.08, 0.17), q.x, 0.05 + q.h, q.z, COL.stone, { s: [1.3, 0.6, 1], w: 6, h: 4, jit: 0.1 });
    }
    soups.forEach((S, k) => {
      const m = new THREE.Mesh(S.build(), mat); m.castShadow = true; m.receiveShadow = true;
      const [cx, cz] = center(k); m.position.set(cx, 0, cz); this.root.add(m);
      const r = Math.floor(k / COLS), c = k % COLS;
      this.pieces.push({ mesh: m, cx, cz, delay: 0, spin: new THREE.Vector3(rng.range(-1.5, 1.5), rng.range(-1, 1), rng.range(-1.5, 1.5)), dusted: false, kind: 'chunk' });
      (this.pieces[this.pieces.length - 1] as any).sweep = (r + c) / (ROWS + COLS - 2);
    });

    // 橘子樹：13 顆橘子＝生命值（結構物：重組時從天上落下）
    const t = toWorld(map.tree.x, map.tree.y);
    this.tree.position.set(t.x, groundH(t.x, t.z + 0.15), t.z + 0.15);
    const trunk = new THREE.Mesh((() => { const S = new Soup();
      S.cyl(0.13, 0.19, 0.9, 0, 0.45, 0, COL.woodD, { n: 7 });
      for (let k = 0; k < 6; k++) S.sph(rng.range(0.38, 0.5), rng.range(-0.35, 0.35), rng.range(1.05, 1.4), rng.range(-0.3, 0.3), k % 2 ? COL.leaf : COL.leafL, { w: 8, h: 6, jit: 0.08 });
      S.cyl(0.5, 0.6, 0.06, 0, 0.03, 0, COL.pathD, { n: 10 });
      return S.build(); })(), mat);
    trunk.castShadow = true; trunk.receiveShadow = true;
    this.tree.add(trunk);
    const og = (() => { const S = new Soup(); S.sph(0.09, 0, 0, 0, COL.orange, { w: 6, h: 4 }); S.box(0.04, 0.02, 0.02, 0, 0.09, 0, COL.leaf); return S.build(); })();
    for (let k = 0; k < 13; k++) {
      const a = (k / 13) * TAU, r = k % 2 ? 0.5 : 0.38, y = 1.0 + (k % 3) * 0.2;
      const m = new THREE.Mesh(og, mat); m.castShadow = true;
      m.position.set(Math.cos(a) * r, y, Math.sin(a) * r + 0.12);
      this.tree.add(m); this.oranges.push(m);
    }
    this.root.add(this.tree);
    this.treeHome = this.tree.position.clone();
  }
  private treeHome: THREE.Vector3;
  /** 地面高度（世界座標） */
  heightAt: (x: number, z: number) => number = () => 0;
  /** 每個塔位石台頂面的高度 */
  slotTop: number[] = [];

  /** 剩幾顆橘子就顯示幾顆；被撞時搖晃 */
  update(oranges: number, dt: number) {
    this.oranges.forEach((m, i) => { m.visible = i < oranges; });
    this.treeShake = Math.max(0, this.treeShake - dt * 3);
    const k = this.treeShake;
    this.tree.rotation.z = Math.sin(performance.now() / 40) * 0.08 * k;
    this.tree.rotation.x = Math.cos(performance.now() / 55) * 0.05 * k;
  }

  /** 碎裂：每塊依「左上→右下」順序加亂數延遲往下掉、翻滾；回傳這一幀新掉落的塊數（給畫面震動） */
  crumble(t: number, fx: Fx): number {
    let started = 0;
    for (const p of this.pieces) {
      if (!p.delay) p.delay = 0.15 + Math.random() * 0.55 + (p as any).sweep * 1.0;
      const u = t - p.delay;
      if (u < 0) { const j = clamp(t * 2, 0, 1) * 0.03; p.mesh.position.set(p.cx + (Math.random() - 0.5) * j, 0, p.cz + (Math.random() - 0.5) * j); continue; }
      if (!p.dusted) { p.dusted = true; started++; this.dust(fx, p.cx, p.cz, 8); }
      p.mesh.position.set(p.cx, -9 * u * u - 1.2 * u, p.cz);
      p.mesh.rotation.set(p.spin.x * u * 0.5, p.spin.y * u * 0.25, p.spin.z * u * 0.5);
      p.mesh.visible = p.mesh.position.y > -14;
    }
    // 橘子樹跟著它腳下那一塊一起掉
    const base = this.pieces.reduce((a, b) => Math.hypot(b.cx - this.treeHome.x, b.cz - this.treeHome.z) < Math.hypot(a.cx - this.treeHome.x, a.cz - this.treeHome.z) ? b : a);
    this.tree.position.set(this.treeHome.x, this.treeHome.y + base.mesh.position.y, this.treeHome.z);
    this.tree.rotation.copy(base.mesh.rotation);
    return started;
  }

  /** 重組：每塊從下方升起定位，最後橘子樹從天而降；回傳這一幀落定的結構數 */
  rise(t: number, fx: Fx): number {
    let landed = 0;
    for (const p of this.pieces) {
      if (!p.delay) p.delay = (p as any).sweep * 1.3 + Math.random() * 0.25;
      const u = clamp((t - p.delay) / 1.1, 0, 1);
      p.mesh.visible = t >= p.delay;
      const k = 1 - easeOut(u);
      p.mesh.position.set(p.cx, -14 * k, p.cz);
      p.mesh.rotation.set(p.spin.x * k * 0.7, p.spin.y * k * 0.5, p.spin.z * k * 0.7);
      if (u >= 1 && !p.dusted) { p.dusted = true; this.dust(fx, p.cx, p.cz, 4); }
    }
    const tu = clamp((t - 2.2) / 0.55, 0, 1);
    this.tree.visible = t >= 2.2;
    this.tree.position.set(this.treeHome.x, this.treeHome.y + 10 * (1 - tu * tu), this.treeHome.z);
    this.tree.rotation.set(0, 0, 0);
    if (tu >= 1 && !(this.tree as any).landed) { (this.tree as any).landed = true; landed++; this.dust(fx, this.treeHome.x, this.treeHome.z, 18); }
    return landed;
  }

  /** 重組開始前：全部藏起來 */
  hideAll() { for (const p of this.pieces) { p.mesh.visible = false; p.delay = 0; p.dusted = false; } this.tree.visible = false; }
  settle() {
    for (const p of this.pieces) { p.mesh.visible = true; p.mesh.position.set(p.cx, 0, p.cz); p.mesh.rotation.set(0, 0, 0); }
    this.tree.visible = true; this.tree.position.copy(this.treeHome); this.tree.rotation.set(0, 0, 0);
  }

  /** 碎裂時把塔黏到它腳下那一塊，跟著一起掉 */
  adopt(obj: THREE.Object3D) {
    let best = this.pieces[0], bd = 1e9;
    for (const p of this.pieces) { const d = Math.hypot(p.cx - obj.position.x, p.cz - obj.position.z); if (d < bd) { bd = d; best = p; } }
    best.mesh.attach(obj);
  }

  private dust(fx: Fx, x: number, z: number, n: number) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * TAU, r = Math.random() * 1.1;
      fx.spawn({ x: x + Math.cos(a) * r, y: 0.1, z: z + Math.sin(a) * r, vx: Math.cos(a) * 1.2, vy: 0.6 + Math.random() * 1.4, vz: Math.sin(a) * 1.2, c: mixC(COL.path, COL.white, 0.45), size: 0.08 + Math.random() * 0.06, life: 0.9, g: -1.5, drag: 1.6 });
    }
  }

  nearestSlot(p: THREE.Vector3, maxD = 0.8) {
    let best = -1, bd = maxD;
    this.slots.forEach((s, i) => { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < bd) { bd = d; best = i; } });
    return best;
  }
}
