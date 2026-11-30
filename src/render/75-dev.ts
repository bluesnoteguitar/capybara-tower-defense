// 75 製作人模式：只給製作人測試用的隱藏面板（完全去背極簡風格）
// 開啟方式：快速連點左上角「第 N 波」5 次（或網址加 #producer），輸入 PIN 後這台裝置會記住。
import { BIOMES } from './30-terrain';
import type { Sim, BossRecord, EnemyType } from '../logic/sim';
import type { UI } from './72-ui';
import { icon } from './71-icons';

const PIN_HASH = 0x572b6dfd; // FNV-1a('capy-producer:' + PIN)
const KEY_ON = 'capy-producer', KEY_LOG = 'capy-producer-log';
const fnv = (s: string) => { let h = 0x811c9dc5; for (const b of new TextEncoder().encode(s)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; };
const store = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* 略過 */ } },
};
const esc = (t: string) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const pct = (x: number) => `${Math.round(x * 100)}%`;

interface LogRow extends BossRecord { at: number; god: boolean }

export class DevPanel {
  enabled = false;
  private open = false;
  private btn!: HTMLButtonElement;
  private box!: HTMLDivElement;
  private live!: HTMLDivElement;
  private mini!: HTMLDivElement;
  private cfg = { biome: 0, round: 0, boss: '' as string, god: true, press: 1, speed: 3, unlockAll: false, bookAll: false };
  onUnlockAll: (on: boolean) => void = () => {};
  onBookAll: (on: boolean) => void = () => {};
  private pendingWave = 0;
  private pendingPress = false;
  private seenLog = 0;
  private lastSim: Sim | null = null;
  private log: LogRow[] = [];

  constructor(private sim: () => Sim, private ui: UI) {
    if (store.get(KEY_ON) === '1') { this.unlock(); return; }
    if (/producer/.test(location.hash + location.search)) this.askPin();
    let taps: number[] = [];
    document.addEventListener('pointerdown', e => {
      if (this.enabled || !(e.target as HTMLElement).closest('#hud .hl')) return;
      const now = performance.now(); taps = [...taps.filter(t => now - t < 2000), now];
      if (taps.length >= 5) { taps = []; this.askPin(); }
    });
  }

  private unlock() {
    this.enabled = true;
    try { this.log = JSON.parse(store.get(KEY_LOG) ?? '[]'); } catch { this.log = []; }
    this.build();
  }

  /** 遊戲內的 PIN 輸入框（去背＋壓暗遮罩） */
  private askPin() {
    if (this.enabled || document.getElementById('devPin')) return;
    const d = document.createElement('div'); d.id = 'devPin';
    Object.assign(d.style, {
      position: 'fixed', inset: '0', zIndex: '80', display: 'grid', placeItems: 'center',
      background: 'var(--scrim-bg)', backdropFilter: 'var(--scrim-blur)', WebkitBackdropFilter: 'var(--scrim-blur)',
      textShadow: 'var(--field-shadow)',
    });
    d.innerHTML = `<form style="background:transparent;padding:16px;color:var(--label-1);display:grid;gap:12px;width:240px;text-align:center">
      <b style="color:var(--tint);font-size:18px;display:inline-flex;align-items:center;justify-content:center;gap:6px">${icon('gear', 18)} 製作人模式</b>
      <input type="password" inputmode="numeric" autocomplete="off" placeholder="輸入 PIN" style="font-size:20px;padding:10px;border:0;background:transparent;color:var(--label-1);outline:none;text-align:center;text-shadow:var(--field-shadow);box-shadow:0 1px 0 var(--label-3)">
      <div style="display:flex;gap:16px;justify-content:center"><button type="submit" style="min-height:44px;color:var(--tint);text-shadow:var(--tint-glow);font-weight:700">確定</button><button type="button" style="min-height:44px;color:var(--label-2)">取消</button></div>
      <small class="msg" style="color:var(--red);font-size:12px"></small></form>`;
    document.body.appendChild(d);
    const f = d.querySelector('form')!, inp = d.querySelector('input')!;
    inp.focus();
    d.querySelector('button[type=button]')!.addEventListener('click', () => d.remove());
    f.addEventListener('submit', e => {
      e.preventDefault();
      if (fnv('capy-producer:' + inp.value.trim()) === PIN_HASH) { store.set(KEY_ON, '1'); d.remove(); this.unlock(); }
      else { (d.querySelector('.msg') as HTMLElement).textContent = 'PIN 不對'; inp.value = ''; }
    });
  }

  private build() {
    const css = document.createElement('style');
    css.textContent = `
#devBtn{position:fixed;left:10px;bottom:122px;z-index:4;width:44px;height:44px;border:0;background:transparent;color:var(--tint)}
#devBtn .svg-ico{filter:var(--tint-drop)}
#devBox{position:fixed;inset:0;z-index:61;overflow:auto;padding:max(var(--s4),env(safe-area-inset-top)) var(--s4) var(--s5);border:0;background:var(--scrim-bg);backdrop-filter:var(--scrim-blur);-webkit-backdrop-filter:var(--scrim-blur);color:var(--label-1);font-size:13px;line-height:1.4;text-shadow:var(--field-shadow)}
#devBox h3{margin:0 0 var(--s3);font-size:20px;color:var(--tint);text-shadow:var(--tint-glow);display:flex;align-items:center;gap:6px}
#devBox .r{display:flex;flex-wrap:wrap;gap:var(--s2);align-items:center;margin:0 0 var(--s2)}
#devBox .r>span{width:44px;color:var(--label-2)}
#devMini{position:fixed;left:60px;bottom:122px;z-index:4;max-width:calc(100% - 72px);padding:var(--s1) var(--s2);background:transparent;color:var(--label-1);font-size:12px;line-height:1.35;pointer-events:none;font-variant-numeric:tabular-nums;text-shadow:var(--field-shadow)}
#devBox button{min-width:44px;min-height:44px;padding:var(--s1) var(--s2);font-size:13px;border:0;background:transparent;color:var(--label-2);flex-direction:row;gap:4px}
#devBox button.on{color:var(--tint);text-shadow:var(--tint-glow);font-weight:700;text-decoration:underline;text-underline-offset:4px}
#devBox .go{color:var(--tint);text-shadow:var(--tint-glow);font-weight:700;font-size:15px}
#devBox .off{color:var(--red)}
#devBox .live{margin:var(--s2) 0 var(--s3);padding:var(--s1) 0;background:transparent;font-variant-numeric:tabular-nums}
#devBox table{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}
#devBox th,#devBox td{padding:4px 3px;text-align:left;white-space:nowrap}
#devBox .leak{color:var(--red)}#devBox .clean{color:var(--green)}`;
    document.head.appendChild(css);
    this.btn = document.createElement('button');
    this.btn.id = 'devBtn'; this.btn.innerHTML = icon('gear', 22); this.btn.setAttribute('aria-label', '製作人模式');
    this.btn.onclick = () => { this.open = !this.open; this.box.hidden = !this.open; this.render(); };
    this.box = document.createElement('div'); this.box.id = 'devBox'; this.box.hidden = true;
    this.box.addEventListener('click', e => this.act((e.target as HTMLElement).closest('button')));
    this.mini = document.createElement('div'); this.mini.id = 'devMini';
    document.body.append(this.btn, this.box, this.mini);
  }

  private bossList(s: Sim) {
    const ids: string[] = s.d.levels.bosses;
    return ids.map(id => ({ id, name: (s.d.enemies[id].name as string).split(' ').pop()! }));
  }

  private act(b: HTMLButtonElement | null) {
    if (!b) return;
    const s = this.sim(), a = b.dataset.a, v = b.dataset.v ?? '';
    if (a === 'biome') this.cfg.biome = Number(v);
    else if (a === 'round') this.cfg.round = Number(v);
    else if (a === 'boss') this.cfg.boss = v;
    else if (a === 'press') this.cfg.press = Number(v);
    else if (a === 'god') { this.cfg.god = !this.cfg.god; s.dev.god = this.cfg.god; }
    else if (a === 'coins') s.coins += 1000;
    else if (a === 'unlock') { this.cfg.unlockAll = !this.cfg.unlockAll; this.onUnlockAll(this.cfg.unlockAll); }
    else if (a === 'book') { this.cfg.bookAll = !this.cfg.bookAll; this.onBookAll(this.cfg.bookAll); }
    else if (a === 'go') this.apply(Number(v));
    else if (a === 'clear') { this.log = []; store.set(KEY_LOG, '[]'); }
    else if (a === 'close') { this.open = false; this.box.hidden = true; return; }
    else if (a === 'off') {
      s.dev.god = false; s.dev.boss = null; this.onUnlockAll(false);
      try { localStorage.removeItem(KEY_ON); } catch { /* 略過 */ }
      this.enabled = false; this.open = false;
      this.btn.remove(); this.box.remove(); this.mini.remove();
      return;
    }
    this.render();
  }

  private apply(wave: number) {
    const s = this.sim();
    s.dev.boss = (this.cfg.boss || null) as EnemyType | null;
    s.dev.god = this.cfg.god;
    s.debugSetLevel(this.cfg.biome + this.cfg.round * BIOMES.length);
    this.pendingWave = wave; this.pendingPress = true;
    this.ui.speed = this.cfg.speed; this.ui.paused = false;
    this.open = false; this.box.hidden = true;
  }

  update() {
    if (!this.enabled) return;
    const s = this.sim();
    if (s !== this.lastSim) { this.lastSim = s; this.seenLog = 0; s.dev.god = this.cfg.god; if (this.cfg.boss) s.dev.boss = this.cfg.boss as EnemyType; }
    if (s.phase === 'build' && (this.pendingWave || this.pendingPress)) {
      if (this.pendingPress) { s.press = this.cfg.press; this.pendingPress = false; }
      if (this.pendingWave > 1) s.debugJumpTo(this.pendingWave);
      this.pendingWave = 0;
    }
    while (this.seenLog < s.bossLog.length) {
      this.log.unshift({ ...s.bossLog[this.seenLog++], at: Date.now(), god: s.dev.god });
      this.log = this.log.slice(0, 40);
      store.set(KEY_LOG, JSON.stringify(this.log));
      if (this.open) this.render();
    }
    const html = this.liveHtml(s);
    if (this.open && this.live) this.live.innerHTML = html;
    if (this.mini.innerHTML !== html) this.mini.innerHTML = html;
    const modal = !document.getElementById('loadout')?.hidden || !document.getElementById('overlay')?.hidden;
    this.mini.hidden = this.open || modal;
    this.btn.hidden = this.open || modal;
  }

  private liveHtml(s: Sim) {
    const b = s.enemies.find(e => e.boss);
    const name = s.d.enemies[s.bossType].name;
    if (!b) return `本張地圖 Boss：<b>${esc(name)}</b>・第 ${s.wave}/${s.totalWaves} 波・難度 ${s.press.toFixed(2)}×${s.dev.god ? '・無敵' : ''}`;
    const def = s.d.enemies[b.type], skill = def.stomp || def.summon ? `・技能 ${Math.max(0, b.skillT).toFixed(1)} 秒` : '';
    return `<b>${esc(def.name)}</b>　血量 ${Math.ceil(b.hp)}/${Math.ceil(b.maxHp)}（${pct(b.hp / b.maxHp)}）<br>路線 ${pct(b.dist / s.pathLength)}${skill}${b.foe != null ? '・被勇士拖住' : ''}${b.eth ? '・鑽泥中' : ''}`;
  }

  private render() {
    if (!this.open) return;
    const s = this.sim(), c = this.cfg;
    const btn = (a: string, v: string | number, label: string, on: boolean) => `<button data-a="${a}" data-v="${v}" class="${on ? 'on' : ''}">${esc(label)}</button>`;
    const rows = this.log.map((r, i) => `<tr><td>${this.log.length - i}</td><td>${esc(r.mapName)}${r.level >= BIOMES.length ? `（第 ${Math.floor(r.level / BIOMES.length) + 1} 輪）` : ''}</td><td>${esc(s.d.enemies[r.type]?.name ?? r.type)}</td>
      <td class="${r.result}">${r.result === 'clean' ? '洗乾淨' : `撞樹（剩 ${pct(r.hpLeft)}）`}</td><td>${r.time.toFixed(1)}s</td><td>${pct(r.maxPath)}</td><td>${r.towers} 座／${icon('coin', 12)}${r.towerSpent}</td><td>${r.press.toFixed(2)}×${r.god ? '・無敵' : ''}</td></tr>`).join('');
    this.box.innerHTML = `<h3>${icon('gear', 18)} 製作人模式</h3>
      <div class="r"><span>地圖</span>${BIOMES.map((b, i) => btn('biome', i, `${i + 1} ${b.name}`, c.biome === i)).join('')}</div>
      <div class="r"><span>輪次</span>${[0, 1, 2].map(i => btn('round', i, `第 ${i + 1} 輪`, c.round === i)).join('')}<small style="color:var(--label-2);font-size:12px">（越後面怪越硬）</small></div>
      <div class="r"><span>Boss</span>${btn('boss', '', '依地圖', !c.boss)}${this.bossList(s).map(b => btn('boss', b.id, b.name, c.boss === b.id)).join('')}</div>
      <div class="r"><span>難度</span>${[0.6, 1, 1.5, 2.2].map(p => btn('press', p, `${p}×`, c.press === p)).join('')}</div>
      <div class="r"><span>其他</span>${btn('god', 0, c.god ? '無敵：開' : '無敵：關', c.god)}<button data-a="coins" data-v="0">+1000 ${icon('coin', 12)}</button>${btn('unlock', 0, c.unlockAll ? '全塔可選：開' : '全塔可選：關', c.unlockAll)}${btn('book', 0, c.bookAll ? '圖鑑全開：開' : '圖鑑全開：關', c.bookAll)}${[1, 3, 5, 8].map(v => btn('speed', v, `${v}×`, c.speed === v)).join('')}</div>
      <div class="r"><button class="go" data-a="go" data-v="${s.totalWaves}">${icon('play', 15)} 套用並直接打 Boss（第 ${s.totalWaves} 波）</button><button class="go" data-a="go" data-v="1">從第 1 波開始</button><button data-a="close">收起面板</button><button class="off" data-a="off">關閉製作人模式</button></div>
      <div class="live"></div>
      <div class="r"><b>Boss 戰果紀錄</b><button data-a="clear">清除</button></div>
      <table><tr><th>#</th><th>地圖</th><th>Boss</th><th>結果</th><th>存活</th><th>最遠</th><th>塔</th><th>難度</th></tr>${rows || '<tr><td colspan="8" style="color:var(--label-2)">還沒有紀錄：打一場 Boss 戰就會出現</td></tr>'}</table>`;
    this.live = this.box.querySelector('.live')!;
    this.live.innerHTML = this.liveHtml(s);
  }
}
