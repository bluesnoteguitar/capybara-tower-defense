// 50 角色：用零件拼出低多邊形卡皮巴拉（概念參考 Cinderwatch 50-rig.js 的零件角色，MIT）
import * as THREE from 'three';
import { COL, RGB, mixC, makeRng, damp, TAU } from './00-util';
import { Soup, makeMat } from './10-gfx';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const MUD_MAT = makeMat({ rough: 0.95 });

const fur = (s: Soup) => s;
const MUD_N = 18;

function buildBody(s: Soup) {
  s.sph(1, 0, 0.5, 0.04, COL.fur, { s: [0.46, 0.38, 0.6], w: 10, h: 7 });
  s.sph(1, 0, 0.52, -0.2, COL.fur, { s: [0.48, 0.4, 0.42], w: 10, h: 7 });
  s.sph(1, 0, 0.36, 0.02, COL.furL, { s: [0.36, 0.22, 0.48], w: 9, h: 5 });
  // 小尾巴（幾乎看不到，卡皮的特徵）
  s.sph(0.06, 0, 0.6, -0.6, COL.furD, { w: 5, h: 4 });
}
function buildHead(s: Soup) {
  s.box(0.46, 0.38, 0.42, 0, 0.1, 0.18, COL.fur, { jit: 0.06 });
  s.sph(1, 0, 0.16, 0.16, COL.fur, { s: [0.25, 0.2, 0.25], w: 8, h: 5 });
  s.box(0.4, 0.27, 0.26, 0, 0.03, 0.44, COL.snout, { jit: 0.05 });
  s.box(0.38, 0.06, 0.2, 0, 0.18, 0.42, COL.fur, { jit: 0.04 });
  for (const x of [-1, 1]) {
    s.box(0.065, 0.035, 0.03, x * 0.08, 0.1, 0.575, COL.nose, { jit: 0 });
    s.sph(0.058, x * 0.19, 0.2, 0.3, COL.eye, { w: 6, h: 4, jit: 0 });
    s.sph(0.021, x * 0.2, 0.232, 0.345, COL.white, { w: 4, h: 3, jit: 0 });
    s.sph(1, x * 0.22, 0.05, 0.37, COL.blush, { s: [0.025, 0.055, 0.075], w: 6, h: 4, jit: 0 });
    s.sph(1, x * 0.17, 0.33, 0.04, COL.furD, { s: [0.065, 0.07, 0.04], w: 6, h: 4 });
  }
  s.box(0.12, 0.018, 0.02, 0, -0.06, 0.575, COL.nose, { jit: 0 });
}
function buildLeg(s: Soup) {
  s.cyl(0.085, 0.075, 0.24, 0, -0.12, 0, COL.furD, { n: 7 });
  s.box(0.13, 0.05, 0.16, 0, -0.25, 0.03, COL.nose, { jit: 0.05 });
}
function buildOrange(s: Soup) {
  s.sph(0.1, 0, 0.1, 0, COL.orange, { w: 8, h: 6 });
  s.sph(0.03, 0, 0.19, 0, COL.leaf, { w: 4, h: 3 });
  s.box(0.09, 0.015, 0.05, 0.05, 0.2, 0, COL.leafL, { r: [0, 0, -0.4] });
}

// 共用幾何：所有卡皮共用，只換材質顏色
let GEO: Record<string, THREE.BufferGeometry> | null = null;
function geo() {
  if (GEO) return GEO;
  const b = (f: (s: Soup) => void) => { const s = new Soup(); f(fur(s)); return s.build(); };
  const mudBlob = new Soup(); mudBlob.sph(1, 0, 0, 0, COL.mud, { s: [1, 0.55, 1], w: 7, h: 4, jit: 0.12 });
  const drip = new Soup(); drip.cone(0.035, 0.12, 0, -0.06, 0, COL.mudD, { n: 5, r: [Math.PI, 0, 0] });
  GEO = { body: b(buildBody), head: b(buildHead), leg: b(buildLeg), orange: b(buildOrange), mud: mudBlob.build(), drip: drip.build() };
  return GEO;
}

export class Capy {
  root = new THREE.Group();
  torso = new THREE.Group();
  head = new THREE.Group();
  legs: THREE.Object3D[] = [];
  orange: THREE.Mesh;
  mud: { m: THREE.Mesh; th: number }[] = [];
  mat: THREE.MeshStandardMaterial;
  dirt = 1;
  walk = 0;          // 走路相位
  speed = 0;         // 目前移動速度（決定擺腿幅度）
  squashV = 0; squash = 0; // 被噴到的壓扁彈簧
  blinkT = 2; earT = 3;
  happy = 0;         // 洗乾淨後的開心值（抬頭、眯眼）
  showOrange = true;
  variant = 'clean';
  private bodyScale: [number, number, number] = [1, 1, 1];
  private baseTint: RGB = [1, 1, 1];
  private dirtTint: RGB = [0.5, 0.42, 0.35];
  private magmaMat: THREE.MeshStandardMaterial | null = null;
  private accTorso = new THREE.Group();
  private accHead = new THREE.Group();
  private wingL: THREE.Object3D | null = null;
  private wingR: THREE.Object3D | null = null;

  constructor(seed = 1, dirt = 1, scale = 1) {
    const G = geo(), rng = makeRng(seed);
    this.mat = makeMat();
    const add = (g: THREE.BufferGeometry, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(g, this.mat); m.castShadow = true; m.receiveShadow = true;
      m.position.set(x, y, z); parent.add(m); return m;
    };
    this.root.add(this.torso);
    add(G.body, this.torso);
    this.head.position.set(0, 0.6, 0.42);
    this.head.scale.setScalar(1.12);
    this.torso.add(this.head);
    this.torso.add(this.accTorso);
    add(G.head, this.head);
    this.head.add(this.accHead);
    this.orange = add(G.orange, this.head, 0, 0.3, 0.14);
    for (const [x, z] of [[-0.24, 0.3], [0.24, 0.3], [-0.24, -0.34], [0.24, -0.34]]) {
      const pivot = new THREE.Group(); pivot.position.set(x, 0.3, z);
      add(G.leg, pivot); this.root.add(pivot); this.legs.push(pivot);
    }
    // 泥巴塊：撒在身體上半部與頭上。依門檻分 3 層，每層合併成一個網格（省繪製次數）
    const tiers: Record<string, THREE.BufferGeometry[]> = {};
    const tmp = new THREE.Object3D();
    for (let i = 0; i < MUD_N; i++) {
      const onHead = i % 5 === 4;
      const a = rng() * TAU, up = rng.range(0.15, 0.95);
      const pos = onHead
        ? new THREE.Vector3(Math.cos(a) * 0.2, 0.22 + up * 0.1, 0.18 + Math.sin(a) * 0.18)
        : new THREE.Vector3(Math.cos(a) * 0.44 * Math.sqrt(1 - up * up * 0.6), 0.5 + up * 0.34, Math.sin(a) * 0.56 - 0.06);
      tmp.position.copy(pos); tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(1);
      tmp.lookAt(onHead ? new THREE.Vector3(0, 0, 0.18) : new THREE.Vector3(0, 0.45, -0.05));
      tmp.rotateX(Math.PI / 2);
      const base = rng.range(0.11, 0.2);
      tmp.scale.setScalar(base); tmp.updateMatrix();
      const key = (onHead ? 'h' : 't') + Math.min(2, Math.floor(((i + 0.5) / MUD_N) * 3));
      (tiers[key] ??= []).push(G.mud.clone().applyMatrix4(tmp.matrix));
      if (rng() < 0.45) {
        const dm = new THREE.Matrix4().makeTranslation(0, -0.5, 0).premultiply(tmp.matrix);
        dm.multiply(new THREE.Matrix4().makeScale(0.12 / base, 0.12 / base, 0.12 / base));
        tiers[key].push(G.drip.clone().applyMatrix4(dm));
      }
    }
    for (const [key, list] of Object.entries(tiers)) {
      const g = mergeGeometries(list, false)!; list.forEach(x => x.dispose());
      const m = new THREE.Mesh(g, MUD_MAT); m.castShadow = true;
      (key[0] === 'h' ? this.head : this.torso).add(m);
      this.mud.push({ m, th: Number(key[1]) / 3 });
    }
    this.root.scale.setScalar(scale);
    this.setDirt(dirt);
  }

  setVariant(type: string) {
    if (this.variant === type) return;
    this.variant = type;
    for (const grp of [this.accTorso, this.accHead]) {
      for (const c of [...grp.children]) { grp.remove(c); (c as THREE.Mesh).geometry?.dispose?.(); }
    }
    this.wingL = null; this.wingR = null;
    this.magmaMat?.dispose(); this.magmaMat = null;
    this.baseTint = [1, 1, 1];
    this.dirtTint = [0.5, 0.42, 0.35];
    this.bodyScale = [1, 1, 1];
    this.torso.scale.set(1, 1, 1);
    this.head.scale.setScalar(1.12);
    for (const l of this.legs) l.visible = true;

    const addPart = (parent: THREE.Object3D, build: (s: Soup) => void) => {
      const s = new Soup(); build(s);
      const m = new THREE.Mesh(s.build(), this.mat);
      m.castShadow = true; parent.add(m); return m;
    };

    if (type === 'pup') {
      this.head.scale.setScalar(1.3);
    } else if (type === 'bird') {
      this.baseTint = [0.65, 0.56, 0.46];
      for (const l of this.legs) l.visible = false;
      this.bodyScale = [0.85, 0.85, 1.0];
      addPart(this.accHead, s => s.cone(0.09, 0.24, 0, 0.04, 0.64, COL.orange, { n: 5, r: [Math.PI / 2, 0, 0] }));
      this.wingL = addPart(this.accTorso, s => s.box(0.6, 0.06, 0.35, -0.45, 0.62, 0.05, COL.furD, { r: [0, 0, 0.15] }));
      this.wingR = addPart(this.accTorso, s => s.box(0.6, 0.06, 0.35, 0.45, 0.62, 0.05, COL.furD, { r: [0, 0, -0.15] }));
    } else if (type === 'otter') {
      this.baseTint = mixC([1, 1, 1], COL.otter, 0.75);
      this.bodyScale = [0.76, 0.78, 1.38];
      addPart(this.accTorso, s => s.cyl(0.05, 0.12, 0.75, 0, 0.42, -0.82, COL.otter, { n: 7, r: [-1.15, 0, 0] }));
    } else if (type === 'frog') {
      this.baseTint = mixC([1, 1, 1], COL.frog, 0.85);
      this.bodyScale = [1.15, 0.78, 0.92];
      addPart(this.accHead, s => {
        for (const x of [-0.16, 0.16]) { s.sph(0.11, x, 0.3, 0.22, COL.frogL, { w: 6, h: 5 }); s.sph(0.045, x, 0.32, 0.31, COL.eye, { w: 4, h: 3 }); }
      });
    } else if (type === 'angry') {
      this.baseTint = [1.28, 0.68, 0.58];
      addPart(this.accHead, s => {
        for (const x of [-1, 1]) s.box(0.15, 0.04, 0.04, x * 0.14, 0.26, 0.36, COL.angry, { r: [0, 0, x * -0.45] });
      });
    } else if (type === 'bomber') {
      addPart(this.accTorso, s => {
        s.cyl(0.24, 0.24, 0.42, 0, 0.92, -0.06, COL.woodD, { n: 9 });
        s.cyl(0.21, 0.21, 0.04, 0, 1.13, -0.06, COL.mudD, { n: 9 });
      });
    } else if (type === 'digger') {
      addPart(this.accHead, s => {
        s.box(0.48, 0.06, 0.44, 0, 0.2, 0.2, COL.nose);
        for (const x of [-0.14, 0.14]) s.cyl(0.08, 0.08, 0.05, x, 0.2, 0.42, COL.goggle, { n: 8, r: [Math.PI / 2, 0, 0] });
      });
    } else if (type === 'mother') {
      addPart(this.accTorso, s => {
        for (const z of [-0.18, 0.12]) {
          s.sph(0.18, 0, 0.92, z, COL.furL, { w: 7, h: 5 });
          s.box(0.16, 0.13, 0.16, 0, 1.06, z + 0.12, COL.fur, { jit: 0.03 });
        }
      });
    } else if (type === 'drummer') {
      addPart(this.accTorso, s => {
        s.cyl(0.25, 0.25, 0.28, 0, 0.92, -0.04, COL.drum, { n: 10 });
        s.cyl(0.26, 0.26, 0.04, 0, 1.05, -0.04, COL.drumY, { n: 10 });
        s.cyl(0.22, 0.22, 0.02, 0, 1.07, -0.04, COL.white, { n: 10 });
      });
    } else if (type === 'onsen') {
      this.head.scale.setScalar(1.0);
      addPart(this.accHead, s => {
        s.cyl(0.2, 0.16, 0.22, 0, 0.36, 0.12, COL.woodL, { n: 9 });
        s.cyl(0.21, 0.21, 0.03, 0, 0.3, 0.12, COL.woodD, { n: 9 });
        s.cyl(0.17, 0.17, 0.02, 0, 0.46, 0.12, COL.waterL, { n: 9 });
      });
    } else if (type === 'frostking') {
      this.baseTint = mixC([1, 1, 1], COL.frostFur, 0.9);
      this.dirtTint = [0.52, 0.72, 0.9];
      addPart(this.accTorso, s => {
        // 背上厚實積雪與冰肩刺
        s.sph(1, 0, 0.82, -0.04, COL.white, { s: [0.42, 0.16, 0.48], w: 8, h: 5 });
        s.sph(1, 0, 0.88, -0.18, COL.frostIce, { s: [0.28, 0.12, 0.28], w: 7, h: 4 });
        for (const x of [-0.36, 0.36]) s.cone(0.08, 0.28, x, 0.86, 0.08, COL.frostIce, { n: 5, r: [0.1, 0, x < 0 ? 0.35 : -0.35] });
      });
      addPart(this.accHead, s => {
        // 冰柱王冠
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          s.cone(0.055, i % 2 ? 0.28 : 0.2, Math.cos(a) * 0.2, 0.42, 0.14 + Math.sin(a) * 0.2, i % 2 ? COL.frostIce : COL.white, { n: 5 });
        }
      });
    } else if (type === 'queen') {
      this.baseTint = [1.05, 0.94, 0.96];
      this.dirtTint = [0.65, 0.48, 0.52];
      addPart(this.accTorso, s => {
        // 縮小三分之一的垂墜粉紅披風：中間高、兩側往下斜、尾端分三片（貼在背部表面上，不要埋進身體）
        s.box(0.28, 0.07, 0.56, 0, 0.98, -0.16, COL.queenPink, { r: [-0.22, 0, 0], jit: 0.03 });
        for (const x of [-1, 1]) {
          s.box(0.22, 0.06, 0.52, x * 0.26, 0.9, -0.16, COL.queenPink, { r: [-0.2, 0, x * -0.46], jit: 0.03 });
        }
        for (const [tx, ty, rz] of [[-0.2, 0.8, 0.25], [0, 0.84, 0], [0.2, 0.8, -0.25]]) {
          s.box(0.14, 0.05, 0.16, tx, ty, -0.44, COL.queenPink, { r: [-0.4, 0, rz], jit: 0.02 });
          s.box(0.13, 0.04, 0.08, tx, ty - 0.04, -0.52, COL.queenSilk, { r: [-0.45, 0, rz], jit: 0.02 });
        }
        // 背上一窩小卡皮（露在披風上方）
        for (const [px, py, pz] of [[-0.17, 1.04, -0.2], [0.17, 1.04, -0.16], [0, 1.06, 0.1]]) {
          s.sph(0.135, px, py, pz, COL.furL, { w: 6, h: 4 });
          s.box(0.125, 0.1, 0.125, px, py + 0.11, pz + 0.08, COL.fur, { jit: 0.02 });
          for (const ex of [-0.04, 0.04]) s.sph(0.02, px + ex, py + 0.13, pz + 0.14, COL.eye, { w: 4, h: 3 });
        }
      });
    } else if (type === 'magma') {
      this.baseTint = [0.34, 0.26, 0.26];
      this.dirtTint = [0.18, 0.14, 0.14];
      addPart(this.accTorso, s => {
        // 深色火山岩外殼板塊
        for (const [px, py, pz] of [[0, 0.84, -0.12], [-0.36, 0.64, 0.04], [0.36, 0.64, 0.04], [0, 0.68, -0.48]]) {
          s.box(0.32, 0.2, 0.34, px, py, pz, COL.magmaRock, { jit: 0.08 });
        }
      });
      addPart(this.accHead, s => {
        s.box(0.42, 0.12, 0.36, 0, 0.31, 0.14, COL.magmaRock, { jit: 0.06 });
      });
      // 發光熔岩裂縫（隨血量減少變亮）
      const gs = new Soup();
      gs.box(0.08, 0.05, 0.72, 0, 0.87, -0.05, COL.magmaGlow);
      gs.box(0.62, 0.05, 0.07, 0, 0.86, -0.08, COL.magmaGlow);
      gs.box(0.06, 0.24, 0.06, -0.44, 0.6, 0.08, COL.magmaGlow);
      gs.box(0.06, 0.24, 0.06, 0.44, 0.6, 0.08, COL.magmaGlow);
      this.magmaMat = new THREE.MeshStandardMaterial({
        color: 0xff6d00, emissive: new THREE.Color(0xff4500), emissiveIntensity: 0.9, roughness: 0.35,
      });
      const gm = new THREE.Mesh(gs.build(), this.magmaMat);
      this.accTorso.add(gm);
    } else if (type === 'pharaoh') {
      this.baseTint = [1.05, 0.96, 0.82];
      this.dirtTint = [0.62, 0.5, 0.32];
      addPart(this.accHead, s => {
        // 金藍條紋法老頭巾（頭頂與兩側垂布）
        for (let i = 0; i < 4; i++) {
          s.box(0.54, 0.09, 0.11, 0, 0.33, 0.26 - i * 0.11, i % 2 ? COL.pharaohBlue : COL.pharaohGold);
        }
        for (const x of [-0.28, 0.28]) {
          s.box(0.11, 0.46, 0.26, x, 0.12, 0.12, COL.pharaohBlue, { r: [0, 0, x < 0 ? 0.16 : -0.16] });
          s.box(0.12, 0.08, 0.27, x * 1.04, 0.02, 0.12, COL.pharaohGold);
        }
      });
      addPart(this.accTorso, s => {
        // 金色法老權杖
        s.cyl(0.035, 0.035, 1.15, 0.56, 0.72, 0.24, COL.pharaohGold, { n: 7 });
        s.box(0.18, 0.07, 0.07, 0.56, 1.32, 0.28, COL.pharaohGold);
        s.box(0.07, 0.16, 0.07, 0.56, 1.24, 0.36, COL.pharaohGold);
        s.sph(0.07, 0.56, 1.32, 0.24, COL.goggle, { w: 6, h: 5 });
      });
    }
    this.setDirt(this.dirt);
  }

  setMagmaHeat(heat: number) {
    if (!this.magmaMat) return;
    const h = Math.max(0, Math.min(1, heat));
    this.magmaMat.emissiveIntensity = 0.7 + h * 2.4;
  }

  setDirt(d: number) {
    this.dirt = Math.max(0, Math.min(1, d));
    const tint: RGB = mixC(this.baseTint, this.dirtTint, this.dirt * 0.8);
    this.mat.color.setRGB(tint[0], tint[1], tint[2]);
    for (const b of this.mud) b.m.visible = this.dirt > b.th + 0.02;
    this.orange.visible = this.showOrange && this.dirt < 0.02;
  }

  hit() { this.squashV -= 6; }

  update(dt: number) {
    // 走路：身體彈跳、對角腳一起擺
    this.walk += dt * (4 + this.speed * 9);
    const amp = Math.min(1, this.speed / 0.6);
    const sw = Math.sin(this.walk);
    this.legs[0].rotation.x = sw * 0.7 * amp; this.legs[3].rotation.x = sw * 0.7 * amp;
    this.legs[1].rotation.x = -sw * 0.7 * amp; this.legs[2].rotation.x = -sw * 0.7 * amp;
    const bob = Math.abs(Math.sin(this.walk)) * 0.05 * amp;
    // 壓扁回彈（彈簧）
    this.squashV += (-this.squash * 140 - this.squashV * 9) * dt;
    this.squash += this.squashV * dt;
    const sq = this.squash;
    const breathe = Math.sin(performance.now() / 600) * 0.012;
    const [bx, by, bz] = this.bodyScale;
    this.torso.scale.set((1 - sq * 0.6) * bx, (1 + sq + breathe) * by, (1 - sq * 0.4) * bz);
    this.torso.position.y = bob;
    // 點頭、眨眼、抖耳朵
    this.head.rotation.x = Math.sin(this.walk * 2) * 0.05 * amp - this.happy * 0.35;
    this.head.rotation.z = Math.sin(this.walk) * 0.04 * amp;
    this.blinkT -= dt; if (this.blinkT < 0) this.blinkT = 2 + Math.random() * 3;
    this.head.scale.y = (this.variant === 'pup' ? 1.3 : 1.12) * (this.blinkT < 0.12 ? 0.94 : 1);
    if (this.wingL && this.wingR) {
      const flap = Math.sin(performance.now() * 0.018) * 0.55;
      this.wingL.rotation.z = flap;
      this.wingR.rotation.z = -flap;
    }
    this.happy = damp(this.happy, 0, 1.2, dt);
  }
}

/**
 * 搓澡勇士（Cinderwatch 守衛哨的步兵）：乾淨的卡皮戴白毛巾頭巾、
 * 一手刷子一手澡盆蓋當盾，站上小路擋住髒卡皮。動畫全用數學算。
 */
export class Scrubber extends Capy {
  brush = new THREE.Group();
  shield: THREE.Mesh;
  private hpGroup = new THREE.Group();
  private hpFill: THREE.Mesh;
  atk = -1; // 揮刷進度 0→1，-1＝沒在揮
  flash = 0;
  knock = 0;
  constructor(seed = 1, scale = 0.5) {
    super(seed, 0, scale);
    this.showOrange = false; this.orange.visible = false; this.setDirt(0);
    const M = this.mat;
    const towel = new THREE.Mesh((() => {
      const s = new Soup();
      s.box(0.5, 0.12, 0.44, 0, 0.3, 0.12, COL.white, { jit: 0.04 });
      s.sph(0.1, 0.14, 0.36, -0.04, COL.white, { w: 5, h: 4 });
      s.box(0.06, 0.2, 0.05, -0.2, 0.2, -0.1, COL.white, { r: [0.3, 0, -0.2] });
      return s.build();
    })(), M);
    this.head.add(towel);
    this.brush.add(new THREE.Mesh((() => {
      const s = new Soup();
      s.box(0.05, 0.42, 0.05, 0, 0.21, 0, COL.woodL);
      s.box(0.16, 0.08, 0.1, 0, 0.44, 0, COL.wood);
      s.box(0.14, 0.06, 0.08, 0, 0.5, 0, COL.flowerY);
      return s.build();
    })(), M));
    this.brush.position.set(0.3, 0.45, 0.2);
    this.root.add(this.brush);
    this.shield = new THREE.Mesh((() => {
      const s = new Soup();
      s.cyl(0.2, 0.2, 0.05, 0, 0, 0, COL.water, { n: 10, r: [Math.PI / 2, 0, 0] });
      s.cyl(0.06, 0.06, 0.07, 0, 0, 0.02, COL.waterW, { n: 6, r: [Math.PI / 2, 0, 0] });
      return s.build();
    })(), M);
    this.shield.position.set(-0.32, 0.45, 0.25); this.shield.rotation.y = -0.5;
    this.root.add(this.shield);

    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.7, 0.1),
      new THREE.MeshBasicMaterial({ color: 0x1a1a1a, side: THREE.DoubleSide }),
    );
    this.hpFill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.66, 0.06),
      new THREE.MeshBasicMaterial({ color: 0x56d364, side: THREE.DoubleSide }),
    );
    this.hpFill.position.z = 0.005;
    this.hpGroup.add(bg, this.hpFill);
    this.hpGroup.position.set(0, 1.55, 0);
    this.hpGroup.visible = false;
    this.root.add(this.hpGroup);
  }
  swing() { this.atk = 0; }
  hit() { super.hit(); this.knock = 0.22; }
  setHp(ratio: number) {
    const r = Math.max(0, Math.min(1, ratio));
    this.hpGroup.visible = r < 0.999;
    if (this.hpGroup.visible) {
      this.hpFill.scale.x = Math.max(0.01, r);
      this.hpFill.position.x = -(1 - Math.max(0.01, r)) * 0.33;
    }
  }
  update(dt: number) {
    super.update(dt);
    if (this.atk >= 0) { this.atk += dt / 0.36; if (this.atk >= 1) this.atk = -1; }
    const a = this.atk >= 0 ? Math.sin(this.atk * Math.PI) : 0;
    this.brush.rotation.x = 0.6 - a * 2.5;
    this.brush.rotation.z = -0.35 + a * 0.9;
    this.torso.rotation.x = a * 0.28;
    this.knock = damp(this.knock, 0, 10, dt);
    this.torso.position.z = -this.knock;
    this.hpGroup.rotation.y = -this.root.rotation.y + Math.PI / 4;
    this.flash = damp(this.flash, 0, 8, dt);
    this.mat.emissive.setRGB(this.flash * 0.6, this.flash * 0.15, this.flash * 0.1);
  }
}
