import { createClient } from '@supabase/supabase-js';

export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim();
  const SUPABASE_SERVICE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const cronSecret = process.env.CRON_SECRET || '';

  if (req.headers.authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
  
  // Stealth Mobile Headers - To Courtyard, you now look like an iPhone
  const HEADERS = {
    'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Origin': 'https://courtyard.io',
    'Referer': 'https://courtyard.io/'
  };

  try {
    const vmR = await fetch('https://api.courtyard.io/vending-machines', { headers: HEADERS });
    
    // Check if we got an HTML error page instead of JSON
    const contentType = vmR.headers.get("content-type");
    if (!vmR.ok || !contentType || !contentType.includes("application/json")) {
      const errorText = await vmR.text();
      console.error("Courtyard Blocked the Request:", errorText.slice(0, 100));
      return res.status(403).json({ error: "Access Denied by Courtyard. Try again in 15 mins." });
    }

    const vmJ = await vmR.json();
    const vms = vmJ.vendingMachines ?? [];
    const toInsert = [];

    // Process packs in small parallel batches to avoid 'DDoS' detection
    // We only do the first 30 packs to stay safely under Vercel's 10s timeout
    const activePacks = vms.slice(0, 30); 

    await Promise.all(activePacks.map(async (vm) => {
      try {
        const r = await fetch(`https://api.courtyard.io/vending-machine/${vm.id}`, { headers: HEADERS });
        if (!r.ok) return;
        
        const detail = await r.json();
        const oddsData = detail.odds ?? detail.buckets ?? [];
        const packPrice = parseFloat(vm.price?.toString().replace(/[^0-9.]/g, '') || '50');
        
        let winRate = 0;
        let highBucket = 0;

        if (Array.isArray(oddsData)) {
          oddsData.forEach((b) => {
            const label = (b.label || b.range || "").toLowerCase();
            const min = parseFloat(label.split('-')[0].replace(/[^0-9.]/g, '') || '0');
            const prob = parseFloat(b.percentage || b.probability || '0');
            if (min >= packPrice) winRate += prob;
            if (min >= 50) highBucket += prob;
          });
        }

        toInsert.push({
          pack_slug: vm.id,
          win_rate_percent: winRate,
          bucket_high_percent: highBucket,
          expected_value: parseFloat(detail.average_item_value || '0'),
          recorded_at: new Date().toISOString()
        });
      } catch (e) { /* skip failed packs */ }
    }));

    if (toInsert.length > 0) {
      await supabase.from('pack_odds_history').insert(toInsert);
    }

    return res.status(200).json({ success: true, count: toInsert.length });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
