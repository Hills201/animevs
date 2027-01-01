import React, {useEffect, useRef, useState} from "react";

const modes = {spin:"Spin",draft:"Draft",daily:"Daily",blind:"Blind Draft",auction:"Auction"};
const consentKey="avs-share-sessions-v1", localKey="avs-activity-v1";
const base=import.meta.env.VITE_SUPABASE_URL, key=import.meta.env.VITE_SUPABASE_ANON_KEY;
const enabled=()=>{try{return localStorage.getItem(consentKey)==="yes"}catch{return false}};
const local=()=>{try{return JSON.parse(localStorage.getItem(localKey)) || {}}catch{return {}}};
const day=()=>new Date().toISOString().slice(0,10);

export function pageOnly(event){
  try {
    if(localStorage.getItem("avs-no-analytics")==="yes" || location.search.includes("edit")) return null;
    return {...event,url:location.origin+location.pathname};
  } catch {return null}
}

async function rpc(name,body={}) {
  if(!base || !key) throw Error("No community service");
  const res=await fetch(base+"/rest/v1/rpc/"+name,{
    method:"POST",credentials:"omit",referrerPolicy:"no-referrer",keepalive:true,
    headers:{"Content-Type":"application/json",apikey:key,...(key.startsWith("eyJ")?{Authorization:"Bearer "+key}:{})},
    body:JSON.stringify(body),signal:AbortSignal.timeout(6000)
  });
  if(!res.ok) throw Error("Community service unavailable");
  if(name==="avs_community_v1") return res.json();
}

// One contiguous visit to a playable mode. A resume is another session.
// Ignore completed puzzles/results opened from a link, background time and idle gaps.
export function usePlaySession(mode,playing,finished){
  const current=useRef(null);
  useEffect(()=>{
    if(finished) {current.current?.end(true);return}
    if(!playing || !Object.hasOwn(modes,mode)) {current.current?.end(false);return}
  },[mode,playing,finished]);
  function begin(){
    if(!playing || finished || !Object.hasOwn(modes,mode) || current.current) return;
    let active=0,last=performance.now(),input=last,visible=!document.hidden;
    const share=enabled();
    const tick=()=>{
      const now=performance.now();
      if(visible) active+=Math.max(0,Math.min(now,input+60000)-last);
      last=now; visible=!document.hidden;
    };
    const touch=()=>{tick();input=last};
    const hide=e=>{if(!e.persisted)end(false)};
    function end(done){
      if(!current.current)return;
      current.current=null;
      window.removeEventListener("pagehide",hide);
      document.removeEventListener("visibilitychange",tick);
      for(const type of ["pointerdown","keydown","scroll"])window.removeEventListener(type,touch);
      tick();
      if(!done && active<2000)return;
      const seconds=Math.min(3600,Math.round(active/1000));
      const data=local(),today=day();
      const returning=!!data.first && data.first<today;
      const m=data[mode]||{sessions:0,finishes:0,seconds:0};
      try{
        localStorage.setItem(localKey,JSON.stringify({...data,first:data.first||today,
          [mode]:{sessions:m.sessions+1,finishes:m.finishes+Number(done),seconds:m.seconds+seconds}}));
      }catch{}
      if(share && enabled())rpc("avs_submit_play_v1",{p_mode:mode,p_finish:done,p_seconds:seconds,p_repeat:returning}).catch(()=>{});
    }
    current.current={end};
    window.addEventListener("pagehide",hide);
    document.addEventListener("visibilitychange",tick);
    for(const type of ["pointerdown","keydown","scroll"])window.addEventListener(type,touch,{passive:true});
  }
  React.useLayoutEffect(()=>()=>current.current?.end(false),[]);
  return begin;
}

function Summary({rows}){
  return <div style={{display:"grid",gap:8,margin:"10px 0"}}>
    {rows.map(r=><div key={r.mode} style={{padding:"9px 12px",borderLeft:"3px solid #5ee4bf",background:"#171a21",borderRadius:5}}>
      <b>{modes[r.mode]}</b> · {r.finishes} finished / {r.sessions} sessions
      <div style={{color:"#c1bdba",fontSize:15}}>{Math.floor(r.avg_seconds/60)}m {r.avg_seconds%60}s average active time{r.returning_pct!=null && " · "+r.returning_pct+"% from returning browsers"}</div>
    </div>)}
  </div>
}

export default function Community(){
  const [shared,setShared]=useState(enabled),[rows,setRows]=useState(null),[error,setError]=useState(false);
  const [stats,setStats]=useState(local);
  useEffect(()=>{setStats(local())},[]);
  useEffect(()=>{
    let live=true;
    rpc("avs_community_v1").then(list=>{
      if(live)setRows(list.filter(r=>Object.hasOwn(modes,r.mode)&&r.sessions>=10))
    }).catch(()=>{if(live)setError(true)});
    return ()=>{live=false};
  },[]);
  const mine=Object.keys(modes).filter(m=>stats[m]?.sessions).map(mode=>({
    mode,...stats[mode],avg_seconds:Math.round(stats[mode].seconds/stats[mode].sessions)
  }));
  return <section id="community" className="c" style={{padding:16,borderRadius:14,border:"1px solid #35353d",marginTop:18,color:"#e7e5e4",fontSize:16,lineHeight:1.45}}>
    <h2 className="a" style={{fontSize:23,margin:0,fontWeight:400}}>Community stats</h2>
    <p style={{margin:"5px 0",color:"#c1bdba"}}>Last 30 full days (UTC) · Optional reports from players. Each mode appears after 10 sessions. Sessions start with your first play action, including on replays and resumes.</p>
    <div aria-live="polite">{error?"Community totals are unavailable. Your personal stats still work.":!rows?"Loading totals…":rows.length?<Summary rows={rows}/>:"No mode has reached 10 shared sessions yet."}</div>
    {(rows||shared)&&<label style={{display:"block",padding:"12px 0",cursor:"pointer"}}><input type="checkbox" checked={shared} onChange={e=>{
      try{localStorage.setItem(consentKey,e.target.checked?"yes":"no");setShared(enabled())}catch{setError(true)}
    }}/> Share mode, completion, active seconds and whether I played on an earlier day. No room codes or player IDs. Turn off anytime.</label>}
    <details style={{marginTop:10}}><summary style={{cursor:"pointer",color:"#fca5a5"}}>Activity on this device</summary>
      {mine.length?<Summary rows={mine}/>:<p>Play a mode to start your activity log.</p>}
      <button className="c" style={{border:"1px solid #555",borderRadius:6,padding:8,background:"transparent",color:"#fff",cursor:"pointer"}} onClick={()=>{try{localStorage.removeItem(localKey);setStats({})}catch{}}}>Clear local activity totals</button>
    </details>
    <a style={{display:"inline-block",marginTop:10,color:"#fca5a5"}} href="/privacy#analytics">How we count sessions and control analytics</a>
  </section>
}
