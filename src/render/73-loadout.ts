// 73 開局畫面：挑四種塔出戰（開局後不能換）＋怪物圖鑑（完全去背極簡風格）
import type { GameData, TowerType } from '../logic/sim';
import { LOADOUT_SIZE } from '../logic/sim';
import { Meta, unlockProgress, collected } from '../logic/meta';
import { towerIcon } from './72-ui';
import { icon } from './71-icons';

const esc = (t: string) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export class LoadoutScreen {
  el = document.createElement('div');
  private pick: TowerType[] = [];
  private tab: 'towers' | 'book' = 'towers';
  private meta!: Meta;
  private onStart: (l: TowerType[]) => void = () => {};
  /** 製作人模式：全部塔都能選 */
  unlockAll = false;

  constructor(private data: GameData) {
    this.el.id = 'loadout'; this.el.hidden = true;
    const css = document.createElement('style');
    css.textContent = `
#loadout{position:fixed;inset:0;z-index:50;overflow:auto;background:var(--scrim-bg);backdrop-filter:var(--scrim-blur);-webkit-backdrop-filter:var(--scrim-blur);color:var(--label-1);padding:max(var(--s4),env(safe-area-inset-top)) var(--s4) var(--s5);text-shadow:var(--field-shadow)}
#loadout h2{margin:var(--s1) 0 2px;font-size:22px;font-weight:700;color:var(--label-1)}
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
#loadout .mon{display:grid;grid-template-columns:1fr 1fr;gap:var(--s3)}
#loadout .m{padding:var(--s1) var(--s2);background:transparent;font-size:12px;line-height:1.4;color:var(--label-2)}
#loadout .m b{display:flex;align-items:center;gap:4px;font-size:15px;font-weight:600;color:var(--label-1)}
#loadout .m.unk{opacity:.45}
#loadout .m.boss b{color:var(--tint);text-shadow:var(--tint-glow)}
#loadout .sum{margin:0 0 var(--s3);font-size:13px;color:var(--label-2);font-variant-numeric:tabular-nums}`;
    document.head.appendChild(css);
    document.body.appendChild(this.el);
    this.el.addEventListener('click', e => this.act((e.target as HTMLElement).closest('button')));
  }

  private unlocked(t: TowerType) { return this.unlockAll || unlockProgress(this.meta, this.data, t).done; }

  show(meta: Meta, last: TowerType[], onStart: (l: TowerType[]) => void) {
    this.meta = meta; this.onStart = onStart;
    this.pick = last.filter(t => this.unlocked(t)).slice(0, LOADOUT_SIZE);
    this.tab = 'towers';
    this.el.hidden = false;
    this.render();
  }
  get open() { return !this.el.hidden; }

  private act(b: HTMLButtonElement | null) {
    if (!b) return;
    const a = b.dataset.a, v = b.dataset.v as TowerType;
    if (a === 'tab') this.tab = v as any;
    else if (a === 'pick' && this.unlocked(v)) {
      if (this.pick.includes(v)) this.pick = this.pick.filter(t => t !== v);
      else if (this.pick.length < LOADOUT_SIZE) this.pick.push(v);
    } else if (a === 'start' && this.pick.length === LOADOUT_SIZE) { this.el.hidden = true; this.onStart([...this.pick]); return; }
    this.render();
  }

  private render() {
    const D = this.data, types = Object.keys(D.towers) as TowerType[];
    const tabs = `<div class="tabs"><button data-a="tab" data-v="towers" class="${this.tab === 'towers' ? 'on' : ''}">${icon('tower', 16)} 出戰塔</button><button data-a="tab" data-v="book" class="${this.tab === 'book' ? 'on' : ''}">${icon('book', 16)} 怪物圖鑑</button></div>`;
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
    } else {
      const m = this.meta, ids = Object.keys(D.enemies);
      const mons = ids.map(id => {
        const d = D.enemies[id], b = m.bestiary[id];
        if (!b || (!b.seen && !b.cleaned)) return `<div class="m unk${d.boss ? ' boss' : ''}"><b>？？？</b>${d.boss ? `${icon('crown', 13)} 還沒遇過的 Boss` : '還沒遇過'}</div>`;
        return `<div class="m${d.boss ? ' boss' : ''}"><b>${d.boss ? icon('crown', 14) : ''}${esc(d.name)}</b>${esc(d.tip ?? '')}<br>遇到 ${b.seen} 次・洗乾淨 ${b.cleaned} 隻</div>`;
      }).join('');
      this.el.innerHTML = `<h2>怪物圖鑑</h2><p class="sub">把一種怪洗乾淨過就算收集到。</p>${tabs}
        <p class="sum">收集 ${collected(m)}/${ids.length} 種・累計洗乾淨 ${m.cleaned} 隻・守住 ${m.mapsCleared} 張地圖・打倒 Boss ${m.bosses.length}/${ids.filter(i => D.enemies[i].boss).length} 種</p>
        <div class="mon">${mons}</div>
        <button class="go" data-a="tab" data-v="towers">回到挑塔</button>`;
    }
  }
}
