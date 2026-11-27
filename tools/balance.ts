// 無頭平衡模擬：npx tsx tools/balance.ts [N]
import { runGame } from '../src/logic/bot';

const N = Number(process.argv[2] ?? 300);
for (const policy of ['novice', 'expert'] as const) {
  const rs = Array.from({ length: N }, (_, i) => runGame(i + 1, policy));
  const wins = rs.filter(r => r.won);
  const waveHist: Record<number, number> = {};
  rs.filter(r => !r.won).forEach(r => (waveHist[r.wave] = (waveHist[r.wave] ?? 0) + 1));
  const avg = (a: number[]) => (a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)).toFixed(1);
  console.log(`[${policy}] 勝率 ${(100 * wins.length / N).toFixed(1)}%  平均剩餘HP(勝) ${avg(wins.map(r => r.hp))}  平均時長 ${avg(rs.map(r => r.time))}s  漏怪 ${avg(rs.map(r => r.leaked))}`);
  console.log(`   死在第幾波:`, JSON.stringify(waveHist));
}
