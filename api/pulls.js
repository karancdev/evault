// api/pulls.js — PackPulse main data endpoint
// v3: Odds-based EV + pool depletion + restock detection

const H = {
  'User-Agent': 'Mozilla/5.0',
  'Accept': 'application/json',
  'Origin': 'https://courtyard.io',
  'Referer': 'https://courtyard.io/',
};

const SUPABASE_URL      = 'https://mhsbszeeepiqfypyejys.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1oc2JzemVlZXBpcWZ5cHllanlzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM3NDAzNjYsImV4cCI6MjA4OTMxNjM2Nn0.pBaT3-76zgpREXUIiFso6HyHRdjhcQ1joT9TqLJkaJo';
const BB_FACTOR         = 0.9 * 0.94; // buyback 90% × processing 94%

// ── Price from slug ───────────────────────────────────────────────────────────
function priceFromId(id) {
  if (id.includes('basic'))    return 10;
  if (id.includes('starter'))  return 25;
  if (id.includes('pro'))      return 50;
  if (id.includes('ultra'))    return 75;
  if (id.includes('master'))   return 100;
  if (id.includes('platinum')) return 200;
  if (id.includes('diamond'))  return 500;
  if (id.includes('legend'))   return 500;
  if (id.includes('lucky'))    return 50;
  if (id.includes('premier'))  return 500;
  if (id.includes('comic-pro'))return 100;
  if (id.includes('bronze'))   return 50;
  if (id.includes('silver'))   return 100;
  if (id.includes('modern'))   return 50;
  if (id.includes('wildcard')) return 50;
  return 50;
}

// ── Slug from asset ───────────────────────────────────────────────────────────
function slugFromAsset(a) {
  const img = a.reveal_state?.sealed_pack_image ?? '';
  const m = img.match(/vending-machine\/([^\/]+)\/resources/);
  return m?.[1] ?? null;
}

// ── Category from slug ────────────────────────────────────────────────────────
function categoryFromId(id) {
  if (id.startsWith('pkmn'))    return 'pkmn';
  if (id.startsWith('basketball')) return 'basketball';
  if (id.startsWith('baseball'))   return 'baseball';
  if (id.startsWith('football'))   return 'football';
  if (id.startsWith('soccer'))     return 'soccer';
  if (id.startsWith('sports'))     return 'sports';
  if (id.startsWith('onepiece'))   return 'onepiece';
  if (id.startsWith('wildcard'))   return 'wildcard';
  if (id.startsWith('mtg') || id.includes('magic') || id.includes('modern') || id.includes('comic') || id.includes('bronze') || id.includes('silver')) return 'magic_the_gathering';
  if (id.includes('watch'))        return 'watches';
  if (id.includes('lucky'))        return 'lucky';
  return 'sports';
}

function categoryTitle(cat) {
  const MAP = {
    pkmn:'Pokémon', basketball:'Basketball', baseball:'Baseball',
    football:'Football', soccer:'Soccer', sports:'Sports',
    onepiece:'One Piece', wildcard:'Wildcard',
    magic_the_gathering:'Magic The Gathering', watches:'Watches', lucky:'Lucky',
  };
  return MAP[cat] ?? cat;
}

// ── Parse Courtyard odds buckets ──────────────────────────────────────────────
function parseBuckets(buckets) {
  if (!Array.isArray(buckets) || !buckets.length) return null;
  const result = {};
  for (const b of buckets) {
    const label = String(b.label ?? b.range ?? b.min ?? '').toLowerCase();
    const pct = parseFloat(b.percentage ?? b.probability ?? b.pct ?? b.odds ?? 0);
    if (!pct) continue;
    if (label.includes('300') || label.includes('500') || label.includes('1000')) {
      result.b300p = (result.b300p ?? 0) + pct;
    } else if (label.includes('100')) {
      result.b100_300 = pct;
    } else if (label.includes('50')) {
      result.b50_100 = pct;
    } else if (label.includes('25')) {
      result.b25_50 = pct;
    } else if (label.includes('20')) {
      result.b20_25 = pct;
    } else if (label.includes('12') || label.includes('15')) {
      result.b12_20 = pct;
    } else {
      result.b0_12 = (result.b0_12 ?? 0) + pct;
    }
  }
  return Object.keys(result).length > 0 ? result : null;
}

// ── Compute EV from odds buckets ──────────────────────────────────────────────
// Uses midpoints of each bucket as expected value
function evFromBuckets(b, price) {
  if (!b) return null;
  const ev =
    (b.b0_12    ?? 0) / 100 * 6.25  +
    (b.b12_20   ?? 0) / 100 * 16.25 +
    (b.b20_25   ?? 0) / 100 * 22.50 +
    (b.b25_50   ?? 0) / 100 * 37.50 +
    (b.b50_100  ?? 0) / 100 * 75.00 +
    (b.b100_300 ?? 0) / 100 * 200.0 +
    (b.b300p    ?? 0) / 100 * 500.0;
  return price > 0 ? ev / price : null;
}

// ── Generate signal based on multiple data sources ────────────────────────────
function computeSignal(pack) {
  const { evRatio, buybackEv, oddsEv, highValuePct, oddsConfidence, depleting, isRestocked, winRate } = pack;

  // Use odds-based EV if we have it, fall back to pull-based
  const bestEv = oddsEv ?? evRatio;
  const bestBb = oddsEv != null ? oddsEv * BB_FACTOR : buybackEv;

  // 🔥 FRESH RESTOCK — best possible time to pull
  if (isRestocked && bestBb >= 1.0) {
    return {
      action: '🔥 FRESH RESTOCK — STRONG BUY',
      reason: `Pool just restocked. High-value cards refreshed. Buyback EV ${bestBb.toFixed(2)}x — best time to pull.`,
      score: 7,
    };
  }

  // ⚠️ DEPLETING — even if EV looks good historically, pool is running dry
  if (depleting && highValuePct < 3) {
    return {
      action: '⚠️ DEPLETING — WAIT',
      reason: `$50+ bucket dropped to ${highValuePct?.toFixed(1) ?? '?'}%. High-value cards nearly gone. Wait for restock.`,
      score: 1,
    };
  }

  // ✅ Standard signals based on best available EV
  if (bestBb >= 1.35) return {
    action: '🔥 STRONG BUY',
    reason: `Buyback EV ${bestBb.toFixed(2)}x — you profit ${((bestBb - 1) * 100).toFixed(0)}% after all fees on average.`,
    score: 6,
  };

  if (bestBb >= 1.10) return {
    action: '✅ BUY',
    reason: `Buyback EV ${bestBb.toFixed(2)}x — math is in your favour after Courtyard fees.`,
    score: 5,
  };

  if (bestBb >= 0.95) return {
    action: '⚡ MAYBE',
    reason: `Near break-even at ${bestBb.toFixed(2)}x buyback EV. Win rate ${((winRate ?? 0.5) * 100).toFixed(0)}%.`,
    score: 4,
  };

  if (bestEv >= 1.0 && bestBb < 0.95) return {
    action: '🕐 WAIT',
    reason: `FMV EV looks ok (${bestEv.toFixed(2)}x) but after fees only ${bestBb.toFixed(2)}x. Not worth it right now.`,
    score: 3,
  };

  return {
    action: '🚫 SKIP',
    reason: `EV ${bestEv.toFixed(2)}x. Below break-even after fees (${bestBb.toFixed(2)}x). Skip this one.`,
    score: 2,
  };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=25, stale-while-revalidate=5');

  try {
    // ── 1. Get all active vending machines ──────────────────────────────────
    const vmRes = await fetch('https://api.courtyard.io/vending-machines', { headers: H });
    if (!vmRes.ok) throw new Error(`VMs: ${vmRes.status}`);
    const vmData = await vmRes.json();
    const vms = vmData.vendingMachines ?? [];

    // Build pack config from VMs
    const packConfig = {};
    for (const vm of vms) {
      if (!vm.id) continue;
      packConfig[vm.id] = {
        name: vm.title ?? vm.name ?? vm.id,
        price: priceFromId(vm.id),
        image: vm.sealed_pack_image ?? `https://api.courtyard.io/configs/vending-machine/${vm.id}/resources/sealed_pack.png`,
        category: categoryFromId(vm.id),
        // Extract odds if present in VM listing
        odds: vm.odds ?? vm.buckets ?? vm.probability_buckets ?? null,
        avgItemValue: parseFloat(vm.average_item_value ?? 0) || null,
      };
    }

    // ── 2. Fetch recent pulls (last ~500) ────────────────────────────────────
    const pullsRes = await fetch('https://api.courtyard.io/index/query/recent-pulls?limit=500', { headers: H });
    const pullsData = pullsRes.ok ? await pullsRes.json() : { assets: [] };
    const assets = pullsData.assets ?? [];

    // ── 3. Compute pull-based EV per pack ────────────────────────────────────
    const packData = {};
    const now = Date.now();

    for (const a of assets) {
      const slug = slugFromAsset(a);
      if (!slug || !packConfig[slug]) continue;
      const fmv = Number(a.fmv_estimate_usd ?? 0);
      if (!fmv) continue;
      const hoursAgo = (now - new Date(a.tx_time ?? now).getTime()) / 3_600_000;
      const weight = Math.exp(-0.1 * hoursAgo); // decay older pulls
      if (!packData[slug]) packData[slug] = { fmvs: [], weights: [], pulls: [] };
      packData[slug].fmvs.push(fmv);
      packData[slug].weights.push(weight);
      packData[slug].pulls.push(a);
    }

    // ── 4. Fetch latest odds data from Supabase ──────────────────────────────
    let oddsMap = {};
    try {
      const oddsRes = await fetch(
        `${SUPABASE_URL}/rest/v1/pack_odds_history?select=pack_id,odds_ev,high_value_pct,is_restocked,recorded_at,bucket_50_100,bucket_100_300,bucket_300_plus&order=recorded_at.desc&limit=500`,
        { headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` } }
      );
      if (oddsRes.ok) {
        const oddsRows = await oddsRes.json();
        // Get most recent + one-hour-ago for each pack to detect trend
        for (const row of oddsRows) {
          if (!oddsMap[row.pack_id]) {
            oddsMap[row.pack_id] = { latest: row, prev: null };
          } else if (!oddsMap[row.pack_id].prev) {
            oddsMap[row.pack_id].prev = row;
          }
        }
      }
    } catch (e) {
      console.error('Odds fetch error:', e.message);
    }

    // ── 5. Build pack objects ─────────────────────────────────────────────────
    const packs = [];
    const CAT_ORDER = { pkmn:0, basketball:1, baseball:2, football:3, soccer:4, sports:5, onepiece:6, wildcard:7, magic_the_gathering:8, watches:9, lucky:10 };

    for (const [id, cfg] of Object.entries(packConfig)) {
      const d = packData[id];
      const price = cfg.price;

      // Pull-based EV
      let pullEV = 0, pullCount = 0, winRate = 0;
      if (d && d.fmvs.length > 0) {
        const totalWeight = d.weights.reduce((a, b) => a + b, 0);
        const avgFmv = d.fmvs.reduce((a, f, i) => a + f * d.weights[i], 0) / totalWeight;
        pullEV = avgFmv / price;
        pullCount = d.fmvs.length;
        winRate = d.fmvs.filter(f => f > price).length / d.fmvs.length;
      }

      // Odds-based EV (if available)
      let oddsEv = null, highValuePct = null, depleting = false, isRestocked = false;
      const odds = oddsMap[id];
      if (odds?.latest) {
        oddsEv = odds.latest.odds_ev ? parseFloat(odds.latest.odds_ev) : null;
        highValuePct = odds.latest.high_value_pct ? parseFloat(odds.latest.high_value_pct) : null;
        isRestocked = odds.latest.is_restocked ?? false;

        // Detect depletion: high value bucket dropped by >2pts in last reading
        if (odds.prev && highValuePct !== null) {
          const prevHigh = parseFloat(odds.prev.high_value_pct ?? 0);
          depleting = prevHigh > 0 && (prevHigh - highValuePct) > 2;
        }
      }

      // Also parse odds from VM listing if we have them
      const vmBuckets = parseBuckets(cfg.odds);
      if (vmBuckets && !oddsEv) {
        oddsEv = evFromBuckets(vmBuckets, price);
        highValuePct = (vmBuckets.b50_100 ?? 0) + (vmBuckets.b100_300 ?? 0) + (vmBuckets.b300p ?? 0);
      }

      // Best EV to use: prefer odds-based (more accurate), fall back to pull-based
      const evRatio = oddsEv ?? pullEV;
      const buybackEv = evRatio * BB_FACTOR;
      const calEv = evRatio * price;

      const packObj = {
        id,
        name: cfg.name,
        category: cfg.category,
        categoryTitle: categoryTitle(cfg.category),
        categoryOrder: CAT_ORDER[cfg.category] ?? 99,
        categoryColor: getCatColor(cfg.category),
        price,
        evRatio,
        buybackEv,
        calEv,
        winRate,
        pullCount,
        hasData: pullCount > 0 || oddsEv !== null,
        // Odds-specific fields
        oddsEv,
        highValuePct,
        depleting,
        isRestocked,
        oddsConfidence: oddsEv !== null ? 'high' : pullCount >= 10 ? 'medium' : pullCount > 0 ? 'low' : 'none',
        // Trend (sparkline data)
        trend: d?.fmvs?.slice(-8).map((f, i) => ({ v: f / price, t: i })) ?? [],
        // Signal
        signal: null, // computed below
      };

      packObj.signal = computeSignal(packObj);
      packs.push(packObj);
    }

    // Sort by signal score then EV
    packs.sort((a, b) => (b.signal.score - a.signal.score) || (b.evRatio - a.evRatio));

    // ── 6. Build recent pulls feed ────────────────────────────────────────────
    const recentPulls = assets.slice(0, 50).map(a => {
      const slug = slugFromAsset(a) ?? '';
      const cfg = packConfig[slug] ?? {};
      return {
        id: a.collectible_id ?? a.id ?? Math.random().toString(36).slice(2),
        buyer: a.owner?.username ?? a.buyer ?? 'anon',
        packId: slug,
        packName: cfg.name ?? slug,
        packPrice: cfg.price ?? 50,
        fmv: Number(a.fmv_estimate_usd ?? 0),
        title: a.title ?? '',
        image: a.cropped_image ?? a.image ?? '',
        grade: a.attributes?.find(x => x.name === 'Grade')?.value ?? '',
        txTime: a.tx_time ?? '',
      };
    }).filter(p => p.fmv > 0);

    // ── 7. Summary stats ──────────────────────────────────────────────────────
    const validPacks = packs.filter(p => p.hasData);
    const posEV = validPacks.filter(p => p.evRatio >= 1.0).length;
    const avgEV = validPacks.length ? validPacks.reduce((a, p) => a + p.evRatio, 0) / validPacks.length : 0;
    const bestPack = packs[0] ?? null;
    const restockedPacks = packs.filter(p => p.isRestocked).length;

    return res.status(200).json({
      packs,
      recentPulls,
      totalPacks: packs.length,
      posEV,
      avgEV,
      bestPack,
      totalPulls: assets.length,
      restockedPacks,
      isLive: assets.length > 0,
      dataVersion: 'v3-odds',
    });

  } catch (e) {
    console.error('pulls.js error:', e);
    return res.status(500).json({ error: e.message });
  }
}

function getCatColor(cat) {
  const COLORS = {
    pkmn:'#FFD700', basketball:'#FF6B35', baseball:'#4ECDC4',
    football:'#45B7D1', soccer:'#96CEB4', sports:'#FECA57',
    onepiece:'#FF6B6B', wildcard:'#A29BFE', magic_the_gathering:'#6C5CE7',
    watches:'#74B9FF', lucky:'#00CEC9',
  };
  return COLORS[cat] ?? '#888';
}
