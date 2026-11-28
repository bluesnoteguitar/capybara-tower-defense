// 局外成長（純規則，不碰畫面、不碰 localStorage）：怪物圖鑑、累計紀錄、新塔解鎖。
// 畫面層負責存檔，這裡只提供「從事件更新紀錄」與「算出解鎖了哪些塔」。
import type { GameData, SimEvent, TowerType } from './sim';

export interface Meta {
  version: 1;
  /** 每種怪物：看過幾次（登場）、洗乾淨幾隻 */
  bestiary: Record<string, { seen: number; cleaned: number }>;
  /** 累計洗乾淨幾隻 */
  cleaned: number;
  /** 累計守住幾張地圖 */
  mapsCleared: number;
  /** 打倒過的 Boss 種類 */
  bosses: string[];
  /** 已經提示過「新塔解鎖」的塔（避免重複跳通知） */
  announced: string[];
}

export const emptyMeta = (): Meta => ({ version: 1, bestiary: {}, cleaned: 0, mapsCleared: 0, bosses: [], announced: [] });

/** 讀存檔時用：缺欄位補預設、型別不對就當空的 */
export function sanitizeMeta(raw: unknown): Meta {
  const m = emptyMeta();
  if (!raw || typeof raw !== 'object') return m;
  const r = raw as any;
  if (r.bestiary && typeof r.bestiary === 'object') for (const [k, v] of Object.entries<any>(r.bestiary)) m.bestiary[k] = { seen: +v?.seen || 0, cleaned: +v?.cleaned || 0 };
  m.cleaned = +r.cleaned || 0;
  m.mapsCleared = +r.mapsCleared || 0;
  if (Array.isArray(r.bosses)) m.bosses = r.bosses.filter((x: any) => typeof x === 'string');
  if (Array.isArray(r.announced)) m.announced = r.announced.filter((x: any) => typeof x === 'string');
  return m;
}

/** 依一批事件更新紀錄（回傳新物件，不改原本的） */
export function applyEvents(meta: Meta, events: SimEvent[], data: GameData): Meta {
  const m: Meta = { ...meta, bestiary: { ...meta.bestiary }, bosses: [...meta.bosses] };
  const entry = (t: string) => (m.bestiary[t] = { ...(m.bestiary[t] ?? { seen: 0, cleaned: 0 }) });
  for (const e of events) {
    if (e.t === 'newFoe') entry(e.type).seen++;
    else if (e.t === 'clean') {
      entry(e.type).cleaned++; m.cleaned++;
      if (data.enemies[e.type]?.boss && !m.bosses.includes(e.type)) m.bosses.push(e.type);
    } else if (e.t === 'levelClear') m.mapsCleared++;
  }
  return m;
}

/** 圖鑑收集數：洗乾淨過至少一隻的種類數 */
export const collected = (m: Meta) => Object.values(m.bestiary).filter(b => b.cleaned > 0).length;

/** 某座塔的解鎖進度：目前值、門檻、說明；沒有 unlock 欄位的塔一開始就有 */
export function unlockProgress(m: Meta, data: GameData, type: TowerType) {
  const u = data.towers[type].unlock as { type: string; n: number; text: string } | undefined;
  if (!u) return { done: true, now: 0, need: 0, text: '' };
  const now = u.type === 'mapsCleared' ? m.mapsCleared : u.type === 'cleaned' ? m.cleaned : u.type === 'bosses' ? m.bosses.length : u.type === 'bestiary' ? collected(m) : 0;
  return { done: now >= u.n, now: Math.min(now, u.n), need: u.n, text: u.text };
}

/** 目前可以選來出戰的塔 */
export function unlockedTowers(m: Meta, data: GameData): TowerType[] {
  return (Object.keys(data.towers) as TowerType[]).filter(t => unlockProgress(m, data, t).done);
}

/** 這次新解鎖、還沒通知過的塔（通知後由呼叫端把它們加進 announced） */
export function newlyUnlocked(m: Meta, data: GameData): TowerType[] {
  return unlockedTowers(m, data).filter(t => data.towers[t].unlock && !m.announced.includes(t));
}
