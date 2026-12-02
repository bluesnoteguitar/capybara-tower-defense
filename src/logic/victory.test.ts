import { describe, it, expect } from 'vitest';
import { Sim } from './sim';

/** 快轉守住目前這張地圖的最後一波 */
function clearMap(s: Sim) {
  (s as any).setPhase('build');
  s.wave = s.totalWaves - 1;
  s.startWave();
  (s as any).spawnQueue = []; s.enemies = [];
  s.step(1 / 60);
}

describe('通關', () => {
  it('一輪有 5 張地圖', () => {
    expect(new Sim(1).mapCount).toBe(5);
  });

  it('守住第 4 張還沒通關，守住第 5 張發一次 victory', () => {
    const s = new Sim(1);
    s.level = 3; s.levelsCleared = 3;
    clearMap(s);
    expect(s.levelsCleared).toBe(4);
    expect(s.drainEvents().some(e => e.t === 'victory')).toBe(false);
    s.level = 4;
    clearMap(s);
    expect(s.levelsCleared).toBe(5);
    const v = s.drainEvents().find(e => e.t === 'victory');
    expect(v).toBeTruthy();
    expect(s.phase).toBe('clear');
  });

  it('第二輪再守住地圖不會重複通關', () => {
    const s = new Sim(1);
    s.level = 5; s.levelsCleared = 5;
    clearMap(s);
    expect(s.levelsCleared).toBe(6);
    expect(s.drainEvents().some(e => e.t === 'victory')).toBe(false);
  });

  it('同圖重來的次數會記下來', () => {
    const s = new Sim(1);
    expect(s.retries).toBe(0);
    s.startWave(); (s as any).setPhase('lost');
    s.retryLevel();
    s.startWave(); (s as any).setPhase('lost');
    s.retryLevel();
    expect(s.retries).toBe(2);
  });
});
