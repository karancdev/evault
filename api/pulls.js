import { createClient } from '@supabase/supabase-js';
export const config = { runtime: 'nodejs' };

const H={'User-Agent':'Mozilla/5.0','Accept':'application/json','Origin':'https://courtyard.io','Referer':'https://courtyard.io/'};
const SB='https://mhsbszeeepiqfypyejys.supabase.co';
// Ensure this is your full Supabase Service Role Key
const AK=process.env.SUPABASE_SERVICE_ROLE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1oc2JzemVlZXBpcWZ5cHllanlzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM3NDAzNjYsImV4cCI6MjA4OTMxNjM2Nn0.pBaT3-76zgpREXUIiFso6HyHRdjhcQ1joT9TqLJkaJo';
const BB=0.9*0.94; 

const EXACT_PRICES = {
  // 🔥 The exact MTG overrides 🔥
  'mtg-sealed-booster': 10,
  'mtg-sealed-booster-2': 25,
  'mtg-sealed-booster-3': 50,

  'pkmn-basic-pack': 10, 'pkmn-starter-pack': 25, 'pkmn-pro-pack': 50, 'pkmn-master-pack': 100,
  'pkmn-platinum-pack': 500, 'pkmn-diamond-pack': 1000, 'pkmn-legend-pack': 2500, 'pkmn-sakura': 99,
  'sealed-pokemon-booster': 10,
  
  'baseball-starter-pack': 25, 'baseball-pro-pack': 50, 'baseball-master-pack': 100, 'baseball-ultra-pack': 250,
  'baseball-platinum-pack': 500, 'baseball-diamond-pack': 1000, 'baseball-legend-pack': 2500,
  'psa-10-opening-day-pack': 199,

  'basketball-starter-pack': 25, 'football-starter-pack': 25,
  'basketball-pro-pack': 50, 'football-pro-pack': 50,
  'basketball-master-pack': 100, 'football-master-pack': 100,
  'basketball-platinum-pack': 500, 'football-platinum-pack': 500,
  'basketball-diamond-pack': 1000, 'football-diamond-pack': 1000,
  'basketball-legend-pack': 2500, 'football-legend-pack': 2500,

  'soccer-starter-pack': 25, 'hockey-starter-pack': 25, 'onepiece-starter-pack': 25, 'wildcard-starter-pack': 25,
  'soccer-pro-pack': 50, 'hockey-pro-pack': 50, 'onepiece-pro-pack': 50, 'wildcard-pro-pack': 50,
  'soccer-master-pack': 100, 'hockey-master-pack': 100, 'onepiece-master-pack': 100, 'wildcard-master-pack': 100,
  'soccer-platinum-pack': 500, 

  'sports-starter-pack': 25, 'sports-pro-pack': 50, 'sports-master-pack': 100,
  'sports-platinum-pack': 500, 'sports-diamond-pack': 1000, 'sports-legend-pack': 2500,

  'comic-pro-pack': 50, 'modern-age-pack': 100, 'bronze-age-pack': 200,
  'silver-age-pack': 500, 'comic-diamond-pack': 1000,
};

function getPrice(vm, id) {
  const slug = (id || '').toLowerCase();
  if (EXACT_PRICES[slug]) return EXACT_PRICES[slug];

  let price = null;
  if (vm?.price) price = vm.price;
  else if (vm?.packPrice) price = vm.packPrice;
  else if (vm?.mintPrice) price = vm.mintPrice;

  if (price !== null && price !== undefined) {
    const numPrice = Number(price);
    if (!isNaN(numPrice) && numPrice > 0) {
      if (numPrice > 10000) return numPrice / 100;
      return numPrice;
    }
  }

  if (slug.includes('legend')) return 2500;
  if (slug.includes('diamond')) return 1000;
  if (slug.includes('platinum') || slug.includes('silver')) return 500;
  if (slug.includes('ultra')) return 250;
  if (slug.includes('bronze')) return 200;
  if (slug.includes('opening-day')) return 199;
  if (slug.includes('master') || slug.includes('modern')) return 100;
  if (slug.includes('sakura')) return 99;
  if (slug.includes('pro')) return 50;
  if (slug.includes('starter')) return 25;
  if (slug.includes('basic') || slug.includes('booster')) return 10;
  
  return 50;
}

function catFromSlug(id){
  const s = (id || '').toLowerCase();
  if(s.includes('pkmn') || s.includes('pokemon')) return 'pkmn';
  if(s.includes('basketball')) return 'basketball';
  if(s.includes('baseball') || s.includes('psa-10')) return 'baseball';
  if(s.includes('football')) return 'football';
  if(s.includes('soccer')) return 'soccer';
  if(s.includes('hockey')) return 'hockey';
  if(s.includes('onepiece') || s.includes('one-piece')) return 'onepiece';
  if(s.includes('wildcard') || s.includes('wild-card')) return 'wildcard';
  if(s.includes('mtg') || s.includes('magic')) return 'mtg';
  if(s.includes('comic') || s.includes('age-pack')) return 'comics';
  
  if(s.includes('watch')) return 'watches';
  if(s.includes('lucky')) return 'lucky';
  if(s.includes('sports')) return 'sports';
  return 'sports';
}

const CAT_TITLE={
  pkmn:'Pokémon', basketball:'Basketball', baseball:'Baseball', football:'Football', 
  soccer:'Soccer', sports:'Sports', onepiece:'One Piece', wildcard:'Wildcard', 
  hockey:'Hockey', comics:'Comics', mtg:'Magic The Gathering', watches:'Watches', lucky:'Lucky'
};

const CAT_COLOR={
  pkmn:'#FFD700', basketball:'#FF6B35', baseball:'#4ECDC4', football:'#45B7D1', 
  soccer:'#96CEB4', sports:'#FECA57', onepiece:'#FF6B6B', wildcard:'#A29BFE', 
  hockey:'#74B9FF', comics:'#E84393', mtg:'#6C5CE7', watches:'#DDA0DD', lucky:'#00CEC9'
};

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
  if(bb >= 0.95) return { action: '⚡ CONSIDER', reason: `Near break-even (${bb.toFixed(2)}x after fees). Only pull if you want it regardless.`, score: 4 };
  if(evRatio >= 1.0) return { action: '🕐 WAIT', reason: `FMV positive but after buyback+fees only ${bb.toFixed(2)}x. Not worth it.`, score: 3 };
  return { action: '🚫 SKIP', reason: `Below break-even at ${evRatio.toFixed(2)}x. After fees: ${bb.toFixed(2)}x. Skip.`, score: 2 };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Cache-Control','public, s-maxage=10, stale-while-revalidate=30');

  // TELEGRAM BOT SETUP
  const tgToken = process.env.TELEGRAM_BOT_TOKEN;
  const tgChatId = "6060672513"; // Founder Chat ID

  try {
    const dbH = {'apikey':AK,'Authorization':`Bearer ${AK}`};
    
    // Time threshold: Don't alert if we sent one for this pack in the last 60 mins
    const cooldownTime = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    const [vmRes, pullFeedRes, oddsRes, liveRes, alertRes, usersRes] = await Promise.all([
      fetch('https://api.courtyard.io/vending-machines',{headers:H}),
      fetch('https://api.courtyard.io/index/query/recent-pulls?limit=50',{headers:H}),
      fetch(`${SB}/rest/v1/pack_odds_history?select=pack_slug,expected_value,win_rate_percent,recorded_at&order=recorded_at.desc&limit=200`,{headers:dbH}),
      fetch(`${SB}/rest/v1/live_pulls?select=pack_slug,fmv_usd,title,pulled_at,collectible_id&fmv_usd=gt.0&limit=2000&order=pulled_at.desc`,{headers:dbH}),
      fetch(`${SB}/rest/v1/alert_logs?select=*&fired_at=gte.${cooldownTime}`,{headers:dbH}),
      // Fetch users with Telegram linked
      fetch(`${SB}/rest/v1/users?select=telegram_chat_id,ls_subscription_id&telegram_chat_id=not.is.null`, { headers: dbH })
    ]);

    const vms = vmRes.ok ? (await vmRes.json()).vendingMachines??[] : [];
    const feedData = pullFeedRes.ok ? (await pullFeedRes.json()).assets??[] : [];
    const oddsRows = oddsRes.ok ? await oddsRes.json() : [];
    const liveRows = liveRes.ok ? await liveRes.json() : [];
    const recentAlerts = alertRes.ok ? await alertRes.json() : [];
    
    let allUsers = usersRes.ok ? await usersRes.json() : [];
    if (!Array.isArray(allUsers)) allUsers = [];

    // Separate Tiers based on ls_subscription_id (Null = Free, Present = Pro)
    const proUsers = allUsers.filter(u => u.ls_subscription_id != null);
    const freeUsers = allUsers.filter(u => u.ls_subscription_id == null);

    // Founder Safety Lock: Always force your ID into the Pro list
    if (!proUsers.find(u => u.telegram_chat_id === tgChatId)) {
      proUsers.push({ telegram_chat_id: tgChatId });
    }

    // Map the packs currently on cooldown
    const cooldownPacks = new Set(recentAlerts.filter(a => a.alert_type !== 'hindsight').map(a => a.pack_id));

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
    const alertsToFire = [];
    const logsToInsert = [];

    for(const vm of vms) {
      const id = vm.id;
      if(!id) continue;
      
      let packPrice = getPrice(vm, id);
      let packName = vm.title ?? vm.name ?? id;

      const isMtg = id.toLowerCase().includes('mtg') || packName.toLowerCase().includes('magic');
      if (isMtg && !packName.includes('$')) {
        // Safe labeling: dynamically using the actual fetched price without overriding it!
        packName = `Sealed Magic Booster ($${packPrice})`;
      }
      
      const odds  = oddsMap[id]; 
      const pulls = pullStats[id]; 
      const oddsEvDollars = odds ? parseFloat(odds.expected_value) : 0;
      const pullCount  = pulls?.count ?? 0;
      const pullMedian = pulls?.median ?? 0;

      const evRatio = calibratedEV(oddsEvDollars, pullMedian, pullCount, packPrice) || 0;

      const buybackEv = evRatio * BB;
      const winRate   = odds ? parseFloat(odds.win_rate_percent) : (pullCount > 0 ? (pullsByPack[id] || []).filter(f=>f>packPrice).length/pullCount : 0.3);
      const confidence = pullCount >= 50 ? 'HIGH' : pullCount >= 15 ? 'MEDIUM' : 'LOW';
      
      const signal = buildSignal(evRatio, buybackEv, pullCount, confidence);
      const cat = catFromSlug(id);

      const packData = {
        id, name: packName, category: cat, categoryTitle: CAT_TITLE[cat] ?? cat,
        categoryColor: CAT_COLOR[cat] ?? '#888', price: packPrice, evRatio, buybackEv,
        calEv: evRatio * packPrice, winRate, pullCount, confidence, hasData: true, signal,
        recentHistory: historyByPack[id] || [] 
      };

      packs.push(packData);

      // --- 🚨 TELEGRAM INSTANT PRO ALERTS 🚨 ---
      if (signal.score >= 5 && !cooldownPacks.has(id)) {
        alertsToFire.push(packData);
        logsToInsert.push({
          pack_id: id,
          endpoint: 'telegram_bot',
          ev_ratio: evRatio,
          alert_type: signal.score === 6 ? 'strong_buy' : 'buy',
          fired_at: new Date().toISOString()
        });

        if (tgToken) {
          const msg = `🚨 *PACKPULSE ${signal.action.replace(/[^A-Za-z\s]/g, '').trim()}* 🚨\n\n📦 *${packName}*\n💰 Pack Price: $${packPrice}\n📈 Raw EV: ${evRatio.toFixed(2)}x\n💵 Buyback Cash: ${buybackEv.toFixed(2)}x\n\n_Engine Notes: ${signal.reason}_\n\n⚡️ [Rip on Courtyard](https://courtyard.io/vending-machine/${id})\n🖥 [Analyze on PackPulse](https://packpulse.app/?pack=${id})`;
          
          for (const user of proUsers) {
            fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ chat_id: user.telegram_chat_id, text: msg, parse_mode: 'Markdown', disable_web_page_preview: true })
            }).catch(e => console.error(e));
          }
        }
      }
    }

    // --- ⏳ FREE DELAYED ALERTS (15 MINS LATER) 🚀 ---
    if (tgToken && freeUsers.length > 0) {
       // Look for alerts that fired exactly between 15 and 16 minutes ago
       const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000);
       const sixteenMinsAgo = new Date(Date.now() - 16 * 60 * 1000);
       
       const delayedAlerts = recentAlerts.filter(a => {
          const firedAt = new Date(a.fired_at);
          return firedAt <= fifteenMinsAgo && firedAt > sixteenMinsAgo && a.alert_type !== 'hindsight';
       });

       for (const alert of delayedAlerts) {
          const packObj = packs.find(p => p.id === alert.pack_id);
          if (!packObj) continue;
          
          const fomoMsg = `📉 *You just missed a high-profit pack window.* \n\n15 minutes ago, our quant engine detected a massive EV spike on *${packObj.name}*.\n\nPro users were alerted instantly. By the time you read this, the pool might be depleted.\n\n⚡️ [Upgrade to PRO for instant sniper alerts](https://packpulse.app/?upgrade=1)\n🖥 [View Market on PackPulse](https://packpulse.app)`;

          for (const user of freeUsers) {
             fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: user.telegram_chat_id, text: fomoMsg, parse_mode: 'Markdown', disable_web_page_preview: true })
             }).catch(e => console.error(e));
          }
       }
    }

    // --- 🤯 HINDSIGHT FOMO ALERTS 🚀 ---
    if (tgToken) {
       const hindsightLogs = [];

       for (const pull of liveRows) {
          const packPrice = getPrice({}, pull.pack_slug);
          
          // Check if it's a massive hit (>2.5x ROI)
          if (pull.fmv_usd >= packPrice * 2.5) { 
             const pullTime = new Date(pull.pulled_at);
             const oneHourBeforePull = new Date(pullTime.getTime() - 60 * 60 * 1000);

             // STRICT FILTER: Was there a Buy Alert sent BEFORE this card was pulled, but within the last hour?
             const wasAlerted = recentAlerts.find(a => 
                a.pack_id === pull.pack_slug && 
                a.alert_type !== 'hindsight' &&
                new Date(a.fired_at) < pullTime && 
                new Date(a.fired_at) >= oneHourBeforePull
             );
             
             if (wasAlerted) {
                // Ensure we don't spam the exact same card twice
                const alreadySent = recentAlerts.find(a => a.alert_type === 'hindsight' && a.pack_id === pull.collectible_id);
                
                if (!alreadySent) {
                   const packName = packs.find(p => p.id === pull.pack_slug)?.name || pull.pack_slug;
                   
                   // Round the minutes up to at least 1 so it never says "0 minutes ago"
                   const minsAgo = Math.max(1, Math.floor((pullTime - new Date(wasAlerted.fired_at)) / 60000));
                   
                   const freeMsg = `🤯 *MASSIVE PULL DETECTED* 🤯\n\nSomeone just pulled a *$${pull.fmv_usd}* card from *${packName}*!\n\nWe alerted Pro users to buy this pack ${minsAgo} minutes before this hit. If you were Pro, this could have been yours.\n\n⚡️ [Don't miss the next one. Upgrade to PRO.](https://packpulse.app/?upgrade=1)`;
                   const proMsg = `🤯 *MASSIVE PULL DETECTED* 🤯\n\nSomeone just pulled a *$${pull.fmv_usd}* card from *${packName}*!\n\nWe alerted you to buy this pack ${minsAgo} minutes before this hit. Did you snipe it? 👀\n\n🖥 [Check the Market](https://packpulse.app)`;

                   // Send targeted message to Free Users
                   for (const user of freeUsers) {
                      fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
                         method: 'POST',
                         headers: { 'Content-Type': 'application/json' },
                         body: JSON.stringify({ chat_id: user.telegram_chat_id, text: freeMsg, parse_mode: 'Markdown', disable_web_page_preview: true })
                      }).catch(e => console.error(e));
                   }

                   // Send targeted message to Pro Users
                   for (const user of proUsers) {
                      fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
                         method: 'POST',
                         headers: { 'Content-Type': 'application/json' },
                         body: JSON.stringify({ chat_id: user.telegram_chat_id, text: proMsg, parse_mode: 'Markdown', disable_web_page_preview: true })
                      }).catch(e => console.error(e));
                   }

                   hindsightLogs.push({
                      pack_id: pull.collectible_id, // Store collectible ID so we never send this exact card again
                      endpoint: 'telegram_bot',
                      ev_ratio: pull.fmv_usd,
                      alert_type: 'hindsight',
                      fired_at: new Date().toISOString()
                   });
                }
             }
          }
       }
       if (hindsightLogs.length > 0) logsToInsert.push(...hindsightLogs);
    }

    // SAVE ALERT LOGS TO DATABASE
    if (logsToInsert.length > 0) {
      await fetch(`${SB}/rest/v1/alert_logs`, {
        method: 'POST',
        headers: { ...dbH, 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
        body: JSON.stringify(logsToInsert)
      }).catch(e => console.error("Supabase alert log error:", e));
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
