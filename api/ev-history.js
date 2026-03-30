// api/ev-history.js v2 — proper chart data from live_pulls
// Supports: 30s, 1m, 10m, 15m, 1h, 4h, 1d timeframes

const SB = 'https://mhsbszeeepiqfypyejys.supabase.co';
const AK = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1oc2JzemVlZXBpcWZ5cHllanlzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM3NDAzNjYsImV4cCI6MjA4OTMxNjM2Nn0.pBaT3-76zgpREXUIiFso6HyHRdjhcQ1joT9TqLJkaJo';

function priceFromSlug(id) {
  if(id.includes('basic'))   return 10;
  if(id.includes('starter')) return 25;
  if(id.includes('pro'))     return 50;
  if(id.includes('ultra'))   return 75;
  if(id.includes('master'))  return 100;
  if(id.includes('platinum'))return 200;
  if(id.includes('diamond')) return 500;
  if(id.includes('legend'))  return 500;
  if(id.includes('lucky'))   return 50;
  if(id.includes('bronze'))  return 50;
  if(id.includes('silver'))  return 100;
  if(id.includes('modern'))  return 50;
  if(id.includes('comic-pro'))return 100;
  if(id.includes('psa'))     return 100;
  return 50;
}

// Timeframe config: label → { bucket size, lookback window }
const TIMEFRAMES = {
  '30s':  { bucket: '30 seconds', since: 'now() - interval \'30 minutes\'' , label: '30 min' },
  '1m':   { bucket: '1 minute',   since: 'now() - interval \'1 hour\''     , label: '1 hr'  },
  '10m':  { bucket: '5 minutes',  since: 'now() - interval \'4 hours\''    , label: '4 hr'  },
  '15m':  { bucket: '15 minutes', since: 'now() - interval \'6 hours\''    , label: '6 hr'  },
  '1h':   { bucket: '1 hour',     since: 'now() - interval \'24 hours\''   , label: '1 day' },
  '4h':   { bucket: '4 hours',    since: 'now() - interval \'4 days\''     , label: '4 day' },
  '1d':   { bucket: '1 hour',     since: 'now() - interval \'7 days\''     , label: '7 day' },
};

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'public, s-maxage=15, stale-while-revalidate=30');

  const { pack, range = '15m' } = req.query;
  if (!pack) return res.status(400).json({ error: 'pack param required' });

  const tf = TIMEFRAMES[range] ?? TIMEFRAMES['15m'];
  const packPrice = priceFromSlug(pack);
  const BB = 0.9 * 0.94;

  const dbH = { 'apikey': AK, 'Authorization': `Bearer ${AK}`, 'Content-Type': 'application/json' };

  try {
    // Use the SQL function via RPC for bucketed chart data
    const r = await fetch(`${SB}/rest/v1/rpc/get_pack_chart`, {
      method: 'POST',
      headers: dbH,
      body: JSON.stringify({
        p_slug: pack,
        p_bucket: tf.bucket,
        p_since: new Date(Date.now() - parseSince(tf.since)).toISOString(),
      }),
    });

    if (!r.ok) throw new Error(`DB error: ${r.status}`);
    const rows = await r.json();

    // Convert to EV ratios
    const points = rows.map(row => ({
      t: row.bucket,
      ev: row.median_fmv ? Math.round((row.median_fmv / packPrice) * 1000) / 1000 : null,
      buyback: row.median_fmv ? Math.round((row.median_fmv * BB / packPrice) * 1000) / 1000 : null,
      avg_ev: row.avg_fmv ? Math.round((row.avg_fmv / packPrice) * 1000) / 1000 : null,
      pulls: parseInt(row.pull_count),
    })).filter(p => p.ev !== null && p.ev > 0 && p.ev < 30);

    // Get total pull count for this pack
    const countR = await fetch(
      `${SB}/rest/v1/live_pulls?select=count&pack_slug=eq.${encodeURIComponent(pack)}&fmv_usd=gt.0`,
      { headers: { ...dbH, 'Prefer': 'count=exact', 'Range': '0-0' } }
    );
    const totalPulls = parseInt(countR.headers.get('content-range')?.split('/')[1] ?? '0');

    return res.status(200).json({
      pack,
      range,
      timeframeLabel: tf.label,
      points,
      totalPulls,
      packPrice,
      // For charts: include break-even line reference
      breakEven: 1.0,
      buybackBreakEven: BB,
    });

  } catch (e) {
    // Fallback to raw ev_history if live_pulls not available
    const since = new Date(Date.now() - parseSince(tf.since)).toISOString();
    const r = await fetch(
      `${SB}/rest/v1/ev_history?pack_id=eq.${pack}&recorded_at=gte.${since}&select=recorded_at,ev_ratio,buyback_ev&order=recorded_at.asc&limit=500`,
      { headers: dbH }
    );
    const rows = r.ok ? await r.json() : [];
    const points = rows.map(row => ({
      t: row.recorded_at,
      ev: parseFloat(row.ev_ratio),
      buyback: parseFloat(row.buyback_ev),
      pulls: 1,
    }));
    return res.status(200).json({ pack, range, points, totalPulls: 0, packPrice, fallback: true });
  }
}

function parseSince(since) {
  // Convert interval strings to milliseconds
  const m = since.match(/(\d+)\s+(minute|hour|day)/);
  if (!m) return 6 * 3600 * 1000;
  const n = parseInt(m[1]);
  const unit = m[2];
  if (unit === 'minute') return n * 60 * 1000;
  if (unit === 'hour')   return n * 3600 * 1000;
  if (unit === 'day')    return n * 86400 * 1000;
  return 6 * 3600 * 1000;
}
