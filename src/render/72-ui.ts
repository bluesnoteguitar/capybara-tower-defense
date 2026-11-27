// 72 介面：Cinderwatch 風格，沒有實心底條；數字直接疊在畫面上，點塔位時選單出現在塔旁邊
import type { Sim, TowerType } from '../logic/sim';

const TYPES: TowerType[] = ['watergun', 'sprinkler', 'cannon'];
const SHORT: Record<string, string> = { watergun: '水槍', sprinkler: '灑水', cannon: '水砲' };
const RARITY: Record<string, string> = { common: '普通', rare: '稀有', epic: '史詩' };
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
    else if (a === 'up' && sel) s.upgrade(sel.id, Number(v));
    else if (a === 'sell' && sel) { s.sell(sel.id); this.selected = null; }
    else if (a === 'wave') { const b = s.callEarly(); if (b > 0) this.toast(`提早叫波 +${b} 💧`); this.selected = null; }
    else if (a === 'speed') { this.speed = this.speed % 3 + 1; this.paused = false; }
    else if (a === 'pause') this.togglePause();
    else if (a === 'card') s.pickCard(Number(v));
    else if (a === 'reroll') s.reroll();
    else if (a === 'restart') this.onRestart();
    else if (a === 'view') this.onResetView();
    this.key = ''; this.hudKey = '';
  }

  togglePause() { this.paused = !this.paused; this.key = ''; this.hudKey = ''; }

  select(slot: number | null) { this.selected = slot === this.selected ? null : slot; this.key = ''; }

  refresh() {
    const s = this.sim();
    if (s.phase !== this.lastPhase) {
      if (s.phase === 'clear') this.banner(`守住了！地圖 ${s.level + 1}/${s.totalLevels} 完成`);
      if (s.phase === 'crumble') this.banner('地圖碎裂中…');
      this.lastPhase = s.phase;
    }
    // 頂部：左邊波次與地圖，右邊水滴幣與橘子；沒有底條
    const hk = [s.wave, s.level, s.coins, s.oranges, s.shield, this.speed, s.phase, this.paused].join('|');
    if (hk !== this.hudKey) {
      this.hudKey = hk;
      this.hud.innerHTML = `<div class="hl"><b>第 ${Math.max(1, s.wave)}<small>/${s.totalWaves}</small> 波</b><span>地圖 ${s.level + 1}/${s.totalLevels}・${esc(s.levelName)}</span></div>
        <div class="hr"><b class="coin">💧${s.coins}</b><span class="hp">🍊 ${s.oranges}/13${s.shield ? `　🫧×${s.shield}` : ''}</span>
        <div class="icons"><button class="ic${this.paused ? ' on' : ''}" data-a="pause" aria-label="暫停">${this.paused ? '▶' : '⏸'}</button><button class="ic" data-a="speed" aria-label="切換速度">${this.speed}×</button><button class="ic" data-a="view" aria-label="回到全圖">⤢</button></div></div>`;
    }

    const busy = s.phase === 'clear' || s.phase === 'crumble' || s.phase === 'rise';
    if (busy || s.phase === 'card' || s.phase === 'won' || s.phase === 'lost') this.selected = null;
    const sel = this.selected != null ? s.towerAt(this.selected) : null;
    const key = [s.phase, s.coins, this.selected, sel?.level, sel?.id, s.cardChoices.map(c => c.id).join(), s.rerollCost, s.wave, Math.ceil(s.nextIn), this.paused].join('|');
    if (key !== this.key) {
      this.key = key;
      this.overlay.hidden = !(s.phase === 'card' || s.phase === 'won' || s.phase === 'lost');
      if (s.phase === 'card') this.cards(s);
      else if (s.phase === 'won' || s.phase === 'lost') this.end(s);
      // 下方：只有一顆「下一波」藥丸按鈕
      // 連續波次：倒數自動開波，提早按就拿獎勵（Cinderwatch callWaveEarly）
      const t = Math.ceil(Math.max(0, s.nextIn)), bonus = s.nextIn > 0.4 ? Math.round(s.nextIn * (s.d.waves.auto?.earlyBonusPerSec ?? 0)) : 0;
      this.hint.hidden = this.paused || s.wave > 0;
      const pause = this.paused ? `<span class="pill paused">⏸ 暫停中・可以慢慢蓋塔</span>` : '';
      this.dock.innerHTML = pause + (s.phase === 'build'
        ? `<button class="go" data-a="wave">▶ 第 ${s.wave + 1} 波${s.nextIn > 0 ? `<small>${t} 秒後自動開始・現在叫 +${bonus}💧</small>` : ''}</button>`
        : s.phase === 'wave' ? `<span class="pill">第 ${s.wave} 波進行中</span>` : busy ? `<span class="pill">🗺️ 換地圖中・塔造價全額退還</span>` : '');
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
        return `<button class="tw t-${t}" data-a="build" data-v="${t}" ${s.coins < c ? 'disabled' : ''}><b>${SHORT[t]}</b><small>💧${c}</small></button>`;
      }).join('')}</div>`;
    }
    const d = s.d.towers[sel.type], st = s.towerStats(sel);
    const lv = sel.level < 2 ? `Lv${sel.level + 1}` : `Lv3 ${esc(d.branches[sel.branch!].name)}`;
    let ups = '';
    if (sel.level === 0) { const c = s.upgradeCost(sel)!; ups = `<button class="up" data-a="up" data-v="0" ${s.coins < c ? 'disabled' : ''}><b>升級</b><small>💧${c}</small></button>`; }
    else if (sel.level === 1) ups = d.branches.map((b: any, i: number) => `<button class="up" data-a="up" data-v="${i}" ${s.coins < b.cost ? 'disabled' : ''}><b>${esc(b.name)}</b><small>💧${b.cost}</small></button>`).join('');
    return `<p class="ti"><b>${esc(d.name)}</b> ${lv}<span>洗淨 ${st.damage.toFixed(0)}・${st.interval.toFixed(2)} 秒・射程 ${st.range}</span></p>
      <div class="row">${ups}<button class="sell" data-a="sell"><b>賣</b><small>💧${s.sellValue(sel)}</small></button></div>`;
  }

  private cards(s: Sim) {
    this.overlay.innerHTML = `<div class="box"><h2>第 ${s.wave} 波完成！選一張升級卡</h2><p class="sub">選卡後橘子樹 +${s.d.waves.healAfterCard} HP</p>
      ${s.cardChoices.map((c, i) => `<button class="card r-${c.rarity}" data-a="card" data-v="${i}"><small>${RARITY[c.rarity]}</small><b>${esc(c.name)}</b><span>${esc(c.desc)}</span></button>`).join('')}
      <button class="reroll" data-a="reroll" ${s.coins < s.rerollCost ? 'disabled' : ''}>重抽 💧${s.rerollCost}</button></div>`;
  }

  private end(s: Sim) {
    const won = s.phase === 'won';
    this.overlay.innerHTML = `<div class="box"><h2>${won ? '🍊 守住橘子樹了！' : '🍂 橘子被撞光了…'}</h2>
      <p>到達第 ${s.wave} 波・剩餘 HP ${Math.ceil(s.hp)}<br>洗乾淨 ${s.stats.cleaned} 隻・漏掉 ${s.stats.leaked} 隻<br>抽到 ${Object.keys(s.pickedCards).length} 張卡</p>
      <button class="go" data-a="restart">再玩一次</button></div>`;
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
