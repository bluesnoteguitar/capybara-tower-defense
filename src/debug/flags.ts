export interface DebugFlags {
  seed?: number;
  wave?: number;
  ff?: number;
  speed?: number;
  manual?: boolean;
  fps?: boolean;
  yaw?: number;
  elev?: number;
  post?: boolean;
}

function parseNum(
  q: URLSearchParams,
  key: string,
  opts: { min?: number; max?: number; int?: boolean } = {},
): number | undefined {
  const raw = q.get(key);
  if (raw == null || raw.trim() === '') return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n)) return undefined;
  if (opts.int && !Number.isInteger(n)) return undefined;
  if (opts.min != null && n < opts.min) return undefined;
  if (opts.max != null && n > opts.max) return undefined;
  return n;
}

function parseBool(q: URLSearchParams, key: string): boolean | undefined {
  const raw = q.get(key);
  if (raw === '1' || raw === 'true') return true;
  if (raw === '0' || raw === 'false') return false;
  return undefined;
}

/**
 * 解析 URL 除錯旗標（seed / wave / ff / speed / manual / fps / yaw / elev / post）。
 * 非法值或超出合理範圍的值會被忽略（回傳 undefined）。
 */
export function parseFlags(search: string = typeof location !== 'undefined' ? location.search : ''): DebugFlags {
  const q = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  return {
    seed: parseNum(q, 'seed', { min: 0, int: true }),
    wave: parseNum(q, 'wave', { min: 1, max: 100, int: true }),
    ff: parseNum(q, 'ff', { min: 0, max: 3600 }),
    speed: parseNum(q, 'speed', { min: 0.1, max: 32 }),
    manual: parseBool(q, 'manual'),
    fps: parseBool(q, 'fps'),
    yaw: parseNum(q, 'yaw', { min: -360, max: 360 }),
    elev: parseNum(q, 'elev', { min: 5, max: 89 }),
    post: parseBool(q, 'post'),
  };
}
