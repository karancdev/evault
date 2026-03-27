import { createClient } from '@supabase/supabase-js';

export const config = { runtime: 'nodejs' };

// Rotation of browser signatures to confuse the firewall
const AGENTS = [
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
];

export default async function handler(req, res) {
  const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim();
  const SUPABASE_SERVICE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const cronSecret = process.env.CRON_SECRET || '';

  if (req.headers.authorization !== `Bearer ${cronSecret}`) return res.status(401).json({ error: 'Unauthorized' });

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
  const toInsert = [];
  const startTime = Date.now();

  try {
    // 1. Get the list (using a random agent)
    const vmR = await fetch('https://api.courtyard.io/vending-machines', {
      headers: { 'User-Agent': AGENTS[0], 'Accept': 'application/json' }
    });
    const vmJ = await vmR.json();
    const vms = vmJ.vendingMachines ?? [];

    // 2. Scan a small batch of 8 packs very slowly
    // We scan 8 packs because 8 packs * 1 second delay fits in Vercel's 10s window.
    const batch = vms.slice(0, 8); 

    for (const vm of batch) {
      // Safety: Stop if we are close to Vercel's 10-second timeout
      if (Date.now() - startTime > 8500) break;

      try {
        const r = await fetch(`https://api.courtyard.io/vending-machine/${vm.id}`, {
          headers: {
            'User-Agent': AGENTS[Math.floor(Math.random() * AGENTS.length)],
            'Accept': 'application/json',
            'Referer': 'https://courtyard.io/'
          }
        });

        if (!r.ok) continue;
        
        const detail = await r.json();
        const oddsData = detail.odds ?? detail.buckets ?? [];
        const packPrice = parseFloat(vm.price?.toString().replace(/[^0-9.]/g, '') || '50');
        
        let winRate = 0, highBucket = 0;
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

        // The "Human" Delay: Wait 800ms between packs
        await new Promise(resolve => setTimeout(resolve, 800));

      } catch (e) { console.error(`Skipped ${vm.id}`); }
    }

    if (toInsert.length > 0) {
      const { error } = await supabase.from('pack_odds_history').insert(toInsert);
      if (error) throw error;
    }

    return res.status(200).json({ 
      success: true, 
      count: toInsert.length,
      scanned: batch.length,
      status: toInsert.length > 0 ? "LIVE_DATA_SAVED" : "STILL_BLOCKED"
    });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
