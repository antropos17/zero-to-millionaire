/* Темп экономики: покупки по возрастам, самая длинная пауза без покупок до миллиона, деньги по возрастам.
   Обёртка над tools/sim.js, сам sim.js не меняется. Запуск: ONLY=casual N=200 L=0 LIFE=1 node tools/pace.js */
const path = require('path');
const repo = process.argv[2] || path.join(__dirname, "..");
const Core = require(path.join(repo, 'src/core.js'));
const lives = []; let cur = null;
const origNew = Core.newState;
Core.newState = function (...a) { const s = origNew.apply(this, a); cur = { buys: [], money: {}, s }; lives.push(cur); return s; };
const origAct = Core.act;
Core.act = function (s, k) { const ok = origAct.call(this, s, k); if (ok && cur && cur.s === s && k !== 'job' && k !== 'gym') cur.buys.push({ m: s.month, k }); return ok; };
const origSpin = Core.spin;
Core.spin = function (s, ...r) { const o = origSpin.call(this, s, ...r); if (cur && cur.s === s && s.month % 60 === 0) cur.money[Core.age(s)] = Math.round(s.money); return o; };
process.on('exit', () => {
  const med = (a) => { a = a.slice().sort((x, y) => x - y); return a.length ? a[Math.floor((a.length - 1) / 2)] : NaN; };
  const buckets = [[18, 25], [25, 35], [35, 45], [45, 55], [55, 65]];
  const out = [];
  for (const [a, b] of buckets) out.push(`${a}-${b}: ${med(lives.map((L) => L.buys.filter((x) => { const g = 18 + Math.floor(x.m / 12); return g >= a && g < b; }).length))}`);
  console.log('покупок (медиана) по возрастам:', out.join('  '));
  const gaps = lives.map((L) => { let last = 0, g = 0; for (const x of L.buys) { g = Math.max(g, x.m - last); last = x.m; } const end = L.s.wonAt != null ? L.s.wonAt : L.s.month; return Math.max(g, end - last); });
  console.log('самая длинная пауза без покупок до миллиона, мес: p10/med/p90', [0.1, 0.5, 0.9].map((q) => gaps.slice().sort((x, y) => x - y)[Math.floor(q * (gaps.length - 1))]).join('/'));
  const ages = [23, 28, 33, 38, 43, 48, 53, 58, 63];
  console.log('деньги (медиана) по возрастам:', ages.map((g) => `${g}:${med(lives.map((L) => L.money[g]).filter((v) => v != null))}`).join(' '));
  const kinds = {}; lives.forEach((L) => L.buys.forEach((x) => { const k = x.k.split(':')[0] === 'up' || x.k.split(':')[0] === 'add' || x.k.split(':')[0] === 'cut' ? x.k : x.k; kinds[k] = (kinds[k] || 0) + 1; }));
  console.log('всего покупок на жизнь по видам:', Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / lives.length).toFixed(1)}`).join(', '));
});
require(path.join(repo, 'tools/sim.js'));
