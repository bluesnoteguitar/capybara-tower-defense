import { describe, it, expect } from 'vitest';
import { Sim, defaultData, SlotPrize } from './sim';

/** 只留一種獎項的資料（方便驗證每種獎） */
function only(prize: SlotPrize) {
  const d = JSON.parse(JSON.stringify(defaultData));
  for (const k of Object.keys(d.slots.prizes)) d.slots.prizes[k].weight = k === prize ? 1 : 0;
  return d;
}
/** 快轉到這一波結束：清掉出怪佇列與場上怪物，走一步觸發波次結算 */
function endWave(s: Sim) {
  s.startWave();
  (s as any).spawnQueue = []; s.enemies = [];
  s.step(1 / 60);
}

describe('惡搞拉霸機', () => {
  it('每波結束出現，開下一波時自動收起', () => {
    const s = new Sim(3);
    expect(s.slotOpen).toBe(false);
    endWave(s);
    expect(s.phase).toBe('build');
    expect(s.slotOpen).toBe(true);
    expect(s.drainEvents().some(e => e.t === 'slotOpen')).toBe(true);
    s.startWave();
    expect(s.slotOpen).toBe(false);
  });

  it('每次扣 5 金幣；金幣不夠就關掉、不能再拉', () => {
    const s = new Sim(3, only('nothing'));
    endWave(s);
    s.coins = 12;
    expect(s.spin()?.got).toBe('nothing');
    expect(s.coins).toBe(7);
    expect(s.slotOpen).toBe(true);
    s.spin();
    expect(s.coins).toBe(2);
    expect(s.slotOpen).toBe(false);
    expect(s.spin()).toBeNull();
  });

  it('自行取消後不能再拉', () => {
    const s = new Sim(3);
    endWave(s);
    s.closeSlot();
    expect(s.slotOpen).toBe(false);
    expect(s.spin()).toBeNull();
  });

  it('金幣獎、大獎直接加錢', () => {
    const s = new Sim(3, only('coins'));
    endWave(s);
    const c = s.coins;
    expect(s.spin()?.coins).toBe(8);
    expect(s.coins).toBe(c - 5 + 8);
    const j = new Sim(3, only('jackpot'));
    endWave(j);
    const c2 = j.coins;
    expect(j.spin()?.got).toBe('jackpot');
    expect(j.coins).toBe(c2 - 5 + 40);
  });

  it('橘子獎補 1 顆；橘子滿了改給金幣', () => {
    const s = new Sim(3, only('orange'));
    endWave(s);
    s.hp = s.maxHp - 3;
    expect(s.spin()?.oranges).toBe(1);
    expect(s.hp).toBe(s.maxHp - 2);
    s.hp = s.maxHp;
    const c = s.coins;
    const r = s.spin()!;
    expect(r.got).toBe('coins');
    expect(s.coins).toBe(c - 5 + 5);
  });

  it('升級獎免費升一座塔；沒塔可升改給金幣', () => {
    const s = new Sim(3, only('upgrade'));
    s.build(0, 'watergun');
    const t = s.towers[0], spent = t.spent;
    endWave(s);
    const r = s.spin()!;
    expect(r.towerId).toBe(t.id);
    expect(t.level).toBe(1);
    expect(t.spent).toBe(spent); // 免費：不算進花費（賣塔不會多退）
    const e = new Sim(3, only('upgrade'));
    endWave(e);
    expect(e.spin()?.got).toBe('coins');
  });

  it('升到 Lv3 時自動選一個分支', () => {
    const s = new Sim(3, only('upgrade'));
    s.coins = 999; s.build(0, 'watergun');
    const t = s.towers[0]; s.upgrade(t.id);
    endWave(s);
    s.spin();
    expect(t.level).toBe(2);
    expect([0, 1]).toContain(t.branch);
  });

  /** 只抽某一種強化 */
  const curse = (kind: 'hp' | 'count' | 'speed') => {
    const d = only('buff');
    for (const k of Object.keys(d.slots.prizes.buff.kinds)) d.slots.prizes.buff.kinds[k].weight = k === kind ? 1 : 0;
    return d;
  };

  it('強化血量：下一波隨機兩隻非 Boss 怪血量 ×4', () => {
    const s = new Sim(3, curse('hp'));
    endWave(s);
    expect(s.spin()?.curse).toBe('hp'); s.spin();
    expect(s.slotCurse.hp).toBe(2);
    s.startWave();
    expect(s.slotCurse.hp).toBe(0);
    const q = (s as any).spawnQueue as { buff?: boolean; type: string }[];
    expect(q.filter(x => x.buff).length).toBe(2);
    expect(q.filter(x => x.buff).every(x => !s.d.enemies[x.type].boss)).toBe(true);
    for (let i = 0; i < 60 * 30 && !s.enemies.some(e => e.buff); i++) s.step(1 / 60);
    expect(s.enemies.find(e => e.buff)).toBeTruthy();
    expect(s.drainEvents().some(e => e.t === 'buffSpawn' && e.kind === 'hp')).toBe(true);
  });

  it('強化數量：下一波多出 6 隻怪，而且照時間排好', () => {
    const plain = new Sim(3, curse('count'));
    endWave(plain); plain.startWave();
    const n0 = (plain as any).spawnQueue.length;
    const s = new Sim(3, curse('count'));
    endWave(s);
    expect(s.spin()?.curse).toBe('count');
    s.startWave();
    const q = (s as any).spawnQueue as { at: number }[];
    expect(q.length).toBe(n0 + 6);
    for (let i = 1; i < q.length; i++) expect(q[i].at).toBeGreaterThanOrEqual(q[i - 1].at);
  });

  it('強化速度：下一波隨機兩隻怪跑 1.8 倍快', () => {
    const s = new Sim(3, curse('speed'));
    endWave(s);
    expect(s.spin()?.curse).toBe('speed');
    s.startWave();
    const q = (s as any).spawnQueue as { spd?: number }[];
    expect(q.filter(x => x.spd === 1.8).length).toBe(2);
    for (let i = 0; i < 60 * 30 && !s.enemies.some(e => e.spd > 1); i++) s.step(1 / 60);
    const f = s.enemies.find(e => e.spd > 1)!;
    expect(f).toBeTruthy();
    // 跑得比同種的普通怪快
    const d0 = f.dist; s.step(1 / 60);
    const def = s.d.enemies[f.type];
    if (f.foe == null && f.slow === 0 && f.haste === 0 && !def.dash && !def.hop) {
      expect(f.dist - d0).toBeCloseTo(def.speed * s.speedMul * 1.8 / 60, 5);
    }
  });

  it('拉霸機用獨立亂數：拉不拉都不改變下一波出怪', () => {
    const wave = (pull: boolean) => {
      const s = new Sim(9, only('nothing'));
      endWave(s);
      if (pull) for (let i = 0; i < 5; i++) s.spin();
      s.startWave();
      return JSON.stringify((s as any).spawnQueue.map((x: any) => [x.type, x.at]));
    };
    expect(wave(true)).toBe(wave(false));
  });

  it('同種子拉霸結果一樣（決定性）', () => {
    const seq = () => {
      const s = new Sim(5); endWave(s); s.coins = 50;
      const out: string[] = [];
      for (let i = 0; i < 20 && s.slotOpen; i++) out.push(s.spin()!.prize);
      return out.join(',');
    };
    expect(seq()).toBe(seq());
  });

  it('金幣不到 5 時波次結束不出現拉霸機', () => {
    const s = new Sim(3);
    s.startWave(); s.coins = -999; // 結算後仍不到 5
    (s as any).spawnQueue = []; s.enemies = []; s.step(1 / 60);
    expect(s.phase).toBe('build');
    expect(s.slotOpen).toBe(false);
  });

  it('怪物強度每波上升（開波顯示用）', () => {
    const s = new Sim(3);
    const seen: number[] = [];
    for (let w = 0; w < 5; w++) { s.wave = w; s.press = 1; seen.push(s.waveStrength); }
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
    s.wave = 5; s.press = 1;
    expect(s.waveStrength).toBeCloseTo(1 + s.d.waves.hpPerWave * 4, 5);
  });

  it('最後一波（換地圖）不出現拉霸機', () => {
    const s = new Sim(3);
    s.wave = s.totalWaves - 1;
    endWave(s);
    expect(s.phase).toBe('clear');
    expect(s.slotOpen).toBe(false);
  });
});
