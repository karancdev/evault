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
  const [isStatsLoading, setIsStatsLoading] = useState(true);
  const M={fontFamily:"'Space Mono',monospace"} as React.CSSProperties;

  useEffect(()=>{
    fetch("/api/founding-stats")
      .then(r=>r.json())
      .then(d=>{setStats(d); setIsStatsLoading(false);})
      .catch(()=>{setIsStatsLoading(false);});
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

  const price     = stats?.currentPrice;
  const remaining = stats?.foundingRemaining ?? 25;
  const tier      = stats?.currentTier ?? 'early';
  const filled    = Math.max(0, 100 - remaining);
  const pct       = Math.round((filled/100)*100);
  const isFounding= tier==='early';

  const tm = { early: {next:"Growth ($49/mo)", nextPrice:49}, growth:{next:"Standard ($99/mo)", nextPrice:99}, standard:{next:"", nextPrice:0} }[tier as 'early'|'growth'|'standard'] ?? {nextPrice: 49};

  return(
    <div onClick={onClose} style={{position:"fixed",inset:0,background:"rgba(0,0,0,.85)",zIndex:200,display:"flex",alignItems:"center",justifyContent:"center",padding:"12px"}}>
      <div onClick={e=>e.stopPropagation()} style={{background:"#0a0e16",border:"1px solid #1a2f45",borderRadius:16,width:"100%",maxWidth:400,maxHeight:"92vh",overflowY:"auto",position:"relative"}}>
        <div style={{padding:"16px 18px 12px",borderBottom:"1px solid #0e1e30",display:"flex",alignItems:"center",justifyContent:"space-between",position:"sticky",top:0,background:"#0a0e16",zIndex:1}}>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <span style={{width:6,height:6,borderRadius:"50%",background:"#00ff88",display:"inline-block"}}/>
            <span style={{fontSize:10,color:"#00ff88",fontWeight:700,...M,letterSpacing:.5}}>PACKPULSE PRO</span>
          </div>
          <button onClick={onClose} style={{all:"unset" as any,cursor:"pointer",color:"rgba(255,255,255,.3)",fontSize:16,lineHeight:1}}>✕</button>
        </div>

        <div style={{padding:"14px 18px",borderBottom:"1px solid #0e1e30"}}>
          <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:10}}>
            {isStatsLoading ? (
              <div className="skeleton-text" style={{width: 85, height: 38, borderRadius: 8}} />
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
                <span style={{color:"rgba(255,255,255,.3)"}}>{isStatsLoading ? "..." : filled}/100 spots claimed</span>
                <span style={{color:remaining<=5?"#ff3860":"#ffd166",fontWeight:700}}>{isStatsLoading ? "..." : remaining} left</span>
              </div>
              <div style={{height:4,background:"#122038",borderRadius:2,overflow:"hidden"}}>
                <div style={{height:"100%",width:`${isStatsLoading ? 0 : pct}%`,background:"#00ff88",borderRadius:2, transition:'width 0.6s ease'}}/>
              </div>
            </>
          )}
        </div>

        <div style={{padding:"12px 18px",borderBottom:"1px solid #0e1e30"}}>
          <div style={{fontSize:8,color:"rgba(255,255,255,.3)",letterSpacing:1.5,...M,marginBottom:8}}>WHAT YOU UNLOCK</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6}}>
            {[
              {icon:"🎯",name:"Buyback EV",desc:"Real cash after fees"},
              {icon:"⚡",name:"SIGNAL ENGINE",desc:"Data-backed decisions"},
              {icon:"📈",name:"EV Charts",desc:"Price history tracking"},
              {icon:"🔔",name:"Push Alerts",desc:"Alerts when +EV"},
              {icon:"💰",name:"Budget Advisor",desc:"Best pick for you"},
              {icon:"📊",name:"Full Feed",desc:"50 live pulls + images"},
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

        <div style={{padding:"14px 18px"}}>
          {user?(
            <button onClick={handleUpgrade} disabled={loading || isStatsLoading}
              style={{width:"100%",padding:"13px",background:(loading || isStatsLoading)?"#1a2a3a":"#00ff88",color:"#000",border:"none",borderRadius:10,fontWeight:800,fontSize:14,cursor:(loading || isStatsLoading)?"not-allowed":"pointer",...M,marginBottom:10}}>
              {isStatsLoading ? "Calculating Offer..." : (loading ? "Redirecting..." : `Lock In $${Math.round(price ?? 29)}/mo Rate →`)}
            </button>
          ):(
            <SignInButton mode="modal" forceRedirectUrl="/?upgrade=1">
              <button style={{width:"100%",padding:"13px",background:"#00ff88",color:"#000",border:"none",borderRadius:10,fontWeight:800,fontSize:14,cursor:"pointer",...M,marginBottom:10}}>Sign In to Upgrade →</button>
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

// ─── Component Helpers ────────────────────────────────────────────────────────
function ProGate({children, onUpgrade}:{children:React.ReactNode; onUpgrade:()=>void}){
  const {user,isLoaded} = useUser();
  if(!isLoaded) return null;
  const isPro = user?.publicMetadata?.plan && user.publicMetadata.plan !== 'free';
  if(isPro) return <>{children}</>;
  return(
    <div onClick={onUpgrade} style={{cursor:"pointer",position:"relative",filter:"blur(2px)",pointerEvents:"none",userSelect:"none"}}>
      {children}
      <div style={{position:"absolute",inset:0,background:"rgba(6,13,24,.7)",display:"flex",alignItems:"center",justifyContent:"center",borderRadius:8,pointerEvents:"all"}}>
        <span style={{fontSize:10,color:"#00ff88",fontWeight:700,fontFamily:"'Space Mono',monospace"}}>🔒 PRO</span>
      </div>
    </div>
  );
}

type HistPoint = {t:string;ev:number;buyback:number};
type HistData  = Record<string,HistPoint[]>;
function useEvHistory(){
  const [data,setData]=useState<HistData>({});
  useEffect(()=>{
    const load=async()=>{ try{ const r=await fetch("/api/ev-history?hours=24"); if(r.ok){const j=await r.json();setData(j.data||{});} }catch{} };
    load(); const t=setInterval(load,120_000); return()=>clearInterval(t);
  },[]);
  return data;
}

function Spark({packId, trend, color, w=64, h=20, histData}:{packId:string; trend:"up"|"down"|"flat"; color:string; w?:number; h?:number; histData:HistData}){
  const hist=histData[packId];
  let points:number[];
  if(hist&&hist.length>=2){ points=hist.slice(-20).map(p=>p.ev); } 
  else { points = trend==="up"?[1,0.65,0.3,0.05]:trend==="down"?[0.05,0.3,0.65,1]:[0.5,0.4,0.6,0.5]; }
  const mn=Math.min(...points), mx=Math.max(...points), rng=mx-mn||0.01;
  const lastY=h-(points[points.length-1]-mn)/rng*h;
  return(<svg width={w} height={h} style={{display:"block",flexShrink:0}}>
    <polyline points={points.map((v,i)=>`${(i/(points.length-1))*w},${h-(v-mn)/rng*h}`).join(" ")} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round"/>
    <circle cx={w} cy={lastY} r="2.5" fill={color}/>
  </svg>);
}

function EVChart({pack,histData}:{pack:Pack;histData:HistData}){
  const color=evc(pack.evRatio); const hist=histData[pack.id]; const W=290,H=88;
  if(!hist||hist.length<2){ return(<svg width={W} height={H}><text x={W/2} y={H/2} textAnchor="middle" fontSize="9" fill="#1e3a50" fontFamily="monospace">Loading history...</text></svg>); }
  const pts=hist.map(p=>p.ev); const mn=Math.min(...pts)*0.97, mx=Math.max(...pts)*1.03, rng=mx-mn||0.1;
  const tx=(i:number)=>i/(pts.length-1)*W; const ty=(v:number)=>H-(v-mn)/rng*H;
  const path=pts.map((v,i)=>`${i===0?"M":"L"}${tx(i).toFixed(1)},${ty(v).toFixed(1)}`).join(" ");
  return(<svg width={W} height={H} style={{display:"block",overflow:"visible"}}>
    <path d={path+` L${W},${H} L0,${H} Z`} fill={color} fillOpacity=".1"/>
    <path d={path} fill="none" stroke={color} strokeWidth="2"/>
  </svg>);
}

// ─── CSS ─────────────────────────────────────────────────────────────────────
const CSS=`
@import url('https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=Syne:wght@700;800&family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500;9..40,700&display=swap');
*{box-sizing:border-box;margin:0;padding:0}
body{background:#060608!important;color:#e8edf5;font-family:'DM Sans',sans-serif;-webkit-font-smoothing:antialiased}

.skeleton-text {
  background: #1a2f45;
  background-image: linear-gradient(90deg, #1a2f45 0px, #253a52 40px, #1a2f45 80px);
  background-size: 200px 100%;
  animation: shimmer 1.5s infinite linear;
}
@keyframes shimmer { 0% { background-position: -200px 0; } 100% { background-position: 200px 0; } }

.ld{display:inline-block;width:6px;height:6px;border-radius:50%;background:#00ff88;animation:lp 2s infinite}
@keyframes lp{0%,100%{opacity:1}50%{opacity:.25}}
.ticker-wrap{background:#0a0e16;border-bottom:1px solid rgba(255,255,255,.06);height:32px;display:flex;align-items:center;overflow:hidden}
.ticker-lbl{padding:0 14px;font-size:9px;font-weight:700;color:#00ff88;letter-spacing:2px;font-family:'Space Mono',monospace;border-right:1px solid rgba(255,255,255,.06);height:100%;display:flex;align-items:center;gap:6px}
.ticker-track{display:flex;white-space:nowrap;animation:tick 60s linear infinite}
.ticker-item{display:inline-flex;align-items:center;gap:8px;padding:0 18px;font-size:10px;border-right:1px solid rgba(255,255,255,.04);height:32px;font-family:'Space Mono',monospace}
@keyframes tick{0%{transform:translateX(0)}100%{transform:translateX(-50%)}}

.nav{height:48px;display:flex;align-items:center;padding:0 16px;gap:10px;border-bottom:1px solid rgba(255,255,255,.06);background:#0a0e16}
.hstat{padding:4px 12px;border:1px solid rgba(255,255,255,.07);border-radius:6px;text-align:center;background:rgba(255,255,255,.02)}
.hstat-l{font-size:7px;color:rgba(255,255,255,.3);letter-spacing:1.5px;font-family:'Space Mono',monospace;text-transform:uppercase}
.hstat-v{font-weight:700;font-size:14px;line-height:1.3;font-family:'Syne',sans-serif}

.sb-btn{all:unset;display:flex;align-items:center;gap:8px;padding:8px 14px;font-size:11px;font-weight:500;border-left:2px solid transparent;cursor:pointer;color:rgba(255,255,255,.35);width:100%;transition:all .15s}
.sb-btn:hover{color:rgba(255,255,255,.75);background:rgba(255,255,255,.03)}
.sb-btn.on{color:#e8edf5;border-left-color:#00ff88;background:rgba(0,255,136,.04)}

.cat-tab{padding:5px 13px;border-radius:20px;font-size:10px;font-weight:600;cursor:pointer;border:1px solid rgba(255,255,255,.08);background:transparent;color:rgba(255,255,255,.35);font-family:'Space Mono',monospace;transition:all .15s}
.cat-tab.on{background:rgba(0,255,136,.1);border-color:rgba(0,255,136,.35);color:#00ff88}

.tb{background:transparent;border:1px solid rgba(255,255,255,.08);border-radius:5px;padding:4px 10px;font-size:9px;color:rgba(255,255,255,.35);cursor:pointer;font-family:'Space Mono',monospace}
.tb.on{color:#00ff88;border-color:rgba(0,255,136,.35);background:rgba(0,255,136,.07)}

.sig-badge{display:inline-block;padding:3px 9px;border-radius:5px;font-size:8px;font-weight:700;letter-spacing:.8px;border:1px solid;font-family:'Space Mono',monospace;text-transform:uppercase}
.pack-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px;padding:12px}

.pcard{background:#0d1220;border:1px solid rgba(255,255,255,.07);border-radius:14px;cursor:pointer;transition:all .2s;position:relative;overflow:hidden}
.pcard:hover{border-color:rgba(255,255,255,.15);transform:translateY(-2px)}
.pcard.sel{border-color:rgba(0,255,136,.4)}
.pcard-top{padding:13px}
.pcard-bot{border-top:1px solid rgba(255,255,255,.05);padding:10px 13px;background:rgba(0,0,0,.2)}
.pcard-stripe{position:absolute;top:0;left:0;right:0;height:2px}

.bell{all:unset;cursor:pointer;width:28px;height:28px;border:1px solid rgba(255,255,255,.08);border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:13px}
.bell.on{border-color:rgba(255,209,102,.5);background:rgba(255,209,102,.08)}

.detail-panel{width:0;flex-shrink:0;border-left:1px solid rgba(255,255,255,.06);background:#0a0e16;display:flex;flex-direction:column;overflow:hidden;transition:width .22s}
.detail-panel.open{width:336px}
.dp-scroll{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px}
.dp-sec{background:#0d1220;border:1px solid rgba(255,255,255,.07);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:8px}
.dp-lbl{font-size:8px;letter-spacing:1.5px;color:rgba(255,255,255,.3);font-family:'Space Mono',monospace;text-transform:uppercase}
.dp-2{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.dp-tile{background:rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.06);border-radius:8px;padding:9px 10px}
.dp-tl{font-size:8px;color:rgba(255,255,255,.3);letter-spacing:1px;display:block;margin-bottom:4px;font-family:'Space Mono',monospace}
.dp-tv{font-family:'Space Mono',monospace;font-weight:700;font-size:15px;line-height:1}
.fee-t{width:100%;font-size:10px;border-collapse:collapse;font-family:'Space Mono',monospace}
.fee-t td{padding:6px 0;border-bottom:1px solid rgba(255,255,255,.05);color:rgba(255,255,255,.4)}
.fee-t tr.tot td{color:#e8edf5;font-weight:700;border:none}
.dp-x{all:unset;cursor:pointer;color:rgba(255,255,255,.3);width:24px;height:24px;border:1px solid rgba(255,255,255,.08);border-radius:5px;display:flex;align-items:center;justify-content:center;font-size:11px}

.feed-card{border:1px solid rgba(255,255,255,.07);border-radius:11px;padding:11px 13px;display:flex;gap:10px;background:#0d1220}
.b-btn{padding:6px 16px;border:1px solid rgba(255,255,255,.08);border-radius:20px;font-size:11px;cursor:pointer;background:transparent;color:rgba(255,255,255,.4);font-family:'Space Mono',monospace}
.b-btn.on{border-color:rgba(0,255,136,.35);color:#00ff88;background:rgba(0,255,136,.07)}

.toast-wrap{position:fixed;bottom:20px;right:20px;z-index:999;display:flex;flex-direction:column;gap:8px}
.toast{background:#0d1220;border:1px solid rgba(0,255,136,.2);border-radius:10px;padding:12px 16px;backdrop-filter:blur(8px)}

@media(max-width:768px){
  .nav{padding:0 10px;height:52px}
  .hstat{display:none}
  .pack-grid{grid-template-columns:1fr 1fr;gap:8px;padding:8px}
  .detail-panel.open{position:fixed;inset:0;width:100%!important;z-index:200}
  aside{display:none}
  .ticker-wrap{display:none}
}
@media(max-width:480px){ .pack-grid{grid-template-columns:1fr} }
`;

// ─── Toast ────────────────────────────────────────────────────────────────────
function Toast({msg,type,onClose}:{msg:string;type:"ok"|"warn"|"err";onClose:()=>void}){
  useEffect(()=>{const t=setTimeout(onClose,2500);return()=>clearTimeout(t);},[onClose]);
  const colors={ok:"#00ff88",warn:"#ffd166",err:"#ff3860"};
  const icons={ok:"✅",warn:"⚠️",err:"❌"};
  return(<div className="toast" style={{borderColor:`${colors[type]}44`}}>
    <div style={{display:"flex",alignItems:"center",gap:10}}>
      <span style={{fontSize:16}}>{icons[type]}</span>
      <div style={{flex:1,fontSize:11,color:"#e8edf5",lineHeight:1.5}}>{msg}</div>
      <button onClick={onClose} style={{all:"unset" as any,cursor:"pointer",color:"rgba(255,255,255,.3)",fontSize:14,paddingLeft:8}}>✕</button>
    </div>
  </div>);
}

// ─── Alert Panel ─────────────────────────────────────────────────────────────
function AlertPanel({ open, onClose, packs, alerts, onToggle, swStatus, onEnableNotifs, isSubscribed }:{
  open:boolean; onClose:()=>void; packs:Pack[]; alerts:Set<string>; onToggle:(id:string)=>void; swStatus:string; onEnableNotifs:()=>Promise<boolean>; isSubscribed:boolean;
}){
  const M={fontFamily:"'Space Mono',monospace"} as React.CSSProperties;
  return(
    <div style={{position:"fixed",top:80,right:0,bottom:0,width:360,background:"#0a0e16",borderLeft:"1px solid rgba(255,255,255,.07)",zIndex:100,display:"flex",flexDirection:"column",transform:open?"translateX(0)":"translateX(100%)",transition:"transform .25s"}}>
      <div style={{padding:"13px 16px",borderBottom:"1px solid rgba(255,255,255,.07)",display:"flex",alignItems:"center",gap:10}}>
        <div style={{flex:1}}>
          <div style={{fontWeight:800,fontSize:15,color:"#fff"}}>🔔 EV Alerts</div>
          <div style={{fontSize:9,color:"rgba(255,255,255,.3)",marginTop:2,...M}}>{isSubscribed?"Active — watching Courtyard every 60s":"Get notified when packs go +EV"}</div>
        </div>
        <button onClick={onClose} style={{all:"unset" as any,cursor:"pointer",color:"rgba(255,255,255,.3)",fontSize:11}}>✕</button>
      </div>
      <div style={{padding:"10px 14px",borderBottom:"1px solid rgba(255,255,255,.07)"}}>
        {swStatus==="granted"&&isSubscribed?(
          <div style={{background:"rgba(0,255,135,.04)",border:"1px solid rgba(0,255,135,.18)",borderRadius:8,padding:"9px 12px",display:"flex",alignItems:"center",gap:9}}>
            <span className="ld" style={{width:6,height:6}}/>
            <div style={{fontWeight:700,fontSize:11,color:"#00ff88"}}>Notifications Active</div>
          </div>
        ):(
          <button onClick={onEnableNotifs} style={{width:"100%",padding:"10px",background:"#00ff88",color:"#000",border:"none",borderRadius:7,fontWeight:800,fontSize:12,cursor:"pointer",...M}}>Enable Notifications →</button>
        )}
      </div>
      <div style={{flex:1,overflowY:"auto",padding:"10px 14px",display:"flex",flexDirection:"column",gap:5}}>
        {packs.map(p=>(
          <div key={p.id} onClick={()=>onToggle(p.id)} style={{border:`1px solid ${alerts.has(p.id)?"rgba(0,255,135,.3)":"#122038"}`,borderRadius:8,padding:"9px 10px",cursor:"pointer",background:alerts.has(p.id)?"rgba(0,255,135,.04)":"#0d1220",display:"flex",alignItems:"center",gap:9}}>
            <div style={{flex:1,minWidth:0}}><div style={{fontWeight:700,fontSize:11,color:"#fff",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.name}</div></div>
            <div style={{width:36,height:20,borderRadius:10,border:`1px solid ${alerts.has(p.id)?"#00ff88":"#122038"}`,position:"relative"}}>
              <div style={{position:"absolute",top:3,left:alerts.has(p.id)?18:3,width:12,height:12,borderRadius:"50%",background:alerts.has(p.id)?"#00ff88":"#3a5068",transition:"all .2s"}}/>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Detail Panel ────────────────────────────────────────────────────────────
function DetailPanel({sel,isPro,alerts,histData,onClose,onUpgrade,onToggleAlert}:{ sel:Pack|null; isPro:boolean; alerts:Set<string>; histData:any; onClose:()=>void; onUpgrade:()=>void; onToggleAlert:(id:string)=>void; }){
  const M={fontFamily:"'Space Mono',monospace"} as React.CSSProperties;
  if(!sel) return null;
  if(!isPro) return(
    <div style={{display:"flex",flexDirection:"column",height:"100%",alignItems:"center",justifyContent:"center",padding:24,textAlign:"center"}}>
      <div style={{fontWeight:800,fontSize:18,color:"#fff",marginBottom:10}}>Full Analysis is Pro</div>
      <button onClick={onUpgrade} style={{width:"100%",padding:"12px",background:"#00ff88",border:"none",borderRadius:10,fontWeight:800,fontSize:13,color:"#000",cursor:"pointer",...M}}>⚡ Unlock — $29/mo Early Access →</button>
    </div>
  );
  const p=sel, d=dec(p), sg=sig(p.evRatio);
  return(
    <div style={{display:"flex",flexDirection:"column",height:"100%",overflow:"hidden"}}>
      <div style={{padding:"11px 12px",borderBottom:"1px solid rgba(255,255,255,.07)",display:"flex",alignItems:"center",gap:9,flexShrink:0}}>
        <div style={{flex:1,minWidth:0}}><div style={{fontWeight:800,fontSize:14,color:"#fff",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.name}</div></div>
        <button className="dp-x" onClick={onClose}>✕</button>
      </div>
      <div className="dp-scroll">
        <div style={{background:d.bg,border:`1px solid ${d.c}44`,borderRadius:8,padding:"12px 13px"}}>
          <div style={{fontSize:7,color:d.c,letterSpacing:1.5,...M,fontWeight:700,marginBottom:5}}>SHOULD YOU PULL?</div>
          <div style={{fontWeight:800,fontSize:18,color:d.c,...M,marginBottom:5}}>{d.action}</div>
          <div style={{fontSize:11,color:d.c,opacity:.85,lineHeight:1.5}}>{d.reason}</div>
        </div>
        <div className="dp-sec"><span className="dp-lbl">EV RATIO TREND · 24h</span><EVChart pack={p} histData={histData}/></div>
        <div className="dp-sec">
          <span className="dp-lbl">EXPECTED VALUE</span>
          <div className="dp-2">
            <div className="dp-tile"><span className="dp-tl">FMV EV</span><div className="dp-tv" style={{color:evc(p.evRatio)}}>{$x(p.evRatio)}</div></div>
            <div className="dp-tile"><span className="dp-tl">BUYBACK EV ★</span><div className="dp-tv" style={{color:p.buybackEv>=1?"#00ff88":"#ff3860"}}>{$x(p.buybackEv)}</div></div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── BestPackCard ────────────────────────────────────────────────────────────
function BestPackCard({pack}:{pack:Pack}){
  const M={fontFamily:"'Space Mono',monospace"} as React.CSSProperties;
  return(
    <div style={{background:"#0d1220",border:"1px solid rgba(255,255,255,.07)",borderRadius:8,padding:"9px 12px",display:"flex",alignItems:"center",gap:11}}>
      <div style={{flex:1,minWidth:0}}>
        <div style={{fontSize:7,color:"#00ff88",letterSpacing:1.5,...M,fontWeight:700,marginBottom:3}}>BEST VALUE RIGHT NOW</div>
        <div style={{fontWeight:800,fontSize:13,color:"#fff",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",marginBottom:5}}>{pack.name}</div>
        <div style={{display:"flex",gap:14}}>
          <div><div style={{fontSize:7,color:"rgba(255,255,255,.3)",...M}}>EV</div><div style={{fontWeight:800,fontSize:13,color:"#00ff88",...M}}>{$x(pack.evRatio)}</div></div>
          <div><div style={{fontSize:7,color:"rgba(255,255,255,.3)",...M}}>WIN RATE</div><div style={{fontWeight:800,fontSize:13,color:pack.winRate>=.5?"#00ff88":"#ffd166",...M}}>{$p(pack.winRate)}</div></div>
        </div>
      </div>
    </div>
  );
}

// ─── Dashboard ────────────────────────────────────────────────────────────────
function Dashboard(){
  const {data,isLoading,refetch}=useCourtyardData();
  const {user, isLoaded:authLoaded} = useUser();
  const isPro = !!(user?.publicMetadata?.plan && user.publicMetadata.plan !== 'free');
  const [showUpgrade,setShowUpgrade] = useState(false);
  const [tab,setTab] = useState("all");
  const histData = useEvHistory();
  const [view,setView] = useState<"packs"|"feed"|"budget">("packs");
  const [alertsOpen,setAlertsOpen] = useState(false);
  const [sort,setSort] = useState<"ev"|"bb"|"decision"|"wr"|"price">("ev");
  const [flt,setFlt] = useState<"all"|"pos"|"neg">("all");
  const [sel,setSel] = useState<Pack|null>(null);
  const [cd,sCd] = useState(30);
  const [toasts,setToasts] = useState<{id:number;msg:string;type:"ok"|"warn"|"err"}[]>([]);
  const toastId = useRef(0);
  const M={fontFamily:"'Space Mono',monospace"} as React.CSSProperties;

  const [alerts,setAlerts] = useState<Set<string>>(new Set());
  const [swStatus,setSwStatus] = useState<"unknown"|"granted"|"denied"|"unsupported">("unknown");
  const [pushSub,setPushSub] = useState<PushSubscription|null>(null);
  const [isSubscribed,setIsSubscribed]=useState(false);

  const addToast=(msg:string,type:"ok"|"warn"|"err"="ok")=>{ setToasts(t=>[...t,{id:++toastId.current,msg,type}]); };
  const removeToast=(id:number)=>setToasts(t=>t.filter(x=>x.id!==id));

  useEffect(()=>{
    const t=setInterval(()=>sCd(c=>{if(c<=1){refetch();return 30;}return c-1;}),1000);
    return()=>clearInterval(t);
  },[refetch]);

  const rows:Pack[]=data?[...data.packs].filter(p=>tab==="all"||p.category===tab).filter(p=>flt==="pos"?p.evRatio>=1:flt==="neg"?p.evRatio<1:true).sort((a,b)=>sort==="ev"?b.evRatio-a.evRatio:sort==="bb"?b.buybackEv-a.buybackEv:b.evRatio-a.evRatio):[];
  const best=data?.packs[0];

  return(
    <div style={{display:"flex",flexDirection:"column",height:"100vh",background:"#060608",color:"#e8edf5"}}>
      <style>{CSS}</style>
      {showUpgrade&&<UpgradeModal onClose={()=>setShowUpgrade(false)}/>}
      <div className="toast-wrap">{toasts.map(t=><Toast key={t.id} msg={t.msg} type={t.type} onClose={()=>removeToast(t.id)}/>)}</div>
      
      <nav className="nav">
        <div style={{fontWeight:800,fontSize:18,color:"#00ff88",fontFamily:"'Syne',sans-serif"}}>PackPulse</div>
        <div style={{display:"flex",alignItems:"center",gap:5,marginLeft:10,padding:"2px 10px",border:"1px solid rgba(0,255,135,.2)",borderRadius:20}}>
          <span className="ld" style={{width:5,height:5}}/><span style={{fontSize:8,color:"#00ff88",fontWeight:700,...M}}>{data?.isLive?"LIVE":"SAMPLE"} · {cd}s</span>
        </div>
        <div style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:8}}>
          {!isPro && authLoaded && user && <button onClick={()=>setShowUpgrade(true)} style={{padding:"4px 10px",background:"rgba(0,255,135,.1)",border:"1px solid rgba(0,255,135,.3)",borderRadius:5,fontSize:9,color:"#00ff88",cursor:"pointer",fontWeight:700,...M}}>⚡ Upgrade</button>}
          <UserButton afterSignOutUrl="/"/>
        </div>
      </nav>

      <div style={{flex:1,display:"flex",overflow:"hidden"}}>
        <aside style={{width:210,borderRight:"1px solid rgba(255,255,255,.07)",background:"#0a0e16",display:"flex",flexDirection:"column"}}>
          <div style={{padding:"9px 10px 3px",fontSize:7,color:"rgba(255,255,255,.3)",letterSpacing:1.5,...M}}>WORKSPACE</div>
          <button className={`sb-btn${view==="packs"?" on":""}`} onClick={()=>setView("packs")}><span>⚡</span>EV Terminal</button>
          <button className={`sb-btn${view==="budget"?" on":""}`} onClick={()=>setView("budget")}><span>💰</span>Budget Advisor</button>
          <button className={`sb-btn${view==="feed"?" on":""}`} onClick={()=>setView("feed")}><span>📋</span>Pull Feed</button>
        </aside>

        <main style={{flex:1,display:"flex",flexDirection:"column",overflow:"hidden"}}>
          {isLoading ? (
            <div style={{flex:1,display:"flex",alignItems:"center",justifyContent:"center",color:"rgba(255,255,255,.3)"}}>Loading live data...</div>
          ) : (
            <div style={{flex:1,overflowY:"auto"}}>
              <div style={{padding:14,borderBottom:"1px solid rgba(255,255,255,.07)"}}>
                <div style={{display:"flex",gap:8,marginBottom:10}}>
                   {data && [
                     {l:"+EV PACKS", v:`${data.posEV}/${data.packs.length}`, c:"#00ff88"},
                     {l:"AVG EV", v:$x(data.avgEV), c:data.avgEV>=1?"#00ff88":"#ff3860"},
                   ].map(s=>(
                     <div key={s.l} className="hstat"><div className="hstat-l">{s.l}</div><div className="hstat-v" style={{color:s.c}}>{s.v}</div></div>
                   ))}
                </div>
                {best && <BestPackCard pack={best}/>}
              </div>
              <div className="pack-grid">
                {rows.map(p=>(
                  <div key={p.id} className={`pcard${sel?.id===p.id?" sel":""}`} onClick={()=>setSel(p)}>
                    <div className="pcard-stripe" style={{background:evc(p.evRatio)}}/>
                    <div className="pcard-top">
                      <div style={{fontWeight:800,fontSize:14,color:"#fff",marginBottom:4}}>{p.name}</div>
                      <div style={{fontWeight:800,fontSize:20,color:evc(p.evRatio),...M}}>{$x(p.evRatio)}</div>
                    </div>
                    <div className="pcard-bot">
                      <span className="sig-badge" style={{color:sig(p.evRatio).c, borderColor:sig(p.evRatio).bd}}>{sig(p.evRatio).label}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
        <div className={sel?"detail-panel open":"detail-panel"}>
          <DetailPanel sel={sel} isPro={isPro} alerts={alerts} histData={histData} onClose={()=>setSel(null)} onUpgrade={()=>setShowUpgrade(true)} onToggleAlert={()=>{}} />
        </div>
      </div>
    </div>
  );
}

// ─── App Router ──────────────────────────────────────────────────────────────
function AppRouter(){
  const [showApp, setShowApp] = useState(false);
  const { isLoaded, isSignedIn } = useUser();
  const { openSignIn } = useClerk();
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if(p.get('checkout')==='success' || p.get('upgrade')==='1' || isSignedIn) setShowApp(true);
  }, [isSignedIn]);
  if(!isLoaded) return <div style={{height:"100vh",background:"#030810",display:"flex",alignItems:"center",justifyContent:"center",color:"#00ff88",fontFamily:"monospace"}}>LOADING...</div>;
  if(!showApp) return <LandingPage onEnterApp={()=>{ if(isSignedIn) setShowApp(true); else openSignIn({ afterSignInUrl: "/?app=1" }); }}/>;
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
