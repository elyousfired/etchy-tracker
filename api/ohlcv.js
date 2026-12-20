// 1h candles for the ETCHY/WBTC pool (USD), from GeckoTerminal.
const POOL = 'A17Ssu23iAdcwLx5YkZ7QxpgdLptpcsegfL9dBZJPhx2';

export default async function handler(req, res) {
  try {
    const r = await fetch(
      `https://api.geckoterminal.com/api/v2/networks/solana/pools/${POOL}/ohlcv/hour?aggregate=1&limit=1000&currency=usd`,
      { headers: { accept: 'application/json' } }
    );
    if (!r.ok) throw new Error('geckoterminal ' + r.status);
    const list = (await r.json()).data?.attributes?.ohlcv_list || [];
    const candles = list
      .map(([t, o, h, l, c, v]) => ({ time: t, open: o, high: h, low: l, close: c, volume: v }))
      .sort((a, b) => a.time - b.time);
    res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=60');
    res.status(200).json({ candles });
  } catch (e) {
    res.status(502).json({ error: String(e.message || e), candles: [] });
  }
}
