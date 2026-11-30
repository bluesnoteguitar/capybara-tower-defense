import { describe, it, expect } from 'vitest';
import { Sim } from './sim';

/** 直接讓這張地圖輸掉：橘子樹歸零後走一步 */
function lose(s: Sim) {
  s.startWave();
  s.hp = 0; s.step(1 / 60);
  // 有些版本在受傷時才判定，保險起見再補一次
  if (s.phase !== 'lost') { (s as any).setPhase('lost'); }
}

describe('輸了在同一張地圖重來', () => {
  it('只有輸掉時能重來', () => {
    const s = new Sim(2);
    expect(s.retryLevel()).toBe(false);
  });

  it('同一張地圖、從第 1 波開始，塔拆光、金幣與橘子樹重置', () => {
    const s = new Sim(2);
    s.debugSetLevel(2); for (let i = 0; i < 600 && s.phase !== 'build'; i++) s.step(1 / 60);
    (s as any).resetLevel();
    const startCoins = s.coins, path = JSON.stringify(s.map.path);
    s.build(0, s.loadout[0]); s.build(1, s.loadout[1]);
    lose(s);
    expect(s.phase).toBe('lost');
    expect(s.retryLevel()).toBe(true);
    expect(s.level).toBe(2);
    expect(JSON.stringify(s.map.path)).toBe(path);
    expect(s.phase).toBe('build');
    expect(s.wave).toBe(0);
    expect(s.towers.length).toBe(0);
    expect(s.enemies.length).toBe(0);
    expect(s.coins).toBe(startCoins);
    expect(s.hp).toBe(s.maxHp);
    expect(s.drainEvents().some(e => e.t === 'retry')).toBe(true);
  });

  it('重來後可以正常蓋塔開波，守住的地圖數保留', () => {
    const s = new Sim(2);
    s.levelsCleared = 1;
    lose(s);
    s.retryLevel();
    expect(s.levelsCleared).toBe(1);
    expect(s.build(0, s.loadout[0])).toBe(true);
    expect(s.startWave()).toBe(true);
    expect(s.wave).toBe(1);
  });

  it('拉霸機的強化不會帶到重來的那一局', () => {
    const s = new Sim(2);
    s.slotCurse.hp = 3; s.slotOpen = true;
    lose(s);
    s.retryLevel();
    expect(s.slotCurse).toEqual({ hp: 0, count: 0, speed: 0 });
    expect(s.slotOpen).toBe(false);
  });

  it('動態難度照輸一局放鬆', () => {
    const s = new Sim(2, undefined, 1.5);
    lose(s);
    const expected = s.nextRunPress();
    s.retryLevel();
    expect(s.press).toBeCloseTo(expected);
    expect(s.press).toBeLessThan(1.5);
  });
});
