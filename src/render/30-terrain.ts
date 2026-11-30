// 30 地形：依 data/map.json 生成 3D 戰場（草地台座、石板路、塔位、裝飾、橘子樹）
import * as THREE from 'three';
import { COL, TAU, makeRng, mixC, hex, RGB, clamp, fbm2 } from './00-util';
import { makeMat, Soup } from './10-gfx';
import type { Fx } from './40-fx';

/** 邏輯座標（像素，720×960）→ 世界座標：80 像素 = 1 單位，畫面中心為原點 */
export const PX = 80;
export const toWorld = (x: number, y: number, out = new THREE.Vector3()) => out.set((x - 360) / PX, 0, (y - 480) / PX);
export const FIELD_W = 720 / PX, FIELD_H = 960 / PX;

/** 地區外觀（Cinderwatch 29-biome 的做法）：每張地圖換一種，五張輪替 */
export interface Biome {
  key: 'ash' | 'frost' | 'fen' | 'lava' | 'dusk'; name: string;
  /** 背景色、壞天氣時的背景色 */ sky: number; skyGloom: number;
  /** 半球光（天空色、地面色、強度）、主光（顏色、強度）、火光強度倍率、整體曝光 */
  hemi: [number, number, number]; moon: [number, number]; fire: number; expo: number;
  grass: RGB; grassD: RGB; grassL: RGB; dirt: RGB;
  /** 台座側面土層、底部岩石 */ wall: RGB; rock: RGB; stone: RGB;
  /** 小花（比例、兩種顏色）、灌木（數量比例、兩種顏色） */ flowers: number; flowerA: RGB; flowerB: RGB; bushes: number; bushA: RGB; bushB: RGB;
  /** 水窪數量與顏色；glow＝自發光（熔岩） */ puddles: number; pool: RGB; poolL: RGB; poolGlow: boolean;
  /** 火盆數量 */ braziers: number;
  /** 白天（早晨／正午）：暗角與冷暖色偏減弱、火光變淡 */ day: boolean;
  weather: string[];
}
const H = hex;
// 順序＝關卡順序（data/levels.json 的 names／bosses 要一致）：熔岩傷痕是唯一的暗地圖，作為最終魔王關
export const BIOMES: Biome[] = [
  { key: 'ash', name: '灰燼山道', sky: 0xd9cbbd, skyGloom: 0xb5aaa0, hemi: [0xf4e8dc, 0x6e5e50, 1.4], moon: [0xffe0bc, 2.35], fire: 0.35, expo: 0.9, day: true, // 清晨：火山灰微微飄落的暖色晨光
    grass: H(0x9a917f), grassD: H(0x7a7262), grassL: H(0xb4ab96), dirt: H(0x86725f), wall: H(0x6a594b), rock: H(0x5a5a62), stone: H(0xb0a48f),
    flowers: 0.12, flowerA: H(0xff7a3a), flowerB: H(0xb7a98f), bushes: 0.45, bushA: H(0x3d3a34), bushB: H(0x55504a),
    puddles: 6, pool: H(0x2b2a2e), poolL: H(0x3a3a40), poolGlow: false, braziers: 4, weather: ['ashfall', 'embers', 'ashfall'] },
  { key: 'frost', name: '霜落雪原', sky: 0xbcd4ea, skyGloom: 0x9aa8b8, hemi: [0xdbe9ff, 0x8a96a8, 1.35], moon: [0xffe8cc, 2.3], fire: 0.3, expo: 0.88, day: true, // 早晨：低角度暖陽照在雪上
    grass: H(0xc9d4e0), grassD: H(0x9aa8ba), grassL: H(0xe4ecf4), dirt: H(0x7a808c), wall: H(0x5d6678), rock: H(0x454e60), stone: H(0x9aa7b8),
    flowers: 0.05, flowerA: H(0xbfe3ff), flowerB: H(0xffffff), bushes: 0.6, bushA: H(0x2c4a46), bushB: H(0x3d5e58),
    puddles: 9, pool: H(0x7fa7c8), poolL: H(0xb8d6ee), poolGlow: false, braziers: 4, weather: ['snow', 'snow', 'blizzard'] },
  { key: 'fen', name: '沼澤', sky: 0xb4ccb8, skyGloom: 0x8a9a8c, hemi: [0xe4f2dc, 0x4a5a3a, 1.45], moon: [0xfff0d0, 2.2], fire: 0.3, expo: 0.95, day: true, // 晨霧：柔和的早晨陽光
    grass: H(0x5f7a42), grassD: H(0x4a6236), grassL: H(0x7c9450), dirt: H(0x4a4430), wall: H(0x33301f), rock: H(0x2c3226), stone: H(0x5c6858),
    flowers: 0.25, flowerA: H(0xc8f07a), flowerB: H(0x9a7ad0), bushes: 0.9, bushA: H(0x2a4620), bushB: H(0x3c5a2a),
    puddles: 18, pool: H(0x1f3322), poolL: H(0x34502e), poolGlow: false, braziers: 3, weather: ['fog', 'fireflies', 'drizzle'] },
  { key: 'dusk', name: '烈日沙漠', sky: 0xa9d2ee, skyGloom: 0xc4b294, hemi: [0xd8ecff, 0x9a7a54, 1.4], moon: [0xfff4e0, 2.7], fire: 0.25, expo: 0.85, day: true, // 正午烈日
    grass: H(0xd6b886), grassD: H(0xb8966a), grassL: H(0xe8d0a4), dirt: H(0xa8825a), wall: H(0x8a5a38), rock: H(0x6a4430), stone: H(0xc49a6e),
    flowers: 0.08, flowerA: H(0xff6a8a), flowerB: H(0xffe0a0), bushes: 0.35, bushA: H(0x6a7a3a), bushB: H(0x88904a),
    puddles: 2, pool: H(0x3a7a8a), poolL: H(0x70b0b8), poolGlow: false, braziers: 3, weather: ['dust', 'dust', 'sandstorm'] },
  { key: 'lava', name: '熔岩傷痕', sky: 0x1c0d0a, skyGloom: 0x241412, hemi: [0x9a7068, 0x3a2018, 1.2], moon: [0xffc0a0, 1.25], fire: 1.3, expo: 1.15, day: false,
    grass: H(0x524440), grassD: H(0x3a302c), grassL: H(0x6a5850), dirt: H(0x4a3028), wall: H(0x2c1e1a), rock: H(0x221816), stone: H(0x5a4a44),
    flowers: 0.1, flowerA: H(0xff5a1e), flowerB: H(0xffb03a), bushes: 0.2, bushA: H(0x2a2220), bushB: H(0x3a2a24),
    puddles: 14, pool: H(0xff5a14), poolL: H(0xffc040), poolGlow: true, braziers: 10, weather: ['lavaburst', 'embers', 'ashrain'] },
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
  /** 火光位置（世界座標）：火盆＋橘子樹的燈籠，主程式在這裡放點光源 */
  fires: THREE.Vector3[] = [];
  private chunkW: number; private chunkD: number; private hw: number; private hh: number;

  constructor(map: any, public level = 0, seed = 3) {
    const rng = makeRng(seed + level * 101), mat = makeMat();
    const B = this.biome = BIOMES[level % BIOMES.length];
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
        const c = B.wall;
        for (const t of [[A, D, C], [A, C, Bv], [A, C, D], [A, Bv, C]]) for (const v of t) { pos.push(...v); col.push(...c); }
      };
      const seg = 0.3;
      if (i === 0) for (let z = z0; z < z0 + cd - 1e-6; z += seg) wall(x0, z, x0, Math.min(z0 + cd, z + seg));
      if (i === COLS - 1) for (let z = z0; z < z0 + cd - 1e-6; z += seg) wall(x0 + cw, z, x0 + cw, Math.min(z0 + cd, z + seg));
      if (j === 0) for (let x = x0; x < x0 + cw - 1e-6; x += seg) wall(x, z0, Math.min(x0 + cw, x + seg), z0);
      if (j === ROWS - 1) for (let x = x0; x < x0 + cw - 1e-6; x += seg) wall(x, z0 + cd, Math.min(x0 + cw, x + seg), z0 + cd);
      S.raw(new Float32Array(pos), new Float32Array(col));
      // 土層側面：跟地塊同寬，相鄰兩塊的側面貼齊，台座外緣看不出縫
      S.box(cw, 0.9, cd, 0, -0.62, 0, B.wall, { jit: 0 }); // 頂面在 -0.17，比最低的路面（-0.04）還低，不會穿出地面
      S.box(cw * 0.86, 0.5, cd * 0.86, 0, -1.2, 0, B.rock, { jit: 0.08 });
      S.cone(Math.min(cw, cd) * 0.32, 0.9, 0, -1.85, 0, B.rock, { n: 5, r: [Math.PI, 0, 0], jit: 0.1 });
      soups.push(S);
    }
    // 自發光的部分（火焰、熔岩）另外一組網格，用不受光的材質，跟著所在地塊一起掉落
    const glows = soups.map(() => new Soup());
    const idx = (x: number, z: number) => clamp(Math.floor((z + hh) / this.chunkD), 0, ROWS - 1) * COLS + clamp(Math.floor((x + hw) / this.chunkW), 0, COLS - 1);
    const center = (k: number) => [-hw + ((k % COLS) + 0.5) * this.chunkW, -hh + (Math.floor(k / COLS) + 0.5) * this.chunkD];
    /** 把東西放到它所在的那一塊（座標轉成那塊的區域座標） */
    const put = (x: number, z: number) => { const k = idx(x, z), [cx, cz] = center(k); return { S: soups[k], G: glows[k], x: x - cx, z: z - cz, h: groundH(x, z) }; };

    // 石板小路
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], len = a.distanceTo(b), n = Math.max(1, Math.round(len / 0.36));
      const ang = Math.atan2(b.x - a.x, b.z - a.z);
      for (let k = 0; k <= n; k++) {
        const t = k / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        if (z < -hh) continue;
        const q = put(x, z);
        // 零星踏腳石與小石子（不再鋪滿木板石板）
        if (rng() < 0.16) q.S.cyl(rng.range(0.1, 0.17), rng.range(0.12, 0.19), 0.04, q.x + rng.range(-0.22, 0.22), 0.0 + q.h, q.z + rng.range(-0.12, 0.12), mixC(B.stone, B.dirt, rng.range(0.2, 0.5)), { n: 6, s: [1, 1, rng.range(0.6, 1)], jit: 0.08 });
        for (const side of [-1, 1]) if (rng() < 0.3) {
          const ox = Math.cos(ang) * 0.42 * side, oz = -Math.sin(ang) * 0.42 * side, r = put(x + ox, z + oz);
          r.S.sph(rng.range(0.035, 0.07), r.x, 0.02 + r.h, r.z, mixC(B.stone, B.dirt, 0.3), { s: [1.3, 0.6, 1], w: 5, h: 3, jit: 0.1 });
        }
      }
    }
    // 塔位
    for (const p of this.slots) {
      const q = put(p.x, p.z);
      q.S.cyl(0.48, 0.52, 0.1, q.x, 0.06 + q.h, q.z, B.stone, { n: 12, jit: 0.06 });
      q.S.cyl(0.38, 0.38, 0.02, q.x, 0.115 + q.h, q.z, mixC(B.stone, COL.white, 0.25), { n: 12, jit: 0.04 });
    }
    // 裝飾（依地區調整花、泥坑、草叢的量）
    const free = (x: number, z: number, r: number) =>
      distToPath(x, z, pts) > 0.55 + r &&
      this.slots.every(p => Math.hypot(p.x - x, p.z - z) > 0.65 + r) &&
      Math.hypot(tw.x - x, tw.z + 0.15 - z) > 0.85 + r;
    for (let i = 0; i < 160; i++) {
      const x = rng.range(-hw + 0.2, hw - 0.2), z = rng.range(-hh + 0.2, hh - 0.2);
      if (!free(x, z, 0)) continue;
      const q = put(x, z);
      if (i % 3 === 0 && rng() < B.flowers) { q.S.sph(0.055, q.x, 0.07 + q.h, q.z, rng() < 0.5 ? B.flowerA : B.flowerB, { w: 5, h: 3 }); q.S.cyl(0.012, 0.012, 0.07, q.x, 0.03 + q.h, q.z, B.grassD, { n: 4 }); }
      else q.S.cone(0.045, rng.range(0.1, 0.2), q.x, 0.05 + q.h, q.z, rng() < 0.5 ? B.grassD : B.grassL, { n: 4 });
    }
    for (let i = 0; i < B.puddles; i++) {
      const x = rng.range(-hw + 0.4, hw - 0.4), z = rng.range(-hh + 0.4, hh - 0.4);
      if (!free(x, z, 0.25)) continue;
      const q = put(x, z), r = rng.range(0.22, 0.42);
      const P = B.poolGlow ? q.G : q.S; // 熔岩池自發光
      if (B.poolGlow) q.S.cyl(r * 1.15, r * 1.2, 0.03, q.x, 0.02 + q.h, q.z, B.rock, { n: 9, jit: 0.1 });
      if (B.key === 'frost') q.S.cyl(r * 1.18, r * 1.22, 0.025, q.x, 0.02 + q.h, q.z, COL.white, { n: 9, s: [1, 1, rng.range(0.65, 1)], jit: 0.06 });
      P.cyl(r, r, 0.03, q.x, 0.03 + q.h, q.z, B.pool, { n: 9, s: [1, 1, rng.range(0.6, 1)], jit: 0.08 });
      P.cyl(r * 0.6, r * 0.6, 0.03, q.x + 0.04, 0.04 + q.h, q.z, B.poolL, { n: 8, jit: 0.06 });
      if (B.key === 'fen') {
        for (let k = 0; k < 2; k++) q.S.cyl(0.07, 0.07, 0.015, q.x + rng.range(-r * 0.45, r * 0.45), 0.055 + q.h, q.z + rng.range(-r * 0.35, r * 0.35), B.grassL, { n: 6 });
      }
    }
    for (let i = 0; i < 26 * B.bushes; i++) {
      const x = rng() < 0.5 ? rng.range(-hw + 0.3, -hw + 0.9) : rng.range(hw - 0.9, hw - 0.3);
      const z = rng.range(-hh + 0.5, hh - 0.5);
      if (!free(x, z, 0.3)) continue;
      for (let k = 0; k < 3; k++) { const q = put(x, z); q.S.sph(rng.range(0.18, 0.3), q.x + rng.range(-0.2, 0.2), rng.range(0.15, 0.26) + q.h, q.z + rng.range(-0.2, 0.2), k % 2 ? B.bushB : B.bushA, { w: 7, h: 5, jit: 0.08 }); }
    }
    for (let i = 0; i < 18; i++) {
      const x = rng.range(-hw + 0.3, hw - 0.3), z = rng.range(-hh + 0.3, hh - 0.3);
      if (!free(x, z, 0.1)) continue;
      const q = put(x, z);
      q.S.sph(rng.range(0.08, 0.17), q.x, 0.05 + q.h, q.z, B.stone, { s: [1.3, 0.6, 1], w: 6, h: 4, jit: 0.1 });
    }
    // 五張戰場的招牌場景物件（用 put() 放進地塊，碎裂時一起掉落）
    const placedProps: { x: number; z: number; r: number }[] = [];
    const pickSpot = (r: number, edge = false) => {
      for (let t = 0; t < 50; t++) {
        const x = edge
          ? (rng() < 0.5 ? rng.range(-hw + 0.35, -hw + 1.15) : rng.range(hw - 1.15, hw - 0.35))
          : rng.range(-hw + 0.4, hw - 0.4);
        const z = rng.range(-hh + 0.4, hh - 0.4);
        if (!free(x, z, r)) continue;
        if (r >= 0.25 && (distToPath(x, z, pts) < 0.78 + r || this.slots.some(s => Math.hypot(s.x - x, s.z - z) < 0.8 + r))) continue;
        if (placedProps.some(p => Math.hypot(p.x - x, p.z - z) < p.r + r + 0.25)) continue;
        placedProps.push({ x, z, r });
        return put(x, z);
      }
      return null;
    };
    if (B.key === 'ash') {
      // 焦黑枯樹
      for (let i = 0; i < 5; i++) {
        const q = pickSpot(0.28, true); if (!q) continue;
        const h = rng.range(0.85, 1.25), c = H(0x282321);
        q.S.cyl(0.06, 0.12, h, q.x, h / 2 + q.h, q.z, c, { n: 6, jit: 0.06 });
        for (let b = 0; b < 3; b++) {
          const a = (b / 3) * TAU + rng() * 0.6;
          q.S.cyl(0.025, 0.05, 0.45, q.x + Math.cos(a) * 0.16, h * 0.78 + q.h, q.z + Math.sin(a) * 0.16, c, { n: 5, r: [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9] });
        }
      }
      // 蓋著灰的大石
      for (let i = 0; i < 5; i++) {
        const q = pickSpot(0.32); if (!q) continue;
        const s = rng.range(0.24, 0.34);
        q.S.sph(s, q.x, s * 0.45 + q.h, q.z, B.rock, { s: [1.2, 0.85, 1], w: 6, h: 4, jit: 0.12 });
        q.S.sph(s * 0.72, q.x, s * 0.72 + q.h, q.z, B.grassL, { s: [1.1, 0.35, 0.95], w: 6, h: 3, jit: 0.08 });
      }
      // 倒塌石牆殘骸
      for (let i = 0; i < 3; i++) {
        const q = pickSpot(0.35); if (!q) continue;
        const ry = rng.range(0, TAU);
        q.S.box(0.55, 0.34, 0.16, q.x, 0.16 + q.h, q.z, B.stone, { r: [0.1, ry, 0.12], jit: 0.08 });
        q.S.box(0.22, 0.16, 0.16, q.x + 0.25, 0.08 + q.h, q.z + 0.18, B.rock, { r: [0.3, ry + 0.5, 0.2], jit: 0.06 });
      }
    } else if (B.key === 'frost') {
      // 積雪松樹
      for (let i = 0; i < 6; i++) {
        const q = pickSpot(0.3, true); if (!q) continue;
        q.S.cyl(0.06, 0.08, 0.38, q.x, 0.19 + q.h, q.z, COL.woodD, { n: 6 });
        for (let k = 0; k < 3; k++) {
          const r = 0.34 - k * 0.07, y = 0.45 + k * 0.24 + q.h;
          q.S.cone(r, 0.36, q.x, y, q.z, B.bushA, { n: 7 });
          q.S.cone(r * 0.78, 0.2, q.x, y + 0.1, q.z, COL.white, { n: 7 });
        }
      }
      // 冰晶
      for (let i = 0; i < 5; i++) {
        const q = pickSpot(0.24); if (!q) continue;
        for (let k = 0; k < 3; k++) {
          const ox = rng.range(-0.1, 0.1), oz = rng.range(-0.1, 0.1), ch = rng.range(0.32, 0.58);
          q.G.cone(rng.range(0.06, 0.1), ch, q.x + ox, ch * 0.45 + q.h, q.z + oz, k % 2 ? H(0x88dcff) : H(0xc8f2ff), { n: 5, r: [rng.range(-0.25, 0.25), 0, rng.range(-0.25, 0.25)] });
        }
      }
    } else if (B.key === 'fen') {
      // 垂柳
      for (let i = 0; i < 4; i++) {
        const q = pickSpot(0.36, true); if (!q) continue;
        q.S.cyl(0.08, 0.12, 0.78, q.x, 0.39 + q.h, q.z, COL.woodD, { n: 6, r: [0.1, 0, 0.08] });
        q.S.sph(0.42, q.x + 0.04, 0.88 + q.h, q.z, B.bushA, { s: [1.15, 0.75, 1.15], w: 7, h: 5, jit: 0.08 });
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * TAU;
          q.S.cyl(0.03, 0.015, 0.48, q.x + Math.cos(a) * 0.34, 0.62 + q.h, q.z + Math.sin(a) * 0.34, B.grassL, { n: 4 });
        }
      }
      // 蘆葦叢
      for (let i = 0; i < 7; i++) {
        const q = pickSpot(0.18); if (!q) continue;
        for (let k = 0; k < 5; k++) {
          const ox = rng.range(-0.12, 0.12), oz = rng.range(-0.12, 0.12), rh = rng.range(0.35, 0.55);
          q.S.cyl(0.014, 0.018, rh, q.x + ox, rh / 2 + q.h, q.z + oz, B.grass, { n: 4, r: [rng.range(-0.12, 0.12), 0, rng.range(-0.12, 0.12)] });
          q.S.cyl(0.03, 0.03, 0.1, q.x + ox, rh + q.h, q.z + oz, COL.mud, { n: 5 });
        }
      }
      // 發光小蘑菇
      for (let i = 0; i < 7; i++) {
        const q = pickSpot(0.15); if (!q) continue;
        for (let k = 0; k < 3; k++) {
          const ox = rng.range(-0.1, 0.1), oz = rng.range(-0.1, 0.1), mh = rng.range(0.08, 0.14);
          q.S.cyl(0.018, 0.022, mh, q.x + ox, mh / 2 + q.h, q.z + oz, COL.white, { n: 5 });
          q.G.cone(rng.range(0.055, 0.08), 0.05, q.x + ox, mh + 0.02 + q.h, q.z + oz, k % 2 ? H(0x7affc8) : H(0xb8ff6a), { n: 6 });
        }
      }
    } else if (B.key === 'lava') {
      // 黑曜石尖刺
      for (let i = 0; i < 6; i++) {
        const q = pickSpot(0.28); if (!q) continue;
        for (let k = 0; k < 3; k++) {
          const sh = rng.range(0.35, 0.7);
          q.S.cone(rng.range(0.08, 0.14), sh, q.x + rng.range(-0.12, 0.12), sh * 0.45 + q.h, q.z + rng.range(-0.12, 0.12), H(0x1e1624), { n: 5, r: [rng.range(-0.3, 0.3), 0, rng.range(-0.3, 0.3)] });
        }
      }
      // 地面發光裂縫
      for (let i = 0; i < 6; i++) {
        const q = pickSpot(0.32); if (!q) continue;
        const ry = rng.range(0, TAU);
        q.G.box(0.65, 0.03, 0.07, q.x, 0.025 + q.h, q.z, H(0xff5a14), { r: [0, ry, 0] });
        q.G.box(0.38, 0.035, 0.04, q.x + 0.1, 0.03 + q.h, q.z + 0.08, H(0xffc040), { r: [0, ry + 0.6, 0] });
      }
      // 冒煙的噴氣孔
      for (let i = 0; i < 4; i++) {
        const q = pickSpot(0.28); if (!q) continue;
        q.S.cyl(0.14, 0.28, 0.24, q.x, 0.12 + q.h, q.z, B.rock, { n: 8, jit: 0.08 });
        q.G.cyl(0.09, 0.09, 0.03, q.x, 0.24 + q.h, q.z, H(0xff6a1a), { n: 7 });
        for (let s = 0; s < 3; s++) q.S.sph(0.07 + s * 0.025, q.x + s * 0.04, 0.38 + s * 0.18 + q.h, q.z, H(0x7a7270), { w: 5, h: 4 });
      }
    } else if (B.key === 'dusk') {
      // 仙人掌
      for (let i = 0; i < 6; i++) {
        const q = pickSpot(0.24); if (!q) continue;
        const ch = rng.range(0.52, 0.78), cg = H(0x4f8a48);
        q.S.cyl(0.07, 0.08, ch, q.x, ch / 2 + q.h, q.z, cg, { n: 7 });
        q.S.box(0.22, 0.08, 0.08, q.x + 0.11, ch * 0.55 + q.h, q.z, cg);
        q.S.cyl(0.045, 0.05, 0.24, q.x + 0.2, ch * 0.55 + 0.12 + q.h, q.z, cg, { n: 6 });
        if (i % 2 === 0) {
          q.S.box(0.18, 0.07, 0.07, q.x - 0.1, ch * 0.42 + q.h, q.z, cg);
          q.S.cyl(0.04, 0.045, 0.2, q.x - 0.18, ch * 0.42 + 0.1 + q.h, q.z, cg, { n: 6 });
        }
      }
      // 砂岩拱門／方山
      const arch = pickSpot(0.45, true);
      if (arch) {
        const sc = H(0xb86f44);
        arch.S.box(0.18, 0.65, 0.2, arch.x - 0.26, 0.32 + arch.h, arch.z, sc, { jit: 0.06 });
        arch.S.box(0.18, 0.65, 0.2, arch.x + 0.26, 0.32 + arch.h, arch.z, sc, { jit: 0.06 });
        arch.S.box(0.74, 0.16, 0.22, arch.x, 0.68 + arch.h, arch.z, B.wall, { jit: 0.06 });
      }
      for (let i = 0; i < 3; i++) {
        const q = pickSpot(0.38, true); if (!q) continue;
        q.S.cyl(0.3, 0.42, 0.42, q.x, 0.21 + q.h, q.z, H(0xb86f44), { n: 6, jit: 0.06 });
        q.S.cyl(0.24, 0.28, 0.16, q.x, 0.5 + q.h, q.z, B.wall, { n: 6, jit: 0.04 });
      }
      // 沙丘紋路
      for (let i = 0; i < 8; i++) {
        const q = pickSpot(0.28); if (!q) continue;
        q.S.sph(0.22, q.x, 0.03 + q.h, q.z, B.grassL, { s: [2.2, 0.22, 0.7], w: 6, h: 3 });
      }
    }
    const treeW = toWorld(map.tree.x, map.tree.y);
    // ── 讀取規則層（layout.ts）產生的河道與交叉橋樑資料 ──
    let flowExit: { x: number; z: number } | null = null;
    let flowPts: { x: number; z: number }[] = [];
    let bridgeInfo: { x: number; z: number; tx: number; tz: number; y: number } | null = null;
    if (Array.isArray(map.stream) && map.stream.length >= 2) {
      flowPts = (map.stream as number[][]).map(([x, y]) => {
        const w = toWorld(x, y);
        return { x: w.x, z: w.z };
      });
      flowExit = flowPts[flowPts.length - 1];
      if (map.cross) {
        const cw = toWorld(map.cross.x, map.cross.y);
        bridgeInfo = {
          x: cw.x,
          z: cw.z,
          tx: Math.cos(map.cross.angle),
          tz: Math.sin(map.cross.angle),
          y: groundH(cw.x, cw.z),
        };
      }
    }

    // ── 五張地圖專屬源頭（取代起點池子） ──
    if (flowPts.length >= 2) {
      const sp = flowPts[0], np = flowPts[1], pq = put(sp.x, sp.z);
      const dirA = Math.atan2(np.x - sp.x, np.z - sp.z);
      this.sourceTip.set(sp.x, pq.h + (B.key === 'lava' ? 1.45 : 0.35), sp.z);
      this.sourceBiome = B.key;
      if (B.key === 'lava') {
        // 小火山口（高約塔的 1.5 倍 ≈ 1.45），朝出口方向留缺口
        const R = 0.72, topR = 0.34, Hgt = 1.42;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          let da = a - dirA; da = Math.atan2(Math.sin(da), Math.cos(da));
          if (Math.abs(da) < 0.48) continue; // 火山口缺口
          const rx = pq.x + Math.sin(a) * 0.34, rz = pq.z + Math.cos(a) * 0.34;
          pq.S.cyl(topR * 0.62, R * 0.62, Hgt, rx, Hgt * 0.48 + pq.h, rz, COL.magmaRock, { n: 5, jit: 0.08 });
          if (i % 2 === 0) pq.G.box(0.06, 0.42, 0.14, rx, Hgt * 0.55 + pq.h, rz, H(0xff5722), { r: [0, a, 0.2] });
        }
        pq.S.cyl(0.55, 0.85, 0.42, pq.x, 0.21 + pq.h, pq.z, COL.magmaRock, { n: 8, jit: 0.06 });
      } else if (B.key === 'ash') {
        // 冒煙的小裂口（地面裂縫發暗紅光）
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU + 0.4;
          pq.S.cone(0.18, 0.38, pq.x + Math.sin(a) * 0.32, 0.16 + pq.h, pq.z + Math.cos(a) * 0.32, B.rock, { n: 5, jit: 0.06 });
        }
        pq.G.cyl(0.28, 0.34, 0.05, pq.x, 0.02 + pq.h, pq.z, H(0x9a2816), { n: 7 });
        pq.G.box(0.08, 0.04, 0.55, pq.x, 0.03 + pq.h, pq.z, H(0xff5722), { r: [0, dirA, 0] });
      } else if (B.key === 'frost') {
        // 冰洞口的融雪泉
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          let da = a - dirA; da = Math.atan2(Math.sin(da), Math.cos(da));
          if (Math.abs(da) < 0.62) continue;
          pq.S.cone(0.24, 0.68, pq.x + Math.sin(a) * 0.36, 0.32 + pq.h, pq.z + Math.cos(a) * 0.36, B.wall, { n: 5, jit: 0.05 });
          pq.S.cone(0.14, 0.28, pq.x + Math.sin(a) * 0.36, 0.62 + pq.h, pq.z + Math.cos(a) * 0.36, COL.white, { n: 5 });
        }
        pq.S.sph(0.32, pq.x - Math.sin(dirA) * 0.22, 0.58 + pq.h, pq.z - Math.cos(dirA) * 0.22, COL.white, { s: [1.3, 0.55, 1.3], w: 6, h: 4 });
        pq.S.cyl(0.36, 0.4, 0.05, pq.x, 0.02 + pq.h, pq.z, COL.frostIce, { n: 9 });
      } else if (B.key === 'fen') {
        // 長苔蘚的泉眼
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          pq.S.sph(0.18, pq.x + Math.sin(a) * 0.36, 0.08 + pq.h, pq.z + Math.cos(a) * 0.36, i % 2 ? B.grassD : B.stone, { s: [1.2, 0.65, 1.2], w: 6, h: 4 });
        }
        pq.S.cyl(0.36, 0.4, 0.05, pq.x, 0.02 + pq.h, pq.z, H(0x4b6a38), { n: 9 });
      } else {
        // 烈日沙漠：綠洲泉池＋周圍 2–3 棵棕櫚樹
        pq.S.cyl(0.46, 0.5, 0.05, pq.x, 0.02 + pq.h, pq.z, H(0x3a8ca0), { n: 10 });
        for (let i = 0; i < 3; i++) {
          const a = dirA + 1.4 + i * 1.65;
          const tx = pq.x + Math.sin(a) * 0.58, tz = pq.z + Math.cos(a) * 0.58;
          pq.S.cyl(0.04, 0.065, 0.68, tx, 0.34 + pq.h, tz, COL.woodD, { n: 5, r: [Math.cos(a) * 0.14, 0, -Math.sin(a) * 0.14] });
          for (let f = 0; f < 4; f++) {
            const fa = (f / 4) * TAU + i;
            pq.S.box(0.3, 0.03, 0.09, tx + Math.cos(fa) * 0.16, 0.68 + pq.h, tz + Math.sin(fa) * 0.16, f % 2 ? COL.leafL : COL.leaf, { r: [0, -fa, -0.35] });
          }
        }
      }
    }

    // ── 橋樑（橫越小路交會處，依生物群落造型，無縫接小路） ──
    if (bridgeInfo) {
      const bi = bridgeInfo;
      this.bridgeData = { x: bi.x, z: bi.z, tx: bi.tx, tz: bi.tz, baseY: bi.y, halfLen: 0.72, halfW: 0.38, rise: 0.14 };
      const bq = put(bi.x, bi.z), ang = Math.atan2(bi.tx, bi.tz);
      const putDeck = (S: Soup, lw: number, lh: number, ld: number, u: number, dy: number, v: number, c: RGB, rx = 0) => {
        const wx = bq.x + bi.tx * u - bi.tz * v, wz = bq.z + bi.tz * u + bi.tx * v;
        S.box(lw, lh, ld, wx, bq.h + dy, wz, c, { r: [rx, ang, 0] });
      };
      const deckCol = B.key === 'lava' ? COL.magmaRock : B.key === 'ash' ? H(0x282321) : B.key === 'frost' ? COL.woodD : B.key === 'fen' ? COL.woodL : B.wall;
      const railCol = B.key === 'lava' ? B.rock : B.key === 'ash' ? B.rock : B.key === 'frost' ? COL.white : B.key === 'fen' ? B.bushA : B.dirt;
      for (let k = -3; k <= 3; k++) {
        const u = k * 0.21;
        const arch = Math.cos((u / 0.72) * (Math.PI / 2)) * 0.14;
        const slope = -Math.sin((u / 0.72) * (Math.PI / 2)) * 0.25;
        putDeck(bq.S, 0.76, 0.08, 0.23, u, arch - 0.02, 0, deckCol, slope);
        if (B.key === 'lava' && Math.abs(k) <= 1) putDeck(bq.G, 0.68, 0.03, 0.21, u, arch - 0.06, 0, H(0xff5722), slope);
        for (const s of [-1, 1]) {
          putDeck(bq.S, 0.08, 0.18, 0.22, u, arch + 0.09, s * 0.36, railCol, slope);
          if (B.key === 'frost' && Math.abs(k) <= 1) putDeck(bq.S, 0.04, 0.16, 0.04, u, arch - 0.1, s * 0.39, COL.frostIce);
        }
      }
      for (const u of [-0.66, 0.66]) for (const s of [-1, 1]) {
        putDeck(bq.S, 0.1, 0.3, 0.1, u, 0.12, s * 0.36, COL.woodD);
      }
    }

    // ── 地圖邊緣低多邊形山巒／峭壁（依地圖種子決定，高度由外往內遞減，不遮塔位與小路） ──
    const pathClear = (x: number, z: number, minPath = 0.72, minSlot = 0.7) =>
      distToPath(x, z, pts) >= minPath &&
      !this.slots.some(s => Math.hypot(s.x - x, s.z - z) < minSlot) &&
      Math.hypot(x - treeW.x, z - treeW.z) >= 0.95;
    const addMtn = (x: number, z: number, tall: number, rad: number) => {
      if (!pathClear(x, z, 0.85, 0.78)) return;
      if (flowExit && Math.hypot(x - flowExit.x, z - flowExit.z) < 0.85) return;
      const q = put(x, z), h = tall, r = rad;
      if (B.key === 'ash') {
        q.S.cone(r, h, q.x, h * 0.45 + q.h, q.z, B.rock, { n: 6, jit: 0.08 });
        q.S.cone(r * 0.56, h * 0.38, q.x, h * 0.78 + q.h, q.z, H(0x8a8680), { n: 6, jit: 0.04 });
      } else if (B.key === 'frost') {
        q.S.cone(r, h, q.x, h * 0.45 + q.h, q.z, B.wall, { n: 6, jit: 0.08 });
        q.S.cone(r * 0.6, h * 0.42, q.x, h * 0.76 + q.h, q.z, COL.white, { n: 6, jit: 0.03 });
        if (rng() < 0.6) q.S.cone(r * 0.24, h * 0.48, q.x + r * 0.45, h * 0.24 + q.h, q.z, COL.frostIce, { n: 5 });
      } else if (B.key === 'fen') {
        q.S.sph(r * 0.9, q.x, h * 0.22 + q.h, q.z, B.grassD, { s: [1.1, h / Math.max(0.25, r * 1.4), 1.1], w: 7, h: 5, jit: 0.06 });
        if (rng() < 0.55) {
          q.S.cyl(0.05, 0.08, h * 0.8, q.x, h * 0.5 + q.h, q.z, COL.woodD, { n: 5 });
          q.S.sph(r * 0.55, q.x, h * 0.92 + q.h, q.z, B.bushA, { s: [1.2, 0.75, 1.2], w: 6, h: 4 });
        }
      } else if (B.key === 'lava') {
        q.S.cyl(r * 0.45, r, h, q.x, h * 0.46 + q.h, q.z, COL.magmaRock, { n: 6, jit: 0.1 });
        if (rng() < 0.7) q.G.box(0.06, h * 0.55, r * 0.55, q.x, h * 0.4 + q.h, q.z, H(0xff5a14), { r: [0, rng() * TAU, 0.15] });
      } else {
        q.S.cyl(r * 0.68, r, h, q.x, h * 0.46 + q.h, q.z, B.wall, { n: 7, jit: 0.06 });
        q.S.cyl(r * 0.72, r * 0.72, 0.08, q.x, h * 0.92 + q.h, q.z, B.dirt, { n: 7 });
        if (rng() < 0.5) q.S.sph(r * 0.75, q.x - r * 0.3, h * 0.18 + q.h, q.z, B.grassL, { s: [1.5, 0.35, 0.9], w: 6, h: 4 });
      }
    };
    const stepE = 0.68;
    // 後側（-X, -Z）較高、前側（+X, +Z）較矮，避免遮擋鏡頭
    for (let z = -hh + 0.35; z <= hh - 0.35; z += stepE) {
      addMtn(-hw + 0.18 + rng.range(0, 0.15), z + rng.range(-0.14, 0.14), rng.range(0.85, 1.55), rng.range(0.38, 0.56));
      addMtn(-hw + 0.62 + rng.range(0, 0.18), z + rng.range(-0.15, 0.15), rng.range(0.28, 0.52), rng.range(0.24, 0.34));
      addMtn(hw - 0.16 - rng.range(0, 0.12), z + rng.range(-0.14, 0.14), rng.range(0.28, 0.56), rng.range(0.28, 0.42));
    }
    for (let x = -hw + 0.55; x <= hw - 0.55; x += stepE) {
      addMtn(x + rng.range(-0.14, 0.14), -hh + 0.18 + rng.range(0, 0.15), rng.range(0.85, 1.55), rng.range(0.38, 0.56));
      addMtn(x + rng.range(-0.15, 0.15), -hh + 0.62 + rng.range(0, 0.18), rng.range(0.28, 0.52), rng.range(0.24, 0.34));
      addMtn(x + rng.range(-0.14, 0.14), hh - 0.16 - rng.range(0, 0.12), rng.range(0.28, 0.54), rng.range(0.28, 0.42));
    }

    // 火盆：沿著小路兩旁與塔位附近均勻分布，避開塔位、小路、橘子樹與遮擋物（位置由地圖種子決定）
    const minFireDist = B.braziers > 6 ? 1.65 : 2.4;
    let placed = 0;
    for (let tries = 0; tries < 400 && placed < B.braziers; tries++) {
      let x = 0, z = 0;
      if (tries % 3 === 2 && this.slots.length > 0) {
        const sl = this.slots[Math.floor(rng() * this.slots.length)];
        const ang = rng() * TAU, dist = rng.range(0.72, 1.08);
        x = sl.x + Math.cos(ang) * dist; z = sl.z + Math.sin(ang) * dist;
      } else {
        const pi = Math.floor(rng.range(1, pts.length - 1)), a = pts[pi], b = pts[pi + 1] ?? a, t = rng();
        const ang = Math.atan2(b.x - a.x, b.z - a.z), side = rng() < 0.5 ? -1 : 1;
        x = a.x + (b.x - a.x) * t + Math.cos(ang) * 0.78 * side; z = a.z + (b.z - a.z) * t - Math.sin(ang) * 0.78 * side;
      }
      if (Math.abs(x) > hw - 0.42 || Math.abs(z) > hh - 0.42 || !free(x, z, 0.12)) continue;
      if (Math.hypot(x - treeW.x, z - treeW.z) < 1.25) continue;
      if (placedProps.some(p => Math.hypot(p.x - x, p.z - z) < p.r + 0.35)) continue;
      if (this.fires.some(f => Math.hypot(f.x - x, f.z - z) < minFireDist)) continue;
      const q = put(x, z);
      q.S.cyl(0.05, 0.07, 0.42, q.x, 0.21 + q.h, q.z, COL.woodD, { n: 6 });
      q.S.cyl(0.17, 0.09, 0.12, q.x, 0.47 + q.h, q.z, B.rock, { n: 8, jit: 0.04 });
      for (let k = 0; k < 3; k++) q.S.box(0.05, 0.14, 0.05, q.x + Math.cos(k * 2.1) * 0.08, 0.06 + q.h, q.z + Math.sin(k * 2.1) * 0.08, COL.woodD, { r: [Math.cos(k * 2.1) * 0.5, 0, Math.sin(k * 2.1) * 0.5] });
      q.G.cone(0.12, 0.26, q.x, 0.62 + q.h, q.z, H(0xff8a2a), { n: 6 });
      q.G.cone(0.07, 0.18, q.x, 0.62 + q.h, q.z, H(0xffe08a), { n: 5 });
      this.fires.push(new THREE.Vector3(x, 0.85 + q.h, z));
      placed++;
    }
    // ── 橘子樹邊界守護據點：半圓矮石牆／木柵欄（開口朝小路，懸崖側不加牆） ──
    {
      const prevPt = pts[Math.max(0, pts.length - 2)] ?? treeW;
      const inA = Math.atan2(prevPt.z - treeW.z, prevPt.x - treeW.x);
      const useStone = B.key === 'ash' || B.key === 'lava';
      const posts = 8;
      for (let k = 0; k < posts; k++) {
        // 涵蓋左右兩翼：相對於小路來向 +-35° ~ +-110°，留出小路開口與背後懸崖
        const side = k < posts / 2 ? 1 : -1;
        const idxInSide = k % (posts / 2);
        const da = side * (0.62 + (idxInSide / (posts / 2 - 1)) * 1.25);
        const a = inA + da;
        const r = 0.58;
        const wx = treeW.x + Math.cos(a) * r, wz = treeW.z + Math.sin(a) * r;
        if (Math.abs(wx) > hw - 0.12 || Math.abs(wz) > hh - 0.12) continue;
        const q = put(wx, wz);
        if (useStone) {
          q.S.box(0.24, 0.28, 0.14, q.x, 0.14 + q.h, q.z, B.stone, { r: [0, -a + Math.PI / 2, 0], jit: 0.05 });
          q.S.box(0.26, 0.06, 0.16, q.x, 0.29 + q.h, q.z, B.rock, { r: [0, -a + Math.PI / 2, 0], jit: 0.03 });
        } else {
          q.S.cyl(0.045, 0.055, 0.34, q.x, 0.17 + q.h, q.z, COL.woodD, { n: 5 });
          if (idxInSide < posts / 2 - 1) {
            const nextDa = side * (0.62 + ((idxInSide + 1) / (posts / 2 - 1)) * 1.25);
            const na = inA + nextDa;
            const mx = (wx + treeW.x + Math.cos(na) * r) * 0.5, mz = (wz + treeW.z + Math.sin(na) * r) * 0.5;
            const mq = put(mx, mz);
            mq.S.box(0.24, 0.045, 0.04, mq.x, 0.22 + mq.h, mq.z, COL.wood, { r: [0, -((a + na) * 0.5) + Math.PI / 2, 0] });
          }
        }
      }
    }

    // ── 沿路引導裝飾（每段放小石頭/矮樹叢/木樁/路燈；轉彎外側放大石塊；避開塔位、河道與橋） ──
    {
      const flowVecs = flowPts.map(p => new THREE.Vector3(p.x, 0, p.z));
      const streamClear = (x: number, z: number, minD = 0.44) =>
        flowVecs.length < 2 || distToPath(x, z, flowVecs) > minD;
      const roadPropClear = (x: number, z: number) =>
        Math.abs(x) < hw - 0.25 && Math.abs(z) < hh - 0.25 &&
        this.slots.every(s => Math.hypot(s.x - x, s.z - z) > 0.62) &&
        Math.hypot(x - treeW.x, z - treeW.z) > 0.85 &&
        streamClear(x, z, 0.44) &&
        (!bridgeInfo || Math.hypot(x - bridgeInfo.x, z - bridgeInfo.z) > 0.72);

      let acc = 0;
      for (let i = 1; i < pts.length - 2; i++) {
        const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
        if (p1.x < -hw + 0.2 || p1.z < -hh + 0.2) continue;
        const dx1 = p1.x - p0.x, dz1 = p1.z - p0.z;
        const l1 = Math.hypot(dx1, dz1) || 1;
        acc += l1;
        const dx2 = p2.x - p1.x, dz2 = p2.z - p1.z;
        const l2 = Math.hypot(dx2, dz2) || 1;
        const cross = (dx1 * dz2 - dz1 * dx2) / (l1 * l2);
        const nx = -dz1 / l1, nz = dx1 / l1;

        // 轉彎外側放較大引導石塊
        if (Math.abs(cross) > 0.26 && acc > 0.45) {
          const outSide = cross > 0 ? 1 : -1;
          const off = rng.range(0.42, 0.56);
          const ox = p1.x + nx * off * outSide, oz = p1.z + nz * off * outSide;
          if (roadPropClear(ox, oz) && distToPath(ox, oz, pts) > 0.34) {
            const q = put(ox, oz), r = rng.range(0.14, 0.2);
            q.S.sph(r, q.x, r * 0.42 + q.h, q.z, mixC(B.stone, B.rock, 0.35), { s: [1.3, 0.65, 1.1], w: 6, h: 4, jit: 0.12 });
            if (rng() < 0.55) q.S.sph(r * 0.62, q.x + 0.12, r * 0.28 + q.h, q.z - 0.08, B.rock, { s: [1.2, 0.6, 1], w: 5, h: 3, jit: 0.1 });
            acc = 0;
            continue;
          }
        }

        if (acc < 0.72) continue;
        acc = 0;
        const side = rng() < 0.5 ? -1 : 1;
        const off = rng.range(0.38, 0.58);
        const px = p1.x + nx * off * side, pz = p1.z + nz * off * side;
        if (!roadPropClear(px, pz) || distToPath(px, pz, pts) < 0.32) continue;
        const q = put(px, pz);
        const kind = rng();
        if (kind < 0.38) {
          // 小石頭組合
          const r = rng.range(0.07, 0.12);
          q.S.sph(r, q.x, r * 0.45 + q.h, q.z, B.stone, { s: [1.25, 0.65, 1], w: 5, h: 3, jit: 0.12 });
        } else if (kind < 0.72) {
          // 矮樹叢／風格植物
          const col = rng() < 0.5 ? B.bushA : B.bushB;
          q.S.sph(rng.range(0.11, 0.17), q.x, 0.09 + q.h, q.z, col, { s: [1.15, 0.75, 1.15], w: 6, h: 4, jit: 0.08 });
        } else if (kind < 0.88) {
          // 木樁／石柱
          q.S.cyl(0.032, 0.04, 0.24, q.x, 0.12 + q.h, q.z, B.key === 'ash' || B.key === 'lava' ? B.rock : COL.woodD, { n: 5 });
        } else {
          // 路燈小樁
          q.S.cyl(0.025, 0.035, 0.32, q.x, 0.16 + q.h, q.z, COL.woodD, { n: 5 });
          q.G.box(0.07, 0.08, 0.07, q.x, 0.34 + q.h, q.z, B.key === 'frost' ? H(0x88dcff) : H(0xffb858));
        }
      }
    }

    soups.forEach((S, k) => {
      const m = new THREE.Mesh(S.build(), mat); m.castShadow = true; m.receiveShadow = true;
      const [cx, cz] = center(k); m.position.set(cx, 0, cz); this.root.add(m);
      if (glows[k].count) m.add(new THREE.Mesh(glows[k].build(), Terrain.glowMat));
      const r = Math.floor(k / COLS), c = k % COLS;
      this.pieces.push({ mesh: m, cx, cz, delay: 0, spin: new THREE.Vector3(rng.range(-1.5, 1.5), rng.range(-1, 1), rng.range(-1.5, 1.5)), dusted: false, kind: 'chunk' });
      (this.pieces[this.pieces.length - 1] as any).sweep = (r + c) / (ROWS + COLS - 2);
    });

    // 流出邊界的水道／岩漿＋側面長瀑布（至少板塊厚度 3 倍、往下漸層淡出、熔岩發光與硬殼紋理）
    if (flowPts.length >= 2 && flowExit) {
      if (B.key === 'lava') {
        const sp = flowPts[0], sk = idx(sp.x, sp.z), [scx, scz] = center(sk), sh = groundH(sp.x, sp.z);
        const cm = new THREE.Mesh(
          (() => { const s = new Soup(); s.cyl(0.32, 0.28, 0.08, 0, 0, 0, H(0xff8a2a), { n: 8 }); return s.build(); })(),
          new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
        );
        cm.position.set(sp.x - scx, sh + 1.08, sp.z - scz);
        this.pieces[sk].mesh.add(cm);
        this.craterPool = cm;
        this.craterBaseY = sh + 1.08;
      }
      const ek = idx(flowExit.x, flowExit.z);
      const [ecx, ecz] = center(ek);
      const wHalf = B.key === 'ash' ? 0.16 : B.key === 'lava' ? 0.26 : 0.18;
      const glowFlow = B.key === 'lava' || B.key === 'ash';
      const colA: RGB = glowFlow ? [1, 1, 1] : B.key === 'frost' ? COL.frostIce : B.key === 'fen' ? H(0x4b6a38) : H(0x469eb4);
      const colB: RGB = glowFlow ? [1, 0.92, 0.8] : B.key === 'frost' ? COL.white : B.key === 'fen' ? H(0x6e8c4a) : H(0x88d4e4);
      const last = flowPts[flowPts.length - 1], prev = flowPts[flowPts.length - 2];
      const dx = last.x - prev.x, dz = last.z - prev.z, dl = Math.hypot(dx, dz) || 1;
      const nx = dx / dl, nz = dz / dl;
      const dropX = last.x + nx * 0.08, dropZ = last.z + nz * 0.08;
      const hEdge = groundH(last.x, last.z);
      const spine: { x: number; y: number; z: number }[] = flowPts.map((p, i) => {
        const underBridge = bridgeInfo && Math.hypot(p.x - bridgeInfo.x, p.z - bridgeInfo.z) < 0.45 ? -0.045 : 0;
        const craterY = B.key === 'lava' && i === 0 ? 1.02 : B.key === 'lava' && i === 1 ? 0.36 : 0;
        return { x: p.x, y: groundH(p.x, p.z) + 0.035 + underBridge + craterY, z: p.z };
      });
      // 瀑布：延伸至板塊底部以下（總落差 ~3.8，超過板塊厚度 3 倍），並逐段漸層淡出
      spine.push({ x: dropX, y: hEdge + 0.01, z: dropZ });
      spine.push({ x: dropX + nx * 0.04, y: -0.9, z: dropZ + nz * 0.04 });
      spine.push({ x: dropX + nx * 0.06, y: -2.0, z: dropZ + nz * 0.06 });
      spine.push({ x: dropX + nx * 0.07, y: -3.0, z: dropZ + nz * 0.07 });
      spine.push({ x: dropX + nx * 0.08, y: -3.85, z: dropZ + nz * 0.08 });
      const pos: number[] = [], col: number[] = [], uvs: number[] = [];
      let vAcc = 0;
      const sideV = (i: number) => {
        const a = spine[Math.max(0, i - 1)], b = spine[Math.min(spine.length - 1, i + 1)];
        const tx = b.x - a.x, tz = b.z - a.z, tl = Math.hypot(tx, tz) || 1;
        return [-tz / tl * wHalf, tx / tl * wHalf];
      };
      for (let i = 0; i < spine.length - 1; i++) {
        const a = spine[i], b = spine[i + 1];
        const segLen = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        // 轉彎處稍慢：依相鄰段夾角微增 UV 密度
        let bendMul = 1.3;
        if (i > 0 && i < flowPts.length - 1) {
          const p0 = spine[i - 1], ax0 = a.x - p0.x, az0 = a.z - p0.z, bx0 = b.x - a.x, bz0 = b.z - a.z;
          const dot = (ax0 * bx0 + az0 * bz0) / ((Math.hypot(ax0, az0) || 1) * (Math.hypot(bx0, bz0) || 1));
          bendMul = 1.25 + (1 - clamp(dot, 0, 1)) * 0.9;
        }
        const v0 = vAcc, v1 = vAcc + segLen * bendMul; vAcc = v1;
        const [ax, az] = sideV(i), [bx, bz] = sideV(i + 1);
        const p0 = [a.x - ax - ecx, a.y, a.z - az - ecz], p1 = [a.x + ax - ecx, a.y, a.z + az - ecz];
        const p2 = [b.x - bx - ecx, b.y, b.z - bz - ecz], p3 = [b.x + bx - ecx, b.y, b.z + bz - ecz];
        const c0 = i >= flowPts.length - 1 ? colB : colA;
        const c1 = i >= flowPts.length - 2 ? colB : colA;
        const a0 = a.y >= -0.8 ? 1 : clamp(1 - (-0.8 - a.y) / 3.05, 0, 1);
        const a1 = b.y >= -0.8 ? 1 : clamp(1 - (-0.8 - b.y) / 3.05, 0, 1);
        for (const [pt, uv, cc, al] of [
          [p0, [0, v0], c0, a0], [p2, [0, v1], c1, a1], [p1, [1, v0], c0, a0],
          [p1, [1, v0], c0, a0], [p2, [0, v1], c1, a1], [p3, [1, v1], c1, a1],
        ] as [number[], number[], RGB, number][]) {
          pos.push(...pt); uvs.push(...uv); col.push(cc[0], cc[1], cc[2], al);
        }
      }
      const fg = new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      fg.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
      fg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      fg.computeVertexNormals();
      const tex = glowFlow ? Terrain.lavaTex() : Terrain.flowTex();
      const fm = glowFlow
        ? new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, side: THREE.DoubleSide, toneMapped: false })
        : new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, transparent: true, roughness: 0.25, metalness: 0.05, side: THREE.DoubleSide });
      this.pieces[ek].mesh.add(new THREE.Mesh(fg, fm));
      // 熔岩／灰燼瀑布側面發光光暈（additive，不新增 PointLight）
      if (glowFlow) {
        const glowSp = new THREE.Sprite(new THREE.SpriteMaterial({ map: Terrain.glowSpriteTex(), color: B.key === 'lava' ? 0xff6d22 : 0xc63818, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.65 }));
        glowSp.position.set(dropX - ecx, -0.75, dropZ - ecz);
        glowSp.scale.set(1.7, 2.3, 1);
        this.pieces[ek].mesh.add(glowSp);
      }
      this.waterfallTop.set(dropX, hEdge + 0.02, dropZ);
      this.waterfallTip.set(dropX + nx * 0.06, -2.3, dropZ + nz * 0.06);
      this.waterfallBiome = B.key;
      this.hasWaterfall = true;
    }

    // 橘子樹：13 顆橘子＝生命值（結構物：重組時從天上落下）
    const t = toWorld(map.tree.x, map.tree.y);
    this.tree.position.set(t.x, groundH(t.x, t.z), t.z);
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
    // 橘子樹旁的燈籠（樹也是火光來源）
    const lan = new THREE.Mesh((() => { const S = new Soup(); S.cyl(0.03, 0.03, 0.7, 0.42, 0.35, -0.1, COL.woodD, { n: 5 }); S.box(0.3, 0.03, 0.03, 0.3, 0.7, -0.1, COL.woodD); return S.build(); })(), mat);
    const flame = new THREE.Mesh((() => { const S = new Soup(); S.box(0.13, 0.17, 0.13, 0.2, 0.6, -0.1, H(0xffb050)); S.box(0.15, 0.03, 0.15, 0.2, 0.7, -0.1, H(0x7a3a1a)); return S.build(); })(), Terrain.glowMat);
    this.tree.add(lan, flame);
    this.root.add(this.tree);
    this.treeHome = this.tree.position.clone();
    this.fires.push(this.treeHome.clone().add(new THREE.Vector3(0.2, 0.75, -0.1)));
  }
  private treeHome: THREE.Vector3;
  private waterfallTop = new THREE.Vector3();
  private waterfallTip = new THREE.Vector3();
  private waterfallBiome: Biome['key'] = 'ash';
  private sourceTip = new THREE.Vector3();
  private sourceBiome: Biome['key'] = 'ash';
  private craterPool: THREE.Mesh | null = null;
  private craterBaseY = 0;
  private bridgeData: { x: number; z: number; tx: number; tz: number; baseY: number; halfLen: number; halfW: number; rise: number } | null = null;
  private hasWaterfall = false;
  private flowActive = true;
  private static flowTexCache: THREE.CanvasTexture | null = null;
  private static lavaTexCache: THREE.CanvasTexture | null = null;
  private static glowSpriteTexCache: THREE.CanvasTexture | null = null;
  private static flowTex(): THREE.CanvasTexture {
    if (Terrain.flowTexCache) return Terrain.flowTexCache;
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 18; i++) g.fillRect((i * 19) % 58, (i * 23) % 56, 6, 12);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return (Terrain.flowTexCache = t);
  }
  /** 熔岩河面紋理：亮橘黃中心＋漂浮深色硬殼塊＋兩側焦黑帶與發光邊 */
  private static lavaTex(): THREE.CanvasTexture {
    if (Terrain.lavaTexCache) return Terrain.lavaTexCache;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 128, 0);
    grad.addColorStop(0.00, '#1a1110');
    grad.addColorStop(0.12, '#241512');
    grad.addColorStop(0.20, '#ff4500');
    grad.addColorStop(0.32, '#ff981a');
    grad.addColorStop(0.50, '#ffd54f');
    grad.addColorStop(0.68, '#ff981a');
    grad.addColorStop(0.80, '#ff4500');
    grad.addColorStop(0.88, '#241512');
    grad.addColorStop(1.00, '#1a1110');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    // 表面漂浮的深色冷卻硬殼塊（程式雜訊塊，隨 UV 捲動移動）
    const rng = makeRng(42);
    for (let i = 0; i < 24; i++) {
      const x = rng.range(28, 86), y = rng.range(0, 120), w = rng.range(8, 18), h = rng.range(6, 14);
      g.fillStyle = rng() < 0.5 ? '#2b1c18' : '#3d2721';
      g.fillRect(x, y, w, h);
      if (y + h > 128) g.fillRect(x, y - 128, w, h);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return (Terrain.lavaTexCache = t);
  }
  private static glowSpriteTex(): THREE.CanvasTexture {
    if (Terrain.glowSpriteTexCache) return Terrain.glowSpriteTexCache;
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,180,90,1)'); gr.addColorStop(0.45, 'rgba(255,95,25,0.45)'); gr.addColorStop(1, 'rgba(255,60,10,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return (Terrain.glowSpriteTexCache = new THREE.CanvasTexture(c));
  }
  private static glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  /** 地面高度（世界座標） */
  heightAt: (x: number, z: number) => number = () => 0;
  /** 含橋面的行走高度（怪物與勇士走過橋時貼在橋面上） */
  bridgeHeightAt(x: number, z: number): number {
    const gy = this.heightAt(x, z);
    const b = this.bridgeData;
    if (!b) return gy;
    const dx = x - b.x, dz = z - b.z;
    const u = dx * b.tx + dz * b.tz;
    const v = Math.abs(-dx * b.tz + dz * b.tx);
    if (Math.abs(u) <= b.halfLen && v <= b.halfW) {
      const arch = Math.cos((u / b.halfLen) * (Math.PI / 2)) * b.rise;
      return Math.max(gy, b.baseY + arch + 0.02);
    }
    return gy;
  }
  /** 每個塔位石台頂面的高度 */
  slotTop: number[] = [];

  /** 剩幾顆橘子就顯示幾顆；被撞時搖晃；捲動水道紋理、火山口冒泡與瀑布頂端／底部粒子 */
  update(oranges: number, dt: number, fx?: Fx) {
    this.oranges.forEach((m, i) => { m.visible = i < oranges; });
    this.treeShake = Math.max(0, this.treeShake - dt * 3);
    const k = this.treeShake;
    this.tree.rotation.z = Math.sin(performance.now() / 40) * 0.08 * k;
    this.tree.rotation.x = Math.cos(performance.now() / 55) * 0.05 * k;
    if (this.craterPool) {
      const pulse = Math.sin(performance.now() / 160);
      this.craterPool.position.y = this.craterBaseY + pulse * 0.035;
      this.craterPool.scale.setScalar(1 + pulse * 0.06);
    }
    if (this.hasWaterfall && dt > 0) {
      const speed = this.waterfallBiome === 'frost' ? 0.38 : 0.88;
      Terrain.flowTex().offset.y -= dt * speed;
      Terrain.lavaTex().offset.y -= dt * speed;
      if (fx && this.flowActive) {
        const hot = this.waterfallBiome === 'lava' || this.waterfallBiome === 'ash';
        // 瀑布頂端翻滾水花或火星
        if (Math.random() < dt * 14) {
          const t = this.waterfallTop;
          const c = hot ? (Math.random() < 0.5 ? COL.magmaGlow : COL.pharaohGold) : this.waterfallBiome === 'fen' ? COL.mudL : COL.waterW;
          fx.spawn({
            x: t.x + (Math.random() - 0.5) * 0.25, y: t.y, z: t.z + (Math.random() - 0.5) * 0.25,
            vx: (Math.random() - 0.5) * 0.8, vy: 0.7 + Math.random() * 0.8, vz: (Math.random() - 0.5) * 0.8,
            c, size: 0.05, life: 0.42, g: -3.2
          });
        }
        // 瀑布底部霧氣／光暈粒子
        if (Math.random() < dt * 12) {
          const w = this.waterfallTip;
          const c = hot ? (Math.random() < 0.5 ? COL.magmaGlow : H(0x7a5c54)) : this.waterfallBiome === 'fen' ? COL.mudL : COL.waterW;
          fx.spawn({
            x: w.x + (Math.random() - 0.5) * 0.35, y: w.y + (Math.random() - 0.5) * 0.4, z: w.z + (Math.random() - 0.5) * 0.35,
            vx: (Math.random() - 0.5) * 0.5, vy: 0.4 + Math.random() * 0.6, vz: (Math.random() - 0.5) * 0.5,
            c, size: 0.11, grow: 1.5, life: 0.75, g: 0.15
          });
        }
        if (hot && Math.random() < dt * 14) {
          const s = this.sourceTip;
          const spark = this.sourceBiome === 'lava' && Math.random() < 0.45;
          fx.spawn({
            x: s.x + (Math.random() - 0.5) * 0.25, y: s.y, z: s.z + (Math.random() - 0.5) * 0.25,
            vx: (Math.random() - 0.5) * 0.45, vy: spark ? 1.8 + Math.random() * 1.2 : 0.9 + Math.random() * 0.7, vz: (Math.random() - 0.5) * 0.45,
            c: spark ? (Math.random() < 0.5 ? COL.magmaGlow : COL.pharaohGold) : H(0x6e6664),
            size: spark ? 0.055 : 0.11, grow: spark ? 0 : 1.4, life: spark ? 0.65 : 0.9, g: spark ? -2.2 : 0.2
          });
        }
      }
    }
  }

  /** 碎裂：每塊依「左上→右下」順序加亂數延遲往下掉、翻滾；回傳這一幀新掉落的塊數（給畫面震動） */
  crumble(t: number, fx: Fx): number {
    this.flowActive = false;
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
  hideAll() { this.flowActive = false; for (const p of this.pieces) { p.mesh.visible = false; p.delay = 0; p.dusted = false; } this.tree.visible = false; }
  settle() {
    this.flowActive = true;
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
