import { createClient } from '@supabase/supabase-js';
export const config = { runtime: 'nodejs' };

// Same headers as before
const H = { 'User-Agent': 'Mozilla/5.0...', 'Accept': 'application/json', 'Cy-Client-Id': 'f5608a42...' };

// UI Config (Prices, Categories) - Keep these the same
function price(id){ /* ... your price logic ... */ return 50; } 

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store'); // Turn off caching for this test!

  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

  try {
    // 1. Fetch EVERYTHING from Supabase to get the full picture
    const [oddsRes, pullsRes] = await Promise.all([
      supabase.from('pack_odds_history').select('*').order('recorded_at', { ascending: false }).limit(50),
      supabase.from('live_pulls').select('*').order('pulled_at', { ascending: false }).limit(1000) // Look back at 1000 cards!
    ]);

    const baselineOdds = oddsRes.data || [];
    const historicalPulls = pullsRes.data || [];

    const packs = baselineOdds.map(base => {
      const slug = base.pack_slug;
      const p_price = price(slug);
      
      // Filter pulls for THIS specific pack from your history
      const relevant = historicalPulls.filter(p => p.pack_slug === slug);
      const n = relevant.length;
      
      // MATH: If we have no data, we don't trust the 4x EV. We pull it down.
      const b_ev = base.expected_value || 0;
      let displayEv = b_ev;

      if (n > 5) {
        const avgPull = relevant.reduce((s, p) => s + p.fmv_usd, 0) / n;
        const drift = b_ev - avgPull;
        displayEv = b_ev + (drift * 0.3); // Adjust based on real history
      } else {
        // SAFETY: If we have < 5 pulls, dampen the EV by 20% to prevent "fake hype"
        displayEv = b_ev * 0.8; 
      }

      return {
        id: slug,
        name: slug.replace(/-/g, ' ').toUpperCase(),
        price: p_price,
        evRatio: displayEv / p_price,
        calEv: displayEv, // This will show a lower, safer number
        winRate: base.win_rate_percent,
        pullCount: n, // This should now show a real number (e.g., "12 pulls")
        signal: (displayEv / p_price) > 1.1 ? { action: '✅ BUY', score: 5 } : { action: '🚫 SKIP', score: 2 }
      };
    });

    return res.status(200).json({
      success: true,
      packs: packs.sort((a, b) => b.evRatio - a.evRatio),
      recentPulls: historicalPulls.slice(0, 30), // Show the feed from your DB
      isLive: true,
      engine: "Historian v1"
    });

  } catch (err) { return res.status(500).json({ error: err.message }); }
}
