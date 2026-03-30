const SUPABASE_URL = 'https://mhsbszeeepiqfypyejys.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1oc2JzemVlZXBpcWZ5cHllanlzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM3NDAzNjYsImV4cCI6MjA4OTMxNjM2Nn0.pBaT3-76zgpREXUIiFso6HyHRdjhcQ1joT9TqLJkaJo';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  
  // Keep it simple: Just get the last 24 hours of data
  const { hours = 24 } = req.query || {};
  const timeLimit = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

  const url = `${SUPABASE_URL}/rest/v1/ev_history?created_at=gt.${timeLimit}&order=created_at.asc`;

  try {
    const response = await fetch(url, {
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          // Keep the limit unlocked so you get all your data!
          'Range-Unit': 'items',
          'Range': '0-9999' 
        }
    });

    const data = await response.json();
    
    if (data.error) {
        return res.status(500).json({ error: data.error.message });
    }

    // Group the data exactly how your App.tsx expects it
    const grouped = {};
    if (Array.isArray(data)) {
      data.forEach(row => {
        // Bulletproof column names
        const pId = row.pack_id || row.packId || row.pack;
        const ev = row.ev_ratio || row.evRatio || row.ev || 0;
        const buyback = row.buyback_ev || row.buybackEv || row.buyback || 0;
        const time = row.created_at || row.createdAt || row.timestamp;

        if (!pId) return;

        if (!grouped[pId]) grouped[pId] = [];
        grouped[pId].push({
          t: time,
          ev: parseFloat(ev),
          buyback: parseFloat(buyback)
        });
      });
    }

    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate');

    // Return the global data exactly as the frontend wants it
    return res.status(200).json({ data: grouped });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
