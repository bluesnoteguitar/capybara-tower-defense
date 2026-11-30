import { describe, it, expect } from 'vitest';
import { Sim, defaultData } from './sim';

/** 跑完這張地圖每一波的出怪佇列（不實際戰鬥），收集出現過的小怪 */
function minionsSeen(level: number, seed = 3) {
  const s = new Sim(seed); s.level = level;
  const seen = new Set<string>();
  for (let w = 0; w < s.totalWaves; w++) {
    s.startWave();
    for (const q of (s as any).spawnQueue) if (!s.d.enemies[q.type].boss) seen.add(q.type);
    (s as any).spawnQueue = []; s.enemies = []; s.step(1 / 60);
    if (s.slotOpen) s.closeSlot();
  }
  return seen;
}

describe('每張地圖自己的小怪', () => {
  const M = defaultData.levels.minions as Record<string, number>[];

  it('五張地圖的小怪名單不重複，而且涵蓋全部小怪', () => {
    const all = M.flatMap(m => Object.keys(m));
    expect(new Set(all).size).toBe(all.length);
    const minions = Object.keys(defaultData.enemies).filter(k => !defaultData.enemies[k].boss);
    expect(new Set(all)).toEqual(new Set(minions));
  });

  it('每張地圖只出自己的小怪', () => {
    for (let lv = 0; lv < M.length; lv++) {
      const seen = minionsSeen(lv);
      for (const t of seen) expect(Object.keys(M[lv])).toContain(t);
      expect(seen.size).toBeGreaterThan(0);
    }
  });

  it('第 1 波只出這張地圖第 1 波解鎖的小怪', () => {
    for (let lv = 0; lv < M.length; lv++) {
      const s = new Sim(5); s.level = lv; s.startWave();
      const first = Object.keys(M[lv]).filter(k => M[lv][k] === 1);
      for (const q of (s as any).spawnQueue) if (!s.d.enemies[q.type].boss) expect(first).toContain(q.type);
    }
  });

  it('第二輪（第 6 張地圖起）回到第 1 張地圖的小怪', () => {
    const seen = minionsSeen(M.length);
    for (const t of seen) expect(Object.keys(M[0])).toContain(t);
  });
});
