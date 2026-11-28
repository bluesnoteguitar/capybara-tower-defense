import { Sim, Tower, TowerType } from './sim';

/** Cinderwatch 的理想配比：弓箭 .36、臼砲 .22、尖塔 .2、守衛 .22 */
/** 沒列在這裡的新塔用 0.15（機器人只用預設四塔跑平衡） */
const IDEAL_MIX: Partial<Record<TowerType, number>> = {
  watergun: 0.36,
  balloon: 0.22,
  bubble: 0.2,
  bath: 0.22,
};
/** 升級划算度：水槍升級多一位射手、澡堂多一位勇士，特別划算 */
const UP_GAIN: Partial<Record<TowerType, number>> = { watergun: 1.4, bath: 1.2 };
const zero = (): Record<string, number> => ({});

export interface CommanderState {
  nextThinkTime: number;
  wait: number;
  /** 每座塔近 10 秒內的接敵／洗淨活躍度紀錄 */
  activity: Map<number, { t: number; load: number }[]>;
}

export function createCommanderState(): CommanderState {
  return {
    nextThinkTime: 0,
    wait: 0,
    activity: new Map(),
  };
}

/** 計算指定座標與射程在目前地圖上的路徑覆蓋率（射程內路徑長度 ÷ 總路徑長） */
export function pathCoverage(sim: Sim, x: number, y: number, range: number): number {
  const path = sim.map.path;
  if (path.length < 2 || sim.pathLength <= 0) return 0;
  let covered = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, ay] = path[i];
    const [bx, by] = path[i + 1];
    const segLen = Math.hypot(bx - ax, by - ay);
    if (segLen <= 0) continue;
    const steps = Math.max(1, Math.ceil(segLen / 12));
    const ds = segLen / steps;
    for (let j = 0; j < steps; j++) {
      const t = (j + 0.5) / steps;
      const mx = ax + (bx - ax) * t;
      const my = ay + (by - ay) * t;
      if (Math.hypot(mx - x, my - y) <= range) covered += ds;
    }
  }
  return covered / sim.pathLength;
}

/** 計算塔位在路徑上的相對進度（0 = 起點，1 = 終點） */
function slotPathProgress(sim: Sim, x: number, y: number): number {
  const path = sim.map.path;
  if (path.length < 2 || sim.pathLength <= 0) return 0.5;
  let bestDist = Infinity;
  let bestAcc = 0;
  let acc = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, ay] = path[i];
    const [bx, by] = path[i + 1];
    const segLen = Math.hypot(bx - ax, by - ay);
    if (segLen <= 0) continue;
    const steps = Math.max(1, Math.ceil(segLen / 20));
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const px = ax + (bx - ax) * t;
      const py = ay + (by - ay) * t;
      const d = Math.hypot(px - x, py - y);
      if (d < bestDist) {
        bestDist = d;
        bestAcc = acc + segLen * t;
      }
    }
    acc += segLen;
  }
  return bestAcc / sim.pathLength;
}

function updateTowerActivity(sim: Sim, state: CommanderState) {
  const now = sim.time;
  for (const t of sim.towers) {
    const stats = sim.towerStats(t);
    let inRange = 0;
    for (const e of sim.enemies) {
      if (e.alive && Math.hypot(e.x - t.x, e.y - t.y) <= stats.range) {
        inRange++;
      }
    }
    let list = state.activity.get(t.id);
    if (!list) {
      list = [];
      state.activity.set(t.id, list);
    }
    if (inRange > 0) list.push({ t: now, load: inRange });
    while (list.length && now - list[0].t > 10) list.shift();
  }
}

function recentLoad(state: CommanderState, towerId: number): number {
  const list = state.activity.get(towerId);
  if (!list || !list.length) return 0;
  let sum = 0;
  for (const item of list) sum += item.load;
  return sum;
}

interface ActionOption {
  sc: number;
  cost: number;
  act: 'build' | 'up';
  type?: TowerType;
  slot?: number;
  tower?: Tower;
}

/**
 * AI 指揮官（參考 Cinderwatch 62-game.js）：
 * - 每 0.5 秒（模擬時間）評估所有蓋塔與升級選項並打分
 * - 買不起最高分選項時等待；等超過 9 秒則改選分數 ≥ 最高分 45% 的可負擔選項
 */
export function commanderAct(sim: Sim, state: CommanderState): boolean {
  if (!sim.canAct()) return false;
  if (sim.time < state.nextThinkTime) return false;
  state.nextThinkTime = sim.time + 0.5;

  updateTowerActivity(sim, state);

  const towers = sim.towers;
  const N = towers.length;
  const empty = sim.map.slots
    .map((_, i) => i)
    .filter(i => !sim.towerAt(i));

  const cnt = zero();
  for (const t of towers) cnt[t.type] = (cnt[t.type] ?? 0) + 1;

  const opts: ActionOption[] = [];

  for (const type of sim.loadout) {
    const def = sim.d.towers[type];
    const baseRange: number = def.levels[0].range;
    const cost: number = def.levels[0].cost;

    let need = (IDEAL_MIX[type] ?? 0.15) * (N + 1.6) - (cnt[type] ?? 0) + 0.35;
    if (type === 'watergun') need += N === 0 ? 1 : 0;
    if (type === 'balloon') need += N >= 2 && (cnt.balloon ?? 0) === 0 ? 0.5 : 0;
    if (type === 'bath') need += N >= 1 && (cnt.bath ?? 0) === 0 ? 0.9 : 0;
    if (need <= 0) continue;

    for (const slot of empty) {
      const [x, y] = sim.map.slots[slot];
      const cov = pathCoverage(sim, x, y, Math.max(baseRange, 155));
      let sc = need * (0.55 + cov * 0.5);

      const rel = slotPathProgress(sim, x, y);
      if (N < 2) sc *= 1 - Math.abs(rel - 0.42) * 0.6;

      // 勇士擋路 × 遠程輸出互補（Cinderwatch 的 guard 綜效）
      let syn = 0;
      for (const t of towers) {
        const d = Math.hypot(t.x - x, t.y - y);
        if (type === 'bath' && t.type !== 'bath' && d < sim.towerStats(t).range + 40) syn += 0.16;
        if (type !== 'bath' && t.type === 'bath' && d < baseRange + 30) syn += 0.2;
        if (t.type === type && d < 160) syn -= 0.12;
      }
      if (type === 'bath') {
        sc *= 0.8 + 0.5 * rel;
        for (const t of towers) if (t.type === 'bath' && Math.abs(t.rallyDist - sim.nearestDist(x, y)) < 240) syn -= 0.5;
      }
      sc *= 1 + syn;

      opts.push({ sc, cost, act: 'build', type, slot });
    }
  }

  for (const t of towers) {
    const cost = sim.upgradeCost(t);
    if (cost == null) continue;
    const use = Math.min(1, recentLoad(state, t.id) / 20);
    const sc =
      (0.6 + use * 0.9 + (t.level === 0 ? 0.18 : 0)) *
      (N >= 3 ? 1.55 : 0.75) *
      (empty.length === 0 ? 1.6 : 1) *
      (UP_GAIN[t.type] ?? 1) *
      (100 / cost);
    opts.push({ sc, cost, act: 'up', tower: t });
  }

  if (!opts.length) return false;
  opts.sort((a, b) => b.sc - a.sc);

  let pick = opts[0];
  if (pick.cost > sim.coins) {
    state.wait += 0.5;
    const threshold = state.wait > 9 ? 0.45 : 0.8;
    const aff = opts.find(o => o.cost <= sim.coins && o.sc >= pick.sc * threshold);
    if (!aff) return false;
    pick = aff;
  }

  state.wait = 0;
  if (pick.act === 'build' && pick.slot != null && pick.type) {
    return sim.build(pick.slot, pick.type);
  }
  if (pick.act === 'up' && pick.tower) {
    return sim.upgrade(pick.tower.id);
  }
  return false;
}
