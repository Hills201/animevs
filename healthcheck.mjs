#!/usr/bin/env node
/**
 * animeVS health check
 * ---------------------------------------------------------------
 * From the repo root:   node healthcheck.mjs
 * Or a specific file:   node healthcheck.mjs path/to/v1.jsx
 *
 * Slices the pure game-logic section out of App.jsx and runs:
 *   1. data integrity   — dup ids, tier tag caps, signature roles, ladder refs
 *   2. codec table      — every character registered, append-only order intact,
 *                         no duplicates, within the 256-slot index
 *   3. synergy          — duo ids real, same-series, no duplicate pairs,
 *                         ladder opponents earn zero synergy
 *   4. NaN sweep        — every character in every role against every rung
 *   5. ceiling          — hill-climbs a real team; the ladder must stay clearable
 *   6. random average   — how far an average legal team gets (must stay hard)
 *   7. codec roundtrip  — team + result codes survive encode/decode
 *
 * Exits non-zero on failure, so it can gate a deploy.
 */
import assert from "node:assert/strict";
import {advance, streak, updateCareer, SEASON} from "./src/progress.js";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";

const SRC = process.argv[2] || "src/App.jsx";
if (!fs.existsSync(SRC)) {
  console.error(`Can't find ${SRC}. Run from the repo root, or pass a path.`);
  process.exit(1);
}

const raw = fs.readFileSync(SRC, "utf8");
const a = raw.indexOf("const CHARACTERS");
const b = raw.indexOf("const INK =");
if (a < 0 || b <= a) {
  console.error("Couldn't locate the logic section (`const CHARACTERS` ... `const INK =`).");
  process.exit(1);
}
const tmp = path.join(os.tmpdir(), `animevs-${Date.now()}.mjs`);
// The roster is its own JSON file; the sliced logic expects it as FIGHTERS.
const FIGHTERS_JSON = fs.readFileSync(path.join(path.dirname(SRC), "fighters.json"), "utf8");
fs.writeFileSync(tmp, "const FIGHTERS = " + FIGHTERS_JSON + ";\n" + raw.slice(a, b) + `
export { CHARACTERS, LADDER, ROLES, COUNTERS, BUDGET, PICKS, DUOS, DUO_BONUS, CODEC_IDS,
  byId, tagCapFor, roleFit, fittedRating, squadScore, autoAssign, resolveRung,
  resolvePvP, activeDuos, encodeTeam, decodeTeam, encodeResult, decodeResult,
  AUCTION_BUDGET, AUCTION_MAX_DRY, auctionOrder, auctionNew, auctionJoin, auctionStart,
  auctionOpen, auctionBid, auctionFold, auctionExpire, auctionNext, auctionLock,
  auctionMaxBid, auctionTeamValid, auctionClockMs, auctionKey, COMBOS };
`);
const G = await import(pathToFileURL(tmp).href);
fs.unlinkSync(tmp);

// The Daily puzzle's data lives beside App.jsx and is checked too when present.
let FACTS = null;
const factsPath = path.join(path.dirname(SRC), "animeFacts.js");
if (fs.existsSync(factsPath)) {
  try { FACTS = await import(pathToFileURL(factsPath).href); }
  catch (e) { console.error("animeFacts.js exists but failed to load: " + e.message); process.exit(1); }
}

const { CHARACTERS, LADDER, ROLES, COUNTERS, BUDGET, PICKS, DUOS, DUO_BONUS, CODEC_IDS,
        byId, tagCapFor, fittedRating, resolveRung, autoAssign, activeDuos,
        encodeTeam, decodeTeam, encodeResult, decodeResult, resolvePvP,
        AUCTION_BUDGET, auctionOrder, auctionNew, auctionJoin, auctionStart, auctionOpen,
        auctionBid, auctionFold, auctionExpire, auctionNext, auctionLock, auctionMaxBid,
        auctionTeamValid, auctionClockMs, auctionKey, squadScore, COMBOS } = G;

const roleIds = ROLES.map((r) => r.id);
const MINCOST = Math.min(...CHARACTERS.map((c) => c.cost));
const ABILITY_TYPES = ["copy","seal","reflect","burst","giant_hunter","role_synergy","counter_immune","tag_projection","rival_bonus",
                       "adaptable","clutch","aura_buff","overwhelm",
                       "underdog","series_bond","lone_wolf","specialist","hunter","catalyst"];
const problems = [];
const fail = (m) => problems.push(m);

// ── 1. data integrity ─────────────────────────────────────────────────────
const seen = new Set();
for (const c of CHARACTERS) {
  if (seen.has(c.id)) fail(`duplicate character id: ${c.id}`);
  seen.add(c.id);
  if (!Number.isFinite(c.rating) || !Number.isFinite(c.cost)) fail(`non-numeric rating/cost: ${c.id}`);
  if (!roleIds.includes(c.role)) fail(`unknown signature role on ${c.id}: ${c.role}`);
  if (c.tags.length > tagCapFor(c.tier)) fail(`tag cap broken: ${c.id} has ${c.tags.length}, tier ${c.tier} allows ${tagCapFor(c.tier)}`);
  if (new Set(c.tags).size !== c.tags.length) fail(`duplicate tags on ${c.id}`);
  if (c.ability && !ABILITY_TYPES.includes(c.ability.type)) fail(`unknown ability type on ${c.id}: ${c.ability.type}`);
  // An ability missing a field its type needs prints "+undefined" in the game and does nothing.
  const ab = c.ability;
  if (!ab) fail(`${c.id} has no ability`);
  else {
    const needs = { copy:["x"], burst:["x"], giant_hunter:["x"], role_synergy: ["x", "role"], tag_projection: ["tag"], rival_bonus: ["x", "universe"], clutch: ["x"], aura_buff: ["x"], overwhelm: ["x"],
                    underdog: ["x"], series_bond: ["x"], lone_wolf: ["x"], specialist: ["x", "tag", "own"], hunter: ["x", "tag"], catalyst: ["tag", "own"] }[ab.type] || [];
    if (!String(ab.name || "").trim()) fail(`${c.id}: ability has no name`);
    if (needs.includes("x") && !(Number.isFinite(ab.x) && ab.x > 0)) fail(`${c.id}: ${ab.type} ability needs a bonus (x)`);
    if (needs.includes("role") && !roleIds.includes(ab.role)) fail(`${c.id}: role_synergy ability needs a valid role`);
    if (needs.includes("tag") && !c.tags.concat(COUNTERS.flatMap((k) => [k.win, k.lose])).includes(ab.tag)) fail(`${c.id}: ${ab.type} ability needs a real tag`);
    // "your only X fighter" and "counts twice toward the X combo" make no sense without the tag
    if (ab.type === "tag_projection" && !COUNTERS.some(edge=>edge.win===ab.tag)) fail(c.id+" cannot attack with this projected tag");
    if (needs.includes("own") && !c.tags.includes(ab.tag)) fail(`${c.id}: ${ab.type} ability names "${ab.tag}", a tag this fighter does not have`);
    if (needs.includes("universe") && !LADDER.some((r) => r.universe === ab.universe)) fail(`${c.id}: rival_bonus targets "${ab.universe}", which is not a ladder squad, so it can never fire`);
  }
}
// Draft holds back the cost of the cheapest fighters still available, so a run can always
// be finished as long as the seven cheapest fit the budget to begin with.
const cheapestSeven = CHARACTERS.map((c) => c.cost).sort((x, y) => x - y).slice(0, PICKS).reduce((sum, x) => sum + x, 0);
if (cheapestSeven > BUDGET) fail(`the ${PICKS} cheapest fighters cost ${cheapestSeven}, more than the ${BUDGET}-credit budget: a Draft run could not be finished`);
for (const rung of LADDER) {
  if (rung.team.length !== PICKS) fail(`rung ${rung.rung} (${rung.title}) has ${rung.team.length} members, expected ${PICKS}`);
  for (const id of rung.team) if (!byId(id)) fail(`rung ${rung.rung} references missing character: ${id}`);
}

// ── 2. codec table ────────────────────────────────────────────────────────
// Share links index into CODEC_IDS. It is append-only: anything that reorders
// or inserts silently repoints every link already in the wild.
if (new Set(CODEC_IDS).size !== CODEC_IDS.length) fail("CODEC_IDS contains duplicate ids");
const unregistered = CHARACTERS.filter((c) => !CODEC_IDS.includes(c.id)).map((c) => c.id);
if (unregistered.length) fail(`not in CODEC_IDS (APPEND to the end, never insert): ${unregistered.join(", ")}`);
if (CODEC_IDS.length > 256) fail(`CODEC_IDS has ${CODEC_IDS.length} entries; the 8-bit index addresses only 256`);
// The first 148 entries are the original alphabetical seed. Everything after is
// an append. If the seed ever stops being sorted, someone inserted into it.
const SEED = 148;
const seed = CODEC_IDS.slice(0, Math.min(SEED, CODEC_IDS.length));
for (let i = 1; i < seed.length; i++) {
  if (seed[i] < seed[i - 1]) {
    fail(`CODEC_IDS seed block is no longer sorted at index ${i} ("${seed[i - 1]}" then "${seed[i]}") — something was inserted instead of appended, which repoints every existing share link`);
    break;
  }
}
const tombstones = CODEC_IDS.filter((id) => !byId(id));

// ── 3. synergy ────────────────────────────────────────────────────────────
const pairSeen = new Set();
for (const [x, y, label, kind] of DUOS) {
  const cx = byId(x), cy = byId(y);
  if (!cx) fail(`duo references unknown id: ${x}`);
  if (!cy) fail(`duo references unknown id: ${y}`);
  if (x === y) fail(`duo pairs a character with itself: ${x}`);
  if (!label) fail(`duo ${x} + ${y} has no label`);
  const key = [x, y].sort().join("~");
  if (pairSeen.has(key)) fail(`duplicate duo pair: ${x} + ${y}`);
  pairSeen.add(key);
  if (cx && cy && cx.series !== cy.series) fail(`cross-series duo: ${x} (${cx.series}) + ${y} (${cy.series})`);
}
// Ladder opponents must never earn synergy — that's what keeps the curve honest.
for (const rung of LADDER) {
  const opp = autoAssign(rung.team.map(byId));
  if (new Set(opp.map(m=>m.roleId)).size !== ROLES.length) fail("duplicate opponent role on rung "+rung.rung);
  const r = resolveRung(opp, rung);
  if (r.them.duoBonus !== 0) fail(`rung ${rung.rung} opponent earned synergy +${r.them.duoBonus}`);
}

// ── 3b. daily puzzle facts ────────────────────────────────────────────────
let dailyLine = "not present";
if (FACTS) {
  for (const p of FACTS.validateFacts(CHARACTERS)) fail("daily facts: " + p);
  // The rotation. Once every listed fighter has joined, a cycle must contain
  // each of them exactly once.
  const DAY = 86400000, N = CHARACTERS.length;
  const settled = FACTS.dailyCycle(CHARACTERS, new Date(Date.now() + 3 * N * DAY));
  const seen = new Set(settled.order.map((c) => c && c.id));
  if (settled.order.length !== seen.size) fail("daily: a fighter appears twice inside one cycle");
  if (seen.size !== N || settled.order.some((c) => !c)) fail(`daily: only ${seen.size}/${N} characters can ever be the answer`);
  // Adding a fighter must not disturb the schedule: every puzzle up to the end
  // of the cycle in progress stays the same, the next cycle is the old order
  // with the newcomer on the end, and so nobody repeats early.
  const now = new Date();
  const ghost = { ...CHARACTERS[0], id: "healthcheck-ghost", name: "Ghost" };
  const grown = [ghost, ...CHARACTERS];   // put first on purpose: roster order must not matter
  const added = [...FACTS.DAILY_ADDED, ["healthcheck-ghost", now.toISOString().slice(0, 10)]];
  const cur = FACTS.dailyCycle(CHARACTERS, now);
  let moved = 0;
  for (let d = 0; d < cur.order.length - cur.index; d++) {
    const when = new Date(now.getTime() + d * DAY);
    if (FACTS.dailyCharacter(CHARACTERS, when).id !== FACTS.dailyCharacter(grown, when, added).id) moved++;
  }
  if (moved) fail(`daily: adding a fighter changed ${moved} puzzle(s) in the cycle already running`);
  const nextStart = new Date(now.getTime() + (cur.order.length - cur.index) * DAY);
  const before = FACTS.dailyCycle(CHARACTERS, nextStart).order.map((c) => c.id);
  const after = FACTS.dailyCycle(grown, nextStart, added).order.map((c) => c.id);
  if (after.join() !== [...before, "healthcheck-ghost"].join()) fail("daily: adding a fighter reshuffled the next cycle");
  // Solve rate, played the way a clue-tracking person plays.
  const playOnce = (ans) => {
    let pool = [...CHARACTERS];
    for (let n = 1; n <= FACTS.GUESSES; n++) {
      const g = pool[Math.floor(Math.random() * pool.length)];
      if (g.id === ans.id) return n;
      const k = FACTS.compare(g, ans).map((x) => x.state).join("|");
      pool = pool.filter((p) => FACTS.compare(g, p).map((x) => x.state).join("|") === k && p.id !== g.id);
      if (!pool.length) return null;
    }
    return null;
  };
  let solved = 0, plays = 0, total = 0;
  for (const c of CHARACTERS) for (let r = 0; r < 8; r++) {
    const n = playOnce(c); plays++;
    if (n) { solved++; total += n; }
  }
  const rate = 100 * solved / plays;
  dailyLine = `${Object.keys(FACTS.CHARACTER_FACTS).length} fact rows, ${FACTS.COLUMNS.length} columns, ${FACTS.GUESSES} guesses — ${rate.toFixed(1)}% solved, avg ${(total / solved).toFixed(2)}`;
  if (rate < 80) fail(`daily too hard: only ${rate.toFixed(1)}% solved within ${FACTS.GUESSES} guesses`);
  if (rate > 99.5) fail(`daily too easy: ${rate.toFixed(1)}% solved — consider removing a column`);
}

// ── 4. NaN sweep ──────────────────────────────────────────────────────────
let combos = 0;
for (const c of CHARACTERS) for (const rid of roleIds) for (const rung of LADDER) {
  const r = resolveRung([{ character: c, roleId: rid }], rung);
  combos++;
  if (!Number.isFinite(r.me.total) || !Number.isFinite(r.them.total)) fail(`NaN score: ${c.id} / ${rid} / rung ${rung.rung}`);
}

// ── team helpers ──────────────────────────────────────────────────────────
const cost = (t) => t.reduce((s, m) => s + m.character.cost, 0);
function randomLegalTeam() {
  for (let attempt = 0; attempt < 300; attempt++) {
    const pool = [...CHARACTERS].sort(() => Math.random() - 0.5);
    const team = []; const used = new Set(); let spent = 0;
    for (const rid of roleIds) {
      const reserve = (PICKS - team.length - 1) * MINCOST;
      const cands = pool.filter((c) => !used.has(c.id) && spent + c.cost + reserve <= BUDGET);
      if (!cands.length) break;
      const c = cands[Math.floor(Math.random() * cands.length)];
      team.push({ character: c, roleId: rid }); used.add(c.id); spent += c.cost;
    }
    if (team.length === PICKS) return team;
  }
  return null;
}
// Objective: rungs cleared, tie-broken on margin so hill-climbing has a gradient.
// A plain greedy on fitted rating is duo-blind and understates the real ceiling.
const objective = (t) => {
  let cl = 0, margin = 0;
  for (const r of LADDER) { const s = resolveRung(t, r); margin += s.me.total - s.them.total; if (s.cleared) cl++; }
  return cl * 1e5 + margin;
};
const rungsCleared = (t) => LADDER.reduce((n, r) => n + (resolveRung(t, r).cleared ? 1 : 0), 0);
function climb(start) {
  let cur = start, best = objective(start), improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < PICKS; i++) {
      const others = cur.filter((_, j) => j !== i);
      const used = new Set(others.map((m) => m.character.id));
      const left = BUDGET - cost(others);
      for (const c of CHARACTERS) {
        if (used.has(c.id) || c.cost > left) continue;
        const cand = cur.map((m, j) => (j === i ? { character: c, roleId: m.roleId } : m));
        const s = objective(cand);
        if (s > best) { best = s; cur = cand; improved = true; }
      }
      for (let j = i + 1; j < PICKS; j++) {
        const cand = cur.map((m, k) =>
          k === i ? { character: m.character, roleId: cur[j].roleId } :
          k === j ? { character: m.character, roleId: cur[i].roleId } : m);
        const s = objective(cand);
        if (s > best) { best = s; cur = cand; improved = true; }
      }
    }
  }
  return { team: cur, cleared: rungsCleared(cur), spent: cost(cur) };
}

// ── 4b. team abilities and combos ─────────────────────────────────────────
// Each new ability kind must switch on under its condition and stay off otherwise,
// and ladder squads must earn no combo or series bond (they are one series by design).
{
  const seat = (list) => list.map((c, i) => ({ character: c, roleId: roleIds[i] }));
  const mk = (over) => ({ id: "t-" + Math.random(), name: "T", series: "S" + Math.random(), tier: "B", cost: 3, rating: 70, tags: ["melee"], role: "damage", ability: { name: "x", type: "clutch", x: 1 }, ...over });
  const total = (list, opp = []) => squadScore(seat(list), opp, 1, {}).total;
  const filler = () => mk({});
  const withAb = (ab, over = {}) => mk({ ability: { name: "A", ...ab }, ...over });
  const delta = (subject, mates, opp = []) => total([subject, ...mates], opp) - total([{ ...subject, ability: { name: "x", type: "clutch", x: 1 } }, ...mates], opp);
  const expect = (what, got, want) => { if (got !== want) fail(`ability check "${what}": expected ${want}, got ${got}`); };
  for (const fighter of CHARACTERS) {
    const seats = ["support", "support2"].includes(fighter.role) ? ["support","support2"] : [fighter.role];
    for (const role of seats) {
      expect(fighter.name + " signature in " + role, G.roleFit(fighter, role).bonus, 25);
    }
  }
  const clutch = seat([withAb({ type:"clutch", x:8 })]);
  const base = squadScore(clutch, [], 1, {}).base;
  for (const rungNumber of [1,5,6,7,8,9,10,11]) {
    const score = squadScore(clutch, [], 1, {rungNumber});
    const active = rungNumber >= 6 && rungNumber <= 10;
    expect("clutch on rung " + rungNumber, score.base - base, active ? 8 : 0);
    expect("clutch recap on rung " + rungNumber, score.abilityNotes.includes("A +8 on rung " + rungNumber), active);
  }
  const shield = withAb({type:"counter_immune"}, {tags:["range"]});
  const enemy = mk({tags:["speed","heal"]});
  const left = resolvePvP(seat([shield]),seat([enemy]));
  expect("one-sided block", left.b.immunityUsed?.bonus, 12);
  expect("weaker counter survives", left.b.bonus, 8);
  const right = resolvePvP(seat([enemy]),seat([shield]));
  expect("symmetric immunity", left.b.total, right.a.total);
  expect("both sides block", !!resolvePvP(seat([shield]),seat([shield])).a.immunityUsed, true);
  expect("no edge to block",resolvePvP(seat([shield]),seat([mk({tags:[]})])).b.bonus,0);
  for (const c of CHARACTERS.filter(c=>c.ability.type==="clutch")) {
    const without = {...c, ability:null};
    const duel = fighter => resolvePvP(seat([fighter]),seat([enemy])).a.total;
    expect(c.id+" Versus",duel(c)-duel(without),Math.ceil(c.ability.x/2));
  }
  const mirror = withAb({type:"reflect"},{tags:[]});
  const beams = seat([mk({tags:["energy"]}),mk({tags:["energy"]})]);
  const reflected = resolvePvP(seat([mirror]),beams);
  expect("reflection gains half rounded up", reflected.a.bonus, 8);
  expect("reflection removes transferred points", reflected.b.bonus, 7);
  expect("no physical reflection", resolvePvP(seat([mirror]),seat([enemy])).b.bonus, 20);
  const suppressor = withAb({type:"seal"});
  const squad = seat([withAb({type:"aura_buff",x:3}),withAb({type:"aura_buff",x:5}),filler()]);
  expect("one strongest aura suppressed", squadScore(squad,[]).base-squadScore(squad,[suppressor]).base,10);
  expect("borrow exact gap",delta(withAb({type:"copy",x:6}),[mk({rating:73})]),3);
  expect("copy capped",delta(withAb({type:"copy",x:6}),[mk({rating:88})]),6);
  expect("burst upside",delta(withAb({type:"burst",x:10}),[],[mk({rating:71})]),10);
  expect("burst drawback",delta(withAb({type:"burst",x:10}),[],[mk({rating:70})]),-4);
  const giant = mk({tags:["giant"]});
  expect("one giant",delta(withAb({type:"giant_hunter",x:4}),[],[giant]),4);
  expect("giants capped",delta(withAb({type:"giant_hunter",x:4}),[],[giant,giant,giant]),8);
  for(const c of CHARACTERS.filter(c=>c.ability.type==="adaptable")){
    if(!ROLES.some(r=>G.roleFit(c,r.id).bonus<10)) fail(c.id+" has no use for adaptability");
  }
  const bond = withAb({ type: "series_bond", x: 3 }, { series: "Crew" });
  expect("series bond, no crewmate", delta(bond, [filler(), filler()]), 0);
  expect("series bond, one crewmate", delta(bond, [mk({ series: "Crew" }), filler()]), 3);
  expect("series bond, three crewmates caps at two", delta(bond, [mk({ series: "Crew" }), mk({ series: "Crew" }), mk({ series: "Crew" })]), 6);
  const wolf = withAb({ type: "lone_wolf", x: 5 }, { series: "Crew" });
  expect("lone wolf alone", delta(wolf, [filler(), filler()]), 5);
  expect("lone wolf with a crewmate", delta(wolf, [mk({ series: "Crew" })]), 0);
  const spec = withAb({ type: "specialist", x: 6, tag: "barrier" }, { tags: ["barrier"] });
  expect("specialist, only one", delta(spec, [filler(), filler()]), 6);
  expect("specialist, a second barrier fighter", delta(spec, [mk({ tags: ["barrier"] })]), 0);
  const hunt = withAb({ type: "hunter", x: 8, tag: "giant" });
  expect("hunter, no giants", delta(hunt, [filler()], [mk({ tags: ["giant"] }), filler()]), 0);
  expect("hunter, two giants", delta(hunt, [filler()], [mk({ tags: ["giant"] }), mk({ tags: ["giant"] })]), 8);
  const dog = withAb({ type: "underdog", x: 6 }, { rating: 60 });
  expect("underdog, lowest rated", delta(dog, [filler(), filler()]), 6);
  expect("underdog, not the lowest", delta(dog, [mk({ rating: 50 })]), 0);
  const heal = () => mk({ tags: ["heal"] });
  expect("combo needs its number", squadScore(seat([heal(), filler()]), [], 1, {}).comboBonus, 0);
  expect("combo pays at its number", squadScore(seat([heal(), heal()]), [], 1, {}).comboBonus, 10);
  expect("combo grows per extra fighter", squadScore(seat([heal(), heal(), heal()]), [], 1, {}).comboBonus, 14);
  expect("combo is capped", squadScore(seat([heal(), heal(), heal(), heal(), heal(), heal()]), [], 1, {}).comboBonus, 18);
  const cat = withAb({ type: "catalyst", tag: "summon" }, { tags: ["summon"] });
  expect("catalyst counts twice", squadScore(seat([cat, mk({ tags: ["summon"] })]), [], 1, {}).comboBonus, 10);
  expect("no catalyst, same two fighters", squadScore(seat([mk({ tags: ["summon"] }), mk({ tags: ["summon"] })]), [], 1, {}).comboBonus, 0);
  for (const rung of LADDER) {
    const r = resolveRung(randomLegalTeam(), rung);
    if (r.them.comboBonus !== 0) fail(`rung ${rung.rung} opponent earned a combo bonus +${r.them.comboBonus}`);
  }
  if (new Set(COMBOS.map((k) => k.tag)).size !== COMBOS.length) fail("two combos share a tag");
  for (const k of COMBOS) if (CHARACTERS.filter((c) => c.tags.includes(k.tag)).length < k.need + 2) fail(`combo ${k.name} needs ${k.need} ${k.tag} fighters but too few exist`);
}

// ── 5. ceiling ────────────────────────────────────────────────────────────
let top = null;
for (let r = 0; r < 30; r++) {
  const t = randomLegalTeam();
  if (!t) continue;
  const res = climb(t);
  if (!top || res.cleared > top.cleared) top = res;
  if (top.cleared === LADDER.length) break;
}
if (!top) fail("couldn't build any legal team within budget — check costs vs BUDGET");
else if (top.cleared < LADDER.length) fail(`ladder looks unbeatable: best team found clears ${top.cleared}/${LADDER.length}`);

// ── 6. random average ─────────────────────────────────────────────────────
let sum = 0, n = 0, full = 0, withDuo = 0;
const hist = new Array(LADDER.length + 1).fill(0);
for (let i = 0; i < 1500; i++) {
  const t = randomLegalTeam();
  if (!t) continue;
  let reached = 0;
  for (const rung of LADDER) { if (resolveRung(t, rung).cleared) reached++; else break; }
  sum += reached; n++; hist[reached]++;
  if (reached === LADDER.length) full++;
  if (activeDuos(t).length) withDuo++;
}
if (n && full / n > 0.05) fail(`ladder too easy: ${(100 * full / n).toFixed(1)}% of random teams clear it (want under 5%)`);

// ── 7. codec roundtrip ────────────────────────────────────────────────────
// UTC streaks, repeat visits, a skipped day and bounded season history.
const once=advance(null, 10);
assert.equal(advance(once, 10).count, 1);
const twice=advance(once, 11);
assert.equal(streak(twice,12),2);
assert.equal(streak(twice,13),0);
assert.deepEqual(advance(twice,13),{day:13,count:1,best:2});
const legacy={xp:123,champions:2};
for(let i=0;i<9;i++)updateCareer(legacy,"draft",i,false,0);
updateCareer(legacy,"spin",10,true,2);
assert.equal(legacy.xp,123);
assert.equal(legacy.champions,2);
assert.equal(legacy.seasons[SEASON].spin.crowns,1);
assert.equal(legacy.seasons[SEASON].draft.best,8);
assert.equal(legacy.seasons[SEASON].recent.length,8);
let checks = 0, broken = 0;
for (let i = 0; i < 400; i++) {
  const t = randomLegalTeam();
  if (!t) continue;
  const tc = decodeTeam(encodeTeam(t));
  checks++;
  if (!tc || tc.error || tc.team.some((m, j) => m.character.id !== t[j].character.id || m.roleId !== t[j].roleId)) broken++;
  for (const reached of [0, 1, 7, 10]) {
    const encoded = encodeResult(t, reached);
    const rr = decodeResult(encoded);
    assert.equal(rr.version,"R2");
    const old = decodeResult("R1"+encoded.slice(2));
    assert.equal(old.version,"R1");
    assert.equal(old.reached,reached);
    checks++;
    if (!rr || rr.error || rr.reached !== reached ||
        rr.team.some((m, j) => m.character.id !== t[j].character.id || m.roleId !== t[j].roleId)) broken++;
  }
}
if (broken) fail(`${broken}/${checks} codec roundtrips failed`);


// ── 8. live auction ───────────────────────────────────────────────────────
// Plays whole auctions bot-vs-bot through the same pure transitions the
// browser uses, and checks the things that would ruin a real match: money
// going negative, a player stranded unable to fill their team, a fighter sold
// twice, an auction that never ends, or one seat having an edge.
const rnd = (n) => Math.floor(Math.random() * n);
const BOTS = {
  // Bids up to a noisy estimate of the fighter's worth, then lets go.
  value: (s, me) => {
    const c = byId(auctionOrder(s.seed)[s.lot]);
    const worth = Math.round(c.cost * (0.7 + Math.random() * 0.8));
    const next = s.hi + (Math.random() < 0.25 ? 2 : 1);
    return next <= Math.min(worth, auctionMaxBid(s, me)) ? { bid: next } : { fold: true };
  },
  // Throws random bids and folds at random.
  chaos: (s, me) => {
    const max = auctionMaxBid(s, me);
    if (max > s.hi && Math.random() < 0.7) return { bid: s.hi + 1 + rnd(Math.max(1, Math.min(4, max - s.hi))) };
    return { fold: true };
  },
  // Never takes part. Forces the unsold / auto-fill path.
  idle: () => ({ wait: true }),
};
function playAuction(botA, botB) {
  const bots = { a: BOTS[botA], b: BOTS[botB] };
  let s = auctionJoin(auctionNew((Math.random() * 1e9) | 0));
  s = auctionStart(s);
  let steps = 0, lots = 0;
  const audit = (tag) => {
    for (const w of ["a", "b"]) {
      if (s[w].money < 0) fail(`auction ${tag}: ${w} money went negative (${s[w].money})`);
      if (s[w].won.length > PICKS) fail(`auction ${tag}: ${w} holds ${s[w].won.length} fighters`);
      if (s[w].won.length < PICKS && s[w].money < PICKS - s[w].won.length) fail(`auction ${tag}: ${w} can no longer afford to fill their team`);
    }
    const ids = [...s.a.won, ...s.b.won].map((x) => x.id);
    if (new Set(ids).size !== ids.length) fail(`auction ${tag}: a fighter was sold twice`);
  };
  while (s.phase !== "lock" && steps++ < 5000) {
    if (s.phase === "spin") { s = auctionOpen(s); lots++; }
    else if (s.phase === "sold") s = auctionNext(s);
    else if (s.phase === "bid") {
      const first = Math.random() < 0.5 ? "a" : "b";
      let acted = false;
      for (const who of [first, first === "a" ? "b" : "a"]) {
        if (s.phase !== "bid") break;
        if (s.hiBy === who) continue;
        const act = bots[who](s, who);
        let n = null;
        if (act.bid) { n = auctionBid(s, who, act.bid); if (!n && act.bid <= auctionMaxBid(s, who) && act.bid > s.hi) fail(`legal bid refused: ${who} $${act.bid} over $${s.hi}`); }
        else if (act.fold) n = auctionFold(s, who);
        if (n) { s = n; acted = true; }
      }
      if (s.phase === "bid" && !acted) s = auctionExpire(s); // clock ran out
      else if (s.phase === "bid" && s.hiBy === null && s.folded && Math.random() < 0.01) s = auctionExpire(s);
    }
    audit(`${botA}/${botB} step ${steps}`);
  }
  if (s.phase !== "lock") { fail(`auction ${botA}/${botB} never finished (stuck in ${s.phase})`); return null; }
  for (const w of ["a", "b"]) if (s[w].won.length !== PICKS) fail(`auction ${botA}/${botB}: ${w} ended with ${s[w].won.length}/${PICKS} fighters`);
  // Lock both sides with auto-assigned roles and make sure the result resolves.
  const teams = {};
  for (const w of ["a", "b"]) {
    teams[w] = autoAssign(s[w].won.map((x) => byId(x.id))).map((m, i) => ({ character: m.character, roleId: roleIds[i] }));
    if (!auctionTeamValid(s, w, teams[w])) fail(`auction ${botA}/${botB}: ${w}'s own team failed validation`);
    s = auctionLock(s, w, encodeTeam(teams[w]));
  }
  if (!s || s.phase !== "done") { fail(`auction ${botA}/${botB} did not reach "done" after both locked`); return null; }
  const res = resolvePvP(teams.a, teams.b);
  if (!Number.isFinite(res.a.total) || !Number.isFinite(res.b.total)) fail(`auction ${botA}/${botB}: NaN in PvP result`);
  return { s, lots, res, teams };
}
// determinism + coverage of the lot order
const ord1 = auctionOrder(12345), ord2 = auctionOrder(12345), ord3 = auctionOrder(54321);
if (ord1.join() !== ord2.join()) fail("auction lot order is not deterministic for a given seed");
if (ord1.join() === ord3.join()) fail("auction lot order ignores the seed");
if (new Set(ord1).size !== CHARACTERS.length) fail("auction lot order does not contain every fighter exactly once");
// illegal moves must be refused
{
  let s = auctionStart(auctionJoin(auctionNew(7))); s = auctionOpen(s);
  if (auctionBid(s, "a", 0)) fail("auction accepted a $0 bid");
  if (auctionBid(s, "a", auctionMaxBid(s, "a") + 1)) fail("auction accepted a bid over the reserve cap");
  const s2 = auctionBid(s, "a", 3);
  if (!s2 || s2.hiBy !== "a") fail("auction refused a legal opening bid");
  if (auctionBid(s2, "a", 5)) fail("auction let the leader outbid themselves");
  if (auctionBid(s2, "b", 3)) fail("auction accepted a bid that only matched the current high");
  if (auctionFold(s2, "a")) fail("auction let the leader fold");
  const sold = auctionFold(s2, "b");
  if (!sold || sold.last.by !== "a" || sold.last.price !== 3 || sold.a.money !== AUCTION_BUDGET - 3) fail("auction mis-settled a conceded lot");
  if (auctionStart(s)) fail("auction restarted while already running");
}
const MATCHUPS = [["value", "value", 400], ["chaos", "chaos", 150], ["value", "chaos", 150], ["value", "idle", 60], ["idle", "idle", 10]];
let aGames = 0, aLots = 0, aSpent = 0, aFill = 0, aWinsA = 0, aDecided = 0;
for (const [x, y, count] of MATCHUPS) {
  for (let i = 0; i < count; i++) {
    const g = playAuction(x, y);
    if (!g) continue;
    aGames++; aLots += g.lots;
    if (x === "value" && y === "value") {
      aSpent += (2 * AUCTION_BUDGET - g.s.a.money - g.s.b.money) / 2;
      if (g.res.winner !== "tie") { aDecided++; if (g.res.winner === "a") aWinsA++; }
    }
    if ([...g.s.a.won, ...g.s.b.won].some((w) => w.auto)) aFill++;
  }
}
const seatA = aDecided ? 100 * aWinsA / aDecided : 50;
if (seatA < 38 || seatA > 62) fail(`auction seat bias: player A wins ${seatA.toFixed(1)}% of value-vs-value games (want 38–62%)`);

// ── report ────────────────────────────────────────────────────────────────
const L = (s = "") => console.log(s);
L(`animeVS health check — ${SRC}`);
L("─".repeat(60));
L(`roster       ${CHARACTERS.length} characters, ${new Set(CHARACTERS.map((c) => c.series)).size} series`);
L(`codec table  ${CODEC_IDS.length}/256 slots used, ${256 - CODEC_IDS.length} free${tombstones.length ? `, ${tombstones.length} tombstone(s)` : ""}`);
L(`synergy      ${DUOS.length} duos at +${DUO_BONUS} each, opponents +0 on every rung`);
L(`NaN sweep    ${combos.toLocaleString()} character × role × rung combos`);
L(`ceiling      ${top ? `${top.cleared}/${LADDER.length} rungs, ${top.spent}/${BUDGET} credits` : "n/a"}`);
if (top) {
  L(`             ${top.team.map((m) => m.character.name).join(", ")}`);
  const d = activeDuos(top.team);
  if (d.length) L(`             duos: ${d.length} (+${d.length * DUO_BONUS}) — ${d.map((x) => x.label).join(", ")}`);
}
L(`random teams avg ${(sum / Math.max(n, 1)).toFixed(2)} rungs over ${n} runs, ${full} full clears (${(100 * full / Math.max(n, 1)).toFixed(1)}%)`);
L(`             ${(100 * withDuo / Math.max(n, 1)).toFixed(1)}% land at least one duo by chance`);
L(`             distribution 0→${LADDER.length}: ${hist.join(" ")}`);
L(`codec        ${checks - broken}/${checks} roundtrips ok`);
L(`daily        ${dailyLine}`);
L(`auction      ${aGames} bot games, avg ${(aLots / Math.max(aGames, 1)).toFixed(1)} lots, value bots spend $${(aSpent / 400).toFixed(1)}/${AUCTION_BUDGET}, seat A wins ${seatA.toFixed(1)}%, ${aFill} needed auto-fill`);
L();
if (problems.length) {
  L(`✗ ${problems.length} problem${problems.length > 1 ? "s" : ""}:`);
  for (const p of problems) L("  · " + p);
  process.exit(1);
}
L("✓ all checks passed");
