import { describe, it, expect } from 'vitest';
import { angleToDir, resolveSheet } from './towerSprites';
describe('八方向', () => {
  it('角度轉方向（y 向下）', () => {
    expect(angleToDir(0)).toBe('e');
    expect(angleToDir(Math.PI / 2)).toBe('s');
    expect(angleToDir(-Math.PI / 2)).toBe('n');
    expect(angleToDir(Math.PI)).toBe('w');
    expect(angleToDir((3 * Math.PI) / 4)).toBe('sw');
  });
  it('缺圖時：鏡像優先，再找最近方向', () => {
    expect(resolveSheet('watergun', 's')).toMatchObject({ flip: false, sheet: { dir: 's' } });
    expect(resolveSheet('watergun', 'sw')).toMatchObject({ flip: true, sheet: { dir: 'se' } });
    expect(resolveSheet('watergun', 'w')).toMatchObject({ flip: true, sheet: { dir: 'e' } });
    expect(resolveSheet('watergun', 'nw')).toMatchObject({ flip: true, sheet: { dir: 'ne' } });
    expect(resolveSheet('watergun', 'n')).toMatchObject({ flip: false, sheet: { dir: 'n' } });
    expect(resolveSheet('cannon', 's')).toBeNull();
  });
});
