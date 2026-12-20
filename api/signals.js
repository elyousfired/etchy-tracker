// Signal log recorded every hour by the GitHub Action (data/signals.json).
const RAW = 'https://raw.githubusercontent.com/elyousfired/etchy-tracker/main/data/signals.json';

export default async function handler(req, res) {
  try {
    const r = await fetch(RAW + '?t=' + Math.floor(Date.now() / 60000));
    if (!r.ok) throw new Error('signals ' + r.status);
    const rows = await r.json();
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=120');
    res.status(200).json({ hours: rows.length, first: rows[0]?.utc, last: rows.at(-1), fired: rows.filter((x) => x.any).reverse() });
  } catch (e) {
    res.status(200).json({ hours: 0, fired: [], error: String(e.message || e) });
  }
}
