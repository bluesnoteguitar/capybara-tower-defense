// 10 繪圖：把方塊／球／圓柱「拼湯」成一個低多邊形幾何（概念參考 Cinderwatch 10-gfx.js 的 Soup，MIT）
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RGB, makeRng, clamp } from './00-util';

export interface PartOpts {
  /** 旋轉（弧度，XYZ） */ r?: [number, number, number];
  /** 縮放 */ s?: [number, number, number];
  /** 每個面顏色隨機抖動幅度，做出手作微縮模型感 */ jit?: number;
}

const jitRng = makeRng(7);

export class Soup {
  private parts: THREE.BufferGeometry[] = [];
  /** 目前加了幾個零件（0＝空的） */
  get count() { return this.parts.length; }

  private push(g: THREE.BufferGeometry, x: number, y: number, z: number, col: RGB, o: PartOpts = {}) {
    let geo = g.index ? g.toNonIndexed() : g;
    geo.deleteAttribute('uv');
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.r ?? [0, 0, 0]))),
      new THREE.Vector3(...(o.s ?? [1, 1, 1])),
    );
    geo.applyMatrix4(m);
    const n = geo.getAttribute('position').count;
    const c = new Float32Array(n * 3);
    const jit = o.jit ?? 0.05;
    for (let tri = 0; tri < n / 3; tri++) {
      const k = 1 + (jitRng() - 0.5) * 2 * jit;
      for (let v = 0; v < 3; v++) {
        const i = (tri * 3 + v) * 3;
        c[i] = clamp(col[0] * k, 0, 1); c[i + 1] = clamp(col[1] * k, 0, 1); c[i + 2] = clamp(col[2] * k, 0, 1);
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    this.parts.push(geo);
    return this;
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, col: RGB, o?: PartOpts) {
    return this.push(new THREE.BoxGeometry(w, h, d), x, y, z, col, o);
  }
  /** 低面數球，w/h 控制分段數 */
  sph(rad: number, x: number, y: number, z: number, col: RGB, o: PartOpts & { w?: number; h?: number } = {}) {
    return this.push(new THREE.SphereGeometry(rad, o.w ?? 9, o.h ?? 6), x, y, z, col, o);
  }
  cyl(rTop: number, rBot: number, h: number, x: number, y: number, z: number, col: RGB, o: PartOpts & { n?: number } = {}) {
    return this.push(new THREE.CylinderGeometry(rTop, rBot, h, o.n ?? 8), x, y, z, col, o);
  }
  cone(rad: number, h: number, x: number, y: number, z: number, col: RGB, o: PartOpts & { n?: number } = {}) {
    return this.push(new THREE.ConeGeometry(rad, h, o.n ?? 7), x, y, z, col, o);
  }
  /** 直接加入已經算好的三角形（非索引座標＋每頂點顏色），給連續地面用 */
  raw(pos: Float32Array, col: Float32Array) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.parts.push(g);
    return this;
  }
  build() {
    const g = mergeGeometries(this.parts, false)!;
    g.computeVertexNormals();
    this.parts.forEach(p => p.dispose());
    return g;
  }
}

/** 全部物件共用的低多邊形材質：頂點色＋平面著色 */
export const makeMat = (o: { rough?: number; metal?: number } = {}) =>
  new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: o.rough ?? 0.85, metalness: o.metal ?? 0 });

export function mesh(build: (s: Soup) => void, mat: THREE.Material, shadow = true) {
  const s = new Soup(); build(s);
  const m = new THREE.Mesh(s.build(), mat);
  m.castShadow = shadow; m.receiveShadow = true;
  return m;
}
