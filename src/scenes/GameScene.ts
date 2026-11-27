import Phaser from 'phaser';
import { Sim, TowerType, Tower } from '../logic/sim';
import { SHEETS, angleToDir, resolveSheet, hasSprites, Dir } from './towerSprites';

const TOWER_HEIGHT = 118; // 塔在畫面上的高度（邏輯像素）

const W = 720, H = 1280, TOP = 80, FIELD_H = 960, BOT = TOP + FIELD_H;
const FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
const TYPES: TowerType[] = ['watergun', 'sprinkler', 'cannon'];
const hex = (s: string) => parseInt(s.slice(1), 16);
const RARITY_COLOR: Record<string, number> = { common: 0x9aa5b1, rare: 0x3fa9f5, epic: 0xb46cff };
const RARITY_NAME: Record<string, string> = { common: '普通', rare: '稀有', epic: '史詩' };

interface Btn { x: number; y: number; w: number; h: number; on: () => void; enabled: boolean }
interface Floater { t: Phaser.GameObjects.Text; life: number }
interface Fx { x: number; y: number; r: number; life: number; max: number; color: number }

export class GameScene extends Phaser.Scene {
  sim!: Sim;
  g!: Phaser.GameObjects.Graphics;
  ui!: Phaser.GameObjects.Container;
  hud!: Phaser.GameObjects.Text;
  hud2!: Phaser.GameObjects.Text;
  btns: Btn[] = [];
  selected: number | null = null;
  speed = 1;
  uiKey = '';
  floaters: Floater[] = [];
  fx: Fx[] = [];
  shake = 0;
  acc = 0;
  seed = Date.now() % 100000;
  towerSprites = new Map<number, { spr: Phaser.GameObjects.Sprite; shootUntil: number; shootDur: number; dir: Dir }>();

  constructor() { super('game'); }

  preload() {
    for (const m of SHEETS) this.load.spritesheet(m.key, m.url, { frameWidth: m.frameWidth, frameHeight: m.frameHeight });
  }

  create() {
    this.towerSprites = new Map(); this.btns = []; this.selected = null; this.uiKey = ''; this.floaters = []; this.fx = []; this.shake = 0; this.acc = 0;
    this.sim = new Sim(this.seed);
    (window as any).__scene = this;
    this.drawStatic();
    this.g = this.add.graphics();
    this.hud = this.add.text(20, 18, '', { fontFamily: FONT, fontSize: '28px', color: '#ffffff' });
    this.hud2 = this.add.text(W - 20, 18, '', { fontFamily: FONT, fontSize: '28px', color: '#ffe066' }).setOrigin(1, 0);
    this.ui = this.add.container(0, 0).setDepth(10);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onTap(p.x, p.y));
  }

  drawStatic() {
    const s = this.add.graphics();
    s.fillStyle(0x2b3a2e).fillRect(0, 0, W, H);
    s.fillStyle(0x7fb069).fillRect(0, TOP, W, FIELD_H);
    // 小路
    const pts = this.sim.d.map.path as number[][];
    s.lineStyle(64, 0xc9a66b, 1);
    s.beginPath(); s.moveTo(pts[0][0], pts[0][1] + TOP);
    for (const [x, y] of pts.slice(1)) s.lineTo(x, y + TOP);
    s.strokePath();
    for (const [x, y] of pts) s.fillStyle(0xc9a66b).fillCircle(x, y + TOP, 32);
    s.fillStyle(0x1f2a22).fillRect(0, 0, W, TOP);
    s.fillStyle(0x1f2a22).fillRect(0, BOT, W, H - BOT);
  }

  // ---------- 互動 ----------
  onTap(x: number, y: number) {
    for (const b of [...this.btns].reverse()) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { if (b.enabled) b.on(); return; }
    }
    if (this.sim.phase === 'card' || this.sim.phase === 'won' || this.sim.phase === 'lost') return;
    if (y > TOP && y < BOT) {
      const slots = this.sim.d.map.slots as number[][];
      let hit: number | null = null;
      slots.forEach(([sx, sy], i) => { if (Math.hypot(sx - x, sy + TOP - y) < 50) hit = i; });
      this.selected = hit === this.selected ? null : hit;
      this.uiKey = '';
    }
  }

  // ---------- UI ----------
  addBtn(x: number, y: number, w: number, h: number, label: string, on: () => void, enabled = true, color = 0x3d5a80, size = 26) {
    const bg = this.add.graphics();
    bg.fillStyle(enabled ? color : 0x444b55, 1).fillRoundedRect(x, y, w, h, 14);
    bg.lineStyle(3, 0xffffff, enabled ? 0.35 : 0.1).strokeRoundedRect(x, y, w, h, 14);
    const t = this.add.text(x + w / 2, y + h / 2, label, { fontFamily: FONT, fontSize: `${size}px`, color: enabled ? '#ffffff' : '#8a929c', align: 'center', lineSpacing: 4 }).setOrigin(0.5);
    this.ui.add([bg, t]);
    this.btns.push({ x, y, w, h, on, enabled });
  }
  addText(x: number, y: number, s: string, size = 24, color = '#ffffff', ox = 0) {
    const t = this.add.text(x, y, s, { fontFamily: FONT, fontSize: `${size}px`, color, align: ox === 0.5 ? 'center' : 'left', lineSpacing: 6, wordWrap: { width: 640 } }).setOrigin(ox, 0);
    this.ui.add(t); return t;
  }

  rebuildUI() {
    const s = this.sim;
    const sel = this.selected != null ? s.towerAt(this.selected) : null;
    const key = [s.phase, s.coins, this.selected, sel?.level, sel?.id, this.speed, s.cardChoices.map(c => c.id).join(), s.rerollCost].join('|');
    if (key === this.uiKey) return;
    this.uiKey = key;
    this.ui.removeAll(true); this.btns = [];

    if (s.phase === 'card') return this.cardUI();
    if (s.phase === 'won' || s.phase === 'lost') return this.endUI();

    const y0 = BOT + 16;
    // 右側：下一波／速度
    if (s.phase === 'build') this.addBtn(500, y0, 200, 120, `下一波 ▶\n第 ${s.wave + 1}/${s.totalWaves} 波`, () => { s.startWave(); this.selected = null; this.uiKey = ''; }, true, 0xd1495b, 26);
    else this.addBtn(500, y0, 200, 120, `第 ${s.wave}/${s.totalWaves} 波\n進行中`, () => {}, false);
    this.addBtn(500, y0 + 136, 200, 76, this.speed === 1 ? '速度 1×' : '速度 2× ⏩', () => { this.speed = this.speed === 1 ? 2 : 1; this.uiKey = ''; }, true, 0x5c677d);

    // 左側：選取資訊
    if (this.selected == null) {
      this.addText(24, y0 + 10, '點地圖上的 ○ 格位來蓋塔', 26, '#cfd8dc');
      this.addText(24, y0 + 60, '水槍：單體快速・可對空\n灑水器：範圍持續・只打地面\n水砲：直線穿透・可對空', 22, '#90a4ae');
    } else if (!sel) {
      TYPES.forEach((type, i) => {
        const def = s.d.towers[type];
        const cost = s.buildCost(type);
        this.addBtn(16 + i * 158, y0, 146, 196, `${def.name}\n\n💧${cost}`, () => { s.build(this.selected!, type); this.uiKey = ''; }, s.coins >= cost, hex(def.color), 24);
      });
    } else {
      const def = s.d.towers[sel.type];
      const st = s.towerStats(sel);
      const lvName = sel.level < 2 ? `Lv${sel.level + 1}` : `Lv3・${def.branches[sel.branch!].name}`;
      this.addText(24, y0, `${def.name} ${lvName}`, 28, '#ffffff');
      this.addText(24, y0 + 40, `洗淨力 ${st.damage.toFixed(0)}　間隔 ${st.interval.toFixed(2)}s　射程 ${st.range}` + (def.kind === 'pierce' ? `　穿透 ${st.pierce}` : ''), 20, '#b0bec5');
      if (sel.level === 0) {
        const c = s.upgradeCost(sel)!;
        this.addBtn(16, y0 + 80, 300, 116, `升級 Lv2\n💧${c}`, () => { s.upgrade(sel.id); this.uiKey = ''; }, s.coins >= c, 0x2a9d8f);
      } else if (sel.level === 1) {
        def.branches.forEach((b: any, i: number) => {
          this.addBtn(16 + i * 152, y0 + 80, 144, 116, `${b.name}\n💧${b.cost}`, () => { s.upgrade(sel.id, i); this.uiKey = ''; }, s.coins >= b.cost, 0x2a9d8f, 24);
        });
      } else this.addText(24, y0 + 100, '已滿級', 24, '#ffe066');
      this.addBtn(330, y0 + 80, 150, 116, `賣出\n💧${s.sellValue(sel)}`, () => { s.sell(sel.id); this.selected = null; this.uiKey = ''; }, true, 0x6c757d, 24);
    }
  }

  cardUI() {
    const s = this.sim;
    const bg = this.add.graphics(); bg.fillStyle(0x000000, 0.72).fillRect(0, 0, W, H); this.ui.add(bg);
    this.btns.push({ x: 0, y: 0, w: W, h: H, on: () => {}, enabled: false });
    this.addText(W / 2, 190, `第 ${s.wave} 波完成！選一張升級卡`, 36, '#ffe066', 0.5);
    this.addText(W / 2, 245, `（選卡後橘子樹 +${s.d.waves.healAfterCard} HP）`, 24, '#cfd8dc', 0.5);
    s.cardChoices.forEach((c, i) => {
      const y = 310 + i * 230;
      this.addBtn(60, y, 600, 200, `【${RARITY_NAME[c.rarity]}】${c.name}\n\n${c.desc}`, () => { s.pickCard(i); this.uiKey = ''; }, true, RARITY_COLOR[c.rarity], 30);
    });
    this.addBtn(210, 1020, 300, 90, `重抽 💧${s.rerollCost}`, () => { s.reroll(); this.uiKey = ''; }, s.coins >= s.rerollCost, 0x5c677d);
  }

  endUI() {
    const s = this.sim;
    const bg = this.add.graphics(); bg.fillStyle(0x000000, 0.75).fillRect(0, 0, W, H); this.ui.add(bg);
    this.btns.push({ x: 0, y: 0, w: W, h: H, on: () => {}, enabled: false });
    const won = s.phase === 'won';
    this.addText(W / 2, 360, won ? '🍊 守住橘子樹了！' : '🍂 橘子被撞光了…', 48, won ? '#ffe066' : '#ff8a80', 0.5);
    this.addText(W / 2, 460, `到達第 ${s.wave} 波　剩餘 HP ${Math.ceil(s.hp)}\n洗乾淨 ${s.stats.cleaned} 隻　漏掉 ${s.stats.leaked} 隻\n抽到的卡：${Object.keys(s.pickedCards).length} 張`, 28, '#ffffff', 0.5);
    this.addBtn(210, 700, 300, 110, '再玩一次', () => { this.seed++; this.scene.restart(); }, true, 0xd1495b, 32);
  }

  // ---------- 主迴圈 ----------
  update(_t: number, dtMs: number) {
    const s = this.sim;
    this.acc += Math.min(dtMs / 1000, 0.1) * this.speed;
    const step = 1 / 60;
    while (this.acc >= step) { s.step(step); this.acc -= step; }
    for (const e of s.drainEvents()) this.onEvent(e);
    this.hud.setText(`第 ${Math.max(1, s.wave)}/${s.totalWaves} 波　🍊 ${s.oranges}/13（HP ${Math.ceil(s.hp)}）${s.shield ? `　🫧×${s.shield}` : ''}`);
    this.hud2.setText(`💧 ${s.coins}`);
    this.rebuildUI();
    this.render(dtMs / 1000);
  }

  onEvent(e: any) {
    if (e.t === 'clean') this.float(e.x, e.y + TOP, `+${e.reward}`, '#ffe066');
    else if (e.t === 'treeHit') { if (e.blocked) this.float(360, 860, '🫧擋下！', '#b3e5fc'); else { this.float(360, 860, `-${e.dmg}`, '#ff5252'); this.shake = 0.25; } }
    else if (e.t === 'fire') {
      const ts = this.towerSprites.get(e.id);
      if (ts) {
        ts.dir = angleToDir(e.angle);
        ts.shootDur = 0.28; ts.shootUntil = this.sim.time + ts.shootDur;
      }
    }
    else if (e.t === 'pulse') {
      const ts = this.towerSprites.get(e.id);
      if (ts) { ts.shootDur = 0.5; ts.shootUntil = this.sim.time + ts.shootDur; }
      this.fx.push({ x: e.x, y: e.y + TOP, r: e.r, life: 0.35, max: 0.35, color: 0x7bd3ff });
    }
    else if (e.t === 'hit') this.fx.push({ x: e.x, y: e.y + TOP, r: 14, life: 0.15, max: 0.15, color: 0xffffff });
    else if (e.t === 'stun') this.float(360, 500, '擊退！暈眩！', '#ffe066');
    else if (e.t === 'waveEnd') this.float(360, 520, `第 ${e.wave} 波完成`, '#ffffff');
  }

  float(x: number, y: number, s: string, color: string) {
    const t = this.add.text(x, y, s, { fontFamily: FONT, fontSize: '28px', color, stroke: '#000', strokeThickness: 4 }).setOrigin(0.5).setDepth(5);
    this.floaters.push({ t, life: 0.9 });
  }

  render(dt: number) {
    const s = this.sim, g = this.g;
    g.clear();
    const sh = this.shake > 0 ? (Math.random() - 0.5) * 12 : 0;
    this.shake -= dt;
    const oy = TOP;

    // 格位
    (s.d.map.slots as number[][]).forEach(([x, y], i) => {
      if (s.towerAt(i)) return;
      g.lineStyle(4, 0xffffff, this.selected === i ? 0.95 : 0.45).strokeCircle(x + sh, y + oy, 34);
      g.fillStyle(0xffffff, 0.12).fillCircle(x + sh, y + oy, 34);
    });

    // 橘子樹
    const tr = s.d.map.tree;
    g.fillStyle(0x6d4c41).fillRect(tr.x - 12 + sh, tr.y + oy - 10, 24, 50);
    g.fillStyle(0x2e7d32).fillCircle(tr.x + sh, tr.y + oy - 30, 58);
    if (s.shield) g.lineStyle(5, 0xb3e5fc, 0.8).strokeCircle(tr.x + sh, tr.y + oy - 20, 80);
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2, r = i % 2 ? 40 : 24;
      g.fillStyle(i < s.oranges ? 0xff9800 : 0x1b5e20).fillCircle(tr.x + Math.cos(a) * r + sh, tr.y + oy - 30 + Math.sin(a) * r, 9);
    }

    // 塔
    for (const t of s.towers) if (!hasSprites(t.type)) this.drawTower(t, sh);
    this.syncTowerSprites(sh);
    if (this.selected != null) {
      const t = s.towerAt(this.selected);
      if (t && hasSprites(t.type)) g.lineStyle(4, 0xffffff, 0.9).strokeEllipse(t.x, t.y + oy + 34, 90, 30);
      if (t) g.lineStyle(3, 0xffffff, 0.6).strokeCircle(t.x, t.y + oy, s.towerStats(t).range);
    }

    // 敵人
    for (const e of s.enemies) {
      const def = s.d.enemies[e.type];
      const r = def.radius;
      const x = e.x + sh, y = e.y + oy;
      const ratio = e.hp / e.maxHp;
      const base = e.type === 'clean' ? [0xd8, 0xb0, 0x7a] : e.type === 'half' ? [0x9c, 0x6b, 0x3c] : e.type === 'full' ? [0x5d, 0x40, 0x25] : [0x4e, 0x34, 0x1e];
      const k = 1 - ratio; // 越洗越亮
      const col = ((base[0] + (0xe8 - base[0]) * k) << 16) | ((base[1] + (0xc8 - base[1]) * k) << 8) | (base[2] + (0x98 - base[2]) * k);
      if (e.dashState === 'warn') g.lineStyle(6, 0xff1744, 0.9).strokeCircle(x, y, r + 14);
      g.fillStyle(col).fillEllipse(x, y, r * 2.2, r * 1.6);
      g.fillStyle(col).fillCircle(x, y + r * 0.6, r * 0.6);
      g.fillStyle(0x000000).fillCircle(x - r * 0.25, y + r * 0.6, 3).fillCircle(x + r * 0.25, y + r * 0.6, 3);
      if (e.slowTime > 0) g.lineStyle(3, 0x81d4fa, 0.9).strokeEllipse(x, y, r * 2.4, r * 1.8);
      if (e.boss) {
        g.fillStyle(0xffd54f).fillTriangle(x - 18, y - r * 0.8, x - 8, y - r * 0.8 - 22, x, y - r * 0.8).fillTriangle(x, y - r * 0.8, x + 8, y - r * 0.8 - 22, x + 18, y - r * 0.8);
        if (e.dashState === 'stun') for (let i = 0; i < 3; i++) g.fillStyle(0xffeb3b).fillCircle(x + Math.cos(this.simTime() * 6 + i * 2) * 30, y - r - 10 + Math.sin(this.simTime() * 6 + i * 2) * 6, 5);
      }
      // 髒度條
      g.fillStyle(0x000000, 0.6).fillRect(x - r, y - r - 12, r * 2, 6);
      g.fillStyle(0x8d6e63).fillRect(x - r, y - r - 12, r * 2 * ratio, 6);
    }

    // 投射物
    for (const p of s.projectiles) {
      g.fillStyle(p.kind === 'pierce' ? 0xb39ddb : 0x81d4fa).fillCircle(p.x + sh, p.y + oy, p.kind === 'pierce' ? 9 : 6);
    }
    // 特效
    for (const f of this.fx) {
      const k = f.life / f.max;
      g.lineStyle(4, f.color, k * 0.8).strokeCircle(f.x, f.y, f.r * (1.1 - k * 0.3));
      f.life -= dt;
    }
    this.fx = this.fx.filter(f => f.life > 0);
    for (const fl of this.floaters) { fl.life -= dt; fl.t.y -= 40 * dt; fl.t.setAlpha(Math.min(1, fl.life * 2)); if (fl.life <= 0) fl.t.destroy(); }
    this.floaters = this.floaters.filter(f => f.life > 0);
  }

  simTime() { return this.sim.time; }

  syncTowerSprites(sh: number) {
    const s = this.sim;
    const alive = new Set<number>();
    for (const t of s.towers) {
      if (!hasSprites(t.type)) continue;
      alive.add(t.id);
      let ts = this.towerSprites.get(t.id);
      if (!ts) {
        const r0 = resolveSheet(t.type, 's')!;
        ts = { spr: this.add.sprite(t.x, t.y + TOP, r0.sheet.key, 0).setDepth(1), shootUntil: 0, shootDur: 0.28, dir: 's' };
        this.towerSprites.set(t.id, ts);
      }
      const { sheet: m, flip } = resolveSheet(t.type, ts.dir)!;
      const row = t.level < 2 ? t.level : 2 + (t.branch ?? 0);
      const idleN = 3, shootN = m.cols - 3;
      let col: number;
      if (s.time < ts.shootUntil) {
        const k = 1 - (ts.shootUntil - s.time) / ts.shootDur;
        col = 3 + Math.min(shootN - 1, Math.floor(k * shootN));
      } else col = Math.floor(s.time * 4 + t.id) % idleN;
      ts.spr.setTexture(m.key, row * m.cols + col);
      ts.spr.setFlipX(flip);
      ts.spr.setOrigin(flip ? 1 - m.originX : m.originX, m.originY);
      ts.spr.setScale((m as any).scale ?? TOWER_HEIGHT / m.frameHeight);
      ts.spr.setPosition(t.x + sh, t.y + TOP + 36);
    }
    for (const [id, ts] of this.towerSprites) if (!alive.has(id)) { ts.spr.destroy(); this.towerSprites.delete(id); }
  }


  drawTower(t: Tower, sh: number) {
    const g = this.g, def = this.sim.d.towers[t.type];
    const x = t.x + sh, y = t.y + TOP, c = hex(def.color);
    g.fillStyle(0x37474f).fillRoundedRect(x - 34, y - 34, 68, 68, 12);
    g.fillStyle(c).fillCircle(x, y, 24);
    if (def.kind !== 'pulse') {
      g.lineStyle(10, c).beginPath().moveTo(x, y).lineTo(x + Math.cos(t.angle) * 36, y + Math.sin(t.angle) * 36).strokePath();
    }
    for (let i = 0; i <= t.level; i++) g.fillStyle(0xffe066).fillCircle(x - 18 + i * 18, y + 30, 5);
    if (this.selected === t.slot) g.lineStyle(4, 0xffffff, 1).strokeRoundedRect(x - 38, y - 38, 76, 76, 14);
  }
}
