import { createClient } from '@supabase/supabase-js';
export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const listReq = await fetch('https://api.courtyard.io/vending-machines', { 
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } 
    });
    const listData = await listReq.json();
    const vms = listData.vendingMachines ?? [];
    
    const toInsert = [];
    const debugLogs = []; // We will echo this to the screen

    for (const vm of vms.slice(0, 5)) { // Just 5 packs to test fast
      try {
        const r = await fetch(`https://api.courtyard.io/vending-machines/${vm.id}`);
        if (!r.ok) continue;
        
        const packData = await r.json();
        
        // Let's grab the price strictly from the detail page to be safe
        const packPrice = parseFloat(packData.saleDetails?.salePriceUsd || vm.price || 0);
        
        let calculatedEv = 0;
        let winRate = 0;
        let highBucket = 0;

        // The exact path we saw in your X-Ray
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

        const record = {
          pack_slug: vm.id,
          win_rate_percent: winRate,
          bucket_high_percent: highBucket,
          expected_value: calculatedEv,
          recorded_at: new Date().toISOString()
        };
        
        toInsert.push(record);
        
        // Save exactly what we found so you can see it on screen
        debugLogs.push({
            id: vm.id,
            price_found: packPrice,
            buckets_found: buckets.length,
            ev_calculated: calculatedEv
        });

        await new Promise(res => setTimeout(res, 200)); 
      } catch (e) { console.error("Skip", vm.id); }
    }

    if (toInsert.length > 0) {
      await supabase.from('pack_odds_history').insert(toInsert);
    }

    // ECHO THE LOGS TO THE SCREEN
    return res.status(200).json({ 
        success: true, 
        message: "Check the debug_logs below to see the math!",
        debug_logs: debugLogs
    });

  } catch (err) { return res.status(500).json({ error: err.message }); }
}
