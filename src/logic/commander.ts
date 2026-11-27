import { Sim, Tower, TowerType } from './sim';

const TOWER_TYPES: TowerType[] = ['watergun', 'sprinkler', 'cannon'];

const IDEAL_MIX: Record<TowerType, number> = {
  watergun: 0.45,
  sprinkler: 0.30,
  cannon: 0.25,
};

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

function chooseCard(sim: Sim): number {
  const cnt: Record<TowerType, number> = { watergun: 0, sprinkler: 0, cannon: 0 };
  for (const t of sim.towers) cnt[t.type]++;

  const baseScore: Record<string, number> = {
    thick_e: 100,
    refill_e: 96,
    multi_e: 92,
    thick_r: 86,
    refill_r: 82,
    multi_r: 78,
    thick_c: 72,
    refill_c: 68,
    press_r: 64,
    ice_r: 60,
    tank_e: 56,
    press_c: 52,
    tank_r: 46,
    bubble_e: 42,
    bounty_c: 38,
    tank_c: 34,
  };

  let bestIdx = 0;
  let bestScore = -1;
  sim.cardChoices.forEach((c, i) => {
    let sc = baseScore[c.id] ?? 30;
    if ((c.id === 'multi_e' || c.id === 'multi_r') && cnt.watergun >= 2) sc += 14;
    if ((c.id === 'press_r' || c.id === 'press_c') && cnt.cannon >= 1) sc += 14;
    if (c.id === 'bubble_e' && sim.hp < sim.maxHp * 0.5) sc += 30;
    if (sc > bestScore) {
      bestScore = sc;
      bestIdx = i;
    }
  });
  return bestIdx;
}

function preferredBranch(t: Tower): number {
  if (t.type === 'watergun') return 0; // 連射
  if (t.type === 'sprinkler') return 1; // 冷水減速
  return 0; // 巨砲
}

interface ActionOption {
  sc: number;
  cost: number;
  act: 'build' | 'up';
  type?: TowerType;
  slot?: number;
  tower?: Tower;
  branch?: number;
}

/**
 * AI 指揮官（參考 Cinderwatch 62-game.js）：
 * - 抽卡階段依目前塔配置挑選最有利的卡（傷害、射速優先）
 * - 每 0.5 秒（模擬時間）評估所有蓋塔與升級選項並打分
 * - 買不起最高分選項時等待；等超過 9 秒則改選分數 ≥ 最高分 45% 的可負擔選項
 */
export function commanderAct(sim: Sim, state: CommanderState): boolean {
  if (sim.phase === 'card') {
    if (!sim.cardChoices.length) return false;
    return sim.pickCard(chooseCard(sim));
  }
  if (!sim.canAct()) return false;
  if (sim.time < state.nextThinkTime) return false;
  state.nextThinkTime = sim.time + 0.5;

  updateTowerActivity(sim, state);

  const towers = sim.towers;
  const N = towers.length;
  const empty = sim.map.slots
    .map((_, i) => i)
    .filter(i => !sim.towerAt(i));

  const cnt: Record<TowerType, number> = { watergun: 0, sprinkler: 0, cannon: 0 };
  for (const t of towers) cnt[t.type]++;

  const opts: ActionOption[] = [];

  for (const type of TOWER_TYPES) {
    const def = sim.d.towers[type];
    const baseRange: number = def.levels[0].range;
    const cost: number = def.levels[0].cost;

    let need = IDEAL_MIX[type] * (N + 1.6) - cnt[type] + 0.35;
    if (type === 'watergun' && cnt.watergun < 2) need += 0.8;
    if (type === 'sprinkler' && N >= 2 && cnt.sprinkler === 0) need += 0.6;
    if (type === 'cannon' && N >= 2 && cnt.cannon === 0) need += 0.5;
    if (need <= 0) continue;

    for (const slot of empty) {
      const [x, y] = sim.map.slots[slot];
      const cov = pathCoverage(sim, x, y, Math.max(baseRange, 155));
      let sc = need * (0.55 + cov * 0.5);

      const rel = slotPathProgress(sim, x, y);
      if (N < 2) sc *= 1 - Math.abs(rel - 0.42) * 0.6;

      let syn = 0;
      for (const t of towers) {
        const d = Math.hypot(t.x - x, t.y - y);
        if (type === 'sprinkler' && t.type !== 'sprinkler' && d < sim.towerStats(t).range + 20) syn += 0.14;
        if (type !== 'sprinkler' && t.type === 'sprinkler' && d < baseRange + 20) syn += 0.18;
        if (t.type === type && d < 120) syn -= 0.12;
      }
      if (type === 'sprinkler') {
        sc *= 0.85 + 0.35 * rel;
        for (const t of towers) {
          if (t.type === 'sprinkler' && Math.hypot(t.x - x, t.y - y) < 140) syn -= 0.35;
        }
      }
      sc *= 1 + syn;

      opts.push({ sc, cost, act: 'build', type, slot });
    }
  }

  for (const t of towers) {
    if (t.level >= 2) continue;
    const branch = preferredBranch(t);
    const cost = sim.upgradeCost(t, branch);
    if (cost == null) continue;
    const use = Math.min(1, recentLoad(state, t.id) / 20);
    const sc =
      (0.6 + use * 0.9 + (t.level === 0 ? 0.18 : 0)) *
      (N >= 3 ? 1.55 : 0.75) *
      (empty.length === 0 ? 1.6 : 1) *
      (100 / cost);
    opts.push({ sc, cost, act: 'up', tower: t, branch });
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
    return sim.upgrade(pick.tower.id, pick.branch ?? 0);
  }
  return false;
}
