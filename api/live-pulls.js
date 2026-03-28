import { createClient } from '@supabase/supabase-js';
export const config = { runtime: 'nodejs' };

const AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36';
const CLIENT_ID = 'f5608a42-4a7c-4a47-b0a4-50ac0578fb7f'; 

export default async function handler(req, res) {
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  try {
    // 1. Get the list of ALL active packs
    const listReq = await fetch('https://api.courtyard.io/vending-machines', { headers: { 'User-Agent': AGENT } });
    const listData = await listReq.json();
    const vms = listData.vendingMachines || [];
    
    // Create a comma-separated list of the top 30 pack IDs
    const allIds = vms.slice(0, 30).map(vm => vm.id).join(',');

    // 2. Hit the "Super-Scanner" URL (All packs in one request)
    const targetUrl = `https://api.courtyard.io/index/query/recent-pulls?limit=50&vendingMachineIds=${allIds}`;
    
    const pullReq = await fetch(targetUrl, {
      headers: { 
          'User-Agent': AGENT, 
          'Referer': 'https://courtyard.io/', 
          'Accept': 'application/json',
          'Cy-Client-Id': CLIENT_ID, 
          'Sec-Ch-Ua-Platform': '"Windows"'
      }
    });

    if (!pullReq.ok) return res.status(pullReq.status).json({ error: "Bouncer Blocked Super-Scanner" });

    const pullData = await pullReq.json();
    const assets = pullData.data?.assets || [];

    // 3. Extract the pack slug for each card from the image URL
    const toInsert = assets.map(card => {
        const img = card.reveal_state?.sealed_pack_image || card.reveal_state?.reveal_animation || '';
        const match = img.match(/vending-machine\/([^\/]+)\//);
        const slug = match ? match[1] : 'unknown';
        
        return {
          pack_slug: slug,
          collectible_id: card.collectible_id,
          title: card.title,
          fmv_usd: parseFloat(card.fmv_estimate_usd || 0),
          pulled_at: card.created_at || card.tx_time
        };
    }).filter(c => c.pack_slug !== 'unknown');

    let insertedCount = 0;
    if (toInsert.length > 0) {
      // Upsert ensures we don't save the same pull twice
      const { error } = await supabase.from('live_pulls').upsert(toInsert, { onConflict: 'collectible_id' });
      if (error) throw error;
      insertedCount = toInsert.length;
    }

    return res.status(200).json({ 
        success: true, 
        status: "SUPER_SCAN_COMPLETE", 
        packs_scanned: vms.slice(0, 30).length,
        new_cards_saved: insertedCount 
    });

  } catch (err) { return res.status(500).json({ error: err.message }); }
}
