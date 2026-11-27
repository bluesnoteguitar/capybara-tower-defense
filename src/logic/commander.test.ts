import { describe, it, expect } from 'vitest';
import { Sim } from './sim';
import { runGame } from './bot';
import { commanderAct, createCommanderState, pathCoverage } from './commander';

describe('AI 指揮官', () => {
  it('pathCoverage 依 sim.map.path 計算且介於 0 到 1', () => {
    const s = new Sim(1);
    const [x, y] = s.map.slots[0];
    const cov = pathCoverage(s, x, y, 170);
    expect(cov).toBeGreaterThan(0);
    expect(cov).toBeLessThanOrEqual(1);
    expect(pathCoverage(s, -9999, -9999, 50)).toBe(0);
  });

  it('每 0.5 秒（模擬時間）才評估一次蓋塔或升級', () => {
    const s = new Sim(1);
    s.coins = 500;
    const st = createCommanderState();
    expect(commanderAct(s, st)).toBe(true);
    expect(s.towers.length).toBe(1);

    // 模擬時間尚未前進 0.5 秒時不會行動
    const spent1 = s.coins;
    s.step(0.2);
    expect(commanderAct(s, st)).toBe(false);
    expect(s.coins).toBe(spent1);

    // 經過 0.5 秒後再次行動
    s.step(0.35);
    expect(commanderAct(s, st)).toBe(true);
    expect(s.coins).toBeLessThan(spent1);
  });

  it('買不起最高分選項時先等，等超過 9 秒改選 >= 45% 分數的可負擔選項', () => {
    const s = new Sim(1);
    s.coins = 200;
    s.build(0, 'watergun');
    s.build(1, 'sprinkler');
    s.coins = 60; // 夠升級水槍(60)，不夠蓋水砲(90)或灑水器(70)
    const st = createCommanderState();

    // 等滿 9 秒前（wait <= 9），次高分未達 80% 門檻會繼續等
    for (let i = 0; i < 18; i++) {
      st.nextThinkTime = s.time;
      commanderAct(s, st);
      s.step(0.5);
    }
    expect(s.towers.length).toBe(2);
    expect(s.towers[0].level).toBe(0);

    // 超過 9 秒後觸發 45% 門檻，改選可負擔的選項（蓋水槍或升級）
    st.nextThinkTime = s.time;
    expect(commanderAct(s, st)).toBe(true);
    expect(s.towers.length === 3 || s.towers[0].level === 1).toBe(true);
  });

  it('抽卡優先選傷害或射速卡', () => {
    const s = new Sim(1);
    s.phase = 'card';
    const cards = s.d.cards.cards as any[];
    s.cardChoices = [
      cards.find(c => c.id === 'tank_c'),
      cards.find(c => c.id === 'thick_e'),
      cards.find(c => c.id === 'bounty_c'),
    ];
    const st = createCommanderState();
    expect(commanderAct(s, st)).toBe(true);
    expect(s.pickedCards['thick_e']).toBe(1);
  });

  it('同種子同結果（決定性）', () => {
    expect(runGame(77, 'expert')).toEqual(runGame(77, 'expert'));
  });
});
