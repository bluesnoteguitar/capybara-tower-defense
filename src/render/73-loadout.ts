// 73 開局畫面：挑四種塔出戰（開局後不能換）＋怪物圖鑑。
// 只讀資料與局外紀錄（meta），選好後呼叫 onStart(loadout)；存檔由 90-main 負責。
import type { GameData, TowerType } from '../logic/sim';
import { LOADOUT_SIZE } from '../logic/sim';
import { Meta, unlockProgress, collected } from '../logic/meta';
import { towerIcon } from './72-ui';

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
#loadout{position:fixed;inset:0;z-index:50;overflow:auto;background:rgba(12,12,16,.62);backdrop-filter:blur(18px) saturate(1.3);-webkit-backdrop-filter:blur(18px) saturate(1.3);color:#f4ead8;padding:max(14px,env(safe-area-inset-top)) 12px 18px}
#loadout h2{margin:4px 0 2px;font-size:20px;color:#ffd08a}
#loadout .sub{margin:0 0 10px;opacity:.8;font-size:13px}
#loadout .tabs{display:flex;gap:6px;margin:0 0 10px}
#loadout .tabs button{flex:1;min-height:44px;border-radius:14px;border:0;background:rgba(255,255,255,.08);box-shadow:none;color:inherit;font-weight:800}
#loadout .tabs button.on{background:#ffd08a;color:#2a1a0a}
#loadout .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#loadout .card{position:relative;text-align:left;align-items:flex-start;justify-content:flex-start;min-height:118px;border-radius:18px;padding:10px;border:0;background:rgba(255,255,255,.07);box-shadow:none;color:inherit;font:inherit;font-size:12px;line-height:1.35}
#loadout .card b{display:block;font-size:15px;margin:2px 0}
#loadout .card.on{background:rgba(255,208,138,.26)}
#loadout .card.lock{opacity:.55}
#loadout .card .n{position:absolute;right:8px;top:6px;font-weight:800;color:#ffd08a;font-size:16px}
#loadout .card .bar{height:6px;border-radius:3px;background:rgba(255,255,255,.15);margin-top:6px;overflow:hidden}#loadout .card .bar i{display:block;height:100%;background:#ffd08a}
#loadout .go{display:block;width:100%;min-height:56px;margin-top:12px;border-radius:999px;border:0;background:rgba(255,140,40,.85);box-shadow:0 8px 22px rgba(255,120,0,.35);color:#fff;font-size:18px;font-weight:800}
#loadout .go:disabled{opacity:.45}
#loadout .mon{display:grid;grid-template-columns:1fr 1fr;gap:6px}
#loadout .m{border-radius:14px;padding:8px;background:rgba(255,255,255,.07);font-size:12px;line-height:1.35}
#loadout .m b{display:block;font-size:14px}#loadout .m.unk{opacity:.45}#loadout .m.boss{background:rgba(255,120,170,.12)}
#loadout .sum{margin:0 0 8px;font-size:13px}`;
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
    const tabs = `<div class="tabs"><button data-a="tab" data-v="towers" class="${this.tab === 'towers' ? 'on' : ''}">🗼 出戰塔</button><button data-a="tab" data-v="book" class="${this.tab === 'book' ? 'on' : ''}">📖 怪物圖鑑</button></div>`;
    if (this.tab === 'towers') {
      const cards = types.map(t => {
        const d = D.towers[t], on = this.pick.indexOf(t), ok = this.unlocked(t), u = unlockProgress(this.meta, D, t);
        const body = ok
          ? `<span>${esc(d.desc)}</span>`
          : `<span>🔒 ${esc(u.text)}（${u.now}/${u.need}）</span><div class="bar"><i style="width:${Math.round((u.now / Math.max(1, u.need)) * 100)}%"></i></div>`;
        return `<button class="card${on >= 0 ? ' on' : ''}${ok ? '' : ' lock'}" data-a="pick" data-v="${t}">${on >= 0 ? `<span class="n">${on + 1}</span>` : ''}${towerIcon(t, 30)}<b>${esc(d.name)}</b>${body}</button>`;
      }).join('');
      this.el.innerHTML = `<h2>挑選出戰的 ${LOADOUT_SIZE} 種塔</h2><p class="sub">開局後就不能換，整局（包括之後換的地圖）都用這 ${LOADOUT_SIZE} 種。</p>${tabs}
        <div class="grid">${cards}</div>
        <button class="go" data-a="start" ${this.pick.length === LOADOUT_SIZE ? '' : 'disabled'}>${this.pick.length === LOADOUT_SIZE ? '▶ 開戰' : `再選 ${LOADOUT_SIZE - this.pick.length} 種`}</button>`;
    } else {
      const m = this.meta, ids = Object.keys(D.enemies);
      const mons = ids.map(id => {
        const d = D.enemies[id], b = m.bestiary[id];
        if (!b || (!b.seen && !b.cleaned)) return `<div class="m unk${d.boss ? ' boss' : ''}"><b>？？？</b>${d.boss ? '👑 還沒遇過的 Boss' : '還沒遇過'}</div>`;
        return `<div class="m${d.boss ? ' boss' : ''}"><b>${d.boss ? '👑 ' : ''}${esc(d.name)}</b>${esc(d.tip ?? '')}<br>遇到 ${b.seen} 次・洗乾淨 ${b.cleaned} 隻</div>`;
      }).join('');
      this.el.innerHTML = `<h2>怪物圖鑑</h2><p class="sub">把一種怪洗乾淨過就算收集到。</p>${tabs}
        <p class="sum">收集 ${collected(m)}/${ids.length} 種・累計洗乾淨 ${m.cleaned} 隻・守住 ${m.mapsCleared} 張地圖・打倒 Boss ${m.bosses.length}/${ids.filter(i => D.enemies[i].boss).length} 種</p>
        <div class="mon">${mons}</div>
        <button class="go" data-a="tab" data-v="towers">回到挑塔</button>`;
    }
  }
}
