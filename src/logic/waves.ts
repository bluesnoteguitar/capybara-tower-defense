import type { EnemyType } from './sim';

/** 怪物出場設定：[成本, 最少隻數, 最多隻數, 間隔秒, 解鎖波, 權重] */
export type RosterEntry = [number, number, number, number, number, number];
export type Roster = Record<string, RosterEntry>;

export interface WaveParams {
  totalWaves: number;
  bossWaves: number[];
  budgetBase: number;
  budgetPerWave: number;
  hpPerWave: number;
  newUnlockWeightMul: number;
  heavyCost: number;
  heavyCapPerWave: number;
  bossBudgetMul: number;
  /** Boss 血量倍率（一張地圖 5 波，Boss 前累積的金幣比較少） */
  bossHpMul?: number;
  /** 這張地圖的 Boss（依地區，見 levels.json 的 bosses） */
  bossType?: string;
  /** 這張地圖自己的小怪與第幾波開始出現（levels.json 的 minions）；沒給就用 roster 的解鎖波 */
  unlocks?: Record<string, number>;
  press: {
    enabled: boolean;
    min: number;
    max: number;
  };
}

export interface Spawn {
  at: number;
  type: EnemyType;
  hpMul: number;
  /** 拉霸機強化：血量變多、速度倍率 */
  buff?: boolean;
  spd?: number;
}

/**
 * 依預算與權重生成第 k 波（1 起算）的出怪佇列（參考 Cinderwatch 62-game.js）。
 * 純函式：只依賴傳入的 rng，同種子必定產出相同波次。
 */
export function generateWave(
  k: number,
  params: WaveParams,
  roster: Roster,
  rng: () => number,
  press = 1,
): Spawn[] {
  const q: Spawn[] = [];
  const isBoss = params.bossWaves.includes(k);
  let budget = (params.budgetBase + params.budgetPerWave * (k - 1)) * press * (isBoss ? params.bossBudgetMul : 1);
  const hpMul = 1 + params.hpPerWave * (k - 1);

  if (isBoss) {
    q.push({ at: 2.2, type: (params.bossType ?? 'okapika') as EnemyType, hpMul: hpMul * (params.bossHpMul ?? 1) });
  }

  const menu: [EnemyType, number, RosterEntry][] = [];
  for (const [ty, r] of Object.entries(roster)) {
    const unlock = params.unlocks ? params.unlocks[ty] : r[4];
    if (unlock == null) continue;
    const baseWeight = r[5];
    if (k >= unlock && baseWeight > 0) {
      const mul = k === unlock && k > 1 ? params.newUnlockWeightMul : 1;
      menu.push([ty as EnemyType, baseWeight * mul, r]);
    }
  }
  if (!menu.length) return q;

  const tot = menu.reduce((sum, item) => sum + item[1], 0);
  const cheapest = menu.reduce((best, cur) => (cur[2][0] < best[2][0] ? cur : best), menu[0]);
  const rr = (a: number, b: number) => a + rng() * (b - a);

  let t = 0.6;
  let heavy = 0;

  while (budget > 0) {
    let pick = rng() * tot;
    let chosen = menu[0];
    for (const item of menu) {
      pick -= item[1];
      if (pick <= 0) {
        chosen = item;
        break;
      }
    }

    let [type, , entry] = chosen;
    const isHeavy = entry[0] >= params.heavyCost;
    if ((isHeavy && heavy >= params.heavyCapPerWave) || entry[0] > budget + cheapest[2][0]) {
      type = cheapest[0];
      entry = cheapest[2];
    }

    const [cost, minN, maxN, gap] = entry;
    const count = Math.floor(rr(minN, maxN + 0.999));
    for (let i = 0; i < count && budget > 0; i++) {
      if (cost >= params.heavyCost && heavy >= params.heavyCapPerWave) break;
      q.push({ at: t, type, hpMul });
      t += gap * rr(0.8, 1.25);
      budget -= cost;
      if (cost >= params.heavyCost) heavy++;
    }
    t += rr(1.1, 2.3) * (isBoss ? 1.5 : 1);
  }

  q.sort((a, b) => a.at - b.at);
  return q;
}
