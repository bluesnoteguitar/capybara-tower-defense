import { describe, it, expect } from 'vitest';
import { generateLayout, pathLength, distToPath, DEFAULT_LAYOUT as P, SLOT_STREAM_MIN_DIST, CW_SCALE } from './layout';
import { Sim } from './sim';

function countCrossings(a: number[][], b: number[][]): number {
  let count = 0;
  for (let i = 0; i < a.length - 1; i++) {
    const [ax, ay] = a[i], [bx, by] = a[i + 1];
    for (let j = 0; j < b.length - 1; j++) {
      const [cx, cy] = b[j], [dx, dy] = b[j + 1];
      const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy;
      const den = rx * sy - ry * sx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((cx - ax) * sy - (cy - ay) * sx) / den;
      const u = ((cx - ax) * ry - (cy - ay) * rx) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) count++;
    }
  }
  return count;
}

describe('地圖生成', () => {
  it('同種子同關卡必定同地圖，不同關卡地圖不同', () => {
    expect(generateLayout(5, 0, 'a')).toEqual(generateLayout(5, 0, 'a'));
    expect(generateLayout(5, 1, 'a').path).not.toEqual(generateLayout(5, 0, 'a').path);
  });

  it('100 個種子全部產生成功、生成時間中位數 < 50 ms（最慢 < 400 ms），且符合入口、橘子樹、河流、塔位與鏡像比例規格', () => {
    generateLayout(0, 0, 'warmup'); // 排除首次 JIT 編譯干擾
    let mirCount = 0;
    const times: number[] = [];
    for (let seed = 1; seed <= 100; seed++) {
      const t0 = performance.now();
      const m = generateLayout(seed, 0, 'x');
      const dt = performance.now() - t0;
      // 計時會受雲端機器負載影響：單次只防「卡住」，效能目標看中位數
      expect(dt).toBeLessThan(400);
      times.push(dt);

      const L = pathLength(m.path);
      expect(L).toBeGreaterThanOrEqual(P.minLen - 30);
      expect(L).toBeLessThanOrEqual(P.maxLen + 260);

      // 小路終點 = 橘子樹位置，貼近上方板塊邊界（<= 1.5 格）
      const endPt = m.path[m.path.length - 1];
      expect(endPt[0]).toBeCloseTo(m.tree.x, 4);
      expect(endPt[1]).toBeCloseTo(m.tree.y, 4);
      if (m.mirrored) {
        mirCount++;
        expect(m.path[0][1]).toBeLessThanOrEqual(0);       // 鏡像：從右上方邊進場
        expect(m.tree.x).toBeGreaterThanOrEqual(0);
        expect(m.tree.x).toBeLessThanOrEqual(1.5 * CW_SCALE); // 橘子樹貼近左上邊界 <= 1.5 格
      } else {
        expect(m.path[0][0]).toBeLessThanOrEqual(0);       // 未鏡像：從左上方邊進場
        expect(m.tree.y).toBeGreaterThanOrEqual(0);
        expect(m.tree.y).toBeLessThanOrEqual(1.5 * CW_SCALE); // 橘子樹貼近右上邊界 <= 1.5 格
      }

      // 河流與小路剛好相交一次且交叉角 >= 1.0 弧度
      expect(countCrossings(m.stream, m.path)).toBe(1);
      expect(m.cross.rel).toBeGreaterThanOrEqual(1.0);

      // 大 U 路形：最深點至少到達板塊深度的 70%
      if (m.mirrored) {
        const maxX = Math.max(...m.path.map(pt => pt[0]));
        expect(maxX).toBeGreaterThanOrEqual(m.fieldWidth * 0.7);
      } else {
        const maxY = Math.max(...m.path.map(pt => pt[1]));
        expect(maxY).toBeGreaterThanOrEqual(m.fieldHeight * 0.7);
      }

      // 塔位數量 8–11 個（照 Cinderwatch），且離小路與河道夠遠
      expect(m.slots.length).toBeGreaterThanOrEqual(8);
      expect(m.slots.length).toBeLessThanOrEqual(11);
      for (const [x, y] of m.slots) {
        expect(distToPath(x, y, m.path)).toBeGreaterThanOrEqual(P.slotMinDist - 1);
        expect(distToPath(x, y, m.stream)).toBeGreaterThanOrEqual(SLOT_STREAM_MIN_DIST - 1);
      }
      for (let i = 0; i < m.slots.length; i++) {
        for (let j = i + 1; j < m.slots.length; j++) {
          expect(Math.hypot(m.slots[i][0] - m.slots[j][0], m.slots[i][1] - m.slots[j][1])).toBeGreaterThanOrEqual(P.slotSpacing - 0.5);
        }
      }
    }
    times.sort((a, b) => a - b);
    expect(times[Math.floor(times.length / 2)]).toBeLessThan(50);
    expect(mirCount).toBeGreaterThanOrEqual(35);
    expect(mirCount).toBeLessThanOrEqual(65);
  });
});

describe('關卡轉場（碎裂→重組）', () => {
  const runWave = (s: Sim) => { s.startWave(); let g = 0; while (s.phase === 'wave' && g++ < 60 * 400) s.step(1 / 60); };
  const runTransition = (s: Sim) => { let g = 0; while (['clear', 'crumble', 'rise'].includes(s.phase) && g++ < 60 * 20) s.step(1 / 60); };

  it('最後一波（第 5 波）守住後地圖碎裂、塔拆除、金幣重置、換更難的新地圖', () => {
    const s = new Sim(9);
    s.coins = 99999;
    for (const i of [0, 1, 2, 3, 4, 5, 6, 7]) s.build(i, 'watergun');
    s.towers.forEach(t => { s.upgrade(t.id); s.upgrade(t.id); });
    for (let w = 0; w < s.totalWaves; w++) runWave(s);
    expect(s.wave).toBe(s.totalWaves);
    expect(s.phase).toBe('clear');
    expect(s.levelsCleared).toBe(1);
    const oldPath = s.map.path;
    s.drainEvents();
    const phases: string[] = [];
    let g = 0;
    while (s.phase !== 'build' && g++ < 60 * 20) { s.step(1 / 60); for (const e of s.drainEvents()) if (e.t === 'phase') phases.push(e.phase); }
    expect(phases).toEqual(['crumble', 'rise', 'build']);
    expect(s.towers.length).toBe(0);
    expect(s.coins).toBe(s.d.waves.startCoins + s.d.levels.coinsPerLevel);
    expect(s.wave).toBe(0);
    expect(s.hp).toBe(s.maxHp);
    expect(s.level).toBe(1);
    expect(s.map.path).not.toEqual(oldPath);
    expect(s.levelName).toBe('霜落雪原');
    expect(s.build(0, 'watergun')).toBe(true);
  });

  it('換地圖難度倍率照 levels.json 的 mapHp', () => {
    const a = new Sim(4), b = new Sim(4);
    b.level = 1;
    a.startWave(); b.startWave();
    const qa = (a as any).spawnQueue[0].hpMul, qb = (b as any).spawnQueue[0].hpMul;
    const H = b.d.levels.mapHp;
    expect(qb).toBeCloseTo(qa * H[1] / H[0]);
  });

  it('轉場中不能蓋塔、不能開波', () => {
    const s = new Sim(2);
    (s as any).setPhase('crumble');
    expect(s.build(0, 'watergun')).toBe(false);
    expect(s.startWave()).toBe(false);
  });

  it('一張地圖 5 波，只有最後一波有 Boss', () => {
    const s = new Sim(4);
    s.coins = 99999;
    for (let i = 0; i < 10; i++) s.build(i, 'watergun');
    s.towers.forEach(t => { s.upgrade(t.id); s.upgrade(t.id); });
    const bossWaves: number[] = [];
    for (let w = 0; w < s.totalWaves; w++) {
      s.startWave(); let g = 0;
      while (s.phase === 'wave' && g++ < 60 * 400) { s.step(1 / 60); if (s.enemies.some(e => e.boss) && !bossWaves.includes(s.wave)) bossWaves.push(s.wave); }
    }
    expect(s.totalWaves).toBe(5);
    expect(bossWaves).toEqual([5]);
    expect(s.phase).toBe('clear');
  });
});
