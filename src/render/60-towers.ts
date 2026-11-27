// 60 塔：水槍塔 Lv1（木造瞭望台＋卡皮操作員＋藍色水槍）
import * as THREE from 'three';
import { COL, damp, mulC, TAU } from './00-util';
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

// ---------------- 戰場用：三種塔＋升級外觀 ----------------
export type TowerKind = 'watergun' | 'sprinkler' | 'cannon';
const RED: [number, number, number] = [0.86, 0.22, 0.2];
const BRASS: [number, number, number] = [0.86, 0.66, 0.3];
const PURPLE: [number, number, number] = [0.61, 0.48, 0.96];
const ICE: [number, number, number] = [0.72, 0.9, 1];

/** 一座塔的 3D 外觀：level 0/1，2＝Lv3（branch 0/1） */
export class TowerView {
  root = new THREE.Group();
  turret = new THREE.Group();
  spinner = new THREE.Group();
  muzzle = new THREE.Object3D();
  operator: Capy | null = null;
  yaw = Math.PI; recoil = 0; spin = 0; spinBoost = 0;
  private body = new THREE.Group();
  private key = '';
  private static mat = makeMat();

  constructor(public kind: TowerKind) {
    this.root.add(this.body);
    if (kind !== 'sprinkler') { this.operator = new Capy(77, 0, 0.55); this.operator.setDirt(0); }
  }

  setLevel(level: number, branch: number | null) {
    const key = `${level}:${branch}`;
    if (key === this.key) return;
    this.key = key;
    for (const c of [...this.body.children]) { this.body.remove(c); (c as THREE.Mesh).geometry?.dispose?.(); }
    this.turret = new THREE.Group(); this.spinner = new THREE.Group(); this.muzzle = new THREE.Object3D();
    const M = TowerView.mat, L = level, B = branch ?? -1;
    const lv = L >= 1, A = L === 2 && B === 0, Bb = L === 2 && B === 1;

    if (this.kind === 'watergun') {
      const deckY = lv ? 1.05 : 0.85;
      this.body.add(mesh(s => {
        for (const x of [-0.32, 0.32]) for (const z of [-0.32, 0.32]) { s.box(0.09, deckY, 0.09, x, deckY / 2, z, COL.woodD, { jit: 0.08 }); s.box(0.15, 0.06, 0.15, x, 0.03, z, COL.stoneD); }
        s.box(0.06, 0.06, 0.74, -0.32, deckY * 0.45, 0, COL.wood, { r: [0.6, 0, 0] });
        s.box(0.74, 0.06, 0.06, 0, deckY * 0.45, -0.32, COL.wood, { r: [0, 0, 0.6] });
        for (let i = 0; i < 4; i++) s.box(0.2, 0.07, 0.84, -0.3 + i * 0.2, deckY, 0, i % 2 ? COL.wood : COL.woodL, { jit: 0.07 });
        if (lv) { s.box(0.9, 0.08, 0.06, 0, deckY + 0.05, 0.42, COL.water); s.box(0.9, 0.08, 0.06, 0, deckY + 0.05, -0.42, COL.water); s.box(0.06, 0.08, 0.9, 0.42, deckY + 0.05, 0, COL.water); s.box(0.06, 0.08, 0.9, -0.42, deckY + 0.05, 0, COL.water); }
        else for (const [x, z] of [[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38]]) s.box(0.05, 0.22, 0.05, x, deckY + 0.13, z, COL.woodD);
      }, M));
      this.turret.position.y = deckY + 0.03;
      this.turret.add(this.operator!.root);
      const gun = new THREE.Group();
      gun.add(mesh(s => {
        const k = lv ? 1.2 : 1;
        s.box(0.13 * k, 0.13 * k, 0.4 * k, 0, 0, 0.1, COL.water, { jit: 0.05 });
        s.cyl(0.07 * k, 0.07 * k, 0.18 * k, 0, 0.12 * k, 0, lv ? COL.orange : COL.orangeL, { n: 8 });
        if (A) { for (const x of [-0.06, 0.06]) s.cyl(0.035, 0.04, 0.34, x, 0, 0.44, mulC(COL.water, 0.7), { n: 7, r: [Math.PI / 2, 0, 0] }); }
        else if (Bb) { s.cyl(0.03, 0.035, 0.62, 0, 0, 0.6, mulC(COL.water, 0.65), { n: 7, r: [Math.PI / 2, 0, 0] }); s.cyl(0.04, 0.04, 0.2, 0, 0.11, 0.2, COL.stoneD, { n: 6, r: [Math.PI / 2, 0, 0] }); }
        else s.cyl(0.035, 0.045, 0.18 * k, 0, 0, 0.34 * k, mulC(COL.water, 0.7), { n: 7, r: [Math.PI / 2, 0, 0] });
      }, M));
      gun.position.set(0.09, 0.38, 0.3);
      this.muzzle.position.set(0, 0, Bb ? 0.9 : 0.5);
      gun.add(this.muzzle);
      this.turret.add(gun);
      // 配件：連射＝紅頭巾、狙擊＝橘帽
      const op = this.operator!;
      op.head.children.filter(c => c.userData.acc).forEach(c => op.head.remove(c));
      if (A || Bb) {
        const acc = mesh(s => {
          if (A) { s.box(0.5, 0.07, 0.46, 0, 0.27, 0.16, RED); s.box(0.06, 0.12, 0.05, 0.1, 0.22, -0.08, RED, { r: [0.4, 0, 0.3] }); }
          else { s.cyl(0.2, 0.22, 0.1, 0, 0.36, 0.14, COL.orange, { n: 10 }); s.box(0.36, 0.03, 0.2, 0, 0.32, 0.38, COL.orange); }
        }, M);
        acc.userData.acc = true; op.head.add(acc);
        op.orange.visible = false; op.showOrange = false;
      } else { op.showOrange = true; op.setDirt(0); }
    } else if (this.kind === 'sprinkler') {
      const tint = Bb ? ICE : COL.stone, h = lv ? 0.62 : 0.42;
      this.body.add(mesh(s => {
        s.cyl(0.38, 0.44, h, 0, h / 2, 0, tint, { n: 9, jit: 0.1 });
        for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; s.sph(0.1, Math.cos(a) * 0.36, h * 0.8, Math.sin(a) * 0.36, Bb ? COL.waterW : COL.leafL, { s: [1.2, 0.5, 1.2], w: 5, h: 3 }); }
        s.cyl(0.42, 0.42, 0.06, 0, h, 0, Bb ? COL.waterW : COL.grassD, { n: 9 });
        s.cyl(0.05, 0.05, A ? 0.6 : 0.3, 0, h + (A ? 0.3 : 0.15), 0, lv ? BRASS : COL.leaf, { n: 6 });
        if (lv) s.box(0.12, 0.12, 0.12, 0.13, h + 0.12, 0, BRASS);
        if (Bb) for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + 0.3; s.cone(0.07, 0.3, Math.cos(a) * 0.46, h * 0.6, Math.sin(a) * 0.46, COL.waterW, { n: 4, r: [Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4] }); }
      }, M));
      this.spinner.position.y = h + (A ? 0.62 : 0.32);
      this.spinner.add(mesh(s => {
        const arm = lv ? 0.32 : 0.24, c = Bb ? ICE : lv ? BRASS : COL.leafL;
        s.sph(0.08, 0, 0, 0, c, { w: 6, h: 4 });
        for (let i = 0; i < (A ? 4 : 2); i++) {
          const a = (i / (A ? 4 : 2)) * Math.PI;
          s.box(arm * 2, 0.05, 0.05, 0, 0.02, 0, c, { r: [0, a, 0] });
          for (const sgn of [-1, 1]) s.cyl(0.04, 0.03, 0.08, Math.cos(a) * arm * sgn, 0.05, -Math.sin(a) * arm * sgn, mulC(c, 0.8), { n: 5 });
        }
      }, M));
      this.body.add(this.spinner);
    } else {
      this.body.add(mesh(s => {
        s.box(0.78, 0.36, 0.78, 0, 0.18, 0, COL.stone, { jit: 0.1 });
        s.box(0.84, 0.07, 0.84, 0, 0.38, 0, COL.stoneD, { jit: 0.06 });
        if (lv) for (const x of [-0.28, 0.28]) s.cyl(0.1, 0.1, 0.36, x, 0.58, -0.28, BRASS, { n: 8 });
      }, M));
      this.turret.position.y = 0.42;
      const k = A ? 1.5 : 1, len = (A ? 0.9 : 0.7);
      this.turret.add(mesh(s => {
        s.cyl(0.18, 0.2, 0.14, 0, 0.07, 0, COL.stoneD, { n: 8 });
        const barrels = Bb ? [-0.09, 0.09] : [0];
        for (const x of barrels) {
          const r = (Bb ? 0.07 : 0.11) * k;
          s.cyl(r, r * 1.15, len, x, 0.26, 0.18, PURPLE, { n: 9, r: [Math.PI / 2, 0, 0] });
          s.cyl(r * 1.3, r * 1.3, 0.06, x, 0.26, 0.18 + len / 2, BRASS, { n: 9, r: [Math.PI / 2, 0, 0] });
          s.cyl(r * 1.25, r * 1.25, 0.05, x, 0.26, 0.0, BRASS, { n: 9, r: [Math.PI / 2, 0, 0] });
        }
      }, M));
      this.muzzle.position.set(0, 0.26, 0.2 + len / 2 + 0.06);
      this.turret.add(this.muzzle);
      const op = this.operator!;
      op.root.position.set(-0.22, 0.02, -0.28);
      op.head.children.filter(c => c.userData.acc).forEach(c => op.head.remove(c));
      const helm = mesh(s => { s.cyl(0.24, 0.27, 0.14, 0, 0.32, 0.14, RED, { n: 10 }); s.box(0.46, 0.03, 0.36, 0, 0.26, 0.14, RED); s.box(0.08, 0.08, 0.04, 0, 0.32, 0.3, BRASS); }, M);
      helm.userData.acc = true; op.head.add(helm); op.showOrange = false; op.orange.visible = false;
      this.turret.add(op.root);
    }
    this.body.add(this.turret);
  }

  /** angle：sim 的射擊角（畫面座標 atan2(dy,dx)） */
  fire(angle: number) { this.yaw = Math.atan2(Math.cos(angle), Math.sin(angle)); this.recoil = 1; }
  pulse() { this.spinBoost = 1; }

  update(dt: number) {
    let d = this.yaw - this.turret.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.turret.rotation.y += d * (1 - Math.exp(-10 * dt));
    this.recoil = damp(this.recoil, 0, 12, dt);
    this.spinBoost = damp(this.spinBoost, 0, 3, dt);
    this.spin += dt * (1.5 + this.spinBoost * 18);
    this.spinner.rotation.y = this.spin;
    this.turret.position.z = -this.recoil * 0.05;
    if (this.operator) { this.operator.speed = 0; this.operator.update(dt); }
  }

  muzzleWorld(out = new THREE.Vector3()) { return this.muzzle.getWorldPosition(out); }
}
