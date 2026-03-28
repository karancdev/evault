import { createClient } from '@supabase/supabase-js';
export const config = { runtime: 'nodejs' };

// Your "Hacker Disguise"
const AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36';
const CLIENT_ID = 'f5608a42-4a7c-4a47-b0a4-50ac0578fb7f'; 

// Helper function to extract pack ID from the asset URL
function getSlug(card) {
  const img = card.reveal_state?.sealed_pack_image || card.reveal_state?.reveal_animation || '';
  const match = img.match(/vending-machine\/([^\/]+)\//);
  return match ? match[1] : 'unknown-pack';
}

export default async function handler(req, res) {
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  try {
    // 1. Hit the GLOBAL firehose (Grabs the last 100 pulls from the whole site)
    const targetUrl = 'https://api.courtyard.io/index/query/recent-pulls?limit=100';
    
    const pullReq = await fetch(targetUrl, {
      headers: { 
          'User-Agent': AGENT, 
          'Referer': 'https://courtyard.io/', 
          'Accept': 'application/json',
          'Cy-Client-Id': CLIENT_ID, 
          'Sec-Ch-Ua-Platform': '"Windows"'
      }
    });

    if (!pullReq.ok) return res.status(pullReq.status).json({ error: "Bouncer Blocked Global Feed" });

    const pullData = await pullReq.json();
    const assets = pullData.data?.assets || [];

    // 2. Map the cards and automatically detect the pack slug
    const toInsert = assets.map(card => ({
      pack_slug: getSlug(card),
      collectible_id: card.collectible_id,
      title: card.title,
      fmv_usd: parseFloat(card.fmv_estimate_usd || 0),
      pulled_at: card.created_at || card.tx_time
    })).filter(c => c.pack_slug !== 'unknown-pack');

    let insertedCount = 0;
    if (toInsert.length > 0) {
      const { data, error } = await supabase.from('live_pulls').upsert(toInsert, { onConflict: 'collectible_id' });
      if (error) throw error;
      insertedCount = toInsert.length;
    }

    return res.status(200).json({ 
        success: true, 
        status: "GLOBAL_FIREHOSE_SYNCED", 
        new_cards_detected: insertedCount 
    });

  } catch (err) { return res.status(500).json({ error: err.message }); }
}
