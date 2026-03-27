import { createClient } from '@supabase/supabase-js';

export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  // 1. Get the "Keys" from Vercel (and clean them up)
  const rawUrl = process.env.SUPABASE_URL || '';
  const rawKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const cronSecret = process.env.CRON_SECRET || '';

  // Clean the data (Removes accidental spaces or newlines)
  const SUPABASE_URL = rawUrl.trim();
  const SUPABASE_SERVICE_KEY = rawKey.trim();

  console.log("--- SCRAPER START ---");

  // 2. Password Check
  const authHeader = req.headers.authorization;
  if (authHeader !== `Bearer ${cronSecret}`) {
    console.error("Wrong Password used by cron-job.org");
    return res.status(401).json({ error: 'Unauthorized' });
  }

  // 3. Connection Check
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
    console.error("MISSING KEYS: Go to Vercel Settings and check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
    return res.status(500).json({ error: 'Missing Database Keys' });
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

    // 4. Fetch the Data from Courtyard
    const vmR = await fetch('https://api.courtyard.io/vending-machines', {
       headers: { 'user-agent': 'Mozilla/5.0', 'accept': 'application/json' }
    });
    
    if (!vmR.ok) throw new Error(`Courtyard Blocked Us: ${vmR.status}`);
    
    const vmJ = await vmR.json();
    const vms = vmJ.vendingMachines ?? [];
    const toInsert = [];

    console.log(`Found ${vms.length} packs. Processing...`);

    // Only process the first 10 for a quick test to avoid timeouts
    for (const vm of vms.slice(0, 10)) {
      const r = await fetch(`https://api.courtyard.io/vending-machine/${vm.id}`);
      if (!r.ok) continue;
      const detail = await r.json();

      toInsert.push({
        pack_slug: vm.id,
        win_rate_percent: 0, // Simplified for the test run
        bucket_high_percent: 0,
        expected_value: parseFloat(detail.average_item_value || '0'),
        recorded_at: new Date().toISOString()
      });
    }

    // 5. Save to Database
    const { error } = await supabase.from('pack_odds_history').insert(toInsert);
    if (error) throw error;

    console.log("SUCCESS: Data saved to Supabase.");
    return res.status(200).json({ success: true, count: toInsert.length });

  } catch (err) {
    console.error("CRASH ERROR:", err.message);
    return res.status(500).json({ error: err.message });
  }
}
