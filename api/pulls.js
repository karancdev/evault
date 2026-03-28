import { createClient } from '@supabase/supabase-js';
export const config = { runtime: 'nodejs' };

// Helpers from your original UI design
function price(id){if(id.includes('basic'))return 10;if(id.includes('starter'))return 25;if(id.includes('pro'))return 50;if(id.includes('ultra'))return 75;if(id.includes('master'))return 100;if(id.includes('platinum'))return 200;if(id.includes('diamond'))return 500;if(id.includes('legend'))return 500;if(id.includes('lucky'))return 50;if(id.includes('premier'))return 500;if(id.includes('comic-pro'))return 100;if(id.includes('bronze'))return 50;if(id.includes('silver'))return 100;if(id.includes('modern'))return 50;return 50;}
function cat(id){if(id.startsWith('pkmn'))return'pkmn';if(id.startsWith('basketball'))return'basketball';if(id.startsWith('baseball'))return'baseball';if(id.startsWith('football'))return'football';if(id.startsWith('soccer'))return'soccer';if(id.startsWith('sports'))return'sports';if(id.startsWith('onepiece'))return'onepiece';if(id.startsWith('wildcard'))return'wildcard';if(id.includes('mtg')||id.includes('magic')||id.includes('modern')||id.includes('comic')||id.includes('bronze')||id.includes('silver')||id.includes('age'))return'magic_the_gathering';if(id.includes('watch'))return'watches';if(id.includes('lucky'))return'lucky';return'sports';}
const CT={pkmn:'Pokémon',basketball:'Basketball',baseball:'Baseball',football:'Football',soccer:'Soccer',sports:'Sports',onepiece:'One Piece',wildcard:'Wildcard',magic_the_gathering:'Magic The Gathering',watches:'Watches',lucky:'Lucky'};
const CC={pkmn:'#FFD700',basketball:'#FF6B35',baseball:'#4ECDC4',football:'#45B7D1',soccer:'#96CEB4',sports:'#FECA57',onepiece:'#FF6B6B',wildcard:'#A29BFE',magic_the_gathering:'#6C5CE7',watches:'#74B9FF',lucky:'#00CEC9'};
const CO={pkmn:0,basketball:1,baseball:2,football:3,soccer:4,sports:5,onepiece:6,wildcard:7,magic_the_gathering:8,watches:9,lucky:10};

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=5'); // Ultra-fast caching
  
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

  try {
    // 1. Fetch data from YOUR database (Baseline + Live Pulls)
    const [oddsRes, pullsRes] = await Promise.all([
      supabase.from('pack_odds_history').select('*').order('recorded_at', { ascending: false }).limit(60),
      supabase.from('live_pulls').select('*').order('pulled_at', { ascending: false }).limit(50)
    ]);

    const baselineOdds = oddsRes.data || [];
    const livePulls = pullsRes.data || [];

    // 2. Map Baseline Data
    const packMap = {};
    baselineOdds.forEach(record => {
      if (!packMap[record.pack_slug]) packMap[record.pack_slug] = record;
    });

    // 3. Build the Display Logic
    const packs = Object.keys(packMap).map(slug => {
      const base = packMap[slug];
      const relevantPulls = livePulls.filter(p => p.pack_slug === slug);
      
      const p_price = price(slug);
      const b_ev = base.expected_value || 0;
      
      // CALIBRATION: If low-value cards were just pulled, the EV goes UP
      let calibratedEv = b_ev;
      if (relevantPulls.length > 0) {
          const totalPulledValue = relevantPulls.reduce((sum, p) => sum + (p.fmv_usd || 0), 0);
          const avgPulledValue = totalPulledValue / relevantPulls.length;
          const drift = b_ev - avgPulledValue;
          calibratedEv = b_ev + (drift * 0.25); // Apply a 25% sensitivity boost
      }

      const c2 = cat(slug);
      return {
        id: slug,
        name: slug.replace(/-/g, ' ').toUpperCase(),
        category: c2,
        categoryTitle: CT[c2] ?? c2,
        categoryColor: CC[c2] ?? '#888',
        categoryOrder: CO[c2] ?? 99,
        price: p_price,
        evRatio: calibratedEv / p_price,
        buybackEv: (calibratedEv / p_price) * 0.85, // Account for fees
        winRate: base.win_rate_percent || 0.5,
        pullCount: relevantPulls.length,
        hasData: true,
        signal: calibratedEv / p_price >= 1.1 ? { action: '🔥 STRONG BUY', score: 6 } : { action: '🚫 SKIP', score: 2 }
      };
    });

    // 4. Format the Live Feed for your UI
    const feed = livePulls.map(p => ({
      id: p.collectible_id,
      buyer: 'Verified Pull',
      packId: p.pack_slug,
      packPrice: price(p.pack_slug),
      fmv: p.fmv_usd,
      title: p.title,
      txTime: p.pulled_at
    }));

    return res.status(200).json({
      success: true,
      packs: packs.sort((a, b) => b.evRatio - a.evRatio),
      recentPulls: feed,
      totalPacks: packs.length,
      isLive: true,
      data_source: "Supabase Live Engine"
    });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
