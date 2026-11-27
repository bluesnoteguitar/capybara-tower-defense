// 地圖生成：每一關用種子隨機產生 S 形小路與塔位（概念參考 Cinderwatch 30-layout.js，MIT）
// 純函式、不碰畫面；同種子必定同地圖。
import { mulberry32 } from './sim-rng';

export interface MapDef {
  name: string; fieldWidth: number; fieldHeight: number; treeHp: number;
  tree: { x: number; y: number };
  path: number[][];
  slots: number[][];
}

export interface LayoutParams {
  /** 路徑長度要落在這個範圍（像素），讓各關難度接近 */
  minLen: number; maxLen: number;
  slotCount: number;
  /** 塔位與路徑距離（像素） */
  slotMinDist: number; slotMaxDist: number;
  /** 塔位彼此最小間距（像素） */
  slotSpacing: number;
}

export const DEFAULT_LAYOUT: LayoutParams = { minLen: 2300, maxLen: 2950, slotCount: 10, slotMinDist: 95, slotMaxDist: 175, slotSpacing: 150 };

const W = 720, H = 960, MARGIN = 100;

export function pathLength(path: number[][]) {
  let L = 0;
  for (let i = 0; i < path.length - 1; i++) L += Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
  return L;
}

export function distToPath(x: number, y: number, path: number[][]) {
  let best = 1e9;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, ay] = path[i], [bx, by] = path[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    best = Math.min(best, Math.hypot(x - (ax + dx * t), y - (ay + dy * t)));
  }
  return best;
}

/** 蛇行小路：從上方進場，水平來回 3–4 趟，最後走到下方的橘子樹 */
function makePath(rnd: () => number): { path: number[][]; tree: { x: number; y: number } } {
  const lanes = rnd() < 0.5 ? 3 : 4;
  const top = 150 + rnd() * 50, bottom = 760 + rnd() * 50;
  const ys = Array.from({ length: lanes }, (_, i) => Math.round(top + ((bottom - top) * i) / (lanes - 1)));
  const xL = () => Math.round(MARGIN + rnd() * 60), xR = () => Math.round(W - MARGIN - rnd() * 60);
  let leftSide = rnd() < 0.5;
  let x = leftSide ? xL() : xR();
  const path: number[][] = [[x, -40], [x, ys[0]]];
  for (let i = 0; i < lanes; i++) {
    leftSide = !leftSide;
    // 最後一趟只走到中間附近，再往下接橘子樹
    const last = i === lanes - 1;
    const nx = last ? Math.round(260 + rnd() * 200) : leftSide ? xL() : xR();
    path.push([nx, ys[i]]);
    x = nx;
    if (!last) path.push([x, ys[i + 1]]);
  }
  const tree = { x, y: 905 };
  path.push([x, 880]);
  return { path, tree };
}

/** 塔位：路徑旁邊、覆蓋路徑最多的位置優先，彼此保持間距 */
function pickSlots(path: number[][], tree: { x: number; y: number }, p: LayoutParams, rnd: () => number) {
  const cands: { x: number; y: number; score: number }[] = [];
  for (let y = 70; y <= H - 110; y += 20) for (let x = 70; x <= W - 70; x += 20) {
    const d = distToPath(x, y, path);
    if (d < p.slotMinDist || d > p.slotMaxDist) continue;
    if (Math.hypot(x - tree.x, y - tree.y) < 150) continue;
    // 覆蓋率：沿路取樣點落在 200 像素內的數量
    let cover = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, ay] = path[i], [bx, by] = path[i + 1], n = Math.ceil(Math.hypot(bx - ax, by - ay) / 40);
      for (let k = 0; k <= n; k++) { const t = k / n; if (Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y) < 200) cover++; }
    }
    cands.push({ x, y, score: cover + rnd() * 3 });
  }
  cands.sort((a, b) => b.score - a.score);
  const slots: number[][] = [];
  for (const c of cands) {
    if (slots.every(([sx, sy]) => Math.hypot(sx - c.x, sy - c.y) >= p.slotSpacing)) slots.push([c.x, c.y]);
    if (slots.length >= p.slotCount) break;
  }
  // 由上到下、由左到右排序，讓編號直覺
  slots.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  return slots;
}

export function generateLayout(seed: number, level: number, name: string, treeHp = 100, p: LayoutParams = DEFAULT_LAYOUT): MapDef {
  const rnd = mulberry32((seed * 7919 + level * 104729 + 17) >>> 0);
  for (let attempt = 0; attempt < 60; attempt++) {
    const { path, tree } = makePath(rnd);
    const L = pathLength(path);
    if (L < p.minLen || L > p.maxLen) continue;
    const slots = pickSlots(path, tree, p, rnd);
    if (slots.length < p.slotCount) continue;
    return { name, fieldWidth: W, fieldHeight: H, treeHp, tree, path, slots };
  }
  throw new Error(`地圖生成失敗：seed=${seed} level=${level}`);
}
