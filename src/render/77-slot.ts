// 77 惡搞拉霸機：每波結束跳出來的立體拉霸機（程式產生的低多邊形模型，自己一個小 3D 畫布）
// 規則（扣費、抽獎、給獎）全在 src/logic/sim.ts 的 spin()；這裡只負責轉輪動畫、拉桿與結果文字
// 照 docs/UI-style.md：全螢幕壓暗遮罩、文字與按鈕完全去背
import * as THREE from 'three';
import { COL, TAU, clamp, hex } from './00-util';
import { mesh, makeMat } from './10-gfx';
import { icon } from './71-icons';
import type { Sim, SlotResult, SlotPrize, Boon } from '../logic/sim';

/** 轉輪上的五種圖案；每個轉輪 10 格，每種出現兩次 */
type Sym = 'coin' | 'orange' | 'tower' | 'capy' | 'star';
const SYMS: Sym[] = ['coin', 'orange', 'tower', 'capy', 'star'];
const FACES = 10;
const STEP = TAU / FACES;
/** 中獎圖案：三個塔＝塔變強、三個金幣＝金幣加成、三個橘子＝橘子回復、三個髒卡皮＝怪物變強；星星只當陪襯 */
const PRIZE_SYM: Record<Exclude<SlotPrize, 'nothing'>, Sym> = { tower: 'tower', coins: 'coin', orange: 'orange', monster: 'capy' };
const REEL_R = 0.8;

const GOLD = COL.pharaohGold, GOLD_D = hex(0xc98a12), RED = COL.slotRed, RED_D = COL.slotRedD;
const CREAM = hex(0xfff6e0), INK = hex(0x2a1d16);

/** 轉輪上的小圖案（朝 +z 面向玩家，中心在原點） */
function symbolMesh(sym: Sym, mat: THREE.Material) {
  return mesh(s => {
    if (sym === 'coin') {
      // 一疊金幣：前面一枚立著，後面兩枚斜靠
      const R = [Math.PI / 2, 0, 0] as [number, number, number];
      s.cyl(0.15, 0.15, 0.05, 0, 0, 0.02, GOLD, { n: 14, r: R });
      s.cyl(0.11, 0.11, 0.02, 0, 0, 0.055, GOLD_D, { n: 14, r: R });
      s.box(0.035, 0.12, 0.02, 0, 0, 0.07, GOLD, { jit: 0 });
      s.cyl(0.12, 0.12, 0.04, -0.12, -0.06, -0.05, GOLD_D, { n: 12, r: [Math.PI / 2, 0, 0.5] });
      s.cyl(0.12, 0.12, 0.04, 0.12, -0.06, -0.05, GOLD_D, { n: 12, r: [Math.PI / 2, 0, -0.5] });
    } else if (sym === 'orange') {
      s.sph(0.15, 0, -0.01, 0, COL.orange, { w: 10, h: 8 });
      s.cyl(0.015, 0.015, 0.06, 0, 0.16, 0, COL.woodD);
      s.sph(0.06, 0.06, 0.17, 0, COL.leaf, { s: [1.2, 0.45, 0.7] });
    } else if (sym === 'tower') {
      s.cyl(0.11, 0.13, 0.2, 0, -0.06, 0, COL.stone, { n: 8 });
      s.cone(0.15, 0.14, 0, 0.11, 0, COL.water, { n: 8 });
      s.box(0.05, 0.05, 0.02, 0, -0.04, 0.12, INK);
      s.box(0.2, 0.025, 0.2, 0, -0.17, 0, COL.stoneD);
    } else if (sym === 'capy') {
      // 髒兮兮的生氣卡皮頭
      s.sph(0.15, 0, 0, 0, COL.fur, { s: [1, 0.9, 0.85] });
      s.box(0.13, 0.08, 0.08, 0, -0.04, 0.11, COL.snout);
      s.box(0.05, 0.02, 0.01, 0, -0.02, 0.155, COL.nose);
      s.sph(0.025, -0.06, 0.05, 0.11, COL.eye); s.sph(0.025, 0.06, 0.05, 0.11, COL.eye);
      s.box(0.06, 0.015, 0.01, -0.06, 0.09, 0.12, COL.angry, { r: [0, 0, -0.5] });
      s.box(0.06, 0.015, 0.01, 0.06, 0.09, 0.12, COL.angry, { r: [0, 0, 0.5] });
      s.sph(0.04, -0.11, 0.12, 0, COL.furD); s.sph(0.04, 0.11, 0.12, 0, COL.furD);
      s.sph(0.05, 0.08, -0.08, 0.07, COL.mud); s.sph(0.035, -0.09, 0.02, 0.09, COL.mud);
    } else {
      // 金色大星星（大獎）
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU;
        s.cone(0.07, 0.17, Math.sin(a) * 0.1, Math.cos(a) * 0.1, 0, GOLD, { n: 4, r: [0, 0, -a] });
      }
      s.cyl(0.1, 0.1, 0.07, 0, 0, 0, GOLD, { n: 10, r: [Math.PI / 2, 0, 0] });
    }
  }, mat, false);
}

class Machine {
  root = new THREE.Group();
  reels: { g: THREE.Group; ang: number; from: number; to: number; t0: number; dur: number }[] = [];
  lever = new THREE.Group();
  bulbsA: THREE.MeshStandardMaterial;
  bulbsB: THREE.MeshStandardMaterial;
  leverT = 9;
  /** 大獎時燈泡狂閃的剩餘秒數 */
  party = 0;
  /** 每格的圖案（三個轉輪同一套排列，但起始相位不同） */
  faces: Sym[] = [];

  constructor() {
    const mat = makeMat({ rough: 0.55 });
    const shiny = makeMat({ rough: 0.3, metal: 0.45 });
    for (let i = 0; i < FACES; i++) this.faces.push(SYMS[i % SYMS.length]);
    // 機身：紅色櫃體（前面挖出轉輪窗）＋金邊＋圓弧頂
    this.root.add(mesh(s => {
      s.box(2.5, 2.3, 1.0, 0, 1.15, -0.2, RED);
      // 前面板：窗戶上下左右四塊，轉輪從窗口露出來
      s.box(2.5, 1.1, 0.5, 0, 0.55, 0.55, RED);
      s.box(2.5, 0.3, 0.5, 0, 2.15, 0.55, RED);
      s.box(0.19, 0.9, 0.5, -1.155, 1.55, 0.55, RED);
      s.box(0.19, 0.9, 0.5, 1.155, 1.55, 0.55, RED);
      s.box(2.12, 0.9, 0.02, 0, 1.55, 0.31, INK);
      s.box(2.62, 0.14, 1.42, 0, 0.07, 0, GOLD_D);
      s.box(2.62, 0.12, 1.42, 0, 2.3, 0, GOLD_D);
      s.cyl(1.25, 1.25, 1.3, 0, 2.3, 0, RED_D, { n: 16, r: [Math.PI / 2, 0, 0] });
      // 窗框（金）與轉輪隔板
      s.box(2.26, 0.08, 0.1, 0, 2.02, 0.84, GOLD); s.box(2.26, 0.08, 0.1, 0, 1.08, 0.84, GOLD);
      s.box(0.08, 1.02, 0.1, -1.1, 1.55, 0.84, GOLD); s.box(0.08, 1.02, 0.1, 1.1, 1.55, 0.84, GOLD);
      s.box(0.07, 0.9, 0.5, -0.36, 1.55, 0.5, GOLD_D); s.box(0.07, 0.9, 0.5, 0.36, 1.55, 0.5, GOLD_D);
      // 中獎線
      s.box(0.12, 0.05, 0.06, -1.0, 1.55, 0.9, COL.angry, { jit: 0 }); s.box(0.12, 0.05, 0.06, 1.0, 1.55, 0.9, COL.angry, { jit: 0 });
      // 出幣口與托盤
      s.box(1.0, 0.28, 0.1, 0, 0.5, 0.82, INK);
      s.box(1.5, 0.14, 0.6, 0, 0.28, 1.0, GOLD);
      s.box(1.3, 0.06, 0.45, 0, 0.36, 1.03, GOLD_D);
      for (let i = 0; i < 6; i++) s.cyl(0.08, 0.08, 0.03, -0.45 + i * 0.18, 0.41, 1.0 + (i % 2) * 0.1, GOLD, { n: 10, r: [0.2, 0, 0.1 * i] });
      // 招牌板（圓頂上方）
      s.box(2.0, 0.6, 0.16, 0, 3.85, 0.1, CREAM);
      s.box(2.12, 0.08, 0.2, 0, 4.17, 0.1, GOLD); s.box(2.12, 0.08, 0.2, 0, 3.53, 0.1, GOLD);
      s.box(0.12, 0.3, 0.12, -0.7, 3.4, 0.1, GOLD_D); s.box(0.12, 0.3, 0.12, 0.7, 3.4, 0.1, GOLD_D);
      // 招牌上的橘子跟小卡皮
      s.sph(0.2, -0.55, 3.85, 0.21, COL.orange); s.sph(0.07, -0.47, 4.06, 0.21, COL.leaf, { s: [1.3, 0.5, 0.8] });
      s.sph(0.2, 0.55, 3.82, 0.21, COL.fur, { s: [1.1, 0.9, 0.9] }); s.box(0.2, 0.11, 0.1, 0.55, 3.77, 0.37, COL.snout);
      s.sph(0.03, 0.48, 3.88, 0.37, COL.eye); s.sph(0.03, 0.62, 3.88, 0.37, COL.eye);
      s.box(0.38, 0.38, 0.06, 0, 3.85, 0.21, RED);
      s.sph(0.09, 0, 3.85, 0.26, GOLD);
      // 腳
      for (const x of [-1.05, 1.05]) for (const z of [-0.45, 0.45]) s.cyl(0.1, 0.13, 0.12, x, -0.06, z, GOLD_D);
      // 拉桿底座
      s.cyl(0.18, 0.18, 0.22, 1.36, 1.3, 0, GOLD_D, { r: [0, 0, Math.PI / 2] });
    }, mat));
    // 燈泡：兩組交錯閃爍
    this.bulbsA = new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffb300, emissiveIntensity: 1, roughness: 0.4 });
    this.bulbsB = this.bulbsA.clone();
    const bulbs = (odd: boolean) => mesh(s => {
      let k = 0;
      for (let i = 0; i <= 12; i++) {
        const a = Math.PI * (i / 12);
        if ((k++ % 2 === 1) === odd) s.sph(0.07, Math.cos(a) * 1.18, 2.3 + Math.sin(a) * 1.18 * 0.62 + 0.04, 0.68, CREAM);
      }
      for (let i = 0; i < 8; i++) if ((k++ % 2 === 1) === odd) s.sph(0.06, -0.9 + i * 0.257, 4.17, 0.22, CREAM);
    }, odd ? this.bulbsB : this.bulbsA, false);
    this.root.add(bulbs(false), bulbs(true));
    // 三個轉輪：軸心沿 X，圖案貼在圓周上
    const reelMat = makeMat({ rough: 0.7 });
    const symMat = makeMat({ rough: 0.5 });
    for (let r = 0; r < 3; r++) {
      const g = new THREE.Group();
      g.position.set((r - 1) * 0.72, 1.55, -0.1);
      g.add(mesh(s => s.cyl(REEL_R, REEL_R, 0.62, 0, 0, 0, CREAM, { n: FACES * 3, r: [0, 0, Math.PI / 2], jit: 0.02 }), reelMat, false));
      for (let i = 0; i < FACES; i++) {
        const m = symbolMesh(this.faces[i], symMat);
        const a = i * STEP;
        m.position.set(0, Math.sin(a) * (REEL_R + 0.02), Math.cos(a) * (REEL_R + 0.02));
        m.rotation.x = -a;
        m.scale.setScalar(1.55);
        g.add(m);
      }
      const start = Math.floor(Math.random() * FACES);
      const ang = start * STEP;
      g.rotation.x = ang;
      this.reels.push({ g, ang, from: ang, to: ang, t0: 0, dur: 0 });
      this.root.add(g);
    }
    // 拉桿（繞底座轉）
    this.lever.position.set(1.48, 1.3, 0);
    this.lever.add(mesh(s => {
      s.cyl(0.045, 0.045, 1.05, 0, 0.52, 0, COL.stone);
      s.sph(0.17, 0, 1.08, 0, RED);
      s.sph(0.05, -0.05, 1.14, 0.12, hex(0xff8a80));
    }, shiny));
    this.lever.rotation.x = -0.15;
    this.root.add(this.lever);
  }

  /** 讓轉輪 r 在 dur 秒後停在第 face 格（正面朝玩家） */
  spinTo(r: number, face: number, now: number, dur: number) {
    const R = this.reels[r];
    // 轉輪 rotation.x = face×STEP 時，第 face 格會轉到正前方
    const base = face * STEP;
    let to = base;
    while (to < R.ang + TAU * (3 + r)) to += TAU; // 至少多轉幾圈，越右邊轉越久
    R.from = R.ang; R.to = to; R.t0 = now; R.dur = dur;
  }
  /** 找一格是 sym 的位置（每種有兩格，隨便挑一格） */
  faceOf(sym: Sym) {
    const idx = this.faces.map((f, i) => (f === sym ? i : -1)).filter(i => i >= 0);
    return idx[Math.floor(Math.random() * idx.length)];
  }
  pull() { this.leverT = 0; }

  update(now: number, dt: number) {
    let spinning = false;
    for (const R of this.reels) {
      if (R.dur <= 0) continue;
      const k = clamp((now - R.t0) / R.dur, 0, 1);
      // 先快轉、最後回彈一點點停住
      const e = 1 - Math.pow(1 - k, 3);
      // 停下前輕輕回彈（平滑，不會跳格）
      const over = k > 0.75 ? Math.sin(((k - 0.75) / 0.25) * Math.PI) * 0.05 : 0;
      R.ang = R.from + (R.to - R.from) * e + over;
      R.g.rotation.x = R.ang;
      if (k >= 1) { R.ang = R.to % TAU; R.g.rotation.x = R.ang; R.dur = 0; } else spinning = true;
    }
    // 拉桿：0.18 秒拉下，0.5 秒彈回
    this.leverT += dt;
    const lt = this.leverT;
    const down = lt < 0.18 ? lt / 0.18 : lt < 0.68 ? 1 - (lt - 0.18) / 0.5 : 0;
    this.lever.rotation.x = -0.15 + down * 1.9 + (lt > 0.68 && lt < 1 ? Math.sin((lt - 0.68) * 30) * 0.06 * (1 - (lt - 0.68) / 0.32) : 0);
    // 燈泡：平常慢慢交錯、轉動時加快、大獎狂閃
    this.party = Math.max(0, this.party - dt);
    const hz = this.party > 0 ? 12 : spinning ? 5 : 1.4;
    const on = Math.sin(now * hz * TAU * 0.5) > 0;
    this.bulbsA.emissiveIntensity = on ? 1.4 : 0.15;
    this.bulbsB.emissiveIntensity = on ? 0.15 : 1.4;
    // 轉動時整台機器喀啦喀啦抖動（剛拉下最大力、轉輪停下就停）；大獎時抖更兇
    const pullKick = lt < 0.5 ? 1 - lt / 0.5 : 0;
    const amp = this.party > 0 ? 0.05 : spinning ? 0.018 + pullKick * 0.035 : 0;
    this.root.position.x = amp * (Math.sin(now * 53) + Math.sin(now * 37) * 0.6);
    this.root.position.y = amp * 0.6 * Math.abs(Math.sin(now * 61));
    this.root.rotation.z = amp * 0.35 * Math.sin(now * 47);
    this.root.rotation.y = Math.sin(now * 0.6) * 0.06;
    return spinning;
  }
}

export class SlotMachineUI {
  el = document.createElement('div');
  isOpen = false;
  /** 收起或開下一波時通知主程式（主程式負責恢復遊戲） */
  onClose: () => void = () => {};
  /** 抽到獎時通知主程式（飄字、音效） */
  onResult: (r: SlotResult, text: string) => void = () => {};
  private canvas = document.createElement('canvas');
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  private m: Machine | null = null;
  private raf = 0;
  private last = 0;
  private busy = false;
  private pending: { r: SlotResult; text: string } | null = null;
  private sim: (() => Sim) | null = null;
  private msgEl!: HTMLElement;
  private coinEl!: HTMLElement;
  private spinBtn!: HTMLButtonElement;
  private pulls = 0;
  /** 轉動中顯示的金幣（停下才揭曉中獎金額） */
  private shownCoins: number | null = null;
  private spinAt = 0;

  constructor() {
    this.el.id = 'slot'; this.el.hidden = true; this.el.classList.add('out');
    const css = document.createElement('style');
    css.textContent = `
#slot{position:fixed;inset:0;z-index:55;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:var(--s2);padding:max(var(--s5),env(safe-area-inset-top)) var(--s4) max(var(--s5),env(safe-area-inset-bottom));background:var(--scrim-bg);backdrop-filter:var(--scrim-blur);-webkit-backdrop-filter:var(--scrim-blur);color:var(--label-1);text-shadow:var(--field-shadow);text-align:center;transition:opacity .25s var(--ease)}
#slot[hidden]{display:none}
#slot.out{opacity:0;pointer-events:none}
#slot h2{margin:0;font-size:22px;font-weight:700;letter-spacing:.06em}
#slot h2 em{font-style:normal;color:var(--tint);text-shadow:var(--tint-glow)}
#slot .sub{margin:0;font-size:13px;color:var(--label-2)}
#slot .coins{font-size:17px;font-weight:600;font-variant-numeric:tabular-nums;display:inline-flex;align-items:center;gap:6px;color:var(--yellow)}
#slot .coins .svg-ico{filter:var(--icon-shadow)}
#slot canvas{width:min(86vw,340px);height:min(96vw,380px);touch-action:none;cursor:pointer;filter:drop-shadow(0 10px 24px rgba(0,0,0,.55))}
#slot .msg{min-height:52px;margin:0;font-size:17px;font-weight:600;line-height:1.45;max-width:340px;display:flex;align-items:center;justify-content:center}
#slot .msg.good{color:var(--green)}#slot .msg.bad{color:var(--red)}#slot .msg.big{color:var(--tint);text-shadow:var(--tint-glow);font-size:22px}
#slot .row{display:flex;gap:var(--s4);align-items:center;justify-content:center}
#slot button{min-height:56px;min-width:120px;border:0;background:transparent;font:inherit;cursor:pointer;display:inline-flex;flex-direction:row;align-items:center;justify-content:center;gap:var(--s2);transition:transform .15s var(--spring)}
#slot button:active{transform:scale(.95)}
#slot .spin{color:var(--tint);text-shadow:var(--tint-glow);font-size:22px;font-weight:800;min-width:180px}
#slot .spin .svg-ico{filter:var(--tint-drop)}
#slot .spin:disabled{color:var(--label-3);text-shadow:var(--field-shadow);cursor:default}
#slot .quit{color:var(--label-2);font-size:17px;font-weight:600;text-shadow:var(--field-shadow)}
@media (prefers-reduced-motion: reduce){#slot{transition:none}}
`;
    document.head.appendChild(css);
    this.el.innerHTML = `
      <h2>卡皮<em>拉霸機</em></h2>
      <p class="sub"></p>
      <span class="coins"></span>
      <div class="cv"></div>
      <p class="msg">點拉桿或按下面的按鈕試試手氣</p>
      <div class="row">
        <button class="quit" data-a="quit">不玩了</button>
        <button class="spin" data-a="spin">${icon('play', 20)} 拉一次</button>
      </div>`;
    this.el.querySelector('.cv')!.appendChild(this.canvas);
    this.msgEl = this.el.querySelector('.msg')!;
    this.coinEl = this.el.querySelector('.coins')!;
    this.spinBtn = this.el.querySelector('.spin')!;
    this.spinBtn.addEventListener('click', () => this.spin());
    this.el.querySelector('.quit')!.addEventListener('click', () => { if (!this.busy) this.close(true); });
    this.canvas.addEventListener('pointerdown', e => { e.preventDefault(); this.spin(); });
    document.body.appendChild(this.el);
    this.scene.add(new THREE.HemisphereLight(0xfff4e0, 0x403040, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(2.5, 5, 6); this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0xffc27a, 1.1); rim.position.set(-4, 2, -3); this.scene.add(rim);
  }

  open(getSim: () => Sim) {
    this.sim = getSim;
    if (!this.renderer) {
      try {
        this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true });
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      } catch { this.renderer = null; }
      this.m = new Machine();
      this.scene.add(this.m.root);
    }
    const cost = getSim().slotCost ?? 1;
    (this.el.querySelector('.sub') as HTMLElement).textContent = `每拉一次 ${cost} 金幣・三個一樣才中・加成整輪有效・小心髒卡皮`;
    this.spinBtn.innerHTML = `${icon('play', 20)} 拉一次・${cost}`;
    this.pulls = 0;
    this.busy = false; this.pending = null;
    this.setMsg('點拉桿或按下面的按鈕試試手氣');
    this.isOpen = true;
    this.el.hidden = false;
    requestAnimationFrame(() => this.el.classList.remove('out'));
    this.resize();
    this.refresh();
    this.last = performance.now();
    cancelAnimationFrame(this.raf);
    // 迴圈出錯也不能停：轉輪動畫壞掉時至少要揭曉結果、按鈕要能再按
    const loop = () => {
      if (!this.isOpen) return;
      try { this.tick(performance.now()); } catch (err) { console.error(err); this.finishNow(); }
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** byUser：玩家按「不玩了」（要告訴規則層收起）；false＝規則層已經收起（金幣不夠） */
  close(byUser: boolean) {
    if (!this.isOpen) return;
    if (byUser) this.sim?.().closeSlot();
    this.isOpen = false;
    this.el.classList.add('out');
    cancelAnimationFrame(this.raf);
    setTimeout(() => { if (!this.isOpen) this.el.hidden = true; }, 260);
    this.onClose();
  }

  private resize() {
    if (!this.renderer) return;
    const w = this.canvas.clientWidth || 300, h = this.canvas.clientHeight || 340;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.cam.position.set(0, 2.5, 10.4);
    this.cam.lookAt(0, 2.0, 0);
    this.cam.updateProjectionMatrix();
  }

  private setMsg(text: string, kind = '') {
    this.msgEl.textContent = text;
    this.msgEl.className = 'msg' + (kind ? ' ' + kind : '');
  }

  private refresh() {
    const s = this.sim?.();
    if (!s) return;
    this.coinEl.innerHTML = `${icon('coin', 16)} 金幣 ${this.shownCoins ?? s.coins}`;
    const cost = s.slotCost ?? 1;
    this.spinBtn.disabled = this.busy || s.coins < cost;
  }

  private spin() {
    const s = this.sim?.();
    if (!s || this.busy || !this.m) return;
    const before = s.coins;
    const r = s.spin();
    if (!r) { this.close(false); return; }
    this.busy = true;
    this.shownCoins = before - (s.slotCost ?? 1);
    this.pulls++;
    const m = this.m, now = performance.now() / 1000;
    this.spinAt = now;
    m.pull();
    // 決定三個轉輪停在哪：中獎＝三個一樣；銘謝惠顧＝故意差一點（常常前兩個一樣）
    let faces: number[];
    if (r.prize === 'nothing') {
      const a = SYMS[Math.floor(Math.random() * SYMS.length)];
      const others = SYMS.filter(x => x !== a);
      const b = others[Math.floor(Math.random() * others.length)];
      const tease = Math.random() < 0.55;
      const pick = tease ? [a, a, b] : [a, b, SYMS[Math.floor(Math.random() * SYMS.length)]];
      faces = pick.map(x => m.faceOf(x));
    } else {
      const sym = PRIZE_SYM[r.prize];
      faces = [0, 1, 2].map(() => m.faceOf(sym));
    }
    faces.forEach((f, i) => m.spinTo(i, f, now + 0.12, 0.9 + i * 0.38));
    this.pending = { r, text: this.describe(s, r) };
    this.setMsg('轉轉轉…');
    this.refresh();
  }

  private describe(s: Sim, r: SlotResult): string {
    const pct = (b: Boon) => `${Math.round((s.boonMul(b) - 1) * 100)}%`;
    const step = (b: Boon) => {
      const P = s.d.slots.prizes;
      const v = P.tower.kinds[b]?.step ?? P.monster.kinds[b]?.step ?? (b === 'coins' ? P.coins.step : 0);
      return `${Math.round(v * 100)}%`;
    };
    switch (r.boon) {
      case null: return ['銘謝惠顧', '差一點點！', '卡皮在偷笑…', '再來一次？'][this.pulls % 4];
      case 'damage': return `全部塔攻擊力 +${step('damage')}（累積 +${pct('damage')}）`;
      case 'rate': return `全部塔射速 +${step('rate')}（累積 +${pct('rate')}）`;
      case 'range': return `全部塔射程 +${step('range')}（累積 +${pct('range')}）`;
      case 'coins': return `每隻怪掉的金幣 +${step('coins')}（累積 +${pct('coins')}）`;
      case 'regen': return `${r.oranges > 0 ? `橘子 +${r.oranges}，` : ''}之後每守住一波回 ${s.regenPerWave} 顆`;
      case 'hp': return `糟糕！之後的怪物血量 +${step('hp')}（累積 +${pct('hp')}）`;
      case 'speed': return `糟糕！之後的怪物跑速 +${step('speed')}（累積 +${pct('speed')}）`;
      case 'count': return `糟糕！之後的怪物數量 +${step('count')}（累積 +${pct('count')}）`;
    }
    return '';
  }

  /** 轉輪立刻停到結果（動畫出錯或轉太久時的保險） */
  private finishNow() {
    if (this.m) for (const R of this.m.reels) if (R.dur > 0) { R.ang = R.to % TAU; R.g.rotation.x = R.ang; R.dur = 0; }
    if (this.m) this.m.leverT = 9;
    this.reveal();
  }

  private tick(tMs: number) {
    const dt = Math.min(0.1, (tMs - this.last) / 1000); this.last = tMs;
    const now = tMs / 1000;
    if (!this.m) return;
    const spinning = this.m.update(now, dt);
    if (this.busy && now - this.spinAt > 4) this.finishNow();
    if (this.busy && !spinning && this.m.leverT > 0.3 && this.pending) this.reveal();
    if (this.renderer) this.renderer.render(this.scene, this.cam);
  }

  /** 揭曉結果：顯示文字、恢復按鈕；金幣不夠就收起 */
  private reveal() {
    if (!this.pending || !this.m) return;
    {
      const { r, text } = this.pending;
      this.pending = null;
      this.busy = false;
      this.shownCoins = null;
      const kind = r.prize === 'monster' ? 'bad' : r.prize === 'nothing' ? '' : 'good';
      if (r.prize === 'tower') this.m.party = 1.6;
      this.setMsg(text, kind);
      this.onResult(r, text);
      this.refresh();
      const s = this.sim?.();
      if (s && !s.slotOpen) {
        this.setMsg(`${text}・金幣不夠，拉霸機收起來了`, kind);
        setTimeout(() => this.close(false), 1600);
      }
    }
  }
}

