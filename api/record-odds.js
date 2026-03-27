import { createClient } from '@supabase/supabase-js';

// Force Vercel to use Node.js runtime (required for Supabase SDK)
export const config = {
  runtime: 'nodejs',
};

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const HEADERS = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'accept': 'application/json',
  'referer': 'https://courtyard.io/',
};

export default async function handler(req, res) {
  console.log("Starting Scraper...");

  // 1. Security Check
  const authHeader = req.headers.authorization;
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    console.error("Unauthorized: Secret mismatch");
    return res.status(401).json({ error: 'Unauthorized' });
  }

  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
    console.error("Missing Supabase Environment Variables");
    return res.status(500).json({ error: 'Server Configuration Error' });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
  const toInsert = [];

  try {
    // 2. Fetch all packs
    const vmR = await fetch('https://api.courtyard.io/vending-machines', { headers: HEADERS });
    if (!vmR.ok) throw new Error(`Courtyard API Blocked: ${vmR.status}`);
    
    const vmJ = await vmR.json();
    const vms = vmJ.vendingMachines ?? [];
    console.log(`Found ${vms.length} packs. Starting deep scan...`);

    for (const vm of vms) {
      try {
        // Fetch specific odds for each pack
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
      } catch (e) { 
        console.error(`Error processing pack ${vm.id}:`, e.message); 
      }
    }

    // 3. Save to Supabase
    if (toInsert.length > 0) {
      console.log(`Saving ${toInsert.length} rows to Supabase...`);
      const { error } = await supabase.from('pack_odds_history').insert(toInsert);
      if (error) throw error;
    }

    return res.status(200).json({ success: true, count: toInsert.length });
  } catch (err) {
    console.error("Global Scraper Error:", err.message);
    return res.status(500).json({ error: err.message });
  }
}
