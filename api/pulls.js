// api/pulls.js v4 — uses EV history DB for accurate averages
const H={'User-Agent':'Mozilla/5.0','Accept':'application/json','Origin':'https://courtyard.io','Referer':'https://courtyard.io/'};
const SUPABASE_URL='https://mhsbszeeepiqfypyejys.supabase.co';
const ANON='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1oc2JzemVlZXBpcWZ5cHllanlzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM3NDAzNjYsImV4cCI6MjA4OTMxNjM2Nn0.pBaT3-76zgpREXUIiFso6HyHRdjhcQ1joT9TqLJkaJo';
const BB=0.9*0.94;
function price(id){if(id.includes('basic'))return 10;if(id.includes('starter'))return 25;if(id.includes('pro'))return 50;if(id.includes('ultra'))return 75;if(id.includes('master'))return 100;if(id.includes('platinum'))return 200;if(id.includes('diamond'))return 500;if(id.includes('legend'))return 500;if(id.includes('lucky'))return 50;if(id.includes('premier'))return 500;if(id.includes('comic-pro'))return 100;if(id.includes('bronze'))return 50;if(id.includes('silver'))return 100;if(id.includes('modern'))return 50;return 50;}
function slug(a){const img=a.reveal_state?.sealed_pack_image??'';const m=img.match(/vending-machine\/([^\/]+)\/resources/);return m?.[1]??null;}
function cat(id){if(id.startsWith('pkmn'))return'pkmn';if(id.startsWith('basketball'))return'basketball';if(id.startsWith('baseball'))return'baseball';if(id.startsWith('football'))return'football';if(id.startsWith('soccer'))return'soccer';if(id.startsWith('sports'))return'sports';if(id.startsWith('onepiece'))return'onepiece';if(id.startsWith('wildcard'))return'wildcard';if(id.includes('mtg')||id.includes('magic')||id.includes('modern')||id.includes('comic')||id.includes('bronze')||id.includes('silver')||id.includes('age'))return'magic_the_gathering';if(id.includes('watch'))return'watches';if(id.includes('lucky'))return'lucky';return'sports';}
const CT={pkmn:'Pokémon',basketball:'Basketball',baseball:'Baseball',football:'Football',soccer:'Soccer',sports:'Sports',onepiece:'One Piece',wildcard:'Wildcard',magic_the_gathering:'Magic The Gathering',watches:'Watches',lucky:'Lucky'};
const CC={pkmn:'#FFD700',basketball:'#FF6B35',baseball:'#4ECDC4',football:'#45B7D1',soccer:'#96CEB4',sports:'#FECA57',onepiece:'#FF6B6B',wildcard:'#A29BFE',magic_the_gathering:'#6C5CE7',watches:'#74B9FF',lucky:'#00CEC9'};
const CO={pkmn:0,basketball:1,baseball:2,football:3,soccer:4,sports:5,onepiece:6,wildcard:7,magic_the_gathering:8,watches:9,lucky:10};
function signal(ev,bb,n,dep,rest){
  if(rest&&bb>=1.0)return{action:'🔥 FRESH RESTOCK — BUY',reason:`Pool just restocked. Buyback EV ${bb.toFixed(2)}x. Best window to pull.`,score:7};
  if(dep&&bb<1.0)return{action:'⚠️ DEPLETING — WAIT',reason:`EV falling fast. High-value cards being pulled. Wait for restock.`,score:1};
  if(bb>=1.35)return{action:'🔥 STRONG BUY',reason:`Buyback EV ${bb.toFixed(2)}x — profit ${((bb-1)*100).toFixed(0)}% after all fees on average.`,score:6};
  if(bb>=1.10)return{action:'✅ BUY',reason:`Buyback EV ${bb.toFixed(2)}x — math is in your favour after Courtyard fees.`,score:5};
  if(bb>=0.95)return{action:'⚡ MAYBE',reason:`Near break-even ${bb.toFixed(2)}x. Only pull if you want it anyway.`,score:4};
  if(ev>=1.0&&bb<0.95)return{action:'🕐 WAIT',reason:`FMV EV ${ev.toFixed(2)}x ok but after fees only ${bb.toFixed(2)}x. Wait.`,score:3};
  return{action:'🚫 SKIP',reason:`EV ${ev.toFixed(2)}x below break-even. Buyback ${bb.toFixed(2)}x.`,score:2};
}
export default async function handler(req,res){
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Cache-Control','s-maxage=25,stale-while-revalidate=5');
  try{
    const dbH={'apikey':ANON,'Authorization':`Bearer ${ANON}`};
    const twoHoursAgo=new Date(Date.now()-2*3600*1000).toISOString();
    const [vmR,pullR,histR]=await Promise.all([
      fetch('https://api.courtyard.io/vending-machines',{headers:H}),
      fetch('https://api.courtyard.io/index/query/recent-pulls?limit=500',{headers:H}),
      fetch(`${SUPABASE_URL}/rest/v1/ev_history?select=pack_id,ev_ratio,buyback_ev,pull_count,recorded_at&recorded_at=gte.${twoHoursAgo}&order=recorded_at.desc&limit=3000`,{headers:dbH}),
    ]);
    const vms=(vmR.ok?await vmR.json():{vendingMachines:[]}).vendingMachines??[];
    const assets=(pullR.ok?await pullR.json():{assets:[]}).assets??[];
    const hist=histR.ok?await histR.json():[];

    // Pack config
    const cfg={};
    for(const vm of vms){if(vm.id)cfg[vm.id]={name:vm.title??vm.name??vm.id,price:price(vm.id)};}

    // Aggregate EV history — the key accuracy improvement
    const now=Date.now();
    const byPack={};
    for(const r of hist){
      if(!byPack[r.pack_id])byPack[r.pack_id]=[];
      byPack[r.pack_id].push({ev:parseFloat(r.ev_ratio),bb:parseFloat(r.buyback_ev),n:r.pull_count??0,age:(now-new Date(r.recorded_at).getTime())/60000});
    }
    const stable={};
    for(const[id,rows] of Object.entries(byPack)){
      let tw=0,sev=0,sbb=0,maxN=0;
      for(const r of rows){const w=Math.exp(-r.age/60)*(Math.log(1+r.n)+0.5);sev+=r.ev*w;sbb+=r.bb*w;tw+=w;maxN=Math.max(maxN,r.n);}
      stable[id]={ev:tw>0?sev/tw:0,bb:tw>0?sbb/tw:0,samples:rows.length,pulls:maxN};
    }
    // Trend detection
    const trend={};
    for(const[id,rows] of Object.entries(byPack)){
      const r30=rows.filter(r=>r.age<30).map(r=>r.ev);
      const r60=rows.filter(r=>r.age>=30&&r.age<60).map(r=>r.ev);
      if(!r30.length||!r60.length)continue;
      const a=r30.reduce((a,b)=>a+b,0)/r30.length;
      const b=r60.reduce((a,b)=>a+b,0)/r60.length;
      trend[id]={depleting:(a-b)<-0.05,restocked:(a-b)>0.10};
    }

    // Live pulls by pack for feed + winrate
    const live={};
    for(const a of assets){const s=slug(a);if(s){if(!live[s])live[s]=[];live[s].push(a);}}

    // Build packs
    const packs=[];
    for(const[id,c] of Object.entries(cfg)){
      const s=stable[id],t=trend[id],lp=live[id]??[];
      let ev=0,bb=0,n=0,hasData=false;
      if(s&&s.ev>0){ev=s.ev;bb=s.bb;n=s.pulls;hasData=s.samples>=2;}
      else if(lp.length){const avg=lp.reduce((a,p)=>a+Number(p.fmv_estimate_usd??0),0)/lp.length;ev=avg/c.price;bb=ev*BB;n=lp.length;hasData=true;}
      const dep=t?.depleting??false,rest=t?.restocked??false;
      const samples=s?.samples??0;
      const conf=samples>=40?'high':samples>=10?'medium':samples>0?'low':'none';
      const sig=signal(ev,bb,n,dep,rest);
      const c2=cat(id);
      packs.push({id,name:c.name,category:c2,categoryTitle:CT[c2]??c2,categoryColor:CC[c2]??'#888',categoryOrder:CO[c2]??99,price:c.price,evRatio:ev,buybackEv:bb,calEv:ev*c.price,winRate:lp.length>0?lp.filter(p=>Number(p.fmv_estimate_usd??0)>c.price).length/lp.length:0.5,pullCount:n,hasData,depleting:dep,isRestocked:rest,oddsConfidence:conf,histSamples:samples,signal:sig,trend:(byPack[id]??[]).slice(0,8).map((r,i)=>({v:r.ev,t:i})).reverse()});
    }
    packs.sort((a,b)=>(b.signal.score-a.signal.score)||(b.evRatio-a.evRatio));

    const feed=assets.slice(0,50).map(a=>{const s=slug(a)??'';const c=cfg[s]??{};return{id:a.collectible_id??Math.random().toString(36).slice(2),buyer:a.owner?.username??'anon',packId:s,packName:c.name??s,packPrice:c.price??50,fmv:Number(a.fmv_estimate_usd??0),title:a.title??'',image:a.cropped_image??a.image??'',grade:a.attributes?.find(x=>x.name==='Grade')?.value??'',txTime:a.tx_time??''};}).filter(p=>p.fmv>0);

    const valid=packs.filter(p=>p.hasData);
    return res.status(200).json({packs,recentPulls:feed,totalPacks:packs.length,posEV:valid.filter(p=>p.evRatio>=1).length,avgEV:valid.length?valid.reduce((a,p)=>a+p.evRatio,0)/valid.length:0,bestPack:packs[0]??null,totalPulls:assets.length,isLive:assets.length>0,dataVersion:'v4-history'});
  }catch(e){return res.status(500).json({error:e.message});}
}
