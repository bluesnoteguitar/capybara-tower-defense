// 00 工具：數學、亂數（概念參考 Cinderwatch 00-util.js，MIT）
export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 與影格率無關的平滑趨近：rate 越大越快 */
export const damp = (a: number, b: number, rate: number, dt: number) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const smooth = (t: number) => t * t * (3 - 2 * t);

export type RGB = [number, number, number];
export const hex = (h: number): RGB => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
export const mixC = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const mulC = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];

export function makeRng(seed: number) {
  let a = seed >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Object.assign(r, {
    range: (lo: number, hi: number) => lo + r() * (hi - lo),
    int: (lo: number, hi: number) => Math.floor(lo + r() * (hi - lo + 1)),
    sign: () => (r() < 0.5 ? -1 : 1),
  });
}
export type Rng = ReturnType<typeof makeRng>;

/** 卡皮世界色票（明亮白天） */
export const COL = {
  fur: hex(0xc08a52), furL: hex(0xdcae78), furD: hex(0x95633a), snout: hex(0xa06c3f),
  nose: hex(0x3b2a20), eye: hex(0x1b1410), white: hex(0xffffff), blush: hex(0xf0a092),
  mud: hex(0x4a3524), mudD: hex(0x2e2016), mudL: hex(0x6b4a2e),
  grass: hex(0x7fb069), grassD: hex(0x5e8c4a), grassL: hex(0xa3c98a),
  path: hex(0xd8b67c), pathD: hex(0xb8935a),
  wood: hex(0xb07a45), woodD: hex(0x86592f), woodL: hex(0xcf9a62),
  water: hex(0x3fa9f5), waterL: hex(0x9ad8ff), waterW: hex(0xe8f7ff),
  orange: hex(0xff9800), orangeL: hex(0xffb74d), leaf: hex(0x2e7d32), leafL: hex(0x66bb6a),
  stone: hex(0x9aa0a6), stoneD: hex(0x737a80), flowerP: hex(0xff8fb1), flowerY: hex(0xffe066),
  frog: hex(0x52b788), frogL: hex(0x74c69d), otter: hex(0x4a3b32), angry: hex(0xe05a47),
  drum: hex(0xd94f4f), drumY: hex(0xf4d35e), goggle: hex(0x4cc9f0),
  frostFur: hex(0x88c8f0), frostIce: hex(0xbae6fd),
  queenPink: hex(0xf472b6), queenSilk: hex(0xfbcfe8),
  magmaRock: hex(0x2d2424), magmaGlow: hex(0xff5722),
  pharaohGold: hex(0xfbbf24), pharaohBlue: hex(0x1d4ed8),
  hydrantRed: hex(0xd63638), slotRed: hex(0x8a0c16), slotRedD: hex(0x52060c), clownFace: hex(0xfff3ea), clownHair: hex(0x3fbf7f), clownCheek: hex(0xff8fa3), clownNose: hex(0xe8323c), copper: hex(0xb87333), saunaWarm: hex(0xff6b4a),
};

/** 世界座標的平滑值雜訊（0–1）：相鄰地塊取同一個位置會得到同一個值，所以接縫看不出來 */
function hash2(x: number, z: number, s = 0) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(s | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise2(x: number, z: number, s = 0) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = smooth(xf), v = smooth(zf);
  const a = hash2(xi, zi, s), b = hash2(xi + 1, zi, s), c = hash2(xi, zi + 1, s), d = hash2(xi + 1, zi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm2 = (x: number, z: number, s = 0) => noise2(x, z, s) * 0.6 + noise2(x * 2.1, z * 2.1, s + 7) * 0.28 + noise2(x * 4.3, z * 4.3, s + 13) * 0.12;
