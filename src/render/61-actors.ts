// 61 角色層：把 Sim 的敵人、投射物、事件畫成 3D（只讀 Sim，不改數值）
import * as THREE from 'three';
import type { Sim, SimEvent } from '../logic/sim';
import { COL, TAU, makeRng, clamp, mixC } from './00-util';
import { mesh, makeMat, Soup } from './10-gfx';
import { Fx } from './40-fx';
import { Capy } from './50-rig';
import { TowerView, TowerKind } from './60-towers';
import { Terrain, toWorld, PX } from './30-terrain';
import * as audio from '../audio/80-audio';

/** 敵人種類 → 外觀髒度上限與體型 */
const LOOK: Record<string, { dirt: number; scale: number }> = {
  clean: { dirt: 0.25, scale: 0.78 }, half: { dirt: 0.62, scale: 0.86 }, full: { dirt: 1, scale: 0.96 }, okapika: { dirt: 1, scale: 1.75 },
};

interface View { c: Capy; x: number; z: number; type: string }
interface Ghost { c: Capy; t: number; vy: number; y: number; dx: number; dz: number }

export class Actors {
  private views = new Map<number, View>();
  private pool: Capy[] = [];
  private ghosts: Ghost[] = [];
  private boss: Capy;
  private bossRing: THREE.Mesh;
  towers = new Map<number, TowerView>();
  private projMesh: THREE.InstancedMesh;
  private projStart = new Map<number, number>();
  private coins: { m: THREE.Mesh; t: number }[] = [];
  private rng = makeRng(5);
  private seed = 100;
  private m4 = new THREE.Matrix4();
  private v = new THREE.Vector3();
  /** 給 UI 用：浮字 */
  onFloat: (p: THREE.Vector3, text: string, kind: 'coin' | 'hurt' | 'info') => void = () => {};
  shake = 0;
  /** 這一局的所有 3D 物件都放這裡，重開局時整組移除 */
  group = new THREE.Group();

  constructor(scene: THREE.Scene, private fx: Fx, public terrain: Terrain) {
    scene.add(this.group);
    const add = (o: THREE.Object3D) => this.group.add(o);
    this.boss = new Capy(4242, 1, LOOK.okapika.scale);
    const crown = mesh(s => {
      s.cyl(0.17, 0.19, 0.09, 0, 0.34, 0.14, COL.flowerY, { n: 8 });
      for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; s.cone(0.04, 0.12, Math.cos(a) * 0.16, 0.44, 0.14 + Math.sin(a) * 0.16, COL.flowerY, { n: 4 }); }
    }, makeMat({ rough: 0.4, metal: 0.3 }));
    this.boss.head.add(crown); this.boss.showOrange = false;
    this.boss.root.visible = false; add(this.boss.root);
    this.bossRing = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 32), new THREE.MeshBasicMaterial({ color: 0xff1744, transparent: true, opacity: 0.8, depthWrite: false }));
    this.bossRing.rotation.x = -Math.PI / 2; this.bossRing.visible = false; add(this.bossRing);

    const pg = new THREE.IcosahedronGeometry(1, 1);
    this.projMesh = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15, emissive: 0x2a6fa8, emissiveIntensity: 0.35 }), 400);
    this.projMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(400 * 3), 3);
    this.projMesh.frustumCulled = false; add(this.projMesh);

    const cg = (() => { const s = new Soup(); s.sph(0.12, 0, 0, 0, COL.water, { w: 8, h: 6 }); s.cone(0.09, 0.15, 0, 0.13, 0, COL.water, { n: 8 }); s.sph(0.03, 0.045, 0.045, 0.09, COL.waterW, { w: 4, h: 3 }); return s.build(); })();
    const cm = makeMat({ rough: 0.3 });
    for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(cg, cm); m.visible = false; add(m); this.coins.push({ m, t: 0 }); }
  }

  private acquire(type: string) {
    if (type === 'okapika') { this.boss.root.visible = true; this.boss.root.scale.setScalar(LOOK.okapika.scale); return this.boss; }
    const c = this.pool.pop() ?? (() => { const n = new Capy(this.seed++, 1); this.group.add(n.root); return n; })();
    c.root.visible = true; c.root.scale.setScalar(LOOK[type]?.scale ?? 0.7); c.happy = 0;
    return c;
  }
  private release(c: Capy) {
    if (c === this.boss) { this.boss.root.visible = false; return; }
    c.root.visible = false; this.pool.push(c);
  }

  sync(sim: Sim, events: SimEvent[], dt: number) {
    const cleaned = new Set<number>();
    for (const e of events) this.onEvent(sim, e, cleaned);

    // 敵人
    const alive = new Set<number>();
    for (const e of sim.enemies) {
      alive.add(e.id);
      let view = this.views.get(e.id);
      const p = toWorld(e.x, e.y, this.v);
      if (!view) { view = { c: this.acquire(e.type), x: p.x, z: p.z, type: e.type }; this.views.set(e.id, view); }
      const c = view.c, dx = p.x - view.x, dz = p.z - view.z, sp = Math.hypot(dx, dz) / Math.max(dt, 1e-4);
      if (sp > 0.02) {
        const want = Math.atan2(dx, dz);
        let d = want - c.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
        c.root.rotation.y += d * (1 - Math.exp(-12 * dt));
      }
      c.speed = clamp(sp / 1.2, 0, 1.2);
      c.root.position.set(p.x, this.terrain.heightAt(p.x, p.z) + (e.dashState === 'dash' ? Math.abs(Math.sin(performance.now() / 60)) * 0.08 : 0), p.z);
      view.x = p.x; view.z = p.z;
      c.setDirt((LOOK[e.type]?.dirt ?? 1) * clamp(e.hp / e.maxHp, 0, 1));
      c.update(dt);
      if (e.slowTime > 0 && this.rng() < dt * 6) this.fx.spawn({ x: p.x + this.rng.range(-0.2, 0.2), y: 0.7, z: p.z + this.rng.range(-0.2, 0.2), vy: 0.4, c: COL.waterW, size: 0.04, life: 0.6, g: 0 });
      if (e.boss) {
        this.bossRing.visible = e.dashState === 'warn';
        this.bossRing.position.set(p.x, 0.03, p.z);
        (this.bossRing.material as THREE.MeshBasicMaterial).opacity = 0.5 + Math.sin(performance.now() / 50) * 0.3;
        if (e.dashState === 'stun' && this.rng() < dt * 10) {
          const a = this.rng() * TAU;
          this.fx.spawn({ x: p.x + Math.cos(a) * 0.4, y: 1.55, z: p.z + Math.sin(a) * 0.4, vx: -Math.sin(a) * 0.8, vz: Math.cos(a) * 0.8, c: COL.flowerY, size: 0.07, life: 0.5, g: 0 });
        }
      }
    }
    for (const [id, view] of this.views) {
      if (alive.has(id)) continue;
      this.views.delete(id);
      if (view.c === this.boss) this.bossRing.visible = false;
      if (cleaned.has(id)) {
        // 洗乾淨：同一隻卡皮冒出小橘子、開心跳離小路
        view.c.setDirt(0); view.c.happy = 1;
        const out = Math.sign(view.x || 1);
        this.ghosts.push({ c: view.c, t: 0, vy: 3.2, y: 0, dx: out * 1.4, dz: 0.3 });
      } else {
        // 漏怪：撞到橘子樹，噗一聲變泥花
        for (let k = 0; k < 10; k++) this.fx.spawn({ x: view.x, y: 0.4, z: view.z, vx: this.rng.range(-1.5, 1.5), vy: this.rng.range(1, 2.5), vz: this.rng.range(-1.5, 1.5), c: mixC(COL.mud, COL.mudD, this.rng()), size: 0.06, life: 1, bounce: true });
        this.release(view.c);
      }
    }
    for (const g of this.ghosts) {
      g.t += dt; g.vy -= 12 * dt; g.y += g.vy * dt;
      if (g.y <= 0) { g.y = 0; g.vy = g.t < 0.9 ? 3 : 0; }
      g.c.root.position.x += g.dx * dt; g.c.root.position.z += g.dz * dt; g.c.root.position.y = g.y;
      g.c.root.rotation.y = Math.atan2(g.dx, g.dz) + Math.sin(g.t * 14) * 0.15;
      g.c.speed = 1; g.c.update(dt);
      const base = g.c === this.boss ? LOOK.okapika.scale : g.c.root.scale.x;
      if (g.t > 1.2) g.c.root.scale.setScalar(Math.max(0, base * (1 - (g.t - 1.2) / 0.3 * 0.34)));
    }
    for (let i = this.ghosts.length - 1; i >= 0; i--) if (this.ghosts[i].t > 1.5) { this.release(this.ghosts[i].c); this.ghosts.splice(i, 1); }

    // 投射物：水滴／高壓水柱，高度從槍口高度往敵人身高下降
    let n = 0;
    const col = new THREE.Color();
    for (const pr of sim.projectiles) {
      const p = toWorld(pr.x, pr.y, this.v);
      if (!this.projStart.has(pr.id)) this.projStart.set(pr.id, sim.time);
      const age = sim.time - this.projStart.get(pr.id)!;
      const startY = pr.towerType === 'cannon' ? 0.75 : 1.25;
      const y = 0.5 + (startY - 0.5) * Math.exp(-age * 5);
      const big = pr.kind === 'pierce';
      const s = big ? 0.13 : 0.065;
      this.m4.makeScale(s, s, big ? s * 2.2 : s * 1.4);
      this.m4.premultiply(new THREE.Matrix4().makeRotationY(Math.atan2(pr.vx, pr.vy)));
      this.m4.setPosition(p.x, y, p.z);
      this.projMesh.setMatrixAt(n, this.m4);
      this.projMesh.setColorAt(n, col.setRGB(...(big ? COL.waterW : COL.waterL)));
      n++;
      if (this.rng() < 0.5) this.fx.spawn({ x: p.x, y, z: p.z, c: big ? COL.waterW : COL.waterL, size: big ? 0.06 : 0.035, life: 0.25, g: -2 });
    }
    if (sim.projectiles.length === 0) this.projStart.clear();
    this.projMesh.count = n; this.projMesh.instanceMatrix.needsUpdate = true;
    if (this.projMesh.instanceColor) this.projMesh.instanceColor.needsUpdate = true;

    // 塔
    const tAlive = new Set<number>();
    for (const t of sim.towers) {
      tAlive.add(t.id);
      let tv = this.towers.get(t.id);
      if (!tv) { tv = new TowerView(t.type as TowerKind); const p = toWorld(t.x, t.y); tv.root.position.set(p.x, this.terrain.slotTop[t.slot] ?? 0.09, p.z); this.group.add(tv.root); this.towers.set(t.id, tv); this.puff(p.x, p.z); }
      tv.setLevel(t.level, t.branch);
      tv.update(dt);
    }
    for (const [id, tv] of this.towers) {
      if (tAlive.has(id)) continue;
      this.towers.delete(id);
      // 地圖碎裂：塔黏在腳下那塊地上一起掉；平常賣塔：噗一聲消失
      if (sim.phase === 'crumble') this.terrain.adopt(tv.root);
      else { this.group.remove(tv.root); this.puff(tv.root.position.x, tv.root.position.z); }
    }

    for (const c of this.coins) {
      if (!c.m.visible) continue;
      c.t += dt; c.m.position.y += dt * 1.1; c.m.rotation.y += dt * 7;
      c.m.scale.setScalar(clamp(1.1 - c.t * 0.9, 0, 1.1));
      if (c.t > 1.1) c.m.visible = false;
    }
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }

  private puff(x: number, z: number) {
    for (let k = 0; k < 14; k++) { const a = this.rng() * TAU; this.fx.spawn({ x, y: 0.2, z, vx: Math.cos(a) * 1.4, vy: this.rng.range(0.6, 1.6), vz: Math.sin(a) * 1.4, c: mixC(COL.path, COL.white, 0.5), size: 0.07, life: 0.6, g: -2, drag: 2 }); }
  }

  private onEvent(sim: Sim, e: SimEvent, cleaned: Set<number>) {
    const rng = this.rng;
    if (e.t === 'clean') {
      cleaned.add(e.id);
      const p = toWorld(e.x, e.y);
      for (let i = 0; i < 16; i++) { const a = rng() * TAU; this.fx.spawn({ x: p.x, y: 0.8, z: p.z, vx: Math.cos(a) * 1.5, vy: rng.range(1.5, 3), vz: Math.sin(a) * 1.5, c: i % 2 ? COL.flowerY : COL.waterW, size: 0.05, life: 0.7, g: -4, drag: 1.5 }); }
      const coin = this.coins.find(c => !c.m.visible);
      if (coin) { coin.m.visible = true; coin.t = 0; coin.m.position.set(p.x, 1.0, p.z); }
      this.onFloat(p.setY(1.4), `+${e.reward}`, 'coin');
      audio.play('clean', clamp(p.x / 6, -0.8, 0.8));
    } else if (e.t === 'hit') {
      const p = toWorld(e.x, e.y);
      audio.play('splash', clamp(p.x / 6, -0.8, 0.8), 0.55);
      for (let k = 0; k < 3; k++) this.fx.spawn({ x: p.x, y: 0.55, z: p.z, vx: rng.range(-1.3, 1.3), vy: rng.range(0.8, 2.2), vz: rng.range(-1.3, 1.3), c: COL.waterW, size: 0.035, life: 0.35, g: -9 });
      if (rng() < 0.35) this.fx.spawn({ x: p.x, y: 0.6, z: p.z, vx: rng.range(-0.8, 0.8), vy: rng.range(0.5, 1.4), vz: rng.range(-0.8, 0.8), c: mixC(COL.mud, COL.mudD, rng()), size: rng.range(0.04, 0.065), life: 1.2, bounce: true });
      let best: View | null = null, bd = 0.45;
      for (const v of this.views.values()) { const d = Math.hypot(v.x - p.x, v.z - p.z); if (d < bd) { bd = d; best = v; } }
      if (best && rng() < 0.5) best.c.hit();
    } else if (e.t === 'fire') {
      this.towers.get(e.id)?.fire(e.angle);
      const tower = sim.towers.find(t => t.id === e.id);
      const pan = tower ? clamp(toWorld(tower.x, tower.y).x / 6, -0.8, 0.8) : 0;
      audio.play(tower?.type === 'cannon' ? 'blast' : 'spray', pan);
    } else if (e.t === 'pulse') {
      const tv = this.towers.get(e.id); tv?.pulse();
      const p = toWorld(e.x, e.y), r = e.r / PX;
      audio.play('sprinkle', clamp(p.x / 6, -0.8, 0.8));
      for (let k = 0; k < 28; k++) { const a = (k / 28) * TAU; this.fx.spawn({ x: p.x, y: 0.75, z: p.z, vx: Math.cos(a) * r / 0.45, vy: 1.6, vz: Math.sin(a) * r / 0.45, c: k % 2 ? COL.waterL : COL.waterW, size: 0.045, life: 0.45, g: -7 }); }
    } else if (e.t === 'treeHit') {
      const tr = this.terrain.tree.position;
      if (e.blocked) { this.onFloat(new THREE.Vector3(tr.x, 2, tr.z), '泡泡擋下！', 'info'); audio.play('splash', 0, 0.7); return; }
      this.terrain.treeShake = 1; this.shake = 0.6;
      audio.play('hurt', 0);
      this.onFloat(new THREE.Vector3(tr.x, 2, tr.z), `-${e.dmg}`, 'hurt');
      for (let k = 0; k < 8; k++) this.fx.spawn({ x: tr.x + rng.range(-0.4, 0.4), y: 1.3, z: tr.z + rng.range(-0.4, 0.4), vx: rng.range(-1, 1), vy: rng.range(0, 1), vz: rng.range(-1, 1), c: k < 2 ? COL.orange : COL.leafL, size: k < 2 ? 0.09 : 0.06, life: 1.2, bounce: true });
    } else if (e.t === 'dashWarn') {
      audio.play('warn', 0);
    } else if (e.t === 'stun') {
      this.onFloat(this.boss.root.position.clone().setY(2), '擊退！暈眩！', 'info');
    } else if (e.t === 'waveEnd') {
      audio.play('coin', 0);
    } else if (e.t === 'phase') {
      if (e.phase === 'wave') audio.play('wave', 0);
      else if (e.phase === 'card') audio.play('card', 0);
    }
  }
}
