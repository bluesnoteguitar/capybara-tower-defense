import { describe, it, expect } from 'vitest';
import { Sim } from './sim';
import { runGame } from './bot';

describe('路線', () => {
  it('posAt 起點與終點正確', () => {
    const s = new Sim(1);
    const p = s.map.path;
    expect(s.posAt(0)).toEqual({ x: p[0][0], y: p[0][1] });
    const end = s.posAt(s.pathLength + 10);
    expect(end).toEqual({ x: p[p.length - 1][0], y: p[p.length - 1][1] });
  });
});

describe('經濟', () => {
  it('蓋塔扣錢、錢不夠不能蓋、同格不能重複', () => {
    const s = new Sim(1);
    const c0 = s.coins;
    expect(s.build(0, 'watergun')).toBe(true);
    expect(s.coins).toBe(c0 - 50);
    expect(s.build(0, 'sprinkler')).toBe(false);
    s.coins = 10;
    expect(s.build(1, 'cannon')).toBe(false);
  });
  it('升級到分支、賣塔退 70%', () => {
    const s = new Sim(1); s.coins = 1000;
    s.build(2, 'watergun'); const t = s.towers[0];
    expect(s.upgrade(t.id)).toBe(true);
    expect(s.upgrade(t.id, 1)).toBe(true);
    expect(t.branch).toBe(1);
    expect(s.upgrade(t.id)).toBe(false);
    const spent = t.spent; const before = s.coins;
    s.sell(t.id);
    expect(s.coins).toBe(before + Math.floor(spent * 0.7));
  });
});

describe('戰鬥', () => {
  it('沒有塔時敵人會走到樹並扣血', () => {
    const s = new Sim(1);
    s.startWave();
    for (let i = 0; i < 60 * 80; i++) s.step(1 / 60);
    expect(s.hp).toBeLessThan(100);
    expect(s.stats.leaked).toBeGreaterThan(0);
  });
  it('抗水：全髒卡皮受到的傷害乘 0.42', () => {
    const s = new Sim(1);
    (s as any).spawn('full');
    const e = s.enemies[0];
    s.damage(e, 10);
    expect(e.hp).toBeCloseTo(e.maxHp - 4.2);
  });
  it('洗乾淨事件帶有敵人 id（畫面層用來讓同一隻卡皮跳走）', () => {
    const s = new Sim(1);
    (s as any).spawn('clean');
    const e = s.enemies[0];
    s.damage(e, 9999);
    const ev = s.drainEvents().find(x => x.t === 'clean') as any;
    expect(ev.id).toBe(e.id);
  });
  it('第 1 波放兩座水槍可以零漏怪', () => {
    const s = new Sim(1);
    s.build(1, 'watergun'); s.build(2, 'watergun');
    s.startWave();
    while (s.phase === 'wave') s.step(1 / 60);
    expect(s.stats.leaked).toBe(0);
    expect(s.phase).toBe('build');
  });
});

describe('卡牌', () => {
  it('第 3 波後進入抽卡，選卡套用 modifier 並回血', () => {
    const s = new Sim(3);
    s.coins = 2000;
    for (const i of [1, 2, 4, 5]) s.build(i, 'watergun');
    s.towers.forEach(t => { s.upgrade(t.id); s.upgrade(t.id, 0); });
    for (let w = 0; w < 3; w++) { s.startWave(); while (s.phase === 'wave') s.step(1 / 60); }
    expect(s.phase).toBe('card');
    expect(s.cardChoices.length).toBe(3);
    s.hp = 50;
    const dm = s.mods.damageMul;
    s.cardChoices[0] = (s.d.cards.cards as any[]).find(c => c.id === 'thick_r');
    s.pickCard(0);
    expect(s.mods.damageMul).toBeCloseTo(dm + 0.25);
    expect(s.hp).toBe(65);
    // 第 3 波是地圖分界：選完卡進入「守住」轉場
    expect(s.phase).toBe('clear');
  });
  it('重抽價格遞增', () => {
    const s = new Sim(1); s.phase = 'card'; s.coins = 100; s.rollCards();
    expect(s.reroll()).toBe(true); expect(s.rerollCost).toBe(30);
    expect(s.coins).toBe(85);
  });
  it('同名卡不會同時出現兩張', () => {
    for (let seed = 1; seed < 50; seed++) {
      const s = new Sim(seed); s.rollCards();
      const names = s.cardChoices.map(c => c.name);
      expect(new Set(names).size).toBe(names.length);
    }
  });
});

describe('Boss', () => {
  it('衝刺中被洗掉 5% 會暈眩', () => {
    const s = new Sim(1);
    (s as any).spawn('okapika');
    const b = s.enemies[0];
    b.dashState = 'dash'; b.dashTimer = 1; b.dashDamageAcc = 0;
    s.damage(b, b.maxHp * 0.06);
    expect(b.dashState).toBe('stun');
  });
});

describe('決定性', () => {
  it('同種子同結果', () => {
    expect(runGame(42, 'novice')).toEqual(runGame(42, 'novice'));
  });
});

describe('除錯跳波', () => {
  it('debugJumpTo 切換至對應地圖、補發金幣並可立即開下一波', () => {
    const s = new Sim(1);
    const startCoins = s.coins;
    s.debugJumpTo(10);
    expect(s.level).toBe(2);
    expect(s.coins).toBeGreaterThan(startCoins);
    expect(s.wave).toBe(9);
    expect(s.phase).toBe('build');
    expect(s.startWave()).toBe(true);
    expect(s.wave).toBe(10);
    expect(s.phase).toBe('wave');
  });
});

describe('連續波次（Cinderwatch nextIn）', () => {
  const stepFor = (s: Sim, sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) s.step(1 / 60); };
  it('開局倒數 firstDelay 秒後自動開第 1 波', () => {
    const s = new Sim(3), a = s.d.waves.auto;
    expect(s.nextIn).toBe(a.firstDelay);
    stepFor(s, a.firstDelay - 0.5); expect(s.phase).toBe('build');
    stepFor(s, 1); expect(s.phase).toBe('wave'); expect(s.wave).toBe(1);
  });
  it('一波打完後 nextDelay 秒自動開下一波', () => {
    const s = new Sim(3); s.coins = 9999;
    for (let i = 0; i < 6; i++) s.build(i, 'watergun');
    s.startWave(); let g = 0; while (s.phase === 'wave' && g++ < 60 * 300) s.step(1 / 60);
    expect(s.phase).toBe('build'); expect(s.nextIn).toBeCloseTo(s.d.waves.auto.nextDelay, 1);
    stepFor(s, s.d.waves.auto.nextDelay + 0.2); expect(s.wave).toBe(2);
  });
  it('提早叫波：剩餘秒數 × 3 的水滴幣', () => {
    const s = new Sim(3); stepFor(s, 10);
    const c = s.coins, remain = s.nextIn;
    const bonus = s.callEarly();
    expect(bonus).toBe(Math.round(remain * s.d.waves.auto.earlyBonusPerSec));
    expect(s.coins).toBe(c + bonus); expect(s.phase).toBe('wave');
  });
  it('關閉自動時不會自己開波', () => {
    const data = JSON.parse(JSON.stringify(s0().d)); data.waves.auto.enabled = false;
    const s = new Sim(3, data); stepFor(s, 60);
    expect(s.phase).toBe('build'); expect(s.wave).toBe(0);
  });
  const s0 = () => new Sim(1);
});
