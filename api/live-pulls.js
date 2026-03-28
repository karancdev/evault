import { createClient } from '@supabase/supabase-js';
export const config = { runtime: 'nodejs' };

const AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36';
const CLIENT_ID = 'f5608a42-4a7c-4a47-b0a4-50ac0578fb7f'; 

export default async function handler(req, res) {
  const startTime = Date.now();
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  try {
    // 1. Get the list of all active packs
    const listReq = await fetch('https://api.courtyard.io/vending-machines', { headers: { 'User-Agent': AGENT } });
    const listData = await listReq.json();
    const vms = listData.vendingMachines || [];
    
    let totalInserted = 0;
    const packsToScan = vms.slice(0, 10); // Scan the top 10 packs

    // 2. Loop and capture pulls for each pack
    for (const vm of packsToScan) {
      // Safety: Stop if we are close to the 10-second Vercel limit
      if (Date.now() - startTime > 8500) break;

      try {
        const pullReq = await fetch(`https://api.courtyard.io/index/query/recent-pulls?limit=15&vendingMachineIds=${vm.id}`, {
          headers: { 
              'User-Agent': AGENT, 
              'Referer': 'https://courtyard.io/', 
              'Accept': 'application/json',
              'Cy-Client-Id': CLIENT_ID, 
              'Sec-Ch-Ua-Platform': '"Windows"'
          }
        });

        if (!pullReq.ok) continue;

        const pullData = await pullReq.json();
        const assets = pullData.data?.assets || [];

        const toInsert = assets.map(card => ({
          pack_slug: vm.id,
          collectible_id: card.collectible_id,
          title: card.title,
          fmv_usd: parseFloat(card.fmv_estimate_usd || 0),
          pulled_at: card.created_at || card.tx_time
        }));

        if (toInsert.length > 0) {
          const { error } = await supabase.from('live_pulls').upsert(toInsert, { onConflict: 'collectible_id' });
          if (!error) totalInserted += toInsert.length;
        }

        // Small delay to be respectful to the API
        await new Promise(r => setTimeout(r, 100));
      } catch (e) { console.error(`Failed scanning ${vm.id}`); }
    }

    return res.status(200).json({ 
        success: true, 
        status: "MULTI_PACK_SCAN_COMPLETE", 
        total_cards_processed: totalInserted 
    });

  } catch (err) { return res.status(500).json({ error: err.message }); }
}
