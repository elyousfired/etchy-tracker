// Block fee-rate history from mempool.space: avgFee_50 = median fee (sat/vB) per block group.
const OK = new Set(['24h', '3d', '1w', '1m', '3m', '6m', '1y', '2y', '3y', 'all']);

export default async function handler(req, res) {
  const period = OK.has(req.query?.period) ? req.query.period : '1w';
  try {
    if (period === '24h') {
      // exact per-block median (decimals), 15 blocks per page, ~150 blocks
      const tip = Number(await (await fetch('https://mempool.space/api/blocks/tip/height')).text());
      const pages = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          fetch(`https://mempool.space/api/v1/blocks/${tip - i * 15}`).then((r) => (r.ok ? r.json() : []), () => [])
        )
      );
      const seen = new Set();
      const points = pages.flat()
        .filter((b) => b && !seen.has(b.height) && seen.add(b.height) && b.extras)
        .map((b) => {
          const fr = b.extras.feeRange || [];
          return { time: b.timestamp, h: b.height, p10: fr[1], p25: fr[2], median: b.extras.medianFee, p75: fr[4], p90: fr[5] };
        })
        .sort((a, b) => a.time - b.time)
        .filter((x, i, a) => i === 0 || x.time > a[i - 1].time);
      res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=120');
      return res.status(200).json({ period, exact: true, points });
    }
    const r = await fetch(`https://mempool.space/api/v1/mining/blocks/fee-rates/${period}`, { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('mempool ' + r.status);
    const rows = await r.json();
    const points = rows
      .map((x) => ({ time: x.timestamp, h: x.avgHeight, p10: x.avgFee_10, p25: x.avgFee_25, median: x.avgFee_50, p75: x.avgFee_75, p90: x.avgFee_90 }))
      .sort((a, b) => a.time - b.time)
      .filter((x, i, a) => i === 0 || x.time > a[i - 1].time);
    res.setHeader('Cache-Control', 's-maxage=120, stale-while-revalidate=300');
    res.status(200).json({ period, points });
  } catch (e) {
    res.status(502).json({ period, points: [], error: String(e.message || e) });
  }
}
