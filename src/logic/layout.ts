// 地圖生成：直接移植改寫自 Cinderwatch src/30-layout.js（MIT License）
// 純函式、不碰畫面；同種子必定同地圖。
import { mulberry32 } from './sim-rng';

export interface StreamCross {
  x: number;
  y: number;
  /** 交叉點在小路上的累積距離（像素） */
  dist: number;
  /** 小路在交叉點的方向角（弧度） */
  angle: number;
  /** 河流與小路的交叉角（弧度） */
  rel: number;
}

export interface MapDef {
  name: string;
  fieldWidth: number;
  fieldHeight: number;
  treeHp: number;
  tree: { x: number; y: number };
  path: number[][];
  slots: number[][];
  stream: number[][];
  cross: StreamCross;
  mirrored: boolean;
}

export interface LayoutParams {
  /** 路徑長度範圍（像素） */
  minLen: number;
  maxLen: number;
  slotCount: number;
  /** 塔位與路徑距離（像素） */
  slotMinDist: number;
  slotMaxDist: number;
  /** 塔位彼此最小間距（像素） */
  slotSpacing: number;
}

const W = 720;
const H = 960;

/**
 * Cinderwatch 世界單位（板塊半寬 BH = 18）等比例換算成邏輯像素（720×960，中心為 (360, 480)）的倍率。
 * 1 Cinderwatch 單位 = 20 像素；所有距離常數皆依此單一倍率等比例換算。
 */
export const BH = 18;
export const CW_SCALE = (W / 2) / BH; // 20 px per Cinderwatch unit

const ROAD_HALF = 1.25;
const PATH_STEP = 0.3;

/** 小路長度目標（CW 單位，Cinderwatch 原版 58–92，含邊界橘子樹延伸後約 1390–2070 px） */
const ROAD_MIN_LEN = 58;
const ROAD_MAX_LEN = 92;
/** 折線中繼點數與單段長度（Cinderwatch 原版 4–7 段、5.5–11.5 單位） */
const ROAD_NMID_MIN = 4;
const ROAD_NMID_MAX = 7;
const ROAD_SEG_MIN = 5.5;
const ROAD_SEG_MAX = 11.5;
/** 小路不貼近自己的安全距離（CW 單位，Cinderwatch 原版）與轉彎角度上限（弧度） */
const ROAD_WAY_CLEAR = 6.2;
const ROAD_SEG_CLEAR = 5.6;
const ROAD_SELF_CLEAR = 6.0;
const ROAD_SELF_GAP = 10.0;
const ROAD_MAX_TURN_RAD = 0.62;
/** 大 U 最深點必須到達板塊深度的 70%（720×960 下 0.7×960=672px -> (672-480)/20 = 9.6） */
const ROAD_MIN_DEEP_Z = 9.6;
const ROAD_MAX_Z = 14.2;
const ROAD_MAX_SUM = 24.0;

/** 塔位分散距離與數量（比 A24 的 3.7 加大 ~35% 至 5.0 = 100px；數量 8–10 個） */
const PAD_ROAD_OFF = ROAD_HALF + 2.0;
const PAD_MIN_SPACING = 5.0;
const PAD_MIN_COUNT = 8;
const PAD_MAX_COUNT = 10;

/** 大 U 評分權重 */
const SCORE_LEN_W = 0.45;
const SCORE_DEPTH_W = 2.6;
const SCORE_TURN_W = 2.4;
const SCORE_PAD_W = 2.0;
const SCORE_SMALL_BEND_PENALTY = 3.5;
const SCORE_CLOSE_PENALTY = 4.0;

export const STREAM_ROAD_MIN_DIST = 3.3 * CW_SCALE;
export const SLOT_STREAM_MIN_DIST = 2.9 * CW_SCALE;

export const DEFAULT_LAYOUT: LayoutParams = {
  minLen: ROAD_MIN_LEN * CW_SCALE,
  maxLen: ROAD_MAX_LEN * CW_SCALE,
  slotCount: PAD_MIN_COUNT,
  slotMinDist: (PAD_ROAD_OFF - 0.25) * CW_SCALE,
  slotMaxDist: 4.5 * CW_SCALE,
  slotSpacing: PAD_MIN_SPACING * CW_SCALE,
};

const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const dist2 = (ax: number, az: number, bx: number, bz: number) => (bx - ax) * (bx - ax) + (bz - az) * (bz - az);

function angDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function segDistSq(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = sat(l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0);
  const rx = px - (ax + dx * t), rz = pz - (az + dz * t);
  return rx * rx + rz * rz;
}

function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  return Math.sqrt(segDistSq(px, pz, ax, az, bx, bz));
}

function segInter(a: number[], b: number[], c: number[], d: number[]): number {
  const r0 = b[0] - a[0], r1 = b[1] - a[1], s0 = d[0] - c[0], s1 = d[1] - c[1];
  const den = r0 * s1 - r1 * s0;
  if (Math.abs(den) < 1e-9) return -1;
  const t = ((c[0] - a[0]) * s1 - (c[1] - a[1]) * s0) / den;
  const u = ((c[0] - a[0]) * r1 - (c[1] - a[1]) * r0) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : -1;
}

function resample(raw: number[][], step: number): number[][] {
  const out: number[][] = [raw[0].slice()];
  let acc = 0;
  for (let i = 1; i < raw.length; i++) {
    let ax = raw[i - 1][0], az = raw[i - 1][1];
    const bx = raw[i][0], bz = raw[i][1];
    let seg = Math.hypot(bx - ax, bz - az);
    while (acc + seg >= step) {
      const t = (step - acc) / (seg || 1);
      ax += (bx - ax) * t;
      az += (bz - az) * t;
      out.push([ax, az]);
      seg = Math.hypot(bx - ax, bz - az);
      acc = 0;
    }
    acc += seg;
  }
  const l = raw[raw.length - 1], o = out[out.length - 1];
  if (Math.hypot(l[0] - o[0], l[1] - o[1]) > step * 0.4) out.push(l.slice());
  return out;
}

function catmull(pts: number[][], step: number): number[][] {
  const raw: number[][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < 5; k++) {
      const t = k / 5, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      raw.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  raw.push(pts[pts.length - 1].slice());
  return resample(raw, step);
}

function relax(poly: number[][], iters: number): number[][] {
  for (let k = 0; k < iters; k++) {
    for (let i = 1; i < poly.length - 1; i++) {
      poly[i][0] = poly[i][0] * 0.5 + (poly[i - 1][0] + poly[i + 1][0]) * 0.25;
      poly[i][1] = poly[i][1] * 0.5 + (poly[i - 1][1] + poly[i + 1][1]) * 0.25;
    }
  }
  return poly;
}

interface PolyBlock { i0: number; i1: number; minX: number; maxX: number; minZ: number; maxZ: number }

function buildBlocks(poly: number[][], blkSize = 16): PolyBlock[] {
  const blocks: PolyBlock[] = [];
  for (let i0 = 0; i0 < poly.length - 1; i0 += blkSize) {
    const i1 = Math.min(poly.length - 1, i0 + blkSize);
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (let j = i0; j <= i1; j++) {
      const px = poly[j][0], pz = poly[j][1];
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
    }
    blocks.push({ i0, i1, minX, maxX, minZ, maxZ });
  }
  return blocks;
}

function polyCloserThanBlocks(poly: number[][], blocks: PolyBlock[], x: number, z: number, distLimit: number, distSqLimit: number): boolean {
  for (let b = 0; b < blocks.length; b++) {
    const blk = blocks[b];
    if (x < blk.minX - distLimit || x > blk.maxX + distLimit || z < blk.minZ - distLimit || z > blk.maxZ + distLimit) continue;
    for (let i = blk.i0; i < blk.i1; i++) {
      if (segDistSq(x, z, poly[i][0], poly[i][1], poly[i + 1][0], poly[i + 1][1]) < distSqLimit) return true;
    }
  }
  return false;
}

function polyMinDistSq(poly: number[][], x: number, z: number, i0 = 0, i1 = poly.length - 1): number {
  let best = 1e9;
  for (let i = i0; i < i1; i++) {
    const d2 = segDistSq(x, z, poly[i][0], poly[i][1], poly[i + 1][0], poly[i + 1][1]);
    if (d2 < best) best = d2;
  }
  return best;
}

function polyMinDist(poly: number[][], x: number, z: number, i0 = 0, i1 = poly.length - 1): [number, number] {
  let best = 1e9, bi = 0;
  for (let i = i0; i < i1; i++) {
    const d2 = segDistSq(x, z, poly[i][0], poly[i][1], poly[i + 1][0], poly[i + 1][1]);
    if (d2 < best) { best = d2; bi = i; }
  }
  return [Math.sqrt(best), bi];
}

interface RngHelper {
  (): number;
  range: (a: number, b: number) => number;
  int: (a: number, b: number) => number;
  chance: (p: number) => boolean;
}

function makeLayoutRng(seed: number): RngHelper {
  const base = mulberry32(seed >>> 0);
  const fn = (() => base()) as RngHelper;
  fn.range = (a: number, b: number) => a + base() * (b - a);
  fn.int = (a: number, b: number) => Math.floor(a + base() * (b - a + 1));
  fn.chance = (p: number) => base() < p;
  return fn;
}

interface CwRoad {
  poly: number[][];
  L: number;
  zc: number;
  kx: number;
  maxZ: number;
  minSelfDist: number;
}

interface CwCross {
  s: number;
  x: number;
  z: number;
  rel: number;
  ra: number;
}

interface CwStream {
  pts: number[][];
  cross: CwCross;
  src: [number, number];
  front: boolean;
}

function tryRoad(rng: RngHelper): CwRoad | null {
  const zc = rng.range(-6.5, 9), kx = rng.range(0.5, 10.5);
  const way: number[][] = [[-17.6, zc], [-12.0, zc]];
  const endA = [kx, -6.2], endB = [kx, -11.4];
  let cur = way[1], dir = 0;
  const nMid = rng.int(ROAD_NMID_MIN, ROAD_NMID_MAX);
  const clearOf = (p: number[], upto: number) => {
    for (let i = 0; i < upto; i++) {
      if (segDist(p[0], p[1], way[i][0], way[i][1], way[i + 1][0], way[i + 1][1]) < ROAD_WAY_CLEAR) return false;
    }
    return true;
  };
  for (let k = 0; k < nMid; k++) {
    let ok = false;
    for (let t = 0; t < 30 && !ok; t++) {
      const a = dir + rng.range(-2.3, 2.3), len = rng.range(ROAD_SEG_MIN, ROAD_SEG_MAX);
      const p = [cur[0] + Math.cos(a) * len, cur[1] + Math.sin(a) * len];
      if (p[0] < -10.5 || p[0] > 14.2 || p[1] < -6.5 || p[1] > ROAD_MAX_Z) continue;
      if (p[0] + p[1] > ROAD_MAX_SUM) continue;
      if (Math.abs(p[0] - kx) < 6.5 && p[1] < -4) continue;
      if (!clearOf(p, way.length - 2)) continue;
      let bad = false;
      for (let i = 0; i < way.length - 2 && !bad; i++) {
        if (segInter(cur, p, way[i], way[i + 1]) >= 0) bad = true;
        for (let u = 0.25; u <= 1 && !bad; u += 0.25) {
          if (segDist(cur[0] + (p[0] - cur[0]) * u, cur[1] + (p[1] - cur[1]) * u, way[i][0], way[i][1], way[i + 1][0], way[i + 1][1]) < ROAD_SEG_CLEAR) bad = true;
        }
      }
      if (bad) continue;
      way.push(p);
      dir = Math.atan2(p[1] - cur[1], p[0] - cur[0]);
      cur = p;
      ok = true;
    }
    if (!ok) return null;
  }
  way.push(endA, endB);
  let rawLen = 0;
  for (let i = 0; i < way.length - 1; i++) rawLen += Math.hypot(way[i + 1][0] - way[i][0], way[i + 1][1] - way[i][1]);
  if (rawLen < ROAD_MIN_LEN - 2 || rawLen > ROAD_MAX_LEN + 18) return null;
  const poly = relax(catmull(way, PATH_STEP), 8);
  poly[poly.length - 1] = [kx, -11.4];
  const n = poly.length, L = (n - 1) * PATH_STEP;
  if (L < ROAD_MIN_LEN || L > ROAD_MAX_LEN) return null;
  const gap = Math.round(ROAD_SELF_GAP / PATH_STEP);
  const selfClearSq = ROAD_SELF_CLEAR * ROAD_SELF_CLEAR;
  let maxZ = -99;
  for (let i = 0; i < n; i++) {
    const [x, z] = poly[i], s = i * PATH_STEP;
    if (z > maxZ) maxZ = z;
    if (x > 15.3 || z > 15.3 || z < -11.6 || x + z > 26) return null;
    if (s > 7 && x < -12.2) return null;
    if (s < L - 5.5 && Math.abs(x - kx) < 5.6 && z < -8.6) return null;
    if (s > 7 && s < L - 6 && z < -9.2) return null;
    if ((i & 1) === 0 && i >= 4 && i < n - 4) {
      const a = Math.atan2(poly[i][1] - poly[i - 4][1], poly[i][0] - poly[i - 4][0]);
      const b = Math.atan2(poly[i + 4][1] - poly[i][1], poly[i + 4][0] - poly[i][0]);
      if (Math.abs(angDiff(a, b)) > ROAD_MAX_TURN_RAD) return null;
    }
  }
  if (maxZ < ROAD_MIN_DEEP_Z) return null;
  let minSelfDistSq = 1e9;
  for (let i = 0; i < n; i += 2) {
    const [x, z] = poly[i];
    for (let j = i + gap; j < n; j += 2) {
      const dx = poly[j][0] - x, dz = poly[j][1] - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < selfClearSq) return null;
      if (d2 < minSelfDistSq) minSelfDistSq = d2;
    }
  }
  return { poly, L, zc, kx, maxZ, minSelfDist: Math.sqrt(minSelfDistSq) };
}

function tryStream(rng: RngHelper, road: CwRoad, blocks: PolyBlock[]): CwStream | null {
  const { poly, L, kx } = road;
  for (let t = 0; t < 60; t++) {
    const sx = rng.range(-10, 12), sz = rng.range(-12.5, 2);
    if (Math.abs(sx - kx) < 7 && sz < -7) continue;
    if (polyCloserThanBlocks(poly, blocks, sx, sz, 3.6, 3.6 * 3.6)) continue;
    const front = t < 20 ? rng.chance(0.25) : false;
    // 出口從下方兩條邊之一流出，盡量落在該邊中點附近
    const ex = front ? rng.range(-7.5, 7.5) : BH + 0.6;
    const ez = front ? BH + 0.6 : rng.range(-6.5, 7.5);
    const mx = (sx + ex) / 2 + rng.range(-5, 5);
    const mz = (sz + ez) / 2 + rng.range(-5, 5);
    const raw: number[][] = [];
    for (let k = 0; k <= 10; k++) {
      const u = k / 10, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
      raw.push([a * sx + b * mx + c * ex, a * sz + b * mz + c * ez]);
    }
    const sp = resample(raw, 1.0);
    if (sp.length < 10) continue;
    let cross: CwCross | null = null, count = 0, bad = false;
    for (let i = 0; i < sp.length - 1 && !bad; i++) {
      const a0 = sp[i][0], a1 = sp[i][1], b0 = sp[i + 1][0], b1 = sp[i + 1][1];
      const sMinX = a0 < b0 ? a0 : b0, sMaxX = a0 > b0 ? a0 : b0;
      const sMinZ = a1 < b1 ? a1 : b1, sMaxZ = a1 > b1 ? a1 : b1;
      for (let b = 0; b < blocks.length && !bad; b++) {
        const blk = blocks[b];
        if (sMaxX < blk.minX || sMinX > blk.maxX || sMaxZ < blk.minZ || sMinZ > blk.maxZ) continue;
        for (let j = blk.i0; j < blk.i1; j++) {
          const c0 = poly[j][0], c1 = poly[j][1], d0 = poly[j + 1][0], d1 = poly[j + 1][1];
          if (sMaxX < (c0 < d0 ? c0 : d0) || sMinX > (c0 > d0 ? c0 : d0) || sMaxZ < (c1 < d1 ? c1 : d1) || sMinZ > (c1 > d1 ? c1 : d1)) continue;
          const tt = segInter(sp[i], sp[i + 1], poly[j], poly[j + 1]);
          if (tt >= 0) {
            count++;
            if (count > 1) { bad = true; break; }
            const sa = Math.atan2(sp[i + 1][1] - sp[i][1], sp[i + 1][0] - sp[i][0]);
            const ra = Math.atan2(poly[j + 1][1] - poly[j][1], poly[j + 1][0] - poly[j][0]);
            let rel = Math.abs(angDiff(sa, ra));
            if (rel > Math.PI / 2) rel = Math.PI - rel;
            cross = {
              s: j * PATH_STEP,
              x: sp[i][0] + (sp[i + 1][0] - sp[i][0]) * tt,
              z: sp[i][1] + (sp[i + 1][1] - sp[i][1]) * tt,
              rel,
              ra,
            };
          }
        }
      }
    }
    if (bad || count !== 1 || !cross) continue;
    if (cross.rel < 1.0 || cross.s < 9 || cross.s > L - 9) continue;
    for (let i = 0; i < sp.length && !bad; i++) {
      const [x, z] = sp[i];
      const dx = x - cross.x, dz = z - cross.z;
      if (dx * dx + dz * dz > 3.4 * 3.4 && polyCloserThanBlocks(poly, blocks, x, z, 3.3, 3.3 * 3.3)) bad = true;
      if (Math.abs(x - kx) < 6.2 && z < -9) bad = true;
      if (x < -12.8) bad = true;
    }
    if (bad) continue;
    return { pts: sp, cross, src: [sx, sz], front };
  }
  return null;
}

interface CwPad { x: number; z: number; s: number; side: number; cov: number }

function choosePads(road: CwRoad, stream: CwStream, minSlots: number, blocks: PolyBlock[]): CwPad[] | null {
  const { poly, L, kx } = road;
  const cand: CwPad[] = [];
  const off = PAD_ROAD_OFF;
  const minRoadDist = off - 0.25;
  const minRoadDistSq = minRoadDist * minRoadDist;
  for (let s = 7.5; s < L - 3.5; s += 1.2) {
    const i = Math.round(s / PATH_STEP);
    const a = poly[Math.max(0, i - 2)], b = poly[Math.min(poly.length - 1, i + 2)];
    const tx = b[0] - a[0], tz = b[1] - a[1], tl = Math.hypot(tx, tz) || 1;
    const nx = -tz / tl, nz = tx / tl;
    for (const side of [-1, 1]) {
      const x = poly[i][0] + nx * off * side, z = poly[i][1] + nz * off * side;
      if (Math.abs(x) > BH - 2.4 || Math.abs(z) > BH - 2.4 || x < -11.2) continue;
      if (Math.abs(x - kx) < 6.4 && z < -9.6) continue;
      if (z < -12.6 || x + z < -21) continue;
      if (polyCloserThanBlocks(poly, blocks, x, z, minRoadDist, minRoadDistSq)) continue;
      if (polyMinDistSq(stream.pts, x, z) < 2.9 * 2.9) continue;
      let cov = 0;
      for (let j = 0; j < poly.length; j += 4) if (dist2(x, z, poly[j][0], poly[j][1]) < 36) cov += PATH_STEP * 4;
      cand.push({ x, z, s, side, cov });
    }
  }
  const targetMin = Math.max(PAD_MIN_COUNT, Math.min(minSlots, PAD_MAX_COUNT));
  if (cand.length < targetMin) return null;
  cand.sort((p, q) => q.cov - p.cov);
  const pads: CwPad[] = [];
  const far = (c: CwPad, dmin: number) => pads.every(p => dist2(p.x, p.z, c.x, c.z) > dmin * dmin);
  // 第一輪與第二輪分別強制挑出 U 字內側與外側（side = 1 與 -1），確保內外皆有塔位
  for (const wantSide of [1, -1]) {
    for (let third = 0; third < 3; third++) {
      const c = cand.find(k => k.side === wantSide && Math.min(2, Math.floor((k.s / L) * 3)) === third && far(k, PAD_MIN_SPACING));
      if (c) pads.push(c);
    }
  }
  for (const c of cand) {
    if (pads.length >= PAD_MAX_COUNT) break;
    if (far(c, PAD_MIN_SPACING)) pads.push(c);
  }
  if (pads.length < targetMin) return null;
  if (!pads.some(k => k.side === 1) || !pads.some(k => k.side === -1)) return null;
  pads.sort((p, q) => p.s - q.s);
  return pads;
}

export function pathLength(path: number[][]): number {
  let L = 0;
  for (let i = 0; i < path.length - 1; i++) L += Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
  return L;
}

export function distToPath(x: number, y: number, path: number[][]): number {
  let best = 1e9;
  for (let i = 0; i < path.length - 1; i++) {
    best = Math.min(best, segDist(x, y, path[i][0], path[i][1], path[i + 1][0], path[i + 1][1]));
  }
  return best;
}

/** 舊蛇行生成器：僅作為 genLayout 完全失敗時的安全退回 */
function legacyGenerateLayout(seed: number, level: number, name: string, treeHp: number, p: LayoutParams, mirrored: boolean): MapDef {
  const rnd = mulberry32((seed * 7919 + level * 104729 + 17) >>> 0);
  for (let attempt = 0; attempt < 200; attempt++) {
    const lanes = 3;
    const top = 160 + rnd() * 40, bottom = 740 + rnd() * 40;
    const ys = Array.from({ length: lanes }, (_, i) => Math.round(top + ((bottom - top) * i) / (lanes - 1)));
    const xL = () => Math.round(100 + rnd() * 60), xR = () => Math.round(W - 100 - rnd() * 60);
    let leftSide = rnd() < 0.5;
    let x = leftSide ? xL() : xR();
    const path: number[][] = [[x, -40], [x, ys[0]]];
    for (let i = 0; i < lanes; i++) {
      leftSide = !leftSide;
      const last = i === lanes - 1;
      const nx = last ? Math.round(260 + rnd() * 200) : leftSide ? xL() : xR();
      path.push([nx, ys[i]]);
      x = nx;
      if (!last) path.push([x, ys[i + 1]]);
    }
    const tree = { x, y: 120 };
    path.push([x, 150]);
    const slots: number[][] = [];
    for (let sy = 160; sy <= H - 160 && slots.length < p.slotCount; sy += 90) {
      for (let sx = 110; sx <= W - 110 && slots.length < p.slotCount; sx += 110) {
        const d = distToPath(sx, sy, path);
        if (d >= 55 && d <= 160 && slots.every(([ax, ay]) => Math.hypot(ax - sx, ay - sy) >= 85)) slots.push([sx, sy]);
      }
    }
    if (slots.length < p.slotCount) continue;
    const stream = [[140, 260], [360, 560], [720, 620]];
    return {
      name, fieldWidth: W, fieldHeight: H, treeHp, tree, path, slots, stream,
      cross: { x: 360, y: 560, dist: pathLength(path) * 0.5, angle: 0, rel: Math.PI / 2 },
      mirrored,
    };
  }
  const fallbackPath = [[8, 420], [220, 420], [520, 620], [480, 240]];
  return {
    name, fieldWidth: W, fieldHeight: H, treeHp,
    tree: { x: 480, y: 210 },
    path: fallbackPath,
    slots: Array.from({ length: p.slotCount }, (_, i) => [140 + (i % 5) * 110, 280 + Math.floor(i / 5) * 260]),
    stream: [[180, 320], [420, 680], [748, 720]],
    cross: { x: 380, y: 580, dist: 500, angle: 0, rel: Math.PI / 2 },
    mirrored,
  };
}

export function generateLayout(
  seed: number,
  level: number,
  name: string,
  treeHp = 100,
  p: LayoutParams = DEFAULT_LAYOUT,
  mirrorChance = 0.5,
): MapDef {
  const rng = makeLayoutRng(seed * 7919 + level * 104729 + 13);
  const mirrored = rng() < mirrorChance;

  let best: { road: CwRoad; stream: CwStream; pads: CwPad[]; score: number } | null = null;
  let validCount = 0;
  let firstOkAttempt = -1;
  for (let attempt = 0; attempt < 2500; attempt++) {
    const road = tryRoad(rng);
    if (!road) { if (best && attempt - firstOkAttempt > 1) break; continue; }
    const blocks = buildBlocks(road.poly, 24);
    const stream = tryStream(rng, road, blocks);
    if (!stream) { if (best && attempt - firstOkAttempt > 1) break; continue; }
    const pads = choosePads(road, stream, p.slotCount, blocks);
    if (!pads) { if (best && attempt - firstOkAttempt > 1) break; continue; }
    if (firstOkAttempt < 0) firstOkAttempt = attempt;
    validCount++;
    let minx = 99, maxx = -99, minz = 99, maxz = -99;
    for (const pt of road.poly) {
      minx = Math.min(minx, pt[0]); maxx = Math.max(maxx, pt[0]);
      minz = Math.min(minz, pt[1]); maxz = Math.max(maxz, pt[1]);
    }
    let turn = 0;
    let smallBends = 0;
    const pp = road.poly;
    for (let i = 6; i < pp.length - 6; i += 3) {
      const a0 = Math.atan2(pp[i][1] - pp[i - 3][1], pp[i][0] - pp[i - 3][0]);
      const a1 = Math.atan2(pp[i + 3][1] - pp[i][1], pp[i + 3][0] - pp[i][0]);
      const da = Math.abs(angDiff(a0, a1));
      turn += da;
      if (da > 0.22 && da < 0.48) smallBends++;
    }
    const closePenalty = road.minSelfDist < 7.2 ? (7.2 - road.minSelfDist) * SCORE_CLOSE_PENALTY : 0;
    const bendPenalty = Math.max(0, smallBends - 3) * SCORE_SMALL_BEND_PENALTY;
    const score =
      Math.min(road.L, 84) * SCORE_LEN_W +
      road.maxZ * SCORE_DEPTH_W +
      Math.min(turn, 6.5) * SCORE_TURN_W +
      pads.length * SCORE_PAD_W -
      bendPenalty -
      closePenalty +
      rng() * 3;
    if (!best || score > best.score) best = { road, stream, pads, score };
    if ((validCount >= 10 || attempt > 700) && best) break;
  }

  if (!best) return legacyGenerateLayout(seed, level, name, treeHp, p, mirrored);

  const { road, stream, pads } = best;
  // 鏡像（等角視角左右翻轉）：交換 (x, z) -> (z, x)，讓入口與橘子樹仍在上方兩條邊、出口仍在下方兩條邊
  const toPx = (x: number, z: number): [number, number] => {
    const cx = mirrored ? z : x;
    const cz = mirrored ? x : z;
    return [W / 2 + cx * CW_SCALE, H / 2 + cz * CW_SCALE];
  };

  const path = road.poly.map(([x, z]) => toPx(x, z));
  // 入口起點稍微延伸到對應的上方板塊邊界之外
  if (mirrored) path[0][1] = Math.min(path[0][1], -20);
  else path[0][0] = Math.min(path[0][0], -20);

  const treePx = toPx(road.kx, -11.4);
  // 將小路終點與橘子樹延伸到上方對應的板塊邊界（離邊緣 1 格 = 20px <= 1.5 格），樹背後即是懸崖
  const TREE_EDGE_OFFSET = 1.0 * CW_SCALE;
  if (mirrored) {
    treePx[0] = TREE_EDGE_OFFSET;
  } else {
    treePx[1] = TREE_EDGE_OFFSET;
  }
  // 補上平滑延伸點，確保終點等於橘子樹位置
  const lastP = path[path.length - 1];
  const extSteps = Math.max(1, Math.round(Math.hypot(treePx[0] - lastP[0], treePx[1] - lastP[1]) / (PATH_STEP * CW_SCALE)));
  for (let s = 1; s <= extSteps; s++) {
    const f = s / extSteps;
    path.push([lastP[0] + (treePx[0] - lastP[0]) * f, lastP[1] + (treePx[1] - lastP[1]) * f]);
  }
  const tree = { x: treePx[0], y: treePx[1] };

  const slots = pads.map(pad => toPx(pad.x, pad.z));

  const streamPts = stream.pts.map(([x, z]) => toPx(x, z));
  // 依流出邊緣將河流末段延伸至長方形板塊（720×960）外緣，確保瀑布貼合邊界
  const exitsRight = mirrored ? stream.front : !stream.front;
  const lastS = streamPts[streamPts.length - 1], prevS = streamPts[streamPts.length - 2];
  const sdx = lastS[0] - prevS[0], sdy = lastS[1] - prevS[1];
  if (exitsRight) {
    const targetX = W + 28;
    if (Math.abs(sdx) > 1e-3 && lastS[0] < targetX) {
      const f = (targetX - lastS[0]) / sdx;
      streamPts.push([targetX, lastS[1] + sdy * Math.max(0, Math.min(4, f))]);
    } else {
      streamPts[streamPts.length - 1][0] = targetX;
    }
  } else {
    const targetY = H + 28;
    if (Math.abs(sdy) > 1e-3 && lastS[1] < targetY) {
      const f = (targetY - lastS[1]) / sdy;
      streamPts.push([lastS[0] + sdx * Math.max(0, Math.min(4, f)), targetY]);
    } else {
      streamPts[streamPts.length - 1][1] = targetY;
    }
  }

  const crossPx = toPx(stream.cross.x, stream.cross.z);
  const crossAngle = mirrored ? Math.PI / 2 - stream.cross.ra : stream.cross.ra;
  const cross: StreamCross = {
    x: crossPx[0],
    y: crossPx[1],
    dist: stream.cross.s * CW_SCALE,
    angle: crossAngle,
    rel: stream.cross.rel,
  };

  return {
    name,
    fieldWidth: W,
    fieldHeight: H,
    treeHp,
    tree,
    path,
    slots,
    stream: streamPts,
    cross,
    mirrored,
  };
}
