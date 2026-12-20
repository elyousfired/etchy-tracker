// Hourly fees/burn history recorded by the GitHub Action (data/hourly.json), with per-hour deltas.
const RAW = 'https://raw.githubusercontent.com/elyousfired/etchy-tracker/main/data/hourly.json';

export default async function handler(req, res) {
  try {
    const r = await fetch(RAW + '?t=' + Math.floor(Date.now() / 60000), { cache: 'no-store' });
    if (!r.ok) throw new Error('history ' + r.status);
    const rows = await r.json();
    const out = rows.map((x, i) => {
      const p = rows[i - 1];
      const gap = p ? (x.t - p.t) / 3600 : null; // hours since previous row (1 if no missed run)
      return {
        ...x,
        hours: gap,
        dFeesSats: p ? x.feesSats - p.feesSats : null,
        dFeesUsd: p ? x.feesUsd - p.feesUsd : null,
        dBurnSats: p ? x.burnSats - p.burnSats : null,
        dBurnUsd: p ? x.burnUsd - p.burnUsd : null,
        dBurnedTokens: p ? x.burnedTokens - p.burnedTokens : null,
        dBuybacks: p ? x.buybacks - p.buybacks : null,
      };
    });
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=120');
    res.status(200).json({ rows: out });
  } catch (e) {
    res.status(200).json({ rows: [], error: String(e.message || e) });
  }
}
