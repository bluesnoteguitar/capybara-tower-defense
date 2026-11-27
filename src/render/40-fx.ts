// 40 特效：粒子池（水滴、水花、泥點、亮片），單一 InstancedMesh 繪製
import * as THREE from 'three';
import { RGB } from './00-util';

export interface Particle {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  life: number; max: number; size: number; grow: number;
  c: RGB; g: number; drag: number; tag: number; alive: boolean;
  /** 落地時是否彈起一次（泥點） */ bounce: boolean;
}

export const TAG = { NONE: 0, JET: 1 } as const;

export class Fx {
  mesh: THREE.InstancedMesh;
  ps: Particle[] = [];
  private m = new THREE.Matrix4();
  private col = new THREE.Color();
  constructor(scene: THREE.Scene, private cap = 900) {
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.25, metalness: 0, emissive: 0x112233, emissiveIntensity: 0.25 });
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    this.mesh.frustumCulled = false; this.mesh.castShadow = false;
    scene.add(this.mesh);
  }
  spawn(p: Partial<Particle> & { x: number; y: number; z: number; c: RGB }) {
    let slot = this.ps.find(q => !q.alive);
    if (!slot) {
      if (this.ps.length >= this.cap) return null;
      slot = {} as Particle; this.ps.push(slot);
    }
    Object.assign(slot, { vx: 0, vy: 0, vz: 0, life: 1, max: 1, size: 0.05, grow: 0, g: -9.8, drag: 0, tag: TAG.NONE, bounce: false }, p, { alive: true });
    slot.max = slot.life;
    return slot;
  }
  update(dt: number) {
    let n = 0;
    for (const p of this.ps) {
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) { p.alive = false; continue; }
      p.vy += p.g * dt;
      const k = 1 - p.drag * dt;
      p.vx *= k; p.vy *= k; p.vz *= k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.02) {
        if (p.bounce) { p.y = 0.02; p.vy = -p.vy * 0.3; p.vx *= 0.5; p.vz *= 0.5; p.bounce = false; p.g = 0; p.vy = 0; p.vx = 0; p.vz = 0; }
        else if (p.g < 0) { p.y = 0.02; p.vy = 0; p.vx *= 0.3; p.vz *= 0.3; p.life = Math.min(p.life, 0.25); }
      }
      const t = p.life / p.max;
      const s = Math.max(0.001, p.size * (1 + p.grow * (1 - t)) * Math.min(1, t * 4));
      this.m.makeScale(s, s, s).setPosition(p.x, p.y, p.z);
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, this.col.setRGB(p.c[0], p.c[1], p.c[2]));
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
