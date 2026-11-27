// 72 介面：Cinderwatch 風格，沒有實心底條；數字直接疊在畫面上，點塔位時選單出現在塔旁邊
import { TOWER_TYPES as TYPES } from '../logic/sim';
import type { Sim, TowerType } from '../logic/sim';

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const $ = (id: string) => document.getElementById(id)!;

export class UI {
  selected: number | null = null;
  speed = 1;
  paused = false;
  private key = '';
  private hudKey = '';
  private hud = $('hud');
  private menu = $('menu');
  private dock = $('dock');
  private overlay = $('overlay');
  private floats = $('floats');
  private bannerEl = $('banner');
  private hint = $('hint');
  private lastPhase = '';
  onRestart = () => {};
  onResetView = () => {};
  /** 由主迴圈提供：第 i 個塔位頂面在螢幕上的位置 */
  slotScreen: (i: number) => number[] = () => [0, 0];

  constructor(private sim: () => Sim) {
    const click = (e: Event) => {
      const b = (e.target as HTMLElement).closest('[data-a]') as HTMLElement | null;
      if (!b || b.hasAttribute('disabled')) return;
      e.stopPropagation();
      this.act(b.dataset.a!, b.dataset.v ?? '');
    };
    for (const el of [this.hud, this.menu, this.dock, this.overlay]) el.addEventListener('click', click);
  }

  private act(a: string, v: string) {
    const s = this.sim();
    const sel = this.selected != null ? s.towerAt(this.selected) : null;
    if (a === 'build' && this.selected != null) { if (s.build(this.selected, v as TowerType)) this.hint.classList.add('gone'); }
    else if (a === 'up' && sel) s.upgrade(sel.id);
    else if (a === 'sell' && sel) { s.sell(sel.id); this.selected = null; }
    else if (a === 'wave') { const b = s.callEarly(); if (b > 0) this.toast(`提早叫波 +${b} 💧`); this.selected = null; }
    else if (a === 'speed') { this.speed = this.speed % 3 + 1; this.paused = false; }
    else if (a === 'pause') this.togglePause();
    else if (a === 'restart') this.onRestart();
    else if (a === 'view') this.onResetView();
    this.key = ''; this.hudKey = '';
  }

  togglePause() { this.paused = !this.paused; this.key = ''; this.hudKey = ''; }

  select(slot: number | null) { this.selected = slot === this.selected ? null : slot; this.key = ''; }

  refresh() {
    const s = this.sim();
    if (s.phase !== this.lastPhase) {
      if (s.phase === 'clear') this.banner(`🍊 守住了！${s.levelName}完成`);
      if (s.phase === 'crumble') this.banner('地圖碎裂中…');
      this.lastPhase = s.phase;
    }
    // 頂部：左邊波次與地圖，右邊水滴幣與橘子；沒有底條
    const hk = [s.wave, s.level, s.coins, s.oranges, this.speed, s.phase, this.paused].join('|');
    if (hk !== this.hudKey) {
      this.hudKey = hk;
      this.hud.innerHTML = `<div class="hl"><b>第 ${Math.max(1, s.wave)}<small>/${s.totalWaves}</small> 波</b><span>第 ${s.level + 1} 張地圖・${esc(s.levelName)}${s.wave === s.totalWaves || (s.wave === s.totalWaves - 1 && s.phase === 'build') ? '・👑Boss' : ''}</span></div>
        <div class="hr"><b class="coin">💧${s.coins}</b><span class="hp">🍊 ${s.oranges}/13</span>
        <div class="icons"><button class="ic${this.paused ? ' on' : ''}" data-a="pause" aria-label="暫停">${this.paused ? '▶' : '⏸'}</button><button class="ic" data-a="speed" aria-label="切換速度">${this.speed}×</button><button class="ic" data-a="view" aria-label="回到全圖">⤢</button></div></div>`;
    }

    const busy = s.phase === 'clear' || s.phase === 'crumble' || s.phase === 'rise';
    if (busy || s.phase === 'lost') this.selected = null;
    const sel = this.selected != null ? s.towerAt(this.selected) : null;
    const key = [s.phase, s.coins, this.selected, sel?.level, sel?.id, s.wave, Math.ceil(s.nextIn), this.paused].join('|');
    if (key !== this.key) {
      this.key = key;
      this.overlay.hidden = s.phase !== 'lost';
      if (s.phase === 'lost') this.end(s);
      // 下方：只有一顆「下一波」藥丸按鈕
      // 連續波次：倒數自動開波，提早按就拿獎勵（Cinderwatch callWaveEarly）
      const t = Math.ceil(Math.max(0, s.nextIn)), bonus = s.nextIn > 0.4 ? Math.round(s.nextIn * (s.d.waves.auto?.earlyBonusPerSec ?? 0)) : 0;
      this.hint.hidden = this.paused || s.wave > 0;
      const pause = this.paused ? `<span class="pill paused">⏸ 暫停中・可以慢慢蓋塔</span>` : '';
      this.dock.innerHTML = pause + (s.phase === 'build'
        ? `<button class="go" data-a="wave">▶ 第 ${s.wave + 1} 波${s.wave + 1 === s.totalWaves ? ' 👑' : ''}${s.nextIn > 0 ? `<small>${t} 秒後自動開始・現在叫 +${bonus}💧</small>` : ''}</button>`
        : s.phase === 'wave' ? `<span class="pill">第 ${s.wave} 波進行中</span>` : busy ? `<span class="pill">🗺️ 換下一張地圖・更難了！</span>` : '');
      this.menu.innerHTML = this.selected == null ? '' : this.menuHtml(s, sel);
    }
    // 選單跟著塔位移動（鏡頭會平移縮放）
    if (this.selected != null && this.menu.innerHTML) {
      this.menu.hidden = false;
      const [x, y] = this.slotScreen(this.selected);
      const w = this.menu.offsetWidth, h = this.menu.offsetHeight;
      const left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2));
      const top = y - h - 34 < 70 ? y + 30 : y - h - 34;
      this.menu.style.transform = `translate(${left}px, ${top}px)`;
    } else this.menu.hidden = true;
  }

  private menuHtml(s: Sim, sel: ReturnType<Sim['towerAt']>) {
    if (!sel) {
      return `<div class="row">${TYPES.map(t => {
        const c = s.buildCost(t);
        return `<button class="tw t-${t}" data-a="build" data-v="${t}" ${s.coins < c ? 'disabled' : ''}><b>${esc(s.d.towers[t].short)}</b><small>💧${c}</small></button>`;
      }).join('')}</div>`;
    }
    const d = s.d.towers[sel.type], st = s.towerStats(sel), c = s.upgradeCost(sel);
    const ups = c != null
      ? `<button class="up" data-a="up" ${s.coins < c ? 'disabled' : ''}><b>升 Lv${sel.level + 2}</b><small>💧${c}</small></button>`
      : `<button class="up" disabled><b>滿級</b><small>Lv3</small></button>`;
    return `<p class="ti"><b>${esc(d.name)}</b> Lv${sel.level + 1}<span>${esc(this.statLine(d.kind, st))}</span><span>${esc(d.desc)}</span></p>
      <div class="row">${ups}<button class="sell" data-a="sell"><b>賣</b><small>💧${s.sellValue(sel)}</small></button></div>`;
  }

  private statLine(kind: string, st: any) {
    if (kind === 'bullet') return `${st.shooters} 位射手・洗淨 ${st.damage}・每 ${st.interval} 秒`;
    if (kind === 'lob') return `水球 ${st.damage}・範圍 ${st.splash}・每 ${st.interval} 秒`;
    if (kind === 'chain') return `泡泡 ${st.damage}・彈跳 ${st.jumps} 次・減速 ${Math.round(st.slow * 100)}%`;
    return `${st.soldiers} 位勇士・體力 ${st.hp}・刷洗 ${st.damage}・${st.respawn} 秒補兵`;
  }

  private end(s: Sim) {
    this.overlay.innerHTML = `<div class="box"><h2>🍂 橘子被撞光了…</h2>
      <p>${esc(s.levelName)}・第 ${s.wave}/${s.totalWaves} 波<br>守住 ${s.levelsCleared} 張地圖・洗乾淨 ${s.stats.cleaned} 隻・漏掉 ${s.stats.leaked} 隻</p>
      <button class="go" data-a="restart">從第 1 張地圖重來</button></div>`;
  }

  /** 小提示（天氣變化、提早叫波獎勵） */
  toast(text: string) {
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = text;
    this.floats.appendChild(el); setTimeout(() => el.remove(), 2600);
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
