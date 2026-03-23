// api/founding-stats.js
const SUPABASE_URL      = 'https://mhsbszeeepiqfypyejys.supabase.co';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=30');

  const r     = await fetch(`${SUPABASE_URL}/rest/v1/founding_stats`, {
    headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` },
  });
  const data  = await r.json();
  const stats = data?.[0] ?? { founding_count: 0, founding_remaining: 100, total_paid: 0 };

  const earlyLeft  = Number(stats.founding_remaining);  // spots left at $29
  const totalPaid  = Number(stats.total_paid);
  const isEarly    = earlyLeft > 0;
  const isGrowth   = !isEarly && totalPaid < 200;

  return res.status(200).json({
    foundingCount:     Number(stats.founding_count),
    foundingRemaining: earlyLeft,
    foundingTotal:     100,
    totalPaid,
    currentTier:       isEarly ? 'early' : isGrowth ? 'growth' : 'standard',
    currentPrice:      isEarly ? 29 : isGrowth ? 49 : 99,
    nextPrice:         isEarly ? 49 : isGrowth ? 99 : 99,
  });
}
