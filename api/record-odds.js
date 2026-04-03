import { createClient } from '@supabase/supabase-js';
export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  const startTime = Date.now();
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const listReq = await fetch('https://api.courtyard.io/vending-machines', { 
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } 
    });
    const listData = await listReq.json();
    const vms = listData.vendingMachines ?? [];
    const toInsert = [];

    for (const vm of vms.slice(0, 25)) {
      if (Date.now() - startTime > 8500) break; 
      
      try {
        const r = await fetch(`https://api.courtyard.io/vending-machines/${vm.id}`);
        if (!r.ok) continue;
        
        const packData = await r.json();
        const packPrice = parseFloat(packData.saleDetails?.salePriceUsd || vm.price || 0);
        
        let calculatedEv = 0;
        let winRate = 0;
        let highBucket = 0;

        const buckets = packData.odds?.buckets || [];
        
        if (buckets.length > 0) {
          buckets.forEach(b => {
            const min = parseFloat(b.minValueUsd || 0);
            const max = parseFloat(b.maxValueUsd || min);
            const prob = parseFloat(b.oddsPercent || 0) / 100;

            if (min >= packPrice) winRate += prob;
            if (min >= 50) highBucket += prob;
            calculatedEv += ((min + max) / 2) * prob;
          });
        }

        // --- THE FIX: SLUG TRANSLATOR ---
        // Convert Courtyard's "pokemon" into PackPulse's "pkmn" format
        let finalSlug = vm.id;
        if (finalSlug && finalSlug.includes('pokemon')) {
            finalSlug = finalSlug.replace('pokemon', 'pkmn');
        }

        toInsert.push({
          pack_slug: finalSlug,
          win_rate_percent: winRate,
          bucket_high_percent: highBucket,
          expected_value: calculatedEv,
          recorded_at: new Date().toISOString()
        });

        await new Promise(res => setTimeout(res, 150)); 
      } catch (e) { console.error("Skip", vm.id); }
    }

    if (toInsert.length > 0) {
      await supabase.from('pack_odds_history').insert(toInsert);
    }

    return res.status(200).json({ success: true, count: toInsert.length, status: "PRODUCTION_RUN_COMPLETE" });

  } catch (err) { return res.status(500).json({ error: err.message }); }
}
