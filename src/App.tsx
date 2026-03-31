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

function getTier(fmv: number, packPrice: number) {
  const ratio = fmv / packPrice;
  if (ratio >= 10.0) return { label: 'CHASE', c: '#ffd166', bg: 'rgba(255,209,102,.1)' };
  if (ratio >= 3.0) return { label: 'EPIC', c: '#e040fb', bg: 'rgba(224,64,251,.1)' };
  if (ratio >= 1.5) return { label: 'RARE', c: '#4f8fff', bg: 'rgba(79,143,255,.1)' };
  if (ratio >= 1.0) return { label: 'UNCOMMON', c: '#00ff88', bg: 'rgba(0,255,136,.1)' };
  return { label: 'COMMON', c: '#8898aa', bg: 'rgba(136,152,170,.1)' };
}

function dec(pack:any){
  const bb=pack.buybackEv, ev=pack.evRatio, dep=pack.depleting, rest=pack.isRestocked;
  const pullCount = pack.pullCount ?? pack.totalPulls ?? 0;

  if (pullCount < 5) return { action: "⏳ GATHERING DATA", c: "#4f8fff", bg: "rgba(79,143,255,.1)", reason: `Courtyard claims an EV of ${ev.toFixed(2)}x, but we need real pulls to verify. Do not buy blindly.` };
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

function UpgradeModal({onClose}:{onClose:()=>void}){
  const {user} = useUser();
  const [stats,setStats]   = useState<any>(null);
  const [loading,setLoading] = useState(false);
  const M={fontFamily:"'Space Mono',monospace"} as React.CSSProperties;

  useEffect(()=>{ fetch("/api/founding-stats").then(r=>r.json()).then(setStats).catch(()=>{}); },[]);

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
    } catch(e){} finally{setLoading(false);}
  };

  const price     = stats?.currentPrice ?? 29;
  const remaining = stats?.foundingRemaining ?? 21;
  const filled    = Math.max(0, 100 - remaining);
  const pct       = Math.round((filled/100)*100);

  return (
    <div onClick={onClose} style={{position:"fixed",inset:0,background:"rgba(0,0,0,.85)",zIndex:200,display:"flex",alignItems:"center",justifyContent:"center",padding:"12px"}}>
      <div onClick={e=>e.stopPropagation()} style={{background:"#0a0e16",border:"1px solid #1a2f45",borderRadius:16,width:"100%",maxWidth:440,overflow:"hidden",position:"relative"}}>
        <div style={{padding:"20px 24px", borderBottom:"1px solid #1a2f45", display:"flex", justifyContent:"space-between", alignItems:"center"}}>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <span style={{width:8,height:8,borderRadius:"50%",background:"#00ff88",display:"inline-block",boxShadow:"0 0 10px #00ff88"}}/>
            <span style={{fontSize:12,color:"#00ff88",fontWeight:800,...M,letterSpacing:1}}>PACKPULSE PRO</span>
          </div>
          <button onClick={onClose} style={{all:"unset" as any,cursor:"pointer",color:"rgba(255,255,255,.4)",fontSize:20,lineHeight:1}}>✕</button>
        </div>
        <div style={{padding:"24px", background:"linear-gradient(180deg, rgba(0,255,136,0.05) 0%, rgba(10,14,22,0) 100%)"}}>
          <div style={{display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:16}}>
            <div>
              <div style={{display:"flex", alignItems:"baseline", gap:4}}>
                <span style={{fontWeight:800,fontSize:42,color:"#fff",lineHeight:1,...M}}>${price}</span>
                <span style={{fontSize:14,color:"rgba(255,255,255,.4)",...M}}>/mo</span>
              </div>
              <div style={{fontSize:11, color:"#00ff88", fontWeight:700, marginTop:6, ...M, background:"rgba(0,255,136,.1)", display:"inline-block", padding:"3px 8px", borderRadius:4}}>✓ EARLY ACCESS RATE LOCKED</div>
            </div>
            <div style={{textAlign:"right", background:"#111827", padding:"8px 12px", borderRadius:8, border:"1px solid rgba(255,255,255,.05)"}}>
              <div style={{fontSize:9, color:"rgba(255,255,255,.4)", ...M, marginBottom:4}}>NEXT PRICE TIER</div>
              <div style={{fontSize:16, color:"#ff3860", fontWeight:700, textDecoration:"line-through", ...M}}>$49/mo</div>
            </div>
          </div>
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
        <div style={{padding:"0 24px 24px"}}>
          <div style={{fontSize:10,color:"rgba(255,255,255,.4)",letterSpacing:1.5,...M,marginBottom:12}}>EVERYTHING YOU GET</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
            {[
              {icon:"🎯",name:"Buyback EV",desc:"Real cash after fees"},{icon:"⚡",name:"Decision Engine",desc:"BUY/WAIT/SKIP signals"},
              {icon:"📈",name:"Live Charts",desc:"Track market shifts"},{icon:"🔔",name:"Push Alerts",desc:"Get notified instantly"},
              {icon:"💰",name:"Budget Advisor",desc:"Maximize your budget"},{icon:"📊",name:"Deep History",desc:"See past winning pulls"},
            ].map((f,i)=>(
              <div key={i} style={{display:"flex",gap:8,alignItems:"flex-start"}}>
                <span style={{fontSize:16,flexShrink:0}}>{f.icon}</span>
                <div style={{minWidth:0}}><div style={{fontWeight:700,fontSize:11,color:"#fff",marginBottom:2}}>{f.name}</div><div style={{fontSize:10,color:"rgba(255,255,255,.4)",lineHeight:1.3}}>{f.desc}</div></div>
              </div>
            ))}
          </div>
        </div>
        <div style={{padding:"20px 24px", borderTop:"1px solid #1a2f45", background:"#060608"}}>
          {user?(
            <button onClick={handleUpgrade} disabled={loading} style={{width:"100%",padding:"14px",background:loading?"#1a2f45":"#00ff88",color:loading?"#fff":"#000",border:"none",borderRadius:8,fontWeight:800,fontSize:14,cursor:loading?"not-allowed":"pointer",...M}}>
              {loading?"Redirecting to checkout...":`Claim Your $${price}/mo Spot →`}
            </button>
          ):(
            <SignInButton mode="modal" forceRedirectUrl="/?upgrade=1">
              <button style={{width:"100%",padding:"14px",background:"#00ff88",color:"#000",border:"none",borderRadius:8,fontWeight:800,fontSize:14,cursor:"pointer",...M}}>Sign In to Upgrade →</button>
            </SignInButton>
          )}
          <div style={{display:"flex",justifyContent:"center",gap:16,fontSize:10,color:"rgba(255,255,255,.3)",...M, marginTop:12}}><span>✓ Cancel anytime</span><span>✓ Secure via Stripe</span></div>
        </div>
      </div>
    </div>
  );
}

type HistPoint = {t:string;ev:number;buyback:number};
type HistData  = Record<string,HistPoint[]>;

function useEvHistory(){
  const [data,setData]=useState<HistData>({});
  useEffect(()=>{
    const load=async()=>{
      try{ const r=await fetch("/api/ev-history?hours=24"); if(r.ok){const j=await r.json();setData(j.data||{});} }catch{}
    };
    load(); const t=setInterval(load,120_000); return()=>clearInterval(t);
  },[]);
  return data;
}

// 📈 BULLETPROOF TRADINGVIEW CHART
function EVChart({pack, histData, w=1200, h=320}:{pack:any; histData:HistData; w?:number; h?:number}){
  const M = {fontFamily:"'Space Mono',monospace"};
  const color = evc(pack.evRatio);
  let hist = histData[pack.id] || [];

  if (!hist || hist.length < 2) {
    return (
      <div style={{height: h, display:"flex", alignItems:"center", justifyContent:"center", border:"1px dashed rgba(255,255,255,0.05)", borderRadius:8}}>
        <span style={{fontSize:11, color:"rgba(255,255,255,0.3)", ...M}}>Gathering 24h market data...</span>
      </div>
    );
  }

  const chartW = w - 50; 
  const step = Math.max(1, Math.floor(hist.length/200)); 
  const pts = hist.filter((_,i)=>i%step===0||i===hist.length-1).map(p=>p.ev);
  
  const rawMn = Math.min(...pts);
  const rawMx = Math.max(...pts);
  const padding = (rawMx - rawMn) * 0.1 || 0.005;
  const mn = rawMn - padding;
  const mx = rawMx + padding;
  const rng = mx - mn;
  
  const tx = (i:number) => i / (pts.length - 1) * chartW;
  const ty = (v:number) => h - ((v - mn) / rng) * h;
  const path = pts.map((v,i)=>`${i===0?"M":"L"}${tx(i).toFixed(1)},${ty(v).toFixed(1)}`).join(" ");
  const by = ty(1.0);

  const firstT = new Date(hist[0].t);
  const lastT = new Date(hist[hist.length-1].t);
  const fmt = (d:Date) => d.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});

  return(
    <div style={{height: h, width: "100%", position: "relative", overflow: "hidden"}}>
      <svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{display:"block", overflow:"visible"}}>
        <defs>
          <linearGradient id={`cg-${pack.id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity=".25"/>
            <stop offset="100%" stopColor={color} stopOpacity=".01"/>
          </linearGradient>
        </defs>
        
        {[0.2, 0.4, 0.6, 0.8].map(p => (
           <line key={p} x1="0" y1={h*p} x2={chartW} y2={h*p} stroke="rgba(255,255,255,.04)" strokeWidth="1"/>
        ))}

        {by>4&&by<h-4&&<line x1="0" y1={by} x2={chartW} y2={by} stroke="rgba(255,56,96,.4)" strokeWidth="1" strokeDasharray="3,3"/>}
        
        <path d={path+` L${chartW},${h} L0,${h} Z`} fill={`url(#cg-${pack.id})`}/>
        <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"/>
        
        <circle cx={tx(pts.length-1)} cy={ty(pts[pts.length-1])} r="3.5" fill={color}/>
        <circle cx={tx(pts.length-1)} cy={ty(pts[pts.length-1])} r="10" fill={color} opacity="0.3">
          <animate attributeName="r" values="3.5; 12; 3.5" dur="2s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="0.5; 0; 0.5" dur="2s" repeatCount="indefinite" />
        </circle>
        
        <text x={w-2} y={12} fontSize="11" fill="rgba(255,255,255,.4)" fontFamily="monospace" textAnchor="end">{mx.toFixed(3)}x</text>
        <text x={w-2} y={h/2 + 4} fontSize="11" fill="rgba(255,255,255,.2)" fontFamily="monospace" textAnchor="end">{((mx+mn)/2).toFixed(3)}x</text>
        <text x={w-2} y={h-4} fontSize="11" fill="rgba(255,255,255,.4)" fontFamily="monospace" textAnchor="end">{mn.toFixed(3)}x</text>
        {by>15&&by<h-15&&<text x={w-2} y={by-6} fontSize="10" fill="#ff3860" fontFamily="monospace" textAnchor="end">1.000x</text>}
        
        <text x="0" y={h-6} fontSize="11" fill="rgba(255,255,255,.2)" fontFamily="monospace" dy="-1">{fmt(firstT)}</text>
        <text x={chartW-5} y={h-6} fontSize="11" fill="rgba(255,255,255,.2)" fontFamily="monospace" textAnchor="end">{fmt(lastT)}</text>
      </svg>
    </div>
  );
}

const CSS=`
@import url('https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=Syne:wght@700;800&family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500;9..40,700&display=swap');
*{box-sizing:border-box;margin:0;padding:0}
body{background:#060608!important;color:#e8edf5;font-family:'DM Sans',system-ui,sans-serif;-webkit-font-smoothing:antialiased; overflow: hidden}
::-webkit-scrollbar{width:4px;height:4px}::-webkit-scrollbar-thumb{background:#1a2a3a;border-radius:2px}

.ld{display:inline-block;width:6px;height:6px;border-radius:50%;background:#00ff88;animation:lp 2s infinite}
@keyframes lp{0%,100%{opacity:1}50%{opacity:.25}}

/* 🔥 SMOOTH TICKER (60s) */
.ticker-track{display:flex;white-space:nowrap;animation:tick 60s linear infinite}
@keyframes tick{0%{transform:translateX(0)}100%{transform:translateX(-50%)}}

.hstat{padding:4px 12px;border:1px solid rgba(255,255,255,.07);border-radius:6px;text-align:center;flex-shrink:0;background:rgba(255,255,255,.02)}
.hstat-l{font-size:7px;color:rgba(255,255,255,.3);letter-spacing:1.5px;font-family:'Space Mono',monospace;text-transform:uppercase}
.hstat-v{font-weight:700;font-size:14px;line-height:1.3;font-family:'Syne',sans-serif}

.cat-tab{padding:5px 12px;border-radius:20px;font-size:10px;font-weight:600;cursor:pointer;border:1px solid rgba(255,255,255,.08);background:transparent;color:rgba(255,255,255,.4);font-family:'Space Mono',monospace;transition:all .15s;white-space:nowrap;flex-shrink:0;letter-spacing:.02em}
.cat-tab:hover{color:rgba(255,255,255,.8);border-color:rgba(255,255,255,.2)}
.cat-tab.on{background:rgba(0,255,136,.1);border-color:rgba(0,255,136,.35);color:#00ff88}

.tb{background:transparent;border:1px solid rgba(255,255,255,.08);border-radius:5px;padding:4px 10px;font-size:9px;color:rgba(255,255,255,.35);cursor:pointer;font-family:'Space Mono',monospace;transition:all .15s;font-weight:700;letter-spacing:.05em;white-space:nowrap}
.tb:hover{color:rgba(255,255,255,.7);border-color:rgba(255,255,255,.18)}
.tb.on{color:#00ff88;border-color:rgba(0,255,136,.35);background:rgba(0,255,136,.07)}

.sig-badge{display:inline-block;padding:3px 9px;border-radius:5px;font-size:8px;font-weight:700;letter-spacing:.8px;border:1px solid;font-family:'Space Mono',monospace;white-space:nowrap;text-transform:uppercase}

.pcard{background:#0d1220;border:1px solid rgba(255,255,255,.07);border-radius:14px;cursor:pointer;transition:all .2s cubic-bezier(.4,0,.2,1);position:relative;overflow:hidden}
.pcard:hover{border-color:rgba(255,255,255,.15);transform:translateY(-2px);box-shadow:0 12px 40px rgba(0,0,0,.6)}
.pcard-top{padding:13px 13px 10px}
.pcard-bot{border-top:1px solid rgba(255,255,255,.05);padding:10px 13px;background:rgba(0,0,0,.2)}
.pcard-stripe{position:absolute;top:0;left:0;right:0;height:2px}

.feed-card{border:1px solid rgba(255,255,255,.07);border-radius:11px;padding:11px 13px;display:flex;gap:10px;align-items:flex-start;background:#0d1220;transition:background .15s}
.feed-card:hover{background:#111827}

.b-btn{padding:6px 16px;border:1px solid rgba(255,255,255,.08);border-radius:20px;font-size:11px;cursor:pointer;background:transparent;color:rgba(255,255,255,.4);font-family:'Space Mono',monospace;transition:all .15s;font-weight:700}
.b-btn:hover{border-color:rgba(255,255,255,.2);color:rgba(255,255,255,.75)}
.b-btn.on{border-color:rgba(0,255,136,.35);color:#00ff88;background:rgba(0,255,136,.07)}

.toast-wrap{position:fixed;bottom:20px;right:20px;z-index:999;display:flex;flex-direction:column;gap:8px;pointer-events:none}
.toast{background:#0d1220;border:1px solid rgba(0,255,136,.2);border-radius:10px;padding:12px 16px;pointer-events:all;max-width:300px;animation:toastin .25s ease;backdrop-filter:blur(8px)}
@keyframes toastin{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}

@media(max-width:768px){
  .hstat{display:none}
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
    <div style={{position:"fixed",top:50,right:0,bottom:0,width:360,background:"#0a0e16",borderLeft:"1px solid rgba(255,255,255,.07)",zIndex:100,display:"flex",flexDirection:"column",transform:open?"translateX(0)":"translateX(100%)",transition:"transform .25s cubic-bezier(.4,0,.2,1)",boxShadow:open?"-4px 0 20px rgba(0,0,0,.4)":"none"}}>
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
            <button onClick={onDisableNotifs} style={{padding:"6px 10px", background:"rgba(255,56,96,.1)", border:"1px solid rgba(255,56,96,.3)", borderRadius:6, color:"#ff3860", fontSize:10, fontWeight:700, cursor:"pointer", ...M}}>Pause</button>
          </div>
        ):(
          <div style={{background:"rgba(0,255,135,.04)",border:"1px solid rgba(0,255,135,.2)",borderRadius:8,padding:"10px 12px"}}>
            <div style={{fontWeight:700,fontSize:12,color:"#00ff88",marginBottom:5}}>⚡ Enable Push Notifications</div>
            <button onClick={onEnableNotifs} style={{width:"100%",padding:"10px",background:"#00ff88",color:"#000",border:"none",borderRadius:7,fontWeight:800,fontSize:12,cursor:"pointer",...M}}>Enable Notifications →</button>
          </div>
        )}
      </div>
      <div style={{flex:1,overflowY:"auto",padding:"10px 14px",display:"flex",flexDirection:"column",gap:5}}>
        {packs.map(p=>{
          const isOn=alerts.has(p.id);
          return(
            <div key={p.id} onClick={()=>onToggle(p.id)} style={{border:`1px solid ${isOn?"rgba(0,255,135,.3)":"#122038"}`,borderRadius:8,padding:"9px 10px",cursor:"pointer",background:isOn?"rgba(0,255,135,.04)":"#0d1220",display:"flex",alignItems:"center",gap:9}}>
              <img src={packImg(p.id)} alt="" style={{width:26,height:36,objectFit:"contain"}} onError={(e)=>{(e.target as HTMLImageElement).style.display="none";}}/>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontWeight:700,fontSize:11,color:"#fff",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" as const}}>{p.name}</div>
                <div style={{fontSize:10,color:evc(p.evRatio),...M}}>{(+p.evRatio).toFixed(3)}x</div>
              </div>
              <div style={{width:36,height:20,borderRadius:10,border:`1px solid ${isOn?"rgba(0,255,135,.4)":"#122038"}`,background:isOn?"rgba(0,255,135,.12)":"#060608",position:"relative"}}>
                <div style={{position:"absolute",top:3,left:isOn?18:3,width:12,height:12,borderRadius:"50%",background:isOn?"#00ff88":"#3a5068",transition:"all .2s"}}/>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FullPackPage({sel, isPro, alerts, histData, allPulls, onClose, onUpgrade, onToggleAlert}: any){
  const M={fontFamily:"'Space Mono',monospace"} as React.CSSProperties;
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
        <button onClick={onClose} style={{padding:"8px 16px", background:"transparent", border:"1px solid rgba(255,255,255,.1)", borderRadius:8, color:"#fff", cursor:"pointer", ...M, fontSize:12}}>← Back</button>
        <img src={packImg(p.id)} alt="" style={{width:32, height:46, objectFit:"contain"}} />
        <div style={{flex:1}}>
          <h1 style={{fontSize:22, fontWeight:800, color:"#fff", margin:0, lineHeight:1}}>{p.name}</h1>
          <p style={{fontSize:11, color:"rgba(255,255,255,.4)", ...M, marginTop:4}}>${p.price} / pack · {p.pullCount??0} pulls tracked</p>
        </div>
        <button onClick={()=>onToggleAlert(p.id)} style={{padding:"8px 16px", background:hasAlert?"rgba(255,209,102,.1)":"rgba(255,255,255,.05)", border:`1px solid ${hasAlert?"rgba(255,209,102,.3)":"rgba(255,255,255,.1)"}`, borderRadius:8, color:hasAlert?"#ffd166":"#fff", cursor:"pointer", ...M, fontSize:12}}>
          {hasAlert ? "🔔 Alerts On" : "🔕 Set Alert"}
        </button>
      </div>

      {!isPro ? (
        <div style={{flex:1, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:16, padding:40, textAlign:"center" as const}}>
          <div style={{fontWeight:800, fontSize:28, color:"#fff"}}>Full Analysis is Pro</div>
          <button onClick={onUpgrade} style={{padding:"14px 24px",background:"#00ff88",border:"none",borderRadius:8,fontWeight:800,fontSize:14,color:"#000",cursor:"pointer"}}>⚡ Unlock Pro Access</button>
        </div>
      ) : (
        <div style={{padding:"24px", maxWidth:1400, margin:"0 auto", width:"100%", display:"flex", flexDirection:"column", gap:24}}>
          
          <div style={{display:"grid", gridTemplateColumns:"repeat(4, 1fr)", gap:16}}>
            <div style={{background:"#0d1220", border:`1px solid ${d.c}44`, borderRadius:12, padding:20}}>
              <div style={{fontSize:10, color:"rgba(255,255,255,.4)", ...M, marginBottom:6}}>SIGNAL</div>
              <div style={{fontSize:24, fontWeight:800, color:d.c, ...M}}>{d.action}</div>
              <div style={{fontSize:11, color:d.c, opacity:0.8, marginTop:8}}>{d.reason}</div>
            </div>
            <div style={{
               background: "linear-gradient(180deg, #0d1220 0%, #060608 100%)",
               border: `1px solid ${p.buybackEv >= 1 ? "rgba(0, 255, 136, 0.3)" : "rgba(255, 56, 96, 0.3)"}`,
               boxShadow: p.buybackEv >= 1 ? "0 0 15px rgba(0, 255, 136, 0.05)" : "none",
               borderRadius: 12, padding: 20
            }}>
              <div style={{fontSize:10, color:"#ffd166", ...M, marginBottom:6}}>CALIBRATED BUYBACK EV ★</div>
              <div style={{fontSize:28, fontWeight:800, color:bbC, textShadow: p.buybackEv >= 1 ? "0 0 10px rgba(0, 255, 136, 0.2)" : "none", ...M}}>{$x(p.buybackEv)}</div>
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

          <div style={{background:"#0d1220", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, padding:20, width: "100%"}}>
            <div style={{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:16}}>
              <h3 style={{fontSize:14, fontWeight:800, color:"#fff", margin:0, ...M}}>CALIBRATED EV TREND (24H)</h3>
            </div>
            <EVChart pack={p} histData={histData} w={1200} h={320} />
          </div>

          <div style={{display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(300px, 1fr))", gap:16}}>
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

             <div style={{background:"#0d1220", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, padding:20}}>
                 <div style={{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:20}}>
                     <h3 style={{fontSize:14, fontWeight:800, color:"#fff", margin:0, ...M}}>CALIBRATED ODDS</h3>
                     <span style={{fontSize:10, color:"#00ff88", background:"rgba(0,255,136,.1)", padding:"2px 6px", borderRadius:4, ...M}}>{total} pulls</span>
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

             <div style={{background:"#0d1220", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, padding:20}}>
                <h3 style={{fontSize:14, fontWeight:800, color:"#fff", marginBottom:12, ...M}}>POOL HEALTH MONITOR</h3>
                {p.depleting ? (
                  <div style={{background:"rgba(255,100,50,.1)", border:"1px solid #ff6432", borderRadius:8, padding:12, fontSize:12, color:"#ff6432", ...M, lineHeight:1.5}}>⚠️ POOL DEPLETING: Top-tier bucket value has dropped significantly. Waiting for restock advised.</div>
                ) : p.isRestocked ? (
                  <div style={{background:"rgba(0,255,136,.1)", border:"1px solid #00ff88", borderRadius:8, padding:12, fontSize:12, color:"#00ff88", ...M, lineHeight:1.5}}>🔥 FRESH RESTOCK: Chase card inventory recently detected. High probability window.</div>
                ) : (
                  <div style={{background:"rgba(255,255,255,.03)", border:"1px solid rgba(255,255,255,.05)", borderRadius:8, padding:12, fontSize:12, color:"#00ff88", ...M, lineHeight:1.5}}>✅ POOL HEALTHY: Top-tier drop frequency is stable. No depletion detected.</div>
                )}
             </div>
          </div>
          
          <div>
             <h3 style={{fontSize:18, fontWeight:800, color:"#fff", margin:"0 0 16px 0"}}>Recent Pull Evidence</h3>
             <div style={{display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(350px, 1fr))", gap:12}}>
                {packPulls.map((pull: any, i:number) => {
                  const tier = getTier(pull.fmv, p.price);
                  const timeStr = pull.txTime || pull.timestamp;
                  
                  return (
                    <div key={`${pull.id}-${i}`} style={{background:"#0a0e16", border:"1px solid rgba(255,255,255,.05)", borderRadius:8, padding:12, display:"flex", gap:16, alignItems:"center"}}>
                      <img src={pull.image || packImg(p.id)} alt="" style={{width:48, height:66, objectFit:"contain", borderRadius:4, background:"#060608"}} onError={(e)=>{(e.target as HTMLImageElement).style.display="none";}} />
                      <div style={{flex:1, minWidth:0}}>
                        <div style={{fontSize:13, fontWeight:700, color:"#fff", marginBottom:6, lineHeight:1.2, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}>{pull.title || "Mystery Card"}</div>
                        
                        <div style={{display:"flex", gap:8, alignItems:"center", flexWrap:"wrap"}}>
                          <span style={{fontSize:9, fontWeight:800, color:tier.c, background:tier.bg, padding:"2px 6px", borderRadius:4, border:`1px solid ${tier.c}44`, ...M}}>{tier.label}</span>
                          <span style={{fontSize:12, color:"#00ff88", fontWeight:800, ...M}}>{$f(pull.fmv)}</span>
                          {timeStr && <span style={{fontSize:10, color:"rgba(255,255,255,.4)", ...M, marginLeft:"auto"}}>{ago(timeStr)} ago</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
             </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── 🔥 BLACK BOX WIDGET ───
function BestPackCard({pack, isPro}:{pack:Pack, isPro:boolean}){
  const M={fontFamily:"'Space Mono',monospace"} as React.CSSProperties;
  const sg=sig(pack.evRatio);
  
  return(
    <div style={{background:"#0d1220",border:!isPro ? "1px solid #ffd166" : "1px solid rgba(255,255,255,.07)",borderRadius:10,padding:"10px 14px",display:"flex",alignItems:"center",gap:12}}>
      <div style={{width:38,height:54,background:"#060608",borderRadius:4,display:"flex",alignItems:"center",justifyContent:"center",overflow:"hidden",flexShrink:0, position:"relative"}}>
        <img src={packImg(pack.id)} alt="" style={{width:"100%",height:"100%",objectFit:"contain", filter: isPro ? "none" : "blur(20px) brightness(0.2)"}} />
        {!isPro && <span style={{position:"absolute", fontSize: 14}}>🔒</span>}
      </div>

      <div style={{flex:1,minWidth:0}}>
        <div style={{display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 4}}>
          <div style={{fontSize:7,color:"#00ff88",letterSpacing:1.5,...M,fontWeight:700}}>TOP PROFIT OPPORTUNITY</div>
          <span className="sig-badge" style={{color:sg.c,background:sg.bg,borderColor:sg.bd}}>{sg.label} {!isPro && " 🔒"}</span>
        </div>
        
        <div style={{fontWeight:800,fontSize:14,color:isPro?"#fff":"#ffd166",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" as const,marginBottom:6}}>
          {isPro ? pack.name : "HIDDEN ALPHA SIGNAL"}
        </div>
        
        <div style={{display:"flex",gap:16}}>
          <div>
            <div style={{fontSize:8,color:"rgba(255,255,255,.3)",...M}}>RAW EV</div>
            <div style={{fontWeight:800,fontSize:13,color:"#00ff88",...M}}>{$x(pack.evRatio)}</div>
          </div>
          <div>
            <div style={{fontSize:8,color:"rgba(255,255,255,.3)",...M}}>BUYBACK EV ★</div>
            <div style={{fontWeight:800,fontSize:13,color:pack.buybackEv >= 1 ? "#00ff88" : "#ff3860",...M}}>{$x(pack.buybackEv)}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Dashboard(){
  const {data,isLoading,refetch}=useCourtyardData();
  const {user, isLoaded:authLoaded} = useUser();
  const {openSignIn} = useClerk();
  const isPro = !!(user?.publicMetadata?.plan && user.publicMetadata.plan !== 'free');
  
  const [sort,setSort]         =useState<"ev"|"bb"|"decision"|"price">("decision");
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
              body:JSON.stringify({subscription:{endpoint:newSub.endpoint,keys:{p256dh,auth}},packIds:[],userId: user?.id,alertOnEv:true,alertOnBuyback:true,evThreshold:1.0,alertType:"all"})
            }).catch(()=>{});
          }catch(e){}
          return;
        }
        setPushSub(existingSub); setIsSubscribed(true);
        const p256dh=btoa(String.fromCharCode(...new Uint8Array(existingSub.getKey("p256dh")!)));
        const auth=btoa(String.fromCharCode(...new Uint8Array(existingSub.getKey("auth")!)));
        fetch("/api/subscribe-refresh",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({endpoint:existingSub.endpoint,p256dh,auth,userId: user?.id})
        }).catch(()=>{});
      }
    }).catch(()=>{});
  },[user?.id]);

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
      setPushSub(sub); setIsSubscribed(true); addToast("✅ Notifications enabled!","ok"); return true;
    }catch(e:any){ addToast("Setup failed — try refreshing the page","err"); return false;
    }finally{ enablingRef.current=false; }
  },[]);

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

  const saveSubscription=useCallback(async(sub:PushSubscription,packIds:string[],type:string)=>{
    try{
      const p256dh=btoa(String.fromCharCode(...new Uint8Array(sub.getKey("p256dh")!)));
      const auth=btoa(String.fromCharCode(...new Uint8Array(sub.getKey("auth")!)));
      await fetch("/api/subscribe",{ method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({ subscription:{endpoint:sub.endpoint,keys:{p256dh,auth}}, packIds, userId: user?.id, alertOnEv:true,alertOnBuyback:true,evThreshold:1.0,alertType:'all' }),
      });
    }catch{}
  },[user?.id]);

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
    const m:Record<string,string>={pkmn:"Pokémon",magic_the_gathering:"Magic",limited_drop:"Limited",sports:"Sports",comics:"TCG / Comics",onepiece:"One Piece",wildcard:"Wildcard",watches:"Watches"};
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
    return a.price-b.price;
  }):[];

  const verifiedPacks = data?.packs.filter(p => (p.pullCount ?? 0) >= 5 && p.evRatio >= 1).sort((a,b) => b.evRatio - a.evRatio) || [];
  const best = verifiedPacks.length > 0 ? verifiedPacks[0] : data?.packs[0];

  const budgetPacks=(b:number)=>data?.packs.filter(p=>p.price<=b).sort((a,c)=>decScore(c)-decScore(a)).slice(0,3)??[];

  return(
    <div style={{display:"flex",flexDirection:"column",height:"100vh",background:"#060608",color:"#e8edf5", overflow: "hidden"}}>
      <style>{CSS}</style>
      {showUpgrade&&<UpgradeModal onClose={()=>setShowUpgrade(false)}/>}
      <div className="toast-wrap">{toasts.map(t=><Toast key={t.id} msg={t.msg} type={t.type} onClose={()=>removeToast(t.id)}/>)}</div>
      <AlertPanel open={alertsOpen} onClose={()=>setAlertsOpen(false)} packs={data?.packs??[]} alerts={alerts} onToggle={toggleAlert} swStatus={swStatus} onEnableNotifs={enableNotifications} onDisableNotifs={disableNotifications} isSubscribed={isSubscribed} />

      {/* ─── ROW 1: TOP GLOBAL NAV ─── */}
      <nav className="nav" style={{height:"56px", borderBottom:"1px solid rgba(255,255,255,0.06)", background:"#0a0e16", padding:"0 20px", display:"flex", alignItems:"center", gap:"20px", flexShrink:0}}>
        <div style={{display:"flex",alignItems:"center",gap:10,flexShrink:0}}>
          <div style={{width:30,height:30,background:"#00ff88",borderRadius:8,display:"flex",alignItems:"center",justifyContent:"center",fontWeight:800,color:"#000", fontSize: 16}}>P</div>
          <div style={{fontFamily:"'Syne',sans-serif",fontWeight:800,fontSize:20,color:"#00ff88"}}>PackPulse</div>
        </div>

        {/* ─── SLOWED DOWN CENTER TICKER ─── */}
        <div style={{flex:1, overflow:"hidden", height:"36px", position: "relative", borderLeft:"1px solid rgba(255,255,255,0.06)", borderRight:"1px solid rgba(255,255,255,0.06)"}}>
          {data && data.recentPulls.length > 0 && (
            <div className="ticker-track" style={{display:"flex", alignItems:"center", height: "100%"}}>
              {[...data.recentPulls, ...data.recentPulls].map((p,i)=>(
                <div key={i} style={{display:"inline-flex",alignItems:"center",gap:8,padding:"0 24px",fontSize:11,...M}}>
                  <span style={{color:"#00ff88"}}>@{p.buyer?.slice(0,8) || "anon"}</span>
                  <span style={{color:"#fff"}}>{p.title?.slice(0,24) || "Mystery Card"}</span>
                  <span style={{color:p.fmv > (p.packPrice ?? 50) ? "#00ff88" : "#ff3860", fontWeight: 700}}>{$f(p.fmv)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ─── STATUS & PROFILE ─── */}
        <div style={{display:"flex",alignItems:"center",gap:16,flexShrink:0}}>
          <div style={{display:"flex",alignItems:"center",gap:6,padding:"4px 12px",border:"1px solid rgba(0,255,135,.2)",borderRadius:20,background:"rgba(0,255,135,.04)"}}>
            <span className="ld" style={{width:5,height:5}}/><span style={{fontSize:9,color:"#00ff88",fontWeight:700,letterSpacing:1,...M}}>{data?.isLive?"LIVE":"SAMPLE"} · {cd}s</span>
          </div>
          {authLoaded&&(user?(
            <UserButton afterSignOutUrl="/" appearance={{elements:{userButtonAvatarBox:"w-8 h-8"}}}/>
          ):(
            <SignInButton mode="modal">
              <button style={{padding:"8px 16px",background:"#00ff88",border:"none",borderRadius:6,fontSize:12,color:"#000",cursor:"pointer",fontWeight:800,...M}}>Sign In</button>
            </SignInButton>
          ))}
        </div>
      </nav>

      {/* ─── ROW 2: SUB-NAV (TOOLS + MARKETS) ─── */}
      <div style={{height:"50px", background:"#0d1220", borderBottom:"1px solid rgba(255,255,255,0.06)", display:"flex", alignItems:"center", padding:"0 20px", justifyContent:"space-between", flexShrink:0}}>
        <div style={{display:"flex", gap:8}}>
          {([["packs","⚡","EV Terminal"],["budget","💰","Budget Advisor"],["feed","📋","Pull Feed"]] as [string,string,string][]).map(([v,ico,lbl])=>(
            <button key={v} onClick={()=>{setView(v as any);setSel(null);}} style={{all:"unset",cursor:"pointer",padding:"8px 14px",borderRadius:8,fontSize:12,fontWeight:700,color:view===v?"#00ff88":"rgba(255,255,255,.4)",background:view===v?"rgba(0,255,136,.08)":"transparent", transition:"all 0.2s",...M}}>
              {ico} {lbl}
            </button>
          ))}
          <button onClick={()=>isPro?setAlertsOpen(true):setShowUpgrade(true)} style={{all:"unset",cursor:"pointer",padding:"8px 14px",fontSize:12,fontWeight:700,color:alertsOpen?"#ffd166":"rgba(255,255,255,.4)",transition:"all 0.2s",...M}}>
            🔔 EV Alerts <span style={{fontSize:8,background:"#ffd166",color:"#000",padding:"2px 4px",borderRadius:3,marginLeft:6, fontWeight: 800}}>PRO</span>
          </button>
        </div>

        <div style={{width: "1px", height: "24px", background: "rgba(255,255,255,0.06)", margin: "0 12px"}} />

        <div style={{display:"flex", gap:8, overflowX:"auto", flex:1, justifyContent:"flex-end", alignItems: "center"}}>
          <span style={{fontSize: 9, color: "rgba(255,255,255,0.3)", ...M, marginRight: 8, letterSpacing: 1, flexShrink: 0}}>MARKETS</span>
          {cats.map(c=>(
            <button key={c} className={`cat-tab${tab===c?" on":""}`} onClick={()=>setTab(c)} style={{padding:"6px 14px", fontSize:11, whiteSpace:"nowrap", flexShrink: 0}}>{catLabel(c)}</button>
          ))}
        </div>
      </div>

      {/* ─── MAIN CONTENT (FULL WIDTH) ─── */}
      <main style={{flex:1,display:"flex",flexDirection:"column",overflow:"hidden", background: "radial-gradient(ellipse at top, #0a0e16 0%, #060608 100%)"}}>
        {isLoading&&(<div style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:12}}><div style={{fontSize:32}}>⚡</div><div style={{fontSize:13,fontWeight:700,color:"rgba(255,255,255,.3)"}}>Loading live Courtyard data...</div></div>)}

        {sel ? (
           <FullPackPage sel={sel} isPro={isPro} alerts={alerts} histData={histData} allPulls={data?.recentPulls || []} onClose={()=>setSel(null)} onUpgrade={()=>setShowUpgrade(true)} onToggleAlert={toggleAlert} />
        ) : (
          <div style={{flex:1, overflowY:"auto"}}>
            
            {/* ═══ EV TERMINAL ═══ */}
            {data && view === "packs" && (
              <div style={{width: "100%"}}>
                
                {/* ─── HERO & STATS SECTION (PERFECT PROPORTIONS RESTORED) ─── */}
                <div style={{padding:"24px 24px 16px", borderBottom:"1px solid rgba(255,255,255,.07)", background:"#0a0e16", flexShrink:0}}>
                   <div style={{display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom: 20}}>
                     <div>
                        <h1 style={{fontSize:28, fontWeight:800, color:"#fff", fontFamily:"Syne", letterSpacing: "-0.5px", lineHeight: 1.1}}>Stop buying packs blind.</h1>
                        <p style={{fontSize:13, color:"rgba(255,255,255,0.4)", marginTop: 4}}>Real-time EV + real cash after fees for every <a href="https://courtyard.io" target="_blank" rel="noreferrer" style={{color:"#00ff88"}}>Courtyard.io</a> pack.</p>
                     </div>
                     <a href="https://courtyard.io" target="_blank" rel="noreferrer" style={{padding:"12px 24px",background:"#00ff88",borderRadius:10,color:"#000",fontWeight:800,fontSize:14,textDecoration:"none",boxShadow: "0 4px 20px rgba(0,255,136,0.2)", flexShrink:0}}>Rip a Pack ↗</a>
                   </div>
                   
                   {/* EXACT OLD STAT GRID - 1fr 1fr 1fr 1fr 2fr */}
                   <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr 2fr", gap:12}}>
                     {[
                       {l:"+EV PACKS",v:`${data.posEV}/${data.packs.length}`,s:"above break-even",vc:"#00ff88"},
                       {l:"BEST EV NOW",v:$x(best?.evRatio??0),s:isPro ? (best?.name ?? "—") : "HIDDEN ALPHA PACK",vc:"#00ff88"},
                       {l:"PULLS TRACKED",v:`${data.totalPulls}`,s:data.isLive?"live data":"sample",vc:"#fff"},
                       {l:"MARKET AVG EV",v:$x(data.avgEV),s:data.avgEV>=1?"Market healthy":"Below EV",vc:data.avgEV>=1?"#00ff88":"#ff3860"},
                     ].map(s=>(
                       <div key={s.l} style={{background:"#0d1220",border:"1px solid rgba(255,255,255,.07)",borderRadius:10,padding:"14px 16px"}}>
                         <div style={{fontSize:8,color:"rgba(255,255,255,.3)",letterSpacing:1.2,...M,marginBottom:4}}>{s.l}</div>
                         <div style={{fontWeight:800,fontSize:22,color:s.vc,lineHeight:1,...M}}>{s.v}</div>
                         <div style={{fontSize:10,color:"rgba(255,255,255,.3)",marginTop:4}}>{s.s}</div>
                       </div>
                     ))}
                     {best&&<BestPackCard pack={best} isPro={isPro}/>}
                   </div>
                </div>

                {/* FILTER BAR */}
                <div style={{display:"flex",alignItems:"center",gap:4,padding:"10px 24px",borderBottom:"1px solid rgba(255,255,255,.05)",background:"rgba(10,14,22,0.5)",flexWrap:"wrap" as const}}>
                  <span style={{fontSize:11,color:"rgba(255,255,255,.3)",...M,marginRight:12}}>{rows.length} packs</span>
                  <button className={`tb${flt==="all"?" on":""}`} onClick={()=>setFlt("all")}>All</button>
                  <button className={`tb${flt==="pos"?" on":""}`} onClick={()=>setFlt("pos")}>+EV Only</button>
                  <button className={`tb${flt==="neg"?" on":""}`} onClick={()=>setFlt("neg")}>−EV Only</button>
                  <div style={{width: "1px", height: "16px", background: "rgba(255,255,255,0.1)", margin: "0 12px"}} />
                  <span style={{fontSize:10,color:"rgba(255,255,255,.3)",...M}}>SORT BY</span>
                  <button className={`tb${sort==="decision"?" on":""}`} onClick={()=>setSort("decision")}>🎯 Recommended ↕</button>
                  <button className={`tb${sort==="ev"?" on":""}`} onClick={()=>setSort("ev")}>Highest EV ↕</button>
                  <button className={`tb${sort==="bb"?" on":""}`} onClick={()=>setSort("bb")}>Buyback EV ↕</button>
                  <button className={`tb${sort==="price"?" on":""}`} onClick={()=>setSort("price")}>Price ↕</button>
                </div>

                {/* THE GRID */}
                <div className="pack-grid" style={{padding: "20px 24px", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 16}}>
                   {rows.map((pack,idx)=>{
                     const sg=sig(pack.evRatio),d=dec(pack);
                     const catC=CAT_COLOR[pack.category]??"#888";
                     const isGathering = d.action.includes("GATHERING");
                     const evColor2 = isGathering ? "#3a5068" : evc(pack.evRatio);
                     
                     // 🔥 GHOST LOGIC
                     const isProUser = isPro;
                     const displayName = isProUser ? pack.name : `PRIVATE ALPHA SIGNAL #${idx+1}`;

                     return(
                       <div key={pack.id} className="pcard fi" onClick={() => isProUser ? setSel(pack) : setShowUpgrade(true)}>
                         <div className="pcard-stripe" style={{background:evColor2}}/>
                         <div className="pcard-top">
                           <div style={{display:"flex",alignItems:"flex-start",gap:12,marginBottom:14}}>
                             
                             {/* HIDE IMAGE */}
                             <div style={{width:48,height:64,borderRadius:8,overflow:"hidden",background:"#060608",border:"1px solid rgba(255,255,255,.07)",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0, position:"relative"}}>
                               <img src={packImg(pack.id)} alt="" style={{width:"100%",height:"100%",objectFit:"cover", filter: isProUser ? "none" : "blur(25px) brightness(0.15)"}} />
                               {!isProUser && <span style={{position:"absolute", fontSize: 16}}>🔒</span>}
                             </div>

                             <div style={{flex:1,minWidth:0}}>
                               <div style={{fontSize:9,color:"rgba(255,255,255,.3)",marginBottom:4,...M}}>
                                 {/* HIDE CATEGORY */}
                                 <span style={{display:"inline-block",width:6,height:6,borderRadius:"50%",background:isProUser ? catC : "#1a2a3a",marginRight:4,verticalAlign:"middle"}}/>
                                 {isProUser ? pack.category : "CONFIDENTIAL DATA"}
                               </div>
                               {/* HIDE NAME (nowrap + ellipsis) */}
                               <div style={{fontWeight:800,fontSize:15,color:isProUser?"#fff":"#ffd166",lineHeight:1.2,marginBottom:4, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis"}}>
                                  {displayName}
                               </div>
                               {/* HIDE PRICE & PULLS */}
                               <div style={{fontSize:11,color:isProUser ? "rgba(255,255,255,.4)" : "#ff3860", fontWeight: isProUser ? 400 : 800, ...M}}>
                                 {isProUser ? `$${pack.price}.00 · ${pack.pullCount??0} pulls` : "PRICE ENCRYPTED 🔒"}
                               </div>
                             </div>
                           </div>

                           <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8}}>
                             <div style={{background:"#060608",borderRadius:8,padding:"10px 12px",border:`1px solid rgba(255,255,255,.05)`}}>
                               <div style={{fontSize:8,color:"rgba(255,255,255,.3)",...M,marginBottom:4}}>EST. EV</div>
                               <div style={{fontWeight:800,fontSize:22,color:evColor2,lineHeight:1,...M}}>{$x(pack.evRatio)}</div>
                             </div>
                             <div style={{
                               background: "linear-gradient(180deg, #0d1220 0%, #060608 100%)",
                               borderRadius: 8, padding: "10px 12px",
                               border: `1px solid ${pack.buybackEv >= 1 ? "rgba(0, 255, 136, 0.3)" : "rgba(255, 56, 96, 0.3)"}`,
                               boxShadow: pack.buybackEv >= 1 ? "0 0 15px rgba(0, 255, 136, 0.05)" : "none",
                             }}>
                               <div style={{fontSize:8,color:"#ffd166",...M,marginBottom:4}}>BUYBACK EV ★</div>
                               {/* 🔥 UNHIDE BUYBACK EV */}
                               <div style={{fontWeight:800,fontSize:22,color:pack.buybackEv >= 1 ? "#00ff88" : "#ff3860",lineHeight:1,...M, textShadow: pack.buybackEv >= 1 ? "0 0 10px rgba(0, 255, 136, 0.2)" : "none"}}>{$x(pack.buybackEv)}</div>
                             </div>
                           </div>
                         </div>
                         <div className="pcard-bot" style={{background:isGathering ? "rgba(79,143,255,.05)" : "rgba(0,0,0,.2)"}}>
                            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                              {/* 🔥 UNHIDE SIGNAL */}
                              <div style={{display:"flex", alignItems:"center", gap:6}}>
                                <span style={{fontWeight:800,fontSize:14,color:d.c,...M}}>{d.action}</span>
                                {!isProUser && <span style={{fontSize:12}}>🔒</span>}
                              </div>
                              <span style={{fontSize:11,color:"rgba(255,255,255,.4)",...M}}>{isProUser ? "Analysis →" : "Unlock to Buy →"}</span>
                            </div>
                         </div>
                       </div>
                     );
                   })}
                </div>
              </div>
            )}

            {/* ═══ PREMIUM BUDGET ADVISOR (PRO LOCKED) ═══ */}
            {data && view === "budget" && !isPro && (
              <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, minHeight: "80vh" }}>
                <div style={{ background: "#0a0e16", border: "1px solid #1a2f45", borderRadius: 16, width: "100%", maxWidth: 480, overflow: "hidden" }}>
                  <div style={{ padding: "24px", borderBottom: "1px solid #1a2f45", background: "linear-gradient(180deg, rgba(0,255,136,0.05) 0%, rgba(10,14,22,0) 100%)" }}>
                    <div style={{ fontSize: 10, color: "#00ff88", fontWeight: 800, ...M, letterSpacing: 1.5, marginBottom: 8 }}>PRO FEATURE</div>
                    <h2 style={{ fontWeight: 800, fontSize: 28, color: "#fff", marginBottom: 6, fontFamily: "'Syne', sans-serif" }}>Budget Advisor</h2>
                    <p style={{ fontSize: 13, color: "rgba(255,255,255,0.5)", lineHeight: 1.5 }}>Find the absolute best pack for your wallet based on real-time buyback density.</p>
                  </div>

                  <div style={{ padding: "24px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 24 }}>
                      <div>
                        <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                          <span style={{ fontWeight: 800, fontSize: 40, color: "#fff", ...M }}>$29</span>
                          <span style={{ fontSize: 16, color: "rgba(255,255,255,.3)", ...M }}>/mo</span>
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontSize: 10, color: "#ff3860", fontWeight: 700, ...M }}>79/100 Spots Claimed</div>
                        <div style={{ height: 6, width: 140, background: "#1a2f45", borderRadius: 3, marginTop: 8, overflow: "hidden" }}>
                          <div style={{ height: "100%", width: "79%", background: "#00ff88" }} />
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 32 }}>
                      {[
                        { i: "💰", t: "Max Efficiency", d: "Packs that print cash" },
                        { i: "🎯", t: "Buyback Focus", d: "After all hidden fees" },
                        { i: "⚡", t: "Live Signals", d: "Strong Buy / Skip" },
                        { i: "💡", t: "Fee Breakdown", d: "See true costs" }
                      ].map(f => (
                        <div key={f.t} style={{ display: "flex", gap: 12 }}>
                          <span style={{ fontSize: 20 }}>{f.i}</span>
                          <div style={{textAlign: "left"}}>
                            <div style={{ fontWeight: 700, fontSize: 12, color: "#fff" }}>{f.t}</div>
                            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.4)" }}>{f.d}</div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <button onClick={() => setShowUpgrade(true)} style={{
                      width: "100%", padding: "16px", background: "#00ff88", color: "#000", border: "none", borderRadius: 8,
                      fontWeight: 800, fontSize: 15, cursor: "pointer", ...M, boxShadow: "0 4px 20px rgba(0,255,136,0.2)"
                    }}>
                      Claim Your $29/mo Spot →
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ═══ BUDGET ADVISOR (PRO UNLOCKED) ═══ */}
            {data && view === "budget" && isPro && (
                 <div style={{padding: "32px", maxWidth: "900px", margin: "0 auto"}}>
                   <h2 style={{fontWeight:800,fontSize:28,color:"#fff",marginBottom:8, fontFamily: "Syne"}}>💰 Budget Advisor</h2>
                   <p style={{fontSize:14,color:"rgba(255,255,255,.4)",lineHeight:1.6,maxWidth:600,marginBottom:24}}>Tell us your budget. We find the best pack ranked by real buyback EV — actual cash after all fees.</p>
                   <div style={{display:"flex",gap:10,marginBottom:24,flexWrap:"wrap" as const}}>
                     {[10,25,50,100,200,500].map(b=>(
                       <button key={b} className={`b-btn${budget===b?" on":""}`} onClick={()=>setBudget(b)} style={{padding: "8px 20px", fontSize: 13}}>${b}</button>
                     ))}
                     <button className={`b-btn${budget===null?" on":""}`} onClick={()=>setBudget(null)} style={{padding: "8px 20px", fontSize: 13}}>All</button>
                   </div>
                   {(budget?[budget]:[10,25,50,100]).map(b=>{
                     const recs=budgetPacks(b);
                     if(!recs.length) return null;
                     const top=recs[0],d=dec(top),sg=sig(top.evRatio);
                     return(
                       <div key={b} style={{background:"#0d1220",border:"1px solid rgba(255,255,255,.07)",borderRadius:12,padding:20,marginBottom:16}}>
                         <div style={{display:"flex",alignItems:"center",gap:16,marginBottom:16}}>
                           <div style={{fontSize:32,fontWeight:800,color:"#00ff88",...M}}>${b}</div>
                           <div style={{flex:1}}>
                             <div style={{fontSize:10,color:"rgba(255,255,255,.4)",...M,marginBottom:4}}>BEST PICK FOR THIS BUDGET</div>
                             <div style={{fontWeight:800,fontSize:20,color:"#fff"}}>{top.name}</div>
                           </div>
                           <div style={{display:"flex",flexDirection:"column" as const,alignItems:"flex-end" as const,gap:6}}>
                             <span style={{fontWeight:800,fontSize:14,color:d.c,...M}}>{d.action}</span>
                             <span className="sig-badge" style={{color:sg.c,background:sg.bg,borderColor:sg.bd, fontSize: 10, padding: "4px 8px"}}>{sg.label}</span>
                           </div>
                         </div>
                         <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:12,marginBottom:16}}>
                           {[["CALIBRATED EV",$x(top.evRatio),top.evRatio>=1?"#00ff88":"#ff3860"],["BUYBACK EV",$x(top.buybackEv),top.buybackEv>=1?"#00ff88":"#ff3860"],["CASH OUT",$f(safeN(top.calEv??top.avgFmv)*0.846),top.buybackEv>=1?"#00ff88":"#ff3860"],["WIN RATE",$p(top.winRate),top.winRate>=.5?"#00ff88":"#3a5068"]].map(([l,v,c])=>
                             <div key={l as string} style={{background:"#060608",borderRadius:8,padding:"12px 14px",border:"1px solid rgba(255,255,255,.07)"}}>
                               <div style={{fontSize:8,color:"rgba(255,255,255,.4)",...M,marginBottom:4}}>{l}</div>
                               <div style={{fontWeight:800,fontSize:20,color:c as string,...M}}>{v}</div>
                             </div>
                           )}
                         </div>
                         <div style={{fontSize:12,color:d.c,background:d.bg,border:`1px solid ${d.c}44`,borderRadius:8,padding:"10px 14px",marginBottom:recs.length>1?12:0}}>
                           <strong>Why:</strong> {d.reason}
                         </div>
                         {recs.length>1&&(
                           <div>
                             <div style={{fontSize:9,color:"rgba(255,255,255,.4)",...M,marginBottom:8}}>OTHER OPTIONS FOR ${b}</div>
                             <div style={{display:"flex",gap:10,flexWrap:"wrap" as const}}>
                               {recs.slice(1).map(p=>{const pd=dec(p);return(
                                 <div key={p.id} style={{background:"#060608",border:"1px solid rgba(255,255,255,.07)",borderRadius:8,padding:"8px 12px"}}>
                                   <div style={{fontWeight:700,color:"#e8edf5",marginBottom:4,fontSize:12}}>{p.name}</div>
                                   <div style={{color:pd.c,fontWeight:700,...M,fontSize:11}}>{pd.action} · {$x(p.evRatio)}</div>
                                 </div>
                               );})}
                             </div>
                           </div>
                         )}
                       </div>
                     );
                   })}
                 </div>
            )}

            {/* ═══ PULL FEED ═══ */}
            {data && view === "feed" && (
               <div style={{padding:"32px", maxWidth: "900px", margin: "0 auto"}}>
                 <div style={{display:"flex",alignItems:"center",gap:12, marginBottom: 20}}>
                   <span style={{fontFamily:"'Syne',sans-serif",fontWeight:800,fontSize:24,color:"#fff"}}>Live Pull Feed</span>
                   <span style={{fontSize:11,color:"rgba(255,255,255,.4)",fontFamily:"'Space Mono',monospace"}}>{isPro?`${Math.min(data.recentPulls.length,50)} pulls`:"8 pulls — upgrade for 50"}</span>
                   {!isPro&&<button onClick={()=>setShowUpgrade(true)} style={{marginLeft:"auto",padding:"8px 16px",background:"rgba(0,255,136,.1)",border:"1px solid rgba(0,255,136,.25)",borderRadius:6,fontSize:11,color:"#00ff88",cursor:"pointer",fontWeight:700,...M}}>⚡ Upgrade for 50</button>}
                 </div>
                 
                 <div style={{display:"flex", flexDirection:"column", gap:10}}>
                   {(isPro ? data.recentPulls.slice(0,50) : data.recentPulls.slice(0,8)).map((pull,_pullIdx)=>{
                     const name=pull.buyer??pull.user??"anon"; const fmv=pull.fmv??0; const packId=pull.packId??""; const packObj=data.packs.find(p=>p.id===packId);
                     const packPrice=pull.packPrice??packObj?.price??50; const win=fmv>packPrice,diff=fmv-packPrice;
                     const hue=name.split("").reduce((a:number,c:string)=>a+c.charCodeAt(0),0)%360;
                     const displayTitle=pull.title??pull.cardName??pull.packName??"";
                     const timeStr=pull.txTime??pull.timestamp??""; const cardImg=pull.image??"";
                     const tier = getTier(fmv, packPrice);
                     
                     return(
                       <div key={pull.id} className="feed-card" style={{alignItems:"center",gap:16, padding: "14px 16px"}}>
                         {cardImg?(<img src={cardImg} alt="" style={{width:56,height:76,objectFit:"contain",borderRadius:6,flexShrink:0,background:"#060608"}} onError={(e)=>{(e.target as HTMLImageElement).style.display="none";}}/>)
                         :(<div style={{width:56,height:76,borderRadius:6,background:"#060608",border:"1px solid rgba(255,255,255,.07)",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,color:"rgba(255,255,255,.15)"}}>🃏</div>)}
                         
                         <div style={{flex:1,minWidth:0}}>
                           <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6,flexWrap:"wrap" as const}}>
                             <div style={{width:22,height:22,borderRadius:"50%",display:"flex",alignItems:"center",justifyContent:"center",fontSize:8,fontWeight:700,flexShrink:0,background:`hsl(${hue},25%,10%)`,border:`1px solid hsl(${hue},25%,18%)`,color:`hsl(${hue},40%,55%)`,...M}}>{name.slice(0,2).toUpperCase()}</div>
                             <span style={{fontSize:12,fontWeight:700,color:"#00cc6a"}}>@{name.slice(0,8)}</span>
                             {packObj&&<span style={{fontSize:9,color:"rgba(255,255,255,.4)",padding:"2px 8px",background:"#0a0e16",border:"1px solid rgba(255,255,255,.07)",borderRadius:4,...M}}>{packObj.name}</span>}
                             {timeStr&&<span style={{fontSize:9,color:"rgba(255,255,255,.4)",marginLeft:"auto",...M}}>{ago(timeStr)} ago</span>}
                           </div>
                           <div style={{fontSize:15,fontWeight:700,color:"#fff",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" as const, marginBottom: 8}}>{displayTitle}</div>
                           <span style={{fontSize:9, fontWeight:800, color:tier.c, background:tier.bg, padding:"3px 8px", borderRadius:4, border:`1px solid ${tier.c}44`, ...M}}>{tier.label}</span>
                         </div>
                         
                         <div style={{textAlign:"right" as const,flexShrink:0}}>
                           <div style={{fontWeight:800,fontSize:18,color:fmv>0?(win?"#00ff88":"#ff3860"):"#3a5068",...M}}>{fmv>0?$f(fmv):"—"}</div>
                           {fmv>0&&<div style={{fontSize:11,color:win?"#00cc6a":"#ff3860",marginTop:4,...M}}>{win?"+":""}{$f(diff)}</div>}
                         </div>
                       </div>
                     );
                   })}
                 </div>
               </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

// ─── 🔥 BLACK BOX WIDGET ───
// REVERTED to exact old tight padding and gap
function BestPackCard({pack, isPro}:{pack:Pack, isPro:boolean}){
  const M={fontFamily:"'Space Mono',monospace"} as React.CSSProperties;
  const sg=sig(pack.evRatio);
  
  return(
    <div style={{background:"#0d1220",border:!isPro ? "1px solid #ffd166" : "1px solid rgba(255,255,255,.07)",borderRadius:10,padding:"10px 14px",display:"flex",alignItems:"center",gap:12}}>
      <div style={{width:38,height:54,background:"#060608",borderRadius:4,display:"flex",alignItems:"center",justifyContent:"center",overflow:"hidden",flexShrink:0, position:"relative"}}>
        <img src={packImg(pack.id)} alt="" style={{width:"100%",height:"100%",objectFit:"contain", filter: isPro ? "none" : "blur(20px) brightness(0.2)"}} />
        {!isPro && <span style={{position:"absolute", fontSize: 14}}>🔒</span>}
      </div>

      <div style={{flex:1,minWidth:0}}>
        <div style={{display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 4}}>
          <div style={{fontSize:7,color:"#00ff88",letterSpacing:1.5,...M,fontWeight:700}}>TOP PROFIT OPPORTUNITY</div>
          <span className="sig-badge" style={{color:sg.c,background:sg.bg,borderColor:sg.bd}}>{sg.label} {!isPro && " 🔒"}</span>
        </div>
        
        <div style={{fontWeight:800,fontSize:14,color:isPro?"#fff":"#ffd166",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" as const,marginBottom:6}}>
          {isPro ? pack.name : "HIDDEN ALPHA SIGNAL"}
        </div>
        
        <div style={{display:"flex",gap:16}}>
          <div>
            <div style={{fontSize:8,color:"rgba(255,255,255,.3)",...M}}>RAW EV</div>
            <div style={{fontWeight:800,fontSize:13,color:"#00ff88",...M}}>{$x(pack.evRatio)}</div>
          </div>
          <div>
            <div style={{fontSize:8,color:"rgba(255,255,255,.3)",...M}}>BUYBACK EV ★</div>
            <div style={{fontWeight:800,fontSize:13,color:pack.buybackEv >= 1 ? "#00ff88" : "#ff3860",...M}}>{$x(pack.buybackEv)}</div>
          </div>
        </div>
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
