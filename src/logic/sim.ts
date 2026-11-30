// 純規則層：不得 import three 或任何畫面程式。所有數值來自 data/*.json。
// Cinderwatch 結構：一局＝一張地圖、5 波（data/waves.json 的 totalWaves）、最後一波 Boss；守住後地圖碎裂，換下一張更難的地圖。
// 每張地圖有自己的小怪（data/levels.json 的 minions）。
import towersData from '../../data/towers.json';
import enemiesData from '../../data/enemies.json';
import wavesData from '../../data/waves.json';
import rosterData from '../../data/roster.json';
import mapData from '../../data/map.json';
import levelsData from '../../data/levels.json';
import slotsData from '../../data/slots.json';
import { mulberry32 } from './sim-rng';
import { generateLayout, MapDef } from './layout';
import { generateWave, Spawn } from './waves';
export { mulberry32 };

export type TowerType = keyof typeof towersData;
export type EnemyType = keyof typeof enemiesData;
export const TOWER_TYPES = Object.keys(towersData) as TowerType[];
/** 一局最多帶幾種塔（Cinderwatch 四塔）；預設帶最前面四種 */
export const LOADOUT_SIZE = 4;
export const DEFAULT_LOADOUT = TOWER_TYPES.slice(0, LOADOUT_SIZE);
/** clear＝守住、crumble＝地圖碎裂、rise＝新地圖組起（Cinderwatch 的關卡轉場） */
export type Phase = 'build' | 'wave' | 'clear' | 'crumble' | 'rise' | 'lost';

export interface GameData {
  towers: any; enemies: any; waves: any; roster: any; map: any; levels: any;
  /** 惡搞拉霸機（可省略＝不開） */ slots?: any;
}
export const defaultData: GameData = {
  towers: towersData, enemies: enemiesData, waves: wavesData, roster: rosterData, map: mapData, levels: levelsData, slots: slotsData,
};

/** 拉霸機獎項：nothing 銘謝惠顧、coins 金幣、orange 補橘子、upgrade 免費升一座塔、buff 下一波強化一隻怪、jackpot 大獎 */
export type SlotPrize = 'nothing' | 'coins' | 'orange' | 'upgrade' | 'buff' | 'jackpot';
export const SLOT_PRIZES: SlotPrize[] = ['nothing', 'coins', 'orange', 'upgrade', 'buff', 'jackpot'];
/** 一次拉霸的結果：prize＝抽到的獎、got＝實際給的（升級沒塔可升、橘子已滿時改給金幣） */
export interface SlotResult {
  prize: SlotPrize; got: SlotPrize; coins: number; oranges: number; towerId: number | null;
  /** 抽到髒卡皮時是哪一種強化：hp 血量變多、count 多出幾隻、speed 跑更快 */
  curse: SlotCurse | null;
}
export type SlotCurse = 'hp' | 'count' | 'speed';
export const SLOT_CURSES: SlotCurse[] = ['hp', 'count', 'speed'];

export interface Enemy {
  id: number; type: EnemyType; hp: number; maxHp: number;
  dist: number; x: number; y: number;
  slow: number; slowTime: number;
  boss: boolean;
  dashState: 'walk' | 'warn' | 'dash' | 'stun';
  dashTimer: number; dashDamageAcc: number;
  /** 正在跟牠互毆的勇士 id（被擋住） */
  foe: number | null;
  /** 有幾位勇士鎖定牠 */
  engaged: number;
  atkCd: number;
  /** 生成時的血量倍率（分裂出的小怪沿用） */
  hpMul: number;
  /** 跳跳蛙的跳躍相位 0–1；鑽泥卡皮是否在泥裡；上次被打的時間（回血用）；加速光環 */
  hop: number; eth: boolean; ghostT: number; lastHit: number; haste: number;
  /** 飛行（不走地面）：水球、勇士碰不到 */
  fly: boolean;
  /** 被拉霸機強化過血量（畫面放大） */
  buff: boolean;
  /** 移動速度倍率（拉霸機的加速強化，平常 1） */
  spd: number;
  /** Boss 技能（跺地、召喚）倒數 */
  skillT: number;
  alive: boolean;
}

export interface Tower {
  id: number; type: TowerType; slot: number; x: number; y: number;
  /** 0、1、2＝Lv1～Lv3 */
  level: number;
  cooldown: number; spent: number; angle: number;
  /** 勇士澡堂：集合點在路上的距離、補兵倒數 */
  rallyDist: number; respawn: number;
  /** 第一次湊滿勇士前快速出兵 */
  filled: boolean;
  /** 被雪原巨卡皮凍住的剩餘秒數（凍住時不攻擊、不補兵） */
  frozen: number;
  /** Lv3 選的分支（0／1），還沒到 Lv3 是 -1 */
  branch: number;
  /** 附近蒸氣房給的射速加成（每幀重算） */
  boost: number;
}

/** 搓澡勇士（Cinderwatch 的守衛步兵）：站上小路擋住卡皮、當場刷洗 */
export interface Soldier {
  id: number; towerId: number; slot: number;
  x: number; y: number; hp: number; maxHp: number; damage: number;
  target: number | null; cd: number; fighting: boolean; alive: boolean;
}

export interface Projectile {
  id: number; kind: 'bullet' | 'lob'; x: number; y: number;
  vx: number; vy: number; speed: number; damage: number;
  targetId: number | null; life: number; towerType: TowerType;
  /** 拋物線水球：起點、落點、經過時間、總飛行時間、潑濕半徑 */
  x0: number; y0: number; tx: number; ty: number; t: number; T: number; splash: number;
}

/** 一隻 Boss 從出場到被洗乾淨或撞樹的紀錄 */
export interface BossRecord {
  type: EnemyType; level: number; mapName: string; press: number;
  /** 'clean'＝被洗乾淨、'leak'＝撞到樹 */ result: 'clean' | 'leak';
  /** 存活秒數、最遠走到路線的比例、剩餘血量比例（撞樹時） */ time: number; maxPath: number; hpLeft: number;
  towers: number; towerSpent: number;
}

export type SimEvent =
  | { t: 'fire'; id: number; angle: number }
  | { t: 'lob'; id: number; x0: number; y0: number; x1: number; y1: number; T: number }
  | { t: 'splash'; x: number; y: number; r: number }
  | { t: 'chain'; id: number; pts: [number, number][] }
  | { t: 'hit'; x: number; y: number }
  | { t: 'clean'; id: number; x: number; y: number; reward: number; type: EnemyType }
  | { t: 'treeHit'; dmg: number; blocked: boolean }
  | { t: 'dashWarn'; id: number }
  | { t: 'stun'; id: number }
  | { t: 'soldierSpawn'; id: number; towerId: number }
  | { t: 'strike'; x: number; y: number; byMan: boolean }
  | { t: 'soldierDie'; id: number; x: number; y: number }
  | { t: 'waveEnd'; wave: number }
  | { t: 'levelClear'; level: number }
  | { t: 'newFoe'; type: EnemyType }
  | { t: 'explode'; x: number; y: number; r: number }
  | { t: 'split'; x: number; y: number }
  | { t: 'stomp'; id: number; x: number; y: number; r: number; towers: number[] }
  | { t: 'summon'; id: number; x: number; y: number; type: EnemyType }
  | { t: 'bossIntro'; id: number; type: EnemyType }
  | { t: 'bossRoar'; id: number }
  | { t: 'bossEnd'; record: BossRecord }
  | { t: 'pulse'; id: number; x: number; y: number; r: number }
  | { t: 'beam'; id: number; x0: number; y0: number; x1: number; y1: number }
  | { t: 'income'; id: number; x: number; y: number; amount: number; heal: number }
  | { t: 'retry'; level: number }
  | { t: 'slotOpen' }
  | { t: 'slot'; result: SlotResult }
  | { t: 'slotClose' }
  | { t: 'buffSpawn'; id: number; type: EnemyType; kind: SlotCurse }
  | { t: 'phase'; phase: Phase };

const SOLDIER_SPEED = 90; // px/秒
const SOLDIER_RAD = 12;
const SOLDIER_ATK = 0.9; // 秒／刀

export class Sim {
  d: GameData;
  rng: () => number;
  phase: Phase = 'build';
  /** 目前階段已經過的秒數（轉場動畫依此計算，維持決定性） */
  phaseT = 0;
  /** 第幾張地圖（0 起算），每守住一張 +1，越後面越難 */
  level = 0;
  /** 本次遊玩守住了幾張地圖 */
  levelsCleared = 0;
  map: MapDef;
  readonly seed: number;
  time = 0;
  wave = 0; // 本張地圖已開始的波數（1-based 進行中）
  coins: number;
  hp: number; maxHp: number;
  enemies: Enemy[] = [];
  towers: Tower[] = [];
  soldiers: Soldier[] = [];
  projectiles: Projectile[] = [];
  events: SimEvent[] = [];
  /** 動態難度壓力值（Cinderwatch 的 G.press）：打得好就加壓、漏怪就放水 */
  press = 1;
  /** 距離自動開下一波的秒數（Cinderwatch 的 nextIn）；小於 0 表示不自動 */
  nextIn = -1;
  private spawnQueue: Spawn[] = [];
  private waveTime = 0;
  private waveLeaks = 0;
  private nextId = 1;
  private segs: { x0: number; y0: number; x1: number; y1: number; len: number; start: number }[] = [];
  pathLength = 0;
  stats = { cleaned: 0, leaked: 0, damageTaken: 0, coinsEarned: 0 };
  /** 這次遊玩已經登場過的怪物（第一次登場時發 newFoe 事件，畫面顯示說明） */
  seen = new Set<string>();
  /** 製作人模式：無敵（橘子樹不扣）、指定 Boss；正式遊玩不會開 */
  dev: { god: boolean; boss: EnemyType | null } = { god: false, boss: null };
  /** 每隻 Boss 的戰果紀錄（製作人模式看 Boss 難度用） */
  bossLog: BossRecord[] = [];
  /** 拉霸機是否開著（每波結束出現；自行取消或金幣不足才關） */
  slotOpen = false;
  /** 下一波累積的強化（拉霸機抽到髒卡皮）：血量變多幾隻、多出幾批、加速幾隻 */
  slotCurse: Record<SlotCurse, number> = { hp: 0, count: 0, speed: 0 };
  /** 拉霸機專用亂數：跟波次亂數分開，玩不玩拉霸都不會改變出怪 */
  private slotRng: () => number;
  private bossNow: { id: number; type: EnemyType; t0: number; maxPath: number; maxHp: number } | null = null;

  /** carryPress：上一局輸掉時帶過來的壓力值（Cinderwatch：輸了 ×0.85、最低 0.8） */
  /** 這一局帶出戰的塔（開局後不能換，換地圖也沿用） */
  readonly loadout: TowerType[];
  /** 全體怪物移動速度倍率（data/levels.json 的 enemySpeedMul；路線改成大 U 後變短，用它補回怪物在路上的時間） */
  get speedMul(): number { return this.d.levels?.enemySpeedMul ?? 1; }

  constructor(seed = 1, data: GameData = defaultData, carryPress = 1, loadout: TowerType[] = DEFAULT_LOADOUT) {
    this.d = data;
    this.rng = mulberry32(seed);
    this.slotRng = mulberry32((seed ^ 0x5107) >>> 0);
    this.seed = seed;
    this.press = data.waves.press?.enabled ? carryPress : 1;
    const lo = [...new Set(loadout)].filter(t => data.towers[t]).slice(0, LOADOUT_SIZE);
    this.loadout = lo.length ? lo : DEFAULT_LOADOUT;
    this.hp = this.maxHp = data.map.treeHp;
    this.coins = 0;
    this.map = this.makeMap(0);
    this.loadMap(this.map);
    this.resetLevel();
  }

  /** 每張地圖開局：金幣重置（Cinderwatch：300＋80×關）、橘子樹補滿、波數歸零 */
  private resetLevel() {
    this.coins = this.d.waves.startCoins + (this.d.levels?.coinsPerLevel ?? 0) * this.level;
    // 換地圖時壓力值往 1 拉回一部分（第一張地圖不動，保留上一局帶過來的值）
    const P = this.d.waves.press;
    if (P?.enabled && this.level > 0) this.press += (1 - this.press) * (P.levelPull ?? 0.5);
    this.hp = this.maxHp;
    this.wave = 0;
    this.nextIn = this.autoCfg ? this.autoCfg.firstDelay : -1;
  }

  private makeMap(level: number): MapDef {
    const L = this.d.levels;
    if (!L?.generated) return this.d.map;
    const names: string[] = L.names;
    return generateLayout(this.seed, level, names[level % names.length], this.d.map.treeHp, undefined, L.mirrorChance ?? 0.5);
  }

  private loadMap(map: MapDef) {
    this.map = map;
    this.segs = [];
    const p = map.path;
    let acc = 0;
    for (let i = 0; i < p.length - 1; i++) {
      const [x0, y0] = p[i], [x1, y1] = p[i + 1];
      const len = Math.hypot(x1 - x0, y1 - y0);
      this.segs.push({ x0, y0, x1, y1, len, start: acc });
      acc += len;
    }
    this.pathLength = acc;
  }

  private get autoCfg() { const a = this.d.waves.auto; return a?.enabled ? a : null; }
  private armNext(delay: number) { this.nextIn = this.autoCfg ? delay : -1; }

  /** 提早叫下一波：剩幾秒就給（秒數 × earlyBonusPerSec）金幣，回傳獎勵 */
  callEarly(): number {
    if (this.phase !== 'build') return 0;
    const a = this.autoCfg;
    const bonus = a && this.nextIn > 0.4 ? Math.round(this.nextIn * a.earlyBonusPerSec) : 0;
    if (!this.startWave()) return 0;
    this.coins += bonus; this.stats.coinsEarned += bonus;
    return bonus;
  }

  get levelName() { return this.map.name; }
  /** 這張地圖的專屬 Boss（依地區輪替） */
  get bossType(): EnemyType {
    if (this.dev.boss) return this.dev.boss;
    const b: string[] = this.d.levels?.bosses ?? ['okapika'];
    return b[this.level % b.length] as EnemyType;
  }
  get totalWaves() { return this.d.waves.totalWaves; }
  /** 這張地圖自己的小怪（類型 → 第幾波開始出現）；資料沒設定時回傳 null＝全部小怪照 roster 解鎖 */
  get minions(): Record<string, number> | null {
    const M = this.d.levels?.minions;
    return M?.length ? M[this.level % M.length] : null;
  }
  /** 橘子樹剩幾顆橘子（＝生命數，Cinderwatch 的 lives）：撞一下扣幾顆就顯示幾顆 */
  get oranges() { return Math.max(0, Math.ceil(this.hp)); }
  /** 本波剩餘怪物數（尚未出場＋場上存活，含分裂與召喚） */
  get remaining(): number {
    let n = this.spawnQueue.length;
    for (const e of this.enemies) if (e.alive) n++;
    return n;
  }
  /** 這一波普通怪的血量倍率（相對這張地圖第 1 波）：波數成長 × 動態難度；畫面開波時顯示給玩家看。
   *  不含地圖倍率：各地圖小怪基礎血量不同，倍率數字跨地圖比較沒有意義（換地圖改顯示 mapStars） */
  get waveStrength(): number {
    const w = Math.max(1, this.wave), P = this.d.waves.press;
    const ph = P?.enabled ? 1 - (P.hpWeight ?? 0) + (P.hpWeight ?? 0) * this.press : 1;
    return (1 + this.d.waves.hpPerWave * (w - 1)) * ph;
  }
  /** 這張地圖的難度星等（第幾張地圖＝幾顆星，第二輪起 5 顆）：換地圖橫幅顯示 */
  get mapStars(): number { return Math.min(5, this.level + 1); }
  /** 這張地圖的難度倍率（怪物血量、預算、近戰傷害） */
  private get lv() {
    const L = this.d.levels ?? {};
    // 有逐張設定（mapHp／mapBudget）就照表：每張地圖的小怪不同，強度要一張一張調才會穩定上升；
    // 打完一輪（5 張）再從頭時，整體再乘上 roundMul。沒設定就用舊的線性成長
    const n = L.mapHp?.length ?? 0;
    const round = n ? Math.floor(this.level / n) : 0;
    const rm = Math.pow(L.roundMul ?? 1.6, round);
    return {
      hp: n ? L.mapHp[this.level % n] * rm : 1 + (L.hpPerLevel ?? 0) * this.level,
      budget: L.mapBudget?.length ? L.mapBudget[this.level % L.mapBudget.length] * rm : 1 + (L.budgetPerLevel ?? 0) * this.level,
      melee: (L.meleeBase ?? 1) + (L.meleePerLevel ?? 0) * this.level,
    };
  }

  posAt(dist: number) {
    for (const s of this.segs) {
      if (dist <= s.start + s.len) {
        const k = Math.max(0, (dist - s.start) / s.len);
        return { x: s.x0 + (s.x1 - s.x0) * k, y: s.y0 + (s.y1 - s.y0) * k };
      }
    }
    const last = this.segs[this.segs.length - 1];
    return { x: last.x1, y: last.y1 };
  }
  /** 路徑在 dist 處的前進方向（單位向量） */
  dirAt(dist: number) {
    let s = this.segs[this.segs.length - 1];
    for (const g of this.segs) if (dist <= g.start + g.len) { s = g; break; }
    return { x: (s.x1 - s.x0) / s.len, y: (s.y1 - s.y0) / s.len };
  }
  /** 座標最靠近的路上距離 */
  nearestDist(x: number, y: number) {
    let best = 0, bd = Infinity;
    for (const s of this.segs) {
      const dx = s.x1 - s.x0, dy = s.y1 - s.y0;
      const k = Math.max(0, Math.min(1, ((x - s.x0) * dx + (y - s.y0) * dy) / (s.len * s.len)));
      const d = Math.hypot(s.x0 + dx * k - x, s.y0 + dy * k - y);
      if (d < bd) { bd = d; best = s.start + s.len * k; }
    }
    return best;
  }

  // ---------- 塔 ----------
  /** Lv1、Lv2 讀 levels；Lv3 讀選定的分支 */
  towerStats(t: Tower): any {
    const d = this.d.towers[t.type];
    return t.level >= d.levels.length ? d.branches[Math.max(0, t.branch)] : d.levels[t.level];
  }
  buildCost(type: TowerType): number { return this.d.towers[type].levels[0].cost; }
  /** 下一級的費用；Lv2→Lv3 依分支（不給分支時回傳第一個分支的費用）；滿級回傳 null */
  upgradeCost(t: Tower, branch = 0): number | null {
    const d = this.d.towers[t.type], L = d.levels;
    if (t.level + 1 < L.length) return L[t.level + 1].cost;
    if (t.level + 1 === L.length && d.branches) return d.branches[branch]?.cost ?? null;
    return null;
  }
  /** 下一次升級是不是要選分支 */
  needsBranch(t: Tower) { const d = this.d.towers[t.type]; return !!d.branches && t.level + 1 === d.levels.length; }
  sellValue(t: Tower) { return Math.floor(t.spent * 0.7); }
  towerAt(slot: number) { return this.towers.find(t => t.slot === slot) ?? null; }

  canAct() { return this.phase === 'build' || this.phase === 'wave'; }

  build(slot: number, type: TowerType): boolean {
    if (!this.canAct() || this.towerAt(slot) || !this.map.slots[slot] || !this.loadout.includes(type)) return false;
    const cost = this.buildCost(type);
    if (this.coins < cost) return false;
    const [x, y] = this.map.slots[slot];
    this.coins -= cost;
    this.towers.push({
      id: this.nextId++, type, slot, x, y, level: 0, cooldown: 0, spent: cost, angle: -Math.PI / 2,
      rallyDist: this.d.towers[type].kind === 'barracks' ? this.rallyFor(x, y) : 0, respawn: 0.3, filled: false, frozen: 0, branch: -1, boost: 0,
    });
    return true;
  }
  /** 集合點：塔附近的路上，避開起點與終點 */
  private rallyFor(x: number, y: number) {
    return Math.max(60, Math.min(this.pathLength - 80, this.nearestDist(x, y)));
  }
  private rallySearchRange(type: TowerType, range: number) {
    return range * (this.d.towers[type]?.rallyRange ?? 1);
  }
  /** 回傳指定位置建勇士澡堂時的候選集合點：2 段以上走道各取最近 1 點（最多 4 段）；僅 1 段時給 2–3 個間隔 ≥ 40 的點 */
  rallyOptionsAt(x: number, y: number, type: TowerType, baseRange?: number): number[] {
    const td = this.d.towers[type];
    if (!td || td.kind !== 'barracks') return [];
    const range = this.rallySearchRange(type, baseRange ?? td.levels[0].range);
    const minD = 60, maxD = this.pathLength - 80;
    const inRange = (d: number) => {
      if (d < minD || d > maxD) return false;
      const p = this.posAt(d);
      return Math.hypot(p.x - x, p.y - y) <= range;
    };
    const segs: { d: number; dist: number }[][] = [];
    let cur: { d: number; dist: number }[] | null = null;
    for (let d = 0; d <= this.pathLength; d += 8) {
      const p = this.posAt(d);
      const dist = Math.hypot(p.x - x, p.y - y);
      if (dist <= range) {
        if (!cur) { cur = []; segs.push(cur); }
        cur.push({ d, dist });
      } else cur = null;
    }
    const candidates: { d: number; dist: number }[] = [];
    for (const seg of segs) {
      const best = seg.reduce((a, b) => (b.dist < a.dist ? b : a));
      const clamped = Math.max(minD, Math.min(maxD, best.d));
      if (inRange(clamped)) {
        const p = this.posAt(clamped);
        candidates.push({ d: clamped, dist: Math.hypot(p.x - x, p.y - y) });
      } else {
        const valid = seg.filter(s => s.d >= minD && s.d <= maxD);
        if (valid.length) candidates.push(valid.reduce((a, b) => (b.dist < a.dist ? b : a)));
      }
    }
    if (candidates.length >= 2) {
      return candidates.sort((a, b) => a.dist - b.dist).slice(0, 4).map(c => c.d);
    }
    const def = this.rallyFor(x, y);
    const seed = inRange(def) ? def : candidates[0]?.d;
    if (seed == null) return [];
    const opts: number[] = [seed];
    for (let step = 40; step <= range + 80 && opts.length < 3; step += 10) {
      for (const d of [seed - step, seed + step]) {
        if (opts.length >= 3) break;
        if (inRange(d) && opts.every(o => Math.abs(o - d) >= 40)) opts.push(d);
      }
    }
    return opts.sort((a, b) => a - b);
  }
  /** 回傳已蓋勇士澡堂的候選集合點 */
  rallyOptions(towerId: number): number[] {
    const t = this.towers.find(q => q.id === towerId);
    return t ? this.rallyOptionsAt(t.x, t.y, t.type, this.towerStats(t).range) : [];
  }
  /** 免費調整勇士澡堂集合點（僅限澡堂且在集合點搜尋半徑內的路上） */
  setRally(towerId: number, dist: number): boolean {
    const t = this.towers.find(q => q.id === towerId);
    if (!t || this.d.towers[t.type].kind !== 'barracks' || !Number.isFinite(dist)) return false;
    if (dist < 60 || dist > this.pathLength - 80) return false;
    const p = this.posAt(dist);
    if (Math.hypot(p.x - t.x, p.y - t.y) > this.rallySearchRange(t.type, this.towerStats(t).range)) return false;
    t.rallyDist = dist;
    return true;
  }
  /** branch：升到 Lv3 時選第幾個分支（0／1） */
  upgrade(towerId: number, branch = 0): boolean {
    const t = this.towers.find(t => t.id === towerId);
    if (!t || !this.canAct()) return false;
    const pick = this.needsBranch(t);
    if (pick && branch !== 0 && branch !== 1) return false;
    const cost = this.upgradeCost(t, branch);
    if (cost == null || this.coins < cost) return false;
    this.coins -= cost; t.spent += cost;
    this.levelUp(t, pick ? branch : -1);
    return true;
  }
  /** 塔升一級（花費另外算）；branch ≥ 0 時順便選 Lv3 分支 */
  private levelUp(t: Tower, branch: number) {
    t.level++;
    if (branch >= 0) t.branch = branch;
    // 升級時在場勇士跟著變強（血量比例至少保留 60%）
    const s = this.towerStats(t);
    for (const m of this.soldiers) if (m.towerId === t.id && m.alive) {
      const r = m.hp / m.maxHp; m.maxHp = s.hp; m.hp = s.hp * Math.max(r, 0.6); m.damage = s.damage;
    }
  }

  // ---------- 惡搞拉霸機 ----------
  /** 拉一次的費用；data/slots.json 沒開時回傳 null */
  get slotCost(): number | null { const c = this.d.slots; return c?.enabled ? c.cost : null; }
  /** 拉一次：扣費、抽獎、立刻給獎；金幣不夠下一次就自動關掉。不能拉時回傳 null */
  spin(): SlotResult | null {
    const cost = this.slotCost;
    if (!this.slotOpen || cost == null || this.phase !== 'build' || this.coins < cost) return null;
    this.coins -= cost;
    const P = this.d.slots.prizes;
    let total = 0;
    for (const k of SLOT_PRIZES) total += P[k]?.weight ?? 0;
    let r = this.slotRng() * total, prize: SlotPrize = 'nothing';
    for (const k of SLOT_PRIZES) { r -= P[k]?.weight ?? 0; if (r < 0) { prize = k; break; } }
    const res: SlotResult = { prize, got: prize, coins: 0, oranges: 0, towerId: null, curse: null };
    const give = (n: number) => { res.got = res.got === 'jackpot' ? 'jackpot' : 'coins'; res.coins += n; this.coins += n; this.stats.coinsEarned += n; };
    if (prize === 'coins' || prize === 'jackpot') give(P[prize].amount);
    else if (prize === 'orange') {
      const n = Math.min(P.orange.amount, this.maxHp - this.hp);
      if (n > 0) { this.hp += n; res.oranges = n; } else give(P.orange.fullCoins);
    } else if (prize === 'upgrade') {
      const can = this.towers.filter(t => this.upgradeCost(t) != null);
      if (can.length) {
        const t = can[Math.floor(this.slotRng() * can.length)];
        this.levelUp(t, this.needsBranch(t) ? (this.slotRng() < 0.5 ? 0 : 1) : -1);
        res.towerId = t.id;
      } else give(P.upgrade.fallbackCoins);
    } else if (prize === 'buff') {
      // 三種強化依權重抽一種
      const K = P.buff.kinds;
      let tw = 0; for (const k of SLOT_CURSES) tw += K[k]?.weight ?? 0;
      let q = this.slotRng() * tw, kind: SlotCurse = 'hp';
      for (const k of SLOT_CURSES) { q -= K[k]?.weight ?? 0; if (q < 0) { kind = k; break; } }
      this.slotCurse[kind]++;
      res.curse = kind;
    }
    this.events.push({ t: 'slot', result: res });
    if (this.coins < cost) this.closeSlot();
    return res;
  }
  /** 玩家自己收起拉霸機 */
  closeSlot() {
    if (!this.slotOpen) return;
    this.slotOpen = false;
    this.events.push({ t: 'slotClose' });
  }
  /** 開波時把累積的強化套到這一波：多出幾隻（count）、隨機幾隻血量變多（hp）、隨機幾隻跑更快（speed）；Boss 不受影響 */
  private applyCurse() {
    const C = this.slotCurse;
    if (!C.hp && !C.count && !C.speed) return;
    const K = this.d.slots?.prizes?.buff?.kinds ?? {};
    const q = this.spawnQueue;
    const normal = () => q.filter(s => !this.d.enemies[s.type].boss);
    // 多出來的怪：複製這一波的隨機普通怪，插在整波出怪時間之間
    const base = normal();
    const last = q.length ? q[q.length - 1].at : 0;
    for (let k = 0; k < C.count * (K.count?.extra ?? 3) && base.length; k++) {
      const src = base[Math.floor(this.slotRng() * base.length)];
      q.push({ ...src, at: this.slotRng() * Math.max(1, last), buff: false, spd: 1 });
    }
    q.sort((a, b) => a.at - b.at);
    const pick = (n: number, ok: (s: Spawn) => boolean, apply: (s: Spawn) => void) => {
      const pool = normal().filter(ok);
      for (let k = 0; k < n && pool.length; k++) apply(pool.splice(Math.floor(this.slotRng() * pool.length), 1)[0]);
    };
    pick(C.hp * (K.hp?.n ?? 1), s => !s.buff, s => { s.buff = true; s.hpMul *= K.hp?.hpMul ?? 2; });
    pick(C.speed * (K.speed?.n ?? 1), s => (s.spd ?? 1) === 1, s => { s.spd = K.speed?.speedMul ?? 1.5; });
    this.slotCurse = { hp: 0, count: 0, speed: 0 };
  }
  sell(towerId: number): boolean {
    const i = this.towers.findIndex(t => t.id === towerId);
    if (i < 0 || !this.canAct()) return false;
    this.coins += this.sellValue(this.towers[i]);
    for (const m of this.soldiers) if (m.towerId === towerId) this.dropSoldier(m, false);
    this.soldiers = this.soldiers.filter(m => m.alive);
    this.towers.splice(i, 1);
    return true;
  }

  // ---------- 波次 ----------
  startWave(): boolean {
    if (this.phase !== 'build' || this.wave >= this.totalWaves) return false;
    this.wave++;
    this.nextIn = -1;
    const lv = this.lv, w = this.d.waves;
    const params = { ...w, budgetBase: w.budgetBase * lv.budget, budgetPerWave: w.budgetPerWave * lv.budget, bossType: this.bossType, unlocks: this.minions ?? undefined };
    const P = this.d.waves.press?.enabled ? this.d.waves.press : null;
    const pb = P ? Math.pow(this.press, P.budgetExp ?? 1) : 1;
    const ph = P ? 1 - (P.hpWeight ?? 0) + (P.hpWeight ?? 0) * this.press : 1;
    const pBoss = P ? Math.pow(this.press, P.bossExp ?? 0) : 1;
    this.spawnQueue = generateWave(this.wave, params, this.d.roster, this.rng, pb)
      .map(s => ({ ...s, hpMul: s.hpMul * lv.hp * (this.d.enemies[s.type].boss ? pBoss : ph) }));
    this.applyCurse();
    if (this.slotOpen) { this.slotOpen = false; this.events.push({ t: 'slotClose' }); }
    this.waveTime = 0;
    this.waveLeaks = 0;
    this.setPhase('wave');
    return true;
  }

  private setPhase(p: Phase) { this.phase = p; this.phaseT = 0; this.events.push({ t: 'phase', phase: p }); }

  /** 關卡轉場：守住 → 地圖碎裂（塔拆除）→ 新地圖組起 → 重新佈陣 */
  private stepTransition(dt: number) {
    this.phaseT += dt;
    const L = this.d.levels;
    if (this.phase === 'clear' && this.phaseT >= L.clearTime) {
      this.towers = []; this.projectiles = []; this.soldiers = [];
      this.setPhase('crumble');
    } else if (this.phase === 'crumble' && this.phaseT >= L.crumbleTime) {
      this.level++;
      this.loadMap(this.makeMap(this.level));
      this.setPhase('rise');
    } else if (this.phase === 'rise' && this.phaseT >= L.riseTime) {
      this.resetLevel();
      this.setPhase('build');
    }
  }

  private spawn(type: EnemyType, hpMul = 1, dist = 0, buff = false, spd = 1) {
    const def = this.d.enemies[type];
    const pos = this.posAt(dist);
    if (!this.seen.has(type)) { this.seen.add(type); this.events.push({ t: 'newFoe', type }); }
    const bossDef = !!def.boss;
    const firstCast = this.d.levels.bossFirstCast ?? 0.4;
    const [a, b] = def.dash?.every ?? [0, 0];
    const hp = def.hp * hpMul;
    this.enemies.push({
      id: this.nextId++, type, hp, maxHp: hp, dist, x: pos.x, y: pos.y,
      slow: 0, slowTime: 0, boss: bossDef, dashState: 'walk',
      dashTimer: def.dash ? (bossDef ? firstCast : a + this.rng() * (b - a)) : 0, dashDamageAcc: 0,
      foe: null, engaged: 0, atkCd: def.atkT ?? 1, hpMul,
      hop: this.rng(), eth: false, ghostT: def.ghost ? this.rng() * (def.ghost[0] + def.ghost[1]) : 0, lastHit: -9, haste: 0,
      fly: !!def.fly, buff, spd, skillT: bossDef && (def.stomp || def.summon || !def.dash) ? firstCast : 0, alive: true,
    });
    if (buff || spd > 1) { const e = this.enemies[this.enemies.length - 1]; this.events.push({ t: 'buffSpawn', id: e.id, type, kind: buff ? 'hp' : 'speed' }); }
    if (bossDef) {
      const e = this.enemies[this.enemies.length - 1];
      this.bossNow = { id: e.id, type, t0: this.time, maxPath: 0, maxHp: e.maxHp };
      this.events.push({ t: 'bossIntro', id: e.id, type });
    }
  }

  /** trueDamage：無視抗性（穿甲水刀） */
  damage(e: Enemy, raw: number, slow = 0, slowTime = 0, trueDamage = false) {
    if (!e.alive) return;
    const def = this.d.enemies[e.type];
    let dmg = trueDamage ? raw : raw * def.resist;
    if (e.dashState === 'stun' && def.dash) dmg *= def.dash.stunDamageMul;
    e.hp -= dmg;
    e.lastHit = this.time;
    if (slow > 0) { e.slow = Math.max(e.slow, slow); e.slowTime = Math.max(e.slowTime, slowTime); }
    if (def.dash && e.dashState === 'dash') {
      e.dashDamageAcc += dmg;
      if (e.dashDamageAcc >= e.maxHp * def.dash.stunOnDamagePct) {
        e.dashState = 'stun'; e.dashTimer = def.dash.stunTime;
        this.events.push({ t: 'stun', id: e.id });
      }
    }
    if (e.hp <= 0) {
      e.alive = false;
      const reward = def.reward;
      this.coins += reward; this.stats.coinsEarned += reward; this.stats.cleaned++;
      this.events.push({ t: 'clean', id: e.id, x: e.x, y: e.y, reward, type: e.type });
      if (e.boss) this.endBoss(e, 'clean');
      this.onDeath(e, def);
    }
  }

  /** 怪物被洗乾淨時的特殊行為：卡皮媽媽放出小卡皮、泥彈卡皮炸到勇士 */
  private onDeath(e: Enemy, def: any) {
    if (def.split) {
      const [type, n] = def.split as [EnemyType, number];
      const mul = e.buff ? e.hpMul / (this.d.slots?.prizes?.buff?.kinds?.hp?.hpMul ?? 1) : e.hpMul;
      for (let i = 0; i < n; i++) this.spawn(type, mul, Math.max(0, e.dist - 6 - i * 12));
      this.events.push({ t: 'split', x: e.x, y: e.y });
    }
    if (def.explode) {
      const ex = def.explode;
      this.events.push({ t: 'explode', x: e.x, y: e.y, r: ex.r });
      for (const m of this.soldiers) {
        if (!m.alive || Math.hypot(m.x - e.x, m.y - e.y) > ex.r) continue;
        m.hp -= ex.men * this.lv.melee * 0.6;
        if (m.hp <= 0) this.dropSoldier(m, true);
      }
    }
  }

  /** Boss 技能：雪原巨卡皮跺地凍塔、女王／法老召喚小怪 */
  private bossSkill(e: Enemy, def: any, dt: number) {
    e.skillT -= dt;
    if (e.skillT > 0) return;
    if (def.stomp) {
      const st = def.stomp; e.skillT = st.every;
      const hit = this.towers.filter(t => Math.hypot(t.x - e.x, t.y - e.y) <= st.r);
      for (const t of hit) t.frozen = Math.max(t.frozen, st.stun);
      this.events.push({ t: 'stomp', id: e.id, x: e.x, y: e.y, r: st.r, towers: hit.map(t => t.id) });
    }
    if (def.summon) {
      const sm = def.summon; e.skillT = sm.every;
      for (let i = 0; i < sm.n; i++) this.spawn(sm.type, this.lv.hp * sm.hp, Math.max(0, e.dist - 18 - i * 14));
      this.events.push({ t: 'summon', id: e.id, x: e.x, y: e.y, type: sm.type });
    }
  }

  /** 勇士能不能鎖定：飛行、滑溜、鑽在泥裡的都抓不到 */
  private grabbable(e: Enemy) {
    const def = this.d.enemies[e.type];
    return e.alive && !e.fly && !def.slip && !e.eth;
  }

  private hurtTree(dmg: number) {
    if (!this.dev.god) this.hp -= dmg;
    this.stats.damageTaken += dmg;
    this.events.push({ t: 'treeHit', dmg, blocked: false });
  }

  // ---------- 勇士 ----------
  private rallyPos(t: Tower, slot: number, n: number) {
    const lat = (n === 2 ? [-20, 20] : [-28, 0, 28])[slot % n] ?? 0;
    const p = this.posAt(t.rallyDist), d = this.dirAt(t.rallyDist);
    return { x: p.x - d.y * lat, y: p.y + d.x * lat };
  }
  private spawnSoldier(t: Tower) {
    const s = this.towerStats(t);
    const used = this.soldiers.filter(m => m.towerId === t.id).map(m => m.slot);
    let slot = 0; while (used.includes(slot)) slot++;
    const m: Soldier = {
      id: this.nextId++, towerId: t.id, slot, x: t.x, y: t.y, hp: s.hp, maxHp: s.hp, damage: s.damage,
      target: null, cd: 0.3 + this.rng() * 0.3, fighting: false, alive: true,
    };
    this.soldiers.push(m);
    this.events.push({ t: 'soldierSpawn', id: m.id, towerId: t.id });
  }
  private dropSoldier(m: Soldier, died: boolean) {
    if (!m.alive) return;
    m.alive = false;
    const e = this.enemies.find(e => e.id === m.target);
    if (e) { e.engaged = Math.max(0, e.engaged - 1); if (e.foe === m.id) e.foe = null; }
    for (const e of this.enemies) if (e.foe === m.id) e.foe = null;
    if (died) this.events.push({ t: 'soldierDie', id: m.id, x: m.x, y: m.y });
  }

  private stepSoldiers(dt: number) {
    // 澡堂補兵
    for (const t of this.towers) {
      if (this.d.towers[t.type].kind !== 'barracks') continue;
      const s = this.towerStats(t);
      const n = this.soldiers.filter(m => m.towerId === t.id && m.alive).length;
      if (t.frozen > 0) continue;
      if (n >= s.soldiers) { if (!t.filled) { t.filled = true; t.respawn = s.respawn; } continue; }
      t.respawn -= dt;
      if (t.respawn <= 0) { this.spawnSoldier(t); t.respawn = t.filled ? s.respawn : 0.6; }
    }
    for (const m of this.soldiers) {
      if (!m.alive) continue;
      const t = this.towers.find(t => t.id === m.towerId);
      if (!t) { this.dropSoldier(m, false); continue; }
      const s = this.towerStats(t);
      let e = m.target != null ? this.enemies.find(q => q.id === m.target && q.alive) ?? null : null;
      if (m.target != null && (!e || !this.grabbable(e) || Math.abs(e.dist - t.rallyDist) > s.range + 30)) {
        if (e) { e.engaged = Math.max(0, e.engaged - 1); if (e.foe === m.id) e.foe = null; }
        m.target = null; e = null;
      }
      if (!e) {
        let best: Enemy | null = null, bd = Infinity;
        for (const q of this.enemies) {
          if (!this.grabbable(q) || Math.abs(q.dist - t.rallyDist) > s.range) continue;
          const d = Math.hypot(q.x - m.x, q.y - m.y) + q.engaged * 60;
          if (d < bd) { bd = d; best = q; }
        }
        if (best) { e = best; m.target = best.id; best.engaged++; }
      }
      let gx: number, gy: number;
      m.fighting = false;
      if (e) {
        const dir = this.dirAt(e.dist), reach = this.d.enemies[e.type].radius + SOLDIER_RAD + 6;
        gx = e.x + dir.x * reach; gy = e.y + dir.y * reach;
        const d = Math.hypot(e.x - m.x, e.y - m.y);
        if (d < reach + 10) {
          m.fighting = true;
          if (e.foe == null) e.foe = m.id;
          if (d < reach + 4) { gx = m.x; gy = m.y; }
        }
      } else {
        const n = s.soldiers;
        const r = this.rallyPos(t, m.slot, n); gx = r.x; gy = r.y;
      }
      const dx = gx - m.x, dy = gy - m.y, dl = Math.hypot(dx, dy);
      if (dl > 1) { const st = Math.min(dl, SOLDIER_SPEED * dt); m.x += dx / dl * st; m.y += dy / dl * st; }
      m.cd -= dt;
      if (m.fighting && e && m.cd <= 0) {
        m.cd = SOLDIER_ATK * (0.9 + this.rng() * 0.2);
        this.events.push({ t: 'strike', x: (m.x + e.x) / 2, y: (m.y + e.y) / 2, byMan: true });
        this.damage(e, m.damage);
        if (!e.alive) { m.target = null; }
      }
    }
    this.soldiers = this.soldiers.filter(m => m.alive);
  }

  /** Boss 被勇士拖住時剩多少速度：一般 0.55，搓澡大師 bossSlow（例如 0.3） */
  private bossHold(e: Enemy) {
    const m = this.soldiers.find(s => s.id === e.foe);
    const t = m && this.towers.find(t => t.id === m.towerId);
    return t ? this.towerStats(t).bossSlow ?? 0.55 : 0.55;
  }

  /** 被擋住的卡皮反擊勇士；Boss 一掌拍飛附近所有勇士 */
  private enemyMelee(e: Enemy, dt: number) {
    const m = e.foe != null ? this.soldiers.find(s => s.id === e.foe && s.alive) : null;
    if (!m) { e.foe = null; return; }
    const def = this.d.enemies[e.type];
    e.atkCd -= dt;
    if (e.atkCd > 0) return;
    e.atkCd = def.atkT ?? 1;
    const dmg = (def.atk ?? 0) * this.lv.melee;
    const list = e.boss ? this.soldiers.filter(s => s.alive && Math.hypot(s.x - e.x, s.y - e.y) < 60) : [m];
    this.events.push({ t: 'strike', x: (m.x + e.x) / 2, y: (m.y + e.y) / 2, byMan: false });
    for (const s of list) { s.hp -= dmg; if (s.hp <= 0) this.dropSoldier(s, true); }
  }

  // ---------- 主迴圈 ----------
  step(dt: number) {
    if (this.phase === 'clear' || this.phase === 'crumble' || this.phase === 'rise') { this.stepTransition(dt); return; }
    if (this.phase === 'lost') return;
    this.phaseT += dt;
    // 連續波次：倒數到 0 自動開下一波
    if (this.phase === 'build' && this.nextIn >= 0) { this.nextIn -= dt; if (this.nextIn <= 0) { this.nextIn = -1; this.startWave(); } }
    this.time += dt;

    if (this.phase === 'wave') {
      this.waveTime += dt;
      while (this.spawnQueue.length && this.spawnQueue[0].at <= this.waveTime) {
        const next = this.spawnQueue.shift()!;
        this.spawn(next.type, next.hpMul, 0, !!next.buff, next.spd ?? 1);
      }
    }

    this.stepSoldiers(dt);

    if (this.bossNow) { const b = this.enemies.find(e => e.id === this.bossNow!.id); if (b) this.bossNow.maxPath = Math.max(this.bossNow.maxPath, b.dist / this.pathLength); }
    // 加速光環（啦啦隊卡皮）：附近地面上的卡皮跑更快
    for (const e of this.enemies) e.haste = 0;
    for (const d of this.enemies) {
      const a = this.d.enemies[d.type].aura;
      if (!a || !d.alive) continue;
      for (const e of this.enemies) if (e !== d && e.alive && !e.boss && !e.fly && Math.abs(e.dist - d.dist) < a[0]) e.haste = Math.max(e.haste, a[1]);
    }

    // 敵人移動
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const def = this.d.enemies[e.type];
      let speed = def.speed * this.speedMul * e.spd * (1 + e.haste);
      if (def.frenzy) speed *= 1 + def.frenzy * (1 - e.hp / e.maxHp);
      if (def.hop) { if (e.foe == null) e.hop = (e.hop + dt * def.hop[0] * (1 - e.slow * 0.6)) % 1; speed *= e.hop > 0.22 && e.hop < 0.62 ? def.hop[1] : 0.1; }
      if (def.ghost) {
        e.ghostT = (e.ghostT + dt) % (def.ghost[0] + def.ghost[1]);
        e.eth = e.ghostT < def.ghost[0];
        if (e.eth && e.foe != null) e.foe = null;
      }
      if (def.stomp || def.summon) this.bossSkill(e, def, dt);
      else if (e.boss && !def.dash && e.skillT > 0) {
        e.skillT -= dt;
        if (e.skillT <= 0) { e.skillT = 0; this.events.push({ t: 'bossRoar', id: e.id }); }
      }
      if (def.regen && this.time - e.lastHit > 1.2) e.hp = Math.min(e.maxHp, e.hp + def.regen * e.maxHp * dt);
      if (def.dash) {
        e.dashTimer -= dt;
        if (e.dashState === 'walk' && e.dashTimer <= 0) { e.dashState = 'warn'; e.dashTimer = def.dash.warn; this.events.push({ t: 'dashWarn', id: e.id }); }
        else if (e.dashState === 'warn') { speed = 0; if (e.dashTimer <= 0) { e.dashState = 'dash'; e.dashTimer = def.dash.duration; e.dashDamageAcc = 0; } }
        else if (e.dashState === 'dash') { speed *= def.dash.speedMul; if (e.dashTimer <= 0) this.resetDash(e); }
        else if (e.dashState === 'stun') { speed = 0; if (e.dashTimer <= 0) this.resetDash(e); }
      }
      if (e.slowTime > 0) { e.slowTime -= dt; speed *= 1 - e.slow; if (e.slowTime <= 0) e.slow = 0; }
      if (e.foe != null) {
        this.enemyMelee(e, dt);
        if (e.foe != null) speed *= e.boss ? this.bossHold(e) : 0; // 被勇士擋住；Boss 只會被拖慢
      }
      e.dist += speed * dt;
      const p = this.posAt(e.dist); e.x = p.x; e.y = p.y;
      if (e.dist >= this.pathLength) {
        e.alive = false; this.stats.leaked++; this.waveLeaks++;
        if (e.boss) this.endBoss(e, 'leak');
        this.hurtTree(def.damage);
      }
    }

    this.stepTowers(dt);
    this.stepProjectiles(dt);
    this.enemies = this.enemies.filter(e => e.alive);

    if (this.hp <= 0) { this.hp = 0; this.setPhase('lost'); return; }

    if (this.phase === 'wave' && this.spawnQueue.length === 0 && this.enemies.length === 0) {
      const pressCfg = this.d.waves.press;
      if (pressCfg?.enabled) {
        const c = pressCfg;
        if (this.waveLeaks === 0) this.press *= c.up ?? 1.17;
        else if (this.waveLeaks >= 6) this.press *= c.down6 ?? 0.8;
        else if (this.waveLeaks >= 3) this.press *= c.down3 ?? 0.9;
        if (this.hp <= this.maxHp * (c.lowLives ?? 0)) this.press *= c.lowLivesMul ?? 1; // 快輸了再放水
        this.press = Math.min(c.max, Math.max(c.min, this.press));
      }
      const [base, per] = this.d.waves.waveBonus;
      const bonus = base + per * this.wave;
      this.coins += bonus; this.stats.coinsEarned += bonus;
      // 水井：每守住一波湧出金幣；湧泉分支補橘子
      for (const t of this.towers) {
        if (this.d.towers[t.type].kind !== 'income') continue;
        const st = this.towerStats(t), heal = Math.min(st.heal ?? 0, this.maxHp - this.hp);
        this.coins += st.income; this.stats.coinsEarned += st.income; this.hp += heal;
        this.events.push({ t: 'income', id: t.id, x: t.x, y: t.y, amount: st.income, heal });
      }
      this.projectiles = [];
      this.events.push({ t: 'waveEnd', wave: this.wave });
      if (this.wave >= this.totalWaves) {
        this.levelsCleared++;
        this.events.push({ t: 'levelClear', level: this.level });
        this.setPhase('clear');
      } else {
        this.setPhase('build'); this.armNext(this.autoCfg?.nextDelay ?? -1);
        if (this.slotCost != null && this.coins >= this.slotCost) { this.slotOpen = true; this.events.push({ t: 'slotOpen' }); }
      }
    }
  }

  private stepTowers(dt: number) {
    // 蒸氣房：範圍內的塔射速加成（取最大的一座，不疊加）；熱蒸氣還會燙附近的怪
    for (const t of this.towers) t.boost = 0;
    for (const sp of this.towers) {
      if (this.d.towers[sp.type].kind !== 'support' || sp.frozen > 0) continue;
      const ss = this.towerStats(sp);
      for (const t of this.towers) if (t !== sp && Math.hypot(t.x - sp.x, t.y - sp.y) <= ss.range) t.boost = Math.max(t.boost, ss.boost);
      if (ss.burn) for (const e of this.enemies) if (e.alive && !e.fly && Math.hypot(e.x - sp.x, e.y - sp.y) <= ss.burnRange) this.damage(e, ss.burn * dt);
    }
    for (const t of this.towers) {
      const def = this.d.towers[t.type];
      if (t.frozen > 0) { t.frozen = Math.max(0, t.frozen - dt); continue; }
      if (def.kind === 'barracks' || def.kind === 'income' || def.kind === 'support') continue;
      t.cooldown -= dt * (1 + t.boost);
      if (t.cooldown > 0) continue;
      const s = this.towerStats(t);
      const minR = s.minRange ?? 0;
      const inRange = this.enemies.filter(e => {
        if (!e.alive) return false;
        if ((def.kind === 'lob' || def.kind === 'pulse') && e.fly) return false; // 水球、灑水打不到天上
        if (def.kind === 'bullet' && e.eth) return false; // 鑽泥中，水槍不浪費水
        const d = Math.hypot(e.x - t.x, e.y - t.y);
        return d <= s.range && d >= minR;
      });
      if (!inRange.length) continue;
      inRange.sort((a, b) => b.dist - a.dist); // 目標：最前面的
      if (def.kind === 'bullet') {
        for (let i = 0; i < s.shooters; i++) {
          const target = inRange[i % inRange.length];
          const ang = Math.atan2(target.y - t.y, target.x - t.x);
          t.angle = ang;
          this.projectiles.push(this.proj({
            kind: 'bullet', x: t.x, y: t.y, vx: Math.cos(ang), vy: Math.sin(ang), speed: s.projSpeed,
            damage: s.damage, targetId: target.id, life: (s.range * 1.4) / s.projSpeed, towerType: t.type,
          }));
        }
        this.events.push({ t: 'fire', id: t.id, angle: t.angle });
      } else if (def.kind === 'lob') {
        const e = inRange[0];
        const dist = Math.hypot(e.x - t.x, e.y - t.y);
        const T = 0.5 + dist / 380;
        const lead = e.foe != null ? 0 : this.d.enemies[e.type].speed * this.speedMul * e.spd * (1 - e.slow) * T * 0.9;
        const q = this.posAt(Math.min(this.pathLength, e.dist + lead));
        t.angle = Math.atan2(q.y - t.y, q.x - t.x);
        this.projectiles.push(this.proj({
          kind: 'lob', x: t.x, y: t.y, x0: t.x, y0: t.y, tx: q.x, ty: q.y, t: 0, T, splash: s.splash,
          damage: s.damage, life: T + 1, towerType: t.type,
        }));
        this.events.push({ t: 'fire', id: t.id, angle: t.angle });
        this.events.push({ t: 'lob', id: t.id, x0: t.x, y0: t.y, x1: q.x, y1: q.y, T });
      } else if (def.kind === 'pulse') {
        // 灑水器：一圈打到範圍內所有地上的怪
        for (const e of inRange) this.damage(e, s.damage, s.slow ?? 0, s.slowTime ?? 0);
        this.events.push({ t: 'pulse', id: t.id, x: t.x, y: t.y, r: s.range });
      } else if (def.kind === 'beam') {
        // 高壓水柱：朝最前面的怪噴一道直線，線上的怪全部打到；散射分支一次三道
        const e0 = inRange[0], base = Math.atan2(e0.y - t.y, e0.x - t.x), n = s.beams ?? 1;
        t.angle = base;
        for (let b = 0; b < n; b++) {
          const a = base + (b - (n - 1) / 2) * 0.21, cx = Math.cos(a), cy = Math.sin(a);
          for (const e of this.enemies) {
            if (!e.alive || e.eth) continue;
            const dx = e.x - t.x, dy = e.y - t.y, along = dx * cx + dy * cy;
            if (along < 0 || along > s.range) continue;
            if (Math.abs(dx * cy - dy * cx) <= s.width + this.d.enemies[e.type].radius * 0.5) this.damage(e, s.damage, 0, 0, !!s.trueDamage);
          }
          this.events.push({ t: 'beam', id: t.id, x0: t.x, y0: t.y, x1: t.x + cx * s.range, y1: t.y + cy * s.range });
        }
        this.events.push({ t: 'fire', id: t.id, angle: base });
      } else if (def.kind === 'chain') {
        let cur: Enemy | undefined = inRange[0], dmg = s.damage;
        const hit = new Set<number>(), pts: [number, number][] = [[t.x, t.y]];
        for (let j = 0; j < s.jumps && cur; j++) {
          hit.add(cur.id); pts.push([cur.x, cur.y]);
          const cx = cur.x, cy = cur.y;
          this.damage(cur, dmg, s.slow, s.slowTime);
          dmg *= 0.86;
          let nb: Enemy | undefined, nd = s.jumpRange;
          for (const q of this.enemies) {
            if (!q.alive || hit.has(q.id)) continue;
            const d = Math.hypot(q.x - cx, q.y - cy);
            if (d < nd) { nd = d; nb = q; }
          }
          cur = nb;
        }
        t.angle = Math.atan2(pts[1][1] - t.y, pts[1][0] - t.x);
        this.events.push({ t: 'chain', id: t.id, pts });
      }
      t.cooldown = s.interval;
    }
  }

  private proj(p: Partial<Projectile>): Projectile {
    return {
      id: this.nextId++, kind: 'bullet', x: 0, y: 0, vx: 0, vy: 0, speed: 0, damage: 0, targetId: null, life: 1,
      towerType: 'watergun', x0: 0, y0: 0, tx: 0, ty: 0, t: 0, T: 0, splash: 0, ...p,
    } as Projectile;
  }

  private stepProjectiles(dt: number) {
    for (const p of this.projectiles) {
      if (p.kind === 'lob') {
        p.t += dt;
        const k = Math.min(1, p.t / p.T);
        p.x = p.x0 + (p.tx - p.x0) * k; p.y = p.y0 + (p.ty - p.y0) * k;
        if (k >= 1) {
          p.life = 0;
          this.events.push({ t: 'splash', x: p.tx, y: p.ty, r: p.splash });
          for (const e of this.enemies) {
            if (!e.alive || e.fly) continue;
            const d = Math.hypot(e.x - p.tx, e.y - p.ty);
            const r = p.splash + this.d.enemies[e.type].radius * 0.5;
            if (d <= r) this.damage(e, p.damage * (1 - 0.5 * d / r));
          }
        }
        continue;
      }
      const tg = p.targetId != null ? this.enemies.find(e => e.id === p.targetId && e.alive) : undefined;
      if (tg) { const a = Math.atan2(tg.y - p.y, tg.x - p.x); p.vx = Math.cos(a); p.vy = Math.sin(a); }
      p.x += p.vx * p.speed * dt; p.y += p.vy * p.speed * dt; p.life -= dt;
      for (const e of this.enemies) {
        if (!e.alive || e.eth) continue; // 鑽在泥裡：水柱打不到
        const r = this.d.enemies[e.type].radius + 6;
        if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 <= r * r) {
          this.damage(e, p.damage);
          this.events.push({ t: 'hit', x: p.x, y: p.y });
          p.life = 0; break;
        }
      }
    }
    this.projectiles = this.projectiles.filter(p => p.life > 0);
  }

  private resetDash(e: Enemy) {
    const [a, b] = this.d.enemies[e.type].dash.every;
    e.dashState = 'walk'; e.dashTimer = a + this.rng() * (b - a);
  }

  private endBoss(e: Enemy, result: 'clean' | 'leak') {
    const b = this.bossNow;
    if (!b || b.id !== e.id) return;
    const record: BossRecord = {
      type: e.type, level: this.level, mapName: this.map.name, press: this.press, result,
      time: this.time - b.t0, maxPath: result === 'leak' ? 1 : Math.max(b.maxPath, e.dist / this.pathLength),
      hpLeft: Math.max(0, e.hp) / e.maxHp, towers: this.towers.length, towerSpent: this.towers.reduce((a, t) => a + t.spent, 0),
    };
    this.bossLog.push(record);
    this.events.push({ t: 'bossEnd', record });
    this.bossNow = null;
  }

  /** 製作人模式：直接換到第 level 張地圖（0 起算），清空戰場、播放地圖組起動畫，結束後重新佈陣 */
  debugSetLevel(level: number) {
    this.level = Math.max(0, Math.floor(level));
    this.towers = []; this.enemies = []; this.soldiers = []; this.projectiles = []; this.spawnQueue = [];
    this.bossNow = null;
    this.loadMap(this.makeMap(this.level));
    this.setPhase('rise');
  }

  /** 除錯用：在目前地圖跳到第 wave 波（1 起算）前，補發中間各波的金幣 */
  debugJumpTo(wave: number) {
    const target = Math.max(1, Math.min(Math.floor(wave), this.totalWaves));
    const [base, per] = this.d.waves.waveBonus;
    for (let w = 1; w < target; w++) this.coins += base + per * w + 45 + w * 12;
    this.wave = target - 1;
    this.phase = 'build';
  }

  /** 輸掉後下一局的起始壓力值（Cinderwatch：×0.85、最低 0.8） */
  /** 輸了在同一張地圖重來：同一張地圖、同一組塔種，塔拆光、金幣與橘子樹重置、從第 1 波開始；
   *  已守住的地圖數與累計戰績保留，動態難度照「輸一局」放鬆一點。只有輸掉（lost）時可以用 */
  retryLevel(): boolean {
    if (this.phase !== 'lost') return false;
    const P = this.d.waves.press;
    if (P?.enabled) this.press = this.nextRunPress();
    this.towers = []; this.enemies = []; this.soldiers = []; this.projectiles = []; this.spawnQueue = [];
    this.bossNow = null;
    this.slotOpen = false;
    this.slotCurse = { hp: 0, count: 0, speed: 0 };
    this.waveLeaks = 0;
    this.loadMap(this.map);
    this.coins = this.d.waves.startCoins + (this.d.levels?.coinsPerLevel ?? 0) * this.level;
    this.hp = this.maxHp;
    this.wave = 0;
    this.nextIn = this.autoCfg ? this.autoCfg.firstDelay : -1;
    this.events.push({ t: 'retry', level: this.level });
    this.setPhase('build');
    return true;
  }

  nextRunPress() {
    const P = this.d.waves.press;
    return P?.enabled ? Math.max(P.lossMin ?? 0.8, this.press * (P.lossMul ?? 0.85)) : 1;
  }

  drainEvents() { const e = this.events; this.events = []; return e; }
}
