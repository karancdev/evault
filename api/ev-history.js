const SUPABASE_URL = 'https://mhsbszeeepiqfypyejys.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1oc2JzemVlZXBpcWZ5cHllanlzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM3NDAzNjYsImV4cCI6MjA4OTMxNjM2Nn0.pBaT3-76zgpREXUIiFso6HyHRdjhcQ1joT9TqLJkaJo';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  
  // Just grab the last 24 hours. Simple and bulletproof.
  const timeLimit = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const url = `${SUPABASE_URL}/rest/v1/ev_history?created_at=gt.${timeLimit}&order=created_at.asc`;

  try {
    const response = await fetch(url, {
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          'Range-Unit': 'items',
          'Range': '0-9999' // 10,000 row limit unlocked
        }
    });

    const data = await response.json();
    
    if (data.error) {
        return res.status(500).json({ error: data.error.message });
    }

    const grouped = {};
    if (Array.isArray(data)) {
      data.forEach(row => {
        const pId = row.pack_id || row.packId || row.pack;
        if (!pId) return;

        if (!grouped[pId]) grouped[pId] = [];
        grouped[pId].push({
          t: row.created_at || row.createdAt || row.timestamp,
          ev: parseFloat(row.ev_ratio || row.evRatio || row.ev || 0),
          buyback: parseFloat(row.buyback_ev || row.buybackEv || row.buyback || 0)
        });
      });
    }

    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate');
    return res.status(200).json({ data: grouped });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
