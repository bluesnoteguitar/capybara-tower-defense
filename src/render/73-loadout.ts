// 73 開局畫面：挑四種塔出戰（開局後不能換）＋怪物圖鑑（完全去背極簡風格）
import type { GameData, TowerType } from '../logic/sim';
import { LOADOUT_SIZE } from '../logic/sim';
import { Meta, unlockProgress, collected } from '../logic/meta';
import { towerIcon } from './72-ui';
import { icon } from './71-icons';
import { getPortrait, PortraitStage } from './74-portrait';

const esc = (t: unknown) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
// 移動速度門檻：< 50 慢、50–80 普通、> 80 快
const speedLabel = (v: number) => (v < 50 ? '慢' : v <= 80 ? '普通' : '快');

function abilities(D: GameData, d: any): string[] {
  const out: string[] = [];
  if (d.fly) out.push('飛行：飛在空中，只有水槍塔與泡泡塔打得到');
  if (d.slip) out.push('滑溜：不會被搓澡勇士攔截');
  if (d.hop) out.push(`跳躍：每 ${d.hop[1]} 秒跳躍 ${d.hop[0]} 秒`);
  if (d.frenzy) out.push(`暴走：血量越少跑越快（最高加速 ${Math.round(d.frenzy * 100)}%）`);
  if (d.explode) out.push(`自爆：被洗淨時炸傷半徑 ${d.explode.r} 內勇士 ${d.explode.men} 點傷害`);
  if (d.ghost) out.push(`鑽泥：每 ${d.ghost[1]} 秒潛入地底 ${d.ghost[0]} 秒，期間無法被攻擊或攔截`);
  if (d.split) out.push(`分裂：被洗淨時生出 ${d.split[1]} 隻${D.enemies[d.split[0]]?.name ?? d.split[0]}`);
  if (d.aura) out.push(`加速光環：讓半徑 ${d.aura[0]} 內同伴加速 ${Math.round(d.aura[1] * 100)}%`);
  if (d.regen) out.push(`回血：未受攻擊時每秒回復 ${+(d.regen * 100).toFixed(1)}% 體力`);
  if (d.dash) out.push(`衝刺：每 ${d.dash.every[0]}–${d.dash.every[1]} 秒以 ${d.dash.speedMul}× 速度衝刺 ${d.dash.duration} 秒`);
  if (d.stomp) out.push(`震地冰凍：每 ${d.stomp.every} 秒凍住半徑 ${d.stomp.r} 內防禦塔 ${d.stomp.stun} 秒`);
  if (d.summon) out.push(`召喚：每 ${d.summon.every} 秒叫出 ${d.summon.n} 隻${D.enemies[d.summon.type]?.name ?? d.summon.type}`);
  return out;
}

export class LoadoutScreen {
  el = document.createElement('div');
  private pick: TowerType[] = [];
  private tab: 'towers' | 'book' = 'towers';
  private detailId: string | null = null;
  private portrait = new PortraitStage();
  private meta!: Meta;
  private onStart: (l: TowerType[]) => void = () => {};
  /** 製作人模式：全部塔都能選（不影響圖鑑） */
  unlockAll = false;
  /** 製作人模式：圖鑑全開（只影響顯示，不寫進存檔） */
  bookAll = false;

  constructor(private data: GameData) {
    this.el.id = 'loadout'; this.el.hidden = true;
    const css = document.createElement('style');
    css.textContent = `
#loadout{position:fixed;inset:0;z-index:50;overflow:auto;background:var(--scrim-bg);backdrop-filter:var(--scrim-blur);-webkit-backdrop-filter:var(--scrim-blur);color:var(--label-1);padding:max(var(--s4),env(safe-area-inset-top)) var(--s4) var(--s5);text-shadow:var(--field-shadow)}
#loadout h2{margin:var(--s1) 0 2px;font-size:22px;font-weight:700;color:var(--label-1)}
#loadout h3{margin:var(--s4) 0 var(--s2);font-size:17px;font-weight:700;color:var(--tint);text-shadow:var(--tint-glow);display:flex;align-items:center;gap:6px}
#loadout .sub{margin:0 0 var(--s3);color:var(--label-2);font-size:13px}
#loadout .tabs{display:flex;gap:var(--s5);margin:0 0 var(--s3)}
#loadout .tabs button{flex:1;min-height:44px;border:0;background:transparent;color:var(--label-2);font-size:17px;font-weight:600;flex-direction:row;gap:6px}
#loadout .tabs button.on{color:var(--tint);text-shadow:var(--tint-glow);text-decoration:underline;text-underline-offset:6px}
#loadout .tabs button.on .svg-ico{filter:var(--tint-drop)}
#loadout .grid{display:grid;grid-template-columns:1fr 1fr;gap:var(--s3)}
#loadout .card{position:relative;text-align:left;align-items:flex-start;justify-content:flex-start;min-height:108px;padding:var(--s2);border:0;background:transparent;color:var(--label-1);font-size:12px;line-height:1.4;font-weight:400}
#loadout .card b{display:block;font-size:16px;font-weight:600;margin:2px 0;color:var(--label-1)}
#loadout .card span{color:var(--label-2);display:inline-flex;align-items:center;gap:4px}
#loadout .card.on b{color:var(--tint);text-shadow:var(--tint-glow)}
#loadout .card.on .ico{filter:var(--tint-drop)}
#loadout .card.lock{opacity:.45}
#loadout .card .n{position:absolute;right:var(--s2);top:var(--s1);font-weight:700;color:var(--tint);text-shadow:var(--tint-glow);font-size:17px;font-variant-numeric:tabular-nums}
#loadout .go{display:flex;width:100%;min-height:52px;margin-top:var(--s4);border:0;background:transparent;color:var(--tint);text-shadow:var(--tint-glow);font-size:20px;font-weight:700;flex-direction:row;gap:8px}
#loadout .go .svg-ico{filter:var(--tint-drop)}
#loadout .go:disabled{opacity:.4;color:var(--label-2);text-shadow:var(--field-shadow)}
#loadout .mon{display:grid;grid-template-columns:repeat(3,1fr);gap:var(--s2)}
#loadout .m{position:relative;min-height:44px;padding:var(--s1);border:0;background:transparent;font-size:12px;line-height:1.35;color:var(--label-2);display:flex;flex-direction:column;align-items:center;text-align:center;gap:2px}
#loadout .tab-dot{display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--tint);box-shadow:var(--tint-glow);margin-left:5px;vertical-align:middle}
#loadout .dex-new{position:absolute;top:2px;right:4px;font-size:12px;font-weight:700;color:var(--tint);text-shadow:var(--field-shadow);pointer-events:none}
#loadout .m img{width:96px;height:96px;object-fit:contain;display:block;filter:var(--icon-shadow)}
#loadout .m b{display:flex;align-items:center;justify-content:center;gap:3px;font-size:13px;font-weight:600;color:var(--label-1)}
#loadout .m.unk{opacity:.55}
#loadout .m.boss b{color:var(--tint);text-shadow:var(--tint-glow)}
#loadout .sum{margin:0 0 var(--s3);font-size:13px;color:var(--label-2);font-variant-numeric:tabular-nums}
#loadout .back{min-height:44px;padding:0 var(--s2) 0 0;border:0;background:transparent;color:var(--tint);text-shadow:var(--tint-glow);font-size:16px;font-weight:600;display:inline-flex;flex-direction:row;align-items:center;gap:4px}
#loadout .back .svg-ico{filter:var(--tint-drop)}
#loadout .det{display:flex;flex-direction:column;align-items:center;text-align:center;gap:var(--s2);padding-bottom:var(--s5)}
#loadout .det-top{width:100%;display:flex;align-items:center;justify-content:space-between}
#loadout .det-idx{font-size:13px;color:var(--label-2);font-variant-numeric:tabular-nums}
#loadout .det-stage{position:relative;width:100%;max-width:400px;height:240px}
#loadout .det-slot{width:100%;height:240px}
#loadout .det-canvas{width:100%;max-width:400px;height:240px;display:block;touch-action:none;cursor:grab;filter:var(--icon-shadow)}
#loadout .det-canvas:active{cursor:grabbing}
#loadout .nav-btn{position:absolute;top:50%;transform:translateY(-50%);z-index:2;min-width:44px;min-height:44px;padding:0;border:0;background:transparent;color:var(--tint);text-shadow:var(--tint-glow)}
#loadout .nav-btn .svg-ico{filter:var(--tint-drop)}
#loadout .nav-btn.prev{left:0}
#loadout .nav-btn.next{right:0}
#loadout .det-name{margin:0;font-size:24px;font-weight:700;color:var(--label-1);display:inline-flex;align-items:center;gap:6px}
#loadout .det-name.boss{color:var(--tint);text-shadow:var(--tint-glow)}
#loadout .det-loc{margin:0;font-size:13px;color:var(--tint);font-weight:600}
#loadout .det-lore{margin:0;max-width:340px;font-size:14px;line-height:1.55;color:var(--label-1)}
#loadout .det-stats{width:min(340px,100%);display:grid;grid-template-columns:1fr 1fr;gap:var(--s2) var(--s3);text-align:left;font-size:13px;color:var(--label-2);margin-top:var(--s2)}
#loadout .det-stats div b{display:block;font-size:12px;color:var(--label-3);font-weight:500}
#loadout .det-stats div span{color:var(--label-1);font-weight:600;font-variant-numeric:tabular-nums}
#loadout .det-ab{width:min(340px,100%);text-align:left;font-size:13px;line-height:1.5;color:var(--label-1);margin:var(--s2) 0 0}
#loadout .det-ab b{display:block;font-size:12px;color:var(--tint);margin-bottom:2px}
#loadout .det-note{margin:var(--s2) 0 0;font-size:12px;color:var(--label-3)}`;
    document.head.appendChild(css);
    document.body.appendChild(this.el);
    this.el.addEventListener('click', e => this.act((e.target as HTMLElement).closest('button')));
  }

  dexNew = new Set<string>();
  onDexSeen: (type: string) => void = () => {};

  private unlocked(t: TowerType) { return this.unlockAll || unlockProgress(this.meta, this.data, t).done; }

  show(meta: Meta, last: TowerType[], onStart: (l: TowerType[]) => void) {
    this.meta = meta; this.onStart = onStart;
    this.pick = last.filter(t => this.unlocked(t)).slice(0, LOADOUT_SIZE);
    this.tab = 'towers'; this.detailId = null;
    this.el.hidden = false;
    this.render();
  }
  get open() { return !this.el.hidden; }

  private onKey = (e: KeyboardEvent) => {
    if (this.el.hidden || this.tab !== 'book' || !this.detailId) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); this.stepDetail(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); this.stepDetail(1); }
  };
  private setKeyWatch(on: boolean) {
    removeEventListener('keydown', this.onKey);
    if (on) addEventListener('keydown', this.onKey);
  }
  private bookOrder() {
    const ids = Object.keys(this.data.enemies);
    return [...ids.filter(id => !this.data.enemies[id].boss), ...ids.filter(id => this.data.enemies[id].boss)];
  }
  private markSeen(id: string | null) {
    if (!id || !this.dexNew.has(id)) return;
    this.dexNew.delete(id);
    this.onDexSeen(id);
  }
  private stepDetail(delta: number) {
    if (!this.detailId) return;
    const order = this.bookOrder(), i = order.indexOf(this.detailId);
    if (i < 0) return;
    this.detailId = order[(i + delta + order.length) % order.length];
    this.markSeen(this.detailId);
    this.render();
  }

  private act(b: HTMLButtonElement | null) {
    if (!b) return;
    const a = b.dataset.a, v = b.dataset.v as TowerType;
    if (a === 'tab') { this.tab = v as any; this.detailId = null; }
    else if (a === 'mon') { this.detailId = b.dataset.v ?? null; this.markSeen(this.detailId); }
    else if (a === 'back') { this.detailId = null; }
    else if (a === 'prev') { this.stepDetail(-1); return; }
    else if (a === 'next') { this.stepDetail(1); return; }
    else if (a === 'pick' && this.unlocked(v)) {
      if (this.pick.includes(v)) this.pick = this.pick.filter(t => t !== v);
      else if (this.pick.length < LOADOUT_SIZE) this.pick.push(v);
    } else if (a === 'start' && this.pick.length === LOADOUT_SIZE) {
      this.setKeyWatch(false); this.portrait.dispose(); this.el.hidden = true; this.onStart([...this.pick]); return;
    }
    this.render();
  }

  private render() {
    const inDetail = this.tab === 'book' && !!this.detailId && !!this.data.enemies[this.detailId];
    this.setKeyWatch(inDetail);
    if (!inDetail) this.portrait.stop();
    const D = this.data, types = Object.keys(D.towers) as TowerType[];
    const dot = this.dexNew.size > 0 ? '<i class="tab-dot"></i>' : '';
    const tabs = `<div class="tabs"><button data-a="tab" data-v="towers" class="${this.tab === 'towers' ? 'on' : ''}">${icon('tower', 16)} 出戰塔</button><button data-a="tab" data-v="book" class="${this.tab === 'book' ? 'on' : ''}">${icon('book', 16)} 怪物圖鑑${dot}</button></div>`;
    if (this.tab === 'towers') {
      const cards = types.map(t => {
        const d = D.towers[t], on = this.pick.indexOf(t), ok = this.unlocked(t), u = unlockProgress(this.meta, D, t);
        const body = ok
          ? `<span>${esc(d.desc)}</span>`
          : `<span>${icon('lock', 13)} ${esc(u.text)}（${u.now}/${u.need}）</span>`;
        return `<button class="card${on >= 0 ? ' on' : ''}${ok ? '' : ' lock'}" data-a="pick" data-v="${t}">${on >= 0 ? `<span class="n">${on + 1}</span>` : ''}${towerIcon(t, 32)}<b>${esc(d.name)}</b>${body}</button>`;
      }).join('');
      this.el.innerHTML = `<h2>挑選出戰的 ${LOADOUT_SIZE} 種塔</h2><p class="sub">開局後就不能換，整局（包括之後換的地圖）都用這 ${LOADOUT_SIZE} 種。</p>${tabs}
        <div class="grid">${cards}</div>
        <button class="go" data-a="start" ${this.pick.length === LOADOUT_SIZE ? '' : 'disabled'}>${this.pick.length === LOADOUT_SIZE ? `${icon('play', 18)} 開戰` : `再選 ${LOADOUT_SIZE - this.pick.length} 種`}</button>`;
      return;
    }

    const m = this.meta, ids = Object.keys(D.enemies);
    if (this.detailId && D.enemies[this.detailId]) {
      const id = this.detailId, d = D.enemies[id], b = m.bestiary[id];
      const known = this.bookAll || !!(b && (b.seen || b.cleaned));
      const order = this.bookOrder(), idxLabel = `${order.indexOf(id) + 1} / ${order.length}`;
      const topBar = `<div class="det-top"><button class="back" data-a="back">${icon('chevL', 18)} 返回</button><span class="det-idx">${idxLabel}</span></div>`;
      const stage = `<div class="det-stage"><button class="nav-btn prev" data-a="prev" aria-label="上一隻">${icon('chevL', 24)}</button><div class="det-slot"></div><button class="nav-btn next" data-a="next" aria-label="下一隻">${icon('chevR', 24)}</button></div>`;
      if (!known) {
        this.el.innerHTML = `${topBar}<div class="det">${stage}
          <h2 class="det-name${d.boss ? ' boss' : ''}">？？？</h2>
          <p class="det-lore">？？？</p>
          <div class="det-stats"><div><b>體力</b><span>？？？</span></div><div><b>速度</b><span>？？？</span></div><div><b>撞樹扣橘子</b><span>？？？</span></div><div><b>硬皮</b><span>？？？</span></div><div><b>近戰攻擊</b><span>？？？</span></div><div><b>洗淨獎勵</b><span>？？？</span></div></div></div>`;
      } else {
        const bi = D.levels.bosses.indexOf(id);
        // 出現在哪：Boss＝該地圖最後一波；小怪＝自己那張地圖第幾波起
        const mi = (D.levels.minions ?? []).findIndex((m: Record<string, number>) => id in m);
        const loc = d.boss ? `${bi >= 0 ? `${esc(D.levels.names[bi])}・` : ''}第 ${D.waves.totalWaves} 波`
          : mi >= 0 ? `${esc(D.levels.names[mi])}・第 ${D.levels.minions[mi][id]} 波起` : `第 ${D.roster[id]?.[4] ?? 1} 波起出現`;
        const resistText = d.resist >= 1 ? '一般' : `受傷 ×${Number(d.resist).toFixed(2)}`;
        const atkText = d.atk > 0 ? `${d.atk}／每 ${d.atkT} 秒` : '無';
        const abs = abilities(D, d);
        this.el.innerHTML = `${topBar}<div class="det">${stage}
          <h2 class="det-name${d.boss ? ' boss' : ''}">${d.boss ? icon('crown', 20) : ''}${esc(d.name)}</h2>
          <p class="det-loc">${loc}・遇到 ${b?.seen ?? 0} 次・洗淨 ${b?.cleaned ?? 0} 隻</p>
          <p class="det-lore">${esc(d.lore ?? d.tip ?? '')}</p>
          <div class="det-stats">
            <div><b>體力</b><span>${d.hp}</span></div>
            <div><b>速度</b><span>${d.speed}（${speedLabel(d.speed)}）</span></div>
            <div><b>撞樹扣橘子</b><span>${d.damage} 顆</span></div>
            <div><b>硬皮</b><span>${resistText}</span></div>
            <div><b>近戰攻擊</b><span>${atkText}</span></div>
            <div><b>洗淨獎勵</b><span>${d.reward} 金幣</span></div>
          </div>
          ${abs.length ? `<div class="det-ab"><b>特殊能力</b>${abs.map(x => `<div>・${esc(x)}</div>`).join('')}</div>` : ''}
          <p class="det-note">數值為第 1 張地圖基礎值，之後的地圖會更強</p></div>`;
      }
      this.el.querySelector('.det-slot')!.appendChild(this.portrait.canvas);
      this.portrait.show(id, !known);
      return;
    }

    const mobIds = ids.filter(id => !D.enemies[id].boss);
    const bossIds = ids.filter(id => D.enemies[id].boss);
    const cell = (id: string) => {
      const d = D.enemies[id], b = m.bestiary[id];
      const known = this.bookAll || !!(b && (b.seen || b.cleaned));
      const src = getPortrait(id, !known);
      if (!known) return `<button class="m unk${d.boss ? ' boss' : ''}" data-a="mon" data-v="${id}"><img src="${src}" width="96" height="96" alt="未知"><b>？？？</b><span>未遇到</span></button>`;
      const badge = this.dexNew.has(id) ? '<span class="dex-new">NEW</span>' : '';
      return `<button class="m${d.boss ? ' boss' : ''}" data-a="mon" data-v="${id}">${badge}<img src="${src}" width="96" height="96" alt="${esc(d.name)}"><b>${d.boss ? icon('crown', 12) : ''}${esc(d.name)}</b><span>洗淨 ${b?.cleaned ?? 0}</span></button>`;
    };
    this.el.innerHTML = `<h2>怪物圖鑑</h2><p class="sub">把一種怪洗乾淨過就算收集到，點一格可看介紹與數值。</p>${tabs}
      <p class="sum">收集 ${collected(m)}/${ids.length} 種・累計洗乾淨 ${m.cleaned} 隻・守住 ${m.mapsCleared} 張地圖・打倒 Boss ${m.bosses.length}/${bossIds.length} 種</p>
      <div class="mon">${mobIds.map(cell).join('')}</div>
      <h3>${icon('crown', 16)} Boss</h3>
      <div class="mon">${bossIds.map(cell).join('')}</div>
      <button class="go" data-a="tab" data-v="towers">回到挑塔</button>`;
  }
}
