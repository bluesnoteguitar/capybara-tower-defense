import { describe, it, expect } from 'vitest';
import { generateLayout, pathLength, distToPath, DEFAULT_LAYOUT as P } from './layout';
import { Sim } from './sim';

describe('地圖生成', () => {
  it('同種子同關卡必定同地圖，不同關卡地圖不同', () => {
    expect(generateLayout(5, 0, 'a')).toEqual(generateLayout(5, 0, 'a'));
    expect(generateLayout(5, 1, 'a').path).not.toEqual(generateLayout(5, 0, 'a').path);
  });
  it('200 組種子都產生合法地圖', () => {
    for (let seed = 1; seed <= 200; seed++) for (let lv = 0; lv < 3; lv++) {
      const m = generateLayout(seed, lv, 'x');
      const L = pathLength(m.path);
      expect(L).toBeGreaterThanOrEqual(P.minLen); expect(L).toBeLessThanOrEqual(P.maxLen);
      expect(m.path[0][1]).toBeLessThan(0);                      // 從畫面上方進場
      expect(m.path[m.path.length - 1][1]).toBeGreaterThan(850); // 走到下方的橘子樹
      expect(m.slots.length).toBe(P.slotCount);
      for (const [x, y] of m.slots) {
        expect(x).toBeGreaterThanOrEqual(60); expect(x).toBeLessThanOrEqual(660);
        expect(distToPath(x, y, m.path)).toBeGreaterThanOrEqual(P.slotMinDist - 1);
      }
      for (let i = 0; i < m.slots.length; i++) for (let j = i + 1; j < m.slots.length; j++)
        expect(Math.hypot(m.slots[i][0] - m.slots[j][0], m.slots[i][1] - m.slots[j][1])).toBeGreaterThanOrEqual(P.slotSpacing - 0.01);
    }
  });
});

describe('關卡轉場（碎裂→重組）', () => {
  const runWave = (s: Sim) => { s.startWave(); let g = 0; while (s.phase === 'wave' && g++ < 60 * 400) s.step(1 / 60); };
  const runTransition = (s: Sim) => { let g = 0; while (['clear', 'crumble', 'rise'].includes(s.phase) && g++ < 60 * 20) s.step(1 / 60); };

  it('第 10 波守住後地圖碎裂、塔拆除、金幣重置、換更難的新地圖', () => {
    const s = new Sim(9);
    s.coins = 99999;
    for (const i of [0, 1, 2, 3, 4, 5, 6, 7]) s.build(i, 'watergun');
    s.towers.forEach(t => { s.upgrade(t.id); s.upgrade(t.id); });
    for (let w = 0; w < 10; w++) runWave(s);
    expect(s.wave).toBe(10);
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

  it('第 2 張地圖的怪物血量較高', () => {
    const a = new Sim(4), b = new Sim(4);
    b.level = 1;
    a.startWave(); b.startWave();
    const qa = (a as any).spawnQueue[0].hpMul, qb = (b as any).spawnQueue[0].hpMul;
    expect(qb).toBeCloseTo(qa * (1 + b.d.levels.hpPerLevel));
  });

  it('轉場中不能蓋塔、不能開波', () => {
    const s = new Sim(2);
    (s as any).setPhase('crumble');
    expect(s.build(0, 'watergun')).toBe(false);
    expect(s.startWave()).toBe(false);
  });

  it('一局 10 波，只有第 10 波有 Boss', () => {
    const s = new Sim(4);
    s.coins = 99999;
    for (let i = 0; i < 10; i++) s.build(i, 'watergun');
    s.towers.forEach(t => { s.upgrade(t.id); s.upgrade(t.id); });
    const bossWaves: number[] = [];
    for (let w = 0; w < 10; w++) {
      s.startWave(); let g = 0;
      while (s.phase === 'wave' && g++ < 60 * 400) { s.step(1 / 60); if (s.enemies.some(e => e.boss) && !bossWaves.includes(s.wave)) bossWaves.push(s.wave); }
    }
    expect(bossWaves).toEqual([10]);
    expect(s.phase).toBe('clear');
  });
});
