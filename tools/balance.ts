// 無頭平衡模擬：npx tsx tools/balance.ts [N]
// 分兩段：
//   【固定難度】關掉動態難度，量「基礎數值」：新手 50–70%、熟練 ≥ 95%
//   【動態難度】實際遊玩設定（Cinderwatch press）：新手 60–75%、熟練 ≥ 90%、熟練一局 ≤ 10 分鐘
import { runGame } from '../src/logic/bot';
import { defaultData } from '../src/logic/sim';

const N = Number(process.argv[2] ?? 300);
const off = { ...defaultData, waves: { ...defaultData.waves, press: { ...defaultData.waves.press, enabled: false } } };
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const mark = (ok: boolean) => (ok ? '✅' : '❌');

function run(label: string, data: any, gate: { novice: [number, number]; expert: number; expertTime?: number }) {
  console.log(`【${label}】`);
  for (const policy of ['novice', 'expert'] as const) {
    const rs = Array.from({ length: N }, (_, i) => runGame(i + 1, policy, undefined, data));
    const wins = rs.filter(r => r.won);
    const rate = (100 * wins.length) / N, time = avg(rs.map(r => r.time));
    const waveHist: Record<number, number> = {};
    rs.filter(r => !r.won).forEach(r => (waveHist[r.wave] = (waveHist[r.wave] ?? 0) + 1));
    const ok = policy === 'novice'
      ? rate >= gate.novice[0] && rate <= gate.novice[1]
      : rate >= gate.expert && (gate.expertTime == null || time <= gate.expertTime);
    const goal = policy === 'novice' ? `${gate.novice[0]}–${gate.novice[1]}%` : `≥ ${gate.expert}%${gate.expertTime ? `、≤ ${gate.expertTime}s` : ''}`;
    console.log(`[${policy}] 勝率 ${rate.toFixed(1)}%  平均剩餘HP(勝) ${avg(wins.map(r => r.hp)).toFixed(1)}  平均時長 ${time.toFixed(1)}s  漏怪 ${avg(rs.map(r => r.leaked)).toFixed(1)}  ${mark(ok)} 目標 ${goal}`);
    console.log(`   死在第幾波:`, JSON.stringify(waveHist));
  }
}

run('固定難度（基礎數值）', off, { novice: [50, 70], expert: 95 });
if (defaultData.waves.press?.enabled) run('動態難度（實際遊玩）', defaultData, { novice: [60, 75], expert: 90, expertTime: 600 });
