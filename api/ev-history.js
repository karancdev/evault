const SUPABASE_URL = 'https://mhsbszeeepiqfypyejys.supabase.co';
const SUPABASE_ANON_KEY = 'YOUR_KEY_HERE'; // Ensure your key is here!

export default async function handler(req, res) {
  const { hours = 24, pack } = req.query;
  const timeLimit = new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

  let url = `${SUPABASE_URL}/rest/v1/ev_history?created_at=gt.${timeLimit}&select=pack_id,ev_ratio,buyback_ev,created_at&order=created_at.asc`;
  
  // If requesting a specific pack, filter it so we don't waste row limits!
  if (pack) {
      url += `&pack_id=eq.${encodeURIComponent(pack)}`;
  }

  const response = await fetch(url, {
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        // THE FIX: Tell Supabase to return up to 10,000 rows instead of 1,000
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
