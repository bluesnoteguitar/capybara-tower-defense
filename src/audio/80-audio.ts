// 80 程序合成音效＋背景音樂＋天氣環境音（WebAudio 零音檔，概念與底層工具移植自 Cinderwatch 80-audio.js，MIT）

export type SoundName =
  | 'spray'
  | 'sprinkle'
  | 'blast'
  | 'lob'
  | 'splash'
  | 'chain'
  | 'strike'
  | 'soldierDie'
  | 'explode'
  | 'split'
  | 'clean'
  | 'coin'
  | 'hurt'
  | 'warn'
  | 'stomp'
  | 'summon'
  | 'rush'
  | 'card'
  | 'wave';

export type BiomeKey = 'ash' | 'frost' | 'fen' | 'lava' | 'dusk';

let ctx: AudioContext | null = null;
let sr = 44100;
let ready = false;
let pauseMuted = false;
let userMuted = (() => {
  try { return typeof localStorage !== 'undefined' && localStorage.getItem('capy_mute') === '1'; }
  catch { return false; }
})();
const isMuted = () => pauseMuted || userMuted;

let nMaster: GainNode | null = null;
let nMute: GainNode | null = null;
let nSfx: GainNode | null = null;
let nAmb: GainNode | null = null;
let nMusic: GainNode | null = null;
let nRevIn: GainNode | null = null;

let bufWhite: AudioBuffer | null = null;
let bufPink: AudioBuffer | null = null;

const lastPlay: Record<string, number> = {};
const tgtAmb = { rain: 0, wind: 0, birds: 0 };
const curAmb = { rain: 0, wind: 0, birds: 0 };
const appAmb = { rain: -1, wind: -1 };

let rainG: GainNode | null = null;
let windG: GainNode | null = null;
let windLP: BiquadFilterNode | null = null;
let rumbleG: GainNode | null = null;
let windTimer = 0;
let birdTimer = 1.5;
let biomeTimer = 1.2;
let biomeTimer2 = 2.4;
let curBiome: BiomeKey = 'ash';
let weatherRain = 0;
let weatherWind = 0.05;
let weatherBirds = 0;

let nextChordAt = 0;
let chordIdx = 0;
let lastMelNote = -1;

const rnd = Math.random;
const rr = (a: number, b: number) => a + (b - a) * rnd();
const cl = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

function gn(dest: AudioNode | null, v = 0): GainNode {
  const g = ctx!.createGain();
  g.gain.value = v;
  if (dest) g.connect(dest);
  return g;
}

function flt(dest: AudioNode | null, type: BiquadFilterType, f: number, q?: number): BiquadFilterNode {
  const b = ctx!.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  if (q !== undefined) b.Q.value = q;
  if (dest) b.connect(dest);
  return b;
}

function panNode(pan: number, dest: AudioNode): AudioNode {
  if (ctx!.createStereoPanner) {
    const p = ctx!.createStereoPanner();
    p.pan.value = cl(pan, -1, 1);
    p.connect(dest);
    return p;
  }
  return gn(dest, 1);
}

function osc(type: OscillatorType, f: number, t: number, dur: number, dest: AudioNode) {
  const o = ctx!.createOscillator();
  o.type = type;
  o.frequency.value = f;
  o.connect(dest);
  o.start(t);
  o.stop(t + dur + 0.03);
  return o;
}

function noi(t: number, dur: number, dest: AudioNode, buf?: AudioBuffer | null) {
  const s = ctx!.createBufferSource();
  s.buffer = buf || bufWhite!;
  s.loop = true;
  s.connect(dest);
  s.start(t, rnd() * Math.max(0.1, s.buffer.duration - 0.15));
  s.stop(t + dur + 0.03);
  return s;
}

function ad(param: AudioParam, t: number, peak: number, a: number, d: number) {
  param.setValueAtTime(0.0001, t);
  param.linearRampToValueAtTime(Math.max(0.0002, peak), t + a);
  param.exponentialRampToValueAtTime(0.0001, t + a + d);
}

function sw(param: AudioParam, t: number, f0: number, f1: number, dur: number) {
  param.setValueAtTime(Math.max(1, f0), t);
  param.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
}

function makeBuffers() {
  const mk = (secs: number, fill: (x: Float32Array) => void) => {
    const len = (sr * secs) | 0;
    const fade = (sr * 0.06) | 0;
    const x = new Float32Array(len + fade);
    fill(x);
    let pk = 0;
    for (let i = 0; i < x.length; i++) pk = Math.max(pk, Math.abs(x[i]));
    const b = ctx!.createBuffer(1, len, sr);
    const d = b.getChannelData(0);
    const k = 1 / (pk || 1);
    for (let i = 0; i < len; i++) d[i] = x[i] * k;
    for (let i = 0; i < fade; i++) {
      const u = i / fade;
      d[i] = (x[i] * u + x[len + i] * (1 - u)) * k;
    }
    return b;
  };
  bufWhite = mk(2, x => {
    for (let i = 0; i < x.length; i++) x[i] = rnd() * 2 - 1;
  });
  bufPink = mk(5, x => {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < x.length; i++) {
      const w = rnd() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      x[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
    }
  });
}

function makeImpulse(): AudioBuffer {
  const len = (sr * 1.8) | 0;
  const b = ctx!.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      lp += (rnd() * 2 - 1 - lp) * 0.35;
      d[i] = lp * Math.exp(-t * 3.4) * (t < 0.015 ? t / 0.015 : 1);
    }
  }
  return b;
}

const SFX: Record<SoundName, (dest: AudioNode, t: number) => void> = {
  // 水槍塔：清脆水柱噴射＋氣泡彈跳
  spray(dest, t) {
    const k = rr(0.92, 1.12);
    const n = gn(dest);
    const bp = flt(n, 'bandpass', 2200 * k, 1.8);
    noi(t, 0.11, bp);
    sw(bp.frequency, t, 2800 * k, 1100 * k, 0.09);
    ad(n.gain, t, 0.28, 0.003, 0.09);

    const g = gn(dest);
    const o = osc('sine', 520 * k, t, 0.08, g);
    sw(o.frequency, t, 480 * k, 920 * k, 0.06);
    ad(g.gain, t, 0.16, 0.002, 0.06);
  },

  // 灑水器：柔和環形水霧灑水聲
  sprinkle(dest, t) {
    const k = rr(0.92, 1.08);
    const n = gn(dest);
    const hp = flt(n, 'bandpass', 3400 * k, 0.9);
    noi(t, 0.26, hp, bufPink);
    sw(hp.frequency, t, 2400 * k, 4600 * k, 0.2);
    ad(n.gain, t, 0.24, 0.025, 0.22);
  },

  // 高壓水砲：厚實低頻水壓衝擊＋水柱尾音
  blast(dest, t) {
    const k = rr(0.9, 1.08);
    const g = gn(dest);
    const o = osc('sine', 135 * k, t, 0.28, g);
    sw(o.frequency, t, 145 * k, 42 * k, 0.22);
    ad(g.gain, t, 0.55, 0.003, 0.24);

    const n = gn(dest);
    const lp = flt(n, 'lowpass', 1800 * k, 0.8);
    noi(t, 0.32, lp);
    sw(lp.frequency, t, 2200 * k, 360 * k, 0.26);
    ad(n.gain, t, 0.36, 0.004, 0.28);
  },

  // 水滴／水球落地：短促水花啪聲
  splash(dest, t) {
    const k = rr(0.85, 1.2);
    const n = gn(dest);
    const bp = flt(n, 'bandpass', 2400 * k, 1.4);
    noi(t, 0.11, bp);
    sw(bp.frequency, t, 2800 * k, 900 * k, 0.09);
    ad(n.gain, t, 0.28, 0.002, 0.09);
    const g = gn(dest);
    const o = osc('sine', 240 * k, t, 0.07, g);
    sw(o.frequency, t, 260 * k, 110 * k, 0.06);
    ad(g.gain, t, 0.2, 0.002, 0.055);
  },

  // 水球砲拋射：「咻」的氣流上揚再下降
  lob(dest, t) {
    const k = rr(0.92, 1.08);
    const n = gn(dest);
    const bp = flt(n, 'bandpass', 900 * k, 2.2);
    noi(t, 0.24, bp);
    sw(bp.frequency, t, 550 * k, 1800 * k, 0.14);
    ad(n.gain, t, 0.24, 0.02, 0.2);
    const g = gn(dest);
    const o = osc('sine', 340 * k, t, 0.2, g);
    sw(o.frequency, t, 280 * k, 640 * k, 0.16);
    ad(g.gain, t, 0.14, 0.015, 0.16);
  },

  // 泡泡塔連鎖：啵啵連響
  chain(dest, t) {
    const base = rr(520, 680);
    for (let i = 0; i < 4; i++) {
      const ti = t + i * 0.045;
      const f = base * (1 + i * 0.18) * rr(0.96, 1.04);
      const g = gn(dest);
      const o = osc('sine', f, ti, 0.075, g);
      sw(o.frequency, ti, f * 0.75, f * 1.45, 0.055);
      ad(g.gain, ti, 0.18 * (1 - i * 0.15), 0.003, 0.055);
    }
  },

  // 勇士揮刷：刷刷聲
  strike(dest, t) {
    const k = rr(0.9, 1.15);
    const n = gn(dest);
    const bp = flt(n, 'bandpass', 3000 * k, 1.6);
    noi(t, 0.09, bp);
    sw(bp.frequency, t, 1900 * k, 4200 * k, 0.06);
    ad(n.gain, t, 0.2, 0.004, 0.07);
  },

  // 勇士累倒：「嗚」的下降嘆息
  soldierDie(dest, t) {
    const k = rr(0.92, 1.08);
    const g = gn(dest);
    const o = osc('triangle', 380 * k, t, 0.34, g);
    sw(o.frequency, t, 420 * k, 175 * k, 0.3);
    ad(g.gain, t, 0.24, 0.02, 0.3);
  },

  // 泥彈自爆：低沉泥漿爆裂聲
  explode(dest, t) {
    const k = rr(0.88, 1.1);
    const g = gn(dest);
    const o = osc('sine', 110 * k, t, 0.35, g);
    sw(o.frequency, t, 120 * k, 36 * k, 0.28);
    ad(g.gain, t, 0.55, 0.004, 0.3);
    const n = gn(dest);
    const lp = flt(n, 'lowpass', 1400 * k);
    noi(t, 0.32, lp);
    sw(lp.frequency, t, 1800 * k, 240 * k, 0.26);
    ad(n.gain, t, 0.4, 0.003, 0.28);
  },

  // 卡皮媽媽分裂：小卡皮啵啵跳出
  split(dest, t) {
    for (let i = 0; i < 3; i++) {
      const ti = t + i * 0.055;
      const f = rr(520, 740) * (1 + i * 0.12);
      const g = gn(dest);
      const o = osc('sine', f, ti, 0.08, g);
      sw(o.frequency, ti, f * 0.8, f * 1.4, 0.06);
      ad(g.gain, ti, 0.18, 0.003, 0.06);
    }
  },

  // 洗乾淨：可愛上揚的三音小晶鈴
  clean(dest, t) {
    const notes = [660, 880, 1175];
    notes.forEach((f, i) => {
      const ti = t + i * 0.045;
      const g = gn(dest);
      osc('sine', f * rr(0.98, 1.02), ti, 0.2, g);
      ad(g.gain, ti, 0.22, 0.004, 0.16);
    });
  },

  // 金幣入帳：清亮雙音叮咚
  coin(dest, t) {
    [988, 1319].forEach((f, i) => {
      const ti = t + i * 0.055;
      const g = gn(dest);
      osc('triangle', f, ti, 0.18, g);
      ad(g.gain, ti, 0.2, 0.002, 0.14);
    });
  },

  // 撞到橘子樹：低沉木頭悶響
  hurt(dest, t) {
    const g = gn(dest);
    const o = osc('triangle', 120, t, 0.22, g);
    sw(o.frequency, t, 135, 52, 0.16);
    ad(g.gain, t, 0.45, 0.003, 0.18);

    const n = gn(dest);
    const lp = flt(n, 'lowpass', 600);
    noi(t, 0.12, lp);
    ad(n.gain, t, 0.25, 0.002, 0.09);
  },

  // Boss 衝刺預警：急促警訊雙音
  warn(dest, t) {
    for (let i = 0; i < 2; i++) {
      const ti = t + i * 0.16;
      const g = gn(dest);
      const bp = flt(g, 'bandpass', 720, 1.4);
      const o = osc('sawtooth', 310, ti, 0.13, bp);
      sw(o.frequency, ti, 290, 440, 0.11);
      ad(g.gain, ti, 0.26, 0.01, 0.11);
    }
  },

  // Boss 跺地：重低音震地＋碎冰悶響
  stomp(dest, t) {
    const g = gn(dest);
    const o = osc('sine', 85, t, 0.45, g);
    sw(o.frequency, t, 88, 28, 0.38);
    ad(g.gain, t, 0.7, 0.004, 0.4);
    const n = gn(dest);
    const lp = flt(n, 'lowpass', 750);
    noi(t, 0.35, lp, bufPink);
    sw(lp.frequency, t, 950, 160, 0.3);
    ad(n.gain, t, 0.42, 0.004, 0.32);
  },

  // Boss 召喚：沉穩號角雙音
  summon(dest, t) {
    const notes = [220, 329.63];
    notes.forEach((f, i) => {
      const ti = t + i * 0.14;
      const dur = i === 0 ? 0.18 : 0.42;
      const g = gn(dest);
      const lp = flt(g, 'lowpass', 1200, 1.1);
      const o = osc('sawtooth', f, ti, dur, lp);
      sw(o.frequency, ti, f * 0.96, f, 0.08);
      ad(g.gain, ti, 0.24, 0.025, dur - 0.04);
    });
  },

  // Boss 狂奔：低沉獸吼
  rush(dest, t) {
    const g = gn(dest);
    const lp = flt(g, 'lowpass', 480, 1.5);
    const o = osc('sawtooth', 78, t, 0.42, lp);
    sw(o.frequency, t, 84, 52, 0.38);
    ad(g.gain, t, 0.38, 0.03, 0.36);
    const n = gn(dest);
    const bp = flt(n, 'bandpass', 260, 2.2);
    noi(t, 0.38, bp, bufPink);
    ad(n.gain, t, 0.28, 0.03, 0.32);
  },

  // 選卡：溫暖上揚和弦琶音
  card(dest, t) {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const ti = t + i * 0.05;
      const g = gn(dest);
      osc('sine', f, ti, 0.28, g);
      ad(g.gain, ti, 0.2, 0.006, 0.22);
    });
  },

  // 開波：輕快口哨上揚滑音
  wave(dest, t) {
    const g = gn(dest);
    const o = osc('sine', 740, t, 0.26, g);
    o.frequency.setValueAtTime(740, t);
    o.frequency.exponentialRampToValueAtTime(1180, t + 0.12);
    o.frequency.exponentialRampToValueAtTime(1046, t + 0.22);
    ad(g.gain, t, 0.22, 0.02, 0.2);
  },
};

function startWeatherBeds() {
  // 雨聲底床
  rainG = gn(nAmb, 0);
  const rainLP = flt(flt(rainG, 'highpass', 420), 'lowpass', 4200);
  const rs = ctx!.createBufferSource();
  rs.buffer = bufPink!;
  rs.loop = true;
  rs.connect(rainLP);
  rs.start(ctx!.currentTime, rnd() * 2);

  // 風聲底床
  windG = gn(nAmb, 0);
  windLP = flt(flt(windG, 'highpass', 140), 'lowpass', 420, 1.2);
  const ws = ctx!.createBufferSource();
  ws.buffer = bufPink!;
  ws.loop = true;
  ws.connect(windLP);
  ws.start(ctx!.currentTime, rnd() * 2);

  // 熔岩低頻隆隆聲底床
  rumbleG = gn(nAmb, 0);
  const rumLP = flt(rumbleG, 'lowpass', 110, 1.4);
  const ms = ctx!.createBufferSource();
  ms.buffer = bufPink!;
  ms.loop = true;
  ms.connect(rumLP);
  ms.start(ctx!.currentTime, rnd() * 2);
}

/** 灰燼山道：柴火劈啪 */
function playCrackle(t: number) {
  const count = rnd() < 0.4 ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const ti = t + i * rr(0.04, 0.12);
    const g = gn(panNode(rr(-0.6, 0.6), nAmb!));
    const bp = flt(g, 'bandpass', rr(2400, 4800), 2.2);
    noi(ti, 0.03, bp);
    ad(g.gain, ti, rr(0.06, 0.14), 0.002, 0.025);
  }
}

/** 霜落雪原：冰裂聲 */
function playIceCrack(t: number) {
  const g = gn(panNode(rr(-0.7, 0.7), nAmb!));
  const hp = flt(g, 'highpass', 1600);
  const o = osc('triangle', rr(1800, 2900), t, 0.14, hp);
  sw(o.frequency, t, 2600, 950, 0.12);
  ad(g.gain, t, 0.09, 0.002, 0.12);
  const n = gn(hp);
  noi(t, 0.05, n);
  ad(n.gain, t, 0.08, 0.001, 0.04);
}

/** 沼澤：蛙鳴與水滴蟲鳴 */
function playFrog(t: number) {
  const p = panNode(rr(-0.75, 0.75), nAmb!);
  const base = rr(135, 185);
  for (let i = 0; i < 2; i++) {
    const ti = t + i * 0.14;
    const g = gn(p);
    const bp = flt(g, 'bandpass', base * 2.1, 2.8);
    const o = osc('sawtooth', base, ti, 0.09, bp);
    sw(o.frequency, ti, base * 0.85, base * 1.25, 0.08);
    ad(g.gain, ti, 0.12, 0.01, 0.08);
  }
}

function playCricket(t: number) {
  const p = panNode(rr(-0.8, 0.8), nAmb!);
  const f = rr(3600, 4400);
  for (let i = 0; i < 3; i++) {
    const ti = t + i * 0.055;
    const g = gn(p);
    osc('sine', f, ti, 0.035, g);
    ad(g.gain, ti, 0.04, 0.004, 0.03);
  }
}

function playDrip(t: number) {
  const g = gn(panNode(rr(-0.6, 0.6), nAmb!));
  const f = rr(780, 1250);
  const o = osc('sine', f, t, 0.09, g);
  sw(o.frequency, t, f * 0.75, f * 1.45, 0.075);
  ad(g.gain, t, 0.09, 0.003, 0.08);
}

/** 熔岩傷痕：岩漿冒泡 */
function playLavaBubble(t: number) {
  const g = gn(panNode(rr(-0.65, 0.65), nAmb!));
  const f = rr(95, 165);
  const o = osc('sine', f, t, 0.18, g);
  sw(o.frequency, t, f * 0.7, f * 1.8, 0.15);
  ad(g.gain, t, 0.16, 0.01, 0.16);
}

/** 黃昏沙漠：正午蟬鳴 */
function playCicada(t: number) {
  const p = panNode(rr(-0.7, 0.7), nAmb!);
  const g = gn(p);
  const bp = flt(g, 'bandpass', rr(4200, 5400), 3.0);
  noi(t, 0.65, bp);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.06, t + 0.12);
  g.gain.setValueAtTime(0.055, t + 0.45);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
}

function chirpBird(t: number) {
  const base = rr(2200, 3400);
  const count = rnd() < 0.5 ? 2 : 3;
  for (let i = 0; i < count; i++) {
    const ti = t + i * rr(0.08, 0.13);
    const p = panNode(rr(-0.7, 0.7), nAmb!);
    const g = gn(p);
    const o = osc('sine', base, ti, 0.075, g);
    sw(o.frequency, ti, base * rr(0.85, 1.0), base * rr(1.25, 1.5), 0.065);
    ad(g.gain, ti, 0.055, 0.008, 0.055);
  }
}

// 明亮輕快 C 大調四和弦循環（Cmaj7 -> Am7 -> Fmaj7 -> G6）
const CHORDS = [
  { bass: 48, pad: [60, 64, 67, 71], mel: [72, 74, 76, 79, 81, 84] },
  { bass: 45, pad: [57, 60, 64, 67], mel: [72, 74, 76, 79, 81] },
  { bass: 41, pad: [53, 57, 60, 64], mel: [72, 74, 76, 79, 84] },
  { bass: 43, pad: [55, 59, 62, 64], mel: [74, 76, 79, 81, 83] },
];

function playMusicChord(t: number, ch: (typeof CHORDS)[number], dur: number) {
  for (const m of ch.pad) {
    const g = gn(nMusic);
    const lp = flt(g, 'lowpass', 1100);
    osc('triangle', mtof(m), t, dur + 0.5, lp);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.055, t + 0.8);
    g.gain.setTargetAtTime(0.0001, t + dur - 0.5, 0.35);
  }
  // 輕快撥弦節奏
  const steps = 4;
  for (let i = 0; i < steps; i++) {
    const ti = t + i * (dur / steps);
    let m = ch.mel[(rnd() * ch.mel.length) | 0];
    if (m === lastMelNote) m = ch.mel[(ch.mel.indexOf(m) + 1) % ch.mel.length];
    lastMelNote = m;
    const g = gn(panNode(rr(-0.25, 0.25), nMusic!));
    if (nRevIn) g.connect(gn(nRevIn, 0.28));
    osc('sine', mtof(m), ti, 0.45, g);
    ad(g.gain, ti, 0.08, 0.008, 0.38);
  }
}

function syncReady() {
  ready = !!ctx && ctx.state === 'running';
}

function buildGraph() {
  sr = ctx!.sampleRate;
  const lim = ctx!.createDynamicsCompressor();
  lim.threshold.value = -8;
  lim.knee.value = 4;
  lim.ratio.value = 16;
  lim.attack.value = 0.002;
  lim.release.value = 0.18;
  lim.connect(ctx!.destination);

  nMaster = gn(lim, 0.7);
  nMute = gn(nMaster, isMuted() ? 0 : 1);
  nSfx = gn(nMute, 0.9);
  nAmb = gn(nMute, 0.65);
  nMusic = gn(nMute, 0.48);

  makeBuffers();
  const conv = ctx!.createConvolver();
  conv.buffer = makeImpulse();
  conv.connect(gn(nMute, 0.35));
  nRevIn = gn(null, 1);
  nRevIn.connect(flt(conv, 'highpass', 180));

  startWeatherBeds();
  nextChordAt = ctx!.currentTime + 0.6;
}

/** 第一次使用者互動時呼叫，初始化並解鎖 WebAudio */
export function unlock(): boolean {
  if (!ctx) {
    const AC =
      typeof window !== 'undefined' &&
      (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext);
    if (!AC) return false;
    try {
      ctx = new AC();
      buildGraph();
      ctx.onstatechange = syncReady;
    } catch {
      ctx = null;
      ready = false;
      return false;
    }
  }
  // iOS 17+：設成「播放」類別，側邊靜音鍵不會把遊戲音效關掉
  try {
    const nav = navigator as unknown as { audioSession?: { type: string } };
    if (nav.audioSession && nav.audioSession.type !== 'playback') nav.audioSession.type = 'playback';
  } catch { /* 不支援就略過 */ }
  if (ctx.state !== 'running' && ctx.resume) {
    ctx.resume().then(syncReady, () => {});
  }
  // 舊版 iOS：在使用者手勢中播一段無聲緩衝，才會真正解鎖
  try {
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    src.connect(ctx.destination);
    src.start(0);
  } catch { /* 略過 */ }
  syncReady();
  return ready;
}

/** 目前聲音是否已可播放 */
export function isReady(): boolean { return ready; }

/** 播放指定音效；支援立體聲位置 (-1..1) 與音量倍率 */
export function play(name: SoundName, pan = 0, gain = 1) {
  if (!ready || isMuted() || !ctx || !nSfx) return;
  const now = ctx.currentTime;
  const minGap = name === 'splash' || name === 'spray' ? 0.045 : 0.025;
  if (now - (lastPlay[name] ?? -1) < minGap) return;
  lastPlay[name] = now;

  const p = panNode(pan, nSfx);
  const g = gn(p, cl(gain, 0, 1.5));
  if (nRevIn && (name === 'clean' || name === 'card' || name === 'wave' || name === 'blast')) {
    g.connect(gn(nRevIn, 0.25));
  }
  SFX[name](g, now);
}

function syncMute() {
  if (ctx && nMute) {
    nMute.gain.setTargetAtTime(isMuted() ? 0 : 1, ctx.currentTime, 0.05);
  }
}

/** 設定暫停靜音（由主迴圈依 ui.paused 呼叫） */
export function setMuted(b: boolean) {
  pauseMuted = !!b;
  syncMute();
}

/** 讀取使用者手動靜音狀態 */
export function isUserMuted(): boolean {
  return userMuted;
}

/** 切換使用者手動靜音並保存至 localStorage */
export function toggleUserMute(): boolean {
  userMuted = !userMuted;
  try { localStorage.setItem('capy_mute', userMuted ? '1' : '0'); } catch {}
  syncMute();
  return userMuted;
}

function applyAmbTargets() {
  const biomeWind: Record<BiomeKey, number> = { ash: 0.22, frost: 0.28, fen: 0.06, lava: 0.14, dusk: 0.32 };
  const biomeBirds: Record<BiomeKey, number> = { ash: 0, frost: 0.35, fen: 0.15, lava: 0, dusk: 0 };
  tgtAmb.rain = weatherRain;
  tgtAmb.wind = Math.max(weatherWind, biomeWind[curBiome]);
  tgtAmb.birds = weatherBirds * biomeBirds[curBiome];
  if (rumbleG && ctx) {
    rumbleG.gain.setTargetAtTime(curBiome === 'lava' ? 0.26 : 0, ctx.currentTime, 0.4);
  }
}

/** 切換戰場地區底噪（ash / frost / fen / lava / dusk） */
export function setBiome(key: BiomeKey) {
  curBiome = key;
  applyAmbTargets();
}

/** 依天氣名稱切換環境音（支援五張戰場 10 種新天氣與舊天氣） */
export function setWeather(weatherName: string) {
  const map: Record<string, [number, number, number]> = {
    毛毛雨: [0.28, 0.08, 0],
    大雨: [0.62, 0.22, 0],
    暴風雨: [0.85, 0.65, 0],
    起風: [0, 0.5, 0.25],
    晴天: [0, 0.05, 0.75],
    // 10 種戰場新天氣
    落灰: [0, 0.25, 0],
    餘燼: [0, 0.22, 0],
    降雪: [0, 0.2, 0.3],
    暴風雪: [0, 0.85, 0],
    濃霧: [0, 0.08, 0],
    螢火: [0, 0.05, 0],
    火星四濺: [0, 0.3, 0],
    灰雨: [0.32, 0.35, 0],
    浮塵: [0, 0.28, 0],
    沙暴: [0, 0.9, 0],
  };
  [weatherRain, weatherWind, weatherBirds] = map[weatherName] ?? [0, 0.12, 0];
  applyAmbTargets();
}

/** 每幀更新：平滑切換天氣與地區環境音、隨機自然聲響與背景音樂排程 */
export function update(dt: number) {
  if (!ctx) return;
  syncReady();
  if (!ready || isMuted()) return;

  const stepDt = cl(dt || 0.016, 0, 0.1);
  const now = ctx.currentTime;
  const k = 1 - Math.exp(-stepDt * 2.5);

  curAmb.rain += (tgtAmb.rain - curAmb.rain) * k;
  curAmb.wind += (tgtAmb.wind - curAmb.wind) * k;
  curAmb.birds += (tgtAmb.birds - curAmb.birds) * k;

  if (rainG && Math.abs(curAmb.rain - appAmb.rain) > 0.005) {
    appAmb.rain = curAmb.rain;
    rainG.gain.setTargetAtTime(curAmb.rain * 0.26, now, 0.15);
  }
  if (windG && Math.abs(curAmb.wind - appAmb.wind) > 0.005) {
    appAmb.wind = curAmb.wind;
    windG.gain.setTargetAtTime(curAmb.wind * 0.28, now, 0.15);
  }

  windTimer -= stepDt;
  if (windTimer <= 0 && windLP) {
    windTimer = rr(1.8, 4.0);
    windLP.frequency.setTargetAtTime(rr(260, 620) * (0.7 + curAmb.wind * 0.8), now, 1.4);
  }

  if (curAmb.birds > 0.08) {
    birdTimer -= stepDt * curAmb.birds;
    if (birdTimer <= 0) {
      birdTimer = rr(2.5, 6.0);
      chirpBird(now + 0.05);
    }
  }

  // 地區專屬隨機環境聲響
  biomeTimer -= stepDt;
  if (biomeTimer <= 0) {
    if (curBiome === 'ash') { biomeTimer = rr(0.4, 1.5); playCrackle(now + 0.03); }
    else if (curBiome === 'frost') { biomeTimer = rr(3.0, 7.0); playIceCrack(now + 0.03); }
    else if (curBiome === 'fen') { biomeTimer = rr(2.0, 5.0); playFrog(now + 0.03); }
    else if (curBiome === 'lava') { biomeTimer = rr(0.8, 2.4); playLavaBubble(now + 0.03); }
    else { biomeTimer = rr(2.2, 5.2); playCicada(now + 0.03); }
  }
  if (curBiome === 'fen') {
    biomeTimer2 -= stepDt;
    if (biomeTimer2 <= 0) {
      biomeTimer2 = rr(1.2, 3.2);
      if (rnd() < 0.55) playCricket(now + 0.03);
      else playDrip(now + 0.03);
    }
  }

  if (now > nextChordAt - 0.25) {
    const t = Math.max(nextChordAt, now + 0.05);
    const dur = 3.2;
    playMusicChord(t, CHORDS[chordIdx], dur);
    nextChordAt = t + dur;
    chordIdx = (chordIdx + 1) % CHORDS.length;
  }
}
