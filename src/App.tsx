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
  if (pullCount < 5) return { action: "⏳ GATHERING DATA", c: "#4f8fff", bg: "rgba(79,143,255,.1)", reason: `Analyzing live drops...` };
  if(rest && bb>=1.0) return{action:"🔥 FRESH RESTOCK",c:"#00ff88",bg:"rgba(0,255,135,.1)",reason:`Chase cards recently refreshed.`};
  if(dep) return{action:"⚠️ DEPLETING",c:"#ff6432",bg:"rgba(255,100,50,.1)",reason:`Top-tier cards pulled. Wait.`};
  if(bb>=1.35)return{action:"🔥 STRONG BUY",c:"#00ff88",bg:"rgba(0,255,135,.1)",reason:`Profit margin exceeding 35% after fees.`};
  if(bb>=1.1)return{action:"✅ BUY",c:"#00ff88",bg:"rgba(0,255,135,.08)",reason:`Calibrated positive after buyback cut.`};
  if(bb>=0.95)return{action:"⚡ CONSIDER",c:"#ffd166",bg:"rgba(255,209,102,.08)",reason:`Marginal value - expect variance.`};
  return {action:"❌ SKIP",c:"#ff3860",bg:"rgba(255,56,96,.07)",reason:`Negative expected value.`};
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
              <div style={{fontSize:11, color:"#00ff88", fontWeight:700, marginTop:6, ...M, background:"rgba(0,255,136,.1)", display:"inline-block", padding:"3px 8px", borderRadius:4}}>
                ✓ EARLY ACCESS RATE LOCKED
              </div>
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
        <div style={{padding:"20px 24px", borderTop:"1px solid #1a2f45", background:"#060608"}}>
          {user?(
            <button onClick={handleUpgrade} disabled={loading}
              style={{width:"100%",padding:"14px",background:loading?"#1a2f45":"#00ff88",color:loading?"#fff":"#000",border:"none",borderRadius:8,fontWeight:800,fontSize:14,cursor:loading?"not-allowed":"pointer",...M}}>
              {loading?"Redirecting...":`Claim Your $${price}/mo Spot →`}
            </button>
          ):(
            <SignInButton mode="modal" forceRedirectUrl="/?upgrade=1">
              <button style={{width:"100%",padding:"14px",background:"#00ff88",color:"#000",border:"none",borderRadius:8,fontWeight:800,fontSize:14,cursor:"pointer",...M}}>
                Sign In to Upgrade →
              </button>
            </SignInButton>
          )}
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

// 📈 UPGRADED EV CHART WITH TIMEFRAME SUPPORT
function EVChart({pack,histData, w=290, h=88, tf="1h"}:{pack:any;histData:HistData; w?:number; h?:number; tf?:string}){
  const color=evc(pack.evRatio);
  let hist=histData[pack.id] || [];

  if (hist.length > 0) {
      const now = new Date().getTime();
      let ms = 60 * 60 * 1000;
      if (tf === "4h") ms = 4 * 60 * 60 * 1000;
      if (tf === "12h") ms = 12 * 60 * 60 * 1000;
      if (tf === "1D") ms = 24 * 60 * 60 * 1000;
      hist = hist.filter(p => now - new Date(p.t).getTime() <= ms);
  }

  if(!hist||hist.length<2){
    return(<svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} style={{display:"block", width:"100%"}}>
      <rect width={w} height={h} fill="none"/>
      <text x={w/2} y={h/2} textAnchor="middle" fontSize="11" fill="#1e3a50" fontFamily="monospace">GATHERING REAL-TIME DATA...</text>
      <line x1="0" y1={h/2} x2={w} y2={h/2} stroke="#122038" strokeWidth="1" strokeDasharray="4,4"/>
    </svg>);
  }

  const step=Math.max(1,Math.floor(hist.length/60));
  const pts=hist.filter((_,i)=>i%step===0||i===hist.length-1).map(p=>p.ev);
  const mn=Math.min(...pts)*0.98,mx=Math.max(...pts)*1.02,rng=mx-mn||0.1;
  const tx=(i:number)=>i/(pts.length-1)*w;
  const ty=(v:number)=>h-(v-mn)/rng*h;
  const path=pts.map((v,i)=>`${i===0?"M":"L"}${tx(i).toFixed(1)},${ty(v).toFixed(1)}`).join(" ");
  const by=ty(1.0);

  return(<svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} style={{display:"block",overflow:"visible", width:"100%"}}>
    <defs>
      <linearGradient id={`cg-${pack.id}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={color} stopOpacity=".2"/>
        <stop offset="100%" stopColor={color} stopOpacity=".01"/>
      </linearGradient>
    </defs>
    {by>4&&by<h-4&&<line x1="0" y1={by} x2={w} y2={by} stroke="rgba(255,255,255,.1)" strokeWidth="1" strokeDasharray="3,3"/>}
    <path d={path+` L${w},${h} L0,${h} Z`} fill={`url(#cg-${pack.id})`}/>
    <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"/>
    <circle cx={tx(pts.length-1)} cy={ty(pts[pts.length-1])} r="3" fill={color}/>
    <text x="3" y="12" fontSize="9" fill="rgba(255,255,255,.2)" fontFamily="monospace">{mx.toFixed(3)}x</text>
    <text x="3" y={h-4} fontSize="9" fill="rgba(255,255,255,.2)" fontFamily="monospace">{mn.toFixed(3)}x</text>
  </svg>);
}

const CSS=`
@import url('https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=Syne:wght@700;800&family=DM+Sans:wght@400;500;700&display=swap');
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

.cat-tab{padding:5px 13px;border-radius:20px;font-size:10px;font-weight:600;cursor:pointer;border:1px solid rgba(255,255,255,.08);background:transparent;color:rgba(255,255,255,.35);font-family:'Space Mono',monospace;transition:all .15s;white-space:nowrap}
.cat-tab:hover{color:rgba(255,255,255,.7);border-color:rgba(255,255,255,.15)}
.cat-tab.on{background:rgba(0,255,136,.1);border-color:rgba(0,255,136,.35);color:#00ff88}

.tb{background:transparent;border:1px solid rgba(255,255,255,.08);border-radius:5px;padding:4px 10px;font-size:9px;color:rgba(255,255,255,.35);cursor:pointer;font-family:'Space Mono',monospace;transition:all .15s;font-weight:700}
.tb:hover{color:rgba(255,255,255,.7);border-color:rgba(255,255,255,.18)}
.tb.on{color:#00ff88;border-color:rgba(0,255,136,.35);background:rgba(0,255,136,.07)}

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

.tf-btn{background:transparent;border:1px solid rgba(255,255,255,.05);color:rgba(255,255,255,.3);padding:4px 8px;font-size:10px;border-radius:4px;cursor:pointer;font-family:'Space Mono',monospace}
.tf-btn.on{color:#00ff88;background:rgba(0,255,136,.1);border-color:rgba(0,255,136,.2)}

.toast-wrap{position:fixed;bottom:20px;right:20px;z-index:999;display:flex;flex-direction:column;gap:8px;pointer-events:none}
.toast{background:#0d1220;border:1px solid rgba(0,255,136,.2);border-radius:10px;padding:12px 16px;pointer-events:all;max-width:300px;animation:toastin .25s ease;backdrop-filter:blur(8px)}
@keyframes toastin{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}

.fi{animation:fi .2s ease both}
@keyframes fi{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.si{animation:si .2s ease both}
@keyframes si{from{opacity:0;transform:translateX(14px)}to{opacity:1;transform:none}}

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
      </div>
    </>
  );
}

function FullPackPage({sel, isPro, alerts, histData, onClose, onUpgrade, onToggleAlert}: any){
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
        <button onClick={onClose} style={{padding:"8px 16px", background:"transparent", border:"1px solid rgba(255,255,255,.1)", borderRadius:8, color:"#fff", cursor:"pointer", ...M, fontSize:11}}>← BACK</button>
        <div style={{flex:1}}>
          <h1 style={{fontSize:20, fontWeight:800, color:"#fff", margin:0}}>{p.name}</h1>
          <p style={{fontSize:10, color:"rgba(255,255,255,.4)", ...M}}>${p.price} · {p.pullCount??0} pulls tracked</p>
        </div>
        <button onClick={()=>onToggleAlert(p.id)} style={{padding:"8px 16px", background:hasAlert?"rgba(255,209,102,.1)":"rgba(255,255,255,.05)", border:`1px solid ${hasAlert?"rgba(255,209,102,.3)":"rgba(255,255,255,.1)"}`, borderRadius:8, color:hasAlert?"#ffd166":"#fff", cursor:"pointer", ...M, fontSize:11}}>
          {hasAlert ? "🔔 ALERTS ON" : "🔕 SET ALERT"}
        </button>
        <a href={`https://courtyard.io/vending-machine/${p.id}`} target="_blank" rel="noreferrer" style={{padding:"8px 16px", background:"#00ff88", borderRadius:8, color:"#000", fontWeight:800, textDecoration:"none", ...M, fontSize:11}}>RIP PACK ↗</a>
      </div>

      {!isPro ? (
        <div style={{flex:1, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", padding:40, textAlign:"center"}}>
          <h2 style={{fontWeight:800, fontSize:28, color:"#fff", marginBottom:12}}>Deep Analysis is Pro</h2>
          <p style={{fontSize:14, color:"rgba(255,255,255,.4)", maxWidth:400, marginBottom:32}}>Unlock calibrated drop rates, permanent pool health monitoring, and full timeframe charts.</p>
          <div style={{width:"100%", maxWidth:400, background:"rgba(0,255,136,.05)", border:"1px solid rgba(0,255,136,.2)", borderRadius:12, padding:20}}>
             <div style={{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12}}>
                <span style={{fontSize:11, color:"#00ff88", fontWeight:800, ...M}}>EARLY ACCESS TIER</span>
                <span style={{fontSize:24, fontWeight:800, color:"#fff", ...M}}>$29<span style={{fontSize:12, color:"rgba(255,255,255,.4)"}}>/mo</span></span>
             </div>
             <div style={{height:6,background:"#1a2f45",borderRadius:3,overflow:"hidden", marginBottom:16}}>
                <div style={{height:"100%",width:"79%",background:"#00ff88",borderRadius:3}}/>
             </div>
             <button onClick={onUpgrade} style={{width:"100%",padding:"14px",background:"#00ff88",border:"none",borderRadius:8,fontWeight:800,fontSize:14,color:"#000",cursor:"pointer", ...M}}>⚡ UPGRADE NOW</button>
             <p style={{fontSize:10,color:"rgba(255,255,255,.3)",marginTop:12,...M}}>21 spots left at this rate · Locked for life</p>
          </div>
        </div>
      ) : (
        <div style={{padding:"24px", maxWidth:1200, margin:"0 auto", width:"100%", display:"flex", flexDirection:"column", gap:20}}>
          <div style={{display:"grid", gridTemplateColumns:"repeat(4, 1fr)", gap:12}}>
            <div style={{background:"#0d1220", border:`1px solid ${d.c}44`, borderRadius:12, padding:20}}>
              <div style={{fontSize:9, color:"rgba(255,255,255,.4)", ...M, marginBottom:6}}>VALUE SIGNAL</div>
              <div style={{fontSize:22, fontWeight:800, color:d.c, ...M}}>{d.action}</div>
              <div style={{fontSize:10, color:d.c, opacity:0.7, marginTop:6}}>{d.reason}</div>
            </div>
            <div style={{background:"#0d1220", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, padding:20}}>
              <div style={{fontSize:9, color:"#ffd166", ...M, marginBottom:6}}>CALIBRATED BUYBACK EV ★</div>
              <div style={{fontSize:26, fontWeight:800, color:bbC, ...M}}>{$x(p.buybackEv)}</div>
              <div style={{fontSize:10, color:"rgba(255,255,255,0.4)", marginTop:6}}>Actual Cash: {$f(cashOut)}</div>
            </div>
            <div style={{background:"#0d1220", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, padding:20}}>
              <div style={{fontSize:9, color:"rgba(255,255,255,.4)", ...M, marginBottom:6}}>CALIBRATED FMV EV</div>
              <div style={{fontSize:26, fontWeight:800, color:evColor2, ...M}}>{$x(p.evRatio)}</div>
              <div style={{fontSize:10, color:"rgba(255,255,255,0.4)", marginTop:6}}>Market Value: {$f(p.calEv ?? p.avgFmv)}</div>
            </div>
            <div style={{background:"#0d1220", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, padding:20}}>
              <div style={{fontSize:9, color:"rgba(255,255,255,.4)", ...M, marginBottom:6}}>WIN RATE</div>
              <div style={{fontSize:26, fontWeight:800, color:"#fff", ...M}}>{$p(p.winRate)}</div>
              <div style={{fontSize:10, color:"rgba(255,255,255,0.4)", marginTop:6}}>{total} pulls analyzed</div>
            </div>
          </div>

          <div style={{display:"grid", gridTemplateColumns:"2fr 1fr", gap:16}}>
            <div style={{background:"#0d1220", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, padding:20}}>
              <div style={{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:16}}>
                <h3 style={{fontSize:12, fontWeight:800, color:"rgba(255,255,255,0.5)", ...M}}>CALIBRATED EV TREND</h3>
                <div style={{display:"flex", gap:4}}>
                  {["1h", "4h", "12h", "1D"].map(t => (
                    <button key={t} onClick={()=>setTf(t)} className={`tf-btn${tf===t?" on":""}`}>{t}</button>
                  ))}
                </div>
              </div>
              <EVChart pack={p} histData={histData} w={800} h={260} tf={tf} />
            </div>

            <div style={{display:"flex", flexDirection:"column", gap:16}}>
                <div style={{background:"#0d1220", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, padding:20}}>
                   <h3 style={{fontSize:12, fontWeight:800, color:"rgba(255,255,255,0.5)", marginBottom:16, ...M}}>TRUE FEE BREAKDOWN</h3>
                   <div style={{display:"flex", flexDirection:"column", gap:12, ...M, fontSize:12}}>
                     <div style={{display:"flex", justifyContent:"space-between", color:"rgba(255,255,255,.4)"}}><span>Pack Price + Markup</span><span>{$f(trueCost)}</span></div>
                     <div style={{display:"flex", justifyContent:"space-between", color:"#00ff88"}}><span>Average FMV Pulled</span><span>{$f(p.calEv ?? p.avgFmv)}</span></div>
                     <div style={{display:"flex", justifyContent:"space-between", color:"#ff3860"}}><span>Total Fees (16%)</span><span>-{$f(safeN(p.calEv ?? p.avgFmv) * 0.154)}</span></div>
                     <div style={{height:1, background:"rgba(255,255,255,.05)", margin:"4px 0"}}/>
                     <div style={{display:"flex", justifyContent:"space-between", color:bbC, fontWeight:800, fontSize:16}}><span>CASH IN HAND</span><span>{$f(cashOut)}</span></div>
                   </div>
                </div>

                <div style={{background:"#0d1220", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, padding:20}}>
                    <h3 style={{fontSize:12, fontWeight:800, color:"rgba(255,255,255,0.5)", marginBottom:16, ...M}}>CALIBRATED ODDS</h3>
                    <div style={{display:"flex", flexDirection:"column", gap:10}}>
                        {odds.map((t) => (
                            <div key={t.label}>
                                <div style={{display:"flex", justifyContent:"space-between", fontSize:10, ...M, marginBottom:4}}>
                                    <span style={{color:t.color, fontWeight:700}}>{t.label}</span>
                                    <span style={{color:"#fff"}}>{total > 0 ? ((t.count/total)*100).toFixed(1) : "0"}%</span>
                                </div>
                                <div style={{height:4, background:"#1a2f45", borderRadius:2, overflow:"hidden"}}>
                                    <div style={{width:`${total > 0 ? (t.count/total)*100 : 0}%`, background:t.color, borderRadius:2}}/>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* 🛡️ PERMANENT POOL HEALTH MONITOR */}
                <div style={{background:"#0d1220", border:"1px solid rgba(255,255,255,.07)", borderRadius:12, padding:20}}>
                   <h3 style={{fontSize:12, fontWeight:800, color:"rgba(255,255,255,0.5)", marginBottom:12, ...M}}>POOL HEALTH MONITOR</h3>
                   {p.depleting ? (
                     <div style={{background:"rgba(255,100,50,.1)", border:"1px solid #ff6432", borderRadius:8, padding:10, fontSize:11, color:"#ff6432", ...M}}>⚠️ POOL DEPLETING: Top-tier bucket value has dropped significantly. Waiting for restock advised.</div>
                   ) : p.isRestocked ? (
                     <div style={{background:"rgba(0,255,136,.1)", border:"1px solid #00ff88", borderRadius:8, padding:10, fontSize:11, color:"#00ff88", ...M}}>🔥 FRESH RESTOCK: Chase card inventory recently detected. High probability window.</div>
                   ) : (
                     <div style={{background:"rgba(255,255,255,.03)", border:"1px solid rgba(255,255,255,.05)", borderRadius:8, padding:10, fontSize:11, color:"#00ff88", ...M}}>✅ POOL HEALTHY: Top-tier drop frequency is stable. No depletion detected.</div>
                   )}
                </div>
            </div>
          </div>

          <div>
             <h3 style={{fontSize:16, fontWeight:800, color:"#fff", marginBottom:16}}>Recent Pull Evidence</h3>
             <div style={{display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(320px, 1fr))", gap:12}}>
                {packPulls.map((pull: any, i:number) => {
                  const tier = getTier(pull.fmv, p.price);
                  return (
                    <div key={`${pull.id}-${i}`} style={{background:"#0a0e16", border:"1px solid rgba(255,255,255,.05)", borderRadius:8, padding:12, display:"flex", gap:12, alignItems:"center"}}>
                      <img src={pull.image || packImg(p.id)} alt="" style={{width:44, height:60, objectFit:"contain", borderRadius:4}} />
                      <div style={{flex:1}}>
                        <div style={{fontSize:12, fontWeight:700, color:"#fff", marginBottom:4, lineHeight:1.2}}>{pull.title || "Mystery Card"}</div>
                        <div style={{display:"flex", gap:8, alignItems:"center"}}>
                          <span style={{fontSize:8, fontWeight:800, color:tier.c, background:tier.bg, padding:"2px 5px", borderRadius:4, border:`1px solid ${tier.c}33`, ...M}}>{tier.label}</span>
                          <span style={{fontSize:11, color:"#00ff88", fontWeight:800, ...M}}>{$f(pull.fmv)}</span>
                          <span style={{fontSize:9, color:"rgba(255,255,255,.3)", ...M, marginLeft:"auto"}}>{ago(pull.txTime)}</span>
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

function Dashboard(){
  const {data,isLoading,refetch}=useCourtyardData();
  const {user, isLoaded:authLoaded} = useUser();
  const {openSignIn} = useClerk();
  const isPro = !!(user?.publicMetadata?.plan && user.publicMetadata.plan !== 'free');
  const [sort,setSort]=useState<"ev"|"bb"|"decision"|"wr"|"price">("decision");
  const [showUpgrade,setShowUpgrade] = useState(false);
  const [tab,setTab]=useState("all");
  const histData=useEvHistory();
  const [view,setView]=useState<"packs"|"feed"|"budget">("packs");
  const [alertsOpen,setAlertsOpen]=useState(false);
  const [flt,setFlt]=useState<"all"|"pos"|"neg">("all");
  const [sel,setSel]=useState<Pack|null>(null);
  const [cd,sCd]=useState(30);
  const [toasts,setToasts]=useState<{id:number;msg:string;type:"ok"|"warn"|"err"}[]>([]);
  const toastId=useRef(0);
  const M={fontFamily:"'Space Mono',monospace"} as React.CSSProperties;

  const [alerts,setAlerts]=useState<Set<string>>(new Set());
  const [swStatus,setSwStatus]=useState<"unknown"|"granted"|"denied"|"unsupported">("unknown");
  const [pushSub,setPushSub]=useState<PushSubscription|null>(null);
  const [isSubscribed,setIsSubscribed]=useState(false);

  const addToast=(msg:string,type:"ok"|"warn"|"err"="ok")=>{
    const id=++toastId.current;
    setToasts(t=>[...t,{id,msg,type}]);
  };
  const removeToast=(id:number)=>setToasts(t=>t.filter(x=>x.id!==id));

  useEffect(() => {
    if (data && data.packs) {
      const params = new URLSearchParams(window.location.search);
      const packId = params.get('pack');
      if (packId && !sel) {
        const target = data.packs.find(p => p.id === packId);
        if (target) setSel(target);
      }
    }
  }, [data, sel]);

  useEffect(()=>{
    if(!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").then(async reg=>{
      const p=Notification.permission;
      setSwStatus(p==="granted"?"granted":p==="denied"?"denied":"unknown");
      const existingSub=await reg.pushManager.getSubscription();
      if(existingSub){ setPushSub(existingSub); setIsSubscribed(true); }
    });
  },[]);

  const enableNotifications=useCallback(async():Promise<boolean>=>{
    const perm=await Notification.requestPermission();
    if(perm!=="granted") return false;
    setSwStatus("granted");
    const reg=await navigator.serviceWorker.ready;
    const sub=await reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:urlBase64ToUint8Array(VAPID_PUBLIC_KEY) });
    setPushSub(sub); setIsSubscribed(true); addToast("Notifications Active","ok"); return true;
  },[]);

  const disableNotifications = useCallback(async () => {
    const sub = await pushSub;
    if (sub) { await sub.unsubscribe(); setPushSub(null); setIsSubscribed(false); setSwStatus("unknown"); addToast("Notifications Paused", "ok"); }
  }, [pushSub]);

  const toggleAlert=useCallback(async(id:string)=>{
    if(swStatus!=="granted"){ setAlertsOpen(true); return; }
    const next=new Set(alerts); next.has(id)?next.delete(id):next.add(id);
    setAlerts(next);
  },[alerts,swStatus]);

  useEffect(()=>{
    const t=setInterval(()=>sCd(c=>{if(c<=1){refetch();return 30;}return c-1;}),1000);
    return()=>clearInterval(t);
  },[refetch]);

  function decScore(p:Pack){
    const d=dec(p);
    if(d.action.includes("GATHERING")) return -1;
    return d.action.includes("STRONG")?6:d.action.includes("✅")?5:d.action.includes("⚡")?4:d.action.includes("WAIT")?2:1;
  }

  const cats=data?["all",...Array.from(new Set(data.packs.map(p=>p.category)))] :["all"];
  const rows:Pack[]=data?[...data.packs].filter(p=>tab==="all"||p.category===tab).filter(p=>flt==="pos"?p.evRatio>=1:flt==="neg"?p.evRatio<1:true).sort((a,b)=>{
    if (sort==="decision") return decScore(b) - decScore(a);
    if (sort==="ev") return b.evRatio - a.evRatio;
    if (sort==="bb") return b.buybackEv - a.buybackEv;
    if (sort==="wr") return b.winRate - a.winRate;
    return a.price-b.price;
  }):[];

  return(
    <div style={{display:"flex",flexDirection:"column",height:"100vh",background:"#060608",color:"#e8edf5"}}>
      <style>{CSS}</style>
      {showUpgrade&&<UpgradeModal onClose={()=>setShowUpgrade(false)}/>}
      <div className="toast-wrap">{toasts.map(t=><Toast key={t.id} msg={t.msg} type={t.type} onClose={()=>removeToast(t.id)}/>)}</div>
      <AlertPanel open={alertsOpen} onClose={()=>setAlertsOpen(false)} packs={data?.packs??[]} alerts={alerts} onToggle={toggleAlert} swStatus={swStatus} onEnableNotifs={enableNotifications} onDisableNotifs={disableNotifications} isSubscribed={isSubscribed} />

      {data&&data.recentPulls.length>0&&(
        <div className="ticker-wrap">
          <div className="ticker-lbl"><span className="ld"/>LIVE PULLS</div>
          <div className="ticker-track">
            {[...data.recentPulls,...data.recentPulls].map((p,i)=>{
              const name = p.buyer ?? p.user ?? "anon";
              const title = p.title ?? p.cardName ?? "Mystery Card";
              const fmv = p.fmv ?? 0;
              const packPrice = p.packPrice ?? 50;
              const win = fmv > packPrice;
              const diff = fmv - packPrice;
              return(
                <div key={`${p.id}-${i}`} className="ticker-item">
                  <span style={{color:"rgba(255,255,255,.3)",fontSize:9}}>@{name.slice(0,8)}</span>
                  <span style={{color:"#fff"}}>{title.slice(0,20)}</span>
                  <span style={{color:win?"#00ff88":"#ff3860",fontWeight:800}}>{$f(fmv)}</span>
                  <span style={{color:win?"rgba(0,255,135,.5)":"rgba(255,56,96,.5)",fontSize:9}}>({win?"+":""}{$f(diff)})</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <nav className="nav">
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <div style={{width:28,height:28,borderRadius:6,background:"#00ff88",display:"flex",alignItems:"center",justifyContent:"center",fontWeight:900,color:"#000"}}>P</div>
          <div style={{fontFamily:"'Syne',sans-serif",fontWeight:800,fontSize:18,color:"#00ff88"}}>PackPulse</div>
        </div>
        <div style={{marginLeft:12,padding:"2px 8px",background:"rgba(0,255,136,.05)",border:"1px solid rgba(0,255,136,.2)",borderRadius:20,fontSize:8,color:"#00ff88",fontWeight:700,...M}}>LIVE · {cd}s</div>
        {data&&[
          {l:"+EV PACKS",v:`${data.posEV}/${data.packs.length}`,c:"#00ff88"},
          {l:"AVG MARKET EV",v:$x(data.avgEV),c:data.avgEV>=1?"#00ff88":"#ff3860"},
        ].map(s=>(
          <div key={s.l} className="hstat">
            <div className="hstat-l">{s.l}</div>
            <div className="hstat-v" style={{color:s.c}}>{s.v}</div>
          </div>
        ))}
        <div style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:12}}>
           {!isPro&&<button onClick={()=>setShowUpgrade(true)} style={{padding:"6px 12px",background:"rgba(0,255,136,.1)",border:"1px solid #00ff88",borderRadius:6,fontSize:10,color:"#00ff88",fontWeight:700,cursor:"pointer",...M}}>⚡ UPGRADE</button>}
           {authLoaded ? <UserButton afterSignOutUrl="/"/> : null}
        </div>
      </nav>

      <div style={{flex:1,display:"flex",overflow:"hidden"}}>
        <aside style={{width:200,borderRight:"1px solid rgba(255,255,255,.07)",background:"#0a0e16",display:"flex",flexDirection:"column"}}>
          <div style={{padding:"12px 14px 4px",fontSize:7,color:"rgba(255,255,255,.3)",letterSpacing:1.5,...M}}>WORKSPACE</div>
          <button className={`sb-btn${view==="packs"?" on":""}`} onClick={()=>{setView("packs"); setSel(null);}}>⚡ EV Terminal</button>
          <button className={`sb-btn${alertsOpen?" on":""}`} onClick={()=>isPro?setAlertsOpen(true):setShowUpgrade(true)}>🔔 Alerts {isSubscribed&&"•"}</button>
          <div style={{padding:"12px 14px 4px",fontSize:7,color:"rgba(255,255,255,.3)",letterSpacing:1.5,...M}}>MARKETS</div>
          {cats.map(c=>(
            <button key={c} className={`sb-btn${tab===c?" on":""}`} onClick={()=>{setTab(c); setSel(null);}}>{c.toUpperCase()}</button>
          ))}
        </aside>

        <main style={{flex:1,display:"flex",flexDirection:"column",overflow:"hidden"}}>
          {sel ? (
             <FullPackPage sel={sel} isPro={isPro} alerts={alerts} histData={histData} onClose={()=>setSel(null)} onUpgrade={()=>setShowUpgrade(true)} onToggleAlert={toggleAlert} />
          ) : (
            <div style={{flex:1,display:"flex",flexDirection:"column",overflow:"hidden"}}>
              <div style={{display:"flex",alignItems:"center",gap:4,padding:"12px 16px",borderBottom:"1px solid rgba(255,255,255,.07)",background:"#0a0e16",flexWrap:"wrap"}}>
                <span style={{fontSize:9,color:"rgba(255,255,255,.3)",...M,marginRight:8}}>{rows.length} PACKS</span>
                <button className={`tb${flt==="all"?" on":""}`} onClick={()=>setFlt("all")}>All</button>
                <button className={`tb${flt==="pos"?" on":""}`} onClick={()=>setFlt("pos")}>+EV</button>
                <button className={`tb${flt==="neg"?" on":""}`} onClick={()=>setFlt("neg")}>−EV</button>
                <span style={{fontSize:8,color:"rgba(255,255,255,.3)",marginLeft:16,...M}}>SORT BY</span>
                <button className={`tb${sort==="decision"?" on":""}`} onClick={()=>setSort("decision")}>🎯 Recommended</button>
                <button className={`tb${sort==="ev"?" on":""}`} onClick={()=>setSort("ev")}>EV Ratio</button>
                <button className={`tb${sort==="bb"?" on":""}`} onClick={()=>setSort("bb")}>Buyback EV</button>
              </div>

              <div style={{flex:1,overflowY:"auto",padding:16}}>
                <div style={{display:"grid", gridTemplateColumns:"repeat(auto-fill, minmax(280px, 1fr))", gap:16}}>
                  {rows.map(p=>{
                    const d = dec(p);
                    return (
                    <div key={p.id} className="pcard fi" onClick={()=>setSel(p)}>
                      <div className="pcard-stripe" style={{background:evc(p.evRatio)}}/>
                      <div style={{padding:16}}>
                        <div style={{display:"flex",justifyContent:"space-between",marginBottom:12}}>
                          <div>
                            <div style={{fontSize:8,color:"rgba(255,255,255,.3)",...M,marginBottom:4}}>{p.category.toUpperCase()}</div>
                            <div style={{fontWeight:800,fontSize:15,color:"#fff"}}>{p.name}</div>
                          </div>
                          <div style={{textAlign:"right"}}>
                             <div style={{fontSize:14,fontWeight:800,color:"#fff"}}>${p.price}</div>
                             <div style={{fontSize:8,color:"rgba(255,255,255,.3)",...M}}>{p.pullCount} PULLS</div>
                          </div>
                        </div>
                        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                          <div style={{background:"#060608",padding:10,borderRadius:8,border:"1px solid rgba(255,255,255,.05)"}}>
                            <div style={{fontSize:8,color:"rgba(255,255,255,.3)",...M,marginBottom:2}}>CALIBRATED EV</div>
                            <div style={{fontSize:20,fontWeight:800,color:evc(p.evRatio),...M}}>{$x(p.evRatio)}</div>
                          </div>
                          <div style={{background:"#060608",padding:10,borderRadius:8,border:`1px solid ${isPro && p.buybackEv >= 1 ? 'rgba(0,255,136,.2)' : 'rgba(255,255,255,.05)'}`}}>
                            <div style={{fontSize:8,color:"#ffd166",...M,marginBottom:2}}>BUYBACK EV ★</div>
                            <div style={{fontSize:20,fontWeight:800,color:p.buybackEv>=1?"#00ff88":"#ff3860",...M}}>{isPro?$x(p.buybackEv):"🔒 PRO"}</div>
                          </div>
                        </div>
                      </div>
                      <div className="pcard-bot" style={{display:"flex",justifyContent:"space-between",alignItems:"center",background:"rgba(0,0,0,0.3)"}}>
                         <span style={{fontSize:11,fontWeight:800,color:d.c,...M}}>{d.action}</span>
                         <span style={{fontSize:9,color:"rgba(255,255,255,0.3)",...M}}>Click to Analyze →</span>
                      </div>
                    </div>
                  )})}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function AppRouter(){
  const [showApp, setShowApp] = useState(false);
  const { isLoaded, isSignedIn } = useUser();
  const { openSignIn } = useClerk();
  useEffect(() => { if(isSignedIn) setShowApp(true); }, [isSignedIn]);
  if(!isLoaded) return <div style={{height:"100vh",background:"#060608",display:"flex",alignItems:"center",justifyContent:"center",color:"#00ff88",fontFamily:"monospace"}}>LOADING...</div>;
  if(!showApp) return <LandingPage onEnterApp={()=>{ if(isSignedIn) setShowApp(true); else openSignIn({afterSignInUrl:"/?app=1"}); }}/>;
  return <Dashboard/>;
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
