// Backtest: which signal from the site's data catches ETCHY pumps early. Signal at candle close -> entry at that close.
const S = 'https://etchy-tracker.vercel.app';
const { candles: c } = await (await fetch(S + '/api/ohlcv')).json();
const { revenue } = await (await fetch(S + '/api/data')).json();
const days = revenue.days; // daily fees/buyback USD
// BTC median fee per block (mempool.space, 3m history, whole sat/vB) -> per-hour average, known at hour close
const { points: fp } = await (await fetch(S + '/api/feerates?period=3m')).json();
const fh = {}; for (const p of fp) { const h = Math.floor(p.time / 3600) * 3600; (fh[h] ||= []).push(p.median); }
const feeAt = (t) => { const a = fh[t]; return a ? a.reduce((x, y) => x + y, 0) / a.length : null; };
function feeSpike(i, k, abs) {
  const f = feeAt(c[i].time); if (f == null) return false;
  const prev = c.slice(i - H, i).map((x) => feeAt(x.time)).filter((x) => x != null);
  if (prev.length < 12) return false;
  const m = Math.max(med(prev), 0.5); // floor: data is rounded to whole sat/vB
  return f > k * m && f >= abs;
}
const H = 24, PUMP = 0.25, COST = 0.01, COOLDOWN = 12;
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

// daily fee/burn spike known only after the day closes -> usable from 00:00 next day
const dayIdx = Object.fromEntries(days.map((d, i) => [d.d, i]));
function daySpike(t, key, k) {
  const d = new Date((t - 86400) * 1000).toISOString().slice(0, 10); // yesterday (closed)
  const i = dayIdx[d]; if (i == null || i < 7) return false;
  const prev = days.slice(i - 7, i).map((x) => x[key]);
  const avg = prev.reduce((a, b) => a + b, 0) / 7;
  return avg > 0 && days[i][key] > k * avg;
}

const sig = {
  'Vol 3x (green)': (i) => c[i].volume > 3 * med(c.slice(i - H, i).map((x) => x.volume)) && c[i].close > c[i].open,
  'Vol 5x (green)': (i) => c[i].volume > 5 * med(c.slice(i - H, i).map((x) => x.volume)) && c[i].close > c[i].open,
  'Breakout 24h high': (i) => c[i].close > Math.max(...c.slice(i - H, i).map((x) => x.high)),
  'Vol 3x + breakout': (i) => sig['Vol 3x (green)'](i) && sig['Breakout 24h high'](i),
  '1h candle +8%': (i) => c[i].close / c[i].open - 1 > 0.08,
  'Fees day 2x (yesterday)': (i) => new Date(c[i].time * 1000).getUTCHours() === 0 && daySpike(c[i].time, 'rev', 2),
  'Burn day 2x (yesterday)': (i) => new Date(c[i].time * 1000).getUTCHours() === 0 && daySpike(c[i].time, 'burn', 2),
  'Fees 2x + breakout': (i) => { const d = Math.floor(c[i].time / 86400) * 86400; return daySpike(d, 'rev', 2) && sig['Breakout 24h high'](i); },
  'BTC median fee 2x (>=2)': (i) => feeSpike(i, 2, 2),
  'BTC median fee 3x (>=3)': (i) => feeSpike(i, 3, 3),
  'Median fee 2x + green': (i) => feeSpike(i, 2, 2) && c[i].close > c[i].open,
  'Median fee 2x + vol 3x': (i) => feeSpike(i, 2, 2) && c[i].volume > 3 * med(c.slice(i - H, i).map((x) => x.volume)),
  ...Object.fromEntries([6, 12, 24].flatMap((L) => {
    const brk = (i) => c[i].close > Math.max(...c.slice(i - L, i).map((x) => x.high));
    const v3 = (i) => c[i].volume > 3 * med(c.slice(i - H, i).map((x) => x.volume)) && c[i].close > c[i].open;
    return [[`Breakout ${L} candles`, brk], [`Vol3x + breakout ${L}`, (i) => v3(i) && brk(i)]];
  })),
  'Baseline (every hour)': () => true,
};

const rows = [];
for (const [name, f] of Object.entries(sig)) {
  let last = -1e9; const r = [];
  for (let i = H; i < c.length - H; i++) {
    if (name !== 'Baseline (every hour)' && i - last < COOLDOWN) continue;
    if (!f(i)) continue;
    last = i;
    const e = c[i].close, fut = c.slice(i + 1, i + 1 + H);
    r.push({ r6: c[i + 6].close / e - 1 - COST, r24: c[i + H].close / e - 1 - COST,
      up: Math.max(...fut.map((x) => x.high)) / e - 1, dd: Math.min(...fut.map((x) => x.low)) / e - 1 });
  }
  const avg = (k) => r.length ? (r.reduce((a, x) => a + x[k], 0) / r.length * 100).toFixed(1) + '%' : '-';
  rows.push({ signal: name, n: r.length, 'pump≥25% in 24h': r.length ? (r.filter((x) => x.up >= PUMP).length / r.length * 100).toFixed(0) + '%' : '-',
    'avg 6h': avg('r6'), 'avg 24h': avg('r24'), 'win 24h': r.length ? (r.filter((x) => x.r24 > 0).length / r.length * 100).toFixed(0) + '%' : '-',
    'avg max up': avg('up'), 'avg max dd': avg('dd') });
}
console.log(`candles ${c.length} (${new Date(c[0].time*1000).toISOString().slice(0,10)} -> ${new Date(c.at(-1).time*1000).toISOString().slice(0,10)}), days ${days.length}, cost ${COST*100}% roundtrip`);
const fv = Object.values(fh).map((a) => a.reduce((x, y) => x + y, 0) / a.length);
console.log(`fee hours ${fv.length}, from ${new Date(fp[0].time*1000).toISOString().slice(0,10)}; median fee distribution: 0:${fv.filter(x=>x<0.5).length} 1:${fv.filter(x=>x>=0.5&&x<1.5).length} 2+:${fv.filter(x=>x>=1.5).length} 5+:${fv.filter(x=>x>=5).length}`);
console.table(rows);
