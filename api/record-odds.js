import { createClient } from '@supabase/supabase-js';
export const config = { runtime: 'nodejs' };

const AGENTS = [
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
];

export default async function handler(req, res) {
  const startTime = Date.now();
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const listReq = await fetch('https://api.courtyard.io/vending-machines', { headers: { 'User-Agent': AGENTS[0] } });
    const listData = await listReq.json();
    const vms = listData.vendingMachines ?? [];
    const toInsert = [];

    // Scan top 25 packs (highest traffic ones)
    for (const vm of vms.slice(0, 25)) {
      if (Date.now() - startTime > 9000) break; 

      try {
        const r = await fetch(`https://api.courtyard.io/vending-machines/${vm.id}`, {
          headers: { 'User-Agent': AGENTS[Math.floor(Math.random() * AGENTS.length)], 'Referer': 'https://courtyard.io/' }
        });

        if (!r.ok) continue;
        const rawJson = await r.json();
        
        // Courtyard sometimes nests data inside a 'vendingMachine' object
        const d = rawJson.vendingMachine ?? rawJson;
        
        // FIX: Extract EV using multiple possible field names
        const ev = d.averageItemValue ?? d.average_item_value ?? d.expectedValue ?? 0;
        
        // FIX: Extract Odds
        let winRate = 0, highBucket = 0;
        const odds = d.odds ?? d.buckets ?? [];
        const packPrice = parseFloat(vm.price?.toString().replace(/[^0-9.]/g, '') || '50');

        if (Array.isArray(odds)) {
          odds.forEach((b) => {
            const label = (b.label || b.range || "0").toLowerCase();
            const min = parseFloat(label.split('-')[0].replace(/[^0-9.]/g, ''));
            const prob = parseFloat(b.percentage || b.probability || '0');
            if (min >= packPrice) winRate += prob;
            if (min >= 50) highBucket += prob;
          });
        }

        toInsert.push({
          pack_slug: vm.id,
          win_rate_percent: parseFloat(winRate || 0),
          bucket_high_percent: parseFloat(highBucket || 0),
          expected_value: parseFloat(ev || 0),
          recorded_at: new Date().toISOString()
        });

        await new Promise(res => setTimeout(res, 100)); 

      } catch (e) { console.error("Skip", vm.id); }
    }

    if (toInsert.length > 0) {
      const { error } = await supabase.from('pack_odds_history').insert(toInsert);
      if (error) throw error;
    }

    return res.status(200).json({ success: true, count: toInsert.length, time: `${(Date.now()-startTime)/1000}s` });
  } catch (err) { return res.status(500).json({ error: err.message }); }
}
