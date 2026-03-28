import { createClient } from '@supabase/supabase-js';

export const config = { runtime: 'nodejs' };

const AGENTS = [
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36'
];

export default async function handler(req, res) {
  const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim();
  const SUPABASE_SERVICE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
  const toInsert = [];
  const startTime = Date.now();

  try {
    // 1. Get the list of packs
    const vmR = await fetch('https://api.courtyard.io/vending-machines', {
      headers: { 
        'User-Agent': AGENTS[Math.floor(Math.random() * AGENTS.length)],
        'Referer': 'https://www.google.com/', // Spoof Google as the source
        'Accept': 'application/json'
      }
    });
    
    const vmJ = await vmR.json();
    const vms = vmJ.vendingMachines ?? [];

    // 2. Scan a very small batch (5 packs) to guarantee success
    // We use a longer delay (1.5 seconds) to be extra safe
    for (const vm of vms.slice(0, 5)) {
      if (Date.now() - startTime > 8000) break; // Don't hit Vercel 10s limit

      try {
        const r = await fetch(`https://api.courtyard.io/vending-machine/${vm.id}`, {
          headers: {
            'User-Agent': AGENTS[Math.floor(Math.random() * AGENTS.length)],
            'Referer': 'https://courtyard.io/vending-machines',
            'Accept': 'application/json'
          }
        });

        if (!r.ok) continue;
        const d = await r.json();

        toInsert.push({
          pack_slug: vm.id,
          win_rate_percent: 0, // Simplified for this first recovery test
          bucket_high_percent: 0,
          expected_value: parseFloat(d.average_item_value || '0'),
          recorded_at: new Date().toISOString()
        });

        // Long "Human-like" delay
        await new Promise(res => setTimeout(res, 1200)); 

      } catch (e) { console.error("Skip", vm.id); }
    }

    if (toInsert.length > 0) {
      await supabase.from('pack_odds_history').insert(toInsert);
    }

    return res.status(200).json({ success: true, count: toInsert.length });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
