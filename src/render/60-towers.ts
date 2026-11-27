// 60 塔：水槍塔 Lv1（木造瞭望台＋卡皮操作員＋藍色水槍）
import * as THREE from 'three';
import { COL, damp, mulC } from './00-util';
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
