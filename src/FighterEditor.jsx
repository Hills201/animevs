// Fighter editor (open the site with ?edit). Not linked from anywhere in the game.
//
// It edits src/fighters.json: load the current file from GitHub, change ratings,
// costs, tiers, roles, tags and abilities, check the balance, and save. A save
// is one commit to the main branch, which Vercel then builds and deploys. The
// build runs healthcheck.mjs first, so a roster that breaks the game's rules
// never reaches the live site.
//
// Saving needs a GitHub access token that belongs to the repo owner. It is kept
// only in this browser and sent only to api.github.com. Without one the page
// still works as a sandbox: you can edit and run the balance check, not save.
//
// This whole file is code-split, so players never download it.
import React, { useState, useMemo, useEffect, useRef } from "react";
import {
  ABILITY_TYPE_LIST, ALL_TAGS, COUNTERS, BUDGET, CHARACTERS, LADDER, PICKS, ROLES, TIER_TAG_CAP,
  Tag, TierBadge, abilityText, mulberry32, resolveRung, seatRating,
} from "./App.jsx";

const REPO = { owner: "Hills201", name: "animevs", branch: "main", path: "src/fighters.json" };
const API = `https://api.github.com/repos/${REPO.owner}/${REPO.name}`;
const TOKEN_KEY = "animevs_editor_token";
const RED = "#ff2d35", RED_FILL = "#dc1f29", GREEN = "#22c55e", AMBER = "#fbbf24";
const TIERS = ["SS", "S", "A", "B", "C"];
const UNIVERSES = [...new Set(LADDER.map((r) => r.universe))];
// Which extra fields each ability type needs.
const ABILITY_FIELDS = {
  copy:["x"], seal:[], reflect:[], burst:["x"], giant_hunter:["x"],
  role_synergy: ["x", "role"], counter_immune: [], tag_projection: ["tag"], rival_bonus: ["x", "universe"],
  adaptable: [], clutch: ["x"], aura_buff: ["x"], overwhelm: ["x"],
  underdog: ["x"], series_bond: ["x"], lone_wolf: ["x"], specialist: ["x", "tag", "own"], hunter: ["x", "tag"], catalyst: ["tag", "own"],
};
const ABILITY_LABEL = {
  copy:"Copy: borrow base rating up to a cap", seal:"Seal: suppress the strongest enemy neighbour buff",
  reflect:"Reflect: return half the strongest Energy or Aura counter", burst:"Burst: bonus against a stronger fighter, otherwise −4",
  giant_hunter:"Giant hunter: bonus per giant, capped at two",
  role_synergy: "Role synergy: extra rating in one role", counter_immune: "Counter immune: blocks the strongest enemy counter",
  tag_projection: "Tag projection: counts as a tag for counters", rival_bonus: "Rival bonus: team bonus against one ladder squad",
  adaptable: "Adaptable: minimum +10 fit", clutch: "Clutch: full on rungs 6–10, half rounded up in Versus",
  aura_buff: "Aura buff: lifts the roles next to them", overwhelm: "Overwhelm: bonus if the team's highest-rated",
  underdog: "Underdog: bonus if the team's lowest-rated", series_bond: "Series bond: bonus per teammate from their series (up to 2)",
  lone_wolf: "Lone wolf: bonus if nobody else is from their series", specialist: "Specialist: bonus if the team's only fighter with a tag",
  hunter: "Hunter: bonus against teams with 2+ of a tag", catalyst: "Catalyst: counts twice toward a tag's combo",
};
const TAG_FIELD_LABEL = { tag_projection: "Counts as", specialist: "Only fighter with", hunter: "Hunts", catalyst: "Doubles for" };

// ── the file format: one fighter per line, so a change shows up as one changed line ──
const clone = (x) => JSON.parse(JSON.stringify(x));
export const serializeFighters = (list) => "[\n" + list.map((f) => "  " + JSON.stringify(f)).join(",\n") + "\n]\n";
const toBase64 = (text) => { const bytes = new TextEncoder().encode(text); let bin = ""; for (const b of bytes) bin += String.fromCharCode(b); return btoa(bin); };
const fromBase64 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (ch) => ch.charCodeAt(0)));

// ── rules a fighter must meet (the same ones healthcheck.mjs enforces, plus sanity limits) ──
export function fighterProblems(f) {
  const out = [];
  if (!Number.isInteger(f.rating) || f.rating < 1 || f.rating > 130) out.push("Rating must be a whole number from 1 to 130.");
  if (!Number.isInteger(f.cost) || f.cost < 1 || f.cost > 20) out.push("Cost must be a whole number from 1 to 20.");
  if (!TIERS.includes(f.tier)) out.push("Pick a tier.");
  if (!ROLES.some((r) => r.id === f.role)) out.push("Pick a signature role.");
  const cap = TIER_TAG_CAP[f.tier] || 4;
  if (f.tags.length > cap) out.push(`${f.tier}-tier fighters can hold at most ${cap} tags; this one has ${f.tags.length}.`);
  if (f.tags.length === 0) out.push("A fighter needs at least one tag.");
  const ab = f.ability;
  if (!ab || !ABILITY_TYPE_LIST.includes(ab.type)) out.push("Pick an ability type.");
  else {
    if (!String(ab.name || "").trim()) out.push("The ability needs a name.");
    const need = ABILITY_FIELDS[ab.type];
    if (need.includes("x") && (!Number.isInteger(ab.x) || ab.x < 1 || ab.x > 40)) out.push("The ability's bonus must be a whole number from 1 to 40.");
    if (need.includes("role") && !ROLES.some((r) => r.id === ab.role)) out.push("Pick the role this ability applies to.");
    if (need.includes("tag") && !ALL_TAGS.includes(ab.tag)) out.push("Pick the tag this ability uses.");
    if (ab.type === "tag_projection" && !COUNTERS.some(edge=>edge.win===ab.tag)) out.push("Choose a tag that wins a counter.");
    if (need.includes("own") && !f.tags.includes(ab.tag)) out.push(`This ability names "${ab.tag}", so the fighter needs that tag too.`);
    if (need.includes("universe") && !UNIVERSES.includes(ab.universe)) out.push("Pick the ladder squad this ability targets.");
  }
  return out;
}

// Edits are kept as whole fighters. When a newer roster arrives (connecting after editing
// in the sandbox), keep only the fields the owner actually changed and lay them over the
// new copy, so stale values from the old copy are never written back.
function rebase(draft, oldBase, newBase) {
  const out = {};
  for (const [id, edited] of Object.entries(draft)) {
    const was = oldBase.find((f) => f.id === id), now = newBase.find((f) => f.id === id);
    if (!was || !now) continue;
    const next = clone(now);
    for (const k of Object.keys(edited)) if (JSON.stringify(edited[k]) !== JSON.stringify(was[k])) next[k] = clone(edited[k]);
    if (JSON.stringify(next) !== JSON.stringify(now)) out[id] = next;
  }
  return out;
}

// ── what changed, in words ──
const abilityLine = (ab) => (ab ? `${ab.name} (${abilityText(ab)})` : "none");
export function describeChange(before, after) {
  const out = [];
  for (const k of ["rating", "cost", "tier"]) if (before[k] !== after[k]) out.push(`${k} ${before[k]} → ${after[k]}`);
  if (before.role !== after.role) out.push(`signature role ${ROLES.find((r) => r.id === before.role)?.name} → ${ROLES.find((r) => r.id === after.role)?.name}`);
  const added = after.tags.filter((t) => !before.tags.includes(t)), removed = before.tags.filter((t) => !after.tags.includes(t));
  if (added.length) out.push(`tags +${added.join(", +")}`);
  if (removed.length) out.push(`tags −${removed.join(", −")}`);
  if (JSON.stringify(before.ability) !== JSON.stringify(after.ability)) out.push(`ability ${abilityLine(before.ability)} → ${abilityLine(after.ability)}`);
  return out;
}

// ── balance check: how far do ordinary teams climb with this roster? ──
// The game's scoring reads the shared CHARACTERS objects, so to score a different
// roster we write its values onto those objects, measure, and put them back.
function withRoster(roster, fn) {
  const byId = new Map(roster.map((f) => [f.id, f]));
  const saved = CHARACTERS.map((c) => clone(c));
  try {
    for (const c of CHARACTERS) { const f = byId.get(c.id); if (f) { for (const k of Object.keys(c)) delete c[k]; Object.assign(c, clone(f)); } }
    return fn();
  } finally {
    CHARACTERS.forEach((c, i) => { for (const k of Object.keys(c)) delete c[k]; Object.assign(c, saved[i]); });
  }
}
const fitIn = seatRating;
// Best one-to-one seating for seven fighters (every fighter in a different role).
function bestSeating(chars) {
  const n = ROLES.length, best = new Array(1 << n).fill(-1), pick = new Array(1 << n).fill(-1);
  best[0] = 0;
  for (let mask = 0; mask < 1 << n; mask++) {
    if (best[mask] < 0) continue;
    let k = 0; for (let m = mask; m; m >>= 1) k += m & 1;
    if (k >= chars.length) continue;
    for (let r = 0; r < n; r++) if (!(mask & (1 << r))) {
      const v = best[mask] + fitIn(chars[k], ROLES[r].id), nm = mask | (1 << r);
      if (v > best[nm]) { best[nm] = v; pick[nm] = r; }
    }
  }
  const team = []; let mask = (1 << n) - 1;
  for (let k = chars.length - 1; k >= 0; k--) { const r = pick[mask]; team.unshift({ character: chars[k], roleId: ROLES[r].id }); mask ^= 1 << r; }
  return team;
}
export function measureRoster(roster, samples = 300) {
  return withRoster(roster, () => {
    const rng = mulberry32(20261128);
    const dist = new Array(LADDER.length + 1).fill(0);
    let total = 0, bad = 0;
    for (const c of CHARACTERS) for (const r of ROLES) if (!Number.isFinite(fitIn(c, r.id))) bad++;
    for (let i = 0; i < samples; i++) {
      let cs;
      for (let tries = 0; tries < 200; tries++) {
        const pool = [...CHARACTERS]; cs = [];
        for (let j = 0; j < PICKS; j++) cs.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
        if (cs.reduce((s, c) => s + c.cost, 0) <= BUDGET) break;
      }
      const team = bestSeating(cs);
      let reached = 0;
      for (const rung of LADDER) { if (resolveRung(team, rung).cleared && reached === rung.rung - 1) reached = rung.rung; }
      dist[reached]++; total += reached;
    }
    const cheapest = [...CHARACTERS].sort((a, b) => a.cost - b.cost).slice(0, PICKS).reduce((s, c) => s + c.cost, 0);
    return { average: total / samples, clears: dist[LADDER.length] / samples, dist, bad, cheapest };
  });
}

// ── small UI pieces ──
const card = { borderRadius: 14, border: "1px solid rgba(255,255,255,0.10)", background: "rgba(255,255,255,0.03)", padding: 14 };
const input = { width: "100%", boxSizing: "border-box", padding: "11px 12px", borderRadius: 10, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.16)", color: "#f5f5f4", fontSize: 16, outline: "none", fontFamily: "inherit" };
const label = { fontSize: 12, textTransform: "uppercase", letterSpacing: "0.14em", color: "#a8a29e", fontWeight: 700, margin: "14px 0 6px" };
const btn = (bg, fg = "#fff") => ({ padding: "12px 16px", borderRadius: 10, border: "none", background: bg, color: fg, fontWeight: 800, fontSize: 15, cursor: "pointer", fontFamily: "inherit" });
const ghost = { padding: "11px 14px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.18)", background: "rgba(255,255,255,0.05)", color: "#e7e5e4", fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: "inherit" };
function Stepper({ value, onChange, min, max, testid, label }) {
  const set = (v) => onChange(Math.max(min, Math.min(max, v)));
  return (
    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
      <button type="button" onClick={() => set(value - 1)} style={{ ...ghost, width: 46, fontSize: 20, padding: "8px 0" }} aria-label="decrease">−</button>
      <input data-testid={testid} aria-label={label} inputMode="numeric" value={Number.isFinite(value) ? value : ""} onChange={(e) => { const v = parseInt(e.target.value, 10); onChange(Number.isNaN(v) ? NaN : v); }}
        style={{ ...input, textAlign: "center", fontWeight: 800, fontSize: 20, padding: "8px 6px" }} />
      <button type="button" onClick={() => set((Number.isFinite(value) ? value : min) + 1)} style={{ ...ghost, width: 46, fontSize: 20, padding: "8px 0" }} aria-label="increase">+</button>
    </div>
  );
}

// ── the edit sheet for one fighter ──
function EditSheet({ fighter, original, onChange, onClose, onReset }) {
  const f = fighter, ab = f.ability || { name: "", type: "clutch", x: 4 };
  const problems = fighterProblems(f);
  const changes = describeChange(original, f);
  const cap = TIER_TAG_CAP[f.tier] || 4;
  const set = (patch) => onChange({ ...f, ...patch });
  const setAbility = (patch) => set({ ability: { ...ab, ...patch } });
  const setType = (type) => {
    const next = { name: ab.name, type };
    const need = ABILITY_FIELDS[type];
    if (need.includes("x")) next.x = Number.isInteger(ab.x) ? ab.x : 4;
    if (need.includes("role")) next.role = ab.role || f.role;
    if (need.includes("tag")) next.tag = need.includes("own") ? (f.tags.includes(ab.tag) ? ab.tag : f.tags[0]) : (ab.tag || ALL_TAGS[0]);
    if (need.includes("universe")) next.universe = ab.universe || UNIVERSES[0];
    if (type === "adaptable" && Number.isInteger(ab.x)) next.x = ab.x;
    set({ ability: next });
  };
  const toggleTag = (t) => set({ tags: f.tags.includes(t) ? f.tags.filter((x) => x !== t) : [...f.tags, t] });
  const need = ABILITY_FIELDS[ab.type] || [];
  const bestRole = ROLES.map((r) => ({ r, v: fitIn(f, r.id) })).sort((a, b) => b.v - a.v)[0];
  return (
    <div data-lenis-prevent onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 120, background: "rgba(0,0,0,0.72)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`Edit ${f.name}`}
        style={{ width: "100%", maxWidth: 560, maxHeight: "92vh", overflowY: "auto", background: "#141519", borderRadius: "18px 18px 0 0", border: "1px solid rgba(255,255,255,0.12)", borderBottom: "none", padding: "18px 18px 26px", fontFamily: "'Barlow', system-ui, sans-serif" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}><TierBadge tier={f.tier} /><span className="a" style={{ fontSize: 26, color: "#f5f5f4" }}>{f.name}</span></div>
            <div style={{ fontSize: 13, color: "#a8a29e" }}>{f.series} · best as {bestRole.r.name} at {bestRole.v}</div>
          </div>
          <button onClick={onClose} aria-label="Close" style={{ background: "transparent", border: "none", color: "#a8a29e", fontSize: 26, cursor: "pointer", lineHeight: 1 }}>✕</button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div><div style={label}>Rating</div><Stepper testid="rating" label="Rating" value={f.rating} min={1} max={130} onChange={(v) => set({ rating: v })} /></div>
          <div><div style={label}>Cost (credits)</div><Stepper testid="cost" label="Cost in credits" value={f.cost} min={1} max={20} onChange={(v) => set({ cost: v })} /></div>
        </div>

        <div style={label}>Tier</div>
        <div style={{ display: "flex", gap: 6 }}>
          {TIERS.map((t) => <button key={t} type="button" onClick={() => set({ tier: t })} style={{ ...ghost, flex: 1, borderColor: f.tier === t ? RED : "rgba(255,255,255,0.18)", background: f.tier === t ? "rgba(255,45,53,0.16)" : "rgba(255,255,255,0.05)" }}>{t}</button>)}
        </div>

        <div style={label}>Signature role</div>
        <select data-testid="role" aria-label="Signature role" value={f.role} onChange={(e) => set({ role: e.target.value })} style={input}>
          {ROLES.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>

        <div style={label}>Tags · {f.tags.length} of {cap} for {f.tier} tier</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {ALL_TAGS.map((t) => {
            const on = f.tags.includes(t);
            return <button key={t} type="button" onClick={() => toggleTag(t)} aria-pressed={on} style={{ background: "transparent", border: "none", padding: 2, cursor: "pointer", opacity: on ? 1 : 0.8, filter: on ? "none" : "grayscale(1)", outline: on ? "2px solid rgba(255,255,255,0.55)" : "none", outlineOffset: 1, borderRadius: 999 }}><Tag t={t} /></button>;
          })}
        </div>

        <div style={label}>Ability</div>
        <input data-testid="ability-name" aria-label="Ability name" value={ab.name || ""} onChange={(e) => setAbility({ name: e.target.value })} placeholder="Ability name" style={input} />
        <select data-testid="ability-type" aria-label="Ability type" value={ab.type} onChange={(e) => setType(e.target.value)} style={{ ...input, marginTop: 8 }}>
          {ABILITY_TYPE_LIST.map((t) => <option key={t} value={t}>{ABILITY_LABEL[t] || t}</option>)}
        </select>
        <div style={{ display: "grid", gridTemplateColumns: need.length > 1 ? "1fr 1fr" : "1fr", gap: 12 }}>
          {need.includes("x") && <div><div style={label}>Bonus</div><Stepper testid="ability-x" label="Ability bonus" value={ab.x} min={1} max={40} onChange={(v) => setAbility({ x: v })} /></div>}
          {need.includes("role") && <div><div style={label}>In role</div><select aria-label="Role the ability applies in" value={ab.role} onChange={(e) => setAbility({ role: e.target.value })} style={input}>{ROLES.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>}
          {need.includes("tag") && <div><div style={label}>{TAG_FIELD_LABEL[ab.type] || "Tag"}</div><select aria-label="Tag the ability counts as" value={ab.tag} onChange={(e) => setAbility({ tag: e.target.value })} style={input}>{(need.includes("own") ? f.tags : ALL_TAGS).map((t) => <option key={t} value={t}>{t}</option>)}</select></div>}
          {need.includes("universe") && <div><div style={label}>Against</div><select aria-label="Ladder squad the ability targets" value={ab.universe} onChange={(e) => setAbility({ universe: e.target.value })} style={input}>{UNIVERSES.map((u) => <option key={u} value={u}>{u}</option>)}</select></div>}
        </div>
        <div style={{ marginTop: 8, fontSize: 13, color: "#c4b5fd" }}>Reads in game as: {abilityText(ab) || "—"}</div>

        {problems.length > 0 && <div data-testid="problems" style={{ marginTop: 14, padding: 10, borderRadius: 10, border: `1px solid ${RED}66`, background: "rgba(255,45,53,0.08)", fontSize: 14, color: "#fecaca" }}>{problems.map((p) => <div key={p}>• {p}</div>)}</div>}
        {changes.length > 0 && <div style={{ marginTop: 12, fontSize: 13, color: AMBER }}>Changed: {changes.join("; ")}</div>}

        <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
          <button type="button" onClick={onReset} disabled={!changes.length} style={{ ...ghost, flex: 1, opacity: changes.length ? 1 : 0.4 }}>Undo changes</button>
          <button type="button" onClick={onClose} style={{ ...btn(RED_FILL), flex: 1 }}>Done</button>
        </div>
      </div>
    </div>
  );
}

// ── the editor ──
export default function FighterEditor() {
  const [token, setToken] = useState(() => { try { return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || ""; } catch (e) { return ""; } });
  const [tokenDraft, setTokenDraft] = useState("");
  const [remember, setRemember] = useState(true);
  const [conn, setConn] = useState({ state: token ? "loading" : "none", message: "" });  // none | loading | ready | error
  const [base, setBase] = useState(() => CHARACTERS.map(clone));   // the roster edits are measured against
  const [sha, setSha] = useState("");
  const [draft, setDraft] = useState({});                           // id -> edited fighter
  const [openId, setOpenId] = useState("");
  const [query, setQuery] = useState("");
  const [tier, setTier] = useState("");
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [review, setReview] = useState(false);
  const [check, setCheck] = useState(null);
  const [note, setNote] = useState("");
  const [save, setSave] = useState({ state: "idle" });               // idle | saving | deploying | live | failed | error
  const pollRef = useRef(null);
  const baseRef = useRef(base);
  baseRef.current = base;

  const gh = async (path, opts = {}) => {
    const res = await fetch(API + path, { ...opts, headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", ...(opts.body ? { "Content-Type": "application/json" } : {}) } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const err = new Error(data.message || `GitHub answered ${res.status}`); err.status = res.status; throw err; }
    return data;
  };
  const loadLatest = async () => {
    setConn({ state: "loading", message: "" });
    try {
      const file = await gh(`/contents/${REPO.path}?ref=${REPO.branch}`);
      const list = JSON.parse(fromBase64(file.content));
      if (!Array.isArray(list) || !list.length) throw new Error("The fighters file on GitHub is empty or unreadable.");
      setDraft((d) => rebase(d, baseRef.current, list));
      setBase(list); setSha(file.sha); setConn({ state: "ready", message: "" });
    } catch (e) {
      if (e.status === 401) { try { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); } catch (e2) {} }
      setConn({ state: "error", message: e.status === 401 ? "GitHub rejected that token. Check it was copied in full and has not expired." : e.status === 404 ? "That token cannot see the animevs repository. It needs access to Hills201/animevs with Contents set to Read and write." : e.message });
    }
  };
  useEffect(() => { if (token) loadLatest(); }, [token]);
  useEffect(() => () => clearInterval(pollRef.current), []);

  const changedIds = Object.keys(draft).filter((id) => { const b = base.find((x) => x.id === id); return b && JSON.stringify(b) !== JSON.stringify(draft[id]); });
  useEffect(() => { window.__animevsEditorDirty = changedIds.length > 0; return () => { window.__animevsEditorDirty = false; }; }, [changedIds.length]);
  useEffect(() => {
    if (!changedIds.length) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changedIds.length]);

  const current = (id) => draft[id] || base.find((x) => x.id === id);
  const edited = useMemo(() => base.map((f) => draft[f.id] || f), [base, draft]);
  const invalid = changedIds.filter((id) => fighterProblems(draft[id]).length);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return edited.filter((f) => (!q || f.name.toLowerCase().includes(q) || f.series.toLowerCase().includes(q)) && (!tier || f.tier === tier) && (!onlyChanged || changedIds.includes(f.id)))
      .sort((a, b) => b.rating - a.rating || (a.name < b.name ? -1 : 1));
  }, [edited, query, tier, onlyChanged, changedIds.join("|")]);

  const connect = () => {
    const t = tokenDraft.trim();
    if (!t) return;
    try { sessionStorage.setItem(TOKEN_KEY, t); if (remember) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch (e) {}
    setTokenDraft("");
    if (t === token) loadLatest(); else setToken(t);   // same token again means "try again"
  };
  const forget = () => {
    try { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
    setToken(""); setSha(""); setConn({ state: "none", message: "" });
  };
  const openReview = () => {
    setReview(true); setSave({ state: "idle" }); setCheck(null);
    // let the panel paint before the simulation runs
    setTimeout(() => { try { setCheck({ before: measureRoster(base), after: measureRoster(edited) }); } catch (e) { setCheck({ error: e.message }); } }, 60);
  };
  const watchDeploy = (commitSha) => {
    const started = Date.now();
    clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const st = await gh(`/commits/${commitSha}/status`);
        const url = (st.statuses || []).map((x) => x.target_url).find(Boolean) || "";
        if (st.state === "success") { clearInterval(pollRef.current); setSave((s) => ({ ...s, state: "live", url })); }
        else if (st.state === "failure" || st.state === "error") { clearInterval(pollRef.current); setSave((s) => ({ ...s, state: "failed", url })); }
        else if (Date.now() - started > 6 * 60 * 1000) { clearInterval(pollRef.current); setSave((s) => ({ ...s, state: "unknown" })); }
      } catch (e) { clearInterval(pollRef.current); setSave((s) => ({ ...s, state: "unknown" })); }
    }, 6000);
  };
  const put = async (roster, message, fileSha) => gh(`/contents/${REPO.path}`, { method: "PUT", body: JSON.stringify({ message, content: toBase64(serializeFighters(roster)), sha: fileSha, branch: REPO.branch }) });
  const doSave = async () => {
    const previous = base;
    const summary = changedIds.map((id) => `${draft[id].name}: ${describeChange(base.find((x) => x.id === id), draft[id]).join(", ")}`);
    // A commit title should fit on one line (72 characters). Use the most detail that fits
    // whole: the change itself, else the names, else a count. The body always has everything.
    const names = changedIds.map((id) => draft[id].name).join(", ");
    const title = note.trim() || [`Fighter edit: ${summary.join("; ")}`, `Fighter edit: ${names}`, `Fighter edit: ${changedIds.length} fighters`].find((t) => t.length <= 72);
    setSave({ state: "saving" });
    try {
      const res = await put(edited, `${title}\n\n${summary.join("\n")}\n\nSaved from the fighter editor.`, sha);
      setBase(edited); setDraft({}); setSha(res.content.sha); setNote("");
      setSave({ state: "deploying", commit: res.commit.sha, link: res.commit.html_url, previous, count: summary.length });
      watchDeploy(res.commit.sha);
    } catch (e) {
      setSave({ state: "error", message: e.status === 409 || e.status === 422 ? "The fighters file changed on GitHub since you loaded it. Tap Reload latest, then make your changes again." : e.status === 403 || e.status === 404 ? "This token is not allowed to write to the repository. It needs Contents set to Read and write." : e.message });
    }
  };
  const undoSave = async () => {
    const prev = save.previous;
    setSave((s) => ({ ...s, state: "saving" }));
    try {
      const res = await put(prev, "Undo the last fighter edit\n\nThe previous roster was restored from the fighter editor.", sha);
      setBase(prev); setDraft({}); setSha(res.content.sha);
      setSave({ state: "deploying", commit: res.commit.sha, link: res.commit.html_url, previous: null, count: 0, undone: true });
      watchDeploy(res.commit.sha);
    } catch (e) { setSave((cur) => ({ ...cur, state: "failed", previous: prev, undoError: `The undo did not go through (${e.message}). Tap Undo to try again.` })); }
  };

  const open = openId ? current(openId) : null;
  const tooEasy = check && check.after && check.after.clears >= 0.05;
  const cantAfford = check && check.after && check.after.cheapest > BUDGET;
  const blocked = invalid.length > 0 || !check || !!check.error || tooEasy || cantAfford || (check.after && check.after.bad > 0);

  return (
    <div className="tIn" style={{ maxWidth: 720, margin: "0 auto", paddingBottom: 110, fontFamily: "'Barlow', system-ui, sans-serif" }}>
      <div className="a" style={{ fontSize: 30, color: "#f5f5f4" }}>FIGHTER EDITOR</div>
      <p style={{ fontSize: 15, color: "#a8a29e", margin: "4px 0 14px", lineHeight: 1.5 }}>
        Change ratings, costs, tiers, roles, tags and abilities. Saving updates the live game and every guide page in about a minute.
      </p>

      {/* connection */}
      {conn.state === "ready" ? (
        <div data-testid="connected" style={{ ...card, display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, borderColor: `${GREEN}55` }}>
          <div style={{ fontSize: 14, color: "#d6d3d1", flex: "1 1 220px" }}><b style={{ color: GREEN }}>Connected to GitHub.</b> Editing the latest saved roster ({base.length} fighters).</div>
          <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
            <button onClick={() => { if (!changedIds.length || window.confirm("Reloading discards your unsaved changes. Continue?")) { setDraft({}); loadLatest(); } }} style={ghost}>Reload latest</button>
            <button onClick={forget} style={ghost}>Forget token</button>
          </div>
        </div>
      ) : (
        <div style={card}>
          <div className="a" style={{ fontSize: 20, color: "#f5f5f4", marginBottom: 6 }}>{conn.state === "loading" ? "CONNECTING…" : "CONNECT TO SAVE"}</div>
          <div style={{ fontSize: 14, color: "#a8a29e", lineHeight: 1.55 }}>
            You can try edits and run the balance check without connecting. To save, paste a GitHub access token for this repository. One-time setup:
            <ol style={{ margin: "8px 0 0", paddingLeft: 20 }}>
              <li>On GitHub open <b>Settings → Developer settings → Personal access tokens → Fine-grained tokens</b> and tap <b>Generate new token</b>.</li>
              <li>Repository access: <b>Only select repositories</b>, then choose <b>{REPO.owner}/{REPO.name}</b>.</li>
              <li>Permissions: <b>Contents: Read and write</b> and <b>Commit statuses: Read-only</b>.</li>
              <li>Generate it, copy it, and paste it here.</li>
            </ol>
          </div>
          <input data-testid="token" aria-label="GitHub access token" type="password" autoComplete="off" value={tokenDraft} onChange={(e) => setTokenDraft(e.target.value)} placeholder="github_pat_…" style={{ ...input, marginTop: 12 }} />
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, color: "#d6d3d1", marginTop: 10 }}>
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember on this device
          </label>
          <div style={{ fontSize: 12, color: "#948e89", marginTop: 6, lineHeight: 1.5 }}>The token stays in this browser and is sent only to GitHub. Anyone who gets it can change this repository, so use a token limited to it and give it an expiry date.</div>
          {conn.state === "error" && <div data-testid="conn-error" style={{ fontSize: 14, color: "#fca5a5", marginTop: 10 }}>{conn.message}</div>}
          <button data-testid="connect" onClick={connect} disabled={!tokenDraft.trim() || conn.state === "loading"} style={{ ...btn(RED_FILL), marginTop: 12, width: "100%", opacity: tokenDraft.trim() ? 1 : 0.5 }}>Connect</button>
        </div>
      )}

      {/* find a fighter */}
      <input data-testid="search" aria-label="Search fighters" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a fighter or anime…" style={{ ...input, marginTop: 14 }} />
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "10px 0" }}>
        {["", ...TIERS].map((t) => <button key={t || "all"} onClick={() => setTier(t)} style={{ ...ghost, padding: "7px 12px", borderColor: tier === t ? RED : "rgba(255,255,255,0.18)", background: tier === t ? "rgba(255,45,53,0.16)" : "rgba(255,255,255,0.05)" }}>{t || "All tiers"}</button>)}
        <button onClick={() => setOnlyChanged((v) => !v)} style={{ ...ghost, padding: "7px 12px", borderColor: onlyChanged ? AMBER : "rgba(255,255,255,0.18)", color: onlyChanged ? AMBER : "#e7e5e4" }}>Changed ({changedIds.length})</button>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {list.map((f) => {
          const isChanged = changedIds.includes(f.id), bad = isChanged && fighterProblems(f).length > 0;
          return (
            <button key={f.id} data-testid={`row-${f.id}`} onClick={() => setOpenId(f.id)} className="hov"
              style={{ textAlign: "left", display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 10, cursor: "pointer", color: "#e7e5e4", fontFamily: "inherit",
                border: `1px solid ${bad ? RED : isChanged ? AMBER + "88" : "rgba(255,255,255,0.10)"}`, background: isChanged ? "rgba(251,191,36,0.06)" : "rgba(255,255,255,0.03)" }}>
              <TierBadge tier={f.tier} small />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 16, color: "#f5f5f4", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}{isChanged ? <span style={{ color: bad ? RED : AMBER, fontSize: 12, marginLeft: 8 }}>{bad ? "needs fixing" : "edited"}</span> : null}</div>
                <div style={{ fontSize: 12, color: "#a8a29e", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.series} · {f.ability?.name}: {abilityText(f.ability)}</div>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div className="a" style={{ fontSize: 22, color: "#f5f5f4", lineHeight: 1 }}>{f.rating}</div>
                <div style={{ fontSize: 12, color: "#a8a29e" }}>{f.cost} cr</div>
              </div>
            </button>
          );
        })}
        {!list.length && <div style={{ ...card, textAlign: "center", color: "#a8a29e" }}>No fighter matches that search.</div>}
      </div>

      {open && <EditSheet fighter={open} original={base.find((x) => x.id === openId)} onChange={(f) => setDraft((d) => ({ ...d, [openId]: f }))} onClose={() => setOpenId("")}
        onReset={() => setDraft((d) => { const n = { ...d }; delete n[openId]; return n; })} />}

      {/* sticky bar */}
      {(changedIds.length > 0 || save.state !== "idle") && !review && (
        <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 60, background: "rgba(11,12,16,0.96)", borderTop: "1px solid rgba(255,255,255,0.12)", padding: "12px 16px calc(12px + env(safe-area-inset-bottom, 0px))" }}>
          <div style={{ maxWidth: 720, margin: "0 auto", display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ flex: 1, fontSize: 15, color: "#e7e5e4" }}>{changedIds.length ? <><b>{changedIds.length}</b> fighter{changedIds.length === 1 ? "" : "s"} changed{invalid.length ? <span style={{ color: "#fca5a5" }}> · {invalid.length} need fixing</span> : null}</> : "Last save is shown in Review."}</div>
            <button data-testid="review" onClick={changedIds.length ? openReview : () => setReview(true)} style={btn(RED_FILL)}>{changedIds.length ? "Review & save" : "Review"}</button>
          </div>
        </div>
      )}

      {/* review & save */}
      {review && (
        <div data-lenis-prevent onClick={() => setReview(false)} style={{ position: "fixed", inset: 0, zIndex: 110, background: "rgba(0,0,0,0.72)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Review and save" style={{ width: "100%", maxWidth: 560, maxHeight: "92vh", overflowY: "auto", background: "#141519", borderRadius: "18px 18px 0 0", border: "1px solid rgba(255,255,255,0.12)", borderBottom: "none", padding: "18px 18px 26px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div className="a" style={{ fontSize: 24, color: "#f5f5f4" }}>REVIEW &amp; SAVE</div>
              <button onClick={() => setReview(false)} aria-label="Close" style={{ background: "transparent", border: "none", color: "#a8a29e", fontSize: 26, cursor: "pointer", lineHeight: 1 }}>✕</button>
            </div>

            {changedIds.length > 0 && <>
              <div style={label}>Your changes</div>
              <div data-testid="changes" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {changedIds.map((id) => <div key={id} style={{ fontSize: 14, color: "#e7e5e4", lineHeight: 1.45 }}><b>{draft[id].name}</b>: {describeChange(base.find((x) => x.id === id), draft[id]).join("; ")}{fighterProblems(draft[id]).length ? <span style={{ color: "#fca5a5" }}> — needs fixing</span> : null}</div>)}
              </div>

              <div style={label}>Balance check</div>
              <div data-testid="check" style={{ ...card, fontSize: 14, color: "#d6d3d1", lineHeight: 1.55 }}>
                {!check ? "Running 300 simulated teams up the ladder…" : check.error ? <span style={{ color: "#fca5a5" }}>The check could not run: {check.error}</span> : <>
                  <div>An average team reaches rung <b>{check.before.average.toFixed(2)}</b> now and <b style={{ color: Math.abs(check.after.average - check.before.average) < 0.005 ? "#f5f5f4" : AMBER }}>{check.after.average.toFixed(2)}</b> with your changes.</div>
                  <div>Teams clearing all {LADDER.length} rungs by luck: <b>{(check.before.clears * 100).toFixed(1)}%</b> now, <b style={{ color: tooEasy ? RED : "#f5f5f4" }}>{(check.after.clears * 100).toFixed(1)}%</b> after. The game's rule is under 5%.</div>
                  {tooEasy && <div style={{ color: "#fca5a5", marginTop: 6 }}>This would make the ladder too easy, and the site's build would refuse it. Lower some ratings before saving.</div>}
                  {cantAfford && <div style={{ color: "#fca5a5", marginTop: 6 }}>The seven cheapest fighters would cost {check.after.cheapest} credits, more than the {BUDGET}-credit budget, so a Draft run could not be finished.</div>}
                  {check.after.bad > 0 && <div style={{ color: "#fca5a5", marginTop: 6 }}>Some fighter and role combinations no longer produce a valid rating.</div>}
                  <div style={{ color: "#948e89", marginTop: 6, fontSize: 12 }}>From 300 random teams that fit the budget, each seated in its best roles. The full health check runs again when the site builds.</div>
                </>}
              </div>

              <div style={label}>Note for the history (optional)</div>
              <input data-testid="note" aria-label="Note for the history" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Buff the Chainsaw Man cast" maxLength={72} style={input} />

              {conn.state !== "ready" && <div style={{ fontSize: 14, color: AMBER, marginTop: 12 }}>Connect to GitHub on the main screen to save. Until then this is a sandbox.</div>}
              {invalid.length > 0 && <div style={{ fontSize: 14, color: "#fca5a5", marginTop: 12 }}>Fix the fighters marked “needs fixing” first.</div>}
              <button data-testid="save" onClick={doSave} disabled={blocked || conn.state !== "ready" || save.state === "saving"} style={{ ...btn(RED_FILL), width: "100%", marginTop: 14, opacity: blocked || conn.state !== "ready" ? 0.45 : 1 }}>
                {save.state === "saving" ? "Saving…" : `Save ${changedIds.length} change${changedIds.length === 1 ? "" : "s"} to the live game`}
              </button>
            </>}

            {save.state === "error" && <div data-testid="save-error" style={{ fontSize: 14, color: "#fca5a5", marginTop: 12 }}>{save.message}</div>}
            {["deploying", "live", "failed", "unknown"].includes(save.state) && (
              <div data-testid="save-status" style={{ ...card, marginTop: 14, borderColor: save.state === "live" ? `${GREEN}66` : save.state === "failed" ? `${RED}88` : "rgba(255,255,255,0.14)" }}>
                <div className="a" style={{ fontSize: 20, color: save.state === "live" ? GREEN : save.state === "failed" ? RED : "#f5f5f4" }}>
                  {save.state === "deploying" ? "SAVED · THE SITE IS REBUILDING…" : save.state === "live" ? "LIVE ✓" : save.state === "failed" ? "THE BUILD FAILED" : "SAVED"}
                </div>
                <div style={{ fontSize: 14, color: "#d6d3d1", lineHeight: 1.5, marginTop: 4 }}>
                  {save.state === "deploying" && "Your change is saved to GitHub. The live game updates when the build finishes, usually in about a minute. You can close this."}
                  {save.state === "live" && (save.undone ? "The previous roster is live again." : "Your change is live. Players get it the next time they load the game.")}
                  {save.state === "failed" && "The site's health check rejected this roster, so the live game is unchanged and still running the previous version. Undo the save to put the file back."}
                  {save.state === "unknown" && "The change is saved, but this page could not read the build result. Check the deployment in Vercel."}
                </div>
                {save.undoError && <div data-testid="undo-error" style={{ fontSize: 14, color: "#fca5a5", marginTop: 8 }}>{save.undoError}</div>}
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10 }}>
                  {save.link && <a href={save.link} target="_blank" rel="noopener noreferrer" style={{ ...ghost, textDecoration: "none" }}>See the change on GitHub</a>}
                  {save.url && <a href={save.url} target="_blank" rel="noopener noreferrer" style={{ ...ghost, textDecoration: "none" }}>Build details</a>}
                  {save.previous && save.state !== "deploying" && <button data-testid="undo" onClick={undoSave} style={ghost}>Undo this save</button>}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
