// 50 角色：用零件拼出低多邊形卡皮巴拉（支援四足／雙足／跳躍／飛行／滑行／鑽地六種骨架）
import * as THREE from 'three';
import { COL, RGB, mixC, makeRng, damp, TAU } from './00-util';
import { Soup, makeMat } from './10-gfx';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const MUD_MAT = makeMat({ rough: 0.95 });
const SHADOW_MAT = new THREE.MeshBasicMaterial({ color: 0x101418, transparent: true, opacity: 0.35, depthWrite: false });
const SHADOW_GEO = new THREE.CircleGeometry(0.42, 12);

export type BodyPlan = 'quad' | 'biped' | 'hopper' | 'flyer' | 'slider' | 'burrower';

const fur = (s: Soup) => s;
const MUD_N = 18;

function buildBody(s: Soup) {
  s.sph(1, 0, 0.5, 0.04, COL.fur, { s: [0.46, 0.38, 0.6], w: 10, h: 7 });
  s.sph(1, 0, 0.52, -0.2, COL.fur, { s: [0.48, 0.4, 0.42], w: 10, h: 7 });
  s.sph(1, 0, 0.36, 0.02, COL.furL, { s: [0.36, 0.22, 0.48], w: 9, h: 5 });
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
  armL = new THREE.Group();
  armR = new THREE.Group();
  orange: THREE.Mesh;
  shadow: THREE.Mesh;
  mud: { m: THREE.Mesh; th: number }[] = [];
  mat: THREE.MeshStandardMaterial;
  dirt = 1;
  walk = 0;
  speed = 0;
  squashV = 0; squash = 0;
  blinkT = 2;
  happy = 0;
  showOrange = true;
  variant = 'clean';
  bodyPlan: BodyPlan = 'quad';
  engaged = false;
  hopPhase = 0;
  burrowed = false;
  frenzy = 0;
  private bodyScale: [number, number, number] = [1, 1, 1];
  private headBaseScale = 1.12;
  private baseTint: RGB = [1, 1, 1];
  private dirtTint: RGB = [0.5, 0.42, 0.35];
  private magmaMat: THREE.MeshStandardMaterial | null = null;
  private accTorso = new THREE.Group();
  private accHead = new THREE.Group();
  private accArmL = new THREE.Group();
  private accArmR = new THREE.Group();
  private wingL: THREE.Object3D | null = null;
  private wingR: THREE.Object3D | null = null;
  private peekPups: THREE.Object3D[] = [];
  private claws: THREE.Object3D[] = [];
  private phaseSeed: number;

  constructor(seed = 1, dirt = 1, scale = 1) {
    const G = geo(), rng = makeRng(seed);
    this.phaseSeed = rng() * TAU;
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
    this.armL.position.set(-0.4, 0.56, 0.22); this.armR.position.set(0.4, 0.56, 0.22);
    add(G.leg, this.armL); add(G.leg, this.armR);
    this.armL.add(this.accArmL); this.armR.add(this.accArmR);
    this.armL.visible = this.armR.visible = false;
    this.torso.add(this.armL, this.armR);

    this.shadow = new THREE.Mesh(SHADOW_GEO, SHADOW_MAT);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.visible = false;
    this.root.add(this.shadow);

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
    for (const grp of [this.accTorso, this.accHead, this.accArmL, this.accArmR]) {
      for (const c of [...grp.children]) { grp.remove(c); (c as THREE.Mesh).geometry?.dispose?.(); }
    }
    this.wingL = null; this.wingR = null;
    this.peekPups = []; this.claws = [];
    this.magmaMat?.dispose(); this.magmaMat = null;
    this.baseTint = [1, 1, 1];
    this.dirtTint = [0.5, 0.42, 0.35];
    this.bodyScale = [1, 1, 1];
    this.headBaseScale = 1.12;
    this.bodyPlan = 'quad';
    this.torso.position.set(0, 0, 0);
    this.torso.rotation.set(0, 0, 0);
    this.head.position.set(0, 0.6, 0.42);
    this.head.rotation.set(0, 0, 0);
    this.head.scale.setScalar(1.12);
    this.armL.visible = this.armR.visible = false;
    this.armL.rotation.set(0, 0, 0); this.armR.rotation.set(0, 0, 0);
    this.shadow.visible = false;
    const legPos = [[-0.24, 0.3, 0.3], [0.24, 0.3, 0.3], [-0.24, 0.3, -0.34], [0.24, 0.3, -0.34]];
    this.legs.forEach((l, i) => {
      l.visible = true;
      l.position.set(legPos[i][0], legPos[i][1], legPos[i][2]);
      l.scale.set(1, 1, 1);
      l.rotation.set(0, 0, 0);
    });

    const addPart = (parent: THREE.Object3D, build: (s: Soup) => void) => {
      const s = new Soup(); build(s);
      const m = new THREE.Mesh(s.build(), this.mat);
      m.castShadow = true; parent.add(m); return m;
    };
    const setBiped = () => {
      this.bodyPlan = 'biped';
      this.legs[0].visible = this.legs[1].visible = false;
      this.legs[2].position.set(-0.22, 0.3, -0.05);
      this.legs[3].position.set(0.22, 0.3, -0.05);
      this.armL.visible = this.armR.visible = true;
      this.torso.position.set(0, 0.56, -0.04);
      this.torso.rotation.x = -1.24;
      this.head.position.set(0, 0.62, 0.46);
    };

    if (type === 'clean') {
      this.baseTint = [1.14, 1.08, 1.0];
      this.bodyScale = [0.85, 0.92, 0.92];
      // 顯眼可愛立耳（剪影一眼認出乾淨小卡皮）
      addPart(this.accHead, s => { for (const x of [-0.18, 0.18]) s.sph(1, x, 0.38, 0.04, COL.furL, { s: [0.06, 0.11, 0.04], w: 5, h: 4 }); });
    } else if (type === 'half') {
      this.bodyScale = [0.95, 0.96, 1.02];
      // 腿上大量泥點＋背上泥塊
      addPart(this.accTorso, s => {
        for (const [x, y, z] of [[-0.25, 0.25, 0.32], [0.25, 0.25, 0.32], [-0.25, 0.25, -0.34], [0.25, 0.25, -0.34]]) {
          s.sph(0.11, x, y, z, COL.mudD, { w: 6, h: 4 });
        }
        s.sph(1, 0, 0.88, -0.1, COL.mud, { s: [0.3, 0.12, 0.34], w: 6, h: 4 });
      });
    } else if (type === 'full') {
      this.bodyScale = [1.12, 0.9, 1.05];
      // 厚泥殼外層與垂墜泥柱
      addPart(this.accTorso, s => {
        s.sph(1, 0, 0.84, -0.05, COL.mudD, { s: [0.46, 0.18, 0.54], w: 7, h: 5 });
        for (const [x, z] of [[-0.42, 0.14], [0.42, 0.14], [-0.42, -0.22], [0.42, -0.22]]) {
          s.cone(0.06, 0.2, x, 0.44, z, COL.mudD, { n: 5, r: [Math.PI, 0, 0] });
        }
      });
    } else if (type === 'pup') {
      this.headBaseScale = 1.52;
      this.head.scale.setScalar(1.52);
      this.bodyScale = [0.85, 0.85, 0.78];
      for (const l of this.legs) l.scale.set(0.9, 0.65, 0.9);
    } else if (type === 'bird') {
      this.bodyPlan = 'flyer';
      this.baseTint = [0.7, 0.6, 0.5];
      for (const l of this.legs) l.visible = false;
      this.shadow.visible = true;
      this.bodyScale = [0.78, 0.78, 0.96];
      addPart(this.accHead, s => s.cone(0.09, 0.26, 0, 0.04, 0.65, COL.orange, { n: 5, r: [Math.PI / 2, 0, 0] }));
      this.wingL = addPart(this.accTorso, s => {
        s.box(0.75, 0.06, 0.38, -0.48, 0.64, 0.04, COL.furD, { r: [0, 0, 0.18] });
        s.box(0.28, 0.05, 0.28, -0.88, 0.72, 0.0, COL.mudD, { r: [0, 0, 0.26] });
      });
      this.wingR = addPart(this.accTorso, s => {
        s.box(0.75, 0.06, 0.38, 0.48, 0.64, 0.04, COL.furD, { r: [0, 0, -0.18] });
        s.box(0.28, 0.05, 0.28, 0.88, 0.72, 0.0, COL.mudD, { r: [0, 0, -0.26] });
      });
      addPart(this.accTorso, s => s.box(0.32, 0.05, 0.32, 0, 0.62, -0.68, COL.mudD, { r: [-0.25, 0, 0] }));
    } else if (type === 'otter') {
      this.bodyPlan = 'slider';
      this.baseTint = mixC([1, 1, 1], COL.otter, 0.75);
      this.bodyScale = [0.72, 0.68, 1.42];
      addPart(this.accTorso, s => {
        s.box(0.36, 0.06, 0.82, 0, 0.34, -0.96, COL.otter, { r: [-0.08, 0, 0] });
      });
    } else if (type === 'frog') {
      this.bodyPlan = 'hopper';
      this.baseTint = mixC([1, 1, 1], COL.frog, 0.85);
      this.bodyScale = [1.14, 0.76, 0.9];
      this.legs[2].scale.set(1.35, 1.25, 1.4); this.legs[3].scale.set(1.35, 1.25, 1.4);
      addPart(this.accHead, s => {
        for (const x of [-0.16, 0.16]) {
          s.sph(0.12, x, 0.32, 0.2, COL.frogL, { w: 6, h: 5 });
          s.sph(0.05, x, 0.34, 0.3, COL.eye, { w: 4, h: 3 });
          s.sph(0.11, x * 1.45, 0.03, 0.32, COL.frogL, { w: 6, h: 4 });
        }
      });
    } else if (type === 'angry') {
      setBiped();
      this.baseTint = [1.28, 0.68, 0.58];
      addPart(this.accHead, s => {
        for (const x of [-1, 1]) s.box(0.16, 0.05, 0.05, x * 0.14, 0.27, 0.36, COL.angry, { r: [0, 0, x * -0.45] });
      });
      // 大拳頭
      addPart(this.accArmL, s => s.box(0.22, 0.22, 0.22, 0, -0.32, 0.04, COL.angry, { jit: 0.03 }));
      addPart(this.accArmR, s => s.box(0.22, 0.22, 0.22, 0, -0.32, 0.04, COL.angry, { jit: 0.03 }));
    } else if (type === 'bomber') {
      setBiped();
      // 雙手高舉抱大泥漿桶（頭上方＋前方超明顯剪影）
      this.armL.rotation.set(-2.3, 0, -0.2);
      this.armR.rotation.set(-2.3, 0, 0.2);
      addPart(this.accTorso, s => {
        s.cyl(0.32, 0.3, 0.52, 0, 1.15, 0.38, COL.woodD, { n: 9, r: [1.1, 0, 0] });
        s.cyl(0.28, 0.28, 0.05, 0, 1.26, 0.62, COL.mudD, { n: 9, r: [1.1, 0, 0] });
      });
    } else if (type === 'digger') {
      this.bodyPlan = 'burrower';
      addPart(this.accHead, s => {
        s.box(0.5, 0.1, 0.46, 0, 0.24, 0.18, COL.pharaohGold);
        s.cyl(0.1, 0.1, 0.12, 0, 0.32, 0.42, COL.flowerY, { n: 8, r: [Math.PI / 2, 0, 0] });
      });
      for (const x of [-1, 1]) {
        const claw = addPart(this.accTorso, s => {
          s.box(0.16, 0.12, 0.42, x * 0.42, 0.26, 0.54, COL.stoneD);
          s.cone(0.05, 0.24, x * 0.42, 0.24, 0.82, COL.white, { n: 4, r: [Math.PI / 2, 0, 0] });
        });
        this.claws.push(claw);
      }
    } else if (type === 'mother') {
      this.bodyScale = [1.1, 1.05, 1.08];
      for (const [px, py, pz] of [[-0.18, 0.94, -0.2], [0.18, 0.94, -0.16], [0, 0.98, 0.14]]) {
        const pup = addPart(this.accTorso, s => {
          s.sph(0.17, px, py, pz, COL.furL, { w: 6, h: 4 });
          s.box(0.15, 0.13, 0.15, px, py + 0.14, pz + 0.1, COL.fur, { jit: 0.02 });
          for (const ex of [-0.045, 0.045]) s.sph(0.022, px + ex, py + 0.16, pz + 0.17, COL.eye, { w: 4, h: 3 });
        });
        this.peekPups.push(pup);
      }
    } else if (type === 'drummer') {
      setBiped();
      // 胸前大鼓＋兩支鼓棒
      addPart(this.accTorso, s => {
        s.cyl(0.3, 0.3, 0.34, 0, 0.48, 0.62, COL.drum, { n: 10, r: [Math.PI / 2, 0, 0] });
        s.cyl(0.32, 0.32, 0.05, 0, 0.48, 0.78, COL.drumY, { n: 10, r: [Math.PI / 2, 0, 0] });
      });
      addPart(this.accArmL, s => { s.cyl(0.025, 0.025, 0.36, 0, -0.36, 0.12, COL.woodL, { n: 5, r: [0.8, 0, 0] }); s.sph(0.06, 0, -0.5, 0.26, COL.white, { w: 5, h: 4 }); });
      addPart(this.accArmR, s => { s.cyl(0.025, 0.025, 0.36, 0, -0.36, 0.12, COL.woodL, { n: 5, r: [0.8, 0, 0] }); s.sph(0.06, 0, -0.5, 0.26, COL.white, { w: 5, h: 4 }); });
    } else if (type === 'onsen') {
      this.headBaseScale = 1.02;
      this.head.scale.setScalar(1.02);
      this.bodyScale = [1.18, 1.05, 1.12];
      addPart(this.accHead, s => {
        // 頭頂摺好的溫泉毛巾＋木桶緣
        s.box(0.42, 0.11, 0.34, 0, 0.33, 0.14, COL.white, { jit: 0.03 });
        s.box(0.34, 0.07, 0.24, 0, 0.41, 0.14, COL.waterL, { jit: 0.02 });
      });
      addPart(this.accTorso, s => {
        s.cyl(0.56, 0.52, 0.22, 0, 0.5, -0.04, COL.woodL, { n: 12 });
      });
    } else if (type === 'frostking') {
      this.baseTint = mixC([1, 1, 1], COL.frostFur, 0.9);
      this.dirtTint = [0.52, 0.72, 0.9];
      addPart(this.accTorso, s => {
        s.sph(1, 0, 0.82, -0.04, COL.white, { s: [0.42, 0.16, 0.48], w: 8, h: 5 });
        s.sph(1, 0, 0.88, -0.18, COL.frostIce, { s: [0.28, 0.12, 0.28], w: 7, h: 4 });
        for (const x of [-0.36, 0.36]) s.cone(0.08, 0.28, x, 0.86, 0.08, COL.frostIce, { n: 5, r: [0.1, 0, x < 0 ? 0.35 : -0.35] });
      });
      addPart(this.accHead, s => {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          s.cone(0.055, i % 2 ? 0.28 : 0.2, Math.cos(a) * 0.2, 0.42, 0.14 + Math.sin(a) * 0.2, i % 2 ? COL.frostIce : COL.white, { n: 5 });
        }
      });
    } else if (type === 'queen') {
      this.baseTint = [1.05, 0.94, 0.96];
      this.dirtTint = [0.65, 0.48, 0.52];
      addPart(this.accTorso, s => {
        s.box(0.28, 0.07, 0.56, 0, 0.98, -0.16, COL.queenPink, { r: [-0.22, 0, 0], jit: 0.03 });
        for (const x of [-1, 1]) s.box(0.22, 0.06, 0.52, x * 0.26, 0.9, -0.16, COL.queenPink, { r: [-0.2, 0, x * -0.46], jit: 0.03 });
        for (const [tx, ty, rz] of [[-0.2, 0.8, 0.25], [0, 0.84, 0], [0.2, 0.8, -0.25]]) {
          s.box(0.14, 0.05, 0.16, tx, ty, -0.44, COL.queenPink, { r: [-0.4, 0, rz], jit: 0.02 });
          s.box(0.13, 0.04, 0.08, tx, ty - 0.04, -0.52, COL.queenSilk, { r: [-0.45, 0, rz], jit: 0.02 });
        }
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
        for (const [px, py, pz] of [[0, 0.84, -0.12], [-0.36, 0.64, 0.04], [0.36, 0.64, 0.04], [0, 0.68, -0.48]]) {
          s.box(0.32, 0.2, 0.34, px, py, pz, COL.magmaRock, { jit: 0.08 });
        }
      });
      addPart(this.accHead, s => s.box(0.42, 0.12, 0.36, 0, 0.31, 0.14, COL.magmaRock, { jit: 0.06 }));
      const gs = new Soup();
      gs.box(0.08, 0.05, 0.72, 0, 0.87, -0.05, COL.magmaGlow);
      gs.box(0.62, 0.05, 0.07, 0, 0.86, -0.08, COL.magmaGlow);
      gs.box(0.06, 0.24, 0.06, -0.44, 0.6, 0.08, COL.magmaGlow);
      gs.box(0.06, 0.24, 0.06, 0.44, 0.6, 0.08, COL.magmaGlow);
      this.magmaMat = new THREE.MeshStandardMaterial({ color: 0xff6d00, emissive: new THREE.Color(0xff4500), emissiveIntensity: 0.9, roughness: 0.35 });
      this.accTorso.add(new THREE.Mesh(gs.build(), this.magmaMat));
    } else if (type === 'pharaoh') {
      this.baseTint = [1.05, 0.96, 0.82];
      this.dirtTint = [0.62, 0.5, 0.32];
      addPart(this.accHead, s => {
        for (let i = 0; i < 4; i++) s.box(0.54, 0.09, 0.11, 0, 0.33, 0.26 - i * 0.11, i % 2 ? COL.pharaohBlue : COL.pharaohGold);
        for (const x of [-0.28, 0.28]) {
          s.box(0.11, 0.46, 0.26, x, 0.12, 0.12, COL.pharaohBlue, { r: [0, 0, x < 0 ? 0.16 : -0.16] });
          s.box(0.12, 0.08, 0.27, x * 1.04, 0.02, 0.12, COL.pharaohGold);
        }
      });
      addPart(this.accTorso, s => {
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
    this.magmaMat.emissiveIntensity = 0.7 + Math.max(0, Math.min(1, heat)) * 2.4;
  }

  setDirt(d: number) {
    this.dirt = Math.max(0, Math.min(1, d));
    let base = this.baseTint;
    if (this.variant === 'angry' && this.frenzy > 0) base = mixC(this.baseTint, [1.55, 0.35, 0.28], this.frenzy);
    const tint: RGB = mixC(base, this.dirtTint, this.dirt * 0.8);
    this.mat.color.setRGB(tint[0], tint[1], tint[2]);
    for (const b of this.mud) b.m.visible = this.dirt > b.th + 0.02;
    this.orange.visible = this.showOrange && this.dirt < 0.02;
  }

  hit() { this.squashV -= 6; }

  update(dt: number) {
    const tNow = performance.now() / 1000 + this.phaseSeed;
    this.walk += dt * (4 + this.speed * 9);
    const amp = Math.min(1, this.speed / 0.6);
    const sw = Math.sin(this.walk);

    this.squashV += (-this.squash * 140 - this.squashV * 9) * dt;
    this.squash += this.squashV * dt;
    let sq = this.squash;
    const breathe = Math.sin(tNow * 1.8) * 0.012;
    const [bx, by, bz] = this.bodyScale;

    let bob = 0;
    let lookY = 0, nodX = Math.sin(this.walk * 2) * 0.05 * amp, tiltZ = Math.sin(this.walk) * 0.04 * amp;
    this.torso.rotation.y = 0; this.torso.rotation.z = 0; this.torso.position.x = 0;

    if (this.bodyPlan === 'biped') {
      const k = this.engaged ? 0.25 : amp;
      this.legs[2].rotation.x = sw * 0.75 * k;
      this.legs[3].rotation.x = -sw * 0.75 * k;
      bob = 0.56 + Math.abs(sw) * 0.05 * k;
      this.torso.rotation.x = -1.24 + (this.engaged ? Math.sin(tNow * 9) * 0.14 : 0);
      this.torso.rotation.z = this.variant === 'bomber' ? sw * 0.18 * k : sw * 0.09 * k;
      if (this.variant === 'drummer') {
        const beat = Math.sin(tNow * 12);
        this.armL.rotation.set(-0.9 + Math.max(0, beat) * 0.55, 0, -0.2);
        this.armR.rotation.set(-0.9 + Math.max(0, -beat) * 0.55, 0, 0.2);
      } else if (this.variant === 'bomber') {
        this.armL.rotation.set(-2.3 + sw * 0.08, 0, -0.2);
        this.armR.rotation.set(-2.3 - sw * 0.08, 0, 0.2);
      } else {
        this.armL.rotation.set(-0.5 - sw * 0.75 * k, 0, 0);
        this.armR.rotation.set(-0.5 + sw * 0.75 * k, 0, 0);
      }
      nodX += 1.12;
    } else if (this.bodyPlan === 'flyer') {
      const glide = Math.sin(tNow * 1.4) > 0.65;
      const flap = glide ? 0.22 : Math.sin(tNow * 16) * 0.65;
      if (this.wingL && this.wingR) { this.wingL.rotation.z = flap; this.wingR.rotation.z = -flap; }
      bob = 0.12 + Math.sin(tNow * 6) * 0.04;
    } else if (this.bodyPlan === 'slider') {
      for (let i = 0; i < 4; i++) this.legs[i].rotation.set(-1.15, 0, i % 2 ? -0.35 : 0.35);
      bob = -0.14;
      this.torso.rotation.y = Math.sin(this.walk * 0.85) * 0.22 * amp;
      this.torso.position.x = Math.sin(this.walk * 0.85) * 0.1 * amp;
    } else if (this.bodyPlan === 'hopper') {
      const h = this.hopPhase;
      const crouch = h > 0 && h <= 0.22, air = h > 0.22 && h < 0.62;
      if (crouch) { sq -= 0.22; bob = -0.1; this.legs[2].rotation.x = -0.6; this.legs[3].rotation.x = -0.6; }
      else if (air) { sq += 0.14; bob = 0.06; this.torso.rotation.x = -0.32; this.legs[2].rotation.x = 0.9; this.legs[3].rotation.x = 0.9; }
      else { this.torso.rotation.x = 0; this.legs[0].rotation.x = sw * 0.4 * amp; this.legs[1].rotation.x = -sw * 0.4 * amp; this.legs[2].rotation.x = -sw * 0.5 * amp; this.legs[3].rotation.x = sw * 0.5 * amp; }
    } else if (this.bodyPlan === 'burrower') {
      for (let i = 0; i < 4; i++) this.legs[i].visible = !this.burrowed;
      if (!this.burrowed) {
        this.legs[0].rotation.x = sw * 0.7 * amp; this.legs[3].rotation.x = sw * 0.7 * amp;
        this.legs[1].rotation.x = -sw * 0.7 * amp; this.legs[2].rotation.x = -sw * 0.7 * amp;
        bob = Math.abs(sw) * 0.05 * amp;
      }
      if (this.claws.length === 2) {
        this.claws[0].rotation.x = Math.sin(this.walk * 1.4) * 0.45 * amp;
        this.claws[1].rotation.x = -Math.sin(this.walk * 1.4) * 0.45 * amp;
      }
    } else {
      this.legs[0].rotation.x = sw * 0.7 * amp; this.legs[3].rotation.x = sw * 0.7 * amp;
      this.legs[1].rotation.x = -sw * 0.7 * amp; this.legs[2].rotation.x = -sw * 0.7 * amp;
      bob = this.variant === 'pup' ? Math.abs(Math.sin(this.walk * 1.4)) * 0.12 * amp : Math.abs(sw) * 0.05 * amp;
      if (this.variant === 'full') bob -= 0.07;
      if (this.variant === 'clean') lookY = Math.sin(tNow * 2.4) * 0.28 * amp;
      if (this.variant === 'half' && (tNow % 3.2) < 0.35) tiltZ += Math.sin(tNow * 32) * 0.22;
      if (this.variant === 'mother' && this.peekPups.length) {
        this.peekPups.forEach((p, i) => { p.position.y = Math.max(0, Math.sin(tNow * 2.5 + i * 2.1)) * 0.06; });
      }
    }

    this.torso.scale.set((1 - sq * 0.6) * bx, (1 + sq + breathe) * by, (1 - sq * 0.4) * bz);
    this.torso.position.y = bob;
    this.head.rotation.set(nodX - this.happy * 0.35, lookY, tiltZ);
    this.blinkT -= dt; if (this.blinkT < 0) this.blinkT = 2 + Math.random() * 3;
    this.head.scale.y = this.headBaseScale * (this.blinkT < 0.12 ? 0.94 : 1);
    this.happy = damp(this.happy, 0, 1.2, dt);
  }
}

export class Scrubber extends Capy {
  brush = new THREE.Group();
  shield: THREE.Mesh;
  private hpGroup = new THREE.Group();
  private hpFill: THREE.Mesh;
  atk = -1;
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
