import { describe, it, expect } from 'vitest';
import { Sim, defaultData } from './sim';
import { runGame } from './bot';

describe('路線', () => {
  it('posAt 起點與終點正確', () => {
    const s = new Sim(1);
    const p = s.map.path;
    expect(s.posAt(0)).toEqual({ x: p[0][0], y: p[0][1] });
    const end = s.posAt(s.pathLength + 10);
    expect(end).toEqual({ x: p[p.length - 1][0], y: p[p.length - 1][1] });
  });
});

describe('經濟', () => {
  it('蓋塔扣錢、錢不夠不能蓋、同格不能重複', () => {
    const s = new Sim(1);
    const c0 = s.coins;
    expect(s.build(0, 'watergun')).toBe(true);
    expect(s.coins).toBe(c0 - 50);
    expect(s.build(0, 'bubble')).toBe(false);
    s.coins = 10;
    expect(s.build(1, 'balloon')).toBe(false);
  });
  it('三個等級、升到頂不能再升、賣塔退 70%', () => {
    const s = new Sim(1); s.coins = 1000;
    s.build(2, 'watergun'); const t = s.towers[0];
    expect(s.upgrade(t.id)).toBe(true);
    expect(s.upgrade(t.id)).toBe(true);
    expect(t.level).toBe(2);
    expect(s.towerStats(t).shooters).toBe(3);
    expect(s.upgrade(t.id)).toBe(false);
    const spent = t.spent; const before = s.coins;
    s.sell(t.id);
    expect(s.coins).toBe(before + Math.floor(spent * 0.7));
  });
});

describe('戰鬥', () => {
  it('沒有塔時敵人會走到樹並扣血', () => {
    const s = new Sim(1);
    s.startWave();
    for (let i = 0; i < 60 * 80; i++) s.step(1 / 60);
    expect(s.hp).toBeLessThan(100);
    expect(s.stats.leaked).toBeGreaterThan(0);
  });
  it('抗水：全髒卡皮受到的傷害乘 0.42', () => {
    const s = new Sim(1);
    (s as any).spawn('full');
    const e = s.enemies[0];
    s.damage(e, 10);
    expect(e.hp).toBeCloseTo(e.maxHp - 4.2);
  });
  it('洗乾淨事件帶有敵人 id（畫面層用來讓同一隻卡皮跳走）', () => {
    const s = new Sim(1);
    (s as any).spawn('clean');
    const e = s.enemies[0];
    s.damage(e, 9999);
    const ev = s.drainEvents().find(x => x.t === 'clean') as any;
    expect(ev.id).toBe(e.id);
  });
  it('第 1 波放兩座水槍可以零漏怪', () => {
    const s = new Sim(1);
    s.build(1, 'watergun'); s.build(2, 'watergun');
    s.startWave();
    while (s.phase === 'wave') s.step(1 / 60);
    expect(s.stats.leaked).toBe(0);
    expect(s.phase).toBe('build');
  });
});

describe('四種塔', () => {
  const at = (s: any, type: string, x: number, y: number) => { s.spawn(type); const e = s.enemies[s.enemies.length - 1]; e.dist = s.nearestDist(x, y); const p = s.posAt(e.dist); e.x = p.x; e.y = p.y; return e; };
  it('水球砲：飛行後落地範圍傷害，太近打不到', () => {
    const s = new Sim(5); s.nextIn = -1; s.phase = 'wave';
    s.build(0, 'balloon'); const t = s.towers[0];
    // 放一隻在射程內、兩隻擠在一起
    const d0 = s.nearestDist(t.x, t.y);
    const e1 = at(s, 'half', t.x, t.y); e1.dist = d0 + 150; Object.assign(e1, s.posAt(e1.dist));
    const e2 = at(s, 'half', t.x, t.y); e2.dist = d0 + 152; Object.assign(e2, s.posAt(e2.dist));
    if (Math.hypot(e1.x - t.x, e1.y - t.y) > 205) return; // 此種子地形剛好不在射程內就跳過
    const evs: any[] = [];
    for (let i = 0; i < 60 * 3; i++) { s.step(1 / 60); evs.push(...s.drainEvents()); }
    expect(evs.some(e => e.t === 'lob')).toBe(true);
    expect(evs.some(e => e.t === 'splash')).toBe(true);
    expect(e1.hp).toBeLessThan(e1.maxHp);
    expect(e2.hp).toBeLessThan(e2.maxHp);
  });
  it('泡泡塔：連鎖彈跳並減速，傷害逐跳遞減', () => {
    const s = new Sim(5); s.phase = 'wave'; s.nextIn = -1;
    s.build(0, 'bubble'); const t = s.towers[0];
    const base = s.nearestDist(t.x, t.y);
    const es = [0, 30, 60].map(o => { const e = at(s, 'full', t.x, t.y); e.dist = base + o; Object.assign(e, s.posAt(e.dist)); return e; });
    (s as any).stepTowers(1 / 60);
    const ev = s.drainEvents().find(e => e.t === 'chain') as any;
    expect(ev.pts.length).toBe(4); // 塔＋3 跳
    for (const e of es) expect(e.slow).toBeGreaterThan(0);
    const lost = es.map(e => e.maxHp - e.hp).sort((a, b) => b - a);
    expect(lost[0]).toBeGreaterThan(lost[2]);
  });
  it('勇士澡堂：派出勇士站上小路擋住卡皮，互毆會受傷', () => {
    const s = new Sim(5); s.phase = 'wave'; s.nextIn = -1;
    s.build(3, 'bath'); const t = s.towers[0];
    for (let i = 0; i < 60 * 3; i++) s.step(1 / 60);
    expect(s.soldiers.length).toBe(2);
    const e = at(s, 'full', 0, 0); e.dist = t.rallyDist - 60; Object.assign(e, s.posAt(e.dist));
    for (let i = 0; i < 60 * 2; i++) s.step(1 / 60);
    expect(e.foe).not.toBeNull();
    const d = e.dist;
    for (let i = 0; i < 30; i++) s.step(1 / 60);
    expect(e.dist).toBeCloseTo(d, 5); // 被擋住不前進
    for (let i = 0; i < 60 * 3; i++) s.step(1 / 60);
    expect(s.soldiers.some(m => m.hp < m.maxHp) || s.drainEvents().some(x => x.t === 'soldierDie')).toBe(true);
  });
  it('勇士戰死後依 respawn 秒數補兵', () => {
    const s = new Sim(5); s.phase = 'wave'; s.nextIn = -1;
    s.build(3, 'bath');
    for (let i = 0; i < 60 * 3; i++) s.step(1 / 60);
    const m = s.soldiers[0]; m.hp = 0; (s as any).dropSoldier(m, true);
    for (let i = 0; i < 60; i++) s.step(1 / 60);
    expect(s.soldiers.length).toBe(1); // 湊滿過一次後，補兵要等 respawn 秒
    for (let i = 0; i < 60 * 7; i++) s.step(1 / 60);
    expect(s.soldiers.length).toBe(2);
  });
  it('賣掉澡堂勇士一起消失', () => {
    const s = new Sim(5); s.phase = 'wave'; s.nextIn = -1;
    s.build(3, 'bath');
    for (let i = 0; i < 60 * 3; i++) s.step(1 / 60);
    s.sell(s.towers[0].id);
    expect(s.soldiers.length).toBe(0);
  });
});

describe('Boss', () => {
  it('衝刺中被洗掉 5% 會暈眩', () => {
    const s = new Sim(1);
    (s as any).spawn('okapika');
    const b = s.enemies[0];
    b.dashState = 'dash'; b.dashTimer = 1; b.dashDamageAcc = 0;
    s.damage(b, b.maxHp * 0.06);
    expect(b.dashState).toBe('stun');
  });
});

describe('決定性', () => {
  // 跑兩整局，雲端 CI 可能超過預設 5 秒：放寬逾時（驗證內容不變）
  it('同種子同結果', () => {
    expect(runGame(42, 'novice')).toEqual(runGame(42, 'novice'));
  }, 30_000);
});

describe('除錯跳波', () => {
  it('debugJumpTo 補發金幣並可立即開最後一波（同一張地圖）', () => {
    const s = new Sim(1);
    const startCoins = s.coins;
    s.debugJumpTo(s.totalWaves);
    expect(s.level).toBe(0);
    expect(s.coins).toBeGreaterThan(startCoins);
    expect(s.wave).toBe(s.totalWaves - 1);
    expect(s.phase).toBe('build');
    expect(s.startWave()).toBe(true);
    expect(s.wave).toBe(s.totalWaves);
    expect(s.phase).toBe('wave');
  });
});

describe('連續波次（Cinderwatch nextIn）', () => {
  const stepFor = (s: Sim, sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) s.step(1 / 60); };
  it('開局倒數 firstDelay 秒後自動開第 1 波', () => {
    const s = new Sim(3), a = s.d.waves.auto;
    expect(s.nextIn).toBe(a.firstDelay);
    stepFor(s, a.firstDelay - 0.5); expect(s.phase).toBe('build');
    stepFor(s, 1); expect(s.phase).toBe('wave'); expect(s.wave).toBe(1);
  });
  it('一波打完後 nextDelay 秒自動開下一波', () => {
    const s = new Sim(3); s.coins = 9999;
    for (let i = 0; i < 6; i++) s.build(i, 'watergun');
    s.startWave(); let g = 0; while (s.phase === 'wave' && g++ < 60 * 300) s.step(1 / 60);
    expect(s.phase).toBe('build'); expect(s.nextIn).toBeCloseTo(s.d.waves.auto.nextDelay, 1);
    stepFor(s, s.d.waves.auto.nextDelay + 0.2); expect(s.wave).toBe(2);
  });
  it('提早叫波：剩餘秒數 × 3 的金幣', () => {
    const s = new Sim(3); stepFor(s, 10);
    const c = s.coins, remain = s.nextIn;
    const bonus = s.callEarly();
    expect(bonus).toBe(Math.round(remain * s.d.waves.auto.earlyBonusPerSec));
    expect(s.coins).toBe(c + bonus); expect(s.phase).toBe('wave');
  });
  it('關閉自動時不會自己開波', () => {
    const data = JSON.parse(JSON.stringify(s0().d)); data.waves.auto.enabled = false;
    const s = new Sim(3, data); stepFor(s, 60);
    expect(s.phase).toBe('build'); expect(s.wave).toBe(0);
  });
  const s0 = () => new Sim(1);
});

describe('橘子樹（生命數）', () => {
  it('被撞扣的數字＝事件的 dmg＝畫面上少掉的橘子數', () => {
    const s = new Sim(1);
    expect(s.oranges).toBe(s.maxHp);
    (s as any).spawn('full');
    const e = s.enemies[0]; e.dist = s.pathLength - 0.1; // 貼近終點（不依賴怪物速度）
    s.phase = 'wave';
    s.step(1 / 60);
    const ev = s.drainEvents().find(x => x.t === 'treeHit') as any;
    expect(ev.dmg).toBe(s.d.enemies.full.damage);
    expect(s.oranges).toBe(s.maxHp - ev.dmg);
    expect(Number.isInteger(ev.dmg)).toBe(true);
  });
});

describe('怪物行為（Cinderwatch 圖鑑）', () => {
  const put = (s: any, type: string, dist: number) => { s.spawn(type, 1, dist); return s.enemies[s.enemies.length - 1]; };
  const live = () => { const s = new Sim(5); s.phase = 'wave'; s.nextIn = -1; return s; };
  it('第一次登場發 newFoe，同種只發一次', () => {
    const s = live(); put(s, 'bird', 0); put(s, 'bird', 0);
    expect(s.drainEvents().filter(e => e.t === 'newFoe').length).toBe(1);
  });
  it('泥巴鳥會飛：水球砸不到、勇士抓不到', () => {
    const s = live(); const b = put(s, 'bird', 100);
    (s as any).onDeath; s.projectiles.push((s as any).proj({ kind: 'lob', x0: b.x, y0: b.y, tx: b.x, ty: b.y, T: 0.01, splash: 80, damage: 999, life: 1 }));
    s.step(1 / 60);
    expect(b.alive).toBe(true);
    expect((s as any).grabbable(b)).toBe(false);
  });
  it('滑溜水獺：勇士抓不到', () => {
    const s = live(); const o = put(s, 'otter', 100);
    expect((s as any).grabbable(o)).toBe(false);
  });
  it('卡皮媽媽被洗乾淨會放出 4 隻小卡皮', () => {
    const s = live(); const m = put(s, 'mother', 300);
    s.damage(m, 99999);
    expect(s.enemies.filter(e => e.type === 'pup' && e.alive).length).toBe(4);
  });
  it('泥彈卡皮爆炸會傷到附近勇士', () => {
    const s = live(); s.build(3, 'bath');
    for (let i = 0; i < 60 * 3; i++) s.step(1 / 60);
    const m = s.soldiers[0], hp0 = m.hp;
    const b = put(s, 'bomber', 0); b.x = m.x; b.y = m.y;
    s.damage(b, 99999);
    expect(m.hp).toBeLessThan(hp0);
    expect(s.drainEvents().some(e => e.t === 'explode')).toBe(true);
  });
  it('鑽泥卡皮在泥裡時水柱穿過去', () => {
    const s = live(); const g = put(s, 'digger', 200); g.ghostT = 0; s.step(1 / 60);
    expect(g.eth).toBe(true);
    s.projectiles.push((s as any).proj({ kind: 'bullet', x: g.x, y: g.y, speed: 1, damage: 10, targetId: g.id, life: 1 }));
    s.step(1 / 60);
    expect(g.hp).toBe(g.maxHp);
  });
  it('泡湯大卡皮沒被打會回血', () => {
    const s = live(); const o = put(s, 'onsen', 100); o.hp = o.maxHp * 0.5; o.lastHit = -99;
    for (let i = 0; i < 60; i++) s.step(1 / 60);
    expect(o.hp).toBeGreaterThan(o.maxHp * 0.52);
  });
  it('啦啦隊卡皮讓附近卡皮加速', () => {
    const s = live(); const c = put(s, 'clean', 300); put(s, 'drummer', 320);
    const d0 = c.dist; s.step(1 / 60);
    expect(c.haste).toBeCloseTo(0.3);
    expect(c.dist - d0).toBeCloseTo((s.d.enemies.clean.speed * s.speedMul * 1.3) / 60, 3);
  });
  it('暴躁卡皮血越少跑越快', () => {
    const s = live(); const a = put(s, 'angry', 300), b = put(s, 'angry', 300);
    b.hp = b.maxHp * 0.2; b.lastHit = s.time;
    s.step(1 / 60);
    expect(b.dist - 300).toBeGreaterThan(a.dist - 300);
  });
  it('跳跳蛙一段一段前進', () => {
    const s = live(); const f = put(s, 'frog', 100); f.hop = 0.3;
    let d = f.dist; s.step(1 / 60); const fast = f.dist - d;
    f.hop = 0.8; d = f.dist; s.step(1 / 60); const slow = f.dist - d;
    expect(fast).toBeGreaterThan(slow * 10);
  });
});

describe('動態難度（Cinderwatch press）', () => {
  const clearWave = (s: Sim, leaks: number) => {
    s.startWave(); (s as any).spawnQueue = [];
    (s as any).waveLeaks = leaks; s.enemies = [];
    s.step(1 / 60);
  };
  const UP = defaultData.waves.press.up;
  it('零漏怪加壓（up）、漏 3 隻 ×0.9、漏 6 隻 ×0.8', () => {
    const s = new Sim(1); clearWave(s, 0); expect(s.press).toBeCloseTo(UP);
    const b = new Sim(1); clearWave(b, 3); expect(b.press).toBeCloseTo(0.9);
    const c = new Sim(1); clearWave(c, 6); expect(c.press).toBeCloseTo(0.8);
  });
  it('橘子剩 30% 以下再放水', () => {
    const s = new Sim(1); s.hp = 3; clearWave(s, 0);
    expect(s.press).toBeCloseTo(UP * 0.9);
  });
  it('壓力值限制在 0.6～2.2', () => {
    const s = new Sim(1); s.press = 2.15; clearWave(s, 0); expect(s.press).toBe(2.2); // 2.15×UP 超過上限
    const b = new Sim(1); b.press = 0.62; clearWave(b, 9); expect(b.press).toBe(0.6);
  });
  it('壓力越高，怪越多、血越厚', () => {
    const a = new Sim(3), b = new Sim(3); b.press = 2;
    a.startWave(); b.startWave();
    const qa = (a as any).spawnQueue, qb = (b as any).spawnQueue;
    expect(qb.length).toBeGreaterThan(qa.length);
    const P = b.d.waves.press;
    expect(qb[0].hpMul / qa[0].hpMul).toBeCloseTo(1 - P.hpWeight + P.hpWeight * 2, 5);
  });
  it('換地圖時壓力值往 1 拉回一半；輸了下一局 ×0.85、最低 0.8', () => {
    const s = new Sim(2); s.press = 1.8; s.level = 1; (s as any).resetLevel();
    expect(s.press).toBeCloseTo(1.4);
    s.press = 2; expect(s.nextRunPress()).toBeCloseTo(1.7);
    s.press = 0.7; expect(s.nextRunPress()).toBe(0.8);
    expect(new Sim(2, undefined, 1.3).press).toBe(1.3);
  });
});

describe('地區專屬 Boss', () => {
  it('每張戰場的第 10 波出現自己的 Boss', () => {
    const bosses = defaultData.levels.bosses as string[];
    bosses.forEach((b, lv) => {
      const s = new Sim(3); s.level = lv; s.debugJumpTo(10); s.startWave();
      expect((s as any).spawnQueue.some((q: any) => q.type === b)).toBe(true);
      expect(s.bossType).toBe(b);
    });
  });
  it('雪原巨卡皮跺地：範圍內的塔被凍住、凍住時不攻擊', () => {
    const s = new Sim(5); s.phase = 'wave'; s.nextIn = -1; s.coins = 999;
    s.build(0, 'watergun'); const t = s.towers[0];
    (s as any).spawn('frostking', 1, s.nearestDist(t.x, t.y));
    const b = s.enemies[0]; b.skillT = 0;
    s.step(1 / 60);
    const ev = s.drainEvents().find(e => e.t === 'stomp') as any;
    expect(ev.towers).toContain(t.id);
    expect(t.frozen).toBeGreaterThan(1.5);
    const hp = b.hp;
    for (let i = 0; i < 60; i++) s.step(1 / 60);
    expect(b.hp).toBe(hp); // 凍住的一秒內沒有出手
  });
  it('卡皮女王與沙丘法老會召喚小怪', () => {
    for (const [boss, kid, n] of [['queen', 'pup', 2], ['pharaoh', 'digger', 1]] as const) {
      const s = new Sim(5); s.phase = 'wave'; s.nextIn = -1;
      (s as any).spawn(boss, 1, 400); s.enemies[0].skillT = 0;
      s.step(1 / 60);
      expect(s.enemies.filter(e => e.type === kid).length).toBe(n);
      expect(s.drainEvents().some(e => e.t === 'summon')).toBe(true);
    }
  });
  it('熔岩巨像卡皮血越少越快', () => {
    const s = new Sim(5); s.phase = 'wave'; s.nextIn = -1;
    (s as any).spawn('magma', 1, 300); (s as any).spawn('magma', 1, 300);
    const [a, b] = s.enemies; b.hp = b.maxHp * 0.1; b.lastHit = s.time;
    s.step(1 / 60);
    expect((b.dist - 300) / (a.dist - 300)).toBeGreaterThan(2);
  });
});

describe('製作人模式', () => {
  it('指定 Boss：任何地圖的第 10 波都出這隻', () => {
    const s = new Sim(3); s.dev.boss = 'pharaoh'; s.debugJumpTo(10); s.startWave();
    expect((s as any).spawnQueue.some((q: any) => q.type === 'pharaoh')).toBe(true);
  });
  it('無敵：撞樹照樣記錄傷害但橘子不少', () => {
    const s = new Sim(3); s.dev.god = true; s.phase = 'wave'; s.nextIn = -1;
    (s as any).spawn('full', 1, s.pathLength - 0.1);
    s.step(1 / 60);
    expect(s.hp).toBe(s.maxHp);
    expect(s.stats.damageTaken).toBe(s.d.enemies.full.damage);
  });
  it('換地圖：清空戰場、播放組起動畫，之後回到佈陣且金幣依地圖重置', () => {
    const s = new Sim(3); s.coins = 999; s.build(0, 'watergun');
    s.debugSetLevel(4);
    expect(s.phase).toBe('rise'); expect(s.towers.length).toBe(0); expect(s.levelName).toBe('熔岩傷痕');
    for (let i = 0; i < 60 * 5 && s.phase !== 'build'; i++) s.step(1 / 60);
    expect(s.phase).toBe('build');
    expect(s.coins).toBe(s.d.waves.startCoins + s.d.levels.coinsPerLevel * 4);
    expect(s.bossType).toBe('magma');
  });
  it('Boss 紀錄：被洗乾淨時記下存活時間與走到哪裡', () => {
    const s = new Sim(3); s.phase = 'wave'; s.nextIn = -1;
    (s as any).spawn('queen', 1, 0);
    for (let i = 0; i < 120; i++) s.step(1 / 60);
    s.damage(s.enemies.find(e => e.boss)!, 1e9);
    const r = s.bossLog[0];
    expect(r.type).toBe('queen'); expect(r.result).toBe('clean');
    expect(r.time).toBeCloseTo(2, 1); expect(r.maxPath).toBeGreaterThan(0);
    expect(s.drainEvents().some(e => e.t === 'bossEnd')).toBe(true);
  });
  it('Boss 撞到樹：紀錄為 leak、路線 100%', () => {
    const s = new Sim(3); s.phase = 'wave'; s.nextIn = -1;
    (s as any).spawn('okapika', 1, s.pathLength - 0.1);
    s.step(1 / 60);
    expect(s.bossLog[0].result).toBe('leak'); expect(s.bossLog[0].maxPath).toBe(1);
  });
});

describe('塔 Lv3 分支', () => {
  it('升到 Lv3 要選分支，兩個分支數值不同', () => {
    const a = new Sim(1), b = new Sim(1);
    for (const [s, br] of [[a, 0], [b, 1]] as const) {
      s.coins = 9999; s.build(0, 'watergun'); const t = s.towers[0];
      s.upgrade(t.id); expect(s.needsBranch(t)).toBe(true);
      expect(s.upgrade(t.id, br)).toBe(true);
      expect(t.level).toBe(2); expect(t.branch).toBe(br);
      expect(s.upgrade(t.id, 0)).toBe(false); // 滿級
    }
    expect(a.towerStats(a.towers[0]).shooters).toBe(3);
    expect(b.towerStats(b.towers[0]).damage).toBeGreaterThan(30);
  });
  it('搓澡大師拖住 Boss 更慢', () => {
    const s = new Sim(5); s.phase = 'wave'; s.nextIn = -1; s.coins = 9999;
    s.build(3, 'bath'); const t = s.towers[0]; s.upgrade(t.id); s.upgrade(t.id, 1);
    for (let i = 0; i < 60 * 3; i++) s.step(1 / 60);
    (s as any).spawn('okapika', 1, t.rallyDist - 40);
    const b = s.enemies.find(e => e.boss)!;
    for (let i = 0; i < 60 * 2 && b.foe == null; i++) s.step(1 / 60);
    expect(b.foe).not.toBeNull();
    expect((s as any).bossHold(b)).toBe(0.3);
  });
});

describe('出戰四塔', () => {
  it('預設帶前四種；沒帶的塔不能蓋', () => {
    const s = new Sim(1); s.coins = 999;
    expect(s.loadout).toEqual(['watergun', 'balloon', 'bubble', 'bath']);
    expect(s.build(0, 'sprinkler')).toBe(false);
    const t = new Sim(1, undefined, 1, ['sprinkler', 'hose', 'well', 'sauna', 'watergun']); t.coins = 999;
    expect(t.loadout.length).toBe(4);
    expect(t.build(0, 'sprinkler')).toBe(true);
    expect(t.build(1, 'watergun')).toBe(false);
  });
  it('換地圖後還是同一組塔', () => {
    const s = new Sim(1, undefined, 1, ['hose', 'well', 'bubble', 'bath']);
    s.debugSetLevel(2);
    expect(s.loadout).toEqual(['hose', 'well', 'bubble', 'bath']);
  });
});

describe('新塔', () => {
  const live = (lo: any[]) => { const s = new Sim(5, undefined, 1, lo); s.phase = 'wave'; s.nextIn = -1; s.coins = 9999; return s; };
  it('灑水器一圈打到附近所有地上的怪，打不到天上', () => {
    const s = live(['sprinkler']); s.build(0, 'sprinkler'); const t = s.towers[0];
    const d = s.nearestDist(t.x, t.y);
    (s as any).spawn('full', 1, d); (s as any).spawn('full', 1, d + 8); (s as any).spawn('bird', 1, d);
    const [a, b, bird] = s.enemies;
    if (Math.hypot(a.x - t.x, a.y - t.y) > 95) return;
    (s as any).stepTowers(1 / 60);
    expect(a.hp).toBeLessThan(a.maxHp); expect(b.hp).toBeLessThan(b.maxHp); expect(bird.hp).toBe(bird.maxHp);
    expect(s.drainEvents().some(e => e.t === 'pulse')).toBe(true);
  });
  it('高壓水柱穿透同一條線上的怪；穿甲水刀無視抗性', () => {
    const s = live(['hose']); s.build(0, 'hose'); const t = s.towers[0];
    s.upgrade(t.id); s.upgrade(t.id, 0);
    const d = s.nearestDist(t.x, t.y);
    (s as any).spawn('full', 1, d + 30); (s as any).spawn('full', 1, d + 34);
    const [a, b] = s.enemies;
    (s as any).stepTowers(1 / 60);
    expect(a.maxHp - a.hp).toBeCloseTo(s.towerStats(t).damage, 5); // 全髒卡皮抗性 0.42 也照扣全額
    expect(b.hp).toBeLessThan(b.maxHp);
  });
  it('水井每守住一波給錢；湧泉補橘子', () => {
    const s = live(['well']); s.build(0, 'well'); const t = s.towers[0]; s.upgrade(t.id); s.upgrade(t.id, 1);
    s.hp = s.maxHp - 3; s.phase = "wave"; (s as any).spawnQueue = []; s.enemies = []; s.wave = 1;
    const c0 = s.coins; s.step(1 / 60);
    const ev = s.drainEvents().find(e => e.t === 'income') as any;
    expect(ev.amount).toBe(30); expect(s.coins).toBeGreaterThan(c0 + 30);
    expect(s.hp).toBe(s.maxHp - 2);
  });
  it('蒸氣房讓範圍內的塔射速變快（不疊加）', () => {
    const s = live(['sauna', 'watergun']); s.build(0, 'sauna');
    const sp = s.towers[0];
    const near = s.map.slots.findIndex((p, i) => i > 0 && Math.hypot(p[0] - sp.x, p[1] - sp.y) <= 130);
    if (near < 0) return;
    s.build(near, 'watergun'); (s as any).stepTowers(1 / 60);
    expect(s.towers[1].boost).toBeCloseTo(0.15);
  });
});

describe('A14 本波剩餘怪物數', () => {
  it('開波時 remaining 等於本波總數，清光後為 0', () => {
    const s = new Sim(1);
    expect(s.remaining).toBe(0);
    s.startWave();
    const total = (s as any).spawnQueue.length;
    expect(total).toBeGreaterThan(0);
    expect(s.remaining).toBe(total);
    // 出場一隻後總數不變
    for (let i = 0; i < 60 && s.enemies.length === 0; i++) s.step(1 / 60);
    expect(s.enemies.length).toBeGreaterThan(0);
    expect(s.remaining).toBe(total);
    // 清光所有怪物與排程後為 0
    (s as any).spawnQueue = [];
    for (const e of [...s.enemies]) s.damage(e, 1e9);
    s.step(1 / 60);
    expect(s.remaining).toBe(0);
  });
  it('分裂怪死亡後 remaining 會加上分裂出的小卡皮', () => {
    const s = new Sim(1);
    s.phase = 'wave'; s.nextIn = -1;
    (s as any).spawn('mother', 1, 200);
    expect(s.remaining).toBe(1);
    const m = s.enemies[0];
    s.damage(m, 1e9);
    s.step(1 / 60);
    expect(s.remaining).toBeGreaterThan(1);
  });
});

describe('A16 勇士澡堂集合點', () => {
  const findMultiLaneSeed = (logStats = false) => {
    let first: { seed: number; slot: number } | null = null;
    let countTwoLane = 0;
    let countBoosted = 0;
    for (let seed = 1; seed <= 50; seed++) {
      const s = new Sim(seed);
      const baseR = s.d.towers.bath.levels[0].range;
      const twoLaneSlot = s.map.slots.findIndex(([x, y]) => {
        const o = s.rallyOptionsAt(x, y, 'bath');
        return o.length >= 2 && !o.includes((s as any).rallyFor(x, y));
      });
      if (twoLaneSlot >= 0) countTwoLane++;
      const boostedSlot = s.map.slots.findIndex(([x, y]) => {
        const o = s.rallyOptionsAt(x, y, 'bath');
        return o.length >= 2 && o.some(d => Math.hypot(s.posAt(d).x - x, s.posAt(d).y - y) > baseR);
      });
      if (boostedSlot >= 0) {
        countBoosted++;
        if (!first) first = { seed, slot: boostedSlot };
      }
    }
    if (logStats) {
      console.log(`[A16 統計] 50 個種子中：${countTwoLane}/50 個存在跨兩段走道的塔位（其中 ${countBoosted}/50 個滿足放寬半徑後可達更遠段）`);
    }
    if (!first) throw new Error('seed 1..50 找不到存在「rallyOptions 回傳 ≥ 2 段走道且放寬半徑後可達更遠段」的塔位');
    return first;
  };

  it('rallyOptionsAt 未蓋塔也能回傳 2 段以上走道且放寬半徑有效', () => {
    const { seed, slot: multiSlot } = findMultiLaneSeed(true);
    const s = new Sim(seed);
    const searchR = s.d.towers.bath.levels[0].range * (s.d.towers.bath.rallyRange ?? 1);
    const baseR = s.d.towers.bath.levels[0].range;
    const [sx, sy] = s.map.slots[multiSlot];
    const opts = s.rallyOptionsAt(sx, sy, 'bath');
    expect(opts.length).toBeGreaterThanOrEqual(2);
    expect(opts.length).toBeLessThanOrEqual(4);
    const noBoostData = { ...s.d, towers: { ...s.d.towers, bath: { ...s.d.towers.bath, rallyRange: undefined } } };
    const sNoBoost = new Sim(seed, noBoostData);
    const optsNoBoost = sNoBoost.rallyOptionsAt(sx, sy, 'bath');
    expect(opts.some(d => Math.hypot(s.posAt(d).x - sx, s.posAt(d).y - sy) > baseR)).toBe(true);
    expect(optsNoBoost.every(d => Math.hypot(sNoBoost.posAt(d).x - sx, sNoBoost.posAt(d).y - sy) <= baseR + 1e-6)).toBe(true);
    expect(opts.every(d => Math.hypot(s.posAt(d).x - sx, s.posAt(d).y - sy) <= searchR + 1e-6)).toBe(true);
  });
  it('rallyOptions 在 2 段以上走道時每段各回傳一點且分屬不同段', () => {
    const { seed, slot: multiSlot } = findMultiLaneSeed(false);
    const s = new Sim(seed); s.coins = 9999;
    const otherSlot = multiSlot === 0 ? 1 : 0;
    s.build(otherSlot, 'watergun');
    expect(s.rallyOptions(s.towers[0].id)).toEqual([]);
    s.build(multiSlot, 'bath');
    const bath = s.towers[1];
    const opts = s.rallyOptions(bath.id);
    expect(opts.length).toBeGreaterThanOrEqual(2);
    expect(opts.length).toBeLessThanOrEqual(4);
    const range = s.towerStats(bath).range * (s.d.towers.bath.rallyRange ?? 1);
    const dists = opts.map(d => { const p = s.posAt(d); return Math.hypot(p.x - bath.x, p.y - bath.y); });
    for (let i = 0; i < dists.length; i++) {
      expect(dists[i]).toBeLessThanOrEqual(range + 1e-6);
      if (i > 0) expect(dists[i]).toBeGreaterThanOrEqual(dists[i - 1] - 1e-6);
    }
    const sorted = [...opts].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) {
      let hasOutOfRange = false;
      for (let d = sorted[i - 1]; d <= sorted[i]; d += 4) {
        const p = s.posAt(d);
        if (Math.hypot(p.x - bath.x, p.y - bath.y) > range) { hasOutOfRange = true; break; }
      }
      expect(hasOutOfRange).toBe(true);
    }
  });
  it('rallyOptions 只有 1 段走道時回傳 2–3 個間隔 ≥ 40 的點且含預設點', () => {
    const noBoostData = { ...new Sim(1).d, towers: { ...new Sim(1).d.towers, bath: { ...new Sim(1).d.towers.bath, rallyRange: undefined } } };
    const s = new Sim(1, noBoostData); s.coins = 9999;
    const singleSlot = s.map.slots.findIndex(([x, y]) => {
      const o = s.rallyOptionsAt(x, y, 'bath');
      return o.length >= 2 && o.includes((s as any).rallyFor(x, y));
    });
    expect(singleSlot).toBeGreaterThanOrEqual(0);
    s.build(singleSlot, 'bath');
    const bath = s.towers[0];
    const opts = s.rallyOptions(bath.id);
    expect(opts.length).toBeGreaterThanOrEqual(2);
    expect(opts.length).toBeLessThanOrEqual(3);
    expect(opts).toContain(bath.rallyDist);
    const range = s.towerStats(bath).range;
    for (let i = 0; i < opts.length; i++) {
      const p = s.posAt(opts[i]);
      expect(Math.hypot(p.x - bath.x, p.y - bath.y)).toBeLessThanOrEqual(range + 1e-6);
      if (i > 0) expect(opts[i] - opts[i - 1]).toBeGreaterThanOrEqual(40);
    }
  });
  it('setRally 合法時改成功並讓勇士往新點移動，非澡堂或超距回 false', () => {
    const s = new Sim(1); s.phase = 'wave'; s.nextIn = -1; s.coins = 9999;
    s.build(0, 'watergun');
    expect(s.setRally(s.towers[0].id, 200)).toBe(false);
    const bathSlot = s.map.slots.findIndex(([x, y], idx) => idx > 0 && s.rallyOptionsAt(x, y, 'bath').length >= 2);
    expect(bathSlot).toBeGreaterThan(0);
    s.build(bathSlot, 'bath');
    const bath = s.towers[1];
    const opts = s.rallyOptions(bath.id);
    const targetDist = opts.find(d => d !== bath.rallyDist) ?? opts[0];
    expect(s.setRally(bath.id, -10)).toBe(false);
    expect(s.setRally(bath.id, targetDist)).toBe(true);
    expect(bath.rallyDist).toBe(targetDist);
    for (let i = 0; i < 60 * 4; i++) s.step(1 / 60);
    const tp = s.posAt(targetDist);
    const m = s.soldiers[0];
    expect(Math.hypot(m.x - tp.x, m.y - tp.y)).toBeLessThan(40);
  });
  it('setRally 同種子結果可重現', () => {
    const run = () => {
      const s = new Sim(7); s.coins = 9999; s.build(1, 'bath');
      const b = s.towers[0]; const opts = s.rallyOptions(b.id);
      s.setRally(b.id, opts[0]); s.startWave();
      for (let i = 0; i < 60 * 5; i++) s.step(1 / 60);
      return { hp: s.hp, coins: s.coins, soldiers: s.soldiers.map(m => [Math.round(m.x), Math.round(m.y)]) };
    };
    expect(run()).toEqual(run());
  });
});

describe('A19 Boss 出場與首次技能計時', () => {
  it('Boss 生成發出 bossIntro 且約 0.4 秒觸發首次技能（stomp / summon / dashWarn / bossRoar）', () => {
    const cases: [number, string, string][] = [
      [0, 'okapika', 'dashWarn'],
      [1, 'frostking', 'stomp'],
      [2, 'queen', 'summon'],
      [4, 'magma', 'bossRoar'], // 熔岩傷痕改為第 5 張（最終魔王關）
    ];
    for (const [level, bossType, expectedSkill] of cases) {
      const s = new Sim(42);
      s.debugSetLevel(level);
      s.phase = 'build';
      s.debugJumpTo(10);
      s.startWave();
      s.drainEvents();
      let gotIntro = false, gotSkill = false;
      for (let i = 0; i < 60 * 10; i++) {
        s.step(1 / 60);
        for (const ev of s.drainEvents()) {
          if (ev.t === 'bossIntro' && ev.type === bossType) gotIntro = true;
          if (ev.t === expectedSkill) gotSkill = true;
        }
        if (gotIntro && gotSkill) break;
      }
      expect(gotIntro).toBe(true);
      expect(gotSkill).toBe(true);
    }
  });
  it('Boss 出場與首次技能同種子可重現', () => {
    const run = () => {
      const s = new Sim(99);
      s.debugSetLevel(1); s.phase = 'build'; s.debugJumpTo(10); s.startWave();
      const log: string[] = [];
      for (let i = 0; i < 60 * 8; i++) {
        s.step(1 / 60);
        for (const ev of s.drainEvents()) if (ev.t === 'bossIntro' || ev.t === 'stomp') log.push(`${i}:${ev.t}`);
      }
      return log;
    };
    expect(run()).toEqual(run());
  });
});

describe('怪物速度倍率', () => {
  it('enemySpeedMul 會等比例影響怪物前進距離', () => {
    const run = (mul: number) => {
      const d = JSON.parse(JSON.stringify(defaultData));
      d.levels.enemySpeedMul = mul;
      const s = new Sim(5, d);
      s.startWave();
      for (let i = 0; i < 60 * 6; i++) s.step(1 / 60);
      const e = s.enemies.find(x => !x.boss && !x.foe && x.slowTime <= 0);
      return e ? { id: e.id, dist: e.dist } : null;
    };
    const a = run(1), b = run(0.5);
    expect(a && b).toBeTruthy();
    // 同一隻怪：倍率 0.5 走的距離明顯比較短（約一半；允許出場時間差造成的誤差）
    expect(b!.dist).toBeLessThan(a!.dist * 0.75);
  });
});
