import { describe, it, expect } from 'vitest';
import { generateWave } from './waves';
import { Sim, defaultData, mulberry32 } from './sim';
import rosterData from '../../data/roster.json';
import wavesData from '../../data/waves.json';

describe('預算制波次生成器', () => {
  it('同種子同結果', () => {
    const a = generateWave(5, wavesData, rosterData as any, mulberry32(12345), 1);
    const b = generateWave(5, wavesData, rosterData as any, mulberry32(12345), 1);
    expect(a).toEqual(b);
  });

  it('未解鎖的怪不會出現', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const w1 = generateWave(1, wavesData, rosterData as any, mulberry32(seed), 1);
      expect(w1.every(s => s.type === 'clean')).toBe(true);

      const w2 = generateWave(2, wavesData, rosterData as any, mulberry32(seed), 1);
      expect(w2.some(s => s.type === 'full')).toBe(false);
    }
  });

  it('每波總成本不超過預算加上最貴怪成本', () => {
    const maxCost = Math.max(...Object.values(rosterData).map(r => r[0]));
    for (let k = 1; k <= wavesData.totalWaves; k++) {
      const isBoss = wavesData.bossWaves.includes(k);
      const budget = (wavesData.budgetBase + wavesData.budgetPerWave * (k - 1)) * (isBoss ? wavesData.bossBudgetMul : 1);
      const q = generateWave(k, wavesData, rosterData as any, mulberry32(k * 97), 1);
      const totalCost = q
        .filter(s => s.type !== 'okapika')
        .reduce((sum, s) => sum + (rosterData as any)[s.type][0], 0);
      expect(totalCost).toBeLessThanOrEqual(budget + maxCost);
    }
  });

  it('Boss 波包含 okapika', () => {
    const q = generateWave(wavesData.bossWaves[0], wavesData, rosterData as any, mulberry32(7), 1);
    expect(q.some(s => s.type === 'okapika')).toBe(true);
  });

  it('hpMul 依波次套用到生成敵人', () => {
    const q = generateWave(4, wavesData, rosterData as any, mulberry32(1), 1);
    const expectedMul = 1 + wavesData.hpPerWave * 3;
    expect(q.every(s => s.hpMul === expectedMul)).toBe(true);

    const s = new Sim(1);
    (s as any).spawn('clean', expectedMul);
    expect(s.enemies[0].maxHp).toBeCloseTo(defaultData.enemies.clean.hp * expectedMul);
  });

  it('press 關閉時維持 1；開啟時依漏怪數調整並夾在上下限', () => {
    // 關閉時不變
    const dataOff = { ...defaultData, waves: { ...defaultData.waves, press: { ...defaultData.waves.press, enabled: false } } };
    const sOff = new Sim(1, dataOff);
    sOff.startWave();
    while (sOff.phase === 'wave') sOff.step(1 / 60);
    expect(sOff.press).toBe(1);

    // 開啟時：0 漏 ×1.17、3–5 ×0.9、>=6 ×0.8
    const dataOn = {
      ...defaultData,
      waves: { ...defaultData.waves, press: { enabled: true, min: 0.6, max: 2.2 } },
    };
    const sZero = new Sim(1, dataOn);
    sZero.build(1, 'watergun');
    sZero.build(2, 'watergun');
    sZero.startWave();
    while (sZero.phase === 'wave') sZero.step(1 / 60);
    expect(sZero.press).toBeCloseTo(1.17);

    // 模擬 >= 6 漏怪
    const sLeak = new Sim(1, dataOn);
    sLeak.startWave();
    (sLeak as any).spawnQueue = [];
    sLeak.enemies = [];
    (sLeak as any).waveLeaks = 6;
    sLeak.step(1 / 60);
    expect(sLeak.press).toBeCloseTo(0.8);

    // 模擬 3–5 漏怪
    const sMid = new Sim(1, dataOn);
    sMid.startWave();
    (sMid as any).spawnQueue = [];
    sMid.enemies = [];
    (sMid as any).waveLeaks = 4;
    sMid.step(1 / 60);
    expect(sMid.press).toBeCloseTo(0.9);

    // 上下限夾制
    const sClamp = new Sim(1, dataOn);
    sClamp.press = 2.1;
    sClamp.startWave();
    (sClamp as any).spawnQueue = [];
    sClamp.enemies = [];
    (sClamp as any).waveLeaks = 0;
    sClamp.step(1 / 60);
    expect(sClamp.press).toBe(2.2);
  });
});
