import { createClient } from '@supabase/supabase-js';
export const config = { runtime: 'nodejs' };

// We use the exact headers from your working pulls.js v4
const H = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36',
  'Accept': 'application/json',
  'Origin': 'https://courtyard.io',
  'Referer': 'https://courtyard.io/',
  'Cy-Client-Id': 'f5608a42-4a7c-4a47-b0a4-50ac0578fb7f'
};

function getSlug(card) {
  const img = card.reveal_state?.sealed_pack_image || card.reveal_state?.reveal_animation || '';
  const match = img.match(/vending-machine\/([^\/]+)\//);
  return match ? match[1] : null;
}

export default async function handler(req, res) {
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  try {
    // We hit the global endpoint with a 500-card limit to ensure we catch everything
    const response = await fetch('https://api.courtyard.io/index/query/recent-pulls?limit=500', { headers: H });
    
    if (!response.ok) return res.status(response.status).json({ error: "Bouncer Blocked", code: response.status });

    const json = await response.json();
    // Courtyard sometimes nests 'assets' inside 'data'
    const assets = json.assets || json.data?.assets || [];

    const toInsert = assets.map(card => {
      const slug = getSlug(card);
      if (!slug) return null;

      return {
        pack_slug: slug,
        collectible_id: card.collectible_id,
        title: card.title,
        fmv_usd: parseFloat(card.fmv_estimate_usd || 0),
        pulled_at: card.created_at || card.tx_time
      };
    }).filter(Boolean); // Remove cards where we couldn't find a pack name

    if (toInsert.length > 0) {
      // Upsert ensures we don't save the same card twice
      const { error } = await supabase.from('live_pulls').upsert(toInsert, { onConflict: 'collectible_id' });
      if (error) throw error;
    }

    return res.status(200).json({ 
      success: true, 
      status: "GLOBAL_VACUUM_SYNCED", 
      detected_on_site: assets.length,
      saved_to_database: toInsert.length 
    });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
