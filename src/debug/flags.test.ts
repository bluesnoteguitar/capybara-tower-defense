import { describe, it, expect } from 'vitest';
import { parseFlags } from './flags';

describe('URL 除錯旗標 parseFlags', () => {
  it('空字串時全部為 undefined', () => {
    expect(parseFlags('')).toEqual({
      seed: undefined,
      wave: undefined,
      ff: undefined,
      speed: undefined,
      manual: undefined,
      fps: undefined,
      yaw: undefined,
      elev: undefined,
      post: undefined,
    });
  });

  it('正確解析所有合法旗標', () => {
    expect(
      parseFlags('?seed=42&wave=10&ff=20&speed=2.5&manual=1&fps=1&yaw=30&elev=40&post=0'),
    ).toEqual({
      seed: 42,
      wave: 10,
      ff: 20,
      speed: 2.5,
      manual: true,
      fps: true,
      yaw: 30,
      elev: 40,
      post: false,
    });
  });

  it('支援沒有問號前綴與 true/false 布林值', () => {
    expect(parseFlags('manual=false&fps=true&post=true')).toMatchObject({
      manual: false,
      fps: true,
      post: true,
    });
  });

  it('非法值與超出範圍的值會被忽略', () => {
    expect(
      parseFlags('seed=-5&wave=abc&wave2=0&ff=-1&speed=0&manual=yes&fps=2&yaw=999&elev=2&post=maybe'),
    ).toEqual({
      seed: undefined,
      wave: undefined,
      ff: undefined,
      speed: undefined,
      manual: undefined,
      fps: undefined,
      yaw: undefined,
      elev: undefined,
      post: undefined,
    });
  });

  it('小數 seed 或小數 wave 會被忽略', () => {
    expect(parseFlags('seed=1.5&wave=3.2')).toMatchObject({
      seed: undefined,
      wave: undefined,
    });
  });
});
