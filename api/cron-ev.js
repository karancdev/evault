// api/cron-ev.js
const SUPABASE_URL = 'https://mhsbszeeepiqfypyejys.supabase.co';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

export default async function handler(req, res) {
  const protocol = req.headers['x-forwarded-proto'] || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const baseUrl = `${protocol}://${host}`;
  
  try {
    const pullsRes = await fetch(`${baseUrl}/api/pulls`);
    const data = await pullsRes.json();
    
    if (!data || !data.packs) {
      return res.status(500).json({ error: 'Failed to fetch pack data' });
    }

    const rowsToInsert = data.packs.map(pack => ({
      pack_id: pack.id,
      ev_ratio: pack.evRatio,
      buyback_ev: pack.buybackEV,
      win_rate: pack.winRate || 0
    }));

    const dbRes = await fetch(`${SUPABASE_URL}/rest/v1/ev_history`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_SERVICE_KEY,
        'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`
      },
      body: JSON.stringify(rowsToInsert)
    });

    if (!dbRes.ok) {
      const err = await dbRes.text();
      return res.status(500).json({ error: 'Supabase insert failed', details: err });
    }

    return res.status(200).json({ success: true, rowsInserted: rowsToInsert.length });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}