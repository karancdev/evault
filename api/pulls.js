// api/pulls.js — PackPulse Hybrid Engine v6
// Math: Bayesian blend of Courtyard odds EV (anchor) + actual pull median (reality)
// Signal: conservative — only BUY when both sources agree
const H={'User-Agent':'Mozilla/5.0','Accept':'application/json','Origin':'https://courtyard.io','Referer':'https://courtyard.io/'};
const SB='https://mhsbszeeepiqfypyejys.supabase.co';
const AK='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1oc2JzemVlZXBpcWZ5cHllanlzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM3NDAzNjYsImV4cCI6MjA4OTMxNjM2Nn0.pBaT3-76zgpREXUIiFso6HyHRdjhcQ1joT9TqLJkaJo';
const BB=0.9*0.94; // Courtyard buyback 90% × processing 94%

function priceFromSlug(id){
  if(id.includes('basic'))return 10;
  if(id.includes('starter'))return 25;
  if(id.includes('pro'))return 50;
  if(id.includes('ultra'))return 75;
  if(id.includes('master'))return 100;
  if(id.includes('platinum'))return 200;
  if(id.includes('diamond'))return 500;
  if(id.includes('legend'))return 500;
  if(id.includes('lucky'))return 50;
  if(id.includes('premier'))return 500;
  if(id.includes('bronze'))return 50;
  if(id.includes('silver'))return 100;
  if(id.includes('modern'))return 50;
  if(id.includes('comic-pro'))return 100;
  if(id.includes('psa'))return 100;
  return 50;
}

function catFromSlug(id){
  if(id.startsWith('pkmn'))return'pkmn';
  if(id.startsWith('basketball'))return'basketball';
  if(id.startsWith('baseball'))return'baseball';
  if(id.startsWith('football'))return'football';
  if(id.startsWith('soccer'))return'soccer';
  if(id.startsWith('sports'))return'sports';
  if(id.startsWith('onepiece'))return'onepiece';
  if(id.startsWith('wildcard'))return'wildcard';
  if(id.startsWith('hockey'))return'hockey';
  if(id.includes('mtg')||id.includes('magic')||id.includes('modern')||
     id.includes('comic')||id.includes('bronze')||id.includes('silver')||
     id.includes('age'))return'tcg';
  if(id.includes('watch'))return'watches';
  if(id.includes('lucky'))return'lucky';
  if(id.includes('psa'))return'sports';
  return'sports';
}

const CAT_TITLE={pkmn:'Pokémon',basketball:'Basketball',baseball:'Baseball',football:'Football',soccer:'Soccer',sports:'Sports',onepiece:'One Piece',wildcard:'Wildcard',hockey:'Hockey',tcg:'TCG / Comics',watches:'Watches',lucky:'Lucky'};
const CAT_COLOR={pkmn:'#FFD700',basketball:'#FF6B35',baseball:'#4ECDC4',football:'#45B7D1',soccer:'#96CEB4',sports:'#FECA57',onepiece:'#FF6B6B',wildcard:'#A29BFE',hockey:'#74B9FF',tcg:'#6C5CE7',watches:'#DDA0DD',lucky:'#00CEC9'};
const CAT_ORDER={pkmn:0,basketball:1,baseball:2,football:3,soccer:4,sports:5,onepiece:6,wildcard:7,hockey:8,tcg:9,watches:10,lucky:11};

function slugFromAsset(a){
  const img=a.reveal_state?.sealed_pack_image??'';
  const m=img.match(/vending-machine\/([^\/]+)\/resources/);
  return m?.[1]??null;
}

// THE CORE MATH
// oddsEv: Courtyard's own EV from odds buckets (their math, in dollars)
// pullMedian: actual median FMV from our live_pulls table (ground truth)
// pullCount: how many real pulls we have
// returns calibrated EV ratio (1.0 = break even on FMV basis)
function calibratedEV(oddsEvDollars, pullMedian, pullCount, packPrice) {
  // Weight towards actual data as sample size grows
  // 0 pulls = 100% odds, 50+ pulls = 80% actual data
  const actualWeight = Math.min(pullCount / 50, 0.80);
  const oddsWeight = 1 - actualWeight;

  const oddsRatio = oddsEvDollars > 0 ? oddsEvDollars / packPrice : null;
  const pullRatio = pullMedian > 0 ? pullMedian / packPrice : null;

  if (oddsRatio && pullRatio) {
    return (oddsRatio * oddsWeight) + (pullRatio * actualWeight);
  }
  if (pullRatio && pullCount >= 5) return pullRatio;
  if (oddsRatio) return oddsRatio;
  return null;
}

function buildSignal(evRatio, buybackEv, pullCount, confidence) {
  const lowData = confidence === 'LOW';
  const bb = buybackEv;

  // Conservative: require stronger signal when data is thin
  const strongBuyThreshold = lowData ? 1.5 : 1.35;
  const buyThreshold       = lowData ? 1.2 : 1.10;

  if(bb >= strongBuyThreshold) return {
    action: '🔥 STRONG BUY',
    reason: `Buyback EV ${bb.toFixed(2)}x — profit ${((bb-1)*100).toFixed(0)}% after all fees. ${lowData?'Limited data — verify before pulling.':''}`,
    score: 6,
  };
  if(bb >= buyThreshold) return {
    action: '✅ BUY',
    reason: `Buyback EV ${bb.toFixed(2)}x — in your favour after Courtyard fees.`,
    score: 5,
  };
  if(bb >= 0.95) return {
    action: '⚡ MAYBE',
    reason: `Near break-even (${bb.toFixed(2)}x after fees). Only pull if you want it regardless.`,
    score: 4,
  };
  if(evRatio >= 1.0) return {
    action: '🕐 WAIT',
    reason: `FMV EV looks ok (${evRatio.toFixed(2)}x) but after buyback+fees only ${bb.toFixed(2)}x. Not worth it.`,
    score: 3,
  };
  return {
    action: '🚫 SKIP',
    reason: `Below break-even at ${evRatio.toFixed(2)}x. After fees: ${bb.toFixed(2)}x. Skip or wait for better odds.`,
    score: 2,
  };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Cache-Control','public, s-maxage=10, stale-while-revalidate=30');

  try {
    const dbH = {'apikey':AK,'Authorization':`Bearer ${AK}`};

    // Fetch all in parallel
    const [vmRes, pullFeedRes, oddsRes, liveRes] = await Promise.all([
      fetch('https://api.courtyard.io/vending-machines',{headers:H}),
      fetch('https://api.courtyard.io/index/query/recent-pulls?limit=50',{headers:H}),
      // Latest odds EV per pack (Courtyard's math)
      fetch(`${SB}/rest/v1/pack_odds_history?select=pack_slug,expected_value,win_rate_percent,recorded_at&order=recorded_at.desc&limit=200`,{headers:dbH}),
      // Live pull stats per pack (our ground truth)
      fetch(`${SB}/rest/v1/live_pulls?select=pack_slug,fmv_usd&fmv_usd=gt.0&limit=2000&order=pulled_at.desc`,{headers:dbH}),
    ]);

    const vms      = vmRes.ok ? (await vmRes.json()).vendingMachines??[] : [];
    const feedData = pullFeedRes.ok ? (await pullFeedRes.json()).assets??[] : [];
    const oddsRows = oddsRes.ok ? await oddsRes.json() : [];
    const liveRows = liveRes.ok ? await liveRes.json() : [];

    // Latest odds EV per pack (dedup — keep most recent)
    const oddsMap = {};
    for(const r of oddsRows) {
      if(!oddsMap[r.pack_slug]) oddsMap[r.pack_slug] = r;
    }

    // Compute median + count per pack from live_pulls
    const pullsByPack = {};
    for(const r of liveRows) {
      if(!pullsByPack[r.pack_slug]) pullsByPack[r.pack_slug] = [];
      pullsByPack[r.pack_slug].push(r.fmv_usd);
    }
    const pullStats = {};
    for(const [slug, fmvs] of Object.entries(pullsByPack)) {
      fmvs.sort((a,b)=>a-b);
      const mid = Math.floor(fmvs.length/2);
      const median = fmvs.length%2===0 ? (fmvs[mid-1]+fmvs[mid])/2 : fmvs[mid];
      pullStats[slug] = { count: fmvs.length, median, avg: fmvs.reduce((a,b)=>a+b,0)/fmvs.length };
    }

    // Build packs
    const packs = [];
    for(const vm of vms) {
      const id = vm.id;
      if(!id) continue;
      const packPrice = priceFromSlug(id);
      const odds  = oddsMap[id];
      const pulls = pullStats[id];
      const oddsEvDollars = odds ? parseFloat(odds.expected_value) : 0;
      const pullCount  = pulls?.count ?? 0;
      const pullMedian = pulls?.median ?? 0;

      const evRatio = calibratedEV(oddsEvDollars, pullMedian, pullCount, packPrice);
      if(!evRatio) continue; // no data at all, skip

      const buybackEv = evRatio * BB;
      const winRate   = odds ? parseFloat(odds.win_rate_percent) : (pullCount > 0 ? pullsByPack[id].filter(f=>f>packPrice).length/pullCount : 0.3);

      // Confidence
      const confidence = pullCount >= 50 ? 'HIGH' : pullCount >= 15 ? 'MEDIUM' : 'LOW';

      const signal = buildSignal(evRatio, buybackEv, pullCount, confidence);
      const cat = catFromSlug(id);

      packs.push({
        id,
        name: vm.title ?? vm.name ?? id,
        category: cat,
        categoryTitle: CAT_TITLE[cat] ?? cat,
        categoryColor: CAT_COLOR[cat] ?? '#888',
        categoryOrder: CAT_ORDER[cat] ?? 99,
        price: packPrice,
        evRatio,
        buybackEv,
        calEv: evRatio * packPrice,
        winRate,
        pullCount,
        confidence,
        oddsEv: oddsEvDollars > 0 ? oddsEvDollars / packPrice : null,
        pullMedianEv: pullMedian > 0 ? pullMedian / packPrice : null,
        hasData: true,
        signal,
        trend: [],
      });
    }

    packs.sort((a,b) => (b.signal.score - a.signal.score) || (b.evRatio - a.evRatio));

    // Pull feed from live Courtyard data
    const recentPulls = feedData.map(a => {
      const s = slugFromAsset(a) ?? '';
      return {
        id: a.collectible_id ?? Math.random().toString(36).slice(2),
        buyer: a.owner?.username ?? 'anon',
        packId: s,
        packName: oddsMap[s] ? vms.find(v=>v.id===s)?.title ?? s : s,
        packPrice: priceFromSlug(s),
        fmv: Number(a.fmv_estimate_usd ?? 0),
        title: a.title ?? '',
        image: a.cropped_image ?? a.image ?? '',
        grade: a.attributes?.find(x=>x.name==='Grade')?.value ?? '',
        txTime: a.tx_time ?? '',
      };
    }).filter(p => p.fmv > 0);

    const valid = packs.filter(p=>p.evRatio>0);
    return res.status(200).json({
      packs,
      recentPulls,
      totalPacks: packs.length,
      posEV: valid.filter(p=>p.evRatio>=1).length,
      avgEV: valid.length ? valid.reduce((a,p)=>a+p.evRatio,0)/valid.length : 0,
      bestPack: packs[0] ?? null,
      totalPulls: feedData.length,
      isLive: feedData.length > 0,
      dataVersion: 'v6-bayesian',
    });

  } catch(e) {
    return res.status(500).json({error: e.message});
  }
}
