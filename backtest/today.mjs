const S = 'https://etchy-tracker.vercel.app';
const [{ candles: c }, { points }, d] = await Promise.all([
  fetch(S + '/api/ohlcv').then((r) => r.json()),
  fetch(S + '/api/feerates?period=24h').then((r) => r.json()),
  fetch(S + '/api/data').then((r) => r.json()),
]);
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const fh = {}; for (const p of points) (fh[Math.floor(p.time / 3600) * 3600] ||= []).push(p.median);
const fhs = Object.keys(fh).map(Number).sort((a, b) => a - b);
const rows = [];
for (let i = c.length - 30; i < c.length; i++) {
  const x = c[i], vb = med(c.slice(i - 24, i).map((y) => y.volume));
  const prevF = fhs.filter((h) => h < x.time).slice(-24).map((h) => avg(fh[h]));
  const f = fh[x.time] ? avg(fh[x.time]) : null, fb = Math.max(med(prevF) || 0, 0.5);
  const hi24 = Math.max(...c.slice(i - 24, i).map((y) => y.high));
  rows.push({ utc: new Date(x.time * 1000).toISOString().slice(5, 16), close: x.close.toPrecision(4), chg: ((x.close / x.open - 1) * 100).toFixed(1) + '%',
    vol: Math.round(x.volume), volX: (x.volume / vb).toFixed(1), breakout: x.close > hi24 ? 'YES' : '', medFee: f?.toFixed(2) ?? '-', feeX: f ? (f / fb).toFixed(1) : '-' });
}
console.table(rows);
const days = d.revenue.days.slice(-9);
console.log(days.map((x) => `${x.d} fees $${Math.round(x.rev)}`).join('\n'));
