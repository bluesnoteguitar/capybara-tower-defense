// 塔的八方向 sprite 解析：缺的方向先找鏡像，再找最近的方向
import spriteMeta from '../assets/sprites.json';

export const DIRS = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'] as const; // 畫面座標（y 向下），順時針
export type Dir = typeof DIRS[number];
const MIRROR: Record<Dir, Dir> = { e: 'w', w: 'e', se: 'sw', sw: 'se', ne: 'nw', nw: 'ne', s: 's', n: 'n' };

const urls = import.meta.glob('../assets/*.png', { eager: true, import: 'default' }) as Record<string, string>;

export interface SheetMeta { key: string; url: string; tower: string; dir: Dir; frameWidth: number; frameHeight: number; cols: number; rows: number; originX: number; originY: number }
export const SHEETS: SheetMeta[] = Object.entries(spriteMeta as Record<string, any>).map(([key, m]) => ({ key, url: urls[`../assets/${m.file}`], ...m }));

export function angleToDir(angle: number): Dir {
  const i = ((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8;
  return DIRS[i];
}

export function hasSprites(tower: string) { return SHEETS.some(s => s.tower === tower); }

/** 回傳要用哪張 sheet、要不要左右翻轉 */
export function resolveSheet(tower: string, dir: Dir): { sheet: SheetMeta; flip: boolean } | null {
  const own = SHEETS.filter(s => s.tower === tower);
  if (!own.length) return null;
  const find = (d: Dir) => {
    const direct = own.find(s => s.dir === d);
    if (direct) return { sheet: direct, flip: false };
    const mir = own.find(s => s.dir === MIRROR[d]);
    if (mir) return { sheet: mir, flip: true };
    return null;
  };
  const i = DIRS.indexOf(dir);
  for (let step = 0; step <= 4; step++) {
    for (const sign of step === 0 ? [0] : [1, -1]) {
      const r = find(DIRS[(i + sign * step + 8) % 8]);
      if (r) return r;
    }
  }
  return null;
}
