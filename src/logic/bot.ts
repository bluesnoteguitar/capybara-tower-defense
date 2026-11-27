// 平衡測試用的機器人玩家
import { Sim, mulberry32, TOWER_TYPES } from './sim';
import { CommanderState, commanderAct, createCommanderState } from './commander';


/** 新手：隨機蓋塔／升級 */
export function noviceAct(sim: Sim, rnd: () => number) {
  if (!sim.canAct()) return;
  for (let guard = 0; guard < 5; guard++) {
    const empty = sim.map.slots.map((_: any, i: number) => i).filter((i: number) => !sim.towerAt(i));
    const wantBuild = empty.length > 0 && (sim.towers.length < 4 || rnd() < 0.55);
    if (wantBuild) {
      const type = TOWER_TYPES[Math.floor(rnd() * TOWER_TYPES.length)];
      if (!sim.build(empty[Math.floor(rnd() * empty.length)], type)) break;
    } else {
      const ups = sim.towers.filter(t => sim.upgradeCost(t) != null);
      if (!ups.length) break;
      const t = ups[Math.floor(rnd() * ups.length)];
      if (!sim.upgrade(t.id)) break;
    }
  }
  if (sim.phase === 'build') sim.startWave();
}

/** 熟練：呼叫 AI 指揮官（commanderAct）依路徑覆蓋率與塔配比決策 */
export function expertAct(sim: Sim, state: CommanderState = createCommanderState()) {
  if (!sim.canAct()) return;
  if (sim.phase === 'build') {
    state.nextThinkTime = sim.time;
    for (let guard = 0; guard < 6; guard++) {
      state.nextThinkTime = sim.time;
      if (!commanderAct(sim, state)) break;
    }
    sim.startWave();
    return;
  }
  commanderAct(sim, state);
}

/** 跑一局（一張地圖 10 波）：守住＝勝 */
export function runGame(seed: number, policy: 'novice' | 'expert', speedDt = 1 / 30, data?: any) {
  const sim = new Sim(seed, data);
  const rnd = mulberry32(seed * 7919 + 13);
  const cmdState = createCommanderState();
  let t = 0, actTimer = 0;
  const actInterval = policy === 'expert' ? 0.5 : 1.5;
  while (sim.levelsCleared === 0 && sim.phase !== 'lost' && t < 3600) {
    actTimer -= speedDt;
    if (actTimer <= 0 || sim.phase === 'build') {
      policy === 'novice' ? noviceAct(sim, rnd) : expertAct(sim, cmdState);
      actTimer = actInterval;
    }
    sim.step(speedDt); sim.drainEvents(); t += speedDt;
  }
  return { won: sim.levelsCleared > 0, wave: sim.wave, hp: sim.hp, time: t, ...sim.stats, towers: sim.towers.length };
}
