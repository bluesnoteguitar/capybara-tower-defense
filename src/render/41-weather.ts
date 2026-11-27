// 41 天氣：GPU 粒子（移植自 Cinderwatch 41-weather.js，MIT）。
// 2600 顆四邊形，分 A、B 兩層各自設定速度、搖擺、大小、顏色、透明度；粒子在鏡頭周圍的方塊裡循環。
// 每個地區輪替數種天氣，每 35–60 秒漸變切換；下雨時日光變暗、天色變灰。
import * as THREE from 'three';
import { damp, makeRng } from './00-util';

export interface WeatherDef {
  name: string;
  /** 兩層粒子的數量比例（0–1） */ n: [number, number];
  velA: number[]; velB: number[]; swayA: number[]; swayB: number[]; sizeA: number[]; sizeB: number[];
  /** rgb＋受光比例（a=0 時自發光，例如亮片） */ colA: number[]; colB: number[];
  /** 透明度、閃爍頻率、沿速度拉長程度 */ alA: number[]; alB: number[];
  yA: number[]; yB: number[];
  /** 0＝晴、1＝大雨：影響日光、天色 */ gloom: number;
}

export const WEATHERS: Record<string, WeatherDef> = {
  // 晴天：飄浮的蒲公英絨毛＋閃亮的花粉
  pollen: { name: '晴天', n: [0.05, 0.035], velA: [0.25, 0.05, 0.12], swayA: [0.7, 0.45], sizeA: [0.035, 0.06], colA: [1, 1, 0.95, 1], alA: [0.75, 0, 0], yA: [0.2, 4],
    velB: [0.15, 0.08, 0.1], swayB: [0.9, 0.6], sizeB: [0.025, 0.04], colB: [1.4, 1.3, 0.6, 0], alB: [0.9, 1.6, 0], yB: [0.2, 2.5], gloom: 0 },
  // 毛毛雨：細雨絲＋薄霧
  drizzle: { name: '毛毛雨', n: [0.32, 0.05], velA: [0.4, -6, 0.25], swayA: [0.05, 1], sizeA: [0.012, 0.02], colA: [0.85, 0.92, 1, 1], alA: [0.45, 0, 0.35], yA: [-0.5, 10],
    velB: [0.3, -0.1, 0.2], swayB: [0.6, 0.3], sizeB: [0.25, 0.45], colB: [0.95, 0.97, 1, 1], alB: [0.06, 0, 0], yB: [0, 2.5], gloom: 0.45 },
  // 大雨：密集斜雨
  rain: { name: '大雨', n: [0.72, 0.08], velA: [1.2, -11, 0.6], swayA: [0.04, 1], sizeA: [0.013, 0.022], colA: [0.8, 0.88, 1, 1], alA: [0.6, 0, 0.45], yA: [-0.5, 12],
    velB: [0.4, -0.15, 0.3], swayB: [0.6, 0.3], sizeB: [0.3, 0.55], colB: [0.9, 0.94, 1, 1], alB: [0.07, 0, 0], yB: [0, 3], gloom: 0.8 },
  // 暴風雨：更斜更快的雨＋被風吹的葉子
  storm: { name: '暴風雨', n: [0.85, 0.06], velA: [4.2, -12, 2], swayA: [0.04, 1], sizeA: [0.014, 0.024], colA: [0.78, 0.85, 1, 1], alA: [0.65, 0, 0.5], yA: [-0.5, 12],
    velB: [3.6, -0.6, 1.6], swayB: [0.8, 2.2], sizeB: [0.04, 0.07], colB: [0.5, 0.7, 0.3, 1], alB: [0.95, 0, 0.1], yB: [0, 5], gloom: 1 },
  // ── 五張戰場的天氣（參考 Cinderwatch 29-biome 的 wx） ──
  // 灰燼山道：緩緩飄落的灰燼＋往上飄的火星（自發光）
  ashfall: { name: '落灰', n: [0.22, 0.05], velA: [0.3, -0.5, 0.15], swayA: [0.4, 0.6], sizeA: [0.03, 0.06], colA: [0.62, 0.6, 0.6, 1], alA: [0.7, 0, 0], yA: [-0.5, 9],
    velB: [0.15, 0.55, 0.1], swayB: [0.35, 1.2], sizeB: [0.02, 0.035], colB: [2.2, 0.9, 0.25, 0], alB: [0.95, 2.2, 0.2], yB: [0, 4], gloom: 0.15 },
  embers: { name: '餘燼', n: [0.05, 0.16], velA: [0.3, -0.4, 0.15], swayA: [0.4, 0.6], sizeA: [0.03, 0.05], colA: [0.55, 0.52, 0.52, 1], alA: [0.6, 0, 0], yA: [-0.5, 9],
    velB: [0.25, 0.9, 0.12], swayB: [0.45, 1.6], sizeB: [0.022, 0.04], colB: [2.6, 1.0, 0.25, 0], alB: [1, 2.6, 0.3], yB: [0, 5], gloom: 0.05 },
  // 霜落雪原：雪花、暴風雪
  snow: { name: '降雪', n: [0.55, 0.1], velA: [0.45, -1.3, 0.25], swayA: [0.28, 1.1], sizeA: [0.045, 0.085], colA: [1, 1.04, 1.12, 1], alA: [0.95, 0, 0.1], yA: [-1, 12],
    velB: [0.2, -0.05, 0.12], swayB: [0.6, 0.35], sizeB: [0.3, 0.5], colB: [0.9, 0.95, 1.05, 1], alB: [0.05, 0, 0], yB: [0, 2.2], gloom: 0.3 },
  blizzard: { name: '暴風雪', n: [0.82, 0.12], velA: [3.4, -1.6, 1.6], swayA: [0.5, 1.6], sizeA: [0.035, 0.07], colA: [0.95, 1, 1.1, 1], alA: [0.85, 0, 0.5], yA: [-1, 10],
    velB: [2.4, -0.2, 1.2], swayB: [0.6, 0.5], sizeB: [0.35, 0.6], colB: [0.9, 0.95, 1.05, 1], alB: [0.08, 0, 0], yB: [0, 2.5], gloom: 0.7 },
  // 沼澤：貼地濃霧＋螢火蟲（自發光、會閃）
  fog: { name: '濃霧', n: [0.22, 0.05], velA: [0.18, 0.01, 0.1], swayA: [0.5, 0.25], sizeA: [0.45, 0.8], colA: [0.7, 0.85, 0.75, 1], alA: [0.07, 0, 0], yA: [0, 1.6],
    velB: [0.1, 0.04, 0.08], swayB: [1.3, 0.45], sizeB: [0.03, 0.05], colB: [1.3, 2.0, 0.4, 0], alB: [1, 1.4, 0], yB: [0.3, 3], gloom: 0.35 },
  fireflies: { name: '螢火', n: [0.03, 0.08], velA: [0.1, 0.02, 0.05], swayA: [0.5, 0.25], sizeA: [0.4, 0.7], colA: [0.7, 0.85, 0.75, 1], alA: [0.05, 0, 0], yA: [0, 1.4],
    velB: [0.12, 0.05, 0.1], swayB: [1.4, 0.5], sizeB: [0.03, 0.055], colB: [1.4, 2.2, 0.45, 0], alB: [1, 1.2, 0], yB: [0.3, 3.4], gloom: 0.1 },
  // 熔岩傷痕：大量往上竄的火星、灰雨
  lavaburst: { name: '火星四濺', n: [0.08, 0.3], velA: [0.2, -0.6, 0.1], swayA: [0.3, 0.5], sizeA: [0.035, 0.06], colA: [0.35, 0.3, 0.3, 1], alA: [0.8, 0, 0], yA: [-0.5, 9],
    velB: [0.35, 1.5, 0.2], swayB: [0.5, 2], sizeB: [0.02, 0.045], colB: [3, 0.9, 0.2, 0], alB: [1, 3, 0.4], yB: [-0.2, 6], gloom: 0.1 },
  ashrain: { name: '灰雨', n: [0.6, 0.08], velA: [0.8, -3.2, 0.4], swayA: [0.1, 1], sizeA: [0.02, 0.035], colA: [0.4, 0.37, 0.36, 1], alA: [0.7, 0, 0.3], yA: [-0.5, 11],
    velB: [0.3, 1, 0.2], swayB: [0.4, 1.6], sizeB: [0.02, 0.04], colB: [2.6, 0.8, 0.2, 0], alB: [1, 2.6, 0.3], yB: [0, 5], gloom: 0.45 },
  // 黃昏沙漠：夕照下的浮塵、沙暴
  dust: { name: '浮塵', n: [0.1, 0.06], velA: [0.6, 0.02, 0.3], swayA: [0.6, 0.4], sizeA: [0.025, 0.045], colA: [1.6, 1.15, 0.7, 0], alA: [0.55, 0.6, 0], yA: [0, 4],
    velB: [0.4, 0, 0.2], swayB: [0.5, 0.3], sizeB: [0.35, 0.6], colB: [0.95, 0.75, 0.5, 1], alB: [0.05, 0, 0], yB: [0, 1.8], gloom: 0 },
  sandstorm: { name: '沙暴', n: [0.75, 0.16], velA: [4.2, -0.3, 2], swayA: [0.3, 1.6], sizeA: [0.025, 0.05], colA: [0.95, 0.72, 0.45, 1], alA: [0.8, 0, 0.7], yA: [-0.5, 5],
    velB: [3, 0, 1.5], swayB: [0.6, 0.6], sizeB: [0.4, 0.7], colB: [0.9, 0.7, 0.45, 1], alB: [0.1, 0, 0], yB: [0, 2.5], gloom: 0.6 },
  // 起風：落葉翻飛
  leaves: { name: '起風', n: [0.06, 0.02], velA: [2.2, -0.45, 1], swayA: [0.7, 1.8], sizeA: [0.04, 0.07], colA: [0.72, 0.62, 0.25, 1], alA: [0.95, 0, 0.1], yA: [0, 5],
    velB: [2.6, -0.3, 1.2], swayB: [0.5, 1.5], sizeB: [0.035, 0.06], colB: [0.55, 0.72, 0.3, 1], alB: [0.95, 0, 0.1], yB: [0, 4], gloom: 0.15 },
};

const VERT = /* glsl */ `
attribute vec4 iSeed; varying vec4 vCol; varying vec2 vUv; varying float vAdd;
uniform float uTime; uniform float uFade; uniform vec2 uN; uniform vec3 uCenter; uniform float uBox; uniform float uLight;
uniform vec3 uVelA; uniform vec3 uVelB; uniform vec2 uSwayA; uniform vec2 uSwayB; uniform vec2 uSizeA; uniform vec2 uSizeB;
uniform vec4 uColA; uniform vec4 uColB; uniform vec3 uAlA; uniform vec3 uAlB; uniform vec2 uYA; uniform vec2 uYB;
void main(){
  float isB = step(iSeed.w, uN.y), show = step(iSeed.w, uN.x + uN.y);
  vec3 vel = mix(uVelA, uVelB, isB), al = mix(uAlA, uAlB, isB); vec2 sway = mix(uSwayA, uSwayB, isB), sz = mix(uSizeA, uSizeB, isB), yr = mix(uYA, uYB, isB); vec4 cp = mix(uColA, uColB, isB);
  float r1 = fract(iSeed.w * 91.7 + iSeed.x * 3.1), r2 = fract(iSeed.w * 357.3 + iSeed.z * 5.7), span = max(yr.y - yr.x, 0.01);
  vec3 p = vec3(iSeed.x * uBox, iSeed.y * span, iSeed.z * uBox) + vel * uTime * (0.65 + 0.7 * r1);
  p.x += sin(uTime * sway.y * (0.6 + r2) + iSeed.y * 40.0) * sway.x; p.z += cos(uTime * sway.y * (0.5 + r1) + iSeed.x * 40.0) * sway.x; p.y += sin(uTime * sway.y * 0.7 + r1 * 30.0) * sway.x * 0.3;
  // 粒子在鏡頭焦點周圍的方塊裡循環
  p.x = mod(p.x - uCenter.x + uBox * 0.5, uBox) - uBox * 0.5 + uCenter.x;
  p.z = mod(p.z - uCenter.z + uBox * 0.5, uBox) - uBox * 0.5 + uCenter.z;
  p.y = mod(p.y, span) + yr.x;
  float size = mix(sz.x, sz.y, r2);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vec3 vv = (viewMatrix * vec4(vel, 0.0)).xyz; float vl = length(vv.xy); vec2 dir = vl > 0.0001 ? vv.xy / vl : vec2(0.0, 1.0);
  mv.xy += position.x * vec2(-dir.y, dir.x) * size + position.y * dir * size * (1.0 + al.z * vl);
  gl_Position = show > 0.5 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
  float tw = al.y > 0.0 ? pow(max(0.0, sin(uTime * al.y * (0.5 + r1) + r2 * 60.0)), 4.0) : 1.0;
  vec2 dc = abs(p.xz - uCenter.xz);
  float ef = smoothstep(uBox * 0.5, uBox * 0.38, max(dc.x, dc.y)) * smoothstep(yr.x, yr.x + 0.5, p.y) * smoothstep(yr.y, yr.y - 1.2, p.y);
  vCol = vec4(cp.rgb * mix(1.0, uLight, cp.a), al.x * tw * ef * uFade); vAdd = 1.0 - cp.a; vUv = position.xy;
}`;
const FRAG = /* glsl */ `precision highp float; varying vec4 vCol; varying vec2 vUv; varying float vAdd;
void main(){ float a = smoothstep(1.0, 0.25, length(vUv)) * vCol.a; gl_FragColor = vec4(vCol.rgb * a, a * (1.0 - vAdd)); }`;

export class Weather {
  mesh: THREE.Mesh;
  private u: Record<string, THREE.IUniform>;
  private cur: WeatherDef = WEATHERS.pollen;
  private next: WeatherDef | null = null;
  private fade = 1;
  private timer = 40;
  private idx = 0;
  private list: string[] = ['pollen'];
  private rng = makeRng(77);
  /** 目前的陰暗程度（給燈光與天色用，會平滑過渡） */
  gloom = 0;
  onChange: (name: string) => void = () => {};

  constructor(scene: THREE.Scene) {
    const N = 2600, g = new THREE.InstancedBufferGeometry(), rng = makeRng(4242), seed = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) { seed[i * 4] = rng(); seed[i * 4 + 1] = rng(); seed[i * 4 + 2] = rng(); seed[i * 4 + 3] = (i + 0.5) / N; }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('iSeed', new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = N;
    const v2 = () => ({ value: new THREE.Vector2() }), v3 = () => ({ value: new THREE.Vector3() }), v4 = () => ({ value: new THREE.Vector4() });
    this.u = {
      uTime: { value: 0 }, uFade: { value: 1 }, uN: v2(), uCenter: v3(), uBox: { value: 22 }, uLight: { value: 1 },
      uVelA: v3(), uVelB: v3(), uSwayA: v2(), uSwayB: v2(), uSizeA: v2(), uSizeB: v2(), uColA: v4(), uColB: v4(), uAlA: v3(), uAlB: v3(), uYA: v2(), uYB: v2(),
    };
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
    scene.add(this.mesh);
    this.apply(this.cur);
  }

  private apply(w: WeatherDef) {
    const u = this.u as any;
    u.uN.value.fromArray(w.n); u.uVelA.value.fromArray(w.velA); u.uVelB.value.fromArray(w.velB);
    u.uSwayA.value.fromArray(w.swayA); u.uSwayB.value.fromArray(w.swayB); u.uSizeA.value.fromArray(w.sizeA); u.uSizeB.value.fromArray(w.sizeB);
    u.uColA.value.fromArray(w.colA); u.uColB.value.fromArray(w.colB); u.uAlA.value.fromArray(w.alA); u.uAlB.value.fromArray(w.alB);
    u.uYA.value.fromArray(w.yA); u.uYB.value.fromArray(w.yB);
  }

  /** 換地區：設定這個地區會輪替的天氣，並立刻漸變到第一種 */
  setBiome(list: string[]) { this.list = list; this.idx = 0; this.go(list[0]); this.timer = 35 + this.rng() * 25; }
  go(name: string) { const w = WEATHERS[name]; if (!w || w === this.cur) return; this.next = w; }
  get current() { return this.cur.name; }

  update(dt: number, time: number, center: THREE.Vector3) {
    this.timer -= dt;
    if (this.timer <= 0 && this.list.length > 1) {
      this.idx = (this.idx + 1) % this.list.length;
      this.go(this.list[this.idx]);
      this.timer = 35 + this.rng() * 25;
    }
    // 漸變：先淡出舊天氣，換參數，再淡入
    if (this.next) { this.fade = Math.max(0, this.fade - dt / 1.6); if (this.fade <= 0) { this.cur = this.next; this.next = null; this.apply(this.cur); this.onChange(this.cur.name); } }
    else this.fade = Math.min(1, this.fade + dt / 2.2);
    this.gloom = damp(this.gloom, (this.next ?? this.cur).gloom, 0.6, dt);
    const u = this.u as any;
    u.uTime.value = time; u.uFade.value = this.fade; u.uCenter.value.copy(center);
    u.uLight.value = 1 - this.gloom * 0.35;
  }
}
