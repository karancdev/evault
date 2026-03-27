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
  
  // Real browser headers to bypass the "Cannot GET" block
  const HEADERS = {
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'accept': 'application/json',
    'referer': 'https://courtyard.io/',
  };

  try {
    const vmR = await fetch('https://api.courtyard.io/vending-machines', { headers: HEADERS });
    const vmJ = await vmR.json();
    const vms = vmJ.vendingMachines ?? [];
    console.log(`Found ${vms.length} packs. Starting deep scan...`);

    for (const vm of vms) {
      try {
        // We MUST use headers here too or Courtyard blocks the pack details
        const r = await fetch(`https://api.courtyard.io/vending-machine/${vm.id}`, { headers: HEADERS });
        if (!r.ok) continue;
        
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
      } catch (e) { console.error(`Failed to scan pack: ${vm.id}`); }
    }

    if (toInsert.length > 0) {
      console.log(`Saving ${toInsert.length} packs to Supabase...`);
      const { error } = await supabase.from('pack_odds_history').insert(toInsert);
      if (error) throw error;
      console.log("DATABASE UPDATED SUCCESSFULLY.");
    } else {
      console.error("NO DATA COLLECTED. Courtyard is still blocking the deep scan.");
    }

    return res.status(200).json({ success: true, count: toInsert.length });

  } catch (err) {
    console.error("SCRAPER CRASHED:", err.message);
    return res.status(500).json({ error: err.message });
  }
}
