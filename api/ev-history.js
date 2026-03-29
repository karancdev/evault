const SUPABASE_URL = 'https://mhsbszeeepiqfypyejys.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1oc2JzemVlZXBpcWZ5cHllanlzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM3NDAzNjYsImV4cCI6MjA4OTMxNjM2Nn0.pBaT3-76zgpREXUIiFso6HyHRdjhcQ1joT9TqLJkaJo';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  
  const { hours = 24, pack } = req.query || {};
  const timeLimit = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

  // 🔥 THE FIX: Removed the strict 'select' filter so Supabase doesn't crash on column typos
  const url = `${SUPABASE_URL}/rest/v1/ev_history?created_at=gt.${timeLimit}&order=created_at.asc`;

  try {
    const response = await fetch(url, {
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          // Unlock 10,000 rows so you get the full 24-hour zigzag
          'Range-Unit': 'items',
          'Range': '0-9999' 
        }
    });

    const data = await response.json();
    
    if (data.error) {
        return res.status(500).json({ error: data.error.message, details: "Supabase rejected the query" });
    }

    const grouped = {};
    if (Array.isArray(data)) {
      data.forEach(row => {
        // 🔥 THE FIX: Automatically handle both snake_case and camelCase database columns!
        const pId = row.pack_id || row.packId || row.pack;
        const ev = row.ev_ratio || row.evRatio || row.ev || 0;
        const buyback = row.buyback_ev || row.buybackEv || row.buyback || 0;
        const time = row.created_at || row.createdAt || row.timestamp;

        if (!pId) return; // Skip if no pack ID is found

        if (!grouped[pId]) grouped[pId] = [];
        grouped[pId].push({
          t: time,
          ev: parseFloat(ev),
          buyback: parseFloat(buyback)
        });
      });
    }

    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate');

    // If the frontend asked for a specific pack (like our new App.tsx does)
    if (pack) {
        const packPoints = grouped[pack] || [];
        return res.status(200).json({ 
            points: packPoints,
            totalPulls: packPoints.length 
        });
    }

    // Otherwise, send the global data
    return res.status(200).json({ data: grouped });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
