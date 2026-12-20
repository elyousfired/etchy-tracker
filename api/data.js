// One endpoint: Etchy revenue + DexScreener pair + mempool.space, fetched server-side (no CORS issues).
const PAIR = 'A17Ssu23iAdcwLx5YkZ7QxpgdLptpcsegfL9dBZJPhx2';
const TOKEN_DECIMALS = 6;

async function j(url) {
  const r = await fetch(url, { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.json();
}
const safe = (p) => p.then((v) => v, (e) => ({ error: String(e.message || e) }));

export default async function handler(req, res) {
  const [rev, dex, fees, mempool, height, prices, blocks] = await Promise.all([
    safe(j('https://api.etchy.fun/api/etchy-token/revenue')),
    safe(j(`https://api.dexscreener.com/latest/dex/pairs/solana/${PAIR}`)),
    safe(j('https://mempool.space/api/v1/fees/recommended')),
    safe(j('https://mempool.space/api/mempool')),
    safe(fetch('https://mempool.space/api/blocks/tip/height').then((r) => r.text()).then(Number)),
    safe(j('https://mempool.space/api/v1/prices')),
    safe(j('https://mempool.space/api/v1/blocks')),
  ]);

  const p = dex.pair || (dex.pairs && dex.pairs[0]) || null;
  const t = rev.totals || null;

  res.setHeader('Cache-Control', 's-maxage=20, stale-while-revalidate=40');
  res.status(200).json({
    at: new Date().toISOString(),
    market: p && {
      priceUsd: Number(p.priceUsd),
      priceNative: Number(p.priceNative),
      quote: p.quoteToken?.symbol,
      marketCap: p.marketCap,
      fdv: p.fdv,
      liquidityUsd: p.liquidity?.usd,
      volume: p.volume,
      change: p.priceChange,
      txns: p.txns,
      url: p.url,
      image: p.info?.imageUrl,
    },
    marketError: p ? null : dex.error || 'no pair',
    revenue: t && {
      readAt: rev.readAt,
      feesBtc: t.revenueUnits / 1e8,
      feesUsd: t.revenueUsd,
      burnBtc: t.buybackFromEtchyUnits / 1e8,
      burnUsd: t.buybackFromEtchyUsd,
      burnedTokens: Number(BigInt(t.burnedUnits) / 10n ** BigInt(TOKEN_DECIMALS)),
      buybacks: t.buybacks,
      miningBtc: t.miningUnits / 1e8,
      miningUsd: t.miningUsd,
      keptBtc: t.leftUnits / 1e8,
      keptUsd: t.leftUsd,
      holdersUsd: t.holdersUsd,
      recipientsUsd: t.recipientsUsd,
      days: (rev.days || []).map((d) => ({ d: d.d, rev: d.revenueUsd, burn: d.buybackUsd })),
    },
    revenueError: t ? null : rev.error || 'no data',
    mempool: {
      fees: fees.error ? null : fees,
      count: mempool.count,
      vsize: mempool.vsize,
      totalFeeSats: mempool.total_fee,
      height: typeof height === 'number' ? height : null,
      btcUsd: prices.USD,
      lastBlocks: Array.isArray(blocks)
        ? blocks.slice(0, 6).map((b) => ({ h: b.height, t: b.timestamp, tx: b.tx_count, pool: b.extras?.pool?.name, medianFee: b.extras?.medianFee }))
        : [],
    },
  });
}
