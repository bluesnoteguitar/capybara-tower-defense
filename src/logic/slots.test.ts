import { describe, it, expect } from 'vitest';
import { Sim, defaultData, SlotPrize, Boon } from './sim';

/** 只留一種獎項（kind 再限定子類型）的資料 */
function only(prize: SlotPrize, kind?: Boon) {
  const d = JSON.parse(JSON.stringify(defaultData));
  for (const k of Object.keys(d.slots.prizes)) d.slots.prizes[k].weight = k === prize ? 1 : 0;
  const K = d.slots.prizes[prize]?.kinds;
  if (K && kind) for (const k of Object.keys(K)) K[k].weight = k === kind ? 1 : 0;
  return d;
}
/** 快轉到這一波結束：清掉出怪佇列與場上怪物，走一步觸發波次結算 */
function endWave(s: Sim) {
  s.startWave();
  (s as any).spawnQueue = []; s.enemies = [];
  s.step(1 / 60);
}

describe('拉霸機：開關與費用', () => {
  it('每波結束出現，開下一波時自動收起', () => {
    const s = new Sim(3);
    endWave(s);
    expect(s.phase).toBe('build');
    expect(s.slotOpen).toBe(true);
    expect(s.drainEvents().some(e => e.t === 'slotOpen')).toBe(true);
    s.startWave();
    expect(s.slotOpen).toBe(false);
  });

  it('每次扣 10 金幣；金幣不夠就關掉、不能再拉', () => {
    const s = new Sim(3, only('nothing'));
    endWave(s);
    s.coins = 25;
    expect(s.spin()?.prize).toBe('nothing');
    expect(s.coins).toBe(15);
    s.spin();
    expect(s.coins).toBe(5);
    expect(s.slotOpen).toBe(false);
    expect(s.spin()).toBeNull();
  });

  it('自行取消後不能再拉', () => {
    const s = new Sim(3);
    endWave(s); s.closeSlot();
    expect(s.spin()).toBeNull();
  });

  it('金幣不到 10 時波次結束不出現', () => {
    const s = new Sim(3);
    s.startWave(); s.coins = -999;
    (s as any).spawnQueue = []; s.enemies = []; s.step(1 / 60);
    expect(s.slotOpen).toBe(false);
  });

  it('最後一波（換地圖）不出現', () => {
    const s = new Sim(3);
    s.wave = s.totalWaves - 1;
    endWave(s);
    expect(s.phase).toBe('clear');
    expect(s.slotOpen).toBe(false);
  });
});

describe('拉霸機：四種加成', () => {
  it('塔攻擊力：每層 +15%', () => {
    const s = new Sim(3, only('tower', 'damage'));
    s.build(0, 'watergun');
    const t = s.towers[0], base = s.towerStats(t).damage;
    endWave(s); s.coins = 100;
    expect(s.spin()?.boon).toBe('damage'); s.spin();
    expect(s.boons.damage).toBe(2);
    expect(s.towerStats(t).damage).toBeCloseTo(base * 1.3);
  });

  it('塔射速：攻擊間隔縮短；勇士重生也變快', () => {
    const s = new Sim(3, only('tower', 'rate'));
    s.coins = 999; s.build(0, 'watergun'); s.build(1, 'bath');
    const g = s.towers[0], b = s.towers[1];
    const gi = s.towerStats(g).interval, br = s.towerStats(b).respawn;
    endWave(s); s.spin();
    expect(s.towerStats(g).interval).toBeCloseTo(gi / 1.15);
    expect(s.towerStats(b).respawn).toBeCloseTo(br / 1.15);
  });

  it('塔射程：每層 +10%，原始資料不被改到', () => {
    const s = new Sim(3, only('tower', 'range'));
    s.build(0, 'watergun');
    const t = s.towers[0], base = s.towerStats(t).range;
    endWave(s); s.spin();
    expect(s.towerStats(t).range).toBeCloseTo(base * 1.1);
    expect(s.d.towers.watergun.levels[0].range).toBe(base);
  });

  it('金幣加成：每隻怪掉的金幣 +20%', () => {
    const s = new Sim(3, only('coins'));
    endWave(s); s.coins = 100; s.spin(); s.spin();
    s.startWave();
    for (let i = 0; i < 600 && !s.enemies.length; i++) s.step(1 / 60);
    const e = s.enemies[0], c0 = s.coins;
    s.damage(e, 1e9, 0, 0, true);
    expect(s.coins - c0).toBe(Math.round(s.d.enemies[e.type].reward * 1.4));
  });

  it('橘子：當下補 1 顆，之後每守住一波再回 1 顆', () => {
    const s = new Sim(3, only('orange'));
    endWave(s);
    s.hp = s.maxHp - 5;
    expect(s.spin()?.oranges).toBe(1);
    expect(s.hp).toBe(s.maxHp - 4);
    s.closeSlot();
    endWave(s);
    expect(s.hp).toBe(s.maxHp - 3);
    expect(s.drainEvents().some(e => e.t === 'regen')).toBe(true);
  });

  it('怪物血量：之後每一波普通怪 +40%，Boss 不受影響', () => {
    const a = new Sim(3), b = new Sim(3, only('monster', 'hp'));
    endWave(a); a.closeSlot(); endWave(b); b.spin(); b.closeSlot();
    a.startWave(); b.startWave();
    const qa = (a as any).spawnQueue, qb = (b as any).spawnQueue;
    expect(qb[0].hpMul).toBeCloseTo(qa[0].hpMul * 1.4);
  });

  it('怪物跑速：普通怪 +16%', () => {
    const s = new Sim(3, only('monster', 'speed'));
    endWave(s); s.spin(); s.closeSlot();
    s.startWave();
    for (let i = 0; i < 600 && !s.enemies.length; i++) s.step(1 / 60);
    expect(s.enemies[0].spd).toBeCloseTo(1.16);
  });

  it('怪物數量：出怪預算變多，怪變多', () => {
    const a = new Sim(3), b = new Sim(3, only('monster', 'count'));
    endWave(a); a.closeSlot(); endWave(b);
    b.coins = 100; b.spin(); b.spin(); b.spin(); b.closeSlot();
    a.startWave(); b.startWave();
    expect((b as any).spawnQueue.length).toBeGreaterThan((a as any).spawnQueue.length);
  });
});

describe('拉霸機：加成貫穿整輪', () => {
  it('換到下一張地圖加成還在', () => {
    const s = new Sim(3, only('tower', 'damage'));
    endWave(s); s.spin();
    s.wave = s.totalWaves - 1; endWave(s);
    for (let i = 0; i < 60 * 20 && s.phase !== 'build'; i++) s.step(1 / 60);
    expect(s.level).toBe(1);
    expect(s.boons.damage).toBe(1);
  });

  it('拉不拉都不改變出怪順序（獨立亂數）', () => {
    const wave = (pull: boolean) => {
      const s = new Sim(9, only('nothing'));
      endWave(s);
      if (pull) { s.coins = 100; for (let i = 0; i < 5; i++) s.spin(); }
      s.startWave();
      return JSON.stringify((s as any).spawnQueue.map((x: any) => [x.type, x.at]));
    };
    expect(wave(true)).toBe(wave(false));
  });

  it('同種子拉霸結果一樣（決定性）', () => {
    const seq = () => {
      const s = new Sim(5); endWave(s); s.coins = 500;
      const out: string[] = [];
      for (let i = 0; i < 20 && s.slotOpen; i++) { const r = s.spin()!; out.push(r.prize + ':' + r.boon); }
      return out.join(',');
    };
    expect(seq()).toBe(seq());
  });

  it('怪物強度每波上升（開波顯示用）', () => {
    const s = new Sim(3);
    const seen: number[] = [];
    for (let w = 0; w < 5; w++) { s.wave = w; s.press = 1; seen.push(s.waveStrength); }
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
  });
});
