import React, { useEffect, useState } from "react";

// Inline welcome banner and post-run dialog. A Ko-fi click pauses both for 14 days.
const RED = "#ff2d35";
const K_ENTRY = "avs_support_entry_until";
const K_LAST = "avs_support_last_shown";
const K_CLICK = "avs_support_click_until";
const DAY = 864e5;
const ENTRY_EVERY = 5 * 36e5; // entry popup: at most once every 5 hours

function read(k) { try { return Number(localStorage.getItem(k) || 0); } catch (e) { return 0; } }
function write(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) {} }
const COPY = {
  entry: { delay: 0 },
  run: {
    emoji: "☕",
    title: "Enjoying animeVS?",
    body: "It's free and built by one person, and there are so many ideas and improvements still coming: new characters, modes and more. If you can, a small tip helps keep it going. Thank you!",
    delay: 1600,
  },
};

export default function SupportPopup({ variant = "run" }) {
  const c = COPY[variant] || COPY.run;
  const panel = React.useRef(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const now = Date.now();
    if (now < read(K_CLICK)) return undefined;
    if (variant === "entry" && now < read(K_ENTRY)) return undefined;
    if (variant === "run" && now - read(K_LAST) < 10 * 60 * 1000) return undefined;
    const t = setTimeout(() => {
      if (variant === "run") write(K_LAST, Date.now());
      if (variant === "entry") write(K_ENTRY, Date.now() + ENTRY_EVERY);
      setOpen(true);
    }, c.delay);
    return () => clearTimeout(t);
  }, [variant, c.delay]);

  function close(clicked) {
    setOpen(false);
    if (clicked) write(K_CLICK, Date.now() + 14 * DAY);
  }

  useEffect(() => {
    if (!open || variant === "entry") return undefined;
    const previous = document.activeElement;
    const controls = panel.current.querySelectorAll("button, a[href]");
    const first = controls[0], last = controls[controls.length-1];
    first.focus({preventScroll:true});
    const onKey = (e) => {
      if (e.key === "Escape") close(false);
      if (e.key !== "Tab") return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (previous?.isConnected) previous.focus({preventScroll:true});
    };
  }, [open, variant]);

  if (!open) return null;
  if (variant === "entry") return (
    <aside className="c" aria-label="Support AnimeVS" style={{margin:"18px 0",padding:"4px 8px 4px 14px",display:"flex",gap:8,alignItems:"center",border:"1px solid #493829",borderRadius:12,background:"#201b17",color:"#e7e5e4",fontSize:15}}>
      <span style={{flex:1}}>Enjoying AnimeVS? <a href="https://ko-fi.com/animevs" onClick={()=>close(true)} target="_blank" rel="noopener noreferrer" style={{color:"#fcd34d",fontWeight:700}}>Support on Ko-fi ↗</a></span>
      <button type="button" aria-label="Dismiss support banner" onClick={()=>close(false)} style={{color:"#d6d3d1",fontSize:22,background:"transparent",border:0,width:44,height:44,cursor:"pointer"}}>×</button>
    </aside>
  );
  return (
    <div onClick={() => close(false)} style={{ position:"fixed", inset:0, zIndex:80, display:"flex", alignItems:"center", justifyContent:"center", padding:16, background:"rgba(5,5,8,0.72)", backdropFilter:"blur(4px)" }}>
      <div ref={panel} role="dialog" aria-modal="true" aria-label="Support animeVS" onClick={(e) => e.stopPropagation()} className="slam"
        style={{ position:"relative", width:"100%", maxWidth:380, boxSizing:"border-box", textAlign:"center", borderRadius:16, padding:"28px 22px 20px",
          border:"1px solid rgba(255,45,53,0.4)", background:"linear-gradient(160deg,#1f1013,#0b0c10 65%)", boxShadow:"0 24px 70px -20px rgba(255,45,53,0.45)" }}>
        <button onClick={() => close(false)} aria-label="Close" style={{ position:"absolute", top:8, right:10, width:32, height:32, border:"none", background:"transparent", color:"#948e89", fontSize:22, cursor:"pointer" }}>×</button>
        <div style={{ fontSize:34, marginBottom:6 }}>{c.emoji}</div>
        <div className="a" style={{ fontSize:26, color:"#f5f5f4", marginBottom:8 }}>{c.title}</div>
        <p className="c" style={{ color:"#a8a29e", fontSize:15, lineHeight:1.5, margin:"0 0 18px" }}>{c.body}</p>
        <a href="https://ko-fi.com/animevs" target="_blank" rel="noopener noreferrer" onClick={() => close(true)} className="a redBtn"
          style={{ display:"block", padding:"13px 16px", borderRadius:10, background:"#dc1f29", color:"#fff", textDecoration:"none", fontSize:18, letterSpacing:"0.03em" }}>
          Support on Ko-fi
        </a>
        <button onClick={() => close(false)} className="c" style={{ marginTop:10, padding:"8px 12px", border:"none", background:"transparent", color:"#948e89", fontSize:14, cursor:"pointer" }}>
          Maybe later
        </button>
      </div>
    </div>
  );
}
