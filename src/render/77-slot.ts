// 77 瘋狂小丑拉霸：每波結束跳出來的小丑頭拉霸機（嘴巴就是轉輪窗；程式產生的低多邊形模型，自己一個小 3D 畫布）
// 小丑是原創造型（雙角弄臣帽、綠捲髮、紅鼻子、荷葉領），會眨眼、亂看、講意味不明的話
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

/** 小丑的台詞：意味不明、有點詭異又有點好笑；依時機各抽一句 */
const LINES = {
  open: ['歡迎光臨……嘻嘻', '今天的運氣是什麼顏色呢？', '來吧，轉一下就好', '金幣在口袋裡會哭喔', '我等你很久了'],
  spin: ['祝你好運', '命運在我嘴裡打轉', '不壞的選擇', '噓……卡皮在偷聽', '轉吧轉吧轉吧', '你確定嗎？', '嘻嘻嘻嘻', '閉上眼睛比較準'],
  good: ['不壞的選擇', '看吧，我說過了', '好事會發生在好人身上……大概', '記住這個感覺', '你今天聞起來很幸運'],
  bad: ['哎呀呀呀', '這不是我的錯喔', '卡皮們會很開心的', '嘻……別看我', '命運也是要吃飯的'],
  nothing: ['再一次就好', '差一點點', '風向不對', '今天的橘子不夠甜', '你剛剛眨眼了'],
  idle: ['你在等什麼？', '我的鼻子會響喔', '時間是圓的', '數到三……算了', '這裡好像有橘子味', '別讓我一直笑'],
  bye: ['下次見……也許', '我會想念你的金幣', '記得回來喔'],
};
const pickLine = (k: keyof typeof LINES) => LINES[k][Math.floor(Math.random() * LINES[k].length)];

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
  /** 中獎時燈泡狂閃的剩餘秒數 */
  party = 0;
  /** 每格的圖案（三個轉輪同一套排列，但起始相位不同） */
  faces: Sym[] = [];
  /** 小丑的會動零件：下巴（講話開合）、眼睛（眨眼）、瞳孔（亂看）、眉毛、鼻子 */
  jaw = new THREE.Group();
  eyes = new THREE.Group();
  pupils: THREE.Group[] = [];
  brows: THREE.Group[] = [];
  nose = new THREE.Group();
  /** 講話剩餘秒數（下巴開合） */
  talk = 0;
  private blinkT = 2;
  private lookT = 0;
  private look = { x: 0, y: 0, tx: 0, ty: 0 };

  constructor() {
    const mat = makeMat({ rough: 0.55 });
    const shiny = makeMat({ rough: 0.3, metal: 0.45 });
    for (let i = 0; i < FACES; i++) this.faces.push(SYMS[i % SYMS.length]);
    const FACE = COL.clownFace, HAIR = COL.clownHair, CHEEK = COL.clownCheek, NOSE = COL.clownNose;
    // 小丑頭：後面一顆大圓頭撐出圓輪廓，前面一圈臉皮圍出嘴巴（嘴巴就是轉輪窗）
    this.root.add(mesh(s => {
      s.sph(1.55, 0, 1.95, -0.9, FACE, { w: 18, h: 14, s: [1, 1, 0.9] });
      // 臉皮：額頭、兩頰（下巴另外做成會動的一塊）
      // 額頭與兩頰用扁球拼，臉的輪廓才是圓的（嘴巴窗口 y 1.1～2.0 留空）
      s.sph(1.32, 0, 2.62, 0.35, FACE, { w: 18, h: 12, s: [1, 0.48, 0.42] });
      s.box(2.3, 0.3, 0.5, 0, 2.15, 0.55, FACE);
      s.sph(0.5, -1.2, 1.6, 0.4, FACE, { s: [0.55, 1.1, 0.8] });
      s.sph(0.5, 1.2, 1.6, 0.4, FACE, { s: [0.55, 1.1, 0.8] });
      s.box(2.12, 0.9, 0.02, 0, 1.55, 0.31, INK);
      // 上嘴唇與嘴角
      s.box(2.34, 0.17, 0.16, 0, 2.06, 0.84, RED);
      s.sph(0.16, -1.13, 1.55, 0.82, RED); s.sph(0.16, 1.13, 1.55, 0.82, RED);
      s.box(0.12, 0.9, 0.14, -1.1, 1.55, 0.83, RED); s.box(0.12, 0.9, 0.14, 1.1, 1.55, 0.83, RED);
      // 上排牙齒（一顆缺牙比較好笑）
      for (const x of [-0.82, -0.5, 0.5, 0.82]) s.box(0.24, 0.12, 0.06, x, 1.93, 0.86, CREAM);
      // 轉輪隔板
      s.box(0.07, 0.9, 0.5, -0.36, 1.55, 0.5, GOLD_D); s.box(0.07, 0.9, 0.5, 0.36, 1.55, 0.5, GOLD_D);
      // 中獎線（嘴角兩側的小紅箭）
      s.box(0.12, 0.05, 0.06, -1.0, 1.55, 0.9, COL.angry, { jit: 0 }); s.box(0.12, 0.05, 0.06, 1.0, 1.55, 0.9, COL.angry, { jit: 0 });
      // 腮紅、眼妝（直的菱形）
      s.sph(0.24, -0.95, 2.3, 0.78, CHEEK, { s: [1, 0.7, 0.25] }); s.sph(0.24, 0.95, 2.3, 0.78, CHEEK, { s: [1, 0.7, 0.25] });
      for (const x of [-0.52, 0.52]) {
        s.box(0.12, 0.12, 0.03, x, 3.0, 0.76, RED_D, { r: [0, 0, Math.PI / 4] });
        s.box(0.1, 0.1, 0.03, x, 2.33, 0.8, RED_D, { r: [0, 0, Math.PI / 4] });
      }
      // 綠色捲髮：兩側各一叢
      for (const sx of [-1, 1]) for (let k = 0; k < 5; k++) {
        s.sph(0.32 - k * 0.02, sx * (1.45 + (k % 2) * 0.14), 2.0 + k * 0.24, -0.55 - (k % 3) * 0.12, HAIR, { w: 8, h: 6 });
      }
      // 弄臣帽：帽圈＋圓帽身＋左右兩根尖角，尖端掛金鈴
      s.cyl(1.16, 1.2, 0.26, 0, 3.32, -0.9, GOLD_D, { n: 20 });
      s.sph(1.12, 0, 3.47, -0.9, RED_D, { s: [1, 0.55, 0.9] });
      for (const sx of [-1, 1]) {
        const a = sx * 0.95, h = 1.5, cx = sx * 0.62, cy = 4.02;
        s.cone(0.5, h, cx, cy, -0.9, sx < 0 ? RED : GOLD_D, { n: 10, r: [0, 0, a] });
        s.sph(0.17, cx - Math.sin(a) * h * 0.5, cy + Math.cos(a) * h * 0.5, -0.9, GOLD);
      }
      // 荷葉領：一圈紅白相間的扁球，前面一個金色領結
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU;
        s.sph(0.38, Math.sin(a) * 1.25, 0.28, -0.3 + Math.cos(a) * 1.0, i % 2 ? RED : CREAM, { s: [1, 0.45, 1] });
      }
      s.box(0.36, 0.26, 0.14, -0.22, 0.3, 0.85, GOLD, { r: [0, 0, 0.3] }); s.box(0.36, 0.26, 0.14, 0.22, 0.3, 0.85, GOLD, { r: [0, 0, -0.3] });
      s.sph(0.1, 0, 0.3, 0.92, GOLD_D);
      // 前面捧著的金幣盤
      s.box(1.5, 0.14, 0.6, 0, -0.1, 1.15, GOLD);
      s.box(1.3, 0.06, 0.45, 0, -0.02, 1.18, GOLD_D);
      for (let i = 0; i < 6; i++) s.cyl(0.08, 0.08, 0.03, -0.45 + i * 0.18, 0.03, 1.15 + (i % 2) * 0.1, GOLD, { n: 10, r: [0.2, 0, 0.1 * i] });
      // 拉桿底座（右耳的位置）
      s.cyl(0.2, 0.2, 0.5, 1.82, 1.5, -0.15, GOLD_D, { r: [0, 0, Math.PI / 2] });
    }, mat));
    // 下巴：下嘴唇＋下巴，講話時往下開
    this.jaw.position.set(0, 1.1, 0.55);
    this.jaw.add(mesh(s => {
      s.box(2.3, 0.25, 0.5, 0, -0.1, 0, FACE);
      s.sph(1.2, 0, -0.32, -0.15, FACE, { w: 16, h: 10, s: [1, 0.38, 0.6] });
      s.box(2.34, 0.17, 0.16, 0, 0, 0.29, RED);
    }, mat));
    this.root.add(this.jaw);
    // 眼睛：眼白＋會亂看的瞳孔；整組可眨眼
    this.eyes.position.set(0, 2.66, 0.78);
    this.eyes.add(mesh(s => { for (const x of [-0.52, 0.52]) s.sph(0.24, x, 0, 0, CREAM, { s: [1, 1.1, 0.45] }); }, mat));
    for (const x of [-0.52, 0.52]) {
      const p = new THREE.Group(); p.position.set(x, 0, 0.1);
      p.add(mesh(s => { s.sph(0.11, 0, 0, 0, INK); s.sph(0.035, 0.035, 0.04, 0.08, CREAM); }, mat));
      this.eyes.add(p); this.pupils.push(p);
    }
    this.root.add(this.eyes);
    // 眉毛：講話、中獎時會挑起來
    for (const sx of [-1, 1]) {
      const b = new THREE.Group(); b.position.set(sx * 0.52, 3.0, 0.8);
      b.add(mesh(s => s.box(0.42, 0.07, 0.05, 0, 0, 0, INK, { r: [0, 0, sx * -0.25] }), mat));
      this.root.add(b); this.brows.push(b);
    }
    // 大紅鼻子（拉桿時會彈一下）
    this.nose.position.set(0, 2.36, 0.92);
    this.nose.add(mesh(s => { s.sph(0.25, 0, 0, 0, NOSE); s.sph(0.06, -0.08, 0.1, 0.18, hex(0xffb3b3)); }, shiny));
    this.root.add(this.nose);
    // 燈泡：沿著帽圈前半圈，兩組交錯閃爍
    this.bulbsA = new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffb300, emissiveIntensity: 1, roughness: 0.4 });
    this.bulbsB = this.bulbsA.clone();
    const bulbs = (odd: boolean) => mesh(s => {
      for (let i = 0; i <= 12; i++) {
        if ((i % 2 === 1) !== odd) continue;
        const a = -1.35 + (i / 12) * 2.7;
        s.sph(0.07, Math.sin(a) * 1.2, 3.32, -0.9 + Math.cos(a) * 1.2, CREAM);
      }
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
    this.lever.position.set(2.08, 1.5, -0.15);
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
    // 講話：下巴開合
    this.talk = Math.max(0, this.talk - dt);
    const mouth = this.talk > 0 ? Math.abs(Math.sin(now * 17)) * 0.14 : 0;
    this.jaw.position.y += (1.1 - mouth - this.jaw.position.y) * Math.min(1, dt * 20);
    // 眨眼（隨機 2～5 秒一次）
    this.blinkT -= dt;
    if (this.blinkT < -0.12) this.blinkT = 2 + Math.random() * 3;
    this.eyes.scale.y = this.blinkT < 0 ? 0.12 : 1;
    // 瞳孔亂看：轉動時盯著轉輪，平常每隔一陣子換方向
    this.lookT -= dt;
    if (this.lookT <= 0) { this.lookT = 0.6 + Math.random() * 1.6; this.look.tx = (Math.random() - 0.5) * 0.14; this.look.ty = (Math.random() - 0.5) * 0.1; }
    const tx = spinning ? Math.sin(now * 9) * 0.07 : this.look.tx, ty = spinning ? -0.06 : this.look.ty;
    this.look.x += (tx - this.look.x) * Math.min(1, dt * 10); this.look.y += (ty - this.look.y) * Math.min(1, dt * 10);
    for (const p of this.pupils) p.position.set(p.position.x > 0 ? 0.52 + this.look.x : -0.52 + this.look.x, this.look.y, 0.1);
    // 眉毛：講話或中獎時挑高
    const lift = (this.talk > 0 ? 0.06 : 0) + (this.party > 0 ? 0.08 * Math.abs(Math.sin(now * 12)) : 0);
    this.brows.forEach(b => { b.position.y = 3.0 + lift; });
    // 鼻子：拉桿那一下彈一下
    const boing = lt < 0.4 ? Math.sin(lt / 0.4 * Math.PI) * 0.35 : 0;
    this.nose.scale.set(1 + boing, 1 - boing * 0.6, 1 + boing);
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
  private sayEl!: HTMLElement;
  private idleT = 0;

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
#slot .say{margin:0;min-height:26px;font-size:17px;font-weight:600;font-style:italic;color:var(--label-1);letter-spacing:.04em;transition:opacity .2s var(--ease)}
#slot .say.hush{opacity:0}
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
      <h2>瘋狂<em>小丑拉霸</em></h2>
      <p class="sub"></p>
      <span class="coins"></span>
      <p class="say"></p>
      <div class="cv"></div>
      <p class="msg">點拉桿或按下面的按鈕試試手氣</p>
      <div class="row">
        <button class="quit" data-a="quit">不玩了</button>
        <button class="spin" data-a="spin">${icon('play', 20)} 拉一次</button>
      </div>`;
    this.el.querySelector('.cv')!.appendChild(this.canvas);
    this.msgEl = this.el.querySelector('.msg')!;
    this.sayEl = this.el.querySelector('.say')!;
    this.coinEl = this.el.querySelector('.coins')!;
    this.spinBtn = this.el.querySelector('.spin')!;
    this.spinBtn.addEventListener('click', () => this.spin());
    this.el.querySelector('.quit')!.addEventListener('click', () => {
      if (this.busy) return;
      this.say(pickLine('bye'));
      setTimeout(() => this.close(true), 650);
    });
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
    this.idleT = 6;
    setTimeout(() => this.say(pickLine('open')), 350);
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
    this.cam.position.set(0, 2.7, 11.6);
    this.cam.lookAt(0, 2.15, 0);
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
    this.say(pickLine('spin'));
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

  /** 小丑講一句話：文字顯示在小丑上方，下巴跟著開合 */
  say(text: string) {
    this.sayEl.textContent = `「${text}」`;
    this.sayEl.classList.remove('hush');
    if (this.m) this.m.talk = Math.min(2.2, 0.35 + text.length * 0.09);
    this.idleT = 6 + Math.random() * 4;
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
    // 閒著太久小丑會自言自語
    if (!this.busy) { this.idleT -= dt; if (this.idleT <= 0) this.say(pickLine('idle')); }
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
      this.say(pickLine(r.prize === 'monster' ? 'bad' : r.prize === 'nothing' ? 'nothing' : 'good'));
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

