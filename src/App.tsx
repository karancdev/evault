import { useState, useEffect, useCallback, useRef } from "react";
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

function dec(pack:Pack){
  const bb=pack.buybackEv, ev=pack.evRatio, dep=pack.depleting, rest=pack.isRestocked;
  
  if(rest && bb>=1.0) return{action:"🔥 FRESH RESTOCK",c:"#00ff88",bg:"rgba(0,255,135,.1)",reason:`Chase cards just added. Buyback EV ${(bb*100).toFixed(0)}%. Best window to pull.`};
  if(dep) return{action:"⚠️ DEPLETING — WAIT",c:"#ff6432",bg:"rgba(255,100,50,.1)",reason:`Top cards are gone. Do not pull into a depleted pool.`};
  if(bb>=1.35)return{action:"🔥 STRONG BUY",c:"#00ff88",bg:"rgba(0,255,135,.1)",reason:`Buyback EV ${(bb*100).toFixed(0)}% — you statistically profit after ALL fees`};
  if(bb>=1.1)return{action:"✅ BUY",c:"#00ff88",bg:"rgba(0,255,135,.08)",reason:`Real cash expected to exceed pack price after all fees`};
  if(bb>=0.95)return{action:"⚡ CONSIDER",c:"#ffd166",bg:"rgba(255,209,102,.08)",reason:`FMV positive but buyback is near breakeven — expect variance`};
  if(ev>=1.0)return{action:"🕐 WAIT",c:"#a0a8c0",bg:"rgba(160,168,192,.06)",reason:`FMV positive but buyback is negative. Wait for restock.`};
  return          {action:"❌ SKIP",c:"#ff3860",bg:"rgba(255,56,96,.07)",reason:`Negative expected value. Buyback and EV below 1x.`};
}

function evc(ev:number){return ev>=1.3?"#00ff88":ev>=1.0?"#4fd8a0":ev>=0.9?"#ffd166":"#ff3860";}

function urlBase64ToUint8Array(b64:string){
  const b=b64.replace(/-/g,"+").replace(/_/g,"/");
  const raw=atob(b.padEnd(b.length+(4-b.length%4)%4,"="));
  return Uint8Array.from([...raw].map(c=>c.charCodeAt(0)));
}

// ─── Upgrade Modal ────────────────────────────────────────────────────────────
function UpgradeModal({onClose}:{onClose:()=>void}){
  const {user} = useUser();
  const [stats,setStats]   = useState<any>(null);
  const [loading,setLoading] = useState(false);
  const [isStatsLoading, setIsStatsLoading] = useState(true); // Added loading state
  const M={fontFamily:"'Space Mono',monospace"} as React.CSSProperties;

  useEffect(()=>{
    fetch("/api/founding-stats")
      .then(r=>r.json())
      .then(d => {
        setStats(d);
        setIsStatsLoading(false);
      })
      .catch(()=>setIsStatsLoading(false));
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

  const price     = stats?.currentPrice; // Removed default 19
  const remaining = stats?.foundingRemaining ?? 25;
  const tier      = stats?.currentTier ?? 'early';
  const filled    = Math.max(0, 100 - remaining);
  const pct       = Math.round((filled/100)*100);
  const isFounding= tier==='early';

  const tierMap:{[k:string]:{label:string;next:string;nextPrice:number}} = {
    early:    {label:"EARLY ACCESS",  next:"Growth ($49/mo)",    nextPrice:49},
    growth:   {label:"GROWTH",        next:"Standard ($99/mo)",  nextPrice:99},
    standard: {label:"STANDARD",      next:"",                   nextPrice:0},
  };
  const tm = tierMap[tier] ?? tierMap.early;

  return(
    <div onClick={onClose} style={{position:"fixed",inset:0,background:"rgba(0,0,0,.85)",zIndex:200,display:"flex",alignItems:"center",justifyContent:"center",padding:"12px"}}>
      <div onClick={e=>e.stopPropagation()} style={{background:"#0a0e16",border:"1px solid #1a2f45",borderRadius:16,width:"100%",maxWidth:400,maxHeight:"92vh",overflowY:"auto",position:"relative"}}>

        {/* ── Header row ── */}
        <div style={{padding:"16px 18px 12px",borderBottom:"1px solid #0e1e30",display:"flex",alignItems:"center",justifyContent:"space-between",position:"sticky",top:0,background:"#0a0e16",zIndex:1}}>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <span style={{width:6,height:6,borderRadius:"50%",background:"#00ff88",display:"inline-block"}}/>
            <span style={{fontSize:10,color:"#00ff88",fontWeight:700,...M,letterSpacing:.5}}>PACKPULSE PRO</span>
          </div>
          <button onClick={onClose} style={{all:"unset" as any,cursor:"pointer",color:"rgba(255,255,255,.3)",fontSize:16,lineHeight:1}}>✕</button>
        </div>

        {/* ── Price + bar ── */}
        <div style={{padding:"14px 18px",borderBottom:"1px solid #0e1e30"}}>
          <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:10}}>
            {isStatsLoading ? (
              <div className="skeleton-text" style={{width: 80, height: 40}} />
            ) : (
              <span style={{fontWeight:800,fontSize:38,color:"#00ff88",lineHeight:1,...M}}>${Math.round(price ?? 29)}</span>
            )}
            <div>
              <div style={{fontSize:11,color:"rgba(255,255,255,.3)"}}>/month</div>
              {isFounding && !isStatsLoading && <div style={{fontSize:9,color:"#ffd166",...M}}>FOUNDING — locked for life</div>}
            </div>
            {isFounding && !isStatsLoading && <div style={{marginLeft:"auto",background:"rgba(255,209,102,.08)",border:"1px solid rgba(255,209,102,.2)",borderRadius:8,padding:"5px 10px",textAlign:"center" as const}}>
              <div style={{fontSize:8,color:"rgba(255,255,255,.3)",...M}}>NEXT PRICE</div>
              <div style={{fontSize:13,fontWeight:800,color:"#ffd166",...M}}>${tm.nextPrice}/mo</div>
            </div>}
          </div>
          {isFounding && (
            <>
              <div style={{display:"flex",justifyContent:"space-between",fontSize:9,marginBottom:4,...M}}>
                <span style={{color:"rgba(255,255,255,.3)"}}>{isStatsLoading ? "..." : filled}/100 early access spots claimed</span>
                <span style={{color:remaining<=5?"#ff3860":"#ffd166",fontWeight:700}}>{isStatsLoading ? "..." : remaining} left</span>
              </div>
              <div style={{height:4,background:"#122038",borderRadius:2,overflow:"hidden"}}>
                <div style={{height:"100%",width:`${isStatsLoading ? 0 : pct}%`,background:"#00ff88",borderRadius:2, transition: 'width 0.5s ease'}}/>
              </div>
            </>
          )}
        </div>

        {/* ── Features 2-col grid ── */}
        <div style={{padding:"12px 18px",borderBottom:"1px solid #0e1e30"}}>
          <div style={{fontSize:8,color:"rgba(255,255,255,.3)",letterSpacing:1.5,...M,marginBottom:8}}>WHAT YOU UNLOCK</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6}}>
            {[
              {icon:"🎯",name:"Buyback EV",desc:"Real cash after all fees"},
              {icon:"⚡",name:"BUY/WAIT/SKIP",desc:"Data-backed signal every pack"},
              {icon:"📈",name:"EV Charts",desc:"TradingView-style history"},
              {icon:"🔔",name:"Push Alerts",desc:"Works when browser is closed"},
              {icon:"💰",name:"Budget Advisor",desc:"Best pack for your budget"},
              {icon:"📊",name:"Full Pull Feed",desc:"All 50 live pulls + images"},
            ].map((f,i)=>(
              <div key={i} style={{background:"#0d1220",border:"1px solid rgba(255,255,255,.07)",borderRadius:8,padding:"8px 10px",display:"flex",gap:7,alignItems:"flex-start"}}>
                <span style={{fontSize:14,flexShrink:0}}>{f.icon}</span>
                <div style={{minWidth:0}}>
                  <div style={{fontWeight:700,fontSize:10,color:"#fff",marginBottom:1}}>{f.name}</div>
                  <div style={{fontSize:9,color:"rgba(255,255,255,.3)",lineHeight:1.3}}>{f.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ── CTA ── */}
        <div style={{padding:"14px 18px"}}>
          {user?(
            <button onClick={handleUpgrade} disabled={loading || isStatsLoading}
              style={{width:"100%",padding:"13px",background:(loading || isStatsLoading)?"#1a2a3a":"#00ff88",color:"#000",border:"none",borderRadius:10,fontWeight:800,fontSize:14,cursor:(loading || isStatsLoading)?"not-allowed":"pointer",...M,marginBottom:10}}>
              {isStatsLoading ? "Calculating Offer..." : (loading ? "Redirecting..." : (isFounding ? `Lock In $${Math.round(price ?? 29)}/mo Early Access →` : `Get Pro — $${Math.round(price ?? 29)}/mo →`))}
            </button>
          ):(
            <SignInButton mode="modal" forceRedirectUrl="/?upgrade=1">
              <button style={{width:"100%",padding:"13px",background:"#00ff88",color:"#000",border:"none",borderRadius:10,fontWeight:800,fontSize:14,cursor:"pointer",...M,marginBottom:10}}>
                Sign In to Upgrade →
              </button>
            </SignInButton>
          )}
          <div style={{display:"flex",justifyContent:"space-between",fontSize:8,color:"rgba(255,255,255,.3)",...M}}>
            <span>✓ Cancel anytime</span>
            <span>✓ Instant access</span>
            <span>✓ Secure payment</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ... (Rest of your component logic like ProGate, useEvHistory, Spark, EVChart) ...

// ─── CSS ─────────────────────────────────────────────────────────────────────
const CSS=`
@import url('https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=Syne:wght@700;800&family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500;9..40,700&display=swap');
*{box-sizing:border-box;margin:0;padding:0}
body{background:#060608!important;color:#e8edf5;font-family:'DM Sans',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
::-webkit-scrollbar{width:3px;height:3px}::-webkit-scrollbar-thumb{background:#1a2a3a;border-radius:2px}

/* SKELETON SHIMMER */
.skeleton-text {
  background: #1a2f45;
  background-image: linear-gradient(90deg, #1a2f45 0px, #253a52 40px, #1a2f45 80px);
  background-size: 200px 100%;
  animation: shimmer 1.5s infinite linear;
  border-radius: 4px;
  display: inline-block;
}
@keyframes shimmer {
  0% { background-position: -200px 0; }
  100% { background-position: 200px 0; }
}

/* ... (Rest of your existing CSS) ... */
.ld{display:inline-block;width:6px;height:6px;border-radius:50%;background:#00ff88;animation:lp 2s infinite}
@keyframes lp{0%,100%{opacity:1}50%{opacity:.25}}
.ticker-wrap{background:#0a0e16;border-bottom:1px solid rgba(255,255,255,.06);height:32px;display:flex;align-items:center;overflow:hidden;flex-shrink:0}
/* (Keep the rest of your original CSS exactly as it was) */
`;

// ... (Keep the rest of your App.tsx file exactly as it was) ...
