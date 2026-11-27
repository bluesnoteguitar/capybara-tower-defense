// 20 後製：低解析度渲染＋移軸模糊＋調色＋Bayer 抖色，最後最近鄰放大
// 概念參考 Cinderwatch 20-post.js（MIT）：火光下的夜戰色調、暗角、底片顆粒
import * as THREE from 'three';

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform float uMode;     // 0＝移軸（依畫面高度），1＝景深（依深度緩衝，正交攝影機）
uniform vec4 uDof;       // 焦點深度、遠處開始模糊的距離、遠處模糊過渡、最大模糊（像素）
uniform vec2 uNear;      // 近處開始模糊的距離、近處過渡
uniform vec2 uPx;        // 1/解析度
uniform vec4 uTilt;      // 焦點 y、清晰帶半寬、過渡寬、最大模糊（像素）
uniform vec3 uGrade;     // 飽和度、對比、暗角
uniform float uLevels;   // 抖色量化階數
uniform float uOn;
uniform vec3 uShadow;    // 暗部色偏（冷藍）
uniform vec3 uHigh;      // 亮部色偏（暖火光）
uniform vec2 uGrain;     // 顆粒強度、每幀亂數
uniform float uExpo;     // 曝光
float bayer2(vec2 a){ a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float bayer4(vec2 a){ return bayer2(0.5 * a) * 0.25 + bayer2(a); }
float bayer8(vec2 a){ return bayer4(0.5 * a) * 0.25 + bayer2(a); }
void main(){
  vec3 c = texture2D(tColor, vUv).rgb;
  if (uOn > 0.5) {
    float b;
    if (uMode > 0.5) {
      // 景深：跟焦點的深度差越大越模糊（遠處強、近處弱），參考 Cinderwatch 20-post 的 cocAt
      float z = texture2D(tDepth, vUv).x - uDof.x;
      b = z > 0.0 ? smoothstep(uDof.y, uDof.y + uDof.z, z) * uDof.w : smoothstep(uNear.x, uNear.x + uNear.y, -z) * uDof.w * 0.55;
    } else {
      float d = abs(vUv.y - uTilt.x);
      b = smoothstep(uTilt.y, uTilt.y + uTilt.z, d) * uTilt.w;
    }
    if (b > 0.05) {
      vec3 acc = c; float tot = 1.0;
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.785398 + bayer4(gl_FragCoord.xy) * 0.6;
        vec2 o = vec2(cos(a), sin(a)) * uPx * b;
        acc += texture2D(tColor, vUv + o).rgb + texture2D(tColor, vUv + o * 0.5).rgb; tot += 2.0;
      }
      c = acc / tot;
    }
    c *= uExpo;
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, uGrade.x);
    c = (c - 0.5) * uGrade.y + 0.5;
    // 分離色調：暗部偏冷、亮部偏暖（火光下的奇幻感）
    c += uShadow * (1.0 - smoothstep(0.0, 0.42, l)) + uHigh * smoothstep(0.38, 0.95, l);
    // 暗角：四周壓暗，像微縮模型的展示燈只打在中間
    vec2 q = (vUv - 0.5) * vec2(1.0, 0.86);
    float vig = smoothstep(0.82, 0.22, length(q) * 1.3);
    c *= mix(1.0 - uGrade.z, 1.0, vig);
    // 底片顆粒：暗部比較明顯
    float g = fract(sin(dot(floor(gl_FragCoord.xy) + uGrain.y, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    c += g * uGrain.x * (1.2 - l);
    float t = bayer8(gl_FragCoord.xy) - 0.5;
    c = floor(c * uLevels + t + 0.5) / uLevels;
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

export class Post {
  rt: THREE.WebGLRenderTarget;
  private quad: THREE.Mesh;
  private qScene = new THREE.Scene();
  private qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  mat: THREE.ShaderMaterial;
  /** 渲染比例（0.4–1）：越小越像素、越省效能 */
  scale = 0.42;
  enabled = true;
  private frameAvg = 16.7;
  private sinceAdjust = 0;

  constructor(private renderer: THREE.WebGLRenderer) {
    this.rt = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, samples: 0 });
    this.rt.depthTexture = new THREE.DepthTexture(4, 4);
    this.rt.depthTexture.type = THREE.UnsignedIntType;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
      uniforms: {
        tColor: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture }, uMode: { value: 0 },
        uDof: { value: new THREE.Vector4(0.5, 0.02, 0.08, 3) }, uNear: { value: new THREE.Vector2(0.03, 0.08) },
        uPx: { value: new THREE.Vector2() },
        uTilt: { value: new THREE.Vector4(0.5, 0.2, 0.22, 3.2) },
        uGrade: { value: new THREE.Vector3(1.05, 1.08, 0.72) },
        uLevels: { value: 26 }, uOn: { value: 1 },
        uShadow: { value: new THREE.Vector3(-0.01, 0.0, 0.035) }, uHigh: { value: new THREE.Vector3(0.05, 0.02, -0.03) },
        uGrain: { value: new THREE.Vector2(0.055, 0) }, uExpo: { value: 1 },
      },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.qScene.add(this.quad);
  }

  /** 正交攝影機的景深：focus＝攝影機到焦點的距離（世界單位） */
  setDof(cam: THREE.OrthographicCamera, focus: number, strength: number) {
    const range = cam.far - cam.near, u = this.mat.uniforms;
    u.uMode.value = 1;
    u.uDof.value.set((focus - cam.near) / range, 0.7 / range, 4.5 / range, strength);
    u.uNear.value.set(1.0 / range, 4.0 / range);
  }

  resize(w: number, h: number) {
    const s = this.enabled ? this.scale : 1;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rw = Math.max(64, Math.round(w * dpr * s)), rh = Math.max(64, Math.round(h * dpr * s));
    this.rt.setSize(rw, rh);
    this.mat.uniforms.uPx.value.set(1 / rw, 1 / rh);
  }

  render(scene: THREE.Scene, cam: THREE.Camera) {
    this.mat.uniforms.uOn.value = this.enabled ? 1 : 0;
    this.mat.uniforms.uGrain.value.y = (this.mat.uniforms.uGrain.value.y + 17.13) % 1000; // 顆粒每幀變化
    this.renderer.setRenderTarget(this.rt);
    this.renderer.render(scene, cam);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.qScene, this.qCam);
  }

  /** 自動調解析度（Cinderwatch 90-main 的做法）：平均影格 >22.5ms 降、<18.6ms 升 */
  adapt(dtMs: number, w: number, h: number) {
    this.frameAvg += (dtMs - this.frameAvg) * 0.1;
    this.sinceAdjust += dtMs;
    if (this.sinceAdjust < 2000) return;
    this.sinceAdjust = 0;
    const before = this.scale;
    if (this.frameAvg > 22.5) this.scale = Math.max(0.35, this.scale - 0.08);
    else if (this.frameAvg < 18.6) this.scale = Math.min(0.5, this.scale + 0.04); // 上限壓低：保留像素感
    if (before !== this.scale) this.resize(w, h);
  }
}
