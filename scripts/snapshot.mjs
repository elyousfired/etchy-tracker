// Hourly snapshot of Etchy fees + burn (+ price). Plain Node, no AI, no keys.
// Appends one row per UTC hour to data/hourly.json. Run: node scripts/snapshot.mjs
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const FILE = new URL('../data/hourly.json', import.meta.url);
const PAIR = 'A17Ssu23iAdcwLx5YkZ7QxpgdLptpcsegfL9dBZJPhx2';

async function j(url) {
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(url, { headers: { accept: 'application/json' } });
      if (r.ok) return r.json();
    } catch {}
    await new Promise((s) => setTimeout(s, 8000));
  }
  throw new Error('failed ' + url);
}

const rev = await j('https://api.etchy.fun/api/etchy-token/revenue');
const t = rev.totals;
if (!t) throw new Error('no totals');
let price = null, mcap = null;
try {
  const d = await j(`https://api.dexscreener.com/latest/dex/pairs/solana/${PAIR}`);
  const p = d.pair || d.pairs?.[0];
  price = Number(p.priceUsd); mcap = p.marketCap;
} catch {}

const now = new Date();
const hour = Math.floor(now.getTime() / 3600000) * 3600; // unix sec, start of UTC hour
const row = {
  t: hour,
  feesSats: t.revenueUnits,
  feesUsd: t.revenueUsd,
  burnSats: t.buybackFromEtchyUnits,
  burnUsd: t.buybackFromEtchyUsd,
  burnedTokens: Number(BigInt(t.burnedUnits) / 1000000n),
  buybacks: t.buybacks,
  miningSats: t.miningUnits,
  keptSats: t.leftUnits,
  priceUsd: price,
  mcap,
  readAt: rev.readAt,
};

await mkdir(new URL('../data/', import.meta.url), { recursive: true });
let rows = [];
try { rows = JSON.parse(await readFile(FILE, 'utf8')); } catch {}
rows = rows.filter((r) => r.t !== hour); // one row per hour, keep latest read
rows.push(row);
rows.sort((a, b) => a.t - b.t);
await writeFile(FILE, JSON.stringify(rows, null, 0).replace(/},{/g, '},\n{') + '\n');
console.log(new Date(hour * 1000).toISOString(), 'fees', row.feesSats / 1e8, 'BTC  burned', row.burnedTokens, 'rows', rows.length);
