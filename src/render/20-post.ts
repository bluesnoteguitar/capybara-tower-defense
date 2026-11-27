// 20 後製：低解析度渲染＋移軸模糊＋調色＋Bayer 抖色，最後最近鄰放大
// 概念參考 Cinderwatch 20-post.js（MIT）；色調改成明亮白天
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
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, uGrade.x);
    c = (c - 0.5) * uGrade.y + 0.5;
    vec2 q = vUv - 0.5; float vig = 1.0 - dot(q, q) * uGrade.z;
    c *= vig;
    c += vec3(0.012, 0.010, 0.0);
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
  scale = 0.5;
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
        uGrade: { value: new THREE.Vector3(1.12, 1.04, 0.55) },
        uLevels: { value: 40 }, uOn: { value: 1 },
      },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.qScene.add(this.quad);
  }

  /** 正交攝影機的景深：focus＝攝影機到焦點的距離（世界單位） */
  setDof(cam: THREE.OrthographicCamera, focus: number, strength: number) {
    const range = cam.far - cam.near, u = this.mat.uniforms;
    u.uMode.value = 1;
    u.uDof.value.set((focus - cam.near) / range, 1.2 / range, 6.0 / range, strength);
    u.uNear.value.set(1.6 / range, 5.0 / range);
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
    else if (this.frameAvg < 18.6) this.scale = Math.min(0.62, this.scale + 0.04);
    if (before !== this.scale) this.resize(w, h);
  }
}
