// 平衡測試用的機器人玩家
import { Sim, mulberry32, TowerType } from './sim';
import { CommanderState, commanderAct, createCommanderState } from './commander';

const TYPES: TowerType[] = ['watergun', 'sprinkler', 'cannon'];

/** 新手：隨機蓋塔／升級，抽卡隨便選 */
export function noviceAct(sim: Sim, rnd: () => number) {
  if (sim.phase === 'card') { sim.pickCard(Math.floor(rnd() * sim.cardChoices.length)); return; }
  if (!sim.canAct()) return;
  for (let guard = 0; guard < 5; guard++) {
    const empty = sim.map.slots.map((_: any, i: number) => i).filter((i: number) => !sim.towerAt(i));
    const wantBuild = empty.length > 0 && (sim.towers.length < 4 || rnd() < 0.55);
    if (wantBuild) {
      const type = TYPES[Math.floor(rnd() * 3)];
      if (!sim.build(empty[Math.floor(rnd() * empty.length)], type)) break;
    } else {
      const ups = sim.towers.filter(t => t.level < 2);
      if (!ups.length) break;
      const t = ups[Math.floor(rnd() * ups.length)];
      if (!sim.upgrade(t.id, Math.floor(rnd() * 2))) break;
    }
  }
  if (sim.phase === 'build') sim.startWave();
}

/** 熟練：呼叫 AI 指揮官（commanderAct）依路徑覆蓋率與塔配比決策 */
export function expertAct(sim: Sim, state: CommanderState = createCommanderState()) {
  if (sim.phase === 'card') {
    commanderAct(sim, state);
    return;
  }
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

export function runGame(seed: number, policy: 'novice' | 'expert', speedDt = 1 / 30, data?: any) {
  const sim = new Sim(seed, data);
  const rnd = mulberry32(seed * 7919 + 13);
  const cmdState = createCommanderState();
  let t = 0, actTimer = 0;
  const actInterval = policy === 'expert' ? 0.5 : 1.5;
  while (sim.phase !== 'won' && sim.phase !== 'lost' && t < 3600) {
    actTimer -= speedDt;
    if (actTimer <= 0 || sim.phase === 'build' || sim.phase === 'card') {
      policy === 'novice' ? noviceAct(sim, rnd) : expertAct(sim, cmdState);
      actTimer = actInterval;
    }
    sim.step(speedDt); sim.drainEvents(); t += speedDt;
  }
  return { won: sim.phase === 'won', wave: sim.wave, hp: sim.hp, time: t, ...sim.stats, towers: sim.towers.length };
}
