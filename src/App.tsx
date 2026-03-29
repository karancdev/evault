import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ClerkProvider, useUser, useClerk, SignInButton, UserButton } from "@clerk/clerk-react";
import { useCourtyardData } from "./hooks/use-courtyard-data";
import { Pack, PullRecord } from "./data/packs";
import LandingPage from "./LandingPage";

const CLERK_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string;

const queryClient = new QueryClient();

const VAPID_PUBLIC_KEY = "BHKMKBK0jPmrj4TNW-LP7e9Y4LCPkeHpzJ_nNJEB4marLnzRdTJWKGlwnciZW_bFerWl35oEcopeh8YuD4Hofd0";

const CAT_COLOR: Record<string,string> = {
  Pokémon:"#ffd166",Baseball:"#4f8fff",Basketball:"#ff7f3f",
  Hockey:"#a0d8ef",Football:"#7fba00",Soccer:"#00e5ff",
  Sports:"#9f7aea",Magic:"#e040fb",Comics:"#ff5252",Watch:"#b0bec5",
};

const $f=(n:number|undefined)=>`$${(isNaN(+(n??0))?0:+(n??0)).toFixed(2)}`;
const $x=(n:number|undefined)=>`${(isNaN(+(n??0))?0:+(n??0)).toFixed(3)}x`;
const $p=(n:number|undefined)=>`${(isNaN(+(n??0))?0:+(n??0)*100).toFixed(1)}%`;
const safeN=(n:number|undefined):number=>isNaN(+(n??0))?0:+(n??0);
const packImg=(id:string)=>`https://api.courtyard.io/configs/vending-machine/${id}/resources/sealed_pack.png`;
function ago(ts:string){const s=Math.floor((Date.now()-new Date(ts).getTime())/1000);return s<60?`${s}s`:s<3600?`${Math.floor(s/60)}m`:`${Math.floor(s/3600)}h`;}

function sig(ev:number){
  if(ev>=1.3)return{label:"GREAT VALUE",c:"#00ff88",bg:"rgba(0,255,135,.12)",bd:"rgba(0,255,135,.28)"};
  if(ev>=1.0)return{label:"GOOD VALUE", c:"#4f8fff",bg:"rgba(79,143,255,.12)",bd:"rgba(79,143,255,.28)"};
  if(ev>=0.9)return{label:"FAIR VALUE", c:"#ffd166",bg:"rgba(255,209,102,.12)",bd:"rgba(255,209,102,.28)"};
  return          {label:"BELOW EV",   c:"#ff3860",bg:"rgba(255,56,96,.12)", bd:"rgba(255,56,96,.28)"};
}

// 🎯 ACCURATE TIER ENGINE
function getTier(fmv: number, packPrice: number) {
  const ratio = fmv / packPrice;
  if (ratio >= 10.0) return { label: 'CHASE', c: '#ffd166', bg: 'rgba(255,209,102,.1)' };
  if (ratio >= 3.0) return { label: 'EPIC', c: '#e040fb', bg: 'rgba(224,64,251,.1)' };
  if (ratio >= 1.5) return { label: 'RARE', c: '#4f8fff', bg: 'rgba(79,143,255,.1)' };
  if (ratio >= 1.0) return { label: 'UNCOMMON', c: '#00ff88', bg: 'rgba(0,255,136,.1)' };
  return { label: 'COMMON', c: '#8898aa', bg: 'rgba(136,152,170,.1)' };
}

// UPGRADED DECISION ENGINE
function dec(pack:any){
  const bb=pack.buybackEv, ev=pack.evRatio, dep=pack.depleting, rest=pack.isRestocked;
  const pullCount = pack.pullCount ?? pack.totalPulls ?? 0;

  if (pullCount < 5) {
    return {
      action: "⏳ GATHERING DATA",
      c: "#4f8fff",
      bg: "rgba(79,143,255,.1)",
      reason: `Courtyard claims an EV of ${ev.toFixed(2)}x, but we need real pulls to verify. Do not buy blindly.`
    };
  }

  if(rest && bb>=1.0) return{action:"🔥 FRESH RESTOCK",c:"#00ff88",bg:"rgba(0,255,135,.1)",reason:`Chase cards just added. Buyback EV ${(bb*100).toFixed(0)}%. Best window to pull.`};
  if(dep) return{action:"⚠️ DEPLETING — WAIT",c:"#ff6432",bg:"rgba(255,100,50,.1)",reason:`Top cards are gone. Do not pull into a depleted pool.`};
  if(bb>=1.35)return{action:"🔥 STRONG BUY",c:"#00ff88",bg:"rgba(0,255,135,.1)",reason:`Buyback EV ${bb.toFixed(2)}x — profit ${((bb-1)*100).toFixed(0)}% after all fees`};
  if(bb>=1.1)return{action:"✅ BUY",c:"#00ff88",bg:"rgba(0,255,135,.08)",reason:`Real cash expected to exceed pack price after all fees`};
  if(bb>=0.95)return{action:"⚡ CONSIDER",c:"#ffd166",bg:"rgba(255,209,102,.08)",reason:`Calibrated EV positive but buyback is near breakeven — expect variance`};
  if(ev>=1.0)return{action:"🕐 WAIT",c:"#a0a8c0",bg:"rgba(160,168,192,.06)",reason:`Calibrated EV positive but buyback is negative. Wait for restock.`};
  return          {action:"❌ SKIP",c:"#ff3860",bg:"rgba(255,56,96,.07)",reason:`Negative expected value. Buyback and EV below 1x.`};
}

function evc(ev:number){return ev>=1.3?"#00ff88":ev>=1.0?"#4fd8a0":ev>=0.9?"#ffd166":"#ff3860";}

function urlBase64ToUint8Array(b64:string){
  const b=b64.replace(/-/g,"+").replace(/_/g,"/");
  const raw=atob(b.padEnd(b.length+(4-b.length%4)%4,"="));
  return Uint8Array.from([...raw].map(c=>c.charCodeAt(0)));
}

// ─── UPGRADED SCARCITY MODAL ────────────────────────────────────────────────────────────
function UpgradeModal({onClose}:{onClose:()=>void}){
  const {user} = useUser();
  const [stats,setStats]   = useState<any>(null);
  const [loading,setLoading] = useState(false);
  const M={fontFamily:"'Space Mono',monospace"} as React.CSSProperties;

  useEffect(()=>{
    fetch("/api/founding-stats").then(r=>r.json()).then(setStats).catch(()=>{});
  },[]);

  const handleUpgrade = async () => {
    if(!user) return;
    setLoading(true);
    try {
      const res = await fetch("/api/checkout",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({clerkUserId:user.id,email:user.primaryEmailAddress?.emailAddress}),
      });
      const {url}=await res.json();
      if(url) window.location.href=url;
    } catch(e){console.error(e);}
    finally{setLoading(false);}
  };

  const price     = stats?.currentPrice ?? 29;
  const remaining = stats?.foundingRemaining ?? 21; // Creates urgency
  const filled    = Math.max(0, 100 - remaining);
  const pct       = Math.round((filled/100)*100);

  return (
    <div onClick={onClose} style={{position:"fixed",inset:0,background:"rgba(0,0,0,.85)",zIndex:200,display:"flex",alignItems:"center",justifyContent:"center",padding:"12px"}}>
      <div onClick={e=>e.stopPropagation()} style={{background:"#0a0e16",border:"1px solid #1a2f45",borderRadius:16,width:"100%",maxWidth:440,overflow:"hidden",position:"relative"}}>

        {/* Header */}
        <div style={{padding:"20px 24px", borderBottom:"1px solid #1a2f45", display:"flex", justifyContent:"space-between", alignItems:"center"}}>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <span style={{width:8,height:8,borderRadius:"50%",background:"#00ff88",display:"inline-block",boxShadow:"0 0 10px #00ff88"}}/>
            <span style={{fontSize:12,color:"#00ff88",fontWeight:800,...M,letterSpacing:1}}>PACKPULSE PRO</span>
          </div>
          <button onClick={onClose} style={{all:"unset" as any,cursor:"pointer",color:"rgba(255,255,255,.4)",fontSize:20,lineHeight:1}}>✕</button>
        </div>

        {/* Pricing Section */}
        <div style={{padding:"24px", background:"linear-gradient(180deg, rgba(0,255,136,0.05) 0%, rgba(10,14,22,0) 100%)"}}>
          <div style={{display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:16}}>
            <div>
              <div style={{display:"flex", alignItems:"baseline", gap:4}}>
                <span style={{fontWeight:800,fontSize:42,color:"#fff",lineHeight:1,...M}}>${price}</span>
                <span style={{fontSize:14,color:"rgba(255,255,255,.4)",...M}}>/mo</span>
              </div>
              <div style={{fontSize:11, color:"#00ff88", fontWeight:700, marginTop:6, ...M, background:"rgba(0,255,136,.1)", display:"inline-block", padding:"3px 8px", borderRadius:4}}>
                ✓ EARLY ACCESS RATE LOCKED
              </div>
            </div>
            <div style={{textAlign:"right", background:"#111827", padding:"8px 12px", borderRadius:8, border:"1px solid rgba(255,255,255,.05)"}}>
              <div style={{fontSize:9, color:"rgba(255,255,255,.4)", ...M, marginBottom:4}}>NEXT PRICE TIER</div>
              <div style={{fontSize:16, color:"#ff3860", fontWeight:700, textDecoration:"line-through", ...M}}>$49/mo</div>
            </div>
          </div>

          {/* Scarcity Bar */}
          <div style={{marginBottom:8}}>
            <div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginBottom:6,...M}}>
              <span style={{color:"rgba(255,255,255,.6)"}}><strong style={{color:"#fff"}}>{filled}/100</strong> Early Access Spots Claimed</span>
              <span style={{color:"#ffd166",fontWeight:700}}>Only {remaining} left</span>
            </div>
            <div style={{height:6,background:"#1a2f45",borderRadius:3,overflow:"hidden"}}>
              <div style={{height:"100%",width:`${pct}%`,background:"#00ff88",borderRadius:3}}/>
            </div>
          </div>
        </div>

        {/* Features */}
        <div style={{padding:"0 24px 24px"}}>
          <div style={{fontSize:10,color:"rgba(255,255,255,.4)",letterSpacing:1.5,...M,marginBottom:12}}>EVERYTHING YOU GET</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
            {[
              {icon:"🎯",name:"Buyback EV",desc:"Real cash after fees"},
              {icon:"⚡",name:"Decision Engine",desc:"BUY/WAIT/SKIP signals"},
              {icon:"📈",name:"Live Charts",desc:"Track market shifts"},
              {icon:"🔔",name:"Push Alerts",desc:"Get notified instantly"},
              {icon:"💰",name:"Budget Advisor",desc:"Maximize your budget"},
              {icon:"📊",name:"Deep History",desc:"See past winning pulls"},
            ].map((f,i)=>(
              <div key={i} style={{display:"flex",gap:8,alignItems:"flex-start"}}>
                <span style={{fontSize:16,flexShrink:0}}>{f.icon}</span>
                <div style={{minWidth:0}}>
                  <div style={{fontWeight:700,fontSize:11,color:"#fff",marginBottom:2}}>{f.name}</div>
                  <div style={{fontSize:10,color:"rgba(255,255,255,.4)",lineHeight:1.3}}>{f.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* CTA */}
        <div style={{padding:"20px 24px", borderTop:"1px solid #1a2f45", background:"#060608"}}>
          {user?(
            <button onClick={handleUpgrade} disabled={loading}
              style={{width:"100%",padding:"14px",background:loading?"#1a2f45":"#00ff88",color:loading?"#fff":"#000",border:"none",borderRadius:8,fontWeight:800,fontSize:14,cursor:loading?"not-allowed":"pointer",...M}}>
              {loading?"Redirecting to checkout...":`Claim Your $${price}/mo Spot →`}
            </button>
          ):(
            <SignInButton mode="modal" forceRedirectUrl="/?upgrade=1">
              <button style={{width:"100%",padding:"14px",background:"#00ff88",color:"#000",border:"none",borderRadius:8,fontWeight:800,fontSize:14,cursor:"pointer",...M}}>
                Sign In to Upgrade →
              </button>
            </SignInButton>
          )}
          <div style={{display:"flex",justifyContent:"center",gap:16,fontSize:10,color:"rgba(255,255,255,.3)",...M, marginTop:12}}>
            <span>✓ Cancel anytime</span>
            <span>✓ Secure via Stripe</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Pro Gate — wraps any pro-only feature ────────────────────────────────────
function ProGate({children, onUpgrade}:{children:React.ReactNode; onUpgrade:()=>void}){
  const {user,isLoaded} = useUser();
  if(!isLoaded) return null;
  const isPro = user?.publicMetadata?.plan && user.publicMetadata.plan !== 'free';
  if(isPro) return <>{children}</>;
  return(
    <div onClick={onUpgrade} style={{cursor:"pointer",position:"relative",filter:"blur(2px)",pointerEvents:"none",userSelect:"none" as const}}>
      {children}
      <div style={{position:"absolute",inset:0,background:"rgba(6,13,24,.7)",display:"flex",alignItems:"center",justifyContent:"center",borderRadius:8,pointerEvents:"all"}}>
        <span style={{fontSize:10,color:"#00ff88",fontWeight:700,fontFamily:"'Space Mono',monospace"}}>🔒 PRO</span>
      </div>
    </div>
  );
}

// ─── EV History hook ─────────────────────────────────────────────────────────
type HistPoint = {t:string;ev:number;buyback:number};
type HistData  = Record<string,HistPoint[]>;

function useEvHistory(){
  const [data,setData]=useState<HistData>({});
  useEffect(()=>{
    const load=async()=>{
      try{
        const r=await fetch("/api/ev-history?hours=24");
        if(r.ok){const j=await r.json();setData(j.data||{});}
      }catch{}
    };
    load();
    const t=setInterval(load,120_000);
    return()=>clearInterval(t);
  },[]);
  return data;
}

// 📈 TRADINGVIEW-STYLE EV CHART (V3 - THE ZIGZAG UPDATE)
function EVChart({pack, histData, w=800, h=150, tf="1h"}:{pack:any; histData:HistData; w?:number; h?:number; tf?:string}){
  const color=evc(pack.evRatio);
  let hist=histData[pack.id] || [];

  if (hist.length > 0 && tf !== "All") {
      const now = new Date().getTime();
      let ms = 60 * 60 * 1000;
      if (tf === "5m") ms = 5 * 60 * 1000;
      if (tf === "15m") ms = 15 * 60 * 1000;
      if (tf === "1h") ms = 60 * 60 * 1000;
      if (tf === "4h") ms = 4 * 60 * 60 * 1000;
      if (tf === "1D") ms = 24 * 60 * 60 * 1000;
      
      let filtered = hist.filter(p => now - new Date(p.t).getTime() <= ms);
      if (filtered.length < 2 && hist.length > 0) {
          const last = hist[hist.length - 1];
          filtered = [
              { t: new Date(now - ms).toISOString(), ev: last.ev, buyback: last.buyback },
              { t: new Date(now).toISOString(), ev: last.ev, buyback: last.buyback }
          ];
      }
      hist = filtered;
  }

  if(!hist||hist.length<2) return (
    <div style={{height: h, display:'flex', alignItems:'center', justifyContent:'center', color:'rgba(255,255,255,0.05)', fontFamily:'monospace', fontSize:10}}>
       [ WAITING FOR MARKET MOVEMENT... ]
    </div>
  );

  const pts=hist.map(p=>p.ev);
  const rawMn=Math.min(...pts), rawMx=Math.max(...pts);
  
  // THE ZIGZAG SECRET: Tight padding (only 1% overhead) forces the chart to zoom in!
  const mn=rawMn === rawMx ? rawMn * 0.99 : rawMn - (rawMx - rawMn) * 0.1;
  const mx=rawMn === rawMx ? rawMx * 1.01 : rawMx + (rawMx - rawMn) * 0.1;
  const rng=mx-mn||0.01;
  
  const labelW = 45; 
  const chartW = w - labelW; 
  const tx=(i:number)=>i/(pts.length-1)*chartW;
  const ty=(v:number)=>h-(v-mn)/rng*h;
  const path=pts.map((v,i)=>`${i===0?"M":"L"}${tx(i).toFixed(1)},${ty(v).toFixed(1)}`).join(" ");
  const by=ty(1.0);

  return(
    <div style={{position:'relative', background:'#060608', padding:'10px 0'}}>
      <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{display:"block", overflow:"visible"}}>
        <defs>
          <linearGradient id={`cg-${pack.id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity=".1"/>
            <stop offset="100%" stopColor={color} stopOpacity="0"/>
          </linearGradient>
        </defs>
        
        {/* Grid Lines */}
        {[0, 0.25, 0.5, 0.75, 1].map(p => (
          <line key={p} x1="0" y1={h*p} x2={chartW} y2={h*p} stroke="rgba(255,255,255,.03)" strokeWidth="1"/>
        ))}
        
        {/* Right Side Price Labels */}
        <text x={w-2} y={10} fontSize="9" fill="rgba(255,255,255,.3)" fontFamily="Space Mono" textAnchor="end">{mx.toFixed(3)}</text>
        <text x={w-2} y={h-5} fontSize="9" fill="rgba(255,255,255,.3)" fontFamily="Space Mono" textAnchor="end">{mn.toFixed(3)}</text>

        {/* Break-even line */}
        {by>0 && by<h && (
          <line x1="0" y1={by} x2={chartW} y2={by} stroke="#ff3860" strokeWidth="1" strokeDasharray="3,3" opacity="0.4"/>
        )}
        
        <path d={path+` L${chartW},${h} L0,${h} Z`} fill={`url(#cg-${pack.id})`}/>
        <path d={path} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round"/>
        
        {/* Live Head */}
        <circle cx={tx(pts.length-1)} cy={ty(pts[pts.length-1])} r="3" fill={color}/>
        <circle cx={tx(pts.length-1)} cy={ty(pts[pts.length-1])} r="6" fill={color} opacity="0.3">
          <animate attributeName="r" values="3;8;3" dur="2s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="0.4;0;0.4" dur="2s" repeatCount="indefinite" />
        </circle>
      </svg>
    </div>
  );
}

  const pts=hist.map(p=>p.ev);
  // Add a tiny bit of padding to min/max so flat lines stay in the middle
  const rawMn=Math.min(...pts), rawMx=Math.max(...pts);
  const mn=rawMn === rawMx ? rawMn * 0.98 : rawMn;
  const mx=rawMn === rawMx ? rawMx * 1.02 : rawMx;
  const rng=mx-mn||0.1;
  
  // Leave room on the right for labels (pad 45px)
  const chartW = w - 45; 
  const tx=(i:number)=>i/(pts.length-1)*chartW;
  const ty=(v:number)=>h-(v-mn)/rng*h;
  const path=pts.map((v,i)=>`${i===0?"M":"L"}${tx(i).toFixed(1)},${ty(v).toFixed(1)}`).join(" ");
  const by=ty(1.0);

  const firstT=new Date(hist[0].t);
  const lastT=new Date(hist[hist.length-1].t);
  const fmt=(d:Date)=>d.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});

  return(<svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{display:"block",overflow:"visible", width:"100%", height:`${h}px`}}>
    <defs>
      <linearGradient id={`cg-${pack.id}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={color} stopOpacity=".2"/>
        <stop offset="100%" stopColor={color} stopOpacity=".01"/>
      </linearGradient>
    </defs>
    
    {/* Y-Axis Grid Lines */}
    <line x1="0" y1={h*0.25} x2={chartW} y2={h*0.25} stroke="rgba(255,255,255,.03)" strokeWidth="1"/>
    <line x1="0" y1={h*0.5} x2={chartW} y2={h*0.5} stroke="rgba(255,255,255,.03)" strokeWidth="1"/>
    <line x1="0" y1={h*0.75} x2={chartW} y2={h*0.75} stroke="rgba(255,255,255,.03)" strokeWidth="1"/>
    
    {/* Break-even Line */}
    {by>4&&by<h-4&&<line x1="0" y1={by} x2={chartW} y2={by} stroke="rgba(255,56,96,.3)" strokeWidth="1" strokeDasharray="4,4"/>}
    
    {/* The Chart Path */}
    <path d={path+` L${chartW},${h} L0,${h} Z`} fill={`url(#cg-${pack.id})`}/>
    <path d={path} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round"/>
    
    {/* Live Pulsing Dot */}
    <circle cx={tx(pts.length-1)} cy={ty(pts[pts.length-1])} r="3" fill={color}/>
    <circle cx={tx(pts.length-1)} cy={ty(pts[pts.length-1])} r="8" fill={color} opacity="0.2">
      <animate attributeName="r" values="3; 12; 3" dur="2s" repeatCount="indefinite" />
      <animate attributeName="opacity" values="0.5; 0; 0.5" dur="2s" repeatCount="indefinite" />
    </circle>

    {/* Y-Axis Labels (Right Side) */}
    <text x={w-2} y={10} fontSize="9" fill="rgba(255,255,255,.3)" fontFamily="monospace" textAnchor="end">{mx.toFixed(3)}x</text>
    <text x={w-2} y={h/2 + 3} fontSize="9" fill="rgba(255,255,255,.2)" fontFamily="monospace" textAnchor="end">{((mx+mn)/2).toFixed(3)}x</text>
    <text x={w-2} y={h-2} fontSize="9" fill="rgba(255,255,255,.3)" fontFamily="monospace" textAnchor="end">{mn.toFixed(3)}x</text>
    {by>10&&by<h-10&&<text x={w-2} y={by-4} fontSize="9" fill="#ff3860" fontFamily="monospace" textAnchor="end">1.000x</text>}
    
    {/* X-Axis Labels (Bottom) */}
    <text x="0" y={h-4} fontSize="9" fill="rgba(255,255,255,.2)" fontFamily="monospace" dy="-1">{fmt(firstT)}</text>
    <text x={chartW-5} y={h-4} fontSize="9" fill="rgba(255,255,255,.2)" fontFamily="monospace" textAnchor="end">{fmt(lastT)}</text>
  </svg>);
}

// ─── CSS ─────────────────────────────────────────────────────────────────────
const CSS=`
@import url('https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=Syne:wght@700;800&family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500;9..40,700&display=swap');
*{box-sizing:border-box;margin:0;padding:0}
body{background:#060608!important;color:#e8edf5;font-family:'DM Sans',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
::-webkit-scrollbar{width:3px;height:3px}::-webkit-scrollbar-thumb{background:#1a2a3a;border-radius:2px}

.ld{display:inline-block;width:6px;height:6px;border-radius:50%;background:#00ff88;animation:lp 2s infinite}
@keyframes lp{0%,100%{opacity:1}50%{opacity:.25}}

.ticker-wrap{background:#0a0e16;border-bottom:1px solid rgba(255,255,255,.06);height:32px;display:flex;align-items:center;overflow:hidden;flex-shrink:0}
.ticker-lbl{padding:0 14px;font-size:9px;font-weight:700;color:#00ff88;letter-spacing:2px;font-family:'Space Mono',monospace;border-right:1px solid rgba(255,255,255,.06);height:100%;display:flex;align-items:center;gap:6px;flex-shrink:0;white-space:nowrap}
.ticker-track{display:flex;white-space:nowrap;animation:tick 60s linear infinite}
.ticker-item{display:inline-flex;align-items:center;gap:8px;padding:0 18px;font-size:10px;border-right:1px solid rgba(255,255,255,.04);height:32px;font-family:'Space Mono',monospace;flex-shrink:0}
@keyframes tick{0%{transform:translateX(0)}100%{transform:translateX(-50%)}}

.nav{height:48px;display:flex;align-items:center;padding:0 16px;gap:10px;border-bottom:1px solid rgba(255,255,255,.06);background:#0a0e16;flex-shrink:0}
.hstat{padding:4px 12px;border:1px solid rgba(255,255,255,.07);border-radius:6px;text-align:center;flex-shrink:0;background:rgba(255,255,255,.02)}
.hstat-l{font-size:7px;color:rgba(255,255,255,.3);letter-spacing:1.5px;font-family:'Space Mono',monospace;text-transform:uppercase}
.hstat-v{font-weight:700;font-size:14px;line-height:1.3;font-family:'Syne',sans-serif}

.sb-btn{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:8px;padding:8px 14px;font-size:11px;font-weight:500;border-left:2px solid transparent;cursor:pointer;color:rgba(255,255,255,.35);width:100%;transition:all .15s;overflow:hidden;letter-spacing:.01em}
.sb-btn:hover{color:rgba(255,255,255,.75);background:rgba(255,255,255,.03)}
.sb-btn.on{color:#e8edf5;border-left-color:#00ff88;background:rgba(0,255,136,.04)}

.cat-tab{padding:5px 13px;border-radius:20px;font-size:10px;font-weight:600;cursor:pointer;border:1px solid rgba(255,255,255,.08);background:transparent;color:rgba(255,255,255,.35);font-family:'Space Mono',monospace;transition:all .15s;white-space:nowrap;letter-spacing:.02em}
.cat-tab:hover{color:rgba(255,255,255,.7);border-color:rgba(255,255,255,.15)}
.cat-tab.on{background:rgba(0,255,136,.1);border-color:rgba(0,255,136,.35);color:#00ff88}

.tb{background:transparent;border:1px solid rgba(255,255,255,.08);border-radius:5px;padding:4px 10px;font-size:9px;color:rgba(255,255,255,.35);cursor:pointer;font-family:'Space Mono',monospace;transition:all .15s;font-weight:700;letter-spacing:.05em}
.tb:hover{color:rgba(255,255,255,.7);border-color:rgba(255,255,255,.18)}
.tb.on{color:#00ff88;border-color:rgba(0,255,136,.35);background:rgba(0,255,136,.07)}

.tf-btn{background:transparent;border:1px solid rgba(255,255,255,.05);color:rgba(255,255,255,.3);padding:4px 8px;font-size:10px;border-radius:4px;cursor:pointer;font-family:'Space Mono',monospace;transition:all .15s;}
.tf-btn:hover{color:rgba(255,255,255,.8);background:rgba(255,255,255,.05)}
.tf-btn.on{color:#00ff88;background:rgba(0,255,136,.1);border-color:rgba(0,255,136,.2)}

.sig-badge{display:inline-block;padding:3px 9px;border-radius:5px;font-size:8px;font-weight:700;letter-spacing:.8px;border:1px solid;font-family:'Space Mono',monospace;white-space:nowrap;text-transform:uppercase}

.pack-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px;padding:12px}

.pcard{background:#0d1220;border:1px solid rgba(255,255,255,.07);border-radius:14px;cursor:pointer;transition:all .2s cubic-bezier(.4,0,.2,1);position:relative;overflow:hidden}
.pcard:hover{border-color:rgba(255,255,255,.15);transform:translateY(-2px);box-shadow:0 12px 40px rgba(0,0,0,.6)}
.pcard.sel{border-color:rgba(0,255,136,.4);box-shadow:0 0 0 1px rgba(0,255,136,.15),0 12px 40px rgba(0,0,0,.5)}
.pcard-top{padding:13px 13px 10px}
.pcard-bot{border-top:1px solid rgba(255,255,255,.05);padding:10px 13px;background:rgba(0,0,0,.2)}
.pcard-stripe{position:absolute;top:0;left:0;right:0;height:2px}

.bell{all:unset;cursor:pointer;width:28px;height:28px;border:1px solid rgba(255,255,255,.08);border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:13px;flex-shrink:0;transition:all .15s}
.bell:hover{border-color:rgba(255,255,255,.2);background:rgba(255,255,255,.04)}
.bell.on{border-color:rgba(255,209,102,.5);background:rgba(255,209,102,.08);animation:ap 2s infinite}
@keyframes ap{0%,100%{box-shadow:0 0 0 0 rgba(255,209,102,.3)}70%{box-shadow:0 0 0 5px rgba(255,209,102,0)}}

.feed-card{border:1px solid rgba(255,255,255,.07);border-radius:11px;padding:11px 13px;display:flex;gap:10px;align-items:flex-start;background:#0d1220;transition:background .15s}
.feed-card:hover{background:#111827}

.b-btn{padding:6px 16px;border:1px solid rgba(255,255,255,.08);border-radius:20px;font-size:11px;cursor:pointer;background:transparent;color:rgba(255,255,255,.4);font-family:'Space Mono',monospace;transition:all .15s;font-weight:700}
.b-btn:hover{border-color:rgba(255,255,255,.2);color:rgba(255,255,255,.75)}
.b-btn.on{border-color:rgba(0,255,136,.35);color:#00ff88;background:rgba(0,255,136,.07)}

.toast-wrap{position:fixed;bottom:20px;right:20px;z-index:999;display:flex;flex-direction:column;gap:8px;pointer-events:none}
.toast{background:#0d1220;border:1px solid rgba(0,255,136,.2);border-radius:10px;padding:12px 16px;pointer-events:all;max-width:300px;animation:toastin .25s ease;backdrop-filter:blur(8px)}
@keyframes toastin{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}

@keyframes fi{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.fi{animation:fi .2s ease both}
@keyframes si{from{opacity:0;transform:translateX(14px)}to{opacity:1;transform:none}}
.si{animation:si .2s ease both}

@media(max-width:768px){
  .nav{padding:0 10px;gap:6px;height:52px;overflow-x:auto}
  .hstat{display:none}
  .pack-grid{grid-template-columns:1fr 1fr;gap:8px;padding:8px}
  aside{width:0!important;min-width:0!important;overflow:hidden!important;border:none!important;display:none}
  .ticker-wrap{display:none}
}
@media(max-width:480px){
  .pack-grid{grid-template-columns:1fr;gap:8px}
  .pcard-top{padding:10px 10px 8px}
}
`;

function Toast({msg,type,onClose}:{msg:string;type:"ok"|"warn"|"err";onClose:()=>void}){
  useEffect(()=>{const t=setTimeout(onClose,2500);return()=>clearTimeout(t);},[onClose]);
  const colors={ok:"#00ff88",warn:"#ffd166",err:"#ff3860"};
  const icons={ok:"✅",warn:"⚠️",err:"❌"};
  return(
    <div className="toast" style={{borderColor:`${colors[type]}44`}}>
      <div style={{display:"flex",alignItems:"center",gap:10}}>
        <span style={{fontSize:16}}>{icons[type]}</span>
        <div style={{flex:1,fontSize:11,color:"#e8edf5",lineHeight:1.5}}>{msg}</div>
        <button onClick={onClose} style={{all:"unset" as any,cursor:"pointer",color:"rgba(255,255,255,.3)",fontSize:14,paddingLeft:8}}>✕</button>
      </div>
    </div>
  );
}

function AlertPanel({
  open, onClose, packs, alerts, onToggle, swStatus, onEnableNotifs, onDisableNotifs, isSubscribed
}:{
  open:boolean; onClose:()=>void; packs:Pack[]; alerts:Set<string>;
  onToggle:(id:string)=>void; swStatus:string;
  onEnableNotifs:()=>Promise<boolean>; onDisableNotifs:()=>void; isSubscribed:boolean;
}){
  const M={fontFamily:"'Space Mono',monospace"} as React.CSSProperties;

  return(
    <>
      <div style={{position:"fixed",top:80,right:0,bottom:0,width:360,background:"#0a0e16",borderLeft:"1px solid rgba(255,255,255,.07)",zIndex:100,display:"flex",flexDirection:"column",transform:open?"translateX(0)":"translateX(100%)",transition:"transform .25s cubic-bezier(.4,0,.2,1)",boxShadow:open?"-4px 0 20px rgba(0,0,0,.4)":"none"}}>
        <div style={{padding:"13px 16px",borderBottom:"1px solid rgba(255,255,255,.07)",display:"flex",alignItems:"center",gap:10,flexShrink:0}}>
          <div style={{flex:1}}>
            <div style={{fontWeight:800,fontSize:15,color:"#fff"}}>🔔 EV Alerts</div>
            <div style={{fontSize:9,color:"rgba(255,255,255,.3)",marginTop:2,...M}}>
              {isSubscribed?"Active — watching Courtyard every 60s":"Get notified when packs go +EV"}
            </div>
          </div>
          <button onClick={onClose} style={{all:"unset" as any,cursor:"pointer",color:"rgba(255,255,255,.3)",width:22,height:22,border:"1px solid rgba(255,255,255,.07)",borderRadius:4,display:"flex",alignItems:"center",justifyContent:"center",fontSize:11}}>✕</button>
        </div>

        <div style={{padding:"10px 14px",borderBottom:"1px solid rgba(255,255,255,.07)",flexShrink:0}}>
          {swStatus==="granted"&&isSubscribed?(
            <div style={{background:"rgba(0,255,135,.04)",border:"1px solid rgba(0,255,135,.18)",borderRadius:8,padding:"9px 12px",display:"flex",alignItems:"center",gap:9}}>
              <span className="ld" style={{width:6,height:6}}/>
              <div style={{flex:1}}>
                <div style={{fontWeight:700,fontSize:11,color:"#00ff88"}}>Notifications Active</div>
                <div style={{fontSize:9,color:"rgba(255,255,255,.3)",marginTop:1}}>Server checks Courtyard every 60s</div>
              </div>
              <button onClick={onDisableNotifs} style={{padding:"6px 10px", background:"rgba(255,56,96,.1)", border:"1px solid rgba(255,56,96,.3)", borderRadius:6, color:"#ff3860", fontSize:10, fontWeight:700, cursor:"pointer", ...M}}>
                Pause All
              </button>
            </div>
          ):swStatus==="denied"?(
            <div style={{background:"rgba(255,56,96,.05)",border:"1px solid rgba(255,56,96,.2)",borderRadius:8,padding:"10px 12px"}}>
              <div style={{fontWeight:700,fontSize:11,color:"#ff3860",marginBottom:6}}>⛔ Notifications Blocked by Chrome</div>
              <div style={{fontSize:9,color:"rgba(255,255,255,.3)",lineHeight:1.7,marginBottom:8}}>
                Chrome remembered a previous "Block" — you need to unblock it once manually. Do this:
              </div>
              {[
                {n:"1", t:'Click the 🔒 lock icon in the address bar (left of the URL)'},
                {n:"2", t:'Click "Site settings"'},
                {n:"3", t:'Find "Notifications" → change to "Allow"'},
                {n:"4", t:'Refresh this page — button will appear'},
              ].map(s=>(
                <div key={s.n} style={{display:"flex",gap:8,alignItems:"flex-start",marginBottom:5}}>
                  <span style={{width:16,height:16,borderRadius:"50%",background:"rgba(255,56,96,.15)",border:"1px solid rgba(255,56,96,.3)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:8,fontWeight:800,color:"#ff3860",flexShrink:0,...M}}>{s.n}</span>
                  <span style={{fontSize:9,color:"#e8edf5",lineHeight:1.5}}>{s.t}</span>
                </div>
              ))}
              <div style={{display:"flex",gap:6,marginTop:8}}>
                <a href="chrome://settings/content/notifications" target="_blank" rel="noreferrer"
                  style={{flex:1,padding:"7px",background:"rgba(255,56,96,.1)",border:"1px solid rgba(255,56,96,.25)",borderRadius:6,fontSize:9,color:"#ff3860",fontWeight:700,textDecoration:"none",textAlign:"center" as const,...M}}>
                  Open Chrome Notification Settings ↗
                </a>
                <button onClick={()=>window.location.reload()}
                  style={{padding:"7px 12px",background:"#0d1220",border:"1px solid rgba(255,255,255,.07)",borderRadius:6,fontSize:9,color:"rgba(255,255,255,.3)",cursor:"pointer",fontWeight:700,...M}}>
                  Refresh ↺
                </button>
              </div>
            </div>
          ):(
            <div style={{background:"rgba(0,255,135,.04)",border:"1px solid rgba(0,255,135,.2)",borderRadius:8,padding:"10px 12px"}}>
              <div style={{fontWeight:700,fontSize:12,color:"#00ff88",marginBottom:5}}>⚡ Enable Push Notifications</div>
              <div style={{fontSize:9,color:"rgba(255,255,255,.3)",lineHeight:1.5,marginBottom:8}}>
                One click → browser asks to <strong style={{color:"#fff"}}>Allow</strong> → you're done. Get all alerts below automatically. Works even when this tab is closed.
              </div>
              <button onClick={onEnableNotifs}
                style={{width:"100%",padding:"10px",background:"#00ff88",color:"#000",border:"none",borderRadius:7,fontWeight:800,fontSize:12,cursor:"pointer",...M}}>
                Enable Notifications →
              </button>
            </div>
          )}
        </div>

        <div style={{flex:1,overflowY:"auto",padding:"10px 14px",display:"flex",flexDirection:"column",gap:5}}>
          <div style={{background:"#0d1220",border:"1px solid rgba(255,255,255,.07)",borderRadius:7,padding:"8px 10px",marginBottom:8}}>
            <div style={{fontSize:7,color:"rgba(255,255,255,.3)",letterSpacing:1.5,...M,marginBottom:5}}>YOU'LL GET AUTOMATICALLY</div>
            <div style={{display:"flex",flexDirection:"column" as const,gap:3}}>
              {[
                {e:"🔥",t:"Strong Buy",c:"#00ff88",s:"buyback ≥ 1.2x · profit after all fees"},
                {e:"📊",t:"Market Alert",c:"#4f8fff",s:"any pack +EV · summary"},
              ].map(a=>(
                <div key={a.t} style={{display:"flex",alignItems:"center",gap:6}}>
                  <span style={{fontSize:11}}>{a.e}</span>
                  <span style={{fontSize:10,fontWeight:700,color:a.c}}>{a.t}</span>
                  <span style={{fontSize:9,color:"rgba(255,255,255,.3)"}}>{a.s}</span>
                </div>
              ))}
            </div>
          </div>
          <div style={{fontSize:7,color:"rgba(255,255,255,.3)",letterSpacing:1.5,...M,marginBottom:4}}>
            SPECIFIC PACK ALERTS {alerts.size > 0 ? `(${alerts.size} selected)` : "(optional)"}
          </div>
          {packs.map(p=>{
            const isOn=alerts.has(p.id);
            const ec=p.evRatio>=1.3?"#00ff88":p.evRatio>=1?"#4fd8a0":p.evRatio>=0.9?"#ffd166":"#ff3860";
            const sg=p.evRatio>=1.3?"GREAT VALUE":p.evRatio>=1?"GOOD VALUE":p.evRatio>=0.9?"FAIR VALUE":"BELOW EV";
            const sgc=p.evRatio>=1.3?"#00ff88":p.evRatio>=1?"#4f8fff":p.evRatio>=0.9?"#ffd166":"#ff3860";
            return(
              <div key={p.id} onClick={()=>onToggle(p.id)}
                style={{border:`1px solid ${isOn?"rgba(0,255,135,.3)":"#122038"}`,borderRadius:8,padding:"9px 10px",cursor:"pointer",background:isOn?"rgba(0,255,135,.04)":"#0d1220",display:"flex",alignItems:"center",gap:9,transition:"all .15s"}}>
                <img src={`https://api.courtyard.io/configs/vending-machine/${p.id}/resources/sealed_pack.png`} alt=""
                  style={{width:26,height:36,objectFit:"contain",flexShrink:0}}
                  onError={(e)=>{(e.target as HTMLImageElement).style.display="none";}}/>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontWeight:700,fontSize:11,color:"#fff",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" as const}}>{p.name}</div>
                  <div style={{display:"flex",alignItems:"center",gap:5,marginTop:2}}>
                    <span style={{fontWeight:700,fontSize:10,color:ec,...M}}>{(+p.evRatio).toFixed(3)}x</span>
                    <span style={{fontSize:7,fontWeight:700,color:sgc,background:`${sgc}18`,padding:"1px 5px",borderRadius:3,border:`1px solid ${sgc}33`,...M}}>{sg}</span>
                  </div>
                </div>
                <div style={{width:36,height:20,borderRadius:10,border:`1px solid ${isOn?"rgba(0,255,135,.4)":"#122038"}`,background:isOn?"rgba(0,255,135,.12)":"#060608",position:"relative",flexShrink:0,transition:"all .2s"}}>
                  <div style={{position:"absolute",top:3,left:isOn?18:3,width:12,height:12,borderRadius:"50%",background:isOn?"#00ff88":"#3a5068",transition:"all .2s"}}/>
                </div>
              </div>
            );
          })}
        </div>

        <div style={{padding:"8px 14px",borderTop:"1px solid rgba(255,255,255,.07)",flexShrink:0,textAlign:"center" as const}}>
          <span style={{fontSize:8,color:"#2a4060",...M}}>Free forever · No account needed · 1-click to disable</span>
        </div>
      </div>
    </>
  );
}

// ─── PULLD.IO STYLE FULL PAGE DASHBOARD ──────────────
function FullPackPage({sel, isPro, alerts, histData, allPulls, onClose, onUpgrade, onToggleAlert}: any){
  const M={fontFamily:"'Space Mono',monospace"} as React.CSSProperties;
  const [tf, setTf] = useState("1h");
  if(!sel) return null;

  const p=sel, d=dec(p);
  const evColor2=evc(p.evRatio), bbC=p.buybackEv>=1?"#00ff88":"#ff3860";
  const trueCost=p.price*1.074, cashOut=safeN(p.calEv??p.avgFmv)*0.846;
  const hasAlert=alerts.has(p.id);

  const packPulls = p.recentHistory || [];

  const buckets = useMemo(() => {
    let b = { common: 0, uncommon: 0, rare: 0, epic: 0, chase: 0 };
    packPulls.forEach((pull: any) => {
      const ratio = pull.fmv / p.price;
      if (ratio >= 10.0) b.chase++;
      else if (ratio >= 3.0) b.epic++;
      else if (ratio >= 1.5) b.rare++;
      else if (ratio >= 1.0) b.uncommon++;
      else b.common++;
    });
    return b;
  }, [packPulls, p.price]);

  const total = packPulls.length;
  const odds = [
    { label: "Common", desc: `< $${p.price}`, count: buckets.common, color: "#8898aa" },
    { label: "Uncommon", desc: `$${p.price} - $${Math.floor(p.price*1.5)}`, count: buckets.uncommon, color: "#00ff88" },
    { label: "Rare", desc: `$${Math.floor(p.price*1.5)} - $${Math.floor(p.price*3)}`, count: buckets.rare, color: "#4f8fff" },
    { label: "Epic", desc: `$${Math.floor(p.price*3)} - $${Math.floor(p.price*10)}`, count: buckets.epic, color: "#e040fb" },
    { label: "Chase", desc: `$${Math.floor(p.price*10)}+`, count: buckets.chase, color: "#ffd166" },
  ];

  return (
    <div className="si" style={{flex:1, display:"flex", flexDirection:"column", overflowY:"auto", background:"#060608"}}>
      
      <div style={{padding:"16px 24px", borderBottom:"1px solid rgba(255,255,255,.07)", display:"flex", alignItems:"center", gap:16, position:"sticky", top:0, background:"rgba(6,6,8,0.9)", backdropFilter:"blur(10px)", zIndex:10}}>
        <button onClick={onClose} style={{padding:"8px 16px", background:"transparent", border:"1px solid rgba(255,255,255,.1)", borderRadius:8, color:"#fff", cursor:"pointer", ...M, fontSize:12}}>
          ← Back to All Packs
        </button>
        <img src={packImg(p.id)} alt="" style={{width:32, height:46, objectFit:"contain"}} />
        <div style={{flex:1}}>
          <h1 style={{fontSize:22, fontWeight:800, color:"#fff", margin:0, lineHeight:1}}>{p.name}</h1>
          <p style={{fontSize:11, color:"rgba(255,255,255,.4)", ...M, marginTop:4}}>${p.price} / pack · {p.pullCount??0} pulls tracked</p>
        </div>
        <button onClick={()=>onToggleAlert(p.id)} style={{padding:"8px 16px", background:hasAlert?"rgba(255,209,102,.1)":"rgba(255,255,255,.05)", border:`1px solid ${hasAlert?"rgba(255,209,102,.3)":"rgba(255,255,255,.1)"}`, borderRadius:8, color:hasAlert?"#ffd166":"#fff", cursor:"pointer", ...M, fontSize:12, display:"flex", alignItems:"center", gap:6}}>
          {hasAlert ? "🔔 Alerts On" : "🔕 Set Alert"}
        </button>
        <a href={`https://courtyard.io/vending-machine/${p.id}`} target="_blank" rel="noreferrer" style={{padding:"8px 16px", background:"#00ff88", border:"none", borderRadius:8, color:"#000", fontWeight:800, textDecoration:"none", ...M, fontSize:12}}>
          Open Pack on Courtyard ↗
        </a>
      </div>

      {/* ─── UPGRADED SCARCITY LOCK SCREEN ─── */}
      {!isPro ? (
        <div style={{flex:1, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:16, padding:40, textAlign:"center" as const}}>
          <div style={{fontWeight:800, fontSize:28, color:"#fff"}}>Full Analysis is Pro</div>
          <div style={{fontSize:14, color:"rgba(255,255,255,.4)", maxWidth:360, lineHeight:1.6}}>
            Unlock Buyback EV, Decision Engine, full screen EV history charts, fee breakdown, and deep pull history.
          </div>
          
          <div style={{display:"grid", gridTemplateColumns:"1fr 1fr", gap:12, width:"100%", maxWidth:400, margin:"12px 0"}}>
          {([
            {e:"🎯",t:"Buyback EV"},
            {e:"⚡",t:"BUY/SKIP signals"},
            {e:"📈",t:"EV history charts"},
            {e:"💡",t:"Fee breakdown"},
          ] as {e:string;t:string}[]).map(f=>(
            <div key={f.t} style={{display:"flex",gap:10,alignItems:"center", background:"#0d1220", padding:"12px 16px", borderRadius:8, border:"1px solid rgba(255,255,255,.05)"}}>
              <span style={{fontSize:16}}>{f.e}</span>
              <span style={{fontWeight:700,fontSize:12,color:"#fff"}}>{f.t}</span>
            </div>
          ))}
          </div>

          <div style={{width:"100%", maxWidth:400, background:"rgba(0,255,136,.05)", border:"1px solid rgba(0,255,136,.2)", borderRadius:12, padding:"16px", marginTop:8}}>
             <div style={{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:8}}>
                <span style={{fontSize:11, color:"#00ff88", fontWeight:800, ...M}}>EARLY ACCESS TIER</span>
                <span style={{fontSize:11, color:"#ff3860", textDecoration:"line-through", ...M}}>$49/mo</span>
             </div>
             <div style={{display:"flex", justifyContent:"space-between", alignItems:"baseline", marginBottom:12}}>
                <span style={{fontSize:24, fontWeight:800, color:"#fff", ...M}}>$29<span style={{fontSize:12, color:"rgba(255,255,255,.4)"}}>/mo</span></span>
                <span style={{fontSize:10, color:"#ffd166", fontWeight:700, ...M}}>Only 21 spots left</span>
             </div>
             <div style={{height:4,background:"#1a2f45",borderRadius:2,overflow:"hidden", marginBottom:16}}>
                <div style={{height:"100%",width:"79%",background:"#00ff88",borderRadius:2}}/>
             </div>
             <button onClick={onUpgrade} style={{width:"100%",padding:"14px",background:"#00ff88",border:"none",borderRadius:8,fontWeight:800,fontSize:14,color:"#000",cursor:"pointer",fontFamily:"'Space Mono',monospace"}}>
              ⚡ Claim $29/mo Rate →
             </button>
             <div style={{fontSize:10,color:"rgba(255,255,255,.4)",fontFamily:"'Space Mono',monospace", marginTop:12}}>Locked for life · Cancel anytime</div>
          </div>
        </div>
      ) : (
        <div style={{padding:"24px", maxWidth:1200, margin:"0 auto", width:"100%", display:"flex", flexDirection:"column", gap:24}}>
          
          <div style={{display:"grid", gridTemplateColumns:"repeat(4, 1fr)", gap:16}}>
            <div style={{background:"#0d1220", border:`1px solid ${d.c}44`, borderRadius:12, padding:20}}>
              <div style={{fontSize:10, color:"rgba(255,255,255,.4)", ...M, marginBottom:6}}>SIGNAL</div>
              <div style={{fontSize:24, fontWeight:800, color:d.c, ...M}}>{d.action}</div>
              <div style={{fontSize:11, color:d.c, opacity:0.8, marginTop:8}}>{d.reason}</div>
            </div>
            <div style={{background:"#0d1220", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, padding:20}}>
              <div style={{fontSize:10, color:"#ffd166", ...M, marginBottom:6}}>CALIBRATED BUYBACK EV ★</div>
              <div style={{fontSize:28, fontWeight:800, color:bbC, ...M}}>{$x(p.buybackEv)}</div>
              <div style={{fontSize:11, color:"rgba(255,255,255,.5)", marginTop:6}}>Actual Cash: {$f(cashOut)}</div>
            </div>
            <div style={{background:"#0d1220", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, padding:20}}>
              <div style={{fontSize:10, color:"rgba(255,255,255,.4)", ...M, marginBottom:6}}>CALIBRATED FMV EV</div>
              <div style={{fontSize:28, fontWeight:800, color:evColor2, ...M}}>{$x(p.evRatio)}</div>
              <div style={{fontSize:11, color:"rgba(255,255,255,.5)", marginTop:6}}>Market Value: {$f(p.calEv ?? p.calibratedEv ?? 0)}</div>
            </div>
            <div style={{background:"#0d1220", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, padding:20}}>
              <div style={{fontSize:10, color:"rgba(255,255,255,.4)", ...M, marginBottom:6}}>WIN RATE</div>
              <div style={{fontSize:28, fontWeight:800, color:p.winRate>=0.5?"#00ff88":"#fff", ...M}}>{$p(p.winRate)}</div>
              <div style={{fontSize:11, color:"rgba(255,255,255,.5)", marginTop:6}}>{p.pullCount ?? p.totalPulls ?? 0} pulls tracked</div>
            </div>
          </div>

          <div style={{display:"grid", gridTemplateColumns:"2fr 1fr", gap:16}}>
            <div style={{background:"#0d1220", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, padding:20}}>
              <div style={{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:16}}>
                <h3 style={{fontSize:14, fontWeight:800, color:"#fff", margin:0, ...M}}>CALIBRATED EV TREND</h3>
                <div style={{display:"flex", gap:4}}>
                  {["5m", "15m", "1h", "4h", "1D"].map(t => (
                    <button key={t} onClick={()=>setTf(t)} className={`tf-btn${tf===t?" on":""}`}>{t}</button>
                  ))}
                </div>
              </div>
              <EVChart pack={p} histData={histData} w={800} h={180} tf={tf} />
            </div>

            <div style={{display:"flex", flexDirection:"column", gap:16}}>
                {/* TRUE FEE BREAKDOWN */}
                <div style={{background:"#0d1220", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, padding:20}}>
                   <h3 style={{fontSize:14, fontWeight:800, color:"#fff", marginBottom:20, ...M}}>TRUE FEE BREAKDOWN</h3>
                   <div style={{display:"flex", flexDirection:"column", gap:14, ...M, fontSize:13}}>
                     <div style={{display:"flex", justifyContent:"space-between", color:"rgba(255,255,255,.6)"}}><span>Advertised Pack Price</span><span>{$f(p.price)}</span></div>
                     <div style={{display:"flex", justifyContent:"space-between", color:"#ff3860"}}><span>Payment Markup (+7.4%)</span><span>{$f(trueCost)}</span></div>
                     <div style={{height:1, background:"rgba(255,255,255,.05)", margin:"4px 0"}}/>
                     <div style={{display:"flex", justifyContent:"space-between", color:"#00ff88"}}><span>Average FMV Pulled</span><span>{$f(p.calEv ?? p.avgFmv)}</span></div>
                     <div style={{display:"flex", justifyContent:"space-between", color:"rgba(255,255,255,.6)"}}><span>Buyback Offer (90%)</span><span>{$f(safeN(p.calEv ?? p.avgFmv) * 0.9)}</span></div>
                     <div style={{display:"flex", justifyContent:"space-between", color:"#ff3860"}}><span>Processing Fee (-6%)</span><span>-{$f(safeN(p.calEv ?? p.avgFmv) * 0.9 * 0.06)}</span></div>
                     <div style={{height:1, background:"rgba(255,255,255,.05)", margin:"4px 0"}}/>
                     <div style={{display:"flex", justifyContent:"space-between", color:bbC, fontWeight:800, fontSize:18}}><span>CASH IN HAND</span><span>{$f(cashOut)}</span></div>
                   </div>
                </div>

                {/* 🎯 CALIBRATED ODDS UI */}
                <div style={{background:"#0d1220", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, padding:20}}>
                    <div style={{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:20}}>
                        <h3 style={{fontSize:14, fontWeight:800, color:"#fff", margin:0, ...M}}>CALIBRATED ODDS</h3>
                        <span style={{fontSize:10, color:"#00ff88", background:"rgba(0,255,136,.1)", padding:"2px 6px", borderRadius:4, ...M}}>{total} pulls analyzed</span>
                    </div>

                    {total === 0 ? (
                        <div style={{fontSize:11, color:"rgba(255,255,255,.4)", ...M}}>Not enough data to calculate odds.</div>
                    ) : (
                        <div style={{display:"flex", flexDirection:"column", gap:14}}>
                            {odds.map((tier) => {
                                const pct = (tier.count / total) * 100;
                                return (
                                    <div key={tier.label}>
                                        <div style={{display:"flex", justifyContent:"space-between", fontSize:11, ...M, marginBottom:4}}>
                                            <div>
                                                <span style={{color:tier.color, fontWeight:800}}>{tier.label} </span>
                                                <span style={{color:"rgba(255,255,255,.3)"}}>{tier.desc}</span>
                                            </div>
                                            <span style={{color:"#fff"}}>{pct.toFixed(1)}%</span>
                                        </div>
                                        <div style={{height:6, background:"#1a2f45", borderRadius:3, overflow:"hidden", display:"flex"}}>
                                            <div style={{width:`${pct}%`, background:tier.color, borderRadius:3, transition:"width 0.5s ease"}}/>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* 🛡️ PERMANENT POOL HEALTH MONITOR */}
                <div style={{background:"#0d1220", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, padding:20}}>
                   <h3 style={{fontSize:14, fontWeight:800, color:"#fff", marginBottom:12, ...M}}>POOL HEALTH MONITOR</h3>
                   {p.depleting ? (
                     <div style={{background:"rgba(255,100,50,.1)", border:"1px solid #ff6432", borderRadius:8, padding:12, fontSize:12, color:"#ff6432", ...M}}>⚠️ POOL DEPLETING: Top-tier bucket value has dropped significantly. Waiting for restock advised.</div>
                   ) : p.isRestocked ? (
                     <div style={{background:"rgba(0,255,136,.1)", border:"1px solid #00ff88", borderRadius:8, padding:12, fontSize:12, color:"#00ff88", ...M}}>🔥 FRESH RESTOCK: Chase card inventory recently detected. High probability window.</div>
                   ) : (
                     <div style={{background:"rgba(255,255,255,.03)", border:"1px solid rgba(255,255,255,.05)", borderRadius:8, padding:12, fontSize:12, color:"#00ff88", ...M}}>✅ POOL HEALTHY: Top-tier drop frequency is stable. No depletion detected.</div>
                   )}
                </div>

            </div>
          </div>

          {/* Deep Pack Specific Pull Feed */}
          <div>
             <div style={{display:"flex", alignItems:"center", gap:8, marginBottom:16}}>
                <h3 style={{fontSize:18, fontWeight:800, color:"#fff", margin:0}}>Recent Pull Evidence</h3>
             </div>

             {packPulls.length === 0 ? (
               <div style={{padding:40, textAlign:"center", color:"rgba(255,255,255,.4)", background:"#0d1220", borderRadius:12, border:"1px solid rgba(255,255,255,.05)", ...M}}>No recent pulls recorded for this pack in the database yet.</div>
             ) : (
               <div style={{display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(350px, 1fr))", gap:12}}>
                  {packPulls.map((pull: any, i:number) => {
                    const tier = getTier(pull.fmv, p.price);
                    
                    return (
                      <div key={`${pull.id}-${i}`} style={{background:"#0a0e16", border:"1px solid rgba(255,255,255,.05)", borderRadius:8, padding:12, display:"flex", gap:16, alignItems:"center"}}>
                        <div style={{position:"relative"}}>
                          <img src={pull.image || packImg(p.id)} alt="" style={{width:48, height:66, objectFit:"contain", borderRadius:4, background:"#060608"}} onError={(e)=>{(e.target as HTMLImageElement).style.display="none";}} />
                        </div>
                        <div style={{flex:1}}>
                          <div style={{fontSize:13, fontWeight:700, color:"#fff", marginBottom:6, lineHeight:1.2}}>{pull.title || "Mystery Card"}</div>
                          
                          <div style={{display:"flex", gap:8, alignItems:"center", flexWrap:"wrap"}}>
                            <span style={{fontSize:9, fontWeight:800, color:tier.c, background:tier.bg, padding:"2px 6px", borderRadius:4, border:`1px solid ${tier.c}44`, ...M}}>{tier.label}</span>
                            <span style={{fontSize:12, color:"#00ff88", fontWeight:800, ...M}}>{$f(pull.fmv)}</span>
                            <span style={{fontSize:10, color:"rgba(255,255,255,.3)", ...M, marginLeft:"auto"}}>{ago(pull.txTime)}</span>
                          </div>

                        </div>
                      </div>
                    );
                  })}
               </div>
             )}
          </div>

        </div>
      )}
    </div>
  );
}

function BestPackCard({pack}:{pack:Pack}){
  const M={fontFamily:"'Space Mono',monospace"} as React.CSSProperties;
  const sg=sig(pack.evRatio);
  return(
    <div style={{background:"#0d1220",border:"1px solid rgba(255,255,255,.07)",borderRadius:8,padding:"9px 12px",display:"flex",alignItems:"center",gap:11}}>
      <img src={packImg(pack.id)} alt="" style={{width:36,height:50,objectFit:"contain",flexShrink:0}} onError={(e)=>{(e.target as HTMLImageElement).style.display="none";}}/>
      <div style={{flex:1,minWidth:0}}>
        <div style={{fontSize:7,color:"#00ff88",letterSpacing:1.5,...M,fontWeight:700,marginBottom:3}}>BEST VALUE RIGHT NOW</div>
        <div style={{fontWeight:800,fontSize:13,color:"#fff",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" as const,marginBottom:5}}>{pack.name}</div>
        <div style={{display:"flex",gap:14}}>
          {([["EV",$x(pack.evRatio),"#00ff88"],["WIN RATE",$p(pack.winRate),pack.winRate>=.5?"#00ff88":"#ffd166"],["BUYBACK",$x(pack.buybackEv),pack.buybackEv>=1?"#00ff88":"#ff3860"]] as [string,string,string][]).map(([l,v,c])=>
            <div key={l}><div style={{fontSize:7,color:"rgba(255,255,255,.3)",...M}}>{l}</div><div style={{fontWeight:800,fontSize:13,color:c,...M}}>{v}</div></div>
          )}
        </div>
      </div>
      <span className="sig-badge" style={{color:sg.c,background:sg.bg,borderColor:sg.bd,alignSelf:"flex-start" as const}}>{sg.label}</span>
    </div>
  );
}

function Dashboard(){
  const {data,isLoading,refetch}=useCourtyardData();
  const {user, isLoaded:authLoaded} = useUser();
  const {openSignIn} = useClerk();
  const isPro = !!(user?.publicMetadata?.plan && user.publicMetadata.plan !== 'free');
  
  const [sort,setSort]         =useState<"ev"|"bb"|"decision"|"wr"|"price">("decision");
  const [showUpgrade,setShowUpgrade] = useState(false);
  const [tab,setTab]           =useState("all");
  const histData               =useEvHistory();
  const [view,setView]         =useState<"packs"|"feed"|"budget">("packs");
  const [alertsOpen,setAlertsOpen]=useState(false);
  const [flt,setFlt]           =useState<"all"|"pos"|"neg">("all");
  const [sel,setSel]           =useState<Pack|null>(null);
  const [budget,setBudget]     =useState<number|null>(null);
  const [cd,sCd]               =useState(30);
  const [toasts,setToasts]     =useState<{id:number;msg:string;type:"ok"|"warn"|"err"}[]>([]);
  const toastId                =useRef(0);
  const M={fontFamily:"'Space Mono',monospace"} as React.CSSProperties;

  const [alerts,setAlerts]          =useState<Set<string>>(new Set());
  const [swStatus,setSwStatus]      =useState<"unknown"|"granted"|"denied"|"unsupported">("unknown");
  const [pushSub,setPushSub]        =useState<PushSubscription|null>(null);
  const [isSubscribed,setIsSubscribed]=useState(false);
  const swRegistered                 =useRef(false);

  const addToast=(msg:string,type:"ok"|"warn"|"err"="ok")=>{
    const id=++toastId.current;
    const key=msg.slice(0,30);
    setToasts(t=>{
      const without=t.filter(x=>x.msg.slice(0,30)!==key);
      return [...without.slice(-1),{id,msg,type}];
    });
  };
  const removeToast=(id:number)=>setToasts(t=>t.filter(x=>x.id!==id));

  useEffect(()=>{
    if(swRegistered.current) return;
    swRegistered.current=true;
    if(!("serviceWorker" in navigator)||!("PushManager" in window)){setSwStatus("unsupported");return;}
    navigator.serviceWorker.register("/sw.js").then(async reg=>{
      const p=Notification.permission;
      setSwStatus(p==="granted"?"granted":p==="denied"?"denied":"unknown");
      if(p!=="granted") return;
      const existingSub=await reg.pushManager.getSubscription();
      if(existingSub){
        const subKey=existingSub.options?.applicationServerKey;
        const currentKey=urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
        let keyMatch=false;
        if(subKey){
          const subKeyBytes=new Uint8Array(subKey as ArrayBuffer);
          keyMatch=subKeyBytes.length===currentKey.length&&subKeyBytes.every((b,i)=>b===currentKey[i]);
        }
        if(!keyMatch){
          await existingSub.unsubscribe();
          try{
            const newSub=await reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:urlBase64ToUint8Array(VAPID_PUBLIC_KEY) });
            setPushSub(newSub); setIsSubscribed(true);
            const p256dh=btoa(String.fromCharCode(...new Uint8Array(newSub.getKey("p256dh")!)));
            const auth=btoa(String.fromCharCode(...new Uint8Array(newSub.getKey("auth")!)));
            fetch("/api/subscribe",{method:"POST",headers:{"Content-Type":"application/json"},
              body:JSON.stringify({
                subscription:{endpoint:newSub.endpoint,keys:{p256dh,auth}},
                packIds:[], 
                userId: user?.id, // 👈 SURGICAL INJECTION
                alertOnEv:true,alertOnBuyback:true,evThreshold:1.0,alertType:"all"
              })
            }).catch(()=>{});
          }catch(e){}
          return;
        }
        setPushSub(existingSub); setIsSubscribed(true);
        const p256dh=btoa(String.fromCharCode(...new Uint8Array(existingSub.getKey("p256dh")!)));
        const auth=btoa(String.fromCharCode(...new Uint8Array(existingSub.getKey("auth")!)));
        fetch("/api/subscribe-refresh",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({endpoint:existingSub.endpoint,p256dh,auth})
        }).catch(()=>{});
      }
    }).catch(()=>{});
  },[user?.id]); // 👈 Updated dependency

  useEffect(() => {
    if (data && data.packs) {
      const params = new URLSearchParams(window.location.search);
      const packId = params.get('pack');
      if (packId && !sel) {
        const targetPack = data.packs.find(p => p.id === packId);
        if (targetPack) {
          setSel(targetPack);
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      }
    }
  }, [data, sel]);

  const saveSubscription=useCallback(async(sub:PushSubscription,packIds:string[],type:string)=>{
    try{
      const p256dh=btoa(String.fromCharCode(...new Uint8Array(sub.getKey("p256dh")!)));
      const auth=btoa(String.fromCharCode(...new Uint8Array(sub.getKey("auth")!)));
      await fetch("/api/subscribe",{ method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({ 
          subscription:{endpoint:sub.endpoint,keys:{p256dh,auth}}, 
          packIds, 
          userId: user?.id, // 👈 SURGICAL INJECTION
          alertOnEv:true,
          alertOnBuyback:true,
          evThreshold:1.0,
          alertType:'all' 
        }),
      });
    }catch{}
  },[user?.id]); // 👈 Updated dependency

  const enablingRef = useRef(false);
  const enableNotifications=useCallback(async():Promise<boolean>=>{
    if(enablingRef.current) return false;
    if(!("serviceWorker" in navigator)||!("Notification" in window)){ addToast("Your browser doesn't support push notifications","err"); return false; }
    enablingRef.current=true;
    try{
      const perm=await Notification.requestPermission();
      if(perm==="denied"){ setSwStatus("denied"); return false; }
      if(perm!=="granted") return false;
      setSwStatus("granted");
      const reg=await navigator.serviceWorker.ready;
      let sub=await reg.pushManager.getSubscription();
      if(!sub){
        sub=await reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:urlBase64ToUint8Array(VAPID_PUBLIC_KEY) });
      }
      setPushSub(sub); setIsSubscribed(true); addToast("✅ Notifications enabled!","ok"); 
      
      // 👈 SURGICAL INJECTION: Save immediately so backend knows who you are!
      await saveSubscription(sub, Array.from(alerts), 'all'); 
      return true;
    }catch(e:any){ addToast("Setup failed — try refreshing the page","err"); return false;
    }finally{ enablingRef.current=false; }
  },[alerts, saveSubscription]); // 👈 Updated dependencies

  const disableNotifications = useCallback(async () => {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await sub.unsubscribe();
        setPushSub(null);
        setIsSubscribed(false);
        setSwStatus("unknown");
        addToast("🔕 Notifications paused", "ok");
      }
    } catch(e) {}
  }, []);

  const toggleDebounce=useRef<Record<string,number>>({});
  const toggleAlert=useCallback(async(packId:string)=>{
    const now=Date.now();
    if(toggleDebounce.current[packId]&&now-toggleDebounce.current[packId]<800) return;
    toggleDebounce.current[packId]=now;
    if(swStatus!=="granted"||!pushSub){ setAlertsOpen(true); addToast("Enable notifications first — click the button in the panel","warn"); return; }
    const next=new Set(alerts); next.has(packId)?next.delete(packId):next.add(packId);
    setAlerts(next); await saveSubscription(pushSub,Array.from(next),'all');
  },[alerts,swStatus,pushSub,saveSubscription]);

  useEffect(()=>{
    const p=new URLSearchParams(window.location.search);
    if(p.get('checkout')==='success'){ addToast("🎉 Welcome to PackPulse Pro! All features unlocked.","ok"); window.history.replaceState({},'','/'); }
    else if(p.get('upgrade')==='1'){ setShowUpgrade(true); window.history.replaceState({},'','/'); }
  },[]);

  useEffect(()=>{
    const t=setInterval(()=>sCd(c=>{if(c<=1){refetch();return 30;}return c-1;}),1000);
    return()=>clearInterval(t);
  },[refetch]);

  const cats=data?["all",...Array.from(new Set(data.packs.map(p=>p.category)))] :["all"];
  const catLabel=(c:string)=>{
    if(c==="all") return "All";
    const pack=data?.packs.find(p=>p.category===c);
    if(pack?.categoryTitle) return pack.categoryTitle;
    const m:Record<string,string>={pkmn:"Pokémon",magic_the_gathering:"Magic",limited_drop:"Limited",sports:"Sports",comics:"Comics",onepiece:"One Piece",wildcard:"Wildcard",watches:"Watches"};
    return m[c]??c.charAt(0).toUpperCase()+c.slice(1);
  };
  
  const decScore=(p:Pack)=>{
    const d=dec(p);
    if(d.action.includes("GATHERING")) return -1;
    return d.action.includes("STRONG")?6:d.action.includes("✅")?5:d.action.includes("⚡")?4:d.action.includes("MAYBE")?3:d.action.includes("WAIT")?2:1;
  };
  
  const rows:Pack[]=data?[...data.packs].filter(p=>tab==="all"||p.category===tab).filter(p=>flt==="pos"?p.evRatio>=1:flt==="neg"?p.evRatio<1:true).sort((a,b)=>{
    const scoreA = decScore(a);
    const scoreB = decScore(b);
    if (sort==="decision") return scoreB - scoreA;
    if (sort==="ev") return (scoreB<0?-100:b.evRatio) - (scoreA<0?-100:a.evRatio);
    if (sort==="bb") return (scoreB<0?-100:b.buybackEv) - (scoreA<0?-100:a.buybackEv);
    if (sort==="wr") return (scoreB<0?-100:b.winRate) - (scoreA<0?-100:a.winRate);
    return a.price-b.price;
  }):[];

  const verifiedPacks = data?.packs.filter(p => (p.pullCount ?? 0) >= 5 && p.evRatio >= 1).sort((a,b) => b.evRatio - a.evRatio) || [];
  const best = verifiedPacks.length > 0 ? verifiedPacks[0] : data?.packs[0];

  const budgetPacks=(b:number)=>data?.packs.filter(p=>p.price<=b).sort((a,c)=>decScore(c)-decScore(a)).slice(0,3)??[];

  return(
    <div style={{display:"flex",flexDirection:"column",height:"100vh",background:"#060608",color:"#e8edf5"}}>
      <style>{CSS}</style>
      {showUpgrade&&<UpgradeModal onClose={()=>setShowUpgrade(false)}/>}
      <div className="toast-wrap">{toasts.map(t=><Toast key={t.id} msg={t.msg} type={t.type} onClose={()=>removeToast(t.id)}/>)}</div>
      <AlertPanel open={alertsOpen} onClose={()=>setAlertsOpen(false)} packs={data?.packs??[]} alerts={alerts} onToggle={toggleAlert} swStatus={swStatus} onEnableNotifs={enableNotifications} onDisableNotifs={disableNotifications} isSubscribed={isSubscribed} />

      {data&&data.recentPulls.length>0&&(
        <div className="ticker-wrap">
          <div className="ticker-lbl"><span className="ld"/>LIVE PULLS</div>
          <div style={{flex:1,overflow:"hidden"}}>
            <div className="ticker-track">
              {[...data.recentPulls,...data.recentPulls].map((p,i)=>{
                const name=p.buyer??p.user??"anon"; const title=p.title??p.cardName??""; const fmv=p.fmv??0; const packPrice=p.packPrice??50; const win=fmv>packPrice;
                return(<div key={`${p.id}-${i}`} className="ticker-item">
                  <span style={{color:"rgba(255,255,255,.3)",fontSize:9}}>@{name.slice(0,8)}</span>
                  <span style={{color:"#e8edf5",fontWeight:600}}>{title.slice(0,20)}</span>
                  <span style={{color:win?"#00ff88":"#ff3860",fontWeight:800}}>{$f(fmv)}</span>
                  <span style={{color:win?"rgba(0,255,135,.5)":"rgba(255,56,96,.5)",fontSize:9}}>({win?"+":""}{$f(fmv-packPrice)})</span>
                </div>);
              })}
            </div>
          </div>
        </div>
      )}

      <nav className="nav">
        <div style={{display:"flex",alignItems:"center",gap:9,flexShrink:0}}>
          <div style={{width:30,height:30,borderRadius:8,background:"#00ff88",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'Syne',sans-serif",fontWeight:800,fontSize:15,color:"#000",flexShrink:0}}>P</div>
          <div style={{fontFamily:"'Syne',sans-serif",fontWeight:800,fontSize:18,color:"#00ff88",letterSpacing:"-.5px",lineHeight:1}}>PackPulse</div>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:5,marginLeft:10,padding:"2px 10px",border:"1px solid rgba(0,255,135,.2)",borderRadius:20,background:"rgba(0,255,135,.04)",flexShrink:0}}>
          <span className="ld" style={{width:5,height:5}}/><span style={{fontSize:8,color:"#00ff88",fontWeight:700,letterSpacing:1,...M}}>{data?.isLive?"LIVE":"SAMPLE"} · {cd}s</span>
        </div>
        {data&&[
          {l:"+EV PACKS",v:`${data.posEV}/${data.packs.length}`,c:"#00ff88"},
          {l:"AVG EV",v:$x(data.avgEV),c:data.avgEV>=1?"#00ff88":"#ff3860"},
          {l:"PULLS",v:`${data.totalPulls}`,c:"#fff"},
        ].map(s=>(
          <div key={s.l} className="hstat">
            <div className="hstat-l">{s.l}</div>
            <div className="hstat-v" style={{color:s.c}}>{s.v}</div>
          </div>
        ))}
        <button onClick={()=>{refetch();sCd(30);}} disabled={isLoading} style={{marginLeft:"auto",padding:"5px 12px",background:"transparent",border:"1px solid rgba(255,255,255,.1)",borderRadius:6,fontSize:9,color:"rgba(255,255,255,.5)",cursor:isLoading?"not-allowed":"pointer",...M,display:"flex",alignItems:"center",gap:5}}>↻ Refresh</button>
        {authLoaded&&(user?(
          <div style={{display:"flex",alignItems:"center",gap:8,flexShrink:0}}>
            {!isPro&&<button onClick={()=>setShowUpgrade(true)} style={{padding:"4px 10px",background:"rgba(0,255,135,.1)",border:"1px solid rgba(0,255,135,.3)",borderRadius:5,fontSize:9,color:"#00ff88",cursor:"pointer",fontWeight:700,...M}}>⚡ Upgrade</button>}
            <UserButton afterSignOutUrl="/" appearance={{elements:{userButtonAvatarBox:"w-7 h-7"}}}/>
          </div>
        ):(
          <SignInButton mode="modal">
            <button style={{padding:"4px 12px",background:"#00ff88",border:"none",borderRadius:5,fontSize:9,color:"#000",cursor:"pointer",fontWeight:800,...M}}>Sign In</button>
          </SignInButton>
        ))}
      </nav>

      <div style={{flex:1,display:"flex",overflow:"hidden"}}>
        <aside style={{width:210,flexShrink:0,borderRight:"1px solid rgba(255,255,255,.07)",background:"#0a0e16",display:"flex",flexDirection:"column",overflow:"hidden"}}>
          <div style={{padding:"9px 10px 3px",fontSize:7,color:"rgba(255,255,255,.3)",letterSpacing:1.5,...M}}>WORKSPACE</div>
          {([["packs","⚡","EV Terminal"],["budget","💰","Budget Advisor"],["feed","📋","Pull Feed"]] as [string,string,string][]).map(([v,ico,lbl])=>(
            <button key={v} className={`sb-btn${view===v?" on":""}`} onClick={()=>{setView(v as any); setSel(null);}} style={{borderLeftColor:view===v?"#00ff88":"transparent",background:view===v?"rgba(255,255,255,.025)":"transparent",color:view===v?"#c8dff0":"#3a5068"}}>
              <span style={{flexShrink:0}}>{ico}</span><span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" as const,flex:1}}>{lbl}</span>
            </button>
          ))}
          <button className={`sb-btn${alertsOpen?" on":""}`} onClick={()=>isPro?setAlertsOpen(true):setShowUpgrade(true)} style={{borderLeftColor:alertsOpen?"#ffd166":"transparent",background:alertsOpen?"rgba(255,255,255,.025)":"transparent",color:alertsOpen?"#ffd166":"#3a5068"}}>
            <span style={{flexShrink:0}}>🔔</span><span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" as const,flex:1}}>EV Alerts</span>
            {isSubscribed ? <span style={{flexShrink:0,fontSize:7,fontWeight:700,color:"#00ff88",background:"rgba(0,255,135,.12)",padding:"2px 5px",borderRadius:3,...M}}>LIVE</span> : <span style={{flexShrink:0,fontSize:7,fontWeight:700,color:"#ffd166",background:"rgba(255,209,102,.1)",padding:"2px 5px",borderRadius:3,...M}}>SET UP</span>}
          </button>
          <div style={{padding:"9px 10px 3px",marginTop:4,fontSize:7,color:"rgba(255,255,255,.3)",letterSpacing:1.5,...M}}>MARKETS</div>
          {cats.map(c=>{
            const color=c==="all"?"#00ff88":CAT_COLOR[c]??"#888";
            const packs=data?(c==="all"?data.packs:data.packs.filter(p=>p.category===c)):[];
            const buyN=packs.filter(p=>dec(p).action.includes("BUY")).length;
            const active=tab===c;
            return(
              <button key={c} className={`sb-btn${active?" on":""}`} onClick={()=>{setTab(c);setView("packs");setSel(null);}} style={{borderLeftColor:active?color:"transparent",background:active?"rgba(255,255,255,.025)":"transparent",color:active?"#c8dff0":"#3a5068"}}>
                <span style={{width:7,height:7,borderRadius:"50%",background:color,flexShrink:0,display:"inline-block"}}/>
                <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" as const,flex:1}}>{c==="all"?"All Markets":catLabel(c)}</span>
                {buyN>0&&<span style={{flexShrink:0,fontSize:8,fontWeight:700,color:"#00ff88",background:"rgba(0,255,135,.08)",padding:"1px 4px",borderRadius:3,...M}}>{buyN}↑</span>}
              </button>
            );
          })}
          <div style={{marginTop:"auto",padding:10,borderTop:"1px solid rgba(255,255,255,.07)"}}>
            <a href="https://courtyard.io" target="_blank" rel="noreferrer" style={{display:"flex",alignItems:"center",gap:6,fontSize:10,color:"rgba(255,255,255,.3)",textDecoration:"none"}}>🔗 Open Courtyard.io</a>
          </div>
        </aside>

        <main style={{flex:1,display:"flex",flexDirection:"column",overflow:"hidden"}}>
          {isLoading&&(<div style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:12}}><div style={{fontSize:32}}>⚡</div><div style={{fontSize:13,fontWeight:700,color:"rgba(255,255,255,.3)"}}>Loading live Courtyard data...</div></div>)}

          {sel ? (
             <FullPackPage sel={sel} isPro={isPro} alerts={alerts} histData={histData} allPulls={data?.recentPulls || []} onClose={()=>setSel(null)} onUpgrade={()=>setShowUpgrade(true)} onToggleAlert={toggleAlert} />
          ) : (
             <>
               {/* ═══ EV TERMINAL ═══ */}
               {data&&view==="packs"&&(
                 <div style={{flex:1,display:"flex",flexDirection:"column",overflow:"hidden"}}>
                   <div style={{padding:"10px 14px",borderBottom:"1px solid rgba(255,255,255,.07)",background:"#0a0e16",flexShrink:0}}>
                     <div style={{display:"flex",alignItems:"center",gap:14,marginBottom:10}}>
                       <div style={{flex:1}}>
                         <h1 style={{fontWeight:800,fontSize:22,color:"#fff",lineHeight:1.1,letterSpacing:-0.5,fontFamily:"'Syne',sans-serif"}}>Stop buying packs blind.</h1>
                         <p style={{fontSize:11,color:"rgba(255,255,255,.3)",marginTop:3}}>Real-time EV + real cash after fees for every <a href="https://courtyard.io" target="_blank" rel="noreferrer" style={{color:"#00ff88"}}>Courtyard.io</a> pack.</p>
                       </div>
                       {best&&<a href={`https://courtyard.io/vending-machine/${best.id}`} target="_blank" rel="noreferrer" style={{padding:"10px 20px",background:"#00ff88",borderRadius:10,color:"#000",fontWeight:800,fontSize:13,textDecoration:"none",flexShrink:0}}>Rip a Pack ↗</a>}
                     </div>
                     <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr 2fr",gap:8}}>
                       {[
                         {l:"+EV PACKS",v:`${data.posEV}/${data.packs.length}`,s:"above break-even",vc:"#00ff88"},
                         {l:"BEST EV NOW",v:$x(best?.evRatio??0),s:best?.name??"—",vc:"#00ff88"},
                         {l:"PULLS TRACKED",v:`${data.totalPulls}`,s:data.isLive?"live data":"sample",vc:"#fff"},
                         {l:"MARKET AVG EV",v:$x(data.avgEV),s:data.avgEV>=1?"Market healthy":"Below EV",vc:data.avgEV>=1?"#00ff88":"#ff3860"},
                       ].map(s=>(
                         <div key={s.l} style={{background:"#0d1220",border:"1px solid rgba(255,255,255,.07)",borderRadius:10,padding:"10px 12px"}}>
                           <div style={{fontSize:7,color:"rgba(255,255,255,.3)",letterSpacing:1.2,...M,marginBottom:3}}>{s.l}</div>
                           <div style={{fontWeight:800,fontSize:18,color:s.vc,lineHeight:1,...M}}>{s.v}</div>
                           <div style={{fontSize:9,color:"rgba(255,255,255,.3)",marginTop:3}}>{s.s}</div>
                         </div>
                       ))}
                       {best&&<BestPackCard pack={best}/>}
                     </div>
                   </div>

                   <div style={{display:"flex",alignItems:"center",gap:6,padding:"7px 12px",borderBottom:"1px solid rgba(255,255,255,.07)",background:"#0a0e16",flexShrink:0,overflowX:"auto" as const}}>
                     {cats.map(c=>{
                       const packs=data?(c==="all"?data.packs:data.packs.filter(p=>p.category===c)):[];
                       return <button key={c} className={`cat-tab${tab===c?" on":""}`} onClick={()=>setTab(c)}>{c==="all"?`All ${data?.packs.length??0}`:catLabel(c)} {c!=="all"&&<span style={{opacity:.5}}>{packs.length}</span>}</button>;
                     })}
                   </div>

                   <div style={{display:"flex",alignItems:"center",gap:4,padding:"5px 12px",borderBottom:"1px solid rgba(255,255,255,.07)",background:"#0a0e16",flexShrink:0,flexWrap:"wrap" as const}}>
                     <span style={{fontSize:9,color:"rgba(255,255,255,.3)",...M,marginRight:4}}>{rows.length} packs</span>
                     <button className={`tb${flt==="all"?" on":""}`} onClick={()=>setFlt("all")}>All</button>
                     <button className={`tb${flt==="pos"?" on":""}`} onClick={()=>setFlt("pos")}>+EV Only</button>
                     <button className={`tb${flt==="neg"?" on":""}`} onClick={()=>setFlt("neg")}>−EV Only</button>
                     <span style={{fontSize:8,color:"rgba(255,255,255,.3)",marginLeft:8,...M}}>SORT BY</span>
                     <button className={`tb${sort==="decision"?" on":""}`} onClick={()=>setSort("decision")}>🎯 Recommended ↕</button>
                     <button className={`tb${sort==="ev"?" on":""}`} onClick={()=>setSort("ev")}>Highest EV ↕</button>
                     <button className={`tb${sort==="bb"?" on":""}`} onClick={()=>setSort("bb")}>Buyback EV ↕</button>
                     <button className={`tb${sort==="price"?" on":""}`} onClick={()=>setSort("price")}>Price ↕</button>
                   </div>

                   <div style={{flex:1,overflowY:"auto"}}>
                     <div className="pack-grid">
                       {rows.map((pack,idx)=>{
                         const sg=sig(pack.evRatio),d=dec(pack);
                         const catC=CAT_COLOR[pack.category]??"#888";
                         const isGathering = d.action.includes("GATHERING");
                         
                         const evColor2 = isGathering ? "#3a5068" : evc(pack.evRatio);
                         const bbC = isGathering ? "#3a5068" : (pack.buybackEv>=1?"#00ff88":"#ff3860");
                         const conf = pack.confidence || (pack.pullCount && pack.pullCount >= 50 ? 'HIGH' : pack.pullCount && pack.pullCount >= 15 ? 'MEDIUM' : 'LOW');
                         const confC = conf==="HIGH"?"#00ff88":conf==="MEDIUM"?"#ffd166":"#ff3860";

                         return(
                           <div key={pack.id} className="pcard fi" onClick={()=>setSel(pack)}>
                             <div className="pcard-stripe" style={{background:evColor2}}/>
                             <div className="pcard-top">
                               <div style={{display:"flex",alignItems:"flex-start",gap:9,marginBottom:10}}>
                                 <div style={{width:44,height:58,borderRadius:7,overflow:"hidden",background:"#060608",border:"1px solid rgba(255,255,255,.07)",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                                   <img src={packImg(pack.id)} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}
                                     onError={(e)=>{const el=e.target as HTMLImageElement;el.style.display="none";if(el.parentElement){el.parentElement.style.background="#0d1220";el.parentElement.innerHTML=`<span style="font-size:10px;font-weight:800;color:${catC};text-align:center;line-height:1.2;padding:3px">${pack.name.split(" ").slice(0,2).join("<br/>")}</span>`;}}}/>
                                 </div>
                                 <div style={{flex:1,minWidth:0}}>
                                   <div style={{fontSize:8,color:"rgba(255,255,255,.3)",marginBottom:2,...M}}>
                                     <span style={{display:"inline-block",width:5,height:5,borderRadius:"50%",background:catC,marginRight:3,verticalAlign:"middle"}}/>
                                     {pack.category} · #{idx+1}
                                   </div>
                                   <div style={{fontWeight:800,fontSize:14,color:"#fff",lineHeight:1.2,marginBottom:2}}>{pack.name}
                                     {pack.isRestocked&&<span style={{fontSize:7,background:"rgba(0,255,136,.15)",color:"#00ff88",border:"1px solid rgba(0,255,136,.3)",borderRadius:3,padding:"1px 5px",fontWeight:700,...M,marginLeft:4}}>🔥 RESTOCKED</span>}
                                     {pack.depleting&&<span style={{fontSize:7,background:"rgba(255,100,50,.12)",color:"#ff6432",border:"1px solid rgba(255,100,50,.25)",borderRadius:3,padding:"1px 5px",fontWeight:700,...M,marginLeft:4}}>⚠️ DEPLETING</span>}
                                   </div>
                                   
                                   <div style={{fontSize:10,color:"rgba(255,255,255,.3)", display:"flex", alignItems:"center", gap: 6, flexWrap:"wrap" as const}}>
                                     <span>${pack.price}.00 · {pack.pullCount??pack.totalPulls??0} pulls</span>
                                     <span style={{color:confC, border:`1px solid ${confC}44`, background:`${confC}15`, padding:"1px 4px", borderRadius:4, fontSize:7, fontWeight:700, ...M}}>{conf} DATA</span>
                                     {pack.highValuePct!=null&&<span style={{color:"rgba(255,255,255,.2)",fontSize:8}}>· $50+:{pack.highValuePct.toFixed(0)}%</span>}
                                   </div>
                                 </div>
                                 <button className={`bell${alerts.has(pack.id)?" on":""}`}
                                   onClick={(e)=>{e.stopPropagation();isPro?toggleAlert(pack.id):setShowUpgrade(true);}}
                                   title={alerts.has(pack.id)?"Alert ON":"Set alert"}>
                                   {alerts.has(pack.id)?"🔔":"🔕"}
                                 </button>
                               </div>
                               <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6,marginBottom:8}}>
                                 <div style={{background:"#060608",borderRadius:6,padding:"7px 9px",border:`1px solid ${pack.evRatio>=1 && !isGathering?"rgba(0,255,135,.15)":"rgba(255,255,255,.05)"}`}}>
                                   <div style={{fontSize:7,color:"rgba(255,255,255,.3)",...M,marginBottom:2}}>CALIBRATED EV</div>
                                   <div style={{fontWeight:800,fontSize:20,color:evColor2,lineHeight:1,...M, filter:isGathering?"brightness(0.7)":"none"}}>{$x(pack.evRatio)}</div>
                                 </div>
                                 <div onClick={(e)=>{if(!isPro){e.stopPropagation();setShowUpgrade(true);}}} style={{background:"#060608",borderRadius:6,padding:"7px 9px",border:`1px solid ${isPro&&pack.buybackEv>=1 && !isGathering?"rgba(255,209,102,.15)":"rgba(255,255,255,.05)"}`,position:"relative",cursor:isPro?"default":"pointer"}}>
                                   <div style={{fontSize:7,color:"#ffd166",...M,marginBottom:2}}>BUYBACK EV ★</div>
                                   {isPro?(
                                       <div style={{fontWeight:800,fontSize:20,color:bbC,lineHeight:1,...M, filter:isGathering?"brightness(0.7)":"none"}}>{$x(pack.buybackEv)}</div>
                                   ):(
                                     <>
                                       <div style={{fontWeight:800,fontSize:20,color:"#1e3a50",lineHeight:1,...M,filter:"blur(4px)",userSelect:"none" as const}}>0.000x</div>
                                       <div style={{position:"absolute",inset:0,display:"flex",alignItems:"center",justifyContent:"center",borderRadius:6}}>
                                         <span style={{fontSize:9,color:"#ffd166",fontWeight:700,...M}}>🔒 PRO</span>
                                       </div>
                                     </>
                                   )}
                                 </div>
                               </div>
                             </div>
                             <div className="pcard-bot" style={{background:isGathering ? "rgba(79,143,255,.05)" : "rgba(0,0,0,.2)"}}>
                                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                                  <span style={{fontWeight:800,fontSize:13,color:d.c,...M}}>{d.action}</span>
                                  <span style={{fontSize:10,color:"rgba(255,255,255,.4)",...M}}>Click for Full Analysis →</span>
                                </div>
                                {isGathering && (
                                    <div style={{fontSize:10, color:d.c, marginTop:6, lineHeight:1.4}}>{d.reason}</div>
                                )}
                             </div>
                           </div>
                         );
                       })}
                     </div>
                   </div>
                 </div>
               )}

               {/* ═══ BUDGET ADVISOR ═══ */}
               {data&&view==="budget"&&(!isPro?(
                 <div style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:12,padding:24,textAlign:"center" as const}}>
                   <div style={{fontWeight:800,fontSize:18,color:"#fff"}}>Budget Advisor is Pro</div>
                   <div style={{fontSize:12,color:"rgba(255,255,255,.3)",maxWidth:320,lineHeight:1.6}}>
                     Tell us your budget — we instantly find the best pack by real buyback EV. The actual cash in your hand after every fee.
                   </div>
                   {([
                     {e:"💰",t:"Best pack per budget",d:"Ranked by real cash"},
                     {e:"🎯",t:"Buyback EV",d:"After all fees"},
                     {e:"⚡",t:"BUY/WAIT/SKIP",d:"Instant signal"},
                     {e:"💡",t:"Fee breakdown",d:"Full cost exposed"},
                   ] as {e:string;t:string;d:string}[]).map(f=>(
                     <div key={f.t} style={{display:"flex",gap:10,alignItems:"center",width:"100%",maxWidth:280,textAlign:"left" as const,background:"#0d1220",border:"1px solid rgba(255,255,255,.07)",borderRadius:8,padding:"8px 12px"}}>
                       <span style={{fontSize:16,flexShrink:0}}>{f.e}</span>
                       <div style={{flex:1}}>
                         <div style={{fontWeight:700,fontSize:11,color:"#fff"}}>{f.t}</div>
                         <div style={{fontSize:9,color:"rgba(255,255,255,.3)"}}>{f.d}</div>
                       </div>
                       <span style={{color:"#00ff88",fontSize:11}}>✓</span>
                     </div>
                   ))}
                   <button onClick={()=>setShowUpgrade(true)}
                     style={{width:"100%",maxWidth:280,padding:"12px",background:"#00ff88",border:"none",borderRadius:10,fontWeight:800,fontSize:13,color:"#000",cursor:"pointer",fontFamily:"'Space Mono',monospace",marginTop:4}}>
                     ⚡ Unlock — $29/mo Early Access →
                   </button>
                 </div>
               ):(
                 <div style={{flex:1,overflowY:"auto",padding:16}}>
                   <h2 style={{fontWeight:800,fontSize:20,color:"#fff",marginBottom:6}}>💰 Budget Advisor</h2>
                   <p style={{fontSize:12,color:"rgba(255,255,255,.3)",lineHeight:1.6,maxWidth:560,marginBottom:16}}>Tell us your budget. We find the best pack ranked by real buyback EV — actual cash after all fees.</p>
                   <div style={{display:"flex",gap:8,marginBottom:20,flexWrap:"wrap" as const}}>
                     {[10,25,50,100,200,500].map(b=>(
                       <button key={b} className={`b-btn${budget===b?" on":""}`} onClick={()=>setBudget(b)}>${b}</button>
                     ))}
                     <button className={`b-btn${budget===null?" on":""}`} onClick={()=>setBudget(null)}>All</button>
                   </div>
                   {(budget?[budget]:[10,25,50,100]).map(b=>{
                     const recs=budgetPacks(b);
                     if(!recs.length) return null;
                     const top=recs[0],d=dec(top),sg=sig(top.evRatio);
                     return(
                       <div key={b} style={{background:"#0d1220",border:"1px solid rgba(255,255,255,.07)",borderRadius:12,padding:16,marginBottom:12}}>
                         <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:12}}>
                           <div style={{fontSize:26,fontWeight:800,color:"#00ff88",...M}}>${b}</div>
                           <div style={{flex:1}}>
                             <div style={{fontSize:9,color:"rgba(255,255,255,.3)",...M,marginBottom:2}}>BEST PICK FOR THIS BUDGET</div>
                             <div style={{fontWeight:800,fontSize:16,color:"#fff"}}>{top.name}</div>
                           </div>
                           <div style={{display:"flex",flexDirection:"column" as const,alignItems:"flex-end" as const,gap:5}}>
                             <span style={{fontWeight:800,fontSize:13,color:d.c,...M}}>{d.action}</span>
                             <span className="sig-badge" style={{color:sg.c,background:sg.bg,borderColor:sg.bd}}>{sg.label}</span>
                           </div>
                         </div>
                         <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:8,marginBottom:10}}>
                           {[["CALIBRATED EV",$x(top.evRatio),top.evRatio>=1?"#00ff88":"#ff3860"],["BUYBACK EV",$x(top.buybackEv),top.buybackEv>=1?"#00ff88":"#ff3860"],["CASH OUT",$f(safeN(top.calEv??top.avgFmv)*0.846),top.buybackEv>=1?"#00ff88":"#ff3860"],["WIN RATE",$p(top.winRate),top.winRate>=.5?"#00ff88":"#3a5068"]].map(([l,v,c])=>
                             <div key={l as string} style={{background:"#060608",borderRadius:7,padding:"8px 10px",border:"1px solid rgba(255,255,255,.07)"}}>
                               <div style={{fontSize:7,color:"rgba(255,255,255,.3)",...M,marginBottom:3}}>{l}</div>
                               <div style={{fontWeight:800,fontSize:16,color:c as string,...M}}>{v}</div>
                             </div>
                           )}
                         </div>
                         <div style={{fontSize:11,color:d.c,background:d.bg,border:`1px solid ${d.c}44`,borderRadius:7,padding:"7px 10px",marginBottom:recs.length>1?10:0}}>
                           <strong>Why:</strong> {d.reason}
                         </div>
                         {recs.length>1&&(
                           <div>
                             <div style={{fontSize:8,color:"rgba(255,255,255,.3)",...M,marginBottom:6}}>OTHER OPTIONS FOR ${b}</div>
                             <div style={{display:"flex",gap:8,flexWrap:"wrap" as const}}>
                               {recs.slice(1).map(p=>{const pd=dec(p);return(
                                 <div key={p.id} style={{background:"#060608",border:"1px solid rgba(255,255,255,.07)",borderRadius:8,padding:"7px 10px"}}>
                                   <div style={{fontWeight:700,color:"#e8edf5",marginBottom:2,fontSize:11}}>{p.name}</div>
                                   <div style={{color:pd.c,fontWeight:700,...M,fontSize:10}}>{pd.action} · {$x(p.evRatio)}</div>
                                 </div>
                               );})}
                             </div>
                           </div>
                         )}
                       </div>
                     );
                   })}
                 </div>
               ))}

               {/* ═══ PULL FEED ═══ */}
               {data&&view==="feed"&&(
                 <div style={{flex:1,overflowY:"auto",padding:10,display:"flex",flexDirection:"column",gap:6}}>
                   <div style={{padding:"6px 2px 10px",display:"flex",alignItems:"center",gap:10}}><span style={{fontFamily:"'Syne',sans-serif",fontWeight:800,fontSize:16,color:"#fff"}}>Live Pull Feed</span><span style={{fontSize:9,color:"rgba(255,255,255,.3)",fontFamily:"'Space Mono',monospace"}}>{isPro?`${Math.min(data.recentPulls.length,50)} pulls`:"8 pulls — upgrade for 50"}</span>{!isPro&&<button onClick={()=>setShowUpgrade(true)} style={{marginLeft:"auto",padding:"3px 10px",background:"rgba(0,255,136,.1)",border:"1px solid rgba(0,255,136,.25)",borderRadius:5,fontSize:9,color:"#00ff88",cursor:"pointer",fontWeight:700,...M}}>⚡ Upgrade for 50</button>}</div>
                   {(isPro ? data.recentPulls.slice(0,50) : data.recentPulls.slice(0,8)).map((pull,_pullIdx)=>{
                     const name=pull.buyer??pull.user??"anon"; const fmv=pull.fmv??0; const packId=pull.packId??""; const packObj=data.packs.find(p=>p.id===packId);
                     const packPrice=pull.packPrice??packObj?.price??50; const win=fmv>packPrice,diff=fmv-packPrice;
                     const hue=name.split("").reduce((a:number,c:string)=>a+c.charCodeAt(0),0)%360;
                     const displayTitle=pull.title??pull.cardName??pull.packName??"";
                     const timeStr=pull.txTime??pull.timestamp??""; const cardImg=pull.image??"";
                     const tier = getTier(fmv, packPrice);
                     return(
                       <div key={pull.id} className="feed-card" style={{alignItems:"center",gap:12}}>
                         {cardImg?(<img src={cardImg} alt="" style={{width:56,height:76,objectFit:"contain",borderRadius:6,flexShrink:0,background:"#0d1220"}} onError={(e)=>{(e.target as HTMLImageElement).style.display="none";}}/>)
                         :(<div style={{width:56,height:76,borderRadius:6,background:"#0d1220",border:"1px solid rgba(255,255,255,.07)",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,color:"rgba(255,255,255,.15)"}}>🃏</div>)}
                         <div style={{flex:1,minWidth:0}}>
                           <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:3,flexWrap:"wrap" as const}}>
                             <div style={{width:20,height:20,borderRadius:"50%",display:"flex",alignItems:"center",justifyContent:"center",fontSize:8,fontWeight:700,flexShrink:0,background:`hsl(${hue},25%,10%)`,border:`1px solid hsl(${hue},25%,18%)`,color:`hsl(${hue},40%,55%)`,...M}}>{name.slice(0,2).toUpperCase()}</div>
                             <span style={{fontSize:11,fontWeight:700,color:"#00cc6a"}}>@{name.slice(0,8)}</span>
                             {packObj&&<span style={{fontSize:8,color:"rgba(255,255,255,.3)",padding:"1px 5px",background:"#0d1220",border:"1px solid rgba(255,255,255,.07)",borderRadius:3,...M}}>{packObj.name}</span>}
                             {timeStr&&<span style={{fontSize:8,color:"rgba(255,255,255,.3)",marginLeft:"auto",...M}}>{ago(timeStr)} ago</span>}
                           </div>
                           <div style={{fontSize:12,fontWeight:700,color:"#fff",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" as const, marginBottom: 4}}>{displayTitle}</div>
                           <span style={{fontSize:8, fontWeight:800, color:tier.c, background:tier.bg, padding:"2px 5px", borderRadius:4, border:`1px solid ${tier.c}44`, ...M}}>{tier.label}</span>
                         </div>
                         <div style={{textAlign:"right" as const,flexShrink:0}}>
                           <div style={{fontWeight:800,fontSize:14,color:fmv>0?(win?"#00ff88":"#ff3860"):"#3a5068",...M}}>{fmv>0?$f(fmv):"—"}</div>
                           {fmv>0&&<div style={{fontSize:9,color:win?"#00cc6a":"#ff3860",marginTop:2,...M}}>{win?"+":""}{$f(diff)}</div>}
                         </div>
                       </div>
                     );
                   })}
                 </div>
               )}
             </>
          )}
        </main>
      </div>

      <div style={{padding:"4px 14px",borderTop:"1px solid rgba(255,255,255,.07)",background:"#0a0e16",textAlign:"center" as const}}>
        <span style={{fontSize:9,color:"rgba(255,255,255,.3)"}}>For educational purposes only. Not financial advice. Pack outcomes are random. Not affiliated with Courtyard.io.</span>
      </div>
    </div>
  );
}

function AppRouter(){
  const [showApp, setShowApp] = useState(false);
  const { isLoaded, isSignedIn } = useUser();
  const { openSignIn } = useClerk();

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if(p.get('checkout')==='success' || p.get('upgrade')==='1' || p.get('app')==='1') {
      setShowApp(true);
    }
  }, []);

  if(!isLoaded) return(
    <div style={{height:"100vh",background:"#030810",display:"flex",alignItems:"center",justifyContent:"center"}}>
      <div style={{fontFamily:"'Space Mono',monospace",color:"#00ff88",fontSize:12,letterSpacing:2}}>LOADING...</div>
    </div>
  );

  // THE FLICKER FIX: If signed in, instantly load the dashboard.
  if(isSignedIn) return <Dashboard/>;

  if(!showApp) return(
    <LandingPage onEnterApp={()=>{
      openSignIn({ afterSignInUrl: "/?app=1" });
    }}/>
  );

  return(
    <div style={{height:"100vh",background:"#030810",display:"flex",flexDirection:"column" as const,alignItems:"center",justifyContent:"center",gap:20,fontFamily:"'Space Mono',monospace"}}>
      <div style={{fontSize:28,fontWeight:800,color:"#fff",fontFamily:"Syne,sans-serif"}}>Sign in to continue</div>
      <div style={{fontSize:13,color:"rgba(255,255,255,.3)",marginBottom:8}}>PackPulse requires an account to access live EV data.</div>
      <SignInButton mode="modal" forceRedirectUrl="/?app=1">
        <button style={{padding:"13px 32px",background:"#00ff88",color:"#000",border:"none",borderRadius:9,fontWeight:800,fontSize:14,cursor:"pointer",fontFamily:"'Space Mono',monospace"}}>
          Sign In / Create Account →
        </button>
      </SignInButton>
      <button onClick={()=>setShowApp(false)} style={{all:"unset" as any,cursor:"pointer",fontSize:12,color:"rgba(255,255,255,.3)"}}>
        ← Back to home
      </button>
    </div>
  );
}

export default function App(){
  return(
    <ClerkProvider publishableKey={CLERK_KEY}>
      <QueryClientProvider client={queryClient}>
        <AppRouter/>
      </QueryClientProvider>
    </ClerkProvider>
  );
}
