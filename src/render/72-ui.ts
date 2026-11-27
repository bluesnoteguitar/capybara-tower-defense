// 72 介面：HTML 疊在 3D 畫面上（頂列、底部操作區、抽卡、結算、浮字）
import type { Sim, TowerType } from '../logic/sim';

const TYPES: TowerType[] = ['watergun', 'sprinkler', 'cannon'];
const RARITY: Record<string, string> = { common: '普通', rare: '稀有', epic: '史詩' };
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export class UI {
  selected: number | null = null;
  speed = 1;
  private key = '';
  private hud = document.getElementById('hud')!;
  private panel = document.getElementById('panel')!;
  private overlay = document.getElementById('overlay')!;
  private floats = document.getElementById('floats')!;
  private bannerEl = document.getElementById('banner')!;
  private lastPhase = '';
  onRestart = () => {};
  onResetView = () => {};

  constructor(private sim: () => Sim) {
    const click = (e: Event) => {
      const b = (e.target as HTMLElement).closest('[data-a]') as HTMLElement | null;
      if (!b || b.hasAttribute('disabled')) return;
      this.act(b.dataset.a!, b.dataset.v ?? '');
    };
    this.panel.addEventListener('click', click);
    this.hud.addEventListener('click', click);
    this.overlay.addEventListener('click', click);
  }

  private act(a: string, v: string) {
    const s = this.sim();
    if (a === 'build' && this.selected != null) s.build(this.selected, v as TowerType);
    else if (a === 'up') { const t = this.selected != null ? s.towerAt(this.selected) : null; if (t) s.upgrade(t.id, Number(v)); }
    else if (a === 'sell') { const t = this.selected != null ? s.towerAt(this.selected) : null; if (t) { s.sell(t.id); this.selected = null; } }
    else if (a === 'wave') { s.startWave(); this.selected = null; }
    else if (a === 'speed') this.speed = this.speed === 1 ? 2 : 1;
    else if (a === 'card') s.pickCard(Number(v));
    else if (a === 'reroll') s.reroll();
    else if (a === 'restart') this.onRestart();
    else if (a === 'close') this.selected = null;
    else if (a === 'view') this.onResetView();
    this.key = '';
  }

  select(slot: number | null) { this.selected = slot === this.selected ? null : slot; this.key = ''; }

  refresh() {
    const s = this.sim();
    if (s.phase !== this.lastPhase) {
      if (s.phase === 'clear') this.banner(`守住了！地圖 ${s.level + 1}/${s.totalLevels} 完成`);
      if (s.phase === 'crumble') this.banner('地圖碎裂中…');
      this.lastPhase = s.phase;
    }
    this.hud.innerHTML = `<span class="lv">地圖 <b>${s.level + 1}</b>/${s.totalLevels}</span><span>第 <b>${Math.max(1, s.wave)}</b>/${s.totalWaves} 波</span><span class="hp">🍊 <b>${s.oranges}</b>/13</span>${s.shield ? `<span>🫧×${s.shield}</span>` : ''}<span class="coin">💧 <b>${s.coins}</b></span><button class="view" data-a="view" aria-label="回到全圖">⤢</button>`;
    const sel = this.selected != null ? s.towerAt(this.selected) : null;
    const key = [s.phase, s.coins, this.selected, sel?.level, sel?.id, this.speed, s.cardChoices.map(c => c.id).join(), s.rerollCost, s.wave].join('|');
    if (key === this.key) return;
    this.key = key;
    this.overlay.hidden = !(s.phase === 'card' || s.phase === 'won' || s.phase === 'lost');
    if (s.phase === 'card') return this.cards(s);
    if (s.phase === 'won' || s.phase === 'lost') return this.end(s);
    if (s.phase === 'clear' || s.phase === 'crumble' || s.phase === 'rise') {
      this.selected = null;
      this.panel.innerHTML = `<div class="main"><p class="tip"><b>🗺️ 換地圖中</b></p><p class="sub">塔會跟著地面一起掉落，造價全額退還成水滴幣。<br>下一張：${esc(s.phase === 'rise' ? s.levelName : s.d.levels.names[s.level + 1] ?? '')}</p></div>`;
      return;
    }

    const waveBtn = s.phase === 'build'
      ? `<button class="go" data-a="wave">下一波 ▶<small>第 ${s.wave + 1}/${s.totalWaves} 波</small></button>`
      : `<button class="go" disabled>第 ${s.wave} 波<small>進行中</small></button>`;
    const side = `<div class="side">${waveBtn}<button data-a="speed">${this.speed === 1 ? '速度 1×' : '速度 2× ⏩'}</button></div>`;
    let main = '';
    if (this.selected == null) {
      main = `<p class="tip">點地圖上的圓形石台來蓋塔</p><p class="sub">水槍：單體快速・可對空<br>灑水器：範圍持續・只打地面<br>水砲：直線穿透・可對空</p>`;
    } else if (!sel) {
      main = `<div class="row">${TYPES.map(t => {
        const d = s.d.towers[t], c = s.buildCost(t);
        return `<button class="tw t-${t}" data-a="build" data-v="${t}" ${s.coins < c ? 'disabled' : ''}>${esc(d.name)}<small>💧${c}</small></button>`;
      }).join('')}</div>`;
    } else {
      const d = s.d.towers[sel.type], st = s.towerStats(sel);
      const lv = sel.level < 2 ? `Lv${sel.level + 1}` : `Lv3・${esc(d.branches[sel.branch!].name)}`;
      let ups = '';
      if (sel.level === 0) { const c = s.upgradeCost(sel)!; ups = `<button class="up" data-a="up" data-v="0" ${s.coins < c ? 'disabled' : ''}>升級 Lv2<small>💧${c}</small></button>`; }
      else if (sel.level === 1) ups = d.branches.map((b: any, i: number) => `<button class="up" data-a="up" data-v="${i}" ${s.coins < b.cost ? 'disabled' : ''}>${esc(b.name)}<small>💧${b.cost}</small></button>`).join('');
      else ups = `<p class="tip">已滿級</p>`;
      main = `<p class="tip"><b>${esc(d.name)}</b> ${lv}</p><p class="sub">洗淨力 ${st.damage.toFixed(0)}・間隔 ${st.interval.toFixed(2)} 秒・射程 ${st.range}${d.kind === 'pierce' ? `・穿透 ${st.pierce}` : ''}</p><div class="row">${ups}<button class="sell" data-a="sell">賣出<small>💧${s.sellValue(sel)}</small></button></div>`;
    }
    this.panel.innerHTML = `<div class="main">${main}</div>${side}`;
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
