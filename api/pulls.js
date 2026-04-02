import { createClient } from '@supabase/supabase-js';
export const config = { runtime: 'nodejs' };

const H={'User-Agent':'Mozilla/5.0','Accept':'application/json','Origin':'https://courtyard.io','Referer':'https://courtyard.io/'};
const SB='https://mhsbszeeepiqfypyejys.supabase.co';
const AK='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1oc2JzemVlZXBpcWZ5cHllanlzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM3NDAzNjYsImV4cCI6MjA4OTMxNjM2Nn0.pBaT3-76zgpREXUIiFso6HyHRdjhcQ1joT9TqLJkaJo';
const BB=0.9*0.94; 

// 🟢 1. EXACT PRICE MAPPING (Bulletproof)
const EXACT_PRICES = {
  'pkmn-legend-pack': 2500,
  'pkmn-diamond-pack': 1000,
  'pkmn-platinum-pack': 500,
  'pkmn-master-pack': 100,
  'pkmn-pro-pack': 50,
  'pkmn-starter-pack': 10,
  'sports-diamond-pack': 1000,
  'sports-platinum-pack': 500,
  'sports-master-pack': 100,
  'sports-pro-pack': 50,
  'sports-starter-pack': 25,
  'psa-10-opening-day-pack': 100,
  'sealed-pokemon-booster': 50,
  'comic-diamond-pack': 1000,
  'silver-age-pack': 500,
  'bronze-age-pack': 200,
  'modern-age-pack': 100,
  'comic-pro-pack': 50,
  'sealed-magic-the-gathering-booster': 50
};

// 🛑 CRITICAL FIX: Safe, bulletproof pricing extraction
function getPrice(vm, id) {
  const slug = (id || '').toLowerCase();

  // 1. Check exact known active packs first (Zero chance of error)
  if (EXACT_PRICES[slug]) return EXACT_PRICES[slug];

  // 2. Dynamic extraction for NEW packs Courtyard might add later
  let price = null;
  if (vm?.price) price = vm.price;
  else if (vm?.packPrice) price = vm.packPrice;
  else if (vm?.cost) price = vm.cost;
  else if (vm?.mintPrice) price = vm.mintPrice;
  else if (vm?.config?.price) price = vm.config.price;
  else if (vm?.config?.cost) price = vm.config.cost;
  else if (vm?.settings?.price) price = vm.settings.price;
  else if (vm?.mint_parameters?.price) price = vm.mint_parameters.price;

  if (price !== null) {
    const numPrice = Number(price);
    if (!isNaN(numPrice)) {
      if (numPrice > 1000) return numPrice / 100; // Fixes 9900 cents issue
      return numPrice;
    }
  }

  // 3. Much safer partial string matching
  if(slug.includes('sakura')) return 99;
  if(slug.includes('legend')) return 2500;
  if(slug.includes('diamond')) return 1000;
  if(slug.includes('silver')) return 500;
  if(slug.includes('platinum')) return 500; // Fixed: Most platinum are $500
  if(slug.includes('bronze')) return 200;
  if(slug.includes('master') || slug.includes('modern') || slug.includes('psa')) return 100;
  if(slug.includes('ultra')) return 75;
  if(slug.includes('pro') || slug.includes('booster')) return 50;
  if(slug.includes('starter')) return 25;
  if(slug.includes('basic')) return 10;
  
  return 50; // Ultimate fallback
}

// 🟢 2. CATEGORY BLEED FIX
function catFromSlug(id){
  const s = (id || '').toLowerCase();
  if(s.includes('pkmn') || s.includes('pokemon')) return 'pkmn';
  if(s.includes('basketball')) return 'basketball';
  if(s.includes('baseball')) return 'baseball';
  if(s.includes('football')) return 'football';
  if(s.includes('soccer')) return 'soccer';
  if(s.includes('hockey')) return 'hockey';
  if(s.includes('onepiece') || s.includes('one-piece')) return 'onepiece';
  if(s.includes('wildcard') || s.includes('wild-card')) return 'wildcard';
  if(s.includes('mtg') || s.includes('magic') || s.includes('comic') || s.includes('age-pack')) return 'tcg';
  if(s.includes('watch')) return 'watches';
  if(s.includes('lucky')) return 'lucky';
  if(s.includes('sports') || s.includes('psa')) return 'sports';
  return 'sports';
}

const CAT_TITLE={pkmn:'Pokémon',basketball:'Basketball',baseball:'Baseball',football:'Football',soccer:'Soccer',sports:'Sports',onepiece:'One Piece',wildcard:'Wildcard',hockey:'Hockey',tcg:'TCG / Comics',watches:'Watches',lucky:'Lucky'};
const CAT_COLOR={pkmn:'#FFD700',basketball:'#FF6B35',baseball:'#4ECDC4',football:'#45B7D1',soccer:'#96CEB4',sports:'#FECA57',onepiece:'#FF6B6B',wildcard:'#A29BFE',hockey:'#74B9FF',tcg:'#6C5CE7',watches:'#DDA0DD',lucky:'#00CEC9'};

function slugFromAsset(a){const img=a.reveal_state?.sealed_pack_image??'';const m=img.match(/vending-machine\/([^\/]+)\/resources/);return m?.[1]??null;}

function calibratedEV(oddsEvDollars, pullMedian, pullCount, packPrice) {
  const actualWeight = Math.min(pullCount / 50, 0.80);
  const oddsWeight = 1 - actualWeight;
  const oddsRatio = oddsEvDollars > 0 ? oddsEvDollars / packPrice : null;
  const pullRatio = pullMedian > 0 ? pullMedian / packPrice : null;
  if (oddsRatio && pullRatio) return (oddsRatio * oddsWeight) + (pullRatio * actualWeight);
  if (pullRatio && pullCount >= 5) return pullRatio;
  if (oddsRatio) return oddsRatio;
  return null;
}

function buildSignal(evRatio, buybackEv, pullCount, confidence) {
  const lowData = confidence === 'LOW';
  const bb = buybackEv;
  
  if (pullCount < 5) return { action: '⏳ GATHERING DATA', reason: `Courtyard claims an EV of ${evRatio.toFixed(2)}x, but we need real pulls to verify.`, score: 1 };

  const strongBuyThreshold = lowData ? 1.5 : 1.35;
  const buyThreshold       = lowData ? 1.2 : 1.10;

  if(bb >= strongBuyThreshold) return { action: '🔥 STRONG BUY', reason: `Buyback EV ${bb.toFixed(2)}x — profit ${((bb-1)*100).toFixed(0)}% after all fees.`, score: 6 };
  if(bb >= buyThreshold) return { action: '✅ BUY', reason: `Buyback EV ${bb.toFixed(2)}x — in your favour after Courtyard fees.`, score: 5 };
  if(bb >= 0.95) return { action: '⚡ MAYBE', reason: `Near break-even (${bb.toFixed(2)}x after fees). Only pull if you want it regardless.`, score: 4 };
  if(evRatio >= 1.0) return { action: '🕐 WAIT', reason: `FMV positive but after buyback+fees only ${bb.toFixed(2)}x. Not worth it.`, score: 3 };
  return { action: '🚫 SKIP', reason: `Below break-even at ${evRatio.toFixed(2)}x. After fees: ${bb.toFixed(2)}x. Skip.`, score: 2 };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Cache-Control','public, s-maxage=10, stale-while-revalidate=30');

  try {
    const dbH = {'apikey':AK,'Authorization':`Bearer ${AK}`};

    const [vmRes, pullFeedRes, oddsRes, liveRes] = await Promise.all([
      fetch('https://api.courtyard.io/vending-machines',{headers:H}),
      fetch('https://api.courtyard.io/index/query/recent-pulls?limit=50',{headers:H}),
      fetch(`${SB}/rest/v1/pack_odds_history?select=pack_slug,expected_value,win_rate_percent,recorded_at&order=recorded_at.desc&limit=200`,{headers:dbH}),
      fetch(`${SB}/rest/v1/live_pulls?select=pack_slug,fmv_usd,title,pulled_at,collectible_id&fmv_usd=gt.0&limit=2000&order=pulled_at.desc`,{headers:dbH}),
    ]);

    const vms = vmRes.ok ? (await vmRes.json()).vendingMachines??[] : [];
    const feedData = pullFeedRes.ok ? (await pullFeedRes.json()).assets??[] : [];
    const oddsRows = oddsRes.ok ? await oddsRes.json() : [];
    const liveRows = liveRes.ok ? await liveRes.json() : [];

    const oddsMap = {};
    for(const r of oddsRows) { if(!oddsMap[r.pack_slug]) oddsMap[r.pack_slug] = r; }

    const pullsByPack = {};
    const historyByPack = {};
    for(const r of liveRows) {
      if(!pullsByPack[r.pack_slug]) { pullsByPack[r.pack_slug] = []; historyByPack[r.pack_slug] = []; }
      pullsByPack[r.pack_slug].push(r.fmv_usd);
      
      if (historyByPack[r.pack_slug].length < 20) {
          historyByPack[r.pack_slug].push({
              id: r.collectible_id, title: r.title, fmv: r.fmv_usd, txTime: r.pulled_at, buyer: 'Verified Pull'
          });
      }
    }

    const pullStats = {};
    for(const [slug, fmvs] of Object.entries(pullsByPack)) {
      fmvs.sort((a,b)=>a-b);
      const mid = Math.floor(fmvs.length/2);
      const median = fmvs.length%2===0 ? (fmvs[mid-1]+fmvs[mid])/2 : fmvs[mid];
      pullStats[slug] = { count: fmvs.length, median, avg: fmvs.reduce((a,b)=>a+b,0)/fmvs.length };
    }

    const packs = [];
    for(const vm of vms) {
      const id = vm.id;
      if(!id) continue;
      
      const packPrice = getPrice(vm, id);
      
      const odds  = oddsMap[id];
      const pulls = pullStats[id];
      const oddsEvDollars = odds ? parseFloat(odds.expected_value) : 0;
      const pullCount  = pulls?.count ?? 0;
      const pullMedian = pulls?.median ?? 0;

      const evRatio = calibratedEV(oddsEvDollars, pullMedian, pullCount, packPrice);
      if(!evRatio) continue; 

      const buybackEv = evRatio * BB;
      const winRate   = odds ? parseFloat(odds.win_rate_percent) : (pullCount > 0 ? pullsByPack[id].filter(f=>f>packPrice).length/pullCount : 0.3);
      const confidence = pullCount >= 50 ? 'HIGH' : pullCount >= 15 ? 'MEDIUM' : 'LOW';
      const signal = buildSignal(evRatio, buybackEv, pullCount, confidence);
      const cat = catFromSlug(id);

      packs.push({
        id, name: vm.title ?? vm.name ?? id, category: cat, categoryTitle: CAT_TITLE[cat] ?? cat,
        categoryColor: CAT_COLOR[cat] ?? '#888', price: packPrice, evRatio, buybackEv,
        calEv: evRatio * packPrice, winRate, pullCount, confidence, hasData: true, signal,
        recentHistory: historyByPack[id] || [] 
      });
    }

    const recentPulls = feedData.map(a => {
      const s = slugFromAsset(a) ?? '';
      return {
        id: a.collectible_id ?? Math.random().toString(36).slice(2), buyer: a.owner?.username ?? 'anon',
        packId: s, packPrice: getPrice({}, s), fmv: Number(a.fmv_estimate_usd ?? 0),
        title: a.title ?? '', image: a.cropped_image ?? a.image ?? '', txTime: a.tx_time ?? '',
      };
    }).filter(p => p.fmv > 0);

    return res.status(200).json({
      packs: packs.sort((a,b) => (b.signal.score - a.signal.score) || (b.evRatio - a.evRatio)),
      recentPulls, totalPacks: packs.length, posEV: packs.filter(p=>p.evRatio>=1).length,
      avgEV: packs.length ? packs.reduce((a,p)=>a+p.evRatio,0)/packs.length : 0,
      bestPack: packs[0] ?? null, totalPulls: liveRows.length, isLive: true,
    });
  } catch(e) { return res.status(500).json({error: e.message}); }
}
