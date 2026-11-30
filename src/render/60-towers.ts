// 60 塔：水槍塔 Lv1（木造瞭望台＋卡皮操作員＋藍色水槍）
import * as THREE from 'three';
import { COL, clamp, damp, mulC, TAU } from './00-util';
import { mesh, makeMat } from './10-gfx';
import { Capy } from './50-rig';

export class WaterGunTower {
  root = new THREE.Group();
  turret = new THREE.Group();   // 會轉向的部分（卡皮＋水槍）
  gun = new THREE.Group();
  muzzle = new THREE.Object3D();
  operator: Capy;
  yaw = 0; recoil = 0;
  readonly deckY = 0.95;

  constructor() {
    const mat = makeMat();
    const deck = mesh(s => {
      for (const x of [-0.38, 0.38]) for (const z of [-0.38, 0.38]) {
        s.box(0.1, this.deckY, 0.1, x, this.deckY / 2, z, COL.woodD, { jit: 0.08 });
        s.box(0.16, 0.06, 0.16, x, 0.03, z, COL.stoneD, { jit: 0.1 });
      }
      // 斜撐
      s.box(0.06, 0.06, 0.86, -0.38, 0.45, 0, COL.wood, { r: [0.55, 0, 0] });
      s.box(0.06, 0.06, 0.86, 0.38, 0.45, 0, COL.wood, { r: [-0.55, 0, 0] });
      s.box(0.86, 0.06, 0.06, 0, 0.45, -0.38, COL.wood, { r: [0, 0, 0.55] });
      // 木板平台
      for (let i = 0; i < 5; i++) s.box(0.19, 0.07, 0.96, -0.38 + i * 0.19, this.deckY, 0, i % 2 ? COL.wood : COL.woodL, { jit: 0.07 });
      // 欄杆
      for (const [x, z] of [[-0.44, -0.44], [0.44, -0.44], [-0.44, 0.44], [0.44, 0.44]]) s.box(0.06, 0.28, 0.06, x, this.deckY + 0.17, z, COL.woodD);
      s.box(0.94, 0.05, 0.05, 0, this.deckY + 0.3, -0.44, COL.wood);
      s.box(0.05, 0.05, 0.94, -0.44, this.deckY + 0.3, 0, COL.wood);
      s.box(0.05, 0.05, 0.94, 0.44, this.deckY + 0.3, 0, COL.wood);
    }, mat);
    this.root.add(deck);

    this.turret.position.y = this.deckY + 0.03;
    this.root.add(this.turret);
    this.operator = new Capy(99, 0, 0.62);
    this.operator.showOrange = true; this.operator.setDirt(0);
    this.turret.add(this.operator.root);

    const gunMesh = mesh(s => {
      s.box(0.13, 0.13, 0.42, 0, 0, 0.12, COL.water, { jit: 0.05 });
      s.cyl(0.075, 0.075, 0.2, 0, 0.12, 0.02, COL.orange, { n: 8, r: [0, 0, 0] });
      s.cyl(0.035, 0.045, 0.16, 0, 0, 0.4, mulC(COL.water, 0.7), { n: 7, r: [Math.PI / 2, 0, 0] });
      s.box(0.05, 0.12, 0.05, 0, -0.1, 0.02, COL.woodD);
    }, mat);
    this.gun.add(gunMesh);
    this.gun.position.set(0.1, 0.42, 0.34);
    this.muzzle.position.set(0, 0, 0.5);
    this.gun.add(this.muzzle);
    this.turret.add(this.gun);
  }

  aim(target: THREE.Vector3 | null, dt: number) {
    if (target) {
      const p = this.root.position;
      const want = Math.atan2(target.x - p.x, target.z - p.z);
      let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * (1 - Math.exp(-8 * dt));
    }
    this.turret.rotation.y = this.yaw;
    this.recoil = damp(this.recoil, 0, 14, dt);
    this.gun.position.z = 0.34 - this.recoil * 0.06;
    this.gun.rotation.x = -0.18 - this.recoil * 0.1;
    this.operator.speed = 0;
    this.operator.update(dt);
  }

  muzzleWorld(out = new THREE.Vector3()) { return this.muzzle.getWorldPosition(out); }
}

// ---------------- 戰場用：八種塔（四座基本塔＋四座新塔），各三級與 Lv3 二選一分支 ----------------
export type TowerKind = 'watergun' | 'balloon' | 'bubble' | 'bath' | 'sprinkler' | 'hose' | 'well' | 'sauna';
const RED: [number, number, number] = [0.86, 0.22, 0.2];
const BRASS: [number, number, number] = [0.86, 0.66, 0.3];
const SOAP: [number, number, number] = [0.93, 0.62, 0.86];
const CLOTH: [number, number, number] = [0.22, 0.42, 0.78];

/** 一座塔的 3D 外觀：level 0／1／2＝Lv1～Lv3，branch -1／0／1 */
/** 塔的外觀縮放（只改模型大小，sim 的射程、點擊範圍不變） */
export const TOWER_SCALE = 0.65;

/** 蓋塔／升級時的木鷹架（四根立柱＋橫桿） */
function scaffoldMesh(h: number, mat: THREE.Material) {
  return mesh(s => {
    const w = 0.5;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.box(0.05, h, 0.05, a * w, h / 2, b * w, COL.woodL);
    for (let y = 0.45; y < h; y += 0.5) {
      s.box(w * 2 + 0.05, 0.04, 0.04, 0, y, -w, COL.wood); s.box(w * 2 + 0.05, 0.04, 0.04, 0, y, w, COL.wood);
      s.box(0.04, 0.04, w * 2 + 0.05, -w, y, 0, COL.wood); s.box(0.04, 0.04, w * 2 + 0.05, w, y, 0, COL.wood);
    }
    s.box(w * 1.3, 0.04, 0.22, 0, Math.min(h - 0.1, 0.95), w + 0.08, COL.woodD);
  }, mat);
}

export class TowerView {
  root = new THREE.Group();
  turret = new THREE.Group();
  spinner = new THREE.Group();
  muzzle = new THREE.Object3D();
  operator: Capy | null = null;
  /** 澡堂門口（勇士從這裡走出來），塔的區域座標 */
  door = new THREE.Vector3(0, 0, 0.45);
  yaw = Math.PI; recoil = 0; spin = 0; spinBoost = 0;
  private body = new THREE.Group();
  private barrel: THREE.Group | null = null;
  private bucket: THREE.Group | null = null;
  private pitch = 0.55;
  private wantPitch = 0.55;
  private curtain: THREE.Group | null = null;
  private curtainFlip = 0;
  private lvl = 0;
  private branch = -1;
  private steam = 0;
  private key = '';
  private static mat = makeMat();
  private static glass = makeMat({ rough: 0.1 });
  /** 建造動畫（參考 Cinderwatch：零件依序從空中落下疊起，旁邊有鷹架） */
  private build: { t: number; end: number; pieces: { o: THREE.Object3D; y: number; t0: number; landed: boolean }[]; scaf: THREE.Mesh } | null = null;
  /** 本幀落地的零件數（給 61-actors 播敲擊聲） */
  landed = 0;
  private built = false;

  constructor(public kind: TowerKind) {
    this.root.scale.setScalar(TOWER_SCALE);
    this.root.add(this.body);
    if (kind === 'watergun' || kind === 'balloon') { this.operator = new Capy(77, 0, 0.55); this.operator.setDirt(0); }
  }

  setLevel(level: number, branch = -1) {
    const k = `${level}:${branch}`;
    if (k === this.key) return;
    this.key = k;
    this.lvl = level;
    this.branch = branch;
    this.barrel = null;
    this.bucket = null;
    this.curtain = null;
    for (const c of [...this.body.children]) { this.body.remove(c); (c as THREE.Mesh).geometry?.dispose?.(); }
    this.turret = new THREE.Group(); this.spinner = new THREE.Group(); this.muzzle = new THREE.Object3D();
    const M = TowerView.mat, L = level, B = branch;
    const op = this.operator;
    if (op) { op.head.children.filter(c => c.userData.acc).forEach(c => op.head.remove(c)); op.root.position.set(0, 0, 0); }

    if (this.kind === 'watergun') {
      // 木造瞭望台；Lv2 藍欄杆、Lv3 依分支區分速射連發（三管）或狙擊水柱（長管瞄準鏡）
      const deckY = [0.85, 1.05, 1.25][L];
      this.body.add(mesh(s => {
        for (const x of [-0.32, 0.32]) for (const z of [-0.32, 0.32]) { s.box(0.09, deckY, 0.09, x, deckY / 2, z, COL.woodD, { jit: 0.08 }); s.box(0.15, 0.06, 0.15, x, 0.03, z, COL.stoneD); }
        s.box(0.06, 0.06, 0.74, -0.32, deckY * 0.45, 0, COL.wood, { r: [0.6, 0, 0] });
        s.box(0.74, 0.06, 0.06, 0, deckY * 0.45, -0.32, COL.wood, { r: [0, 0, 0.6] });
        for (let i = 0; i < 4; i++) s.box(0.2, 0.07, 0.84, -0.3 + i * 0.2, deckY, 0, i % 2 ? COL.wood : COL.woodL, { jit: 0.07 });
        if (L >= 1) { s.box(0.9, 0.08, 0.06, 0, deckY + 0.05, 0.42, COL.water); s.box(0.9, 0.08, 0.06, 0, deckY + 0.05, -0.42, COL.water); s.box(0.06, 0.08, 0.9, 0.42, deckY + 0.05, 0, COL.water); s.box(0.06, 0.08, 0.9, -0.42, deckY + 0.05, 0, COL.water); }
        else for (const [x, z] of [[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38]]) s.box(0.05, 0.22, 0.05, x, deckY + 0.13, z, COL.woodD);
        if (L === 2) { s.box(0.04, 0.5, 0.04, -0.4, deckY + 0.3, -0.4, COL.woodD); s.box(0.26, 0.16, 0.02, -0.27, deckY + 0.47, -0.4, B === 1 ? COL.water : RED); }
      }, M));
      this.turret.position.y = deckY + 0.03;
      this.turret.add(op!.root);
      const gun = new THREE.Group();
      const sniper = L === 2 && B === 1;
      gun.add(mesh(s => {
        const k = 1 + L * 0.12;
        s.box(0.13 * k, 0.13 * k, 0.4 * k, 0, 0, 0.1, COL.water, { jit: 0.05 });
        s.cyl(0.07 * k, 0.07 * k, 0.18 * k, 0, 0.12 * k, 0, L ? COL.orange : COL.orangeL, { n: 8 });
        if (sniper) {
          // 狙擊水柱：長槍管＋瞄準鏡
          s.cyl(0.032, 0.045, 0.48, 0, 0, 0.5, mulC(COL.water, 0.65), { n: 8, r: [Math.PI / 2, 0, 0] });
          s.cyl(0.03, 0.03, 0.2, 0, 0.16, 0.18, COL.stoneD, { n: 7, r: [Math.PI / 2, 0, 0] });
        } else {
          const xs = [[0], [-0.05, 0.05], [-0.08, 0, 0.08]][L];
          for (const x of xs) s.cyl(0.03, 0.04, 0.22 * k, x, 0, 0.36 * k, mulC(COL.water, 0.7), { n: 7, r: [Math.PI / 2, 0, 0] });
        }
      }, M));
      gun.position.set(0.09, 0.38, 0.3);
      this.muzzle.position.set(0, 0, sniper ? 0.78 : 0.55);
      gun.add(this.muzzle);
      this.turret.add(gun);
      if (L === 2) {
        const col = B === 1 ? COL.water : RED;
        const acc = mesh(s => { s.box(0.5, 0.07, 0.46, 0, 0.27, 0.16, col); s.box(0.06, 0.12, 0.05, 0.1, 0.22, -0.08, col, { r: [0.4, 0, 0.3] }); }, M);
        acc.userData.acc = true; op!.head.add(acc); op!.orange.visible = false; op!.showOrange = false;
      } else { op!.showOrange = true; op!.setDirt(0); }
    } else if (this.kind === 'balloon') {
      // 石造砲台＋短粗臼砲；Lv3 巨無霸（單管加粗）或連珠（雙管並排）
      const h = [0.34, 0.42, 0.5][L];
      this.body.add(mesh(s => {
        s.box(0.82, h, 0.82, 0, h / 2, 0, COL.stone, { jit: 0.1 });
        s.box(0.88, 0.07, 0.88, 0, h + 0.03, 0, COL.stoneD, { jit: 0.06 });
        for (let i = 0; i < 3 + L; i++) { const a = (i / (3 + L)) * TAU + 0.4; s.sph(0.09, Math.cos(a) * 0.36, h + 0.12, Math.sin(a) * 0.36, i % 2 ? COL.waterL : SOAP, { w: 6, h: 4 }); }
        if (L >= 1) for (const x of [-0.34, 0.34]) s.cyl(0.07, 0.07, 0.3, x, h + 0.2, -0.34, BRASS, { n: 8 });
      }, M));
      this.turret.position.y = h + 0.06;
      const twin = L === 2 && B === 1;
      const r = [0.15, 0.17, B === 0 ? 0.24 : 0.14][L], len = [0.42, 0.48, 0.54][L];
      const barrel = new THREE.Group();
      barrel.add(mesh(s => {
        s.cyl(0.22, 0.24, 0.12, 0, 0.06, 0, COL.woodD, { n: 8 });
        const xs = twin ? [-0.14, 0.14] : [0];
        for (const x of xs) {
          s.cyl(r, r * 1.2, len, x, len / 2, 0, L === 2 ? COL.stoneD : BRASS, { n: 10 });
          s.cyl(r * 1.25, r * 1.25, 0.06, x, len, 0, mulC(BRASS, 0.8), { n: 10 });
          s.sph(r * 0.85, x, len + 0.02, 0, COL.water, { w: 7, h: 5 });
        }
      }, M));
      barrel.position.set(0, 0.05, 0.08); barrel.rotation.x = 0.55;
      this.muzzle.position.set(0, 0.6, 0);
      barrel.add(this.muzzle);
      this.barrel = barrel;
      this.turret.add(barrel);
      op!.root.position.set(-0.26, 0.0, -0.26);
      const helm = mesh(s => { s.cyl(0.24, 0.27, 0.14, 0, 0.32, 0.14, RED, { n: 10 }); s.box(0.46, 0.03, 0.36, 0, 0.26, 0.14, RED); s.box(0.08, 0.08, 0.04, 0, 0.32, 0.3, BRASS); }, M);
      helm.userData.acc = true; op!.head.add(helm); op!.showOrange = false; op!.orange.visible = false;
      this.turret.add(op!.root);
    } else if (this.kind === 'bubble') {
      // 細高石柱＋漂浮泡泡；Lv2 加中段石環與銅領；Lv3 長鏈（最高＋青藍5衛星泡）或黏黏（粉紫濃泡環）
      const h = [0.9, 1.12, B === 0 ? 1.48 : 1.25][L];
      const chain = L === 2 && B === 0;
      const sticky = L === 2 && B === 1;
      this.body.add(mesh(s => {
        s.cyl(0.34, 0.42, 0.22, 0, 0.11, 0, COL.stoneD, { n: 8, jit: 0.08 });
        s.cyl(0.2, 0.28, h, 0, h / 2 + 0.2, 0, COL.stone, { n: 7, jit: 0.06 });
        for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.6; s.box(0.06, h * 0.7, 0.06, Math.cos(a) * 0.26, h * 0.45 + 0.2, Math.sin(a) * 0.26, sticky ? COL.queenPink : chain ? COL.goggle : SOAP, { r: [Math.sin(a) * 0.15, 0, -Math.cos(a) * 0.15] }); }
        s.cyl(0.3, 0.22, 0.1, 0, h + 0.22, 0, L >= 1 ? BRASS : COL.stoneD, { n: 8 });
        if (L === 1) s.cyl(0.28, 0.28, 0.07, 0, h * 0.55 + 0.2, 0, COL.stoneD, { n: 8 });
        if (sticky) s.cyl(0.33, 0.33, 0.09, 0, h * 0.6 + 0.2, 0, COL.queenPink, { n: 9 });
      }, M));
      this.spinner.position.y = h + 0.6;
      this.spinner.add(mesh(s => {
        const R = [0.2, 0.24, B === 0 ? 0.31 : 0.27][L];
        s.sph(R, 0, 0, 0, sticky ? COL.queenSilk : chain ? COL.waterL : COL.waterW, { w: 10, h: 7 });
        s.sph(R * 0.35, R * 0.4, R * 0.4, R * 0.5, COL.white, { w: 5, h: 4 });
        const orbs = chain ? 5 : 2 + L;
        for (let i = 0; i < orbs; i++) { const a = (i / orbs) * TAU; s.sph(R * 0.32, Math.cos(a) * R * 1.6, Math.sin(i * 2.1) * 0.08, Math.sin(a) * R * 1.6, sticky ? COL.queenPink : chain ? COL.goggle : SOAP, { w: 5, h: 4 }); }
      }, TowerView.glass));
      this.body.add(this.spinner);
      this.muzzle.position.set(0, h + 0.6, 0);
      this.body.add(this.muzzle);
    } else if (this.kind === 'bath') {
      // 勇士澡堂：Lv3 勇士團（雙木桶雙旗）或搓澡大師（紅金屋頂＋金牌）
      const w = [0.82, 0.88, B === 0 ? 0.98 : 0.92][L];
      const master = L === 2 && B === 1;
      this.body.add(mesh(s => {
        s.box(w, 0.08, w, 0, 0.04, 0, COL.stoneD, { jit: 0.06 });
        s.box(w - 0.1, 0.5, w - 0.16, 0, 0.33, 0, COL.woodL, { jit: 0.05 });
        for (let i = 0; i < 4; i++) s.box(0.04, 0.5, 0.03, -0.3 + i * 0.2, 0.33, (w - 0.16) / 2 + 0.01, COL.woodD);
        for (const sg of [-1, 1]) s.box(w + 0.06, 0.06, w * 0.62, 0, 0.7, sg * w * 0.22, L === 2 ? RED : COL.woodD, { r: [sg * -0.55, 0, 0] });
        s.box(w + 0.08, 0.06, 0.08, 0, 0.82, 0, master ? COL.pharaohGold : COL.woodD);
        s.box(0.12, 0.34, 0.12, 0.24, 0.86, -0.18, COL.stone);
        if (L >= 1) { s.cyl(0.16, 0.14, 0.18, -0.38, 0.09, 0.32, COL.wood, { n: 9 }); s.cyl(0.13, 0.13, 0.02, -0.38, 0.18, 0.32, COL.waterL, { n: 9 }); }
        if (L === 2 && B === 0) {
          s.cyl(0.15, 0.13, 0.18, 0.38, 0.09, 0.32, COL.wood, { n: 9 });
          s.cyl(0.12, 0.12, 0.02, 0.38, 0.18, 0.32, COL.waterL, { n: 9 });
          for (const fx of [-0.32, 0.32]) { s.box(0.03, 0.4, 0.03, fx, 1.0, 0, COL.woodD); s.box(0.2, 0.12, 0.02, fx + 0.1, 1.13, 0, COL.orange); }
        } else if (L === 2) {
          s.box(0.03, 0.42, 0.03, -0.3, 1.0, 0, COL.woodD);
          s.box(0.24, 0.14, 0.02, -0.18, 1.13, 0, COL.pharaohGold);
          s.box(0.26, 0.14, 0.04, 0, 0.62, (w - 0.16) / 2 + 0.04, COL.pharaohGold);
        }
      }, M));
      const curtain = new THREE.Group();
      curtain.add(mesh(s => {
        s.box(0.36, 0.24, 0.02, 0, -0.12, 0, master ? RED : CLOTH);
        s.box(0.12, 0.1, 0.01, 0, -0.09, 0.015, COL.white);
      }, M));
      curtain.position.set(0, 0.54, (w - 0.16) / 2 + 0.03);
      this.body.add(curtain);
      this.curtain = curtain;
      this.door.set(0, 0, (w - 0.16) / 2 + 0.12);
    } else if (this.kind === 'sprinkler') {
      // 灑水器：Lv1 雙臂；Lv2 加黃銅閥門＋三臂；Lv3-A 旋轉（金橘四臂多噴頭）；Lv3-B 冰水（藍白結霜＋冰晶）
      const rot = L === 2 && B === 0;
      const ice = L === 2 && B === 1;
      const arms = rot ? 4 : L >= 1 ? 3 : 2;
      this.body.add(mesh(s => {
        s.cyl(0.42, 0.46, 0.08, 0, 0.04, 0, ice ? COL.frostIce : COL.grassD, { n: 10 });
        s.cyl(0.34, 0.34, 0.05, 0, 0.09, 0, ice ? COL.white : COL.grass, { n: 10 });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          s.box(0.18, 0.05, 0.06, Math.cos(a) * 0.24, 0.11, Math.sin(a) * 0.24, ice ? COL.waterL : COL.leafL, { r: [0, -a, 0] });
        }
        s.cyl(0.08, 0.1, 0.38 + L * 0.1, 0, 0.24 + L * 0.05, 0, ice ? COL.water : rot ? BRASS : COL.copper, { n: 8 });
        if (L >= 1) {
          s.cyl(0.13, 0.13, 0.06, 0, 0.34, 0, ice ? COL.frostIce : BRASS, { n: 8 });
          s.box(0.24, 0.04, 0.04, 0, 0.34, 0, ice ? COL.white : COL.orange);
        }
        if (ice) {
          for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4; s.cone(0.06, 0.22, Math.cos(a) * 0.34, 0.2, Math.sin(a) * 0.34, COL.frostIce, { n: 5 }); }
        }
      }, M));
      const headY = 0.46 + L * 0.1;
      this.spinner.position.y = headY;
      this.spinner.add(mesh(s => {
        s.sph(0.09, 0, 0, 0, ice ? COL.frostIce : rot ? COL.orange : BRASS, { w: 7, h: 5 });
        for (let i = 0; i < arms; i++) {
          const a = (i / arms) * TAU;
          s.box(0.045, 0.045, 0.32, Math.cos(a) * 0.16, 0.01, Math.sin(a) * 0.16, ice ? COL.white : rot ? BRASS : COL.water, { r: [0, Math.atan2(Math.cos(a), Math.sin(a)), 0] });
          s.sph(0.055, Math.cos(a) * 0.32, 0.03, Math.sin(a) * 0.32, ice ? COL.frostIce : rot ? COL.orange : COL.waterL, { w: 5, h: 4 });
        }
      }, M));
      this.body.add(this.spinner);
      this.muzzle.position.set(0, headY, 0);
      this.body.add(this.muzzle);
    } else if (this.kind === 'hose') {
      // 高壓水柱：Lv1 紅消防栓；Lv2 加高＋側面灰壓水罐＋加長銅環槍管；Lv3-A 穿甲水刀（細長暗鐵紅紋）；Lv3-B 散射水柱（寬三孔扇形）
      const pierce = L === 2 && B === 0;
      const spread = L === 2 && B === 1;
      this.body.add(mesh(s => {
        s.cyl(0.38, 0.42, 0.1, 0, 0.05, 0, COL.stoneD, { n: 10 });
        s.cyl(0.18, 0.2, 0.56 + L * 0.08, 0, 0.36 + L * 0.04, 0, spread ? COL.water : COL.hydrantRed, { n: 9 });
        s.sph(0.19, 0, 0.66 + L * 0.08, 0, spread ? COL.water : COL.hydrantRed, { w: 8, h: 5 });
        s.cyl(0.06, 0.06, 0.1, 0, 0.8 + L * 0.08, 0, BRASS, { n: 6 });
        for (const x of [-0.2, 0.2]) s.cyl(0.06, 0.06, 0.12, x, 0.44, 0, BRASS, { n: 7, r: [0, 0, Math.PI / 2] });
        if (L >= 1) {
          s.cyl(0.13, 0.13, 0.34, -0.26, 0.26, -0.2, COL.stoneD, { n: 8 });
          s.cyl(0.08, 0.08, 0.06, -0.26, 0.45, -0.2, BRASS, { n: 7 });
        }
      }, M));
      this.turret.position.y = 0.64 + L * 0.08;
      this.turret.add(mesh(s => {
        if (pierce) {
          s.box(0.14, 0.14, 0.4, 0, 0.08, 0.1, COL.copper);
          s.cyl(0.035, 0.05, 0.68, 0, 0.08, 0.5, COL.stoneD, { n: 8, r: [Math.PI / 2, 0, 0] });
          s.cyl(0.05, 0.05, 0.09, 0, 0.08, 0.72, COL.hydrantRed, { n: 8, r: [Math.PI / 2, 0, 0] });
        } else if (spread) {
          s.box(0.28, 0.14, 0.32, 0, 0.08, 0.1, COL.copper);
          for (const [x, ry] of [[-0.12, -0.24], [0, 0], [0.12, 0.24]]) {
            s.cyl(0.035, 0.045, 0.34, x, 0.08, 0.34, COL.waterL, { n: 7, r: [Math.PI / 2, ry, 0] });
          }
        } else {
          s.box(0.14, 0.14, 0.32 + L * 0.1, 0, 0.08, 0.1, COL.copper);
          s.cyl(0.04, 0.055, 0.34 + L * 0.12, 0, 0.08, 0.36 + L * 0.08, COL.water, { n: 8, r: [Math.PI / 2, 0, 0] });
          if (L === 1) s.cyl(0.065, 0.065, 0.06, 0, 0.08, 0.48, BRASS, { n: 8, r: [Math.PI / 2, 0, 0] });
        }
      }, M));
      this.muzzle.position.set(0, 0.08, pierce ? 0.84 : 0.58);
      this.turret.add(this.muzzle);
    } else if (this.kind === 'well') {
      // 水井：Lv1 石井木頂；Lv2 加石基座＋側面黃銅絞盤把手＋備用小桶；Lv3-A 深井（加寬暗石頂）；Lv3-B 湧泉（滿溢亮水＋六朵花）
      const deep = L === 2 && B === 0;
      const spring = L === 2 && B === 1;
      const rad = deep ? 0.43 : 0.35;
      this.body.add(mesh(s => {
        s.cyl(rad + 0.08, rad + 0.1, L >= 1 ? 0.12 : 0.08, 0, L >= 1 ? 0.06 : 0.04, 0, COL.stoneD, { n: 10 });
        s.cyl(rad, rad + 0.02, 0.42 + L * 0.05, 0, 0.26, 0, deep ? COL.stoneD : COL.stone, { n: 10 });
        s.cyl(rad * 0.8, rad * 0.8, 0.04, 0, 0.45 + L * 0.05, 0, spring ? COL.waterL : COL.water, { n: 10 });
        for (const x of [-rad * 0.85, rad * 0.85]) s.box(0.07, 0.55 + L * 0.04, 0.07, x, 0.7, 0, COL.woodD);
        for (const sg of [-1, 1]) s.box(rad * 2.2, 0.05, 0.42, 0, 1.02 + L * 0.03, sg * 0.16, deep ? COL.stoneD : spring ? COL.woodL : COL.wood, { r: [sg * -0.5, 0, 0] });
        s.cyl(0.04, 0.04, rad * 1.9, 0, 0.8, 0, BRASS, { n: 7, r: [0, 0, Math.PI / 2] });
        if (L >= 1) {
          s.box(0.04, 0.14, 0.04, rad * 0.98, 0.8, 0.04, BRASS);
          s.cyl(0.09, 0.07, 0.14, -rad * 1.15, 0.14, 0.22, COL.wood, { n: 7 });
        }
        if (spring) {
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * TAU;
            s.sph(0.065, Math.cos(a) * 0.46, 0.12, Math.sin(a) * 0.46, i % 2 ? COL.flowerP : COL.flowerY, { w: 5, h: 4 });
          }
        }
      }, M));
      const bucket = new THREE.Group();
      bucket.add(mesh(s => {
        s.box(0.02, 0.24, 0.02, 0, 0.14, 0, COL.woodL);
        s.cyl(0.11, 0.09, 0.16, 0, 0, 0, COL.woodD, { n: 8 });
        s.cyl(0.09, 0.09, 0.02, 0, 0.07, 0, COL.waterL, { n: 8 });
      }, M));
      bucket.position.set(0, 0.54, 0);
      this.bucket = bucket;
      this.body.add(bucket);
      this.muzzle.position.set(0, 0.6, 0);
      this.body.add(this.muzzle);
    } else if (this.kind === 'sauna') {
      // 蒸氣房：Lv1 單煙囪木屋；Lv2 側面堆柴＋門廊雨遮；Lv3-A 大蒸氣房（雙煙囪大木屋）；Lv3-B 熱蒸氣（黑石底座＋紅暖光屋頂）
      const dbl = L === 2 && B === 0;
      const hot = L === 2 && B === 1;
      const w = [0.84, 0.92, dbl ? 1.04 : 0.94][L];
      this.body.add(mesh(s => {
        s.box(w, 0.1, w, 0, 0.05, 0, hot ? COL.magmaRock : COL.stoneD, { jit: 0.06 });
        s.box(w - 0.1, 0.48, w - 0.14, 0, 0.34, 0, COL.wood, { jit: 0.05 });
        for (const sg of [-1, 1]) s.box(w + 0.06, 0.06, w * 0.62, 0, 0.7, sg * w * 0.22, hot ? COL.saunaWarm : COL.woodD, { r: [sg * -0.55, 0, 0] });
        s.box(w + 0.08, 0.06, 0.08, 0, 0.82, 0, COL.woodD);
        s.box(0.24, 0.28, 0.03, 0, 0.28, (w - 0.14) / 2 + 0.02, hot ? COL.saunaWarm : COL.orangeL);
        if (L >= 1) {
          s.box(0.36, 0.04, 0.18, 0, 0.5, (w - 0.14) / 2 + 0.1, COL.woodD);
          s.cyl(0.05, 0.05, 0.28, -w * 0.46, 0.15, 0, COL.woodD, { n: 6, r: [Math.PI / 2, 0, 0] });
          s.cyl(0.05, 0.05, 0.28, -w * 0.46, 0.24, 0, COL.woodL, { n: 6, r: [Math.PI / 2, 0, 0] });
        }
        s.box(0.18, 0.44 + L * 0.06, 0.18, 0.2, 0.92, -0.14, hot ? COL.magmaRock : COL.stone);
        s.box(0.22, 0.05, 0.22, 0.2, 1.15 + L * 0.03, -0.14, hot ? COL.saunaWarm : COL.stoneD);
        if (dbl) {
          s.box(0.18, 0.48, 0.18, -0.22, 0.94, 0.12, COL.stone);
          s.box(0.22, 0.05, 0.22, -0.22, 1.19, 0.12, COL.stoneD);
        }
      }, M));
      this.muzzle.position.set(0, 1.15, 0);
      this.body.add(this.muzzle);
    }
    this.body.add(this.turret);
    this.startBuild();
  }

  private startBuild() {
    if (this.build) { this.body.remove(this.build.scaf); this.build.scaf.geometry.dispose(); }
    const kids = this.body.children.filter(c => c !== this.muzzle && ((c as THREE.Mesh).isMesh || (c as THREE.Group).isGroup));
    const n = kids.length, gap = Math.min(0.18, 1.0 / Math.max(1, n));
    const pieces = kids.map((o, i) => { const y = o.position.y; o.visible = false; return { o, y, t0: 0.18 + i * gap, landed: false }; });
    const box = new THREE.Box3().setFromObject(this.body);
    const h = Math.max(0.9, Math.min(2.4, (box.max.y - box.min.y) / Math.max(1e-3, this.root.scale.y) + 0.2));
    const scaf = scaffoldMesh(h, TowerView.mat); scaf.scale.y = 0.01; this.body.add(scaf);
    // 第一次蓋比較慢、升級稍快
    const slow = this.built ? 0.8 : 1;
    for (const p of pieces) p.t0 *= slow;
    this.build = { t: 0, end: 0.18 * slow + n * gap * slow + 0.35, pieces, scaf };
    this.built = true;
  }

  private stepBuild(dt: number, fx?: { spawn(o: any): void }) {
    const b = this.build; if (!b) return;
    b.t += dt; const t = b.t;
    const easeOutBack = (x: number) => { const c = 1.7; const u = x - 1; return 1 + (c + 1) * u * u * u + c * u * u; };
    b.scaf.scale.y = t < b.end - 0.25 ? Math.max(0.01, easeOutBack(Math.min(1, t / 0.3))) : Math.max(0.01, 1 - (t - (b.end - 0.25)) / 0.25);
    for (const p of b.pieces) {
      const u = (t - p.t0) / 0.22;
      if (u < 0) continue;
      p.o.visible = true;
      if (u < 1) { p.o.position.y = p.y + (1 - u * u) * 1.8; p.o.scale.y = 1; }
      else {
        p.o.position.y = p.y;
        const q = clamp((u - 1) / 0.5, 0, 1);
        p.o.scale.y = 1 - 0.12 * Math.sin(q * Math.PI) * (1 - q);
        if (!p.landed) {
          p.landed = true; this.landed++;
          if (fx) {
            const r = this.root.position;
            for (let k = 0; k < 4; k++) { const a = Math.random() * TAU; fx.spawn({ x: r.x + Math.cos(a) * 0.3, y: r.y + p.y * this.root.scale.y + 0.08, z: r.z + Math.sin(a) * 0.3, vx: Math.cos(a) * 0.8, vy: 0.4 + Math.random() * 0.5, vz: Math.sin(a) * 0.8, c: mulC(COL.path, 1.15), size: 0.05, life: 0.45, g: -1.5, drag: 2 }); }
          }
        }
      }
    }
    if (t >= b.end) {
      for (const p of b.pieces) { p.o.visible = true; p.o.position.y = p.y; p.o.scale.y = 1; }
      this.body.remove(b.scaf); b.scaf.geometry.dispose();
      this.build = null;
    }
  }

  /** angle：sim 的射擊角（畫面座標 atan2(dy,dx)） */
  fire(angle: number) { this.yaw = Math.atan2(Math.cos(angle), Math.sin(angle)); this.recoil = 1; }
  /** 水球砲拋射：依目標距離調整仰角並觸發後座 */
  lob(angle: number, distWorld: number) {
    this.fire(angle);
    this.wantPitch = clamp(0.35 + distWorld * 0.09, 0.35, 0.92);
  }
  /** 泡泡塔／灑水器放電、澡堂出兵、水井提桶 */
  pulse() { this.spinBoost = 1; this.curtainFlip = 1; }

  update(dt: number, fx?: { spawn(o: any): void }) {
    this.landed = 0;
    this.stepBuild(dt, fx);
    let d = this.yaw - this.turret.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.turret.rotation.y += d * (1 - Math.exp(-10 * dt));
    this.recoil = damp(this.recoil, 0, 12, dt);
    this.pitch = damp(this.pitch, this.wantPitch, 10, dt);
    if (this.barrel) {
      this.barrel.rotation.x = this.pitch - this.recoil * 0.16;
      this.barrel.position.y = 0.05 - this.recoil * 0.06;
      this.barrel.position.z = 0.08 - this.recoil * 0.04;
    }
    this.curtainFlip = damp(this.curtainFlip, 0, 5, dt);
    if (this.curtain) this.curtain.rotation.x = -this.curtainFlip * 0.95;
    if (this.bucket) this.bucket.position.y = 0.54 + this.curtainFlip * 0.28;
    this.spinBoost = damp(this.spinBoost, 0, 3, dt);
    this.spin += dt * (1.2 + this.spinBoost * 10);
    this.spinner.rotation.y = this.spin;
    if (this.kind === 'bubble') {
      this.spinner.position.y += Math.sin(this.spin * 1.7) * 0.0015;
      this.spinner.scale.setScalar(1 + this.spinBoost * 0.25);
    }
    this.turret.position.z = -this.recoil * 0.05;
    if (this.operator) { this.operator.speed = 0; this.operator.update(dt); }
    if ((this.kind === 'bath' || this.kind === 'sauna') && fx) {
      this.steam -= dt;
      if (this.steam <= 0) {
        this.steam = this.kind === 'sauna' ? [0.22, 0.14, 0.09][this.lvl] ?? 0.14 : ([0.35, 0.2, 0.12][this.lvl] ?? 0.2);
        const p = this.root.position;
        const n = 1 + this.lvl;
        const chimneys = this.kind === 'sauna' && this.lvl === 2 && this.branch === 0 ? [[0.2, -0.14], [-0.22, 0.12]] : [[this.kind === 'sauna' ? 0.2 : 0.24, this.kind === 'sauna' ? -0.14 : -0.18]];
        for (const [cx, cz] of chimneys) {
          for (let i = 0; i < n; i++) {
            fx.spawn({
              x: p.x + cx + (Math.random() - 0.5) * 0.08,
              y: p.y + (this.kind === 'sauna' ? 1.18 : 1.05),
              z: p.z + cz + (Math.random() - 0.5) * 0.08,
              vx: 0.05 + (Math.random() - 0.5) * 0.06,
              vy: 0.45 + this.lvl * 0.08,
              vz: (Math.random() - 0.5) * 0.06,
              c: this.kind === 'sauna' && this.lvl === 2 && this.branch === 1 && Math.random() < 0.35 ? COL.saunaWarm : COL.waterW,
              size: (this.kind === 'sauna' ? 0.11 : 0.09) + this.lvl * 0.015,
              life: 1.4,
              g: 0,
              drag: 0.5,
            });
          }
        }
      }
    }
  }

  muzzleWorld(out = new THREE.Vector3()) { return this.muzzle.getWorldPosition(out); }
}
