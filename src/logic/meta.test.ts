import { describe, it, expect } from 'vitest';
import { defaultData } from './sim';
import { emptyMeta, applyEvents, unlockedTowers, unlockProgress, newlyUnlocked, sanitizeMeta, collected } from './meta';

describe('局外成長', () => {
  it('一開始只有原本四塔', () => {
    expect(unlockedTowers(emptyMeta(), defaultData)).toEqual(['watergun', 'balloon', 'bubble', 'bath']);
  });
  it('事件累積圖鑑、洗乾淨數、守住地圖、Boss', () => {
    let m = emptyMeta();
    m = applyEvents(m, [
      { t: 'newFoe', type: 'pup' }, { t: 'clean', id: 1, x: 0, y: 0, reward: 1, type: 'pup' },
      { t: 'clean', id: 2, x: 0, y: 0, reward: 1, type: 'queen' }, { t: 'levelClear', level: 0 },
    ], defaultData);
    expect(m.bestiary.pup).toEqual({ seen: 1, cleaned: 1 });
    expect(m.cleaned).toBe(2); expect(m.mapsCleared).toBe(1); expect(m.bosses).toEqual(['queen']);
    expect(collected(m)).toBe(2);
    expect(unlockedTowers(m, defaultData)).toContain('sprinkler');
    expect(newlyUnlocked(m, defaultData)).toEqual(['sprinkler']);
  });
  it('解鎖進度：累計洗乾淨 400 隻開高壓水柱', () => {
    const m = { ...emptyMeta(), cleaned: 399 };
    expect(unlockProgress(m, defaultData, 'hose')).toMatchObject({ done: false, now: 399, need: 400 });
    expect(unlockProgress({ ...m, cleaned: 400 }, defaultData, 'hose').done).toBe(true);
  });
  it('壞掉的存檔不會讓遊戲當掉', () => {
    expect(sanitizeMeta('亂碼')).toEqual(emptyMeta());
    expect(sanitizeMeta({ cleaned: 'x', bosses: [1, 'okapika'] })).toMatchObject({ cleaned: 0, bosses: ['okapika'] });
  });
});
