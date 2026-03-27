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
  const toInsert = [];
  
  const HEADERS = {
    'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    'Accept': 'application/json',
    'Referer': 'https://courtyard.io/',
  };

  try {
    // 1. Get the list of all packs
    const vmR = await fetch('https://api.courtyard.io/vending-machines', { headers: HEADERS });
    if (!vmR.ok) throw new Error("Blocked at Main List");
    
    const vmJ = await vmR.json();
    const vms = vmJ.vendingMachines ?? [];
    
    // 2. Scan them ONE BY ONE (Sequential)
    // We limit to 35 packs to stay under Vercel's 10-second timeout
    for (const vm of vms.slice(0, 35)) {
      try {
        const r = await fetch(`https://api.courtyard.io/vending-machine/${vm.id}`, { headers: HEADERS });
        if (!r.ok) continue; // Skip if this specific pack is blocked
        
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

        // The Secret Sauce: Wait 150ms before the next pack to avoid detection
        await new Promise(resolve => setTimeout(resolve, 150));

      } catch (e) {
        console.error(`Pack ${vm.id} failed`);
      }
    }

    // 3. Save to Supabase
    if (toInsert.length > 0) {
      const { error } = await supabase.from('pack_odds_history').insert(toInsert);
      if (error) throw error;
    }

    return res.status(200).json({ 
      success: true, 
      count: toInsert.length,
      status: toInsert.length > 0 ? "DATA_SAVED" : "ALL_PACKS_BLOCKED"
    });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
