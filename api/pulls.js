import { createClient } from '@supabase/supabase-js';
export const config = { runtime: 'nodejs' };

const H = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36',
  'Accept': 'application/json',
  'Origin': 'https://courtyard.io',
  'Referer': 'https://courtyard.io/',
  'Cy-Client-Id': 'f5608a42-4a7c-4a47-b0a4-50ac0578fb7f'
};

function price(id){if(id.includes('basic'))return 10;if(id.includes('starter'))return 25;if(id.includes('pro'))return 50;if(id.includes('ultra'))return 75;if(id.includes('master'))return 100;if(id.includes('platinum'))return 200;if(id.includes('diamond'))return 500;if(id.includes('legend'))return 500;if(id.includes('lucky'))return 50;if(id.includes('premier'))return 500;if(id.includes('comic-pro'))return 100;if(id.includes('bronze'))return 50;if(id.includes('silver'))return 100;if(id.includes('modern'))return 50;return 50;}
function cat(id){if(id.startsWith('pkmn'))return'pkmn';if(id.startsWith('basketball'))return'basketball';if(id.startsWith('baseball'))return'baseball';if(id.startsWith('football'))return'football';if(id.startsWith('soccer'))return'soccer';if(id.startsWith('sports'))return'sports';if(id.startsWith('onepiece'))return'onepiece';if(id.startsWith('wildcard'))return'wildcard';if(id.includes('mtg')||id.includes('magic')||id.includes('modern')||id.includes('comic')||id.includes('bronze')||id.includes('silver')||id.includes('age'))return'magic_the_gathering';if(id.includes('watch'))return'watches';if(id.includes('lucky'))return'lucky';return'sports';}
const CT={pkmn:'Pokémon',basketball:'Basketball',baseball:'Baseball',football:'Football',soccer:'Soccer',sports:'Sports',onepiece:'One Piece',wildcard:'Wildcard',magic_the_gathering:'Magic The Gathering',watches:'Watches',lucky:'Lucky'};
const CC={pkmn:'#FFD700',basketball:'#FF6B35',baseball:'#4ECDC4',football:'#45B7D1',soccer:'#96CEB4',sports:'#FECA57',onepiece:'#FF6B6B',wildcard:'#A29BFE',magic_the_gathering:'#6C5CE7',watches:'#74B9FF',lucky:'#00CEC9'};
const CO={pkmn:0,basketball:1,baseball:2,football:3,soccer:4,sports:5,onepiece:6,wildcard:7,magic_the_gathering:8,watches:9,lucky:10};

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'public, s-maxage=5, stale-while-revalidate=10');

  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

  try {
    const [cyRes, dbRes] = await Promise.all([
      fetch('https://api.courtyard.io/index/query/recent-pulls?limit=50', { headers: H }),
      supabase.from('pack_odds_history').select('*').order('recorded_at', { ascending: false }).limit(60)
    ]);

    const cyJson = await cyRes.json();
    const assets = cyJson.assets || cyJson.data?.assets || [];
    const baseline = dbRes.data || [];

    const baseMap = {};
    baseline.forEach(b => { if(!baseMap[b.pack_slug]) baseMap[b.pack_slug] = b; });

    const feed = assets.map(a => {
      const imgPath = a.reveal_state?.sealed_pack_image || '';
      const match = imgPath.match(/vending-machine\/([^\/]+)\//);
      const slug = match ? match[1] : 'unknown';
      return {
        id: a.collectible_id,
        buyer: 'Verified Pull',
        packId: slug,
        packPrice: price(slug),
        fmv: parseFloat(a.fmv_estimate_usd || 0),
        title: a.title,
        image: a.cropped_image || a.image || '', // RESTORED IMAGES
        txTime: a.tx_time
      };
    });

    const packs = Object.keys(baseMap).map(slug => {
      const base = baseMap[slug];
      const p_price = price(slug);
      const relevant = feed.filter(f => f.packId === slug);
      
      let calibratedEv = base.expected_value || 0;
      if (relevant.length > 0) {
        const avgPullValue = relevant.reduce((s, p) => s + p.fmv, 0) / relevant.length;
        calibratedEv = base.expected_value + ((base.expected_value - avgPullValue) * 0.25);
      }

      const ratio = calibratedEv / p_price;
      const c2 = cat(slug);

      return {
        id: slug,
        name: slug.replace(/-/g, ' ').toUpperCase(),
        category: c2,
        categoryTitle: CT[c2] ?? c2,
        categoryColor: CC[c2] ?? '#888',
        categoryOrder: CO[c2] ?? 99,
        price: p_price,
        evRatio: ratio,
        calEv: calibratedEv, // RESTORED DOLLAR VALUE
        buybackEv: ratio * 0.85,
        winRate: base.win_rate_percent || 0,
        pullCount: relevant.length,
        hasData: true,
        signal: ratio >= 1.1 ? { action: '🔥 BUY', score: 6 } : { action: '🚫 SKIP', score: 2 }
      };
    });

    return res.status(200).json({
      success: true,
      packs: packs.sort((a, b) => b.evRatio - a.evRatio),
      recentPulls: feed,
      totalPacks: packs.length,
      isLive: true
    });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
