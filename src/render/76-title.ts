// 進入遊戲畫面（標題＋三句簡介＋進入遊戲按鈕）：開啟網頁時最先看到，按下後才進到挑塔畫面
// 照 docs/UI-style.md：完全去背，只用全螢幕壓暗遮罩讓背後的戰場模糊，文字靠陰影與光暈保證可讀
import { icon } from './71-icons';
import { getPortrait } from './74-portrait';

const LINES = [
  '髒兮兮的卡皮巴拉正衝向你的橘子樹！',
  '蓋水槍、泡泡、澡堂，把牠們洗香香。',
  '守住五張地圖，打倒魔王熔岩巨像。',
];
/** 玩家意見：GitHub Issue 表單（.github/ISSUE_TEMPLATE/feedback.yml）。之後改用 Google 表單時只要換這個網址 */
export const FEEDBACK_URL = 'https://github.com/bluesnoteguitar/capybara-tower-defense/issues/new?template=feedback.yml';
/** 標題畫面上排排站的卡皮（圖鑑頭像，程式產生） */
const HEROES = ['clean', 'frog', 'queen'];

export class TitleScreen {
  el = document.createElement('div');

  constructor() {
    this.el.id = 'title'; this.el.hidden = true;
    const css = document.createElement('style');
    css.textContent = `
#title{position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:var(--s4);padding:max(var(--s6),env(safe-area-inset-top)) var(--s5) max(var(--s6),env(safe-area-inset-bottom));background:var(--scrim-bg);backdrop-filter:var(--scrim-blur);-webkit-backdrop-filter:var(--scrim-blur);color:var(--label-1);text-shadow:var(--field-shadow);text-align:center;transition:opacity .35s var(--ease)}
#title.out{opacity:0;pointer-events:none}
#title .heroes{display:flex;gap:var(--s2);align-items:flex-end;justify-content:center;height:112px}
#title .heroes img{width:96px;height:96px;image-rendering:pixelated;filter:var(--icon-shadow);animation:tBob 2.4s var(--ease) infinite}
#title .heroes img:nth-child(2){width:112px;height:112px;animation-delay:.3s}
#title .heroes img:nth-child(3){animation-delay:.6s}
@keyframes tBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
#title h1{margin:0;font-size:40px;line-height:1.15;font-weight:800;letter-spacing:.04em;color:var(--label-1)}
#title h1 em{font-style:normal;color:var(--tint);text-shadow:var(--tint-glow)}
#title .en{margin:-6px 0 0;font-size:13px;letter-spacing:.18em;color:var(--label-2)}
#title ul{list-style:none;margin:var(--s2) 0 var(--s3);padding:0;display:flex;flex-direction:column;gap:var(--s2);max-width:360px}
#title li{font-size:17px;white-space:nowrap;line-height:1.5;color:var(--label-1)}
#title .enter{min-width:220px;min-height:56px;border:0;background:transparent;color:var(--tint);text-shadow:var(--tint-glow);font-size:24px;font-weight:800;display:inline-flex;flex-direction:row;align-items:center;justify-content:center;gap:var(--s2);cursor:pointer}
#title .enter .svg-ico{filter:var(--tint-drop)}
#title .enter:active{transform:scale(.96)}
#title .fb{min-height:44px;padding:var(--s2) var(--s3);color:var(--label-2);font-size:15px;text-decoration:none;display:inline-flex;align-items:center;gap:6px}
#title .fb:active{color:var(--label-1)}
#title .hint{font-size:12px;color:var(--label-3)}
@media (prefers-reduced-motion: reduce){#title .heroes img{animation:none}#title{transition:none}}
`;
    document.head.appendChild(css);
    document.body.appendChild(this.el);
  }

  show(onEnter: () => void) {
    const heroes = HEROES.map(t => { try { return `<img alt="" src="${getPortrait(t, false)}">`; } catch { return ''; } }).join('');
    this.el.innerHTML = `
      <div class="heroes">${heroes}</div>
      <h1>卡皮巴拉<br><em>守橘塔防</em></h1>
      <p class="en">CAPYBARA ORANGE DEFENSE</p>
      <ul>${LINES.map(l => `<li>${l}</li>`).join('')}</ul>
      <button class="enter" data-a="enter">${icon('play', 22)} 進入遊戲</button>
      <a class="fb" href="${FEEDBACK_URL}" target="_blank" rel="noopener">${icon('chat', 18)} 提供意見給作者</a>
      <p class="hint">手機直式遊玩效果最佳・建議開啟聲音</p>`;
    this.el.classList.remove('out');
    this.el.hidden = false;
    const btn = this.el.querySelector('.enter') as HTMLButtonElement;
    btn.addEventListener('click', () => {
      this.el.classList.add('out');
      setTimeout(() => { this.el.hidden = true; }, 350);
      onEnter();
    }, { once: true });
  }
}
