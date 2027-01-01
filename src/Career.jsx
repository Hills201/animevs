import React, {useState} from "react";
import {SEASON,streak} from "./progress.js";

export function Career({profile:p,daily,visits}) {
  const season = p.seasons[SEASON] || {};
  const runs = (season.spin?.runs||0)+(season.draft?.runs||0);
  const badges = [
    ["First steps","Finish a solo run",p.runs>0],
    ["Two styles","Play both solo modes",p.spinRuns>0 && p.draftRuns>0],
    ["Veteran","Finish 25 solo runs",p.runs>=25],
    ["On a roll","Play solo 3 days in a row",p.play?.best>=3],
    ["Detective","Solve 3 Dailies in a row",daily.best>=3],
    ["Partners","Activate 2 pairs in one run",season.pairs>=2],
    ["Spin crown","Clear all 10 in Spin",season.spin?.crowns>0],
    ["Draft crown","Clear all 10 in Draft",season.draft?.crowns>0]
  ];
  return <details id="career" className="career c">
    <summary>Career · {badges.filter(b=>b[2]).length}/{badges.length} badges · {streak(p.play)} day solo streak</summary>
    <p>On this browser · {p.runs} lifetime {p.runs===1?"run":"runs"} · {p.champions} crowns · {p.runs?Math.round(100*p.champions/p.runs):0}% clears</p>
    <div className="careerGrid">{[["Visits",streak(visits),visits?.best],["Solo runs",streak(p.play),p.play?.best],["Daily wins",daily.streak,daily.best]].map(([label,n,best])=>
      <div key={label}>{label}<strong>{n} {n===1?"day":"days"}</strong>Best {best||0}</div>)}</div>
    <p>Streaks reset at midnight UTC if you skip a day. Finish a Spin or Draft run to keep your solo streak.</p>
    <h3>{SEASON} · {runs} runs</h3>
    {["spin","draft"].map(k=>{
      const m=season[k];
      return <p key={k}><b>{k.toUpperCase()}</b> · {m ? m.runs+(m.runs===1?' run':' runs')+' · best '+m.best+'/10 · avg '+(m.total/m.runs).toFixed(1)+' · '+m.crowns+' crowns' : 'No runs yet'}</p>
    })}
    <p>Earlier runs count toward lifetime stats. Pairs and mode crowns start with {SEASON} tracking.</p>
    <div className="careerGrid badges">{badges.map(([name,goal,earned])=><div key={name} className={earned?'earned':''}><strong>{earned?'✓ ':'○ '}{name}</strong>{goal}</div>)}</div>
    {season.recent?.length>0 && <><h3>Recent finishes</h3>{season.recent.map((r,i)=><div key={i}>{r.day} · {r.kind} · {r.reached}/10</div>)}</>}
  </details>
}

export function RoomResume(){
  let room;
  try {room=JSON.parse(sessionStorage.getItem("avs-live"))} catch {return null}
  if(!room || !/^[A-Z2-9]{6}$/.test(room.code) || !(room.until>Date.now()))return null;
  const auction=room.mode==="auction";
  return <a className="continueRun c" style={{marginTop:12,textDecoration:"none"}} href={"?room="+room.code+(auction?"&m=auction":"")}>
    Resume {auction?"Auction":"Blind Draft"} · {room.code}
  </a>
}

export function RunBar({team,roles,budget,left}) {
  const open=roles.filter(r=>!team[r.id]);
  const [fast,setFast]=useState(fastReel);
  return <div className="runBar c">
    <div>{budget!=null && <b>{budget} cr · </b>}{left} rerolls · {open.length} open</div>
    <button aria-pressed={fast} onClick={()=>{
      try{localStorage.setItem("avs-fast",fast?"no":"yes");setFast(!fast)}catch{}
    }}>Fast spins {fast?"on":"off"}</button>
    {open.length>0 && <small>{open.map(r=>r.name).join(" · ")}</small>}
  </div>
}
export function fastReel(){
  try{return localStorage.getItem("avs-fast")==="yes"}catch{return false}
}

export function ResultCard({team,reached,mode,role}) {
  const [error,setError]=useState(false);
  function download(){
    try{
      const canvas=document.createElement("canvas");
      canvas.width=1080;canvas.height=1350;
      const ctx=canvas.getContext("2d");
      ctx.fillStyle="#101117";ctx.fillRect(0,0,1080,1350);
      function line(str,x,y,size,color="#fff",width=910){
        ctx.fillStyle=color;ctx.font="bold "+size+"px sans-serif";ctx.fillText(str,x,y,width);
      }
      line("ANIMEVS   /   "+mode+"   /   "+SEASON,70,110,40,"#fca5a5");
      line(reached===10?"CHAMPION":reached+" / 10 CLEARED",70,260,106);
      team.forEach(({character,roleId},i)=>{
        const r=role(roleId),y=400+i*117;
        ctx.fillStyle="#20212a";ctx.fillRect(70,y-70,940,95);
        line(r.name,95,y,32,r.color,270);line(character.name,400,y,46,"white",580);
      });
      line("Can you beat my run?",70,1260,42);line("animevs.app",700,1260,42,"#fbbf24");
      const link=document.createElement("a");
      link.download="animevs-"+mode+"-"+reached+".png";link.href=canvas.toDataURL();link.click();
    }catch{setError(true)}
  }
  return <button className="careerBtn" onClick={download}>{error?"Image unavailable · try Share result":"Save team card (PNG)"}</button>
}
