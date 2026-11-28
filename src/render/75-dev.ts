// 75 製作人模式：只給製作人測試用的隱藏面板（選地圖、指定 Boss、跳到第 10 波、無敵、壓力、高倍速、Boss 戰果紀錄）。
// 開啟方式：快速連點左上角「第 N 波」5 次（或網址加 #producer），輸入 PIN 後這台裝置會記住。
// 不用瀏覽器的 prompt 對話框：遊戲在 claude.ai 的框架裡跑時，對話框和網址 # 可能都會被擋。
// 這只是「藏起來」：一般玩家看不到也打不開，但懂程式的人讀原始碼仍可繞過，不是資安防護。
// 規則一律呼叫 Sim 的公開方法（debugSetLevel／debugJumpTo／dev），不直接改內部狀態。
import { BIOMES } from './30-terrain';
import type { Sim, BossRecord, EnemyType } from '../logic/sim';
import type { UI } from './72-ui';

const PIN_HASH = 0x572b6dfd; // FNV-1a('capy-producer:' + PIN)
const KEY_ON = 'capy-producer', KEY_LOG = 'capy-producer-log';
const fnv = (s: string) => { let h = 0x811c9dc5; for (const b of new TextEncoder().encode(s)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; };
const store = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* 無痕模式等情況存不了，略過 */ } },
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
  /** 面板關著也看得到的 Boss 即時數據（在 🛠 按鈕旁） */
  private mini!: HTMLDivElement;
  private cfg = { biome: 0, round: 0, boss: '' as string, god: true, press: 1, speed: 3, unlockAll: false };
  /** 由主程式提供：開局挑塔時全部塔都可選 */
  onUnlockAll: (on: boolean) => void = () => {};
  private pendingWave = 0;
  private pendingPress = false;
  private seenLog = 0;
  private lastSim: Sim | null = null;
  private log: LogRow[] = [];

  constructor(private sim: () => Sim, private ui: UI) {
    if (store.get(KEY_ON) === '1') { this.unlock(); return; }
    if (/producer/.test(location.hash + location.search)) this.askPin();
    // 隱藏入口：2 秒內連點左上角波數 5 次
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

  /** 遊戲內的 PIN 輸入框 */
  private askPin() {
    if (this.enabled || document.getElementById('devPin')) return;
    const d = document.createElement('div'); d.id = 'devPin';
    Object.assign(d.style, { position: 'fixed', inset: '0', zIndex: '80', display: 'grid', placeItems: 'center', background: 'rgba(0,0,0,.55)' });
    d.innerHTML = `<form style="background:rgba(26,28,34,.46);box-shadow:0 8px 24px rgba(0,0,0,.28);backdrop-filter:blur(14px) saturate(1.4);-webkit-backdrop-filter:blur(14px) saturate(1.4);border-radius:22px;padding:16px;color:#f4ead8;display:grid;gap:10px;width:240px">
      <b style="color:#ffd08a">🛠 製作人模式</b><input type="password" inputmode="numeric" autocomplete="off" placeholder="PIN" style="font-size:20px;padding:10px;border-radius:12px;border:0;background:rgba(0,0,0,.35);color:#fff;outline:none">
      <div style="display:flex;gap:8px"><button type="submit" style="flex:1;min-height:44px;border-radius:999px;border:0;background:rgba(255,140,40,.85);color:#fff;font-weight:800">確定</button><button type="button" style="flex:1;min-height:44px;border-radius:999px">取消</button></div>
      <small class="msg" style="color:#ff8a7a"></small></form>`;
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
#devBtn{position:fixed;left:10px;bottom:84px;z-index:60;width:48px;height:48px;border-radius:16px;border:0;background:rgba(26,28,34,.46);box-shadow:0 8px 24px rgba(0,0,0,.28);backdrop-filter:blur(14px) saturate(1.4);-webkit-backdrop-filter:blur(14px) saturate(1.4);color:#ffd08a;font-size:22px}
#devBox{position:fixed;left:8px;right:8px;top:70px;bottom:140px;z-index:61;overflow:auto;border-radius:22px;padding:12px;border:0;background:rgba(18,18,24,.62);box-shadow:0 8px 24px rgba(0,0,0,.28);backdrop-filter:blur(18px) saturate(1.3);-webkit-backdrop-filter:blur(18px) saturate(1.3);color:#f4ead8;font-size:13px;line-height:1.4}
#devBox h3{margin:0 0 8px;font-size:16px;color:#ffd08a}
#devBox .r{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 8px}
#devBox .r>span{width:40px;opacity:.75}
#devMini{position:fixed;left:64px;bottom:84px;z-index:60;max-width:calc(100% - 76px);padding:6px 10px;border-radius:14px;background:rgba(26,28,34,.46);box-shadow:0 8px 24px rgba(0,0,0,.28);backdrop-filter:blur(14px) saturate(1.4);-webkit-backdrop-filter:blur(14px) saturate(1.4);color:#f4ead8;font-size:11.5px;line-height:1.35;pointer-events:none;font-variant-numeric:tabular-nums}
#devBox button{min-width:44px;min-height:44px;padding:4px 8px;font-size:12.5px;border-radius:12px;border:0;background:rgba(255,255,255,.1);box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none;color:inherit;font:inherit}
#devBox button.on{background:#ffd08a;color:#2a1a0a;font-weight:800}
#devBox .go{background:rgba(255,140,40,.85);color:#fff;font-weight:800}
#devBox .live{margin:6px 0 10px;padding:8px;border-radius:14px;background:rgba(255,255,255,.06);font-variant-numeric:tabular-nums}
#devBox table{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}
#devBox th,#devBox td{padding:4px 3px;text-align:left;white-space:nowrap}
#devBox .leak{color:#ff8a7a}#devBox .clean{color:#9be59b}`;
    document.head.appendChild(css);
    this.btn = document.createElement('button');
    this.btn.id = 'devBtn'; this.btn.textContent = '🛠'; this.btn.setAttribute('aria-label', '製作人模式');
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
    else if (a === 'speed') { this.cfg.speed = Number(v); this.ui.speed = this.cfg.speed; this.ui.paused = false; }
    else if (a === 'coins') s.coins += 1000;
    else if (a === 'unlock') { this.cfg.unlockAll = !this.cfg.unlockAll; this.onUnlockAll(this.cfg.unlockAll); }
    else if (a === 'go') this.apply(Number(v));
    else if (a === 'clear') { this.log = []; store.set(KEY_LOG, '[]'); }
    else if (a === 'close') { this.open = false; this.box.hidden = true; return; }
    else if (a === 'off') {
      // 關閉製作人模式：清掉無敵／指定 Boss、拿掉按鈕與數據列、忘記這台裝置（要用時再連點波數 5 次）
      s.dev.god = false; s.dev.boss = null; this.onUnlockAll(false);
      try { localStorage.removeItem(KEY_ON); } catch { /* 略過 */ }
      this.enabled = false; this.open = false;
      this.btn.remove(); this.box.remove(); this.mini.remove();
      return;
    }
    this.render();
  }

  /** 套用設定：換地圖（播組起動畫），組好後跳到指定波數 */
  private apply(wave: number) {
    const s = this.sim();
    s.dev.boss = (this.cfg.boss || null) as EnemyType | null;
    s.dev.god = this.cfg.god;
    s.debugSetLevel(this.cfg.biome + this.cfg.round * BIOMES.length);
    this.pendingWave = wave; this.pendingPress = true;
    this.ui.speed = this.cfg.speed; this.ui.paused = false;
    this.open = false; this.box.hidden = true;
  }

  /** 每幀呼叫：處理換圖後的跳波、收集 Boss 紀錄、更新即時數據 */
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
    this.mini.hidden = this.open;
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
      <td class="${r.result}">${r.result === 'clean' ? '洗乾淨' : `撞樹（剩 ${pct(r.hpLeft)}）`}</td><td>${r.time.toFixed(1)}s</td><td>${pct(r.maxPath)}</td><td>${r.towers} 座／💧${r.towerSpent}</td><td>${r.press.toFixed(2)}×${r.god ? '・無敵' : ''}</td></tr>`).join('');
    this.box.innerHTML = `<h3>🛠 製作人模式</h3>
      <div class="r"><span>地圖</span>${BIOMES.map((b, i) => btn('biome', i, `${i + 1} ${b.name}`, c.biome === i)).join('')}</div>
      <div class="r"><span>輪次</span>${[0, 1, 2].map(i => btn('round', i, `第 ${i + 1} 輪`, c.round === i)).join('')}<small style="opacity:.7">（越後面怪越硬）</small></div>
      <div class="r"><span>Boss</span>${btn('boss', '', '依地圖', !c.boss)}${this.bossList(s).map(b => btn('boss', b.id, b.name, c.boss === b.id)).join('')}</div>
      <div class="r"><span>難度</span>${[0.6, 1, 1.5, 2.2].map(p => btn('press', p, `${p}×`, c.press === p)).join('')}</div>
      <div class="r"><span>其他</span>${btn('god', 0, c.god ? '無敵：開' : '無敵：關', c.god)}${btn('coins', 0, '+1000 💧', false)}${btn('unlock', 0, c.unlockAll ? '全塔可選：開' : '全塔可選：關', c.unlockAll)}${[1, 3, 5, 8].map(v => btn('speed', v, `${v}×`, c.speed === v)).join('')}</div>
      <div class="r"><button class="go" data-a="go" data-v="10">▶ 套用並直接打 Boss（第 10 波）</button><button class="go" data-a="go" data-v="1">從第 1 波開始</button><button data-a="close">收起面板</button><button data-a="off" style="background:rgba(220,70,60,.55)">關閉製作人模式</button></div>
      <div class="live"></div>
      <div class="r"><b>Boss 戰果紀錄</b><button data-a="clear">清除</button></div>
      <table><tr><th>#</th><th>地圖</th><th>Boss</th><th>結果</th><th>存活</th><th>最遠</th><th>塔</th><th>難度</th></tr>${rows || '<tr><td colspan="8" style="opacity:.6">還沒有紀錄：打一場 Boss 戰就會出現</td></tr>'}</table>`;
    this.live = this.box.querySelector('.live')!;
    this.live.innerHTML = this.liveHtml(s);
  }
}
