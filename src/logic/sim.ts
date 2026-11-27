// 純規則層：不得 import Phaser。所有數值來自 data/*.json。
import towersData from '../../data/towers.json';
import enemiesData from '../../data/enemies.json';
import wavesData from '../../data/waves.json';
import rosterData from '../../data/roster.json';
import cardsData from '../../data/cards.json';
import mapData from '../../data/map.json';
import levelsData from '../../data/levels.json';
import { mulberry32 } from './sim-rng';
import { generateLayout, MapDef } from './layout';
import { generateWave, Spawn } from './waves';
export { mulberry32 };

export type TowerType = keyof typeof towersData;
export type EnemyType = keyof typeof enemiesData;
/** clear＝守住、crumble＝地圖碎裂、rise＝新地圖組起（Cinderwatch 的關卡轉場） */
export type Phase = 'build' | 'wave' | 'card' | 'clear' | 'crumble' | 'rise' | 'won' | 'lost';

export interface GameData {
  towers: any; enemies: any; waves: any; roster: any; cards: any; map: any; levels: any;
}
export const defaultData: GameData = {
  towers: towersData, enemies: enemiesData, waves: wavesData, roster: rosterData, cards: cardsData, map: mapData, levels: levelsData,
};


export interface Enemy {
  id: number; type: EnemyType; hp: number; maxHp: number;
  dist: number; x: number; y: number;
  slow: number; slowTime: number;
  boss: boolean;
  dashState: 'walk' | 'warn' | 'dash' | 'stun';
  dashTimer: number; dashDamageAcc: number;
  alive: boolean;
}

export interface Tower {
  id: number; type: TowerType; slot: number; x: number; y: number;
  level: number; // 0,1 = levels index; 2 = branch
  branch: number | null; cooldown: number; spent: number; angle: number;
}

export interface Projectile {
  id: number; kind: 'bullet' | 'pierce'; x: number; y: number;
  vx: number; vy: number; speed: number; damage: number;
  targetId: number | null; pierceLeft: number; hit: Set<number>;
  life: number; slow: number; slowTime: number; towerType: TowerType;
}

export type SimEvent =
  | { t: 'pulse'; id: number; x: number; y: number; r: number }
  | { t: 'fire'; id: number; angle: number }
  | { t: 'hit'; x: number; y: number }
  | { t: 'clean'; id: number; x: number; y: number; reward: number; type: EnemyType }
  | { t: 'treeHit'; dmg: number; blocked: boolean }
  | { t: 'dashWarn'; id: number }
  | { t: 'stun'; id: number }
  | { t: 'waveEnd'; wave: number }
  | { t: 'phase'; phase: Phase };

export interface Card { id: string; name: string; rarity: string; desc: string; mods: any[]; max?: number }

export interface Mods {
  damageMul: number; rateMul: number; extraShots: number; pierceAdd: number;
  globalSlow: number; rewardMul: number;
}


export class Sim {
  d: GameData;
  rng: () => number;
  phase: Phase = 'build';
  /** 目前階段已經過的秒數（轉場動畫依此計算，維持決定性） */
  phaseT = 0;
  /** 第幾張地圖（0 起算） */
  level = 0;
  map: MapDef;
  readonly seed: number;
  time = 0;
  wave = 0; // 已開始的波數（1-based 進行中）
  coins: number;
  hp: number; maxHp: number; shield = 0;
  enemies: Enemy[] = [];
  towers: Tower[] = [];
  projectiles: Projectile[] = [];
  events: SimEvent[] = [];
  mods: Mods = { damageMul: 1, rateMul: 1, extraShots: 0, pierceAdd: 0, globalSlow: 0, rewardMul: 1 };
  pickedCards: Record<string, number> = {};
  cardChoices: Card[] = [];
  rerollCost: number;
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

  constructor(seed = 1, data: GameData = defaultData) {
    this.d = data;
    this.rng = mulberry32(seed);
    this.coins = data.waves.startCoins;
    this.hp = this.maxHp = data.map.treeHp;
    this.rerollCost = data.cards.rerollBase;
    this.seed = seed;
    this.nextIn = this.autoCfg ? this.autoCfg.firstDelay : -1;
    this.map = this.makeMap(0);
    this.loadMap(this.map);
  }

  private makeMap(level: number): MapDef {
    const L = this.d.levels;
    if (!L?.generated) return this.d.map;
    return generateLayout(this.seed, level, L.names[level] ?? L.names[L.names.length - 1], this.d.map.treeHp);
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

  /** 提早叫下一波：剩幾秒就給（秒數 × earlyBonusPerSec）水滴幣，回傳獎勵 */
  callEarly(): number {
    if (this.phase !== 'build') return 0;
    const a = this.autoCfg;
    const bonus = a && this.nextIn > 0.4 ? Math.round(this.nextIn * a.earlyBonusPerSec) : 0;
    if (!this.startWave()) return 0;
    this.coins += bonus; this.stats.coinsEarned += bonus;
    return bonus;
  }

  get totalLevels() { return (this.d.levels?.waveBreaks?.length ?? 0) + 1; }
  get levelName() { return this.map.name; }

  get totalWaves() { return this.d.waves.totalWaves; }
  get oranges() { return Math.ceil((Math.max(0, this.hp) / this.maxHp) * 13); }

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

  // ---------- 塔 ----------
  towerStats(t: Tower) {
    const def = this.d.towers[t.type];
    const base = t.level < 2 ? def.levels[t.level] : def.branches[t.branch!];
    return {
      range: base.range,
      interval: base.interval / this.mods.rateMul,
      damage: base.damage * this.mods.damageMul,
      projSpeed: base.projSpeed ?? 0,
      pierce: (base.pierce ?? 1) + (def.kind === 'pierce' ? this.mods.pierceAdd : 0),
      slow: Math.max(base.slow ?? 0, this.mods.globalSlow),
      slowTime: base.slowTime ?? 1.0,
    };
  }
  buildCost(type: TowerType) { return this.d.towers[type].levels[0].cost; }
  upgradeCost(t: Tower, branch = 0): number | null {
    const def = this.d.towers[t.type];
    if (t.level === 0) return def.levels[1].cost;
    if (t.level === 1) return def.branches[branch].cost;
    return null;
  }
  sellValue(t: Tower) { return Math.floor(t.spent * 0.7); }
  towerAt(slot: number) { return this.towers.find(t => t.slot === slot) ?? null; }

  canAct() { return this.phase === 'build' || this.phase === 'wave'; }

  build(slot: number, type: TowerType): boolean {
    if (!this.canAct() || this.towerAt(slot)) return false;
    const cost = this.buildCost(type);
    if (this.coins < cost) return false;
    const [x, y] = this.map.slots[slot];
    this.coins -= cost;
    this.towers.push({ id: this.nextId++, type, slot, x, y, level: 0, branch: null, cooldown: 0, spent: cost, angle: -Math.PI / 2 });
    return true;
  }
  upgrade(towerId: number, branch = 0): boolean {
    const t = this.towers.find(t => t.id === towerId);
    if (!t || !this.canAct()) return false;
    const cost = this.upgradeCost(t, branch);
    if (cost == null || this.coins < cost) return false;
    this.coins -= cost; t.spent += cost;
    if (t.level === 1) t.branch = branch;
    t.level++;
    return true;
  }
  sell(towerId: number): boolean {
    const i = this.towers.findIndex(t => t.id === towerId);
    if (i < 0 || !this.canAct()) return false;
    this.coins += this.sellValue(this.towers[i]);
    this.towers.splice(i, 1);
    return true;
  }

  // ---------- 波次 ----------
  startWave(): boolean {
    if (this.phase !== 'build' || this.wave >= this.totalWaves) return false;
    this.wave++;
    this.nextIn = -1;
    this.spawnQueue = generateWave(this.wave, this.d.waves, this.d.roster, this.rng, this.press);
    this.waveTime = 0;
    this.waveLeaks = 0;
    this.setPhase('wave');
    return true;
  }

  private setPhase(p: Phase) { this.phase = p; this.phaseT = 0; this.events.push({ t: 'phase', phase: p }); }

  /** 關卡轉場：守住 → 地圖碎裂（塔退費）→ 新地圖組起 → 可以蓋塔 */
  private stepTransition(dt: number) {
    this.phaseT += dt;
    const L = this.d.levels;
    if (this.phase === 'clear' && this.phaseT >= L.clearTime) {
      for (const t of this.towers) this.coins += Math.floor(t.spent * L.refund);
      this.towers = []; this.projectiles = [];
      this.setPhase('crumble');
    } else if (this.phase === 'crumble' && this.phaseT >= L.crumbleTime) {
      this.level++;
      this.loadMap(this.makeMap(this.level));
      this.setPhase('rise');
    } else if (this.phase === 'rise' && this.phaseT >= L.riseTime) {
      this.setPhase('build');
      this.armNext(this.autoCfg?.afterMapDelay ?? -1);
    }
  }

  private spawn(type: EnemyType, hpMul = 1) {
    const def = this.d.enemies[type];
    const pos = this.posAt(0);
    const [a, b] = def.dash?.every ?? [0, 0];
    const hp = def.hp * hpMul;
    this.enemies.push({
      id: this.nextId++, type, hp, maxHp: hp, dist: 0, x: pos.x, y: pos.y,
      slow: 0, slowTime: 0, boss: !!def.boss, dashState: 'walk',
      dashTimer: def.dash ? a + this.rng() * (b - a) : 0, dashDamageAcc: 0, alive: true,
    });
  }

  damage(e: Enemy, raw: number, slow = 0, slowTime = 0) {
    if (!e.alive) return;
    const def = this.d.enemies[e.type];
    let dmg = raw * def.resist;
    if (e.dashState === 'stun' && def.dash) dmg *= def.dash.stunDamageMul;
    e.hp -= dmg;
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
      const reward = Math.round(def.reward * this.mods.rewardMul);
      this.coins += reward; this.stats.coinsEarned += reward; this.stats.cleaned++;
      this.events.push({ t: 'clean', id: e.id, x: e.x, y: e.y, reward, type: e.type });
    }
  }

  private hurtTree(dmg: number) {
    if (this.shield > 0) { this.shield--; this.events.push({ t: 'treeHit', dmg: 0, blocked: true }); return; }
    this.hp -= dmg; this.stats.damageTaken += dmg;
    this.events.push({ t: 'treeHit', dmg, blocked: false });
  }

  // ---------- 主迴圈 ----------
  step(dt: number) {
    if (this.phase === 'clear' || this.phase === 'crumble' || this.phase === 'rise') { this.stepTransition(dt); return; }
    if (this.phase === 'won' || this.phase === 'lost' || this.phase === 'card') return;
    this.phaseT += dt;
    // 連續波次：倒數到 0 自動開下一波
    if (this.phase === 'build' && this.nextIn >= 0) { this.nextIn -= dt; if (this.nextIn <= 0) { this.nextIn = -1; this.startWave(); } }
    this.time += dt;

    if (this.phase === 'wave') {
      this.waveTime += dt;
      while (this.spawnQueue.length && this.spawnQueue[0].at <= this.waveTime) {
        const next = this.spawnQueue.shift()!;
        this.spawn(next.type, next.hpMul);
      }
    }

    // 敵人移動
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const def = this.d.enemies[e.type];
      let speed = def.speed;
      if (def.dash) {
        e.dashTimer -= dt;
        if (e.dashState === 'walk' && e.dashTimer <= 0) { e.dashState = 'warn'; e.dashTimer = def.dash.warn; this.events.push({ t: 'dashWarn', id: e.id }); }
        else if (e.dashState === 'warn') { speed = 0; if (e.dashTimer <= 0) { e.dashState = 'dash'; e.dashTimer = def.dash.duration; e.dashDamageAcc = 0; } }
        else if (e.dashState === 'dash') { speed *= def.dash.speedMul; if (e.dashTimer <= 0) this.resetDash(e); }
        else if (e.dashState === 'stun') { speed = 0; if (e.dashTimer <= 0) this.resetDash(e); }
      }
      if (e.slowTime > 0) { e.slowTime -= dt; speed *= 1 - e.slow; if (e.slowTime <= 0) e.slow = 0; }
      e.dist += speed * dt;
      const p = this.posAt(e.dist); e.x = p.x; e.y = p.y;
      if (e.dist >= this.pathLength) {
        e.alive = false; this.stats.leaked++; this.waveLeaks++;
        this.hurtTree(def.damage);
      }
    }

    // 塔攻擊
    for (const t of this.towers) {
      t.cooldown -= dt;
      if (t.cooldown > 0) continue;
      const s = this.towerStats(t);
      const def = this.d.towers[t.type];
      const inRange = this.enemies.filter(e => e.alive && Math.hypot(e.x - t.x, e.y - t.y) <= s.range);
      if (!inRange.length) continue;
      inRange.sort((a, b) => b.dist - a.dist); // 目標：最前面的
      if (def.kind === 'pulse') {
        for (const e of inRange) this.damage(e, s.damage, s.slow, s.slowTime);
        this.events.push({ t: 'pulse', id: t.id, x: t.x, y: t.y, r: s.range });
      } else {
        const shots = def.kind === 'bullet' ? 1 + this.mods.extraShots : 1;
        for (let i = 0; i < shots; i++) {
          const target = inRange[i % inRange.length];
          const ang = Math.atan2(target.y - t.y, target.x - t.x) + (shots > 1 ? (i - (shots - 1) / 2) * 0.12 : 0);
          t.angle = ang;
          this.projectiles.push({
            id: this.nextId++, kind: def.kind, x: t.x, y: t.y,
            vx: Math.cos(ang), vy: Math.sin(ang), speed: s.projSpeed, damage: s.damage,
            targetId: def.kind === 'bullet' ? target.id : null, pierceLeft: s.pierce, hit: new Set(),
            life: (s.range * 1.4) / s.projSpeed, slow: s.slow, slowTime: s.slowTime, towerType: t.type,
          });
        }
      }
      if (def.kind !== 'pulse') this.events.push({ t: 'fire', id: t.id, angle: t.angle });
      t.cooldown = s.interval;
    }

    // 投射物
    for (const p of this.projectiles) {
      if (p.kind === 'bullet' && p.targetId != null) {
        const tg = this.enemies.find(e => e.id === p.targetId && e.alive);
        if (tg) { const a = Math.atan2(tg.y - p.y, tg.x - p.x); p.vx = Math.cos(a); p.vy = Math.sin(a); }
      }
      p.x += p.vx * p.speed * dt; p.y += p.vy * p.speed * dt; p.life -= dt;
      for (const e of this.enemies) {
        if (!e.alive || p.hit.has(e.id)) continue;
        const r = this.d.enemies[e.type].radius + 6;
        if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 <= r * r) {
          p.hit.add(e.id); this.damage(e, p.damage, p.slow, p.slowTime);
          this.events.push({ t: 'hit', x: p.x, y: p.y });
          p.pierceLeft--;
          if (p.pierceLeft <= 0) { p.life = 0; break; }
        }
      }
    }
    this.projectiles = this.projectiles.filter(p => p.life > 0);
    this.enemies = this.enemies.filter(e => e.alive);

    if (this.hp <= 0) { this.hp = 0; this.setPhase('lost'); return; }

    if (this.phase === 'wave' && this.spawnQueue.length === 0 && this.enemies.length === 0) {
      const pressCfg = this.d.waves.press;
      if (pressCfg?.enabled) {
        if (this.waveLeaks === 0) this.press *= 1.17;
        else if (this.waveLeaks >= 6) this.press *= 0.8;
        else if (this.waveLeaks >= 3) this.press *= 0.9;
        this.press = Math.min(pressCfg.max, Math.max(pressCfg.min, this.press));
      }
      const [base, per] = this.d.waves.waveBonus;
      const bonus = base + per * this.wave;
      this.coins += bonus; this.stats.coinsEarned += bonus;
      this.projectiles = [];
      this.events.push({ t: 'waveEnd', wave: this.wave });
      if (this.wave >= this.totalWaves) this.setPhase('won');
      else if (this.d.waves.cardAfterWaves.includes(this.wave)) { this.rollCards(); this.setPhase('card'); }
      else { this.setPhase('build'); this.armNext(this.autoCfg?.nextDelay ?? -1); }
    }
  }

  private resetDash(e: Enemy) {
    const [a, b] = this.d.enemies[e.type].dash.every;
    e.dashState = 'walk'; e.dashTimer = a + this.rng() * (b - a);
  }

  // ---------- 卡牌 ----------
  private availableCards(): Card[] {
    return (this.d.cards.cards as Card[]).filter(c => c.max == null || (this.pickedCards[c.id] ?? 0) < c.max);
  }
  rollCards() {
    const pool = this.availableCards();
    const w = this.d.cards.rarityWeights;
    const choices: Card[] = [];
    let guard = 0;
    while (choices.length < 3 && guard++ < 200) {
      const r = this.rng() * (w.common + w.rare + w.epic);
      const rarity = r < w.common ? 'common' : r < w.common + w.rare ? 'rare' : 'epic';
      const cands = pool.filter(c => c.rarity === rarity && !choices.some(x => x.name === c.name));
      if (!cands.length) continue;
      choices.push(cands[Math.floor(this.rng() * cands.length)]);
    }
    this.cardChoices = choices;
  }
  reroll(): boolean {
    if (this.phase !== 'card' || this.coins < this.rerollCost) return false;
    this.coins -= this.rerollCost; this.rerollCost += this.d.cards.rerollStep;
    this.rollCards();
    return true;
  }
  pickCard(i: number): boolean {
    if (this.phase !== 'card' || !this.cardChoices[i]) return false;
    const c = this.cardChoices[i];
    for (const m of c.mods) {
      if (m.stat === 'coins') { this.coins += m.value; continue; }
      if (m.stat === 'shield') { this.shield += m.value; continue; }
      const k = m.stat as keyof Mods;
      this.mods[k] = m.op === 'max' ? Math.max(this.mods[k], m.value) : this.mods[k] + m.value;
    }
    this.pickedCards[c.id] = (this.pickedCards[c.id] ?? 0) + 1;
    this.hp = Math.min(this.maxHp, this.hp + this.d.waves.healAfterCard);
    this.cardChoices = [];
    if (this.d.levels?.waveBreaks?.includes(this.wave)) this.setPhase('clear');
    else { this.setPhase('build'); this.armNext(this.autoCfg?.nextDelay ?? -1); }
    return true;
  }

  /** 除錯用：跳至指定波數（1 起算）所屬地圖、補發金幣，並設為可開該波的 build 狀態 */
  debugJumpTo(wave: number) {
    const target = Math.max(1, Math.min(Math.floor(wave), this.totalWaves));
    const breaks: number[] = this.d.levels?.waveBreaks ?? [];
    const targetLevel = breaks.filter(b => b < target).length;
    if (targetLevel !== this.level) {
      this.level = targetLevel;
      this.loadMap(this.makeMap(targetLevel));
    }
    const [base, per] = this.d.waves.waveBonus;
    for (let w = 1; w < target; w++) {
      this.coins += base + per * w + 45 + w * 12;
    }
    this.wave = target - 1;
    this.phase = 'build';
  }

  drainEvents() { const e = this.events; this.events = []; return e; }
}
