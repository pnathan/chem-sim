// Re-run the Ms benchmark: node scripts/msBenchmark.mjs  (downloads the public database at run time; it is not stored in the repository)
import { msAndrews, MS_LIMITS } from '../src/model/steelAlloy.js';
const url = 'https://raw.githubusercontent.com/EAH-Materials/MartensiteStart_DeepLearning/main/data/MsDatabase_2022_complete.csv';
const text = await (await fetch(url)).text();
const [head, ...lines] = text.trim().split('\n'); const cols = head.split(',');
const rows = lines.map((l) => Object.fromEntries(l.split(',').map((v, i) => [cols[i], Number(v)])));
const stat = (sel, name) => { const r = sel.map((x) => (x.Ms - 273.15) - msAndrews(x).value), n = r.length, m = r.reduce((a, b) => a + b, 0) / n;
  console.log(`${name}: n=${n} bias ${m.toFixed(1)} MAE ${(r.reduce((a, b) => a + Math.abs(b), 0) / n).toFixed(1)} RMSE ${Math.sqrt(r.reduce((a, b) => a + b * b, 0) / n).toFixed(1)} (C)`); };
const inside = rows.filter((x) => Object.entries(MS_LIMITS).every(([k, v]) => x[k] <= v));
stat(inside, 'inside limits'); for (const [lo, hi] of [[0, 0.1], [0.1, 0.3], [0.3, 0.6]]) stat(inside.filter((x) => x.C >= lo && x.C < hi), `C ${lo}-${hi}`);
