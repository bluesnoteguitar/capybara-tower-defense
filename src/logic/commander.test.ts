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

  it('買不起最高分選項時先等，低於 45% 分數的選項即使等很久也不選', () => {
    const s = new Sim(1);
    s.coins = 200;
    s.build(0, 'watergun');
    s.build(1, 'bubble');
    s.build(2, 'bath');
    s.coins = 50; // 只夠蓋水槍(50)，不夠升級(65)或蓋其他塔
    const st = createCommanderState();

    // 等滿 9 秒前（wait <= 9），次高分未達 80% 門檻會繼續等
    for (let i = 0; i < 18; i++) {
      st.nextThinkTime = s.time;
      commanderAct(s, st);
      s.step(0.5);
    }
    expect(s.towers.length).toBe(3);
    expect(s.towers[0].level).toBe(0);

    // 超過 9 秒後門檻降到 45%；蓋水槍只有升級水槍分數的約 30%，所以仍然存錢
    st.nextThinkTime = s.time;
    expect(commanderAct(s, st)).toBe(false);
    // 存到升級費用就立刻升級
    s.coins = 65;
    st.nextThinkTime = s.time;
    expect(commanderAct(s, st)).toBe(true);
    expect(s.towers[0].level).toBe(1);
  });

  // 跑兩整局；A23 移植 Cinderwatch 地圖後路線變長，雲端 CI 上會超過預設 5 秒，放寬逾時（驗證內容不變）
  it('同種子同結果（決定性）', () => {
    expect(runGame(77, 'expert')).toEqual(runGame(77, 'expert'));
  }, 30_000);
});
