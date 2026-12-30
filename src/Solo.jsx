import React, { useState } from "react";
import fighters from "./fighters.json";
import "./solo.css";

const saveKey = mode => "animevs-solo-v1-" + mode;

// Saves made before this rebalance stored IDs only. Preserve already paid prices.
const priorCosts = {
  "might-guy-naruto": 6,
  "tsunade-naruto": 5,
  "gohan-dragon-ball": 8,
  "piccolo-dragon-ball": 5,
  "kokushibo-demon-slayer": 7,
  "aizen-bleach": 9,
  "yhwach-bleach": 9,
  "kaido-one-piece": 8,
  "luffy-one-piece": 11,
  "shanks-one-piece": 8,
  "mihawk-one-piece": 7,
  "zoro-one-piece": 6,
  "aizawa-my-hero-academia": 4,
  "scar-fullmetal-alchemist": 6,
  "nozel-black-clover": 3,
  "gildarts-fairy-tail": 6,
  "jellal-fairy-tail": 5,
  "sakura-naruto": 4,
  "orihime-bleach": 3,
  "whitebeard-one-piece": 10
};
export function loadSolo(mode) {
  try {
    const data = JSON.parse(localStorage.getItem(saveKey(mode)));
    if (!data) return null;
    const find = (id, paid = false) => {
      const fighter = fighters.find(c => c.id === id);
      if (!fighter) throw Error("Roster changed");
      if (mode !== "draft" || !paid) return fighter;
      const cost = (data.costs ?? priorCosts)[id] ?? fighter.cost;
      return {...fighter, cost};
    };
    const team = Object.fromEntries(Object.entries(data.team).map(([roleId,id]) =>
      [roleId, {roleId, character:find(id,true)}]));
    return {...data, team, current:data.current && find(data.current,true), options:data.options?.map(id=>find(id))};
  } catch { return null; }
}

// Only save settled draws. Leaving during a reroll restores the previous choices and allowance.
export function useSoloSave(mode, state, spinning, phase) {
  const [failed,setFailed] = useState(false);
  React.useEffect(() => {
    if (spinning) return;
    try {
      const team = Object.fromEntries(Object.entries(state.team).map(([role,m]) => [role,m.character.id]));
      if (phase !== "play" || (!Object.keys(team).length && !state.current && !state.options)) {
        localStorage.removeItem(saveKey(mode));
      } else {
        localStorage.setItem(saveKey(mode), JSON.stringify({...state,team,
          costs:Object.fromEntries([...Object.values(state.team).map(m=>m.character),state.current]
            .filter(Boolean).map(c=>[c.id,c.cost])),
          current:state.current?.id, options:state.options?.map(c=>c.id)}));
      }
      setFailed(false);
    } catch { setFailed(true); }
  }, [mode,state.team,state.current,state.options,state.spinCount,state.rerollsUsed,
      state.rerollNonce,state.seed,spinning,phase]);
  return failed ? <strong role="alert">Saving unavailable on this device</strong> : null;
}

export function ResumeRuns({saves, resume}) {
  if (!saves.length) return null;
  return <div className="resumeRuns">
    {saves.map(({mode,save}) => <button className="continueRun" key={mode} onClick={()=>resume(mode,save)}>
      <b>Resume {mode === "spin" ? "Spin" : "Draft"} →</b>
      <span>{Object.keys(save.team).length}/7 placed</span>
    </button>)}
  </div>;
}

// A different sunset for each rival, drawn entirely in SVG.
export function Skyline({rung}) {
  const color = ["#ff5357","#ff963f","#4edeb7","#ffe16b","#8fdf68","#ad80ff","#67caff","#ff763e","#ffce74","#68dfff"][rung-1];
  return <svg className="skyline" aria-hidden="true" viewBox="0 0 480 150" style={{color}}>
    <defs>
      <radialGradient id="skyGlow"><stop stopColor="currentColor" stopOpacity=".65"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></radialGradient>
      <linearGradient id="sunDisc" x2="0" y2="1"><stop stopColor="#fff5cb"/><stop offset=".9" stopColor="currentColor"/></linearGradient>
    </defs>
    <ellipse cx="298" cy="94" rx="245" ry="143" fill="url(#skyGlow)"/>
    <circle cx="298" cy="79" r="61" fill="url(#sunDisc)"/>
    <path fill="#230f23" opacity=".6" d="M0 133L115 79 170 101 203 73 222 79 269 50 341 96 412 39 480 91V150H0Z"/>
    <path fill="#100e1a" d="M0 150L129 98 178 119 213 90 236 101 277 121 317 93 339 101 406 64 428 76 480 40V150Z"/>
    <path fill="currentColor" opacity=".5" d="M54 60L282 57 177 63H54M311 44L480 39 407 46H311M112 95L250 90 194 96Z"/>
    <g fill="#090911">
      <path d="M80 150L186 125 261 137 322 115 356 119 435 74 480 90V150Z"/>
      <path d="M319 128L324 58H331L328 128M369 128L362 58H369L378 128M303 75H390V80H303ZM290 47Q345 60 402 47L396 57Q345 67 296 57ZM302 59H390V64H302ZM342 59H351V76H342Z"/>
      {[174,195,215,392,413,427,459].map((x,i)=><path key={x} transform={`translate(${x} ${i<3?134:106}) scale(${.65+i%3*.31})`} d="M0 -57L-9 -30 -4 -32 -15 -13 -8 -15 -18 0H18L8 -15 15 -13 4 -32 9 -30Z"/>)}
      <path d="M191 40q10 0 14 4q4 -6 14 -7l-14 11ZM227 28l9 2 8 -5 -8 9Z"/>
    </g>
  </svg>;
}
