// 78 通關畫面：五張地圖第一次全部守住時跳出來，恭喜玩家、顯示戰績，並產生一張分享卡分享給朋友
// 分享：手機系統分享（可附圖，LINE／IG／訊息都在裡面）、LINE、複製連結、存成圖片
// 照 docs/UI-style.md：全螢幕壓暗遮罩、文字與按鈕完全去背
import type { Sim } from '../logic/sim';
import { getPortrait } from './74-portrait';
import { icon } from './71-icons';

/** 正式遊玩網址（分享出去的連結一律用這個，不用當下網址：試玩頁或本機檔案朋友打不開） */
export const GAME_URL = 'https://bluesnoteguitar.github.io/capybara-tower-defense/';
const GAME_NAME = '卡皮巴拉守橘塔防';

/** 秒數 → 「12 分 34 秒」 */
export function fmtTime(sec: number) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  return m ? `${m} 分 ${s % 60} 秒` : `${s} 秒`;
}

/** 分享文字（不放 emoji，連結另外帶） */
export function shareText(st: { time: number; cleaned: number; retries: number }) {
  return `我在《${GAME_NAME}》守住了五張地圖！花了 ${fmtTime(st.time)}、洗乾淨 ${st.cleaned} 隻卡皮巴拉${st.retries ? `、重來 ${st.retries} 次` : '、一次都沒重來'}。\n邀請你一起來玩，點下面的連結就能直接在手機或電腦上玩（免安裝）：`;
}

const loadImg = (src: string) => new Promise<HTMLImageElement>((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });

/** 分享卡：1080×1350 直式（IG／LINE 貼文都好看），程式畫成跟遊戲同一套低多邊形＋像素風 */
async function drawCard(sim: Sim, time: number): Promise<HTMLCanvasElement> {
  const W = 1080, H = 1350;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!;
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
  // 背景：淡草綠天空＋兩層草地（平面色塊，不用漸層）
  c.fillStyle = '#bcd9a8'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#a3c98a'; c.fillRect(0, 760, W, H - 760);
  c.fillStyle = '#7fb069'; c.fillRect(0, 820, W, H - 820);
  c.fillStyle = '#d8b67c'; c.fillRect(0, 1185, W, 70);
  c.fillStyle = '#b8935a'; c.fillRect(0, 1255, W, 10);
  // 低多邊形小山（三角形）
  const hill = (x: number, w: number, h: number, col: string) => { c.fillStyle = col; c.beginPath(); c.moveTo(x, 760); c.lineTo(x + w / 2, 760 - h); c.lineTo(x + w, 760); c.fill(); };
  hill(-80, 420, 150, '#9cc082'); hill(260, 520, 210, '#93b97a'); hill(700, 460, 170, '#9cc082');

  const text = (s: string, x: number, y: number, size: number, col: string, weight = 700, align: CanvasTextAlign = 'center') => {
    c.font = `${weight} ${size}px ${font}`; c.textAlign = align; c.textBaseline = 'alphabetic';
    c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillText(s, x + 2, y + 3);
    c.fillStyle = col; c.fillText(s, x, y);
  };
  text(GAME_NAME, W / 2, 120, 44, '#5e8c4a', 700);
  text('五張地圖全破！', W / 2, 230, 104, '#3b2a20', 800);
  text('橘子樹守住了', W / 2, 300, 44, '#95633a', 600);

  // 主角：乾淨卡皮巴拉＋橘子（用圖鑑的 3D 頭像，最近鄰放大成像素風）
  c.imageSmoothingEnabled = false;
  try {
    const hero = await loadImg(getPortrait('clean', false));
    c.fillStyle = 'rgba(40,30,20,0.22)'; c.beginPath(); c.ellipse(W / 2, 745, 200, 34, 0, 0, Math.PI * 2); c.fill();
    c.drawImage(hero, W / 2 - 200, 340, 400, 400);
  } catch { /* 頭像失敗就只畫文字 */ }
  // 五隻 Boss：一排頭像＋名字
  const bosses: string[] = sim.d.levels?.bosses ?? [];
  const n = bosses.length, cell = 196, x0 = W / 2 - (n * cell) / 2;
  text('打倒的魔王', W / 2, 860, 38, '#ffffff', 700);
  for (let i = 0; i < n; i++) {
    const t = bosses[i], cx = x0 + cell * i + cell / 2;
    try { const im = await loadImg(getPortrait(t, false)); c.drawImage(im, cx - 80, 880, 160, 160); } catch { /* 略過 */ }
    // 名字完整顯示（取空白前的稱號），太長就縮小字體塞進格子
    const name = String(sim.d.enemies[t]?.name ?? '').split(/\s+/)[0];
    let size = 28;
    c.font = `600 ${size}px ${font}`;
    while (size > 18 && c.measureText(name).width > cell - 12) { size -= 1; c.font = `600 ${size}px ${font}`; }
    text(name, cx, 1078, size, '#ffffff', 600);
  }
  // 戰績
  const st = `${fmtTime(time)}・洗乾淨 ${sim.stats.cleaned} 隻・${sim.retries ? `重來 ${sim.retries} 次` : '零重來'}`;
  text(st, W / 2, 1150, 40, '#ffffff', 700);
  // 連結
  text('邀請你一起玩！點連結就能玩（免安裝）', W / 2, 1232, 36, '#3b2a20', 700);
  text(GAME_URL.replace(/^https:\/\//, '').replace(/\/$/, ''), W / 2, 1318, 30, '#3b2a20', 600);
  return cv;
}

const CONFETTI = ['#ff9800', '#ffe066', '#3fa9f5', '#66bb6a', '#ff8fb1', '#ffffff'];

export class VictoryScreen {
  el = document.createElement('div');
  isOpen = false;
  /** 「繼續挑戰第二輪」 */
  onContinue: () => void = () => {};
  /** 「回到第 1 張地圖・重新挑塔」 */
  onRestart: () => void = () => {};
  private card: HTMLCanvasElement | null = null;
  private stats = { time: 0, cleaned: 0, retries: 0 };
  private noteEl!: HTMLElement;

  constructor() {
    this.el.id = 'victory'; this.el.hidden = true;
    const css = document.createElement('style');
    css.textContent = `
#victory{position:fixed;inset:0;z-index:57;overflow:hidden auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:var(--s2);padding:max(var(--s5),env(safe-area-inset-top)) var(--s4) max(var(--s5),env(safe-area-inset-bottom));background:var(--scrim-bg);backdrop-filter:var(--scrim-blur);-webkit-backdrop-filter:var(--scrim-blur);color:var(--label-1);text-shadow:var(--field-shadow);text-align:center}
#victory[hidden]{display:none}
#victory .kicker{margin:0;font-size:15px;font-weight:600;color:var(--label-2);letter-spacing:.08em}
#victory h2{margin:0;font-size:38px;font-weight:800;line-height:1.15;color:var(--tint);text-shadow:var(--tint-glow)}
#victory .sub{margin:0;font-size:17px;font-weight:600}
#victory .stats{display:flex;flex-wrap:wrap;justify-content:center;gap:var(--s1) var(--s4);margin:var(--s1) 0;font-size:15px;color:var(--label-2);font-variant-numeric:tabular-nums}
#victory .stats b{color:var(--label-1);font-size:20px;display:block}
#victory img.card{width:min(46vw,210px);aspect-ratio:1080/1350;image-rendering:pixelated;filter:drop-shadow(0 8px 20px rgba(0,0,0,.45));margin:var(--s1) 0}
#victory button{min-height:48px;border:0;background:transparent;font:inherit;cursor:pointer;color:var(--label-1);display:inline-flex;flex-direction:row;align-items:center;justify-content:center;gap:6px;transition:transform .15s var(--spring)}
#victory button:active{transform:scale(.95)}
#victory .share{color:var(--tint);text-shadow:var(--tint-glow);font-size:22px;font-weight:800;min-width:200px}
#victory .share .svg-ico{filter:var(--tint-drop)}
#victory .row{display:flex;flex-wrap:wrap;justify-content:center;gap:0 var(--s4);font-size:15px;font-weight:600}
#victory .row button{color:var(--label-2)}
#victory .next{font-size:17px;font-weight:700}
#victory .link{margin:0;font-size:13px;color:var(--label-2);line-height:1.6}
#victory .link a{color:var(--label-1);font-size:14px;font-weight:600;word-break:break-all}
#victory .note{min-height:20px;margin:0;font-size:13px;color:var(--green)}
#victory .confetti{position:absolute;inset:0;pointer-events:none;overflow:hidden}
#victory .confetti i{position:absolute;top:-24px;width:9px;height:15px;border-radius:2px;opacity:.95;animation:vfall linear forwards}
@keyframes vfall{to{transform:translate3d(var(--dx),112vh,0) rotate(var(--rot));opacity:.9}}
@media (prefers-reduced-motion:reduce){#victory .confetti{display:none}#victory button{transition:none}}
`;
    document.head.appendChild(css);
    document.body.appendChild(this.el);
  }

  async show(sim: Sim, time: number) {
    this.stats = { time, cleaned: sim.stats.cleaned, retries: sim.retries };
    const bosses = (sim.d.levels?.bosses ?? []).length;
    const confetti = Array.from({ length: 46 }, (_, i) => {
      const col = CONFETTI[i % CONFETTI.length];
      const left = Math.random() * 100, dur = 2.6 + Math.random() * 2.2, delay = Math.random() * 1.4;
      const dx = `${(Math.random() - 0.5) * 120}px`, rot = `${Math.round(360 + Math.random() * 720)}deg`;
      return `<i style="left:${left}%;background:${col};animation-duration:${dur}s;animation-delay:${delay}s;--dx:${dx};--rot:${rot}"></i>`;
    }).join('');
    this.el.innerHTML = `
      <div class="confetti">${confetti}</div>
      <p class="kicker">${GAME_NAME}</p>
      <h2>恭喜通關！</h2>
      <p class="sub">五張地圖全部守住，打倒了 ${bosses} 隻魔王。<br>橘子樹平安無事，卡皮巴拉們也都洗香香了。</p>
      <div class="stats">
        <span><b>${fmtTime(time)}</b>遊玩時間</span>
        <span><b>${sim.stats.cleaned}</b>洗乾淨</span>
        <span><b>${sim.retries}</b>重來次數</span>
        <span><b>${sim.stats.coinsEarned}</b>累計金幣</span>
      </div>
      <img class="card" alt="分享卡預覽">
      <button class="share" data-v="share">${icon('play', 20)} 分享給朋友玩</button>
      <p class="link">遊戲連結（朋友點開就能玩，免安裝）<br><a href="${GAME_URL}" target="_blank" rel="noopener">${GAME_URL.replace(/^https:\/\//, '').replace(/\/$/, '')}</a></p>
      <div class="row">
        <button data-v="line">用 LINE 傳給朋友玩</button>
        <button data-v="copy">複製遊戲連結</button>
        <button data-v="save">存成圖片</button>
      </div>
      <p class="note"></p>
      <button class="next" data-v="continue">繼續挑戰第二輪（更難）</button>
      <button data-v="restart">回到第 1 張地圖・重新挑塔</button>`;
    this.noteEl = this.el.querySelector('.note')!;
    this.el.querySelectorAll('button[data-v]').forEach(b => b.addEventListener('click', () => this.act((b as HTMLElement).dataset.v!)));
    this.isOpen = true;
    this.el.hidden = false;
    this.el.scrollTop = 0;
    // 分享卡在背景畫，畫好就放進預覽
    this.card = null;
    try {
      this.card = await drawCard(sim, time);
      (this.el.querySelector('img.card') as HTMLImageElement).src = this.card.toDataURL('image/png');
    } catch { (this.el.querySelector('img.card') as HTMLElement).remove(); }
  }

  close() { this.isOpen = false; this.el.hidden = true; this.el.innerHTML = ''; }

  private note(t: string) { this.noteEl.textContent = t; }

  private async copy() {
    const t = `${shareText(this.stats)}\n${GAME_URL}`;
    try { await navigator.clipboard.writeText(t); this.note('已複製遊戲連結，貼給朋友就能玩'); return; } catch { /* 改用舊方法 */ }
    const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); this.note('已複製遊戲連結，貼給朋友就能玩'); } catch { this.note('這個瀏覽器不能自動複製，請長按上面的遊戲連結複製'); }
    ta.remove();
  }

  private async blob(): Promise<Blob | null> {
    if (!this.card) return null;
    return new Promise(ok => this.card!.toBlob(b => ok(b), 'image/png'));
  }

  private async act(v: string) {
    if (v === 'continue') { this.close(); this.onContinue(); return; }
    if (v === 'restart') { this.close(); this.onRestart(); return; }
    if (v === 'copy') { await this.copy(); return; }
    if (v === 'line') {
      const u = `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(GAME_URL)}&text=${encodeURIComponent(shareText(this.stats))}`;
      window.open(u, '_blank', 'noopener');
      return;
    }
    if (v === 'save') {
      if (!this.card) { this.note('分享卡還在畫，稍等一下'); return; }
      const a = document.createElement('a');
      a.href = this.card.toDataURL('image/png'); a.download = 'capybara-tower-defense-clear.png';
      document.body.appendChild(a); a.click(); a.remove();
      this.note('圖片已下載；手機上也可以長按預覽圖儲存');
      return;
    }
    if (v === 'share') {
      const data: ShareData = { title: `一起來玩《${GAME_NAME}》`, text: shareText(this.stats), url: GAME_URL };
      try {
        const b = await this.blob();
        const file = b ? new File([b], 'capybara-tower-defense-clear.png', { type: 'image/png' }) : null;
        if (file && navigator.canShare?.({ files: [file] })) {
          // 帶圖分享時有些 App 會丟掉 url，所以網址也寫進文字
          await navigator.share({ title: data.title, text: `${data.text}\n${GAME_URL}`, files: [file] });
        } else if (navigator.share) {
          await navigator.share(data);
        } else {
          await this.copy();
          return;
        }
        this.note('謝謝你分享！');
      } catch (e) {
        if ((e as Error)?.name === 'AbortError') return; // 玩家自己取消
        await this.copy();
      }
    }
  }
}
