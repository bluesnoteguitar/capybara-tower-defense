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

// ---------------- 戰場用：四種塔（對應 Cinderwatch 弓箭塔／臼砲／風暴尖塔／守衛哨），各三級 ----------------
export type TowerKind = 'watergun' | 'balloon' | 'bubble' | 'bath';
const RED: [number, number, number] = [0.86, 0.22, 0.2];
const BRASS: [number, number, number] = [0.86, 0.66, 0.3];
const SOAP: [number, number, number] = [0.93, 0.62, 0.86];
const CLOTH: [number, number, number] = [0.22, 0.42, 0.78];

/** 一座塔的 3D 外觀：level 0／1／2＝Lv1～Lv3 */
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
  private pitch = 0.55;
  private wantPitch = 0.55;
  private curtain: THREE.Group | null = null;
  private curtainFlip = 0;
  private lvl = 0;
  private steam = 0;
  private key = -1;
  private static mat = makeMat();
  private static glass = makeMat({ rough: 0.1 });

  constructor(public kind: TowerKind) {
    this.root.add(this.body);
    if (kind === 'watergun' || kind === 'balloon') { this.operator = new Capy(77, 0, 0.55); this.operator.setDirt(0); }
  }

  setLevel(level: number) {
    if (level === this.key) return;
    this.key = level;
    this.lvl = level;
    this.barrel = null;
    this.curtain = null;
    for (const c of [...this.body.children]) { this.body.remove(c); (c as THREE.Mesh).geometry?.dispose?.(); }
    this.turret = new THREE.Group(); this.spinner = new THREE.Group(); this.muzzle = new THREE.Object3D();
    const M = TowerView.mat, L = level;
    const op = this.operator;
    if (op) { op.head.children.filter(c => c.userData.acc).forEach(c => op.head.remove(c)); op.root.position.set(0, 0, 0); }

    if (this.kind === 'watergun') {
      // 木造瞭望台；Lv2 藍欄杆、Lv3 再加高、紅頭巾，多一支槍管＝多一位射手
      const deckY = [0.85, 1.05, 1.25][L];
      this.body.add(mesh(s => {
        for (const x of [-0.32, 0.32]) for (const z of [-0.32, 0.32]) { s.box(0.09, deckY, 0.09, x, deckY / 2, z, COL.woodD, { jit: 0.08 }); s.box(0.15, 0.06, 0.15, x, 0.03, z, COL.stoneD); }
        s.box(0.06, 0.06, 0.74, -0.32, deckY * 0.45, 0, COL.wood, { r: [0.6, 0, 0] });
        s.box(0.74, 0.06, 0.06, 0, deckY * 0.45, -0.32, COL.wood, { r: [0, 0, 0.6] });
        for (let i = 0; i < 4; i++) s.box(0.2, 0.07, 0.84, -0.3 + i * 0.2, deckY, 0, i % 2 ? COL.wood : COL.woodL, { jit: 0.07 });
        if (L >= 1) { s.box(0.9, 0.08, 0.06, 0, deckY + 0.05, 0.42, COL.water); s.box(0.9, 0.08, 0.06, 0, deckY + 0.05, -0.42, COL.water); s.box(0.06, 0.08, 0.9, 0.42, deckY + 0.05, 0, COL.water); s.box(0.06, 0.08, 0.9, -0.42, deckY + 0.05, 0, COL.water); }
        else for (const [x, z] of [[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38]]) s.box(0.05, 0.22, 0.05, x, deckY + 0.13, z, COL.woodD);
        if (L === 2) { s.box(0.04, 0.5, 0.04, -0.4, deckY + 0.3, -0.4, COL.woodD); s.box(0.26, 0.16, 0.02, -0.27, deckY + 0.47, -0.4, RED); }
      }, M));
      this.turret.position.y = deckY + 0.03;
      this.turret.add(op!.root);
      const gun = new THREE.Group();
      gun.add(mesh(s => {
        const k = 1 + L * 0.12;
        s.box(0.13 * k, 0.13 * k, 0.4 * k, 0, 0, 0.1, COL.water, { jit: 0.05 });
        s.cyl(0.07 * k, 0.07 * k, 0.18 * k, 0, 0.12 * k, 0, L ? COL.orange : COL.orangeL, { n: 8 });
        const xs = [[0], [-0.05, 0.05], [-0.07, 0, 0.07]][L];
        for (const x of xs) s.cyl(0.03, 0.04, 0.22 * k, x, 0, 0.36 * k, mulC(COL.water, 0.7), { n: 7, r: [Math.PI / 2, 0, 0] });
      }, M));
      gun.position.set(0.09, 0.38, 0.3);
      this.muzzle.position.set(0, 0, 0.55);
      gun.add(this.muzzle);
      this.turret.add(gun);
      if (L === 2) {
        const acc = mesh(s => { s.box(0.5, 0.07, 0.46, 0, 0.27, 0.16, RED); s.box(0.06, 0.12, 0.05, 0.1, 0.22, -0.08, RED, { r: [0.4, 0, 0.3] }); }, M);
        acc.userData.acc = true; op!.head.add(acc); op!.orange.visible = false; op!.showOrange = false;
      } else { op!.showOrange = true; op!.setDirt(0); }
    } else if (this.kind === 'balloon') {
      // 石造砲台＋短粗臼砲（仰角朝天），砲口塞著一顆水球
      const h = [0.34, 0.42, 0.5][L];
      this.body.add(mesh(s => {
        s.box(0.82, h, 0.82, 0, h / 2, 0, COL.stone, { jit: 0.1 });
        s.box(0.88, 0.07, 0.88, 0, h + 0.03, 0, COL.stoneD, { jit: 0.06 });
        for (let i = 0; i < 3 + L; i++) { const a = (i / (3 + L)) * TAU + 0.4; s.sph(0.09, Math.cos(a) * 0.36, h + 0.12, Math.sin(a) * 0.36, i % 2 ? COL.waterL : SOAP, { w: 6, h: 4 }); }
        if (L >= 1) for (const x of [-0.34, 0.34]) s.cyl(0.07, 0.07, 0.3, x, h + 0.2, -0.34, BRASS, { n: 8 });
      }, M));
      this.turret.position.y = h + 0.06;
      const r = [0.15, 0.17, 0.2][L], len = [0.42, 0.48, 0.54][L];
      const barrel = new THREE.Group();
      barrel.add(mesh(s => {
        s.cyl(0.22, 0.24, 0.12, 0, 0.06, 0, COL.woodD, { n: 8 });
        s.cyl(r, r * 1.2, len, 0, len / 2, 0, L === 2 ? COL.stoneD : BRASS, { n: 10 });
        s.cyl(r * 1.25, r * 1.25, 0.06, 0, len, 0, mulC(BRASS, 0.8), { n: 10 });
        s.sph(r * 0.85, 0, len + 0.02, 0, COL.water, { w: 7, h: 5 });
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
      // 細高的石柱＋頂端漂浮的大肥皂泡（Cinderwatch 風暴尖塔的水晶）
      const h = [0.9, 1.1, 1.3][L];
      this.body.add(mesh(s => {
        s.cyl(0.34, 0.42, 0.22, 0, 0.11, 0, COL.stoneD, { n: 8, jit: 0.08 });
        s.cyl(0.2, 0.28, h, 0, h / 2 + 0.2, 0, COL.stone, { n: 7, jit: 0.06 });
        for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.6; s.box(0.06, h * 0.7, 0.06, Math.cos(a) * 0.26, h * 0.45 + 0.2, Math.sin(a) * 0.26, SOAP, { r: [Math.sin(a) * 0.15, 0, -Math.cos(a) * 0.15] }); }
        s.cyl(0.3, 0.22, 0.1, 0, h + 0.22, 0, L === 2 ? BRASS : COL.stoneD, { n: 8 });
      }, M));
      this.spinner.position.y = h + 0.6;
      this.spinner.add(mesh(s => {
        const R = [0.2, 0.24, 0.28][L];
        s.sph(R, 0, 0, 0, COL.waterW, { w: 10, h: 7 });
        s.sph(R * 0.35, R * 0.4, R * 0.4, R * 0.5, COL.white, { w: 5, h: 4 });
        for (let i = 0; i < 2 + L; i++) { const a = (i / (2 + L)) * TAU; s.sph(R * 0.32, Math.cos(a) * R * 1.6, Math.sin(i * 2.1) * 0.08, Math.sin(a) * R * 1.6, SOAP, { w: 5, h: 4 }); }
      }, TowerView.glass));
      this.body.add(this.spinner);
      this.muzzle.position.set(0, h + 0.6, 0);
      this.body.add(this.muzzle);
    } else {
      // 勇士澡堂：木造小屋、藍色門簾、煙囪冒蒸氣；升級加澡桶與屋頂旗
      const w = [0.82, 0.88, 0.94][L];
      this.body.add(mesh(s => {
        s.box(w, 0.08, w, 0, 0.04, 0, COL.stoneD, { jit: 0.06 });
        s.box(w - 0.1, 0.5, w - 0.16, 0, 0.33, 0, COL.woodL, { jit: 0.05 });
        for (let i = 0; i < 4; i++) s.box(0.04, 0.5, 0.03, -0.3 + i * 0.2, 0.33, (w - 0.16) / 2 + 0.01, COL.woodD);
        // 屋頂（兩片斜板）
        for (const sg of [-1, 1]) s.box(w + 0.06, 0.06, w * 0.62, 0, 0.7, sg * w * 0.22, L === 2 ? RED : COL.woodD, { r: [sg * -0.55, 0, 0] });
        s.box(w + 0.08, 0.06, 0.08, 0, 0.82, 0, COL.woodD);
        // 煙囪
        s.box(0.12, 0.34, 0.12, 0.24, 0.86, -0.18, COL.stone);
        if (L >= 1) { s.cyl(0.16, 0.14, 0.18, -0.38, 0.09, 0.32, COL.wood, { n: 9 }); s.cyl(0.13, 0.13, 0.02, -0.38, 0.18, 0.32, COL.waterL, { n: 9 }); }
        if (L === 2) { s.box(0.03, 0.4, 0.03, -0.3, 1.0, 0, COL.woodD); s.box(0.22, 0.13, 0.02, -0.19, 1.13, 0, COL.orange); }
      }, M));
      // 門簾「湯」（獨立群組，出兵時掀一下）
      const curtain = new THREE.Group();
      curtain.add(mesh(s => {
        s.box(0.36, 0.24, 0.02, 0, -0.12, 0, CLOTH);
        s.box(0.12, 0.1, 0.01, 0, -0.09, 0.015, COL.white);
      }, M));
      curtain.position.set(0, 0.54, (w - 0.16) / 2 + 0.03);
      this.body.add(curtain);
      this.curtain = curtain;
      this.door.set(0, 0, (w - 0.16) / 2 + 0.12);
    }
    this.body.add(this.turret);
  }

  /** angle：sim 的射擊角（畫面座標 atan2(dy,dx)） */
  fire(angle: number) { this.yaw = Math.atan2(Math.cos(angle), Math.sin(angle)); this.recoil = 1; }
  /** 水球砲拋射：依目標距離調整仰角並觸發後座 */
  lob(angle: number, distWorld: number) {
    this.fire(angle);
    this.wantPitch = clamp(0.35 + distWorld * 0.09, 0.35, 0.92);
  }
  /** 泡泡塔放電、澡堂出兵 */
  pulse() { this.spinBoost = 1; this.curtainFlip = 1; }

  update(dt: number, fx?: { spawn(o: any): void }) {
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
    this.spinBoost = damp(this.spinBoost, 0, 3, dt);
    this.spin += dt * (1.2 + this.spinBoost * 10);
    this.spinner.rotation.y = this.spin;
    this.spinner.position.y += Math.sin(this.spin * 1.7) * 0.0015;
    this.spinner.scale.setScalar(1 + this.spinBoost * 0.25);
    this.turret.position.z = -this.recoil * 0.05;
    if (this.operator) { this.operator.speed = 0; this.operator.update(dt); }
    if (this.kind === 'bath' && fx) {
      this.steam -= dt;
      if (this.steam <= 0) {
        this.steam = [0.35, 0.2, 0.12][this.lvl] ?? 0.2;
        const p = this.root.position;
        const n = 1 + this.lvl;
        for (let i = 0; i < n; i++) {
          fx.spawn({
            x: p.x + 0.24 + (Math.random() - 0.5) * 0.08,
            y: p.y + 1.05,
            z: p.z - 0.18 + (Math.random() - 0.5) * 0.08,
            vx: 0.05 + (Math.random() - 0.5) * 0.06,
            vy: 0.45 + this.lvl * 0.08,
            vz: (Math.random() - 0.5) * 0.06,
            c: COL.waterW,
            size: 0.09 + this.lvl * 0.015,
            life: 1.4,
            g: 0,
            drag: 0.5,
          });
        }
      }
    }
  }

  muzzleWorld(out = new THREE.Vector3()) { return this.muzzle.getWorldPosition(out); }
}
