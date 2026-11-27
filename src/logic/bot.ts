// 平衡測試用的機器人玩家
import { Sim, mulberry32, TowerType } from './sim';

const TYPES: TowerType[] = ['watergun', 'sprinkler', 'cannon'];

/** 新手：隨機蓋塔／升級，抽卡隨便選 */
export function noviceAct(sim: Sim, rnd: () => number) {
  if (sim.phase === 'card') { sim.pickCard(Math.floor(rnd() * sim.cardChoices.length)); return; }
  if (!sim.canAct()) return;
  for (let guard = 0; guard < 5; guard++) {
    const empty = sim.d.map.slots.map((_: any, i: number) => i).filter((i: number) => !sim.towerAt(i));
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

/** 熟練：先水槍鋪場、中段補灑水器、後段水砲，優先升級；抽卡偏好傷害／射速 */
export function expertAct(sim: Sim) {
  if (sim.phase === 'card') {
    const pref = ['thick_e', 'refill_e', 'multi_e', 'thick_r', 'refill_r', 'multi_r', 'tank_e', 'thick_c', 'refill_c'];
    let best = 0, bestScore = 99;
    sim.cardChoices.forEach((c, i) => { const s = pref.indexOf(c.id); const sc = s < 0 ? 50 : s; if (sc < bestScore) { bestScore = sc; best = i; } });
    sim.pickCard(best); return;
  }
  if (!sim.canAct()) return;
  const order: [number, TowerType][] = [[2, 'watergun'], [4, 'sprinkler'], [5, 'watergun'], [1, 'cannon'], [8, 'watergun'], [6, 'sprinkler'], [3, 'cannon'], [7, 'watergun'], [9, 'cannon'], [0, 'watergun']];
  for (let guard = 0; guard < 6; guard++) {
    const up = sim.towers.find(t => t.level < 2 && sim.towers.length >= 3);
    if (up && sim.upgrade(up.id, up.type === 'watergun' ? 0 : up.type === 'sprinkler' ? 1 : 0)) continue;
    const next = order.find(([s]) => !sim.towerAt(s));
    if (next && sim.build(next[0], next[1])) continue;
    break;
  }
  if (sim.phase === 'build') sim.startWave();
}

export function runGame(seed: number, policy: 'novice' | 'expert', speedDt = 1 / 30, data?: any) {
  const sim = new Sim(seed, data);
  const rnd = mulberry32(seed * 7919 + 13);
  let t = 0, actTimer = 0;
  while (sim.phase !== 'won' && sim.phase !== 'lost' && t < 3600) {
    actTimer -= speedDt;
    if (actTimer <= 0 || sim.phase === 'build' || sim.phase === 'card') {
      policy === 'novice' ? noviceAct(sim, rnd) : expertAct(sim);
      actTimer = 1.5;
    }
    sim.step(speedDt); sim.drainEvents(); t += speedDt;
  }
  return { won: sim.phase === 'won', wave: sim.wave, hp: sim.hp, time: t, ...sim.stats, towers: sim.towers.length };
}
