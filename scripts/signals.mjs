// Hourly: keep 1h candles + hourly BTC median fee forever, and log the 4 live signals for the last closed 1h candle.
// Same rules as the site panel and backtest/bt.mjs. Plain Node, no AI, no keys.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const POOL = 'A17Ssu23iAdcwLx5YkZ7QxpgdLptpcsegfL9dBZJPhx2';
const dir = new URL('../data/', import.meta.url);
const f = (n) => new URL(n, dir);
const load = async (n) => { try { return JSON.parse(await readFile(f(n), 'utf8')); } catch { return []; } };
const save = (n, rows) => writeFile(f(n), JSON.stringify(rows).replace(/},{/g, '},\n{') + '\n');
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
async function j(url, text) {
  for (let i = 0; i < 5; i++) {
    try { const r = await fetch(url); if (r.ok) return text ? r.text() : r.json(); } catch {}
    await new Promise((s) => setTimeout(s, 8000));
  }
  throw new Error('failed ' + url);
}
const merge = (old, add, key = 'time') => {
  const m = new Map(old.map((x) => [x[key], x])); for (const x of add) m.set(x[key], x);
  return [...m.values()].sort((a, b) => a[key] - b[key]);
};
await mkdir(dir, { recursive: true });

// 1) 1h candles (keep everything, GeckoTerminal only serves the last 1000)
const g = await j(`https://api.geckoterminal.com/api/v2/networks/solana/pools/${POOL}/ohlcv/hour?aggregate=1&limit=1000&currency=usd`);
const fresh = g.data.attributes.ohlcv_list.map(([time, open, high, low, close, volume]) => ({ time, open, high, low, close, volume }));
const candles = merge(await load('candles_1h.json'), fresh);
await save('candles_1h.json', candles);

// 2) BTC median fee per hour (exact, from the last ~150 blocks)
let blocks = [];
try {
  const tip = Number(await j('https://mempool.space/api/blocks/tip/height', true));
  blocks = (await Promise.all(Array.from({ length: 10 }, (_, i) => j(`https://mempool.space/api/v1/blocks/${tip - i * 15}`).catch(() => [])))).flat();
} catch (e) { console.log('mempool unavailable:', e.message); }
const byH = {};
for (const b of blocks) if (b?.extras) (byH[Math.floor(b.timestamp / 3600) * 3600] ||= new Map()).set(b.height, b.extras.medianFee);
const nowH = Math.floor(Date.now() / 3600000) * 3600;
const feeRows = Object.entries(byH).filter(([h]) => +h < nowH)
  .map(([h, m]) => ({ time: +h, medianFee: +avg([...m.values()]).toFixed(4), blocks: m.size }));
const fees = merge(await load('fees_1h.json'), feeRows);
await save('fees_1h.json', fees);

// 3) signals for every closed 1h candle of the last 24h that is not logged yet (fills hours a missed run skipped)
const cc = candles.filter((x) => x.time < nowH);
const fmap = new Map(fees.map((x) => [x.time, x.medianFee]));
let days = [];
try { days = (await j('https://api.etchy.fun/api/etchy-token/revenue')).days; } catch (e) { console.log('etchy api unavailable:', e.message); }
const log = await load('signals.json');
const done = new Set(log.map((x) => x.time));
const newRows = [];
for (let k = cc.length - 24; k < cc.length; k++) {
  if (k < 25 || (done.has(cc[k].time) && k !== cc.length - 1)) continue;
  newRows.push(signalRow(k));
}
await save('signals.json', merge(log, newRows));
for (const row of newRows) console.log(row.utc, 'signals:', ['fee3', 'feeVol', 'etchyFees2', 'volBreakout'].filter((k) => row[k]).join(',') || 'none');
console.log('candles', candles.length, 'fee hours', fees.length, 'logged', newRows.length);

function signalRow(k) {
const lc = cc[k], prev = cc.slice(k - 24, k);
const volX = lc.volume / med(prev.map((x) => x.volume));
const hi24 = Math.max(...prev.map((x) => x.high));
const feeLast = fmap.get(lc.time) ?? null;
const feeBase = Math.max(med(fees.filter((x) => x.time < lc.time).slice(-24).map((x) => x.medianFee)) || 0, 0.5);
const today = new Date((lc.time + 3600) * 1000).toISOString().slice(0, 10); // day when the candle closed
const di = days.map((d) => d.d < today).lastIndexOf(true);
const feeDayX = di >= 7 ? days[di].revenueUsd / avg(days.slice(di - 7, di).map((d) => d.revenueUsd)) : null;

const s = {
  fee3: feeLast != null && feeLast > 3 * feeBase && feeLast >= 3,
  feeVol: feeLast != null && feeLast > 2 * feeBase && feeLast >= 2 && volX > 3,
  etchyFees2: feeDayX != null && feeDayX > 2,
  volBreakout: volX > 3 && lc.close > hi24 && lc.close > lc.open,
};
const row = {
  time: lc.time, utc: new Date(lc.time * 1000).toISOString().slice(0, 16),
  close: lc.close, volume: Math.round(lc.volume), volX: +volX.toFixed(2), hi24, medianFee: feeLast, feeBase: +feeBase.toFixed(3),
  feeX: feeLast != null ? +(feeLast / feeBase).toFixed(2) : null, etchyFeesDay: days[di]?.d, etchyFeesX: feeDayX && +feeDayX.toFixed(2),
  ...s, any: Object.values(s).some(Boolean), combo: s.fee3 && s.etchyFees2,
};
return row;
}
