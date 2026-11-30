// 61 角色層：把 Sim 的敵人、投射物、事件畫成 3D（只讀 Sim，不改數值）
import * as THREE from 'three';
import type { Sim, SimEvent, EnemyType } from '../logic/sim';
import { COL, RGB, TAU, makeRng, clamp, mixC } from './00-util';
import { mesh, makeMat, Soup } from './10-gfx';
import { Fx } from './40-fx';
import { Capy, Scrubber, setMudNight } from './50-rig';
import { TowerView, TowerKind } from './60-towers';
import { Terrain, toWorld, PX } from './30-terrain';
import * as audio from '../audio/80-audio';

/** 敵人種類 → 外觀髒度上限與體型 */
/** 拉霸機強化過的怪物：畫面放大倍率 */
const BUFF_SCALE = 1.45;
/** 普通怪每多一波體型大一點（第 10 波約 1.2 倍），看得出一波比一波壯 */
const WAVE_GROW = 0.022;
const ACTOR_SCALE = 0.5; // 製作人：地圖不夠大，怪物再縮小（原 0.7）
const LOOK: Record<string, { dirt: number; scale: number }> = {
  clean: { dirt: 0.25, scale: 0.78 }, half: { dirt: 0.62, scale: 0.86 }, full: { dirt: 1, scale: 0.96 }, okapika: { dirt: 1, scale: 1.75 },
  // 地區專屬 Boss（造型細修交 A10）
  frostking: { dirt: 0.3, scale: 1.75 }, queen: { dirt: 0, scale: 1.8 }, magma: { dirt: 1, scale: 1.8 }, pharaoh: { dirt: 0.28, scale: 1.75 }, // 髒度低一點，Boss 的服飾顏色才看得出來
  // 新怪物暫用卡皮外型區分大小，造型由 A6 細修
  pup: { dirt: 0.4, scale: 0.34 }, bird: { dirt: 0.5, scale: 0.42 }, otter: { dirt: 0.5, scale: 0.6 }, frog: { dirt: 0.6, scale: 0.75 },
  angry: { dirt: 0.7, scale: 0.8 }, bomber: { dirt: 0.8, scale: 0.82 }, digger: { dirt: 0.9, scale: 0.8 }, mother: { dirt: 0.9, scale: 1.15 },
  drummer: { dirt: 0.7, scale: 0.88 }, onsen: { dirt: 1, scale: 1.25 },
};

interface View { c: Capy; x: number; z: number; type: string }

/** 頭上血條（Cinderwatch 的 hbars）：兩組 instanced 面板，永遠面向鏡頭、畫在最上層 */
class HpBars {
  bg: THREE.InstancedMesh; fg: THREE.InstancedMesh;
  private n = 0;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private sc = new THREE.Vector3(); private p = new THREE.Vector3(); private right = new THREE.Vector3();
  private c = new THREE.Color();
  constructor(group: THREE.Group, max = 160) {
    const g = new THREE.PlaneGeometry(1, 1);
    const mk = (order: number) => {
      const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false, transparent: true }), max);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
      m.renderOrder = order; m.frustumCulled = false; m.count = 0; group.add(m); return m;
    };
    this.bg = mk(20); this.fg = mk(21);
  }
  begin(camQ: THREE.Quaternion) { this.n = 0; this.q.copy(camQ); this.right.set(1, 0, 0).applyQuaternion(camQ); }
  /** f：剩餘比例；w：寬度（世界單位） */
  add(x: number, y: number, z: number, f: number, w: number, fill: [number, number, number]) {
    if (this.n >= this.bg.instanceMatrix.count) return;
    const h = w > 0.8 ? 0.16 : 0.1, i = this.n++;
    this.m4.compose(this.p.set(x, y, z), this.q, this.sc.set(w + 0.05, h + 0.045, 1));
    this.bg.setMatrixAt(i, this.m4); this.bg.setColorAt(i, this.c.setRGB(0.08, 0.1, 0.08));
    const fw = Math.max(0.001, w * f);
    this.p.set(x, y, z).addScaledVector(this.right, -(w - fw) / 2);
    this.m4.compose(this.p, this.q, this.sc.set(fw, h, 1));
    this.fg.setMatrixAt(i, this.m4); this.fg.setColorAt(i, this.c.setRGB(...fill));
  }
  end() {
    for (const m of [this.bg, this.fg]) { m.count = this.n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
}
const HP_FOE: [number, number, number] = [0.92, 0.3, 0.22];
const HP_BOSS: [number, number, number] = [0.95, 0.2, 0.45];
const HP_MAN: [number, number, number] = [0.4, 0.86, 0.45];
interface Ghost { c: Capy; t: number; vy: number; y: number; dx: number; dz: number }

export class Actors {
  private views = new Map<number, View>();
  private pool: Capy[] = [];
  private ghosts: Ghost[] = [];
  /** 每種 Boss 一隻（同一時間最多一隻在場） */
  private bosses = new Map<string, Capy>();
  private isBoss = (c: Capy) => [...this.bosses.values()].includes(c);
  private bossRing: THREE.Mesh;
  towers = new Map<number, TowerView>();
  private men = new Map<number, Scrubber>();
  private menPool: Scrubber[] = [];
  private projMesh: THREE.InstancedMesh;
  private projStart = new Map<number, number>();
  private coins: { m: THREE.Mesh; t: number }[] = [];
  private puddles: { m: THREE.Mesh; t: number; maxT: number }[] = [];
  private chains: { line: THREE.Line; t: number; maxT: number }[] = [];
  private towels: { m: THREE.Mesh; t: number; vy: number; vx: number; vz: number }[] = [];
  private puddleGeo = new THREE.CircleGeometry(1, 20);
  private towelGeo = new THREE.BoxGeometry(0.32, 0.04, 0.24);
  private rng = makeRng(5);
  private seed = 100;
  private m4 = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  /** 給 UI 用：浮字 */
  onFloat: (p: THREE.Vector3, text: string, kind: 'coin' | 'hurt' | 'info') => void = () => {};
  /** 給 UI 用：新怪物第一次登場的說明 */
  onNotice: (text: string) => void = () => {};
  shake = 0;
  /** 由主迴圈設定：血條要面向的鏡頭 */
  cam: THREE.Camera | null = null;
  private bars: HpBars;
  /** 被凍住的塔（畫面上冒寒氣、染藍） */
  private frozen = new Map<number, number>();
  /** 正在狂奔的 Boss id（用來在進入狂奔時播低吼） */
  private dashing = new Set<number>();
  /** 熔岩巨像第一次低於 35% 血量（播低吼＋噴一圈火星） */
  private magmaEnraged = new Set<number>();
  /** 這一局的所有 3D 物件都放這裡，重開局時整組移除 */
  group = new THREE.Group();
  night = false;
  private glowMesh: THREE.InstancedMesh;
  private bossLight: THREE.PointLight;

  constructor(scene: THREE.Scene, private fx: Fx, public terrain: Terrain) {
    scene.add(this.group);
    this.bars = new HpBars(this.group);
    const add = (o: THREE.Object3D) => this.group.add(o);
    // 五隻 Boss 各一隻模型；造型由 50-rig 的 setVariant 決定（A10）。
    // 只有泥潭巨無霸與卡皮女王戴金王冠（其他三隻有自己的冰柱冠、岩盔、法老頭巾）
    const CROWN: Record<string, RGB | null> = { okapika: COL.flowerY, frostking: null, queen: COL.flowerY, magma: null, pharaoh: null };
    let seedB = 4242;
    for (const [type, gold] of Object.entries(CROWN)) {
      const c = new Capy(seedB++, 1, LOOK[type].scale * ACTOR_SCALE);
      c.setVariant(type);
      if (gold) c.head.add(mesh(s => {
        s.cyl(0.17, 0.19, 0.09, 0, 0.34, 0.14, gold, { n: 8 });
        for (let i = 0; i < 5; i++) { const g = (i / 5) * TAU; s.cone(0.04, 0.12, Math.cos(g) * 0.16, 0.44, 0.14 + Math.sin(g) * 0.16, gold, { n: 4 }); }
      }, makeMat({ rough: 0.4, metal: 0.3 })));
      c.showOrange = false; c.root.visible = false; add(c.root);
      this.bosses.set(type, c);
    }
    this.bossRing = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 32), new THREE.MeshBasicMaterial({ color: 0xff1744, transparent: true, opacity: 0.8, depthWrite: false }));
    this.bossRing.rotation.x = -Math.PI / 2; this.bossRing.visible = false; add(this.bossRing);

    const pg = new THREE.IcosahedronGeometry(1, 1);
    this.projMesh = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15, emissive: 0x2a6fa8, emissiveIntensity: 0.35 }), 400);
    this.projMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(400 * 3), 3);
    this.projMesh.frustumCulled = false; add(this.projMesh);

    const cg = (() => { const s = new Soup(); s.sph(0.12, 0, 0, 0, COL.water, { w: 8, h: 6 }); s.cone(0.09, 0.15, 0, 0.13, 0, COL.water, { n: 8 }); s.sph(0.03, 0.045, 0.045, 0.09, COL.waterW, { w: 4, h: 3 }); return s.build(); })();
    const cm = makeMat({ rough: 0.3 });
    for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(cg, cm); m.visible = false; add(m); this.coins.push({ m, t: 0 }); }

    // 陰暗地圖：怪物腳下共用的 additive 光暈貼片（InstancedMesh）與 Boss 專屬 PointLight
    const gc = document.createElement('canvas'); gc.width = gc.height = 64;
    const gg = gc.getContext('2d')!, gr = gg.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,195,120,0.9)'); gr.addColorStop(0.5, 'rgba(255,150,70,0.32)'); gr.addColorStop(1, 'rgba(255,120,40,0)');
    gg.fillStyle = gr; gg.fillRect(0, 0, 64, 64);
    const gm = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(gc), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 });
    const gGeo = new THREE.CircleGeometry(1, 14); gGeo.rotateX(-Math.PI / 2);
    this.glowMesh = new THREE.InstancedMesh(gGeo, gm, 160);
    this.glowMesh.frustumCulled = false; this.glowMesh.visible = false; this.glowMesh.count = 0;
    add(this.glowMesh);
    this.bossLight = new THREE.PointLight(0xffb870, 0, 4.8, 1.4); // 常駐、用亮度開關，避免燈數改變導致全場重編 shader
    add(this.bossLight);
  }

  setNight(on: boolean) {
    this.night = on;
    setMudNight(on);
    this.glowMesh.visible = on;
    for (const v of this.views.values()) v.c.setNight(on);
    for (const b of this.bosses.values()) b.setNight(on);
    if (!on) this.bossLight.intensity = 0;
  }

  private acquire(type: string) {
    const b = this.bosses.get(type);
    if (b) { b.setNight(this.night); b.root.visible = true; b.root.scale.setScalar(LOOK[type].scale * ACTOR_SCALE); return b; }
    const c = this.pool.pop() ?? (() => { const n = new Capy(this.seed++, 1); this.group.add(n.root); return n; })();
    c.setVariant(type); c.setNight(this.night);
    c.root.visible = true; c.root.scale.setScalar((LOOK[type]?.scale ?? 0.7) * ACTOR_SCALE); c.happy = 0;
    return c;
  }
  private release(c: Capy) {
    if (this.isBoss(c)) { c.root.visible = false; return; }
    c.root.visible = false; this.pool.push(c);
  }

  /** 啟動 Boss 出場特寫招牌動作 */
  private introBossId: number | null = null;
  startBossIntro(id: number, type: EnemyType) {
    this.introBossId = id;
    const v = this.views.get(id);
    if (v) v.c.playIntro(type);
  }

  /** 立刻中止 Boss 出場特寫動作並回到正常姿勢 */
  stopBossIntro(id: number) {
    if (this.introBossId === id) this.introBossId = null;
    const v = this.views.get(id);
    if (v) v.c.stopIntro();
  }

  /** 特寫 2 秒期間以真實時間更新 Boss 轉身、動作與專屬特效 */
  updateBossIntro(id: number, rdt: number, t: number, prevT: number, camYaw: number, onImpact: (type: EnemyType) => void) {
    this.shake = Math.max(0, this.shake - rdt * 2.5);
    const v = this.views.get(id);
    if (!v) return;
    const c = v.c;
    const p = c.root.position;
    const gy = this.terrain.heightAt(p.x, p.z);
    if (t < 1.8) {
      let d = camYaw - c.root.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      c.root.rotation.y += d * (1 - Math.exp(-9 * rdt));
    }
    c.speed = 0;
    c.update(rdt);

    const type = v.type as EnemyType;
    const impact = prevT < 1.25 && t >= 1.25;
    if (impact) {
      this.shake = Math.max(this.shake, 0.36);
      onImpact(type);
    }

    if (type === 'okapika') {
      if (t >= 0.5 && t < 1.15 && this.rng() < rdt * 24) {
        const a = this.rng() * TAU;
        this.fx.spawn({ x: p.x + Math.cos(a) * 0.45, y: gy + 0.85, z: p.z + Math.sin(a) * 0.45, vx: Math.cos(a) * 1.4, vy: this.rng.range(0.8, 1.8), vz: Math.sin(a) * 1.4, c: mixC(COL.mud, COL.mudD, this.rng()), size: 0.075, life: 0.5, bounce: true });
      }
      if (impact) {
        for (const side of [-0.42, 0.42]) {
          const dir = camYaw + side;
          for (let k = 0; k < 10; k++) {
            const sp = this.rng.range(1.4, 2.8);
            const da = dir + this.rng.range(-0.18, 0.18);
            this.fx.spawn({ x: p.x + Math.sin(da) * 0.6, y: gy + 0.9, z: p.z + Math.cos(da) * 0.6, vx: Math.sin(da) * sp, vy: this.rng.range(0.2, 0.7), vz: Math.cos(da) * sp, c: mixC(COL.mudL, COL.mud, this.rng()), size: 0.12, grow: 1.5, life: 0.6, g: 0.35, drag: 2.2 });
          }
        }
      }
    } else if (type === 'frostking') {
      if (t >= 0.55 && t < 1.85 && this.rng() < rdt * 26) {
        this.fx.spawn({ x: p.x + this.rng.range(-1.4, 1.4), y: gy + this.rng.range(1.8, 2.8), z: p.z + this.rng.range(-1.4, 1.4), vx: this.rng.range(-0.3, 0.3), vy: -0.7, vz: this.rng.range(-0.3, 0.3), c: this.rng() < 0.5 ? COL.white : COL.frostIce, size: 0.06, life: 1.1, g: -0.2 });
      }
      if (impact) {
        for (let k = 0; k < 18; k++) {
          const a = camYaw + this.rng.range(-0.55, 0.55), sp = this.rng.range(1.2, 2.8);
          this.fx.spawn({ x: p.x + Math.sin(camYaw) * 0.4, y: gy + 1.55, z: p.z + Math.cos(camYaw) * 0.4, vx: Math.sin(a) * sp, vy: this.rng.range(0.6, 1.8), vz: Math.cos(a) * sp, c: k % 3 === 0 ? COL.frostIce : COL.white, size: 0.14, grow: 1.6, life: 0.75, g: 0.25, drag: 2.0 });
        }
      }
    } else if (type === 'queen') {
      if (t >= 0.5 && t < 1.12 && this.rng() < rdt * 28) {
        const a = this.rng() * TAU;
        this.fx.spawn({ x: p.x + Math.cos(a) * 0.75, y: gy + this.rng.range(0.5, 1.2), z: p.z + Math.sin(a) * 0.75, vx: -Math.sin(a) * 1.2, vy: 0.5, vz: Math.cos(a) * 1.2, c: this.rng() < 0.5 ? COL.queenPink : COL.queenSilk, size: 0.07, life: 0.5, g: 0 });
      }
      if (impact) {
        const tx = p.x + Math.sin(camYaw) * 0.85, tz = p.z + Math.cos(camYaw) * 0.85;
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * TAU, sp = this.rng.range(1.2, 2.9);
          this.fx.spawn({ x: tx, y: gy + 1.35, z: tz, vx: Math.cos(a) * sp, vy: this.rng.range(-0.6, 2.2), vz: Math.sin(a) * sp, c: k % 3 === 0 ? COL.flowerY : k % 2 ? COL.queenPink : COL.queenSilk, size: 0.09, life: 0.7, g: -1.4 });
        }
      }
    } else if (type === 'magma') {
      if (t >= 0.5 && t < 1.25 && this.rng() < rdt * 20) {
        this.fx.spawn({ x: p.x + this.rng.range(-0.5, 0.5), y: gy + 0.85, z: p.z + this.rng.range(-0.5, 0.5), vx: this.rng.range(-0.4, 0.4), vy: this.rng.range(1.0, 2.0), vz: this.rng.range(-0.4, 0.4), c: this.rng() < 0.5 ? COL.magmaGlow : COL.pharaohGold, size: 0.06, life: 0.5, g: -1 });
      }
      if (impact) {
        for (let k = 0; k < 28; k++) {
          const a = (k / 28) * TAU, sp = this.rng.range(1.4, 3.2);
          this.fx.spawn({ x: p.x, y: gy + 0.9, z: p.z, vx: Math.cos(a) * sp, vy: this.rng.range(1.8, 4.0), vz: Math.sin(a) * sp, c: k % 2 ? COL.magmaGlow : COL.pharaohGold, size: 0.09, life: 0.75, g: -3.5 });
        }
      }
    } else if (type === 'pharaoh') {
      if (prevT < 0.85 && t >= 0.85) {
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * TAU;
          this.fx.spawn({ x: p.x + Math.cos(a) * 0.55, y: gy + 0.12, z: p.z + Math.sin(a) * 0.55, vx: Math.cos(a) * 1.6, vy: 0.6, vz: Math.sin(a) * 1.6, c: k % 2 ? COL.pharaohGold : COL.path, size: 0.08, life: 0.5, g: -2 });
        }
      }
      if (t >= 1.0 && t < 1.8 && this.rng() < rdt * 30) {
        const a = this.rng() * TAU;
        this.fx.spawn({ x: p.x + Math.cos(a) * 1.05, y: gy + 0.1, z: p.z + Math.sin(a) * 1.05, vx: -Math.sin(a) * 1.1, vy: 1.2, vz: Math.cos(a) * 1.1, c: this.rng() < 0.5 ? COL.pharaohGold : COL.path, size: 0.075, life: 0.65, g: 0 });
      }
      if (impact) {
        for (let k = 0; k < 26; k++) {
          const a = (k / 26) * TAU, r = this.rng.range(0.15, 0.55);
          this.fx.spawn({ x: p.x + Math.cos(a) * r, y: gy + 0.2, z: p.z + Math.sin(a) * r, vy: this.rng.range(4.2, 6.8), c: k % 3 === 0 ? COL.flowerY : COL.pharaohGold, size: 0.11, life: 0.75, g: 0 });
        }
      }
    }
  }

  sync(sim: Sim, events: SimEvent[], dt: number) {
    const cleaned = new Set<number>();
    for (const e of events) this.onEvent(sim, e, cleaned);

    // 敵人
    const alive = new Set<number>();
    let gn = 0;
    let bossLightOn = false;
    for (const e of sim.enemies) {
      alive.add(e.id);
      let view = this.views.get(e.id);
      const p = toWorld(e.x, e.y, this.v);
      if (!view) { view = { c: this.acquire(e.type), x: p.x, z: p.z, type: e.type }; this.views.set(e.id, view); if (e.buff) view.c.root.scale.multiplyScalar(BUFF_SCALE); else if (!e.boss) view.c.root.scale.multiplyScalar(1 + WAVE_GROW * Math.max(0, sim.wave - 1)); }
      const c = view.c, dx = p.x - view.x, dz = p.z - view.z, sp = Math.hypot(dx, dz) / Math.max(dt, 1e-4);
      if (sp > 0.02) {
        const want = Math.atan2(dx, dz);
        let d = want - c.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
        c.root.rotation.y += d * (1 - Math.exp(-12 * dt));
      }
      c.speed = clamp(sp / 1.2, 0, 1.2);
      c.engaged = e.foe != null;
      c.hopPhase = e.hop;
      if (c.burrowed && !e.eth) c.squashV += 9;
      c.burrowed = e.eth;
      c.frenzy = e.type === 'angry' ? 1 - clamp(e.hp / e.maxHp, 0, 1) : 0;
      const groundY = this.terrain.bridgeHeightAt(p.x, p.z);
      let y = groundY + (e.dashState === 'dash' ? Math.abs(Math.sin(performance.now() / 60)) * 0.08 : 0);
      if (e.fly) { y += 1.5 + Math.sin(sim.time * 5 + e.id) * 0.12; c.shadow.position.y = (groundY + 0.03 - y) / c.root.scale.y; } // 飛在空中、地面留影
      else if (e.eth) y -= 0.46 * ACTOR_SCALE;                                            // 鑽進泥裡只露背脊
      else if (sim.d.enemies[e.type].hop && e.hop > 0.22 && e.hop < 0.62) y += Math.sin((e.hop - 0.22) / 0.4 * Math.PI) * 0.45; // 跳躍弧線
      if (e.eth && this.rng() < dt * 14) this.fx.spawn({ x: p.x + this.rng.range(-0.2, 0.2), y: groundY + 0.12, z: p.z + this.rng.range(-0.2, 0.2), vy: this.rng.range(0.6, 1.4), c: mixC(COL.mud, COL.mudL, this.rng()), size: 0.05, life: 0.6, bounce: true });
      c.root.position.set(p.x, y, p.z);
      if (this.night && gn < 160) {
        const gr = (sim.d.enemies[e.type].radius / PX) * 1.5 * ACTOR_SCALE;
        this.m4.makeScale(gr, 1, gr);
        this.m4.setPosition(p.x, groundY + 0.025, p.z);
        this.glowMesh.setMatrixAt(gn++, this.m4);
      }
      if (e.boss && this.night) {
        bossLightOn = true;
        this.bossLight.position.set(p.x, y + 1.4 * ACTOR_SCALE, p.z);
      }
      view.x = p.x; view.z = p.z;
      c.setDirt((LOOK[e.type]?.dirt ?? 1) * clamp(e.hp / e.maxHp, 0, 1));
      c.update(dt);
      if (e.slowTime > 0 && this.rng() < dt * 6) this.fx.spawn({ x: p.x + this.rng.range(-0.2, 0.2), y: 0.7, z: p.z + this.rng.range(-0.2, 0.2), vy: 0.4, c: COL.waterW, size: 0.04, life: 0.6, g: 0 });
      if (e.type === 'angry' && this.rng() < dt * (4 + c.frenzy * 14)) {
        this.fx.spawn({ x: p.x + this.rng.range(-0.12, 0.12), y: y + 0.95, z: p.z + this.rng.range(-0.12, 0.12), vy: 0.7, c: [1, 0.82, 0.78], size: 0.06, life: 0.55, g: 0 });
      }
      if (e.type === 'bomber' && this.rng() < dt * 4) {
        this.fx.spawn({ x: p.x + this.rng.range(-0.1, 0.1), y: y + 1.15, z: p.z + this.rng.range(-0.1, 0.1), vy: 0.5, c: COL.mudL, size: 0.05, life: 0.5, g: 0 });
      }
      if (e.type === 'drummer' && Math.sin(sim.time * 12) > 0.92 && this.rng() < 0.45) {
        const a = this.rng() * TAU;
        this.fx.spawn({ x: p.x + Math.cos(a) * 0.45, y: y + 0.9, z: p.z + Math.sin(a) * 0.45, vy: 0.65, c: this.rng() < 0.5 ? COL.drumY : COL.flowerP, size: 0.065, life: 0.7, g: 0 });
      }
      if (e.haste > 1 && e.type !== 'drummer' && this.rng() < dt * 2.5) {
        this.fx.spawn({ x: p.x + this.rng.range(-0.18, 0.18), y: y + 0.8, z: p.z + this.rng.range(-0.18, 0.18), vy: 0.5, c: COL.drumY, size: 0.045, life: 0.5, g: 0 });
      }
      if (e.type === 'onsen') {
        if (this.rng() < dt * 7) this.fx.spawn({ x: p.x + this.rng.range(-0.28, 0.28), y: y + 1.45, z: p.z + this.rng.range(-0.28, 0.28), vy: 1.1, c: COL.waterW, size: 0.09, life: 1.0, g: 0 });
        if (sim.time - e.lastHit > 1.5 && e.hp < e.maxHp && this.rng() < dt * 8) {
          this.fx.spawn({ x: p.x + this.rng.range(-0.2, 0.2), y: y + 1.15, z: p.z + this.rng.range(-0.2, 0.2), vy: 0.6, c: COL.waterL, size: 0.08, life: 0.9, g: 0 });
        }
      }
      if (e.boss) {
        this.bossRing.visible = e.dashState === 'warn';
        this.bossRing.scale.setScalar(ACTOR_SCALE);
        this.bossRing.position.set(p.x, 0.03, p.z);
        (this.bossRing.material as THREE.MeshBasicMaterial).opacity = 0.5 + Math.sin(performance.now() / 50) * 0.3;
        if (e.type === 'okapika') {
          c.bossState = e.dashState === 'warn' ? 'warn' : e.dashState === 'dash' ? 'dash' : 'idle';
          if (e.dashState === 'warn' && this.rng() < dt * 16) {
            this.fx.spawn({ x: p.x + this.rng.range(-0.35, 0.35), y: groundY + 0.15, z: p.z + this.rng.range(-0.35, 0.35), vy: 1.2, c: COL.mud, size: 0.07, life: 0.5, bounce: true });
          }
        } else if (e.type === 'frostking') {
          c.bossState = (e.skillT <= 1.1 || e.skillT > 9.3) ? 'cast' : 'idle';
        } else if (e.type === 'queen') {
          c.bossState = (e.skillT <= 0.9 || e.skillT > 7.4) ? 'cast' : 'idle';
        } else if (e.type === 'pharaoh') {
          c.bossState = (e.skillT <= 0.9 || e.skillT > 8.4) ? 'cast' : 'idle';
          if (c.bossState === 'cast' && this.rng() < dt * 20) {
            const a = this.rng() * TAU;
            this.fx.spawn({ x: p.x + Math.cos(a) * 0.9, y: groundY + 0.08, z: p.z + Math.sin(a) * 0.9, vy: 0.6, c: COL.pharaohGold, size: 0.07, life: 0.6, g: 0 });
          }
        }
        if (e.dashState === 'dash') {
          if (!this.dashing.has(e.id)) { this.dashing.add(e.id); audio.play('rush', clamp(p.x / 6, -0.8, 0.8), 0.95); }
        } else this.dashing.delete(e.id);
        if (e.type === 'okapika' && this.rng() < dt * 8) {
          this.fx.spawn({ x: p.x + this.rng.range(-0.4, 0.4), y: y + 0.9, z: p.z + this.rng.range(-0.4, 0.4), vy: -0.4, c: mixC(COL.mud, COL.mudD, this.rng()), size: 0.06, life: 0.55, g: -6 });
        }
        if (e.type === 'magma') {
          const hpRatio = clamp(e.hp / e.maxHp, 0, 1);
          const heat = 1 - hpRatio;
          c.setMagmaHeat(heat);
          if (hpRatio < 0.35 && !this.magmaEnraged.has(e.id)) {
            this.magmaEnraged.add(e.id);
            audio.play('rush', clamp(p.x / 6, -0.8, 0.8), 1);
            for (let k = 0; k < 24; k++) {
              const a = (k / 24) * TAU;
              this.fx.spawn({ x: p.x, y: y + 0.65, z: p.z, vx: Math.cos(a) * 2.2, vy: this.rng.range(1.0, 2.2), vz: Math.sin(a) * 2.2, c: k % 2 ? COL.magmaGlow : COL.pharaohGold, size: 0.08, life: 0.65, g: -3 });
            }
          }
          if (this.rng() < dt * (4 + 14 * heat)) {
            this.fx.spawn({ x: p.x + this.rng.range(-0.45, 0.45), y: y + 0.9, z: p.z + this.rng.range(-0.45, 0.45), vx: this.rng.range(-0.4, 0.4), vy: this.rng.range(1.2, 2.5), vz: this.rng.range(-0.4, 0.4), c: this.rng() < 0.5 ? COL.magmaGlow : COL.pharaohGold, size: 0.055, life: 0.55, g: -1 });
          }
        }
        if (e.dashState === 'stun' && this.rng() < dt * 10) {
          const a = this.rng() * TAU;
          this.fx.spawn({ x: p.x + Math.cos(a) * 0.4, y: 1.55, z: p.z + Math.sin(a) * 0.4, vx: -Math.sin(a) * 0.8, vz: Math.cos(a) * 0.8, c: COL.flowerY, size: 0.07, life: 0.5, g: 0 });
        }
      }
    }
    this.glowMesh.count = gn;
    if (this.night && gn > 0) this.glowMesh.instanceMatrix.needsUpdate = true;
    this.bossLight.intensity = bossLightOn ? 2.2 : 0;
    for (const [id, view] of this.views) {
      if (alive.has(id)) continue;
      this.views.delete(id);
      if (this.isBoss(view.c)) this.bossRing.visible = false;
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
      const base = this.isBoss(g.c) ? 1.75 * ACTOR_SCALE : g.c.root.scale.x;
      if (g.t > 1.2) g.c.root.scale.setScalar(Math.max(0, base * (1 - (g.t - 1.2) / 0.3 * 0.34)));
    }
    for (let i = this.ghosts.length - 1; i >= 0; i--) if (this.ghosts[i].t > 1.5) { this.release(this.ghosts[i].c); this.ghosts.splice(i, 1); }

    // 投射物：水滴／高壓水柱，高度從槍口高度往敵人身高下降
    let n = 0;
    const col = new THREE.Color();
    for (const pr of sim.projectiles) {
      const p = toWorld(pr.x, pr.y, this.v);
      let y: number, sc: number, c: RGB;
      if (pr.kind === 'lob') {
        // 水球：拋物線，高度依飛行進度
        const k = Math.min(1, pr.t / pr.T), d = Math.hypot(pr.tx - pr.x0, pr.ty - pr.y0) / PX;
        const top = this.towers.get(this.towerIdAt(sim, pr.x0, pr.y0))?.muzzleWorld(this.v2).y ?? 1;
        y = top + (0.4 - top) * k + Math.sin(k * Math.PI) * (1.2 + d * 0.25);
        sc = 0.15; c = (pr.id % 3 === 0 ? [0.93, 0.62, 0.86] : COL.waterL) as RGB;
        this.m4.makeScale(sc, sc * (0.9 + Math.sin(sim.time * 30 + pr.id) * 0.08), sc);
      } else {
        if (!this.projStart.has(pr.id)) this.projStart.set(pr.id, sim.time);
        const age = sim.time - this.projStart.get(pr.id)!;
        y = 0.5 + (1.25 - 0.5) * Math.exp(-age * 5);
        sc = 0.065; c = COL.waterL;
        this.m4.makeScale(sc, sc, sc * 1.4);
        this.m4.premultiply(new THREE.Matrix4().makeRotationY(Math.atan2(pr.vx, pr.vy)));
      }
      this.m4.setPosition(p.x, y, p.z);
      this.projMesh.setMatrixAt(n, this.m4);
      this.projMesh.setColorAt(n, col.setRGB(...c));
      n++;
      if (this.rng() < 0.5) this.fx.spawn({ x: p.x, y, z: p.z, c: COL.waterL, size: pr.kind === 'lob' ? 0.05 : 0.035, life: 0.25, g: -2 });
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
      tv.update(dt, this.fx);
      if (tv.landed > 0) audio.play('strike', 0, 0.35);
      if (t.boost > 0 && this.rng() < dt * 2.5) {
        this.fx.spawn({ x: tv.root.position.x + this.rng.range(-0.22, 0.22), y: tv.root.position.y + 1.15, z: tv.root.position.z + this.rng.range(-0.22, 0.22), vy: 0.55, c: COL.waterW, size: 0.06, life: 0.85, g: 0 });
      }
      const fz = this.frozen.get(t.id) ?? 0;
      if (fz > 0) {
        this.frozen.set(t.id, fz - dt);
        if (this.rng() < dt * 18) this.fx.spawn({ x: tv.root.position.x + this.rng.range(-0.35, 0.35), y: tv.root.position.y + this.rng.range(0.2, 1.1), z: tv.root.position.z + this.rng.range(-0.35, 0.35), vy: 0.25, c: [0.85, 0.95, 1], size: 0.05, life: 0.7, g: 0 });
      }
    }
    for (const [id, tv] of this.towers) {
      if (tAlive.has(id)) continue;
      this.towers.delete(id);
      // 地圖碎裂：塔黏在腳下那塊地上一起掉；平常賣塔：噗一聲消失
      if (sim.phase === 'crumble') this.terrain.adopt(tv.root);
      else { this.group.remove(tv.root); this.puff(tv.root.position.x, tv.root.position.z); }
    }

    // 搓澡勇士
    const mAlive = new Set<number>();
    for (const m of sim.soldiers) {
      mAlive.add(m.id);
      let v = this.men.get(m.id);
      const p = toWorld(m.x, m.y, this.v);
      if (!v) {
        v = this.menPool.pop() ?? (() => { const n = new Scrubber(this.seed++, 0.36); this.group.add(n.root); return n; })();
        v.root.visible = true; this.men.set(m.id, v);
        const tv = this.towers.get(m.towerId);
        if (tv) { const d = tv.door.clone(); tv.root.localToWorld(d); v.root.position.copy(d); }
        else v.root.position.set(p.x, 0, p.z);
      }
      const r = v.root, dx = p.x - r.position.x, dz = p.z - r.position.z, sp = Math.hypot(dx, dz) / Math.max(dt, 1e-4);
      let face: number | null = sp > 0.05 ? Math.atan2(dx, dz) : null;
      const tg = m.target != null ? sim.enemies.find(e => e.id === m.target) : null;
      if (tg && m.fighting) { const q = toWorld(tg.x, tg.y); face = Math.atan2(q.x - p.x, q.z - p.z); }
      if (face != null) { let d = face - r.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); r.rotation.y += d * (1 - Math.exp(-12 * dt)); }
      const parent = sim.towers.find(t => t.id === m.towerId);
      const sc = (parent && parent.type === 'bath' && parent.level === 2 && parent.branch === 1 ? 0.64 : 0.5) * ACTOR_SCALE;
      v.root.scale.setScalar(sc);
      r.position.set(p.x, this.terrain.bridgeHeightAt(p.x, p.z), p.z);
      v.setHp(m.hp / m.maxHp);
      v.speed = clamp(sp / 1.2, 0, 1.2);
      v.update(dt);
    }
    for (const [id, v] of this.men) {
      if (mAlive.has(id)) continue;
      this.men.delete(id); v.root.visible = false; v.atk = -1; this.menPool.push(v);
    }

    for (const c of this.coins) {
      if (!c.m.visible) continue;
      c.t += dt; c.m.position.y += dt * 1.1; c.m.rotation.y += dt * 7;
      c.m.scale.setScalar(clamp(1.1 - c.t * 0.9, 0, 1.1));
      if (c.t > 1.1) c.m.visible = false;
    }
    // 血條：受傷的卡皮與勇士才顯示；Boss 一直顯示、比較寬
    if (this.cam) {
      this.bars.begin(this.cam.quaternion);
      for (const e of sim.enemies) {
        if (e.id === this.introBossId) continue;
        const v = this.views.get(e.id); if (!v) continue;
        const f = clamp(e.hp / e.maxHp, 0, 1);
        if (!e.boss && f > 0.999) continue;
        const r = v.c.root, k = r.scale.x;
        this.bars.add(r.position.x, r.position.y + (e.boss ? 2.6 : 0.55 + k * 0.6), r.position.z, f, e.boss ? 1.6 : 0.56, e.boss ? HP_BOSS : HP_FOE);
      }
      for (const m of sim.soldiers) {
        if (m.hp >= m.maxHp) continue;
        const v = this.men.get(m.id); if (!v) continue;
        const r = v.root;
        this.bars.add(r.position.x, r.position.y + 0.8, r.position.z, clamp(m.hp / m.maxHp, 0, 1), 0.42, HP_MAN);
      }
      this.bars.end();
    }
    for (let i = this.puddles.length - 1; i >= 0; i--) {
      const pd = this.puddles[i];
      pd.t += dt;
      const mat = pd.m.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.52 * (1 - pd.t / pd.maxT);
      if (pd.t >= pd.maxT) { this.group.remove(pd.m); mat.dispose(); this.puddles.splice(i, 1); }
    }
    for (let i = this.chains.length - 1; i >= 0; i--) {
      const ch = this.chains[i];
      ch.t += dt;
      const mat = ch.line.material as THREE.LineBasicMaterial;
      mat.opacity = (1 - ch.t / ch.maxT) * (0.65 + 0.35 * Math.sin(ch.t * 95));
      if (ch.t >= ch.maxT) { this.group.remove(ch.line); ch.line.geometry.dispose(); mat.dispose(); this.chains.splice(i, 1); }
    }
    for (let i = this.towels.length - 1; i >= 0; i--) {
      const tw = this.towels[i];
      tw.t += dt; tw.vy -= 10 * dt;
      tw.m.position.x += tw.vx * dt; tw.m.position.y += tw.vy * dt; tw.m.position.z += tw.vz * dt;
      tw.m.rotation.x += dt * 9; tw.m.rotation.z += dt * 7;
      (tw.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - tw.t / 0.9);
      if (tw.t >= 0.9) { this.group.remove(tw.m); (tw.m.material as THREE.Material).dispose(); this.towels.splice(i, 1); }
    }
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }

  private towerIdAt(sim: Sim, x: number, y: number) {
    return sim.towers.find(t => t.x === x && t.y === y)?.id ?? -1;
  }
  private nearestMan(x: number, z: number, max = 0.6) {
    let best: Scrubber | null = null, bd = max;
    for (const v of this.men.values()) { const d = Math.hypot(v.root.position.x - x, v.root.position.z - z); if (d < bd) { bd = d; best = v; } }
    return best;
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
      audio.play(tower?.type === 'balloon' ? 'blast' : 'spray', pan, tower?.type === 'balloon' ? 0.7 : 1);
    } else if (e.t === 'lob') {
      const p0 = toWorld(e.x0, e.y0), p1 = toWorld(e.x1, e.y1);
      const angle = Math.atan2(e.y1 - e.y0, e.x1 - e.x0);
      this.towers.get(e.id)?.lob(angle, Math.hypot(p1.x - p0.x, p1.z - p0.z));
      audio.play('lob', clamp(p0.x / 6, -0.8, 0.8), 0.9);
    } else if (e.t === 'splash') {
      // 水球落地：一圈水花＋泥點＋貼地水漬淡出
      const p = toWorld(e.x, e.y), r = e.r / PX;
      audio.play('splash', clamp(p.x / 6, -0.8, 0.8), 0.95);
      this.shake = Math.min(0.5, this.shake + 0.12);
      const puddle = new THREE.Mesh(
        this.puddleGeo,
        new THREE.MeshBasicMaterial({ color: 0x7bc8ff, transparent: true, opacity: 0.52, depthWrite: false }),
      );
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set(p.x, this.terrain.heightAt(p.x, p.z) + 0.025, p.z);
      puddle.scale.setScalar(r * 0.85);
      this.group.add(puddle);
      this.puddles.push({ m: puddle, t: 0, maxT: 1.8 });
      for (let k = 0; k < 30; k++) { const a = (k / 30) * TAU + rng() * 0.2, v = r * rng.range(1.4, 2.4); this.fx.spawn({ x: p.x, y: 0.35, z: p.z, vx: Math.cos(a) * v, vy: rng.range(1.5, 3.2), vz: Math.sin(a) * v, c: k % 3 ? COL.waterL : COL.waterW, size: rng.range(0.04, 0.07), life: 0.55, g: -9 }); }
      for (let k = 0; k < 6; k++) this.fx.spawn({ x: p.x + rng.range(-r, r) * 0.6, y: 0.4, z: p.z + rng.range(-r, r) * 0.6, vx: rng.range(-1, 1), vy: rng.range(1, 2), vz: rng.range(-1, 1), c: mixC(COL.mud, COL.mudD, rng()), size: 0.06, life: 1, bounce: true });
    } else if (e.t === 'pulse') {
      // 灑水器：一圈往外擴散的水花（冰水分支帶冰藍雪花）
      const p = toWorld(e.x, e.y), r = e.r / PX, gy = this.terrain.heightAt(p.x, p.z) + 0.15;
      const tw = sim.towers.find(t => t.id === e.id);
      const ice = tw?.type === 'sprinkler' && tw.level === 2 && tw.branch === 1;
      this.towers.get(e.id)?.pulse();
      audio.play('sprinkle', clamp(p.x / 6, -0.8, 0.8), 0.5);
      for (let k = 0; k < 30; k++) { const a = (k / 30) * TAU; this.fx.spawn({ x: p.x + Math.cos(a) * 0.3, y: gy + 0.3, z: p.z + Math.sin(a) * 0.3, vx: Math.cos(a) * r * 2.2, vy: rng.range(0.6, 1.4), vz: Math.sin(a) * r * 2.2, c: ice ? (k % 2 ? COL.frostIce : COL.white) : (k % 2 ? COL.waterL : COL.waterW), size: 0.05, life: 0.42, g: -6 }); }
    } else if (e.t === 'beam') {
      // 高壓水柱：消防栓轉向目標並噴出一道直線水柱
      const tw = sim.towers.find(t => t.id === e.id);
      this.towers.get(e.id)?.fire(Math.atan2(e.y1 - e.y0, e.x1 - e.x0));
      const a = toWorld(e.x0, e.y0).setY(0.85), b = toWorld(e.x1, e.y1).setY(0.55);
      const pierce = tw?.type === 'hose' && tw.level === 2 && tw.branch === 0;
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: pierce ? 0xff7055 : 0x9ad8ff, transparent: true, opacity: 1 }));
      this.group.add(line); this.chains.push({ line, t: 0, maxT: 0.22 });
      const n = Math.ceil(a.distanceTo(b) * 6);
      for (let k = 0; k <= n; k++) { const t = k / n; this.fx.spawn({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, vy: rng.range(0, 0.6), c: pierce ? COL.saunaWarm : COL.waterW, size: 0.05, life: 0.25, g: -2 }); }
      audio.play('spray', clamp(a.x / 6, -0.8, 0.8), 0.9);
    } else if (e.t === 'income') {
      const p = toWorld(e.x, e.y);
      this.towers.get(e.id)?.pulse();
      this.onFloat(p.clone().setY(1.4), `+${e.amount}💧${e.heal ? ` +${e.heal}🍊` : ''}`, 'coin');
      for (let k = 0; k < 12; k++) this.fx.spawn({ x: p.x, y: 0.6, z: p.z, vx: rng.range(-0.6, 0.6), vy: rng.range(1.5, 2.6), vz: rng.range(-0.6, 0.6), c: COL.waterL, size: 0.06, life: 0.7, g: -6 });
    } else if (e.t === 'bossRoar') {
      const v = this.views.get(e.id);
      if (v) {
        v.c.hit();
        audio.play('rush', clamp(v.x / 6, -0.8, 0.8), 1);
        for (let k = 0; k < 20; k++) {
          const a = (k / 20) * TAU;
          this.fx.spawn({ x: v.x, y: 0.7, z: v.z, vx: Math.cos(a) * 2.0, vy: rng.range(0.9, 2.0), vz: Math.sin(a) * 2.0, c: k % 2 ? COL.magmaGlow : COL.pharaohGold, size: 0.075, life: 0.6, g: -2 });
        }
      }
    } else if (e.t === 'chain') {
      // 肥皂泡連鎖：會閃的泡泡光帶＋被打中的卡皮身上冒泡泡
      const tv = this.towers.get(e.id); tv?.pulse();
      const from = tv ? tv.muzzleWorld(this.v2).clone() : toWorld(e.pts[0][0], e.pts[0][1]).setY(1.5);
      audio.play('chain', clamp(from.x / 6, -0.8, 0.8), 0.85);
      const pts: THREE.Vector3[] = [from];
      let a = from;
      for (let j = 1; j < e.pts.length; j++) {
        const b = toWorld(e.pts[j][0], e.pts[j][1]).setY(0.65);
        const mid = a.clone().lerp(b, 0.5);
        mid.y += 0.28 + rng.range(-0.08, 0.12);
        mid.x += rng.range(-0.1, 0.1);
        mid.z += rng.range(-0.1, 0.1);
        pts.push(mid, b);
        for (let k = 0; k < 8; k++) {
          this.fx.spawn({
            x: b.x + rng.range(-0.2, 0.2), y: 0.55 + rng.range(0, 0.3), z: b.z + rng.range(-0.2, 0.2),
            vx: rng.range(-0.3, 0.3), vy: rng.range(0.7, 1.5), vz: rng.range(-0.3, 0.3),
            c: k % 2 ? [0.93, 0.62, 0.86] : COL.waterW, size: rng.range(0.045, 0.075), life: 0.75, g: 0.4,
          });
        }
        a = b;
      }
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0xf6b8ff, transparent: true, opacity: 0.95 }),
      );
      this.group.add(line);
      this.chains.push({ line, t: 0, maxT: 0.28 });
    } else if (e.t === 'soldierSpawn') {
      this.towers.get(e.towerId)?.pulse();
    } else if (e.t === 'strike') {
      const p = toWorld(e.x, e.y);
      if (e.byMan) { const m = this.nearestMan(p.x, p.z); m?.swing(); }
      else { const m = this.nearestMan(p.x, p.z); if (m) { m.flash = 1; m.hit(); } }
      audio.play('strike', clamp(p.x / 6, -0.8, 0.8), e.byMan ? 0.65 : 0.4);
      for (let k = 0; k < (e.byMan ? 5 : 3); k++) this.fx.spawn({ x: p.x, y: 0.55, z: p.z, vx: rng.range(-1.2, 1.2), vy: rng.range(0.8, 2), vz: rng.range(-1.2, 1.2), c: e.byMan ? COL.waterW : COL.mudL, size: 0.04, life: 0.35, g: -8 });
    } else if (e.t === 'soldierDie') {
      const p = toWorld(e.x, e.y);
      audio.play('soldierDie', clamp(p.x / 6, -0.8, 0.8), 0.75);
      this.onFloat(p.clone().setY(1.2), '勇士累倒了', 'hurt');
      const towel = new THREE.Mesh(
        this.towelGeo,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 }),
      );
      towel.position.set(p.x, this.terrain.heightAt(p.x, p.z) + 0.6, p.z);
      this.group.add(towel);
      this.towels.push({ m: towel, t: 0, vy: 3.4, vx: rng.range(-0.9, 0.9), vz: rng.range(-0.9, 0.9) });
      for (let k = 0; k < 12; k++) { const a = rng() * TAU; this.fx.spawn({ x: p.x, y: 0.4, z: p.z, vx: Math.cos(a) * 1.2, vy: rng.range(0.6, 1.8), vz: Math.sin(a) * 1.2, c: COL.white, size: 0.07, life: 0.7, g: -2, drag: 2 }); }
    } else if (e.t === 'treeHit') {
      const tr = this.terrain.tree.position;
      if (e.blocked) { this.onFloat(new THREE.Vector3(tr.x, 2, tr.z), '泡泡擋下！', 'info'); audio.play('splash', 0, 0.7); return; }
      this.terrain.treeShake = 1; this.shake = 0.6;
      audio.play('hurt', 0);
      this.onFloat(new THREE.Vector3(tr.x, 2, tr.z), `-${e.dmg}🍊`, 'hurt');
      for (let k = 0; k < 8; k++) this.fx.spawn({ x: tr.x + rng.range(-0.4, 0.4), y: 1.3, z: tr.z + rng.range(-0.4, 0.4), vx: rng.range(-1, 1), vy: rng.range(0, 1), vz: rng.range(-1, 1), c: k < 2 ? COL.orange : COL.leafL, size: k < 2 ? 0.09 : 0.06, life: 1.2, bounce: true });
    } else if (e.t === 'dashWarn') {
      audio.play('warn', 0);
    } else if (e.t === 'stun') {
      { const v = this.views.get(e.id); if (v) this.onFloat(v.c.root.position.clone().setY(2), '擊退！暈眩！', 'info'); }
    } else if (e.t === 'newFoe') {
      const d = sim.d.enemies[e.type];
      if (e.type !== 'clean') this.onNotice(`新怪物：${d.name}・${d.tip}`);
    } else if (e.t === 'explode') {
      const p = toWorld(e.x, e.y), r = e.r / PX;
      audio.play('explode', clamp(p.x / 6, -0.8, 0.8), 0.9);
      this.shake = Math.min(0.8, this.shake + 0.3);
      for (let k = 0; k < 28; k++) { const a = (k / 28) * TAU; this.fx.spawn({ x: p.x, y: 0.4, z: p.z, vx: Math.cos(a) * r * 2.3, vy: rng.range(1.6, 3.2), vz: Math.sin(a) * r * 2.3, c: mixC(COL.mud, COL.mudD, rng()), size: rng.range(0.06, 0.11), life: 0.95, bounce: true }); }
    } else if (e.t === 'stomp') {
      // 雪原巨卡皮跺地：冰霜衝擊波＋地面冰裂紋擴散＋被凍住的塔冒寒氣
      const p = toWorld(e.x, e.y), r = e.r / PX;
      const gy = this.terrain.heightAt(p.x, p.z) + 0.03;
      this.shake = Math.min(1, this.shake + 0.5);
      audio.play('stomp', clamp(p.x / 6, -0.8, 0.8), 1);
      for (let k = 0; k < 48; k++) { const a = (k / 48) * TAU; this.fx.spawn({ x: p.x, y: gy + 0.2, z: p.z, vx: Math.cos(a) * r * 2.4, vy: rng.range(0.3, 1), vz: Math.sin(a) * r * 2.4, c: k % 2 ? COL.frostIce : COL.white, size: rng.range(0.05, 0.09), life: 0.5, g: -1, drag: 2.2 }); }
      for (let j = 0; j < 7; j++) {
        const a = (j / 7) * TAU + rng.range(-0.2, 0.2);
        const pts: THREE.Vector3[] = [new THREE.Vector3(p.x, gy, p.z)];
        for (let s = 1; s <= 4; s++) {
          const d = (s / 4) * r * 1.05, jx = rng.range(-0.22, 0.22), jz = rng.range(-0.22, 0.22);
          pts.push(new THREE.Vector3(p.x + Math.cos(a) * d + jx, gy, p.z + Math.sin(a) * d + jz));
        }
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xbaf0ff, transparent: true, opacity: 0.95 }));
        this.group.add(line);
        this.chains.push({ line, t: 0, maxT: 0.85 });
      }
      this.onFloat(p.clone().setY(2.2), '跺地！塔被凍住', 'info');
      for (const id of e.towers) this.frozen.set(id, 1.8);
    } else if (e.t === 'summon') {
      const p = toWorld(e.x, e.y);
      const gy = this.terrain.heightAt(p.x, p.z);
      audio.play('summon', clamp(p.x / 6, -0.8, 0.8), 0.95);
      if (e.type === 'pup') {
        // 卡皮女王召喚：小卡皮從背上躍下
        for (let k = 0; k < 18; k++) {
          const a = (k / 18) * TAU + rng.range(-0.2, 0.2);
          this.fx.spawn({ x: p.x, y: gy + 1.5, z: p.z, vx: Math.cos(a) * rng.range(1.0, 2.2), vy: rng.range(1.8, 3.0), vz: Math.sin(a) * rng.range(1.0, 2.2), c: k % 3 === 0 ? COL.queenPink : COL.furL, size: 0.075, life: 0.7, g: -8 });
        }
      } else if (e.type === 'digger') {
        // 沙丘法老召喚：地面金沙漩渦
        for (let k = 0; k < 28; k++) {
          const a = (k / 28) * TAU, rad = rng.range(0.4, 1.5);
          this.fx.spawn({ x: p.x + Math.cos(a) * rad, y: gy + 0.15, z: p.z + Math.sin(a) * rad, vx: -Math.sin(a) * 2.4, vy: rng.range(0.8, 1.8), vz: Math.cos(a) * 2.4, c: k % 3 === 0 ? COL.pharaohGold : COL.path, size: 0.08, life: 0.8, g: -2 });
        }
      } else {
        for (let k = 0; k < 14; k++) this.fx.spawn({ x: p.x + rng.range(-0.4, 0.4), y: gy + 0.3, z: p.z + rng.range(-0.4, 0.4), vx: rng.range(-0.6, 0.6), vy: rng.range(0.8, 1.8), vz: rng.range(-0.6, 0.6), c: mixC(COL.mud, COL.mudL, rng()), size: 0.07, life: 0.8, bounce: true });
      }
    } else if (e.t === 'split') {
      const p = toWorld(e.x, e.y);
      audio.play('split', clamp(p.x / 6, -0.8, 0.8), 0.85);
      this.onFloat(p.clone().setY(1.3), '小卡皮跳出來了！', 'info');
      for (let k = 0; k < 14; k++) { const a = (k / 14) * TAU; this.fx.spawn({ x: p.x, y: 0.5, z: p.z, vx: Math.cos(a) * 1.4, vy: rng.range(1.5, 2.6), vz: Math.sin(a) * 1.4, c: k % 2 ? COL.furL : COL.white, size: 0.06, life: 0.65, g: -5 }); }
    } else if (e.t === 'levelClear') {
      audio.play('card', 0);
    } else if (e.t === 'waveEnd') {
      audio.play('coin', 0);
    } else if (e.t === 'phase') {
      if (e.phase === 'wave') audio.play('wave', 0);
    }
  }
}
