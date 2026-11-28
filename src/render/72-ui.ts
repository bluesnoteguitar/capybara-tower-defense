// 72 介面：完全去背極簡風格，數字與圖示直接浮在戰場上，點塔位時選單浮在塔旁邊
import type { Sim, TowerType } from '../logic/sim';
import { isUserMuted, toggleUserMute } from '../audio/80-audio';
import { icon } from './71-icons';

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const $ = (id: string) => document.getElementById(id)!;

/** 塔的像素小圖示（12×12，程式畫出來的 SVG，不用圖檔） */
const PAL: Record<string, string> = { B: '#3fa9f5', b: '#9ad8ff', w: '#e8f7ff', o: '#ff9800', d: '#86592f', g: '#9aa0a6', G: '#5f666c', p: '#f0a0dc', y: '#ffe066', r: '#d63638', f: '#7fb069' };
const ICONS: Record<string, string[]> = {
  watergun: ['............', '........b...', '..oo.....b.b', '.oooo.......', '.oooo......b', 'BBBBBBBBBw..', 'BBBBBBBBBw..', 'BBB.........', '.dd.........', '.dd.........', '.dd.........', '............'],
  balloon: ['......bbb...', '.....bBBBb..', '.....bBBBb..', '......bBb...', '.......y....', '...GGG.y....', '..GgggG.....', '..GgggG.....', '.GGgggGG....', '.dddddddd...', '.d.d..d.d...', '............'],
  bubble: ['....www.....', '...wbbbw..p.', '...wbwbw.p.p', '...wbbbw..p.', '....www.....', '.....g......', '....ggg.....', '....gpg.....', '....ggg.....', '....ggg.....', '...GGGGG....', '..GGGGGGG...'],
  bath: ['.y..........', '..y.........', '...y........', '..BByBBBBB..', '..BBByBBBB..', '..BwwByBBB..', '..BBBBBdBB..', '...BBBBBd...', '...BBBBB.d..', '....BBB.....', '.....B......', '............'],
  sprinkler: ['............', '......b.....', '...b..b..b..', '.b..b.b.b..b', '....bbbbb...', '......G.....', '......G.....', '....fGfGf...', '...fffffff..', '..fffffffff.', '............', '............'],
  hose: ['............', '............', '.....bb.....', '....BBBBBBBB', '....BBBBBBBB', '....rBrrrr..', '....rrrrrr..', '....rrrrrr..', '...grrrrrrg.', '....rrrrrr..', '...GGGGGGGG.', '............'],
  well: ['............', '....dddd....', '...dddddd...', '..dddddddd..', '....d..d....', '....dBBd....', '...GGGGGG...', '...GggggG...', '...GggggG...', '...GGGGGG...', '............', '............'],
  sauna: ['....w..w....', '..w..ww..w..', '....dddd....', '...dddddd...', '..dddddddd..', '..ddoooo dd.'.replace(' ', ''), '..ddoooodd..', '..ddoooo dd.'.replace(' ', ''), '..GGGGGGGG..', '............', '............', '............'],
};
export function towerIcon(type: string, px = 36) {
  const rows = ICONS[type] ?? [];
  let r = '';
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (PAL[ch]) r += `<rect x="${x}" y="${y}" width="1" height="1" fill="${PAL[ch]}"/>`; }));
  return `<svg class="ico" viewBox="0 0 12 12" width="${px}" height="${px}" shape-rendering="crispEdges" aria-hidden="true">${r}</svg>`;
}

const KEY_AP = 'capy-autopause';
const loadAutoPause = () => { try { return localStorage.getItem(KEY_AP) !== '0'; } catch { return true; } };
const saveAutoPause = (on: boolean) => { try { localStorage.setItem(KEY_AP, on ? '1' : '0'); } catch {} };

export class UI {
  selected: number | null = null;
  /** 建塔選單：第一次點＝看說明與射程，再點一次＝蓋下去 */
  pending: TowerType | null = null;
  pendingRally: number | null = null;
  speed = 1;
  paused = false;
  autoPause = loadAutoPause();
  private autoPaused = false;
  /** 正在調整集合點的澡堂 id */
  rallyTowerId: number | null = null;
  private rallyPick = false;
  /** 放棄重來確認畫面 */
  quitConfirm = false;
  private key = '';
  private hudKey = '';
  private rallyKey = '';
  private hud = $('hud');
  private menu = $('menu');
  private dock = $('dock');
  private overlay = $('overlay');
  private rallyEl = $('rally');
  private floats = $('floats');
  private bannerEl = $('banner');
  private hint = $('hint');
  private lastPhase = '';
  onRestart = () => {};
  onResetView = () => {};
  onSelectChange: (slot: number | null) => void = () => {};
  /** 由主迴圈提供：第 i 個塔位頂面、與路徑距離 dist 在螢幕上的位置 */
  slotScreen: (i: number) => number[] = () => [0, 0];
  distScreen: (dist: number) => number[] = () => [0, 0];

  constructor(private sim: () => Sim) {
    const click = (e: Event) => {
      const b = (e.target as HTMLElement).closest('[data-a]') as HTMLElement | null;
      if (!b || b.hasAttribute('disabled')) return;
      e.stopPropagation();
      this.act(b.dataset.a!, b.dataset.v ?? '');
    };
    for (const el of [this.hud, this.menu, this.dock, this.overlay, this.rallyEl]) el.addEventListener('click', click);
  }

  private closeMenu() {
    if (this.selected == null && this.rallyTowerId == null) return;
    this.selected = null; this.pending = null; this.pendingRally = null; this.rallyTowerId = null; this.rallyPick = false;
    if (this.autoPaused) { this.paused = false; this.autoPaused = false; }
    this.onSelectChange(null);
  }

  private act(a: string, v: string) {
    const s = this.sim();
    const sel = this.selected != null ? s.towerAt(this.selected) : null;
    if (a === 'build' && this.selected != null) {
      if (this.pending !== v) {
        this.pending = v as TowerType;
        if (s.d.towers[this.pending].kind === 'barracks') {
          const [sx, sy] = s.map.slots[this.selected];
          const opts = s.rallyOptionsAt(sx, sy, this.pending);
          this.pendingRally = opts[0] ?? null;
        } else this.pendingRally = null;
      } else if (s.build(this.selected, v as TowerType)) {
        this.hint.classList.add('gone');
        const built = s.towerAt(this.selected);
        if (built && s.d.towers[built.type].kind === 'barracks') {
          const opts = s.rallyOptions(built.id);
          const multi = this.isMultiLane(s, built.x, built.y, built.type, s.towerStats(built).range, opts);
          if (multi && this.pendingRally != null) { s.setRally(built.id, this.pendingRally); this.closeMenu(); }
          else if (!multi) { this.rallyTowerId = built.id; this.selected = null; this.pending = null; this.pendingRally = null; }
          else this.closeMenu();
        } else this.closeMenu();
      }
    }
    else if (a === 'pickRally' && this.selected != null) { this.pendingRally = Number(v); }
    else if (a === 'rally' && sel) {
      const opts = s.rallyOptions(sel.id);
      const multi = this.isMultiLane(s, sel.x, sel.y, sel.type, s.towerStats(sel).range, opts);
      this.rallyTowerId = sel.id;
      if (multi) this.rallyPick = true;
      else { this.selected = null; this.pending = null; this.rallyPick = false; }
    }
    else if (a === 'setRally' && this.rallyTowerId != null) {
      s.setRally(this.rallyTowerId, Number(v));
      this.closeMenu();
    }
    else if (a === 'up' && sel) { if (s.upgrade(sel.id, Number(v || 0))) this.closeMenu(); }
    else if (a === 'sell' && sel) { s.sell(sel.id); this.closeMenu(); }
    else if (a === 'wave') { const b = s.callEarly(); if (b > 0) this.toast(`提早叫波 +${b} 水滴`); this.closeMenu(); }
    else if (a === 'speed') { this.speed = this.speed % 3 + 1; this.paused = false; this.autoPaused = false; this.quitConfirm = false; }
    else if (a === 'pause') this.togglePause();
    else if (a === 'autoPause') { this.autoPause = !this.autoPause; saveAutoPause(this.autoPause); }
    else if (a === 'mute') toggleUserMute();
    else if (a === 'restart') { this.quitConfirm = false; this.autoPaused = false; this.onRestart(); }
    else if (a === 'resume') { this.paused = false; this.autoPaused = false; this.quitConfirm = false; }
    else if (a === 'cancelQuit') { this.quitConfirm = false; }
    else if (a === 'quit') {
      if (!this.quitConfirm) this.quitConfirm = true;
      else { this.paused = false; this.autoPaused = false; this.quitConfirm = false; this.onRestart(); }
    }
    else if (a === 'view') this.onResetView();
    this.key = ''; this.hudKey = '';
  }

  togglePause() { this.paused = !this.paused; this.autoPaused = false; this.quitConfirm = false; this.key = ''; this.hudKey = ''; }

  select(slot: number | null) {
    if (slot == null && this.rallyTowerId != null) { this.closeMenu(); return; }
    const next = slot === this.selected ? null : slot;
    if (next === this.selected) return;
    this.rallyTowerId = null;
    this.selected = next; this.pending = null; this.key = '';
    if (next != null) {
      if (this.sim().phase === 'wave' && this.autoPause && !this.paused) {
        this.paused = true; this.autoPaused = true;
      }
    } else if (this.autoPaused) {
      this.paused = false; this.autoPaused = false;
    }
    this.hudKey = '';
    this.onSelectChange(this.selected);
  }

  /** 電腦鍵盤：1～4 選塔（再按一次蓋） */
  key14(n: number) {
    const s = this.sim();
    if (this.selected == null || s.towerAt(this.selected) || !s.loadout[n]) return;
    this.act('build', s.loadout[n]);
  }

  refresh() {
    const s = this.sim();
    if (s.phase !== this.lastPhase) {
      if (s.phase === 'clear') this.banner(`守住了！${s.levelName}完成`);
      if (s.phase === 'crumble') this.banner('地圖碎裂中…');
      this.lastPhase = s.phase;
    }
    // 頂部（§4.3）：完全去背，直接浮在戰場上
    const muted = isUserMuted();
    const rem = s.phase === 'wave' ? s.remaining : -1;
    const hk = [s.wave, s.level, s.coins, s.oranges, this.speed, s.phase, this.paused, muted, rem, s.press.toFixed(2)].join('|');
    if (hk !== this.hudKey) {
      this.hudKey = hk;
      const bossMark = s.wave === s.totalWaves || (s.wave === s.totalWaves - 1 && s.phase === 'build') ? `・${icon('crown', 14)} Boss` : '';
      const remLine = rem >= 0 ? `<span class="rem">剩 ${rem} 隻</span>` : '';
      this.hud.innerHTML = `<div class="hl"><b>第 ${Math.max(1, s.wave)}<small>/${s.totalWaves}</small> 波</b>${remLine}<span>第 ${s.level + 1} 張地圖・${esc(s.levelName)}${bossMark}</span><span class="press">難度 ${s.press.toFixed(2)}×${s.press > 1.05 ? ' ▲' : s.press < 0.95 ? ' ▼' : ''}</span></div>
        <div class="hr"><b class="coin">${icon('drop', 20)}${s.coins}</b><span class="hp">${icon('orange', 16)} ${s.oranges}/${s.maxHp}</span>
        <div class="icons"><button class="ic${this.paused ? ' on' : ''}" data-a="pause" aria-label="暫停">${icon(this.paused ? 'play' : 'pause', 18)}</button><button class="ic" data-a="speed" aria-label="切換速度">${this.speed}×</button><button class="ic${muted ? ' on' : ''}" data-a="mute" aria-label="${muted ? '開啟音效' : '靜音'}">${icon(muted ? 'soundOff' : 'soundOn', 18)}</button><button class="ic" data-a="view" aria-label="回到全圖">${icon('fit', 18)}</button></div></div>`;
    }

    const busy = s.phase === 'clear' || s.phase === 'crumble' || s.phase === 'rise';
    if (busy || s.phase === 'lost') this.closeMenu();
    const sel = this.selected != null ? s.towerAt(this.selected) : null;
    const key = [s.phase, s.coins, this.selected, this.pending, this.pendingRally, this.rallyTowerId, this.rallyPick, sel?.level, sel?.id, s.wave, Math.ceil(s.nextIn), this.paused, this.autoPause, this.quitConfirm].join('|');
    if (key !== this.key) {
      this.key = key;
      const showOverlay = s.phase === 'lost' || this.quitConfirm;
      this.overlay.hidden = !showOverlay;
      if (s.phase === 'lost') this.end(s);
      else if (this.quitConfirm) this.confirmQuit();
      const t = Math.ceil(Math.max(0, s.nextIn)), bonus = s.nextIn > 0.4 ? Math.round(s.nextIn * (s.d.waves.auto?.earlyBonusPerSec ?? 0)) : 0;
      this.hint.hidden = this.paused || s.wave > 0;
      const pause = this.paused
        ? `<span class="pill paused">${icon('pause', 15)} 暫停中・可以慢慢蓋塔</span><div class="pause-col"><button data-a="resume"><span class="row-in">${icon('play', 15)} 繼續</span></button><button class="ap-btn" data-a="autoPause">建塔時自動暫停：<span class="${this.autoPause ? 'on' : ''}">${this.autoPause ? '開' : '關'}</span></button><button class="quit" data-a="quit"><span class="row-in">${icon('flag', 15)} 放棄重來</span></button></div>`
        : '';
      this.dock.innerHTML = pause + (this.paused ? '' : s.phase === 'build'
        ? `<button class="go" data-a="wave"><span class="row-in">${icon('play', 18)} 第 ${s.wave + 1} 波${s.wave + 1 === s.totalWaves ? `・${icon('crown', 15)} ${esc(s.d.enemies[s.bossType].name)}` : ''}</span>${s.nextIn > 0 ? `<small>${t} 秒後自動開始・現在叫 +${bonus} ${icon('drop', 12)}</small>` : ''}</button>`
        : s.phase === 'wave' ? `<span class="pill">第 ${s.wave} 波進行中</span>` : busy ? `<span class="pill">${icon('map', 16)} 換下一張地圖・更難了！</span>` : '');
      this.menu.innerHTML = this.selected == null ? '' : this.menuHtml(s, sel);
    }
    // 選單跟著塔位移動（已蓋的塔避開塔身模型，上界不超過 #hud 底部）
    if (this.selected != null && this.menu.innerHTML) {
      this.menu.hidden = false;
      const [x, y] = this.slotScreen(this.selected);
      const w = this.menu.offsetWidth, h = this.menu.offsetHeight;
      const hudBottom = this.hud.getBoundingClientRect().bottom + 8;
      const dockTop = innerHeight - 92;
      let left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2));
      let top = y - h - 34;
      if (sel) {
        if (y - h - 58 >= hudBottom) top = y - h - 58;
        else if (y + 32 + h <= dockTop) top = y + 32;
        else if (x + 48 + w <= innerWidth - 8) { left = x + 48; top = Math.max(hudBottom, Math.min(dockTop - h, y - h / 2)); }
        else if (x - 48 - w >= 8) { left = x - 48 - w; top = Math.max(hudBottom, Math.min(dockTop - h, y - h / 2)); }
        else top = Math.max(hudBottom, y + 32);
      } else {
        top = Math.max(hudBottom, top < hudBottom ? y + 30 : top);
      }
      this.menu.style.transform = `translate(${left}px, ${top}px)`;
    } else this.menu.hidden = true;
  }

  private menuHtml(s: Sim, sel: ReturnType<Sim['towerAt']>) {
    if (!sel) {
      const P = this.pending, pd = P ? s.d.towers[P] : null, pc = P ? s.buildCost(P) : 0;
      let dirs = '';
      if (P && pd?.kind === 'barracks' && this.selected != null) {
        const [sx, sy] = s.map.slots[this.selected];
        const opts = s.rallyOptionsAt(sx, sy, P);
        if (this.isMultiLane(s, sx, sy, P, pd.levels[0].range, opts)) {
          const active = this.pendingRally != null && opts.includes(this.pendingRally) ? this.pendingRally : opts[0];
          const labels = this.dirLabels(this.selected, opts);
          dirs = `<div class="rally-dirs">${opts.map((d, i) => `<button class="rdir${d === active ? ' on' : ''}" data-a="pickRally" data-v="${d}">${labels[i]}</button>`).join('')}</div>`;
        }
      }
      const info = pd
        ? `<p class="info"><b>${esc(pd.name)}</b>${esc(pd.desc)}<span>${esc(this.statLine(pd.kind, pd.levels[0]))}</span>${dirs}<em>${s.coins >= pc ? `再點一次蓋下去・${icon('drop', 13)} ${pc}` : `還差 ${icon('drop', 13)} ${pc - s.coins}`}</em></p>`
        : `<p class="info"><b>選一座塔</b>點一下看功能和射程，再點一次蓋下去。</p>`;
      return `<p class="hd">在這裡蓋塔</p><div class="row">${s.loadout.map((t, i) => {
        const c = s.buildCost(t);
        return `<button class="tw t-${t}${P === t ? ' on' : ''}" data-a="build" data-v="${t}" ${s.coins < c && P === t ? 'disabled' : ''} aria-label="${esc(s.d.towers[t].name)}"><i>${i + 1}</i>${towerIcon(t)}<small class="${s.coins < c ? 'no' : ''}">${icon('drop', 12)}${c}</small></button>`;
      }).join('')}</div>${info}`;
    }
    const d = s.d.towers[sel.type], st = s.towerStats(sel), c = s.upgradeCost(sel);
    const brName = sel.branch >= 0 ? `・${d.branches[sel.branch].name}` : '';
    if (s.needsBranch(sel)) {
      const cards = d.branches.map((b: any, i: number) =>
        `<button class="br-card" data-a="up" data-v="${i}" ${s.coins < b.cost ? 'disabled' : ''}><b>${esc(b.name)}</b><span>${esc(b.desc)}</span><span class="stat">${esc(this.statLine(d.kind, b))}</span><small>${icon('drop', 12)}${b.cost}</small></button>`,
      ).join('');
      return `<p class="ti">${towerIcon(sel.type, 22)}<b>${esc(d.name)}</b> Lv${sel.level + 1}<span>${esc(this.statLine(d.kind, st))}</span></p>
        <div class="br-grid">${cards}</div>
        <div class="row"><button class="sell" data-a="sell"><b>賣</b><small>${icon('drop', 12)}${s.sellValue(sel)}</small></button></div>
        <p class="note">升到 Lv3 要二選一，選了就不能改</p>`;
    }
    const ups = c != null
      ? `<button class="up" data-a="up" ${s.coins < c ? 'disabled' : ''}><b>升 Lv${sel.level + 2}</b><small>${icon('drop', 12)}${c}</small></button>`
      : `<button class="up" disabled><b>滿級</b><small>Lv3</small></button>`;
    let rallyBtn = d.kind === 'barracks' ? `<button class="rally-btn" data-a="rally">移動集合點</button>` : '';
    if (d.kind === 'barracks' && this.rallyPick && this.selected != null) {
      const opts = s.rallyOptions(sel.id);
      if (this.isMultiLane(s, sel.x, sel.y, sel.type, st.range, opts)) {
        const activeIdx = opts.reduce((b, q, i) => (Math.abs(q - sel.rallyDist) < Math.abs(opts[b] - sel.rallyDist) ? i : b), 0);
        const labels = this.dirLabels(this.selected, opts);
        rallyBtn = `<div class="rally-dirs">${opts.map((q, i) => `<button class="rdir${i === activeIdx ? ' on' : ''}" data-a="setRally" data-v="${q}">${labels[i]}</button>`).join('')}</div>`;
      }
    }
    return `<p class="ti">${towerIcon(sel.type, 22)}<b>${esc(d.name)}</b> Lv${sel.level + 1}${esc(brName)}<span>${esc(this.statLine(d.kind, st))}</span><span>${esc(sel.branch >= 0 ? d.branches[sel.branch].desc : d.desc)}</span></p>
      <div class="row">${ups}<button class="sell" data-a="sell"><b>賣</b><small>${icon('drop', 12)}${s.sellValue(sel)}</small></button></div>${rallyBtn}`;
  }

  private isMultiLane(s: Sim, x: number, y: number, type: TowerType, range: number, opts: number[]) {
    if (opts.length < 2) return false;
    const r = range * (s.d.towers[type]?.rallyRange ?? 1);
    const sorted = [...opts].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) {
      for (let d = sorted[i - 1]; d <= sorted[i]; d += 8) {
        const p = s.posAt(d);
        if (Math.hypot(p.x - x, p.y - y) > r) return true;
      }
    }
    return false;
  }

  private dirLabels(slot: number, opts: number[]) {
    const [tx, ty] = this.slotScreen(slot);
    const DIRS = ['右方', '右下方', '下方', '左下方', '左方', '左上方', '上方', '右上方'];
    const seen = new Map<string, number>();
    return opts.map(d => {
      const [dx, dy] = this.distScreen(d);
      const idx = ((Math.round(Math.atan2(dy - ty, dx - tx) / (Math.PI / 4)) % 8) + 8) % 8;
      const base = `${DIRS[idx]}走道`;
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      return n > 1 ? `${base}${n}` : base;
    });
  }

  /** 更新路上集合點候選圓圈與怪前進方向小箭頭（位置每幀投影） */
  updateRally(toScreenDist: (dist: number) => number[]) {
    const s = this.sim();
    const t = this.rallyTowerId != null ? s.towers.find(q => q.id === this.rallyTowerId) : null;
    const selTower = this.selected != null ? s.towerAt(this.selected) : null;
    const preSlot = !t && this.selected != null && !selTower && this.pending && s.d.towers[this.pending]?.kind === 'barracks' ? this.selected : null;
    if (!t && preSlot == null) {
      if (this.rallyKey) { this.rallyEl.innerHTML = ''; this.rallyKey = ''; }
      return;
    }
    const opts = t ? s.rallyOptions(t.id) : (() => {
      const [sx, sy] = s.map.slots[preSlot!];
      return s.rallyOptionsAt(sx, sy, this.pending!);
    })();
    const curDist = t ? t.rallyDist : (this.pendingRally ?? opts[0] ?? 0);
    const action = t ? 'setRally' : 'pickRally';
    const activeIdx = opts.reduce((best, d, i) => (Math.abs(d - curDist) < Math.abs(opts[best] - curDist) ? i : best), 0);
    const active = opts.length && Math.abs(opts[activeIdx] - curDist) <= 20 ? activeIdx : -1;
    const rk = `${t ? t.id : `pre${preSlot}`}:${action}:${active}:${opts.join(',')}`;
    if (rk !== this.rallyKey) {
      this.rallyKey = rk;
      this.rallyEl.innerHTML = opts.map((d, i) =>
        `<button class="rally-dot${i === active ? ' on' : ''}" data-a="${action}" data-v="${d}" aria-label="設定集合點"><svg viewBox="0 0 44 44" width="44" height="44" fill="none" stroke="#ff9f0a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="22" cy="22" r="9"/><g class="arr"><path d="M33 18.5 L39 22 L33 25.5"/></g></svg></button>`,
      ).join('');
    }
    const btns = this.rallyEl.children;
    for (let i = 0; i < opts.length && i < btns.length; i++) {
      const d = opts[i];
      const [sx, sy] = toScreenDist(d);
      const [nx, ny] = toScreenDist(Math.min(s.pathLength, d + 12));
      const deg = Math.atan2(ny - sy, nx - sx) * 180 / Math.PI;
      const el = btns[i] as HTMLElement;
      el.style.left = `${sx}px`; el.style.top = `${sy}px`;
      el.querySelector('.arr')?.setAttribute('transform', `rotate(${deg.toFixed(1)} 22 22)`);
    }
  }

  private statLine(kind: string, st: any) {
    if (kind === 'bullet') return `${st.shooters}槍・洗淨${st.damage}・${st.interval}秒`;
    if (kind === 'lob') return `水球${st.damage}・範圍${st.splash}・${st.interval}秒`;
    if (kind === 'chain') return `泡泡${st.damage}・彈${st.jumps}次・減速${Math.round(st.slow * 100)}%`;
    if (kind === 'pulse') return `灑水${st.damage}・半徑${st.range}・${st.interval}秒${st.slow ? `・減速${Math.round(st.slow * 100)}%` : ''}`;
    if (kind === 'beam') return `水柱${st.damage}${st.trueDamage ? '(穿甲)' : ''}・${st.beams ?? 1}道・${st.interval}秒`;
    if (kind === 'income') return `每波+${st.income}水滴${st.heal ? `・補${st.heal}橘子` : ''}`;
    if (kind === 'support') return `加速${Math.round(st.boost * 100)}%・範圍${st.range}${st.burn ? `・燙傷${st.burn}/秒` : ''}`;
    return `${st.soldiers}勇士・血${st.hp}・打${st.damage}・${st.respawn}秒${st.bossSlow ? '・拖Boss' : ''}`;
  }

  private confirmQuit() {
    this.overlay.innerHTML = `<div class="box"><h3>確定要放棄這一局嗎？</h3>
      <p>放棄後將回到開局挑塔畫面，本局進度不會保留。</p>
      <div class="cfm-row"><button data-a="cancelQuit">取消</button><button class="danger" data-a="quit">確定放棄</button></div></div>`;
  }

  private end(s: Sim) {
    this.overlay.innerHTML = `<div class="box"><h2>${icon('leaf', 30)} 橘子被撞光了…</h2>
      <p>${esc(s.levelName)}・第 ${s.wave}/${s.totalWaves} 波<br>守住 ${s.levelsCleared} 張地圖・洗乾淨 ${s.stats.cleaned} 隻・漏掉 ${s.stats.leaked} 隻</p>
      <button class="go" data-a="restart">重新挑塔再戰</button></div>`;
  }

  private toasts: { text: string; ms: number }[] = [];
  private toastBusy = false;
  toast(text: string, ms = 2600) {
    if (this.toasts.some(t => t.text === text)) return;
    this.toasts.push({ text, ms });
    if (!this.toastBusy) this.nextToast();
  }
  private nextToast() {
    const t = this.toasts.shift();
    if (!t) { this.toastBusy = false; return; }
    this.toastBusy = true;
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = t.text;
    el.style.animationDuration = `${t.ms}ms`;
    this.floats.appendChild(el);
    setTimeout(() => { el.remove(); this.nextToast(); }, t.ms);
  }

  banner(text: string) {
    const b = this.bannerEl;
    b.textContent = text; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  }

  float(x: number, y: number, text: string, kind: string) {
    const el = document.createElement('div');
    el.className = `float f-${kind}`; el.textContent = text;
    el.style.left = `${x}px`; el.style.top = `${y}px`;
    this.floats.appendChild(el);
    setTimeout(() => el.remove(), 1000);
  }
}
