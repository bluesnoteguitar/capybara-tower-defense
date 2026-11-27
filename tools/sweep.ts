import { runGame } from '../src/logic/bot';
import { defaultData } from '../src/logic/sim';
const clone = (o: any) => JSON.parse(JSON.stringify(o));
const N = 200;
for (const hpMul of [2.0, 2.2]) for (const countMul of [1.1, 1.15]) {
  const d = clone(defaultData);
  for (const k of Object.keys(d.enemies)) d.enemies[k].hp *= hpMul;
  for (const w of d.waves.waves) for (const g of w) { g.count = Math.max(1, Math.round(g.count * countMul)); g.interval /= countMul; }
  const r = (p: any) => { const rs = Array.from({ length: N }, (_, i) => runGame(i + 1, p, 1/30, d)); return (100 * rs.filter(x => x.won).length / N).toFixed(0) + '% avgWave ' + (rs.reduce((a, x) => a + x.wave, 0) / N).toFixed(1); };
  console.log(`hp×${hpMul} count×${countMul}  novice ${r('novice')}  expert ${r('expert')}`);
}
