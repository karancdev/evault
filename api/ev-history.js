const SUPABASE_URL = 'https://mhsbszeeepiqfypyejys.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1oc2JzemVlZXBpcWZ5cHllanlzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM3NDAzNjYsImV4cCI6MjA4OTMxNjM2Nn0.pBaT3-76zgpREXUIiFso6HyHRdjhcQ1joT9TqLJkaJo';

export default async function handler(req, res) {
  const { hours = 24, pack } = req.query;
  const timeLimit = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

  let url = `${SUPABASE_URL}/rest/v1/ev_history?created_at=gt.${timeLimit}&select=pack_id,ev_ratio,buyback_ev,created_at&order=created_at.asc`;
  
  // If requesting a specific pack, filter it
  if (pack) {
      url += `&pack_id=eq.${encodeURIComponent(pack)}`;
  }

  const response = await fetch(url, {
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        // This is the magic fix that bypasses the 1000 row limit:
        'Range-Unit': 'items',
        'Range': '0-9999' 
      }
    }
  );

  const data = await response.json();
  const grouped = {};

  if (Array.isArray(data)) {
    data.forEach(row => {
      if (!grouped[row.pack_id]) grouped[row.pack_id] = [];
      grouped[row.pack_id].push({
        t: row.created_at,
        ev: parseFloat(row.ev_ratio),
        buyback: parseFloat(row.buyback_ev)
      });
    });
  }

  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate');
  return res.status(200).json({ data: grouped });
}
