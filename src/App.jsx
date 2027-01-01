import {Career, RunBar, ResultCard, fastReel, RoomResume} from "./Career.jsx";
import {advance, updateCareer, SEASON} from "./progress.js";
import Community, {pageOnly, usePlaySession} from "./Community.jsx";
import { ResumeRuns, Skyline, loadSolo, useSoloSave } from "./Solo.jsx";
import React, { useState, useMemo, Suspense, lazy } from "react";
import { dayNumber, GUESSES as DAILY_GUESSES } from "./dailyClock.js";
import { UPDATES } from "./updates.js";
import FIGHTERS from "./fighters.json";
import { gsap, useGSAP, revealOnScroll, parallax, startSmoothScroll, scrollToTop, smoothScrollToTop, prefersReducedMotion } from "./motion.js";
import { SpotlightCard, ShinyText, Magnet, CountUp } from "./reactbits.jsx";

// Code-split: these only download when the player opens them. Versus carries the
// Supabase client; Daily carries the facts database. Home stays small and fast.
const VersusMode = lazy(() => import("./Versus.jsx"));
import SupportPopup from "./SupportPopup.jsx";
const DailyGame = lazy(() => import("./DailyGame.jsx"));
// The fighter editor (?edit) is the owner's tool; players never download it.
const FighterEditor = lazy(() => import("./FighterEditor.jsx"));
// React Bits SplitText pulls in GSAP's ScrollTrigger + SplitText plugins, so it loads on demand (battle screen).
const SplitText = lazy(() => import("./SplitText.jsx"));
// Analytics are non-essential, so they load after the page is idle.
const Analytics = lazy(() => import("@vercel/analytics/react").then((m) => ({ default: m.Analytics })));
const SpeedInsights = lazy(() => import("@vercel/speed-insights/react").then((m) => ({ default: m.SpeedInsights })));

// ─── ROSTER ─────────────────────────────────────────────────────────────────
// The roster lives in src/fighters.json, one fighter per line, so the fighter
// editor (open the site with ?edit) can rewrite it without touching code. Edit a
// fighter there or in the editor; the format must stay valid JSON.
const CHARACTERS = FIGHTERS;
// CHARACTERS is mutable so the in-app editor can tune values for the session.
const byId = (id) => CHARACTERS.find((c) => c.id === id);
const ALL_TAGS = ["melee","range","mobility","barrier","element","giant","aura","summon","speed","energy","stealth","psychic","regen","transform","heal"];
// Max tags a character may hold, by tier (higher tier = more versatile).
// Tags are kept few on purpose: a fighter holds only the ones that define them, so
// role fit, counters and combos are real choices.
const TIER_TAG_CAP = { SS:5, S:5, A:4, B:4, C:3 };
const tagCapFor = (tier) => TIER_TAG_CAP[tier] || 4;
const ABILITY_TYPE_LIST = ["copy","seal","reflect","burst","giant_hunter","role_synergy","counter_immune","tag_projection","rival_bonus","adaptable","clutch","aura_buff","overwhelm","underdog","series_bond","lone_wolf","specialist","hunter","catalyst"];

// ─── LADDER (10 rungs) ─────────────────────────────────────────────────────
const LADDER = [
  { rung:1, title:"Slayers & Demons", universe:"Demon Slayer", team:["muzan-demon-slayer","kokushibo-demon-slayer","gyomei-demon-slayer","akaza-demon-slayer","tanjiro-demon-slayer","giyu-demon-slayer","shinobu-demon-slayer"], boost:0.745 },
  { rung:2, title:"Heroes & Monsters", universe:"One Punch Man", team:["saitama-one-punch-man","blast-one-punch-man","garou-one-punch-man","tatsumaki-one-punch-man","boros-one-punch-man","bang-one-punch-man","genos-one-punch-man"], boost:0.80 },
  { rung:3, title:"Clover Kingdom", universe:"Black Clover", team:["julius-black-clover","asta-black-clover","yuno-black-clover","noelle-black-clover","yami-black-clover","mereoleona-black-clover","zagred-black-clover"], boost:0.84 },
  { rung:4, title:"Britannia Legends", universe:"Seven Deadly Sins", team:["escanor-seven-deadly-sins","meliodas-seven-deadly-sins","zeldris-seven-deadly-sins","estarossa-seven-deadly-sins","ban-seven-deadly-sins","merlin-seven-deadly-sins","gowther-seven-deadly-sins"], boost:0.86 },
  { rung:5, title:"The Nen Masters", universe:"Hunter x Hunter", team:["meruem-hunter-x-hunter","netero-hunter-x-hunter","chrollo-hunter-x-hunter","gon-hunter-x-hunter","feitan-hunter-x-hunter","neferpitou-hunter-x-hunter","hisoka-hunter-x-hunter"], boost:0.915 },
  { rung:6, title:"Cursed Elite", universe:"Jujutsu Kaisen", team:["sukuna-jujutsu-kaisen","gojo-satoru-jujutsu-kaisen","yuta-jujutsu-kaisen","geto-jujutsu-kaisen","maki-jujutsu-kaisen","hakari-jujutsu-kaisen","todo-jujutsu-kaisen"], boost:0.875 },
  { rung:7, title:"Soul Society", universe:"Bleach", team:["yhwach-bleach","aizen-bleach","ichigo-bleach","kenpachi-bleach","ulquiorra-bleach","byakuya-bleach","kisuke-bleach"], boost:0.99 },
  { rung:8, title:"Leaf Legends", universe:"Naruto", team:["naruto-naruto","hashirama-naruto","madara-naruto","obito-naruto","itachi-naruto","tsunade-naruto","minato-naruto"], boost:0.935 },
  { rung:9, title:"Grand Line Legends", universe:"One Piece", team:["luffy-one-piece","kaido-one-piece","shanks-one-piece","sanji-one-piece","mihawk-one-piece","zoro-one-piece","doflamingo-one-piece"], boost:1.05 },
  { rung:10, title:"Cosmic Rivals", universe:"Dragon Ball", team:["beerus-dragon-ball","goku-dragon-ball","vegeta-dragon-ball","jiren-dragon-ball","broly-dragon-ball","gohan-dragon-ball","cell-dragon-ball"], boost:1.08 },
];

// ─── ROLES ─────────────────────────────────────────────────────────────────
// Each role "wants" certain tags. A character that fits its role gains a bonus;
// a poor fit takes a penalty. This is the draft-good-characters-into-good-roles layer.
const ROLES = [
  { id:"captain",  name:"Captain",      blurb:"Raw power",   wants:["melee","aura","range"],       color:"#ffb020" },
  { id:"vice",     name:"Vice-Captain", blurb:"Second-in-command", wants:["aura","melee","mobility"], color:"#f97316" },
  { id:"tank",     name:"Tank",         blurb:"Durability",  wants:["giant","barrier","melee"],    color:"#3b82f6" },
  { id:"damage",   name:"Damage",       blurb:"Offense",     wants:["range","element","melee"],    color:"#ef4444" },
  { id:"support",  name:"Support",      blurb:"Utility",     wants:["summon","mobility","barrier"],color:"#22c55e" },
  { id:"support2", name:"Support II",   blurb:"Utility",     wants:["summon","mobility","element"],color:"#14b8a6" },
  { id:"healer",   name:"Healer",       blurb:"Sustain",     wants:["heal","aura","element","summon"],    color:"#a855f7" },
];
const roleById = (id) => ROLES.find((r) => r.id === id);

// Role-fit: count how many of the character's tags the role wants.
// 2+ matches = perfect (+15 pts), 1 match = decent (+5 pts), 0 = misfit (+0).
// PLUS: if placed in the character's canonical/signature role, an extra +10 pts.
function sameSignatureRole(character, roleId) {
  if (!character?.role) return false;
  if (character.role === roleId) return true;
  // Support and Support II are one signature-role family.
  return (character.role === "support" && roleId === "support2") || (character.role === "support2" && roleId === "support");
}
function roleFit(character, roleId) {
  const role = roleById(roleId);
  if (!character || !role) return { bonus: 0, label: "—", tone: "none", matches: 0, signature: false };
  const signature = sameSignatureRole(character, roleId);
  // A fighter's signature role is always a perfect fit, whatever their tags say.
  const matches = signature ? Math.max(2, character.tags.filter((t) => role.wants.includes(t)).length) : character.tags.filter((t) => role.wants.includes(t)).length;
  let base;
  if (matches >= 2) base = { bonus: 15, label: "Perfect fit", tone: "great", matches };
  else if (matches === 1) base = { bonus: 5, label: "Good fit", tone: "good", matches };
  else base = { bonus: 0, label: "Misfit", tone: "bad", matches };
  if (signature) {
    // Signature placement always adds its bonus on top — never punished for a tag mismatch.
    return { ...base, bonus: base.bonus + 10, label: matches >= 2 ? "Perfect fit · Signature" : matches === 1 ? "Good fit · Signature" : "Signature role", tone: matches >= 2 ? "great" : "good", signature: true };
  }
  return { ...base, signature: false };
}
function displayFit(character, roleId) {
  const fit = roleFit(character, roleId);
  return character.ability?.type === "adaptable" && fit.bonus < 10
    ? {...fit, label:"Adaptable", tone:"good"} : fit;
}
function fittedRating(character, roleId) {
  return Math.round(character.rating + roleFit(character, roleId).bonus);
}
// What a fighter is worth in a seat, as shown next to them: rating, role fit and the
// ability bonuses that depend only on the seat (role synergy, adaptable). Bonuses that
// depend on the rest of the team or the rung (aura, clutch, top-rated) are shown as a
// separate "abilities" line, so the numbers on screen add up to the team's score.
function seatRating(character, roleId) {
  return fittedRatingWithAbility({ character, roleId }, {});
}
const teamSeatTotal = (team) => team.filter(Boolean).reduce((sum, m) => sum + seatRating(m.character, m.roleId), 0);

const BUDGET = 50;
const PICKS = 7;
const DRAW_SIZE = 5;
const MAX_REROLLS_SPIN = 1;
const MAX_REROLLS_DRAFT = 2;
const MAX_REROLLS = 3; // legacy fallback (unused directly)

// ─── COUNTERS (team-level) ──────────────────────────────────────────────────
const COUNTER_TIERS = {
  situational: { label:"Situational", one:8 },
  core: { label:"Core", one:10 },
  strong: { label:"Strong", one:12 },
};
const COUNTERS = [
  { win:"range", lose:"melee", label:"Range > Melee", tier:"core" },
  { win:"mobility", lose:"range", label:"Mobility > Range", tier:"strong" },
  { win:"melee", lose:"mobility", label:"Melee > Mobility", tier:"core" },
  { win:"barrier", lose:"element", label:"Barrier > Element", tier:"strong" },
  { win:"giant", lose:"melee", label:"Giant > Melee", tier:"situational" },
  { win:"aura", lose:"barrier", label:"Aura > Barrier", tier:"core" },
  { win:"speed", lose:"giant", label:"Speed > Giant", tier:"strong" },
  { win:"energy", lose:"barrier", label:"Energy > Barrier", tier:"core" },
  { win:"stealth", lose:"summon", label:"Stealth > Summon", tier:"situational" },
  { win:"psychic", lose:"speed", label:"Psychic > Speed", tier:"strong" },
  { win:"regen", lose:"element", label:"Regen > Element", tier:"situational" },
  { win:"transform", lose:"stealth", label:"Transform > Stealth", tier:"core" },
  { win:"heal", lose:"regen", label:"Heal > Regen", tier:"situational" },
];
const COUNTER_BONUS = 15; // legacy cap/reference; actual edge rewards are tier + advantage scaled
const tagCount = (team, tag) => team.reduce((n, c) => n + (Array.isArray(c?.tags) && c.tags.includes(tag) ? 1 : 0), 0);

function counterReward(edge, advantage) {
  const cfg = COUNTER_TIERS[edge.tier] || COUNTER_TIERS.core;
  // One tag of advantage starts modestly; stacking the same advantage increases
  // the reward, capped at +20 so a single matchup can never dominate a rung.
  return Math.min(20, cfg.one + Math.max(0, advantage - 1) * 5);
}

function projectCounterTags(team) {
  return team.flatMap((m) => {
    const ab = m?.character?.ability;
    return ab?.type === "tag_projection" && ab.tag ? [ab.tag] : [];
  });
}

function counterEdgesFor(myTeam, oppChars) {
  const clean = myTeam.filter(Boolean);
  const chars = clean.map((m) => m.character);
  const projected = projectCounterTags(clean);
  const countWith = (tag) => tagCount(chars, tag) + projected.filter((t) => t === tag).length;
  const edges = [];
  for (const ctr of COUNTERS) {
    const winCount = countWith(ctr.win);
    const loseCount = tagCount(oppChars, ctr.lose);
    const advantage = winCount - loseCount;
    if (winCount > 0 && advantage > 0) {
      edges.push({ ...ctr, advantage, bonus: counterReward(ctr, advantage) });
    }
  }
  return edges.sort((a,b) => b.bonus - a.bonus || b.advantage - a.advantage);
}

function applyStrongestCounterImmunity(score) {
  if (score.edgeDetails.length === 0) return score;
  const blocked = score.edgeDetails[0];
  const nextDetails = score.edgeDetails.slice(1);
  return {
    ...score,
    total: score.total - blocked.bonus,   // duoBonus is untouched — immunity blocks counters, not synergy
    bonus: score.bonus - blocked.bonus,
    edgeDetails: nextDetails,
    edges: nextDetails.map((e) => e.label),
    immunityUsed: blocked,
  };
}

// ─── ABILITIES ──────────────────────────────────────────────────────────────
// Effect types and how each reads. Effects hook into rating/counter/role math.
const ABILITY_INFO = {
  copy: (a) => `Match your strongest teammate’s base rating, up to +${a.x}`,
  seal: () => "Suppress the strongest enemy neighbour buff",
  reflect: () => "Reflect half the strongest enemy Energy or Aura counter, rounded up",
  burst: (a) => `+${a.x} against a stronger base fighter, otherwise −4`,
  giant_hunter: (a) => `+${a.x} per enemy giant (up to 2)`,
  role_synergy:   (a) => `+${a.x} rating as ${roleById(a.role)?.name || a.role}`,
  counter_immune: ()  => `Blocks the strongest enemy counter`,
  tag_projection: (a) => `Counts as ${a.tag} for counters`,
  rival_bonus:    (a) => `+${a.x} team vs ${a.universe}`,
  adaptable:      ()  => `At least +10 fit in any role`,
  clutch:         (a) => `+${a.x} on rungs 6–10 · +${Math.ceil(a.x / 2)} in Versus`,
  aura_buff:      (a) => `+${a.x} to neighboring roles`,
  overwhelm:      (a) => `+${a.x} if your highest-rated fighter`,
  underdog:       (a) => `+${a.x} if your lowest-rated fighter`,
  series_bond:    (a) => `+${a.x} per teammate from their series (up to 2)`,
  lone_wolf:      (a) => `+${a.x} if nobody else is from their series`,
  specialist:     (a) => `+${a.x} if your only ${a.tag} fighter`,
  hunter:         (a) => `+${a.x} vs teams with 2+ ${a.tag}`,
  catalyst:       (a) => `Counts twice toward the ${comboFor(a.tag)?.name || a.tag} combo`,
};
// Abilities that depend on the rest of the team or on the opponent, worked out for one
// member. Returns the points the ability adds right now (0 if it is not switched on).
// `synergy:false` (the ladder's opponent side) turns off the same-series bond, for the
// same reason ladder squads earn no duo bonus: they are all one series by design.
function teamAbilityBonus(member, chars, oppChars, ctx = {}) {
  const c = member.character, ab = c.ability;
  if (!ab) return 0;
  const x = ab.x || 0;
  const mates = chars.filter((o) => o.series === c.series).length - 1;
  switch (ab.type) {
    case "copy": return Math.min(x, Math.max(c.rating, ...chars.map(o => o.rating)) - c.rating);
    case "burst": return !oppChars?.length ? 0 : oppChars.some(o => o.rating > c.rating) ? x : -4;
    case "giant_hunter": return x * Math.min(2, tagCount(oppChars || [], "giant"));
    case "underdog":    return c.rating === Math.min(...chars.map((o) => o.rating)) ? x : 0;
    case "series_bond": return ctx.synergy === false ? 0 : x * Math.min(2, Math.max(0, mates));
    case "lone_wolf":   return mates === 0 ? x : 0;
    case "specialist":  return c.tags.includes(ab.tag) && tagCount(chars, ab.tag) === 1 ? x : 0;
    case "hunter":      return tagCount(oppChars || [], ab.tag) >= 2 ? x : 0;
    default:            return 0;
  }
}

// ─── TEAM COMBOS ────────────────────────────────────────────────────────────
// Stack enough fighters who share a tag and the team earns a named bonus. The more
// common the tag, the more of it a combo needs. A fighter with the "catalyst" ability
// counts twice toward their tag's combo. Like duos, combos are the PLAYER'S bonus on
// the solo ladder; in Versus both teams earn them.
const COMBO_BASE = 10, COMBO_STEP = 4, COMBO_MAX = 18;
const COMBOS = [
  { tag:"melee",     need:6, name:"Brawl" },
  { tag:"range",     need:5, name:"Firing Line" },
  { tag:"speed",     need:4, name:"Blitz" },
  { tag:"element",   need:4, name:"Elemental Storm" },
  { tag:"aura",      need:4, name:"Overwhelming Presence" },
  { tag:"energy",    need:4, name:"Power Surge" },
  { tag:"mobility",  need:4, name:"Hit and Run" },
  { tag:"transform", need:3, name:"Final Forms" },
  { tag:"regen",     need:3, name:"Undying" },
  { tag:"barrier",   need:3, name:"Iron Wall" },
  { tag:"summon",    need:3, name:"Legion" },
  { tag:"stealth",   need:3, name:"Shadow Ops" },
  { tag:"giant",     need:2, name:"Colossi" },
  { tag:"heal",      need:2, name:"Field Hospital" },
  { tag:"psychic",   need:2, name:"Mind Games" },
];
const comboFor = (tag) => COMBOS.find((k) => k.tag === tag);
// Every combo with how far along the team is. `on` marks the ones that pay.
function comboProgress(team) {
  const clean = team.filter(Boolean);
  const chars = clean.map((m) => m.character);
  return COMBOS.map((k) => {
    const catalysts = chars.filter((c) => c.ability && c.ability.type === "catalyst" && c.ability.tag === k.tag && c.tags.includes(k.tag)).length;
    const count = tagCount(chars, k.tag) + catalysts;
    const on = count >= k.need;
    return { ...k, count, on, bonus: on ? Math.min(COMBO_MAX, COMBO_BASE + (count - k.need) * COMBO_STEP) : 0, label: k.name };
  });
}
const activeCombos = (team) => comboProgress(team).filter((k) => k.on);

// What a team is worth before it meets an opponent: seats, auras, team abilities, duos
// and combos. Counters, hunters and rung bonuses need an opponent and are left out.
function teamPreviewTotal(list) {
  const clean = list.filter(Boolean);
  return clean.length ? Math.round(squadScore(clean, [], 1, {}).total) : 0;
}
// Live preview for the build board: what seating `character` in `roleId` would add to
// the team as it stands, and the named things it would switch on.
function placementPreview(team, character, roleId) {
  const before = ROLES.map((r) => team[r.id]).filter(Boolean);
  const after = [...before, { character, roleId }];
  const gain = teamPreviewTotal(after) - teamPreviewTotal(before);
  const names = (list, key) => new Set(list.map(key));
  const hadCombos = names(activeCombos(before), (k) => k.tag);
  const hadDuos = names(activeDuos(before), (d) => d.a + d.b);
  const unlocks = [
    ...activeCombos(after).filter((k) => !hadCombos.has(k.tag)).map((k) => `${k.name} combo`),
    ...activeDuos(after).filter((d) => !hadDuos.has(d.a + d.b)).map((d) => d.label),
  ];
  return { gain, unlocks };
}
// For each seated fighter: the points they are getting from the team right now (auras
// received plus their own team ability), and whether their ability is switched on.
function teamBonusByRole(team) {
  const clean = ROLES.map((r) => team[r.id]).filter(Boolean);
  const chars = clean.map((m) => m.character);
  const aura = auraTargets(clean);
  const maxRating = chars.length ? Math.max(...chars.map((c) => c.rating)) : 0;
  const out = {};
  for (const m of clean) {
    const own = teamAbilityBonus(m, chars, [], {});
    const top = m.character.ability && m.character.ability.type === "overwhelm" && m.character.rating === maxRating ? (m.character.ability.x || 0) : 0;
    const seatOn = seatRating(m.character, m.roleId) - m.character.rating - roleFit(m.character, m.roleId).bonus > 0;
    const t = m.character.ability ? m.character.ability.type : "";
    // true/false for abilities the board can judge; null for ones that wait for the fight
    const on = ["seal", "reflect", "burst", "giant_hunter", "hunter", "clutch", "counter_immune", "tag_projection", "rival_bonus"].includes(t) ? null
      : t === "aura_buff" ? ROLES.some((r, i) => Math.abs(i - ROLES.findIndex((q) => q.id === m.roleId)) === 1 && team[r.id])
      : t === "catalyst" ? true
      : own > 0 || top > 0 || seatOn;
    out[m.roleId] = { bonus: (aura[m.roleId] || 0) + own + top, on };
  }
  return out;
}
function abilityText(ab) {
  if (!ab) return "";
  const fn = ABILITY_INFO[ab.type];
  return fn ? fn(ab) : "";
}

// Role-fit with ability awareness (adaptable ignores misfit).
function fittedRatingWithAbility(member, ctx) {
  const { character, roleId } = member;
  let fit = roleFit(character, roleId);
  const ab = character.ability;
  if (ab?.type === "adaptable") fit = { ...fit, bonus: Math.max(10, fit.bonus) };
  let r = character.rating + fit.bonus;
  if (!ab) return Math.round(r);
  const ax = ab.x || 0; // guard: a missing bonus value must never poison the total
  // role_synergy
  if (ab.type === "role_synergy" && ab.role === roleId) r += ax;
  // Full bonus on hard rungs, half in Versus. Normalize the rung so an unexpected
  // string/object value can never accidentally activate the bonus early.
  const rungNumber = Number(ctx?.rungNumber);
  const isHardRung = Number.isFinite(rungNumber) && rungNumber >= 6 && rungNumber <= 10;
  if (ab.type === "clutch") r += ctx?.versus ? Math.ceil(ax / 2) : isHardRung ? ax : 0;
  // overwhelm: if this is the team's highest base rating
  if (ab.type === "overwhelm" && ctx && ctx.isHighest) r += ax;
  return Math.round(r);
}

// Which team members are adjacent (for aura_buff). Roles are ordered; neighbors
// are the slots before/after in the ROLES array order.
function auraTargets(team) {
  const order = ROLES.map((r) => r.id);
  const bonusByRole = {};
  team.forEach((m) => {
    if (m && m.character.ability && m.character.ability.type === "aura_buff") {
      const idx = order.indexOf(m.roleId);
      [idx - 1, idx + 1].forEach((n) => {
        if (n >= 0 && n < order.length) {
          const rid = order[n];
          bonusByRole[rid] = (bonusByRole[rid] || 0) + (m.character.ability.x || 0);
        }
      });
    }
  });
  return bonusByRole;
}

// team is array of { character, roleId }. ctx carries rung info for abilities.
// ─── SQUAD SYNERGY (duos) ──────────────────────────────────────────────────
// Certain canonical pairings — family, mentor/student, sworn rivals, lifelong
// partners — pay a flat bonus when BOTH fighters are on your squad. Flat, like
// every other scoring layer, so the breakdown still adds up in a player's head.
//
// Rules of the system:
//   · Both fighters must be on the squad. Role placement doesn't matter.
//   · Every matching pair pays out, so three-character groups (the Shiganshina
//     Trio, the Chainsaw Man flatshare) are listed as their three pairs and
//     stack to +36.
//   · Pairs are always same-series — checked by a guard below.
//   · SOLO LADDER: synergy is the PLAYER'S bonus only. The ladder squads are
//     canon teams stuffed with duos (Goku/Vegeta, Naruto/Minato, Saitama/Genos),
//     and letting them claim it would hand the most points to the hardest rungs
//     while rungs 1, 3, 5 and 7 got nothing. In PvP both sides get synergy,
//     because both sides are players who drafted for it.
const DUO_BONUS = 12;
const DUOS = [
  ["naruto-naruto", "minato-naruto", "Father & Son", "family"],
  ["naruto-naruto", "jiraiya-naruto", "Master & Student", "mentor"],
  ["naruto-naruto", "kakashi-naruto", "Sensei & Student", "mentor"],
  ["naruto-naruto", "gaara-naruto", "Kindred Jinchuriki", "bond"],
  ["kakashi-naruto", "might-guy-naruto", "Eternal Rivals", "rival"],
  ["hashirama-naruto", "madara-naruto", "Rivals of the Valley", "rival"],
  ["itachi-naruto", "obito-naruto", "Akatsuki Cell", "bond"],
  ["jiraiya-naruto", "tsunade-naruto", "Legendary Sannin", "bond"],
  ["minato-naruto", "kakashi-naruto", "Captain & Squad", "mentor"],
  ["goku-dragon-ball", "gohan-dragon-ball", "Father & Son", "family"],
  ["goku-dragon-ball", "vegeta-dragon-ball", "Eternal Rivals", "rival"],
  ["vegeta-dragon-ball", "trunks-dragon-ball", "Father & Son", "family"],
  ["gohan-dragon-ball", "piccolo-dragon-ball", "Mentor & Student", "mentor"],
  ["goku-dragon-ball", "beerus-dragon-ball", "God & Challenger", "rival"],
  ["gojo-satoru-jujutsu-kaisen", "geto-jujutsu-kaisen", "The Strongest Duo", "bond"],
  ["sukuna-jujutsu-kaisen", "yuji-itadori-jujutsu-kaisen", "Vessel & Curse", "bond"],
  ["yuji-itadori-jujutsu-kaisen", "megumi-jujutsu-kaisen", "Sworn Allies", "bond"],
  ["yuji-itadori-jujutsu-kaisen", "nobara-jujutsu-kaisen", "First Years", "bond"],
  ["megumi-jujutsu-kaisen", "nobara-jujutsu-kaisen", "First Years", "bond"],
  ["gojo-satoru-jujutsu-kaisen", "megumi-jujutsu-kaisen", "Teacher & Student", "mentor"],
  ["ichigo-bleach", "kisuke-bleach", "Shopkeeper & Substitute", "mentor"],
  ["ichigo-bleach", "byakuya-bleach", "Clashing Blades", "rival"],
  ["ichigo-bleach", "yoruichi-bleach", "Trainer & Trainee", "mentor"],
  ["aizen-bleach", "yhwach-bleach", "Architects of War", "rival"],
  ["luffy-one-piece", "ace-one-piece", "Sworn Brothers", "family"],
  ["zoro-one-piece", "sanji-one-piece", "Eternal Rivals", "rival"],
  ["luffy-one-piece", "zoro-one-piece", "Captain & First Mate", "bond"],
  ["luffy-one-piece", "shanks-one-piece", "Inherited Will", "mentor"],
  ["zoro-one-piece", "mihawk-one-piece", "Master & Student", "mentor"],
  ["gon-hunter-x-hunter", "killua-hunter-x-hunter", "Best Friends", "bond"],
  ["killua-hunter-x-hunter", "illumi-hunter-x-hunter", "Zoldyck Brothers", "family"],
  ["netero-hunter-x-hunter", "meruem-hunter-x-hunter", "The Final Duel", "rival"],
  ["hisoka-hunter-x-hunter", "chrollo-hunter-x-hunter", "Obsession", "rival"],
  ["gon-hunter-x-hunter", "biscuit-hunter-x-hunter", "Master & Student", "mentor"],
  ["tanjiro-demon-slayer", "zenitsu-demon-slayer", "Demon Slayer Corps", "bond"],
  ["tanjiro-demon-slayer", "inosuke-demon-slayer", "Demon Slayer Corps", "bond"],
  ["zenitsu-demon-slayer", "inosuke-demon-slayer", "Demon Slayer Corps", "bond"],
  ["tanjiro-demon-slayer", "giyu-demon-slayer", "Water Breathing", "mentor"],
  ["muzan-demon-slayer", "kokushibo-demon-slayer", "Master & Upper Moon", "bond"],
  ["giyu-demon-slayer", "shinobu-demon-slayer", "Hashira Pair", "bond"],
  ["deku-my-hero-academia", "bakugo-my-hero-academia", "Childhood Rivals", "rival"],
  ["endeavor-my-hero-academia", "todoroki-my-hero-academia", "Father & Son", "family"],
  ["endeavor-my-hero-academia", "dabi-my-hero-academia", "Father & Son", "family"],
  ["todoroki-my-hero-academia", "dabi-my-hero-academia", "Brothers", "family"],
  ["deku-my-hero-academia", "aizawa-my-hero-academia", "Teacher & Student", "mentor"],
  ["shigaraki-my-hero-academia", "dabi-my-hero-academia", "League of Villains", "bond"],
  ["eren-titan-attack-on-titan", "mikasa-attack-on-titan", "Shiganshina Trio", "bond"],
  ["eren-titan-attack-on-titan", "armin-attack-on-titan", "Shiganshina Trio", "bond"],
  ["mikasa-attack-on-titan", "armin-attack-on-titan", "Shiganshina Trio", "bond"],
  ["levi-attack-on-titan", "erwin-attack-on-titan", "Commander & Captain", "mentor"],
  ["eren-titan-attack-on-titan", "zeke-attack-on-titan", "Half Brothers", "family"],
  ["edward-elric-fullmetal-alchemist", "alphonse-fullmetal-alchemist", "Elric Brothers", "family"],
  ["edward-elric-fullmetal-alchemist", "roy-mustang-fullmetal-alchemist", "Colonel & Major", "mentor"],
  ["roy-mustang-fullmetal-alchemist", "olivier-fullmetal-alchemist", "Fellow Officers", "bond"],
  ["denji-chainsaw-man", "power-chainsaw-man", "Devil Roommates", "bond"],
  ["denji-chainsaw-man", "aki-chainsaw-man", "Devil Roommates", "bond"],
  ["aki-chainsaw-man", "power-chainsaw-man", "Devil Roommates", "bond"],
  ["makima-chainsaw-man", "denji-chainsaw-man", "Master & Hound", "bond"],
  ["kishibe-chainsaw-man", "aki-chainsaw-man", "Mentor & Devil Hunter", "mentor"],
  ["natsu-fairy-tail", "gray-fairy-tail", "Eternal Rivals", "rival"],
  ["natsu-fairy-tail", "erza-fairy-tail", "Fairy Tail Team", "bond"],
  ["zeref-fairy-tail", "natsu-fairy-tail", "Brothers", "family"],
  ["mavis-fairy-tail", "zeref-fairy-tail", "The Cursed Pair", "bond"],
  ["gildarts-fairy-tail", "natsu-fairy-tail", "Mentor & Student", "mentor"],
  ["escanor-seven-deadly-sins", "meliodas-seven-deadly-sins", "Pride & Wrath", "bond"],
  ["meliodas-seven-deadly-sins", "zeldris-seven-deadly-sins", "Demon Brothers", "family"],
  ["meliodas-seven-deadly-sins", "estarossa-seven-deadly-sins", "Demon Brothers", "family"],
  ["meliodas-seven-deadly-sins", "ban-seven-deadly-sins", "Best Friends", "bond"],
  ["saitama-one-punch-man", "genos-one-punch-man", "Master & Disciple", "mentor"],
  ["bang-one-punch-man", "garou-one-punch-man", "Master & Student", "mentor"],
  ["saitama-one-punch-man", "garou-one-punch-man", "The Final Fight", "rival"],
  ["blast-one-punch-man", "tatsumaki-one-punch-man", "S-Class Elite", "bond"],
  ["asta-black-clover", "yuno-black-clover", "Sworn Rivals", "rival"],
  ["yami-black-clover", "asta-black-clover", "Captain & Rookie", "mentor"],
  ["julius-black-clover", "yami-black-clover", "Wizard King & Captain", "bond"],
  ["asta-black-clover", "noelle-black-clover", "Black Bulls", "bond"],
  ["kaneki-tokyo-ghoul", "touka-tokyo-ghoul", "Anteiku Bond", "bond"],
  // ── unlocked by the roster expansion ──
  ["naruto-naruto", "sasuke-naruto", "Sworn Rivals", "rival"],
  ["itachi-naruto", "sasuke-naruto", "Uchiha Brothers", "family"],
  ["orochimaru-naruto", "sasuke-naruto", "Master & Student", "mentor"],
  ["kakashi-naruto", "sasuke-naruto", "Team 7", "bond"],
  ["naruto-naruto", "sakura-naruto", "Team 7", "bond"],
  ["sasuke-naruto", "sakura-naruto", "Team 7", "bond"],
  ["kakashi-naruto", "sakura-naruto", "Team 7", "bond"],
  ["tsunade-naruto", "sakura-naruto", "Master & Student", "mentor"],
  ["jiraiya-naruto", "orochimaru-naruto", "Legendary Sannin", "bond"],
  ["tsunade-naruto", "orochimaru-naruto", "Legendary Sannin", "bond"],
  ["ichigo-bleach", "orihime-bleach", "Karakura Bond", "bond"],
  ["ichigo-bleach", "renji-bleach", "Clashing Blades", "rival"],
  ["byakuya-bleach", "renji-bleach", "Captain & Lieutenant", "mentor"],
  ["yamamoto-bleach", "kenpachi-bleach", "Gotei 13", "bond"],
  ["yamamoto-bleach", "byakuya-bleach", "Gotei 13", "bond"],
  ["roger-one-piece", "shanks-one-piece", "Captain & Apprentice", "mentor"],
  ["roger-one-piece", "whitebeard-one-piece", "Rival Emperors", "rival"],
  ["whitebeard-one-piece", "ace-one-piece", "Father & Son", "family"],
  ["luffy-one-piece", "roger-one-piece", "Inherited Will", "mentor"],
];

// Guard: a typo'd id would silently create a duo that can never trigger.
if (typeof console !== "undefined") {
  const unknown = [];
  for (const [a, b] of DUOS) {
    if (!byId(a)) unknown.push(a);
    if (!byId(b)) unknown.push(b);
  }
  if (unknown.length) console.error("[animeVS synergy] DUOS references unknown character ids:\n  " + [...new Set(unknown)].join("\n  "));
}

// Returns every duo active on a squad. `team` is [{character, roleId}].
function activeDuos(team) {
  const ids = new Set(team.filter(Boolean).map((m) => m.character.id));
  const list = [];
  for (const [a, b, label, kind] of DUOS) {
    if (ids.has(a) && ids.has(b)) list.push({ a, b, label, kind, bonus: DUO_BONUS });
  }
  return list;
}

// Pairs a character could still complete, given who's already placed. Drives
// the "one more to go" hints — the whole reason Spin players can see this
// system at all, since only ~5% of random squads stumble into a duo.
function potentialDuos(character, team) {
  if (!character) return [];
  const ids = new Set(team.filter(Boolean).map((m) => m.character.id));
  if (ids.has(character.id)) return [];
  const list = [];
  for (const [a, b, label, kind] of DUOS) {
    if (a === character.id && ids.has(b)) list.push({ partner: byId(b), label, kind });
    else if (b === character.id && ids.has(a)) list.push({ partner: byId(a), label, kind });
  }
  return list;
}

function squadScore(myTeam, oppChars = [], boost = 1, ctx = {}) {
  const clean = myTeam.filter(Boolean);
  const chars = clean.map((m) => m.character);
  // determine highest-rated for overwhelm
  const maxRating = Math.max(...chars.map((c) => c.rating));
  // Break equal buff strengths by role order, independent of player input order.
  const sealed = oppChars.some(c => c.ability?.type === "seal")
    ? clean.filter(m => m.character.ability?.type === "aura_buff")
        .sort((a,b) => b.character.ability.x - a.character.ability.x ||
          ROLES.indexOf(roleById(a.roleId)) - ROLES.indexOf(roleById(b.roleId)))[0]
    : null;
  const aura = auraTargets(sealed ? clean.filter(m => m !== sealed) : clean);
  const rungNumber = ctx.rungNumber || 0;

  let base = 0;
  const abilityNotes = [];
  clean.forEach((m) => {
    const isHighest = m.character.rating === maxRating;
    let r = fittedRatingWithAbility(m, { rungNumber, isHighest, versus:ctx.versus });
    if (aura[m.roleId]) r += aura[m.roleId]; // receive neighbor aura
    const teamBonus = teamAbilityBonus(m, chars, oppChars, ctx);
    if (teamBonus) { r += teamBonus; abilityNotes.push(`${m.character.ability.name} ${teamBonus>0?"+":""}${teamBonus}`); }
    base += r;
    const ab = m.character.ability;
    if (ab) {
      if (ab.type === "role_synergy" && ab.role === m.roleId) abilityNotes.push(`${ab.name}`);
      if (ab.type === "clutch" && ctx.versus) abilityNotes.push(`${ab.name} +${Math.ceil(ab.x/2)} in Versus`);
      else if (ab.type === "clutch" && Number.isFinite(rungNumber) && rungNumber >= 6 && rungNumber <= 10) abilityNotes.push(`${ab.name} +${ab.x} on rung ${rungNumber}`);
      if (ab.type === "overwhelm" && isHighest) abilityNotes.push(`${ab.name}`);
      if (ab.type === "adaptable" && roleFit(m.character, m.roleId).bonus < 10) abilityNotes.push(`${ab.name}`);
    }
  });
  base = base * boost;

  // rival_bonus
  clean.forEach((m) => {
    const ab = m.character.ability;
    if (ab && ab.type === "rival_bonus" && ctx.universe === ab.universe) {
      base += (ab.x || 0); abilityNotes.push(`${ab.name}`);
    }
  });

  // counters — projected tags only exist for counter math; they do not become
  // permanent character tags. Counter rewards scale with advantage and tier.
  const edgeDetails = counterEdgesFor(clean, oppChars);
  // Reflection transfers points once, before a separate immunity can block the remainder.
  let reflected = 0;
  if (oppChars.some(c => c.ability?.type === "reflect")) {
    const edge = edgeDetails.find(e => e.win === "energy" || e.win === "aura");
    if (edge) {
      reflected = Math.ceil(edge.bonus / 2);
      edge.bonus -= reflected;
      edgeDetails.sort((a,b) => b.bonus - a.bonus || b.advantage - a.advantage);
    }
  }
  const bonus = edgeDetails.reduce((sum, edge) => sum + edge.bonus, 0);
  const edges = edgeDetails.map((edge) => edge.label);
  const hasImmunity = clean.some((m) => m.character.ability && m.character.ability.type === "counter_immune");
  // Synergy: on by default; the ladder's opponent side passes synergy:false.
  const duoDetails = ctx.synergy === false ? [] : activeDuos(clean);
  const duoBonus = duoDetails.reduce((sum, d) => sum + d.bonus, 0);
  const comboDetails = ctx.synergy === false ? [] : activeCombos(clean);
  const comboBonus = comboDetails.reduce((sum, k) => sum + k.bonus, 0);
  return { total: base + bonus + duoBonus + comboBonus, base, bonus, duoBonus, duoDetails,
    comboBonus, comboDetails, combos: comboDetails.map((k) => k.label),
    duos: duoDetails.map((d) => d.label), edges, edgeDetails,
    sealed: sealed?.character.ability.name, reflected, abilityNotes: [...new Set(abilityNotes)], hasImmunity };
}

// Maximise seat points across seven distinct roles. Reuse the assignment until
// a fighter or the editor changes a relevant score. Never cache a battle result.
const assignmentCache = new Map();
function autoAssign(chars) {
  const key = chars.map(c => [c.id, c.rating, c.tags.join(","), c.role, c.ability?.type, c.ability?.role, c.ability?.x].join(":")).join("|");
  let ids = assignmentCache.get(key);
  if (!ids) {
    const weights = chars.map(c => ROLES.map(r => seatRating(c, r.id)));
    let states = new Map([[0,{score:0, seats:[]}]]);
    for (const row of weights) {
      const next = new Map();
      for (const [mask, plan] of states) {
        ROLES.forEach((role,i) => {
          if (mask & (1 << i)) return;
          const used = mask | (1 << i), score = plan.score + row[i];
          if (!next.has(used) || next.get(used).score < score)
            next.set(used, {score, seats:[...plan.seats,role.id]});
        });
      }
      states = next;
    }
    ids = [...states.values()].sort((a,b)=>b.score-a.score)[0].seats;
    if (assignmentCache.size >= 64) assignmentCache.clear();
    assignmentCache.set(key, ids);
  }
  return chars.map((character,i) => ({character, roleId:ids[i]}));
}

function settleCounters(us, them) {
  const result = them.hasImmunity ? applyStrongestCounterImmunity(us) : us;
  if (!them.reflected) return result;
  return {...result, total:result.total + them.reflected, bonus:result.bonus + them.reflected,
    edges:[...result.edges,"Reflection"], edgeDetails:[...result.edgeDetails,{label:"Reflection",bonus:them.reflected}]};
}

function resolveRung(myTeam, rung) {
  const oppChars = rung.team.map(byId);
  const oppTeam = autoAssign(oppChars);
  const meCtx = { rungNumber: rung.rung, universe: rung.universe, synergy: true };
  const themCtx = { rungNumber: rung.rung, universe: null, synergy: false };
  let me = squadScore(myTeam, oppChars, 1, meCtx);
  let them = squadScore(oppTeam, myTeam.map((m) => m.character), rung.boost, themCtx);
  // counter_immune cancels the strongest active enemy counter, not simply the
  // first relationship in the hard-coded counter list.
  [me,them] = [settleCounters(me,them), settleCounters(them,me)];
  // Compared as displayed (whole numbers), so a rung is never lost at "770 to 770".
  return { me, them, cleared: Math.round(me.total) >= Math.round(them.total) };
}

// ─── PVP: team vs team, no boost. Higher total wins. ────────────────────────
function resolvePvP(teamA, teamB) {
  const charsA = teamA.map((m) => m.character);
  const charsB = teamB.map((m) => m.character);
  let a = squadScore(teamA, charsB, 1, { versus:true, universe: null, synergy: true });
  let b = squadScore(teamB, charsA, 1, { versus:true, universe: null, synergy: true });
  // mutual counter immunity: each side cancels the opponent's strongest edge.
  [a,b] = [settleCounters(a,b), settleCounters(b,a)];
  const ta = Math.round(a.total), tb = Math.round(b.total);   // compared as displayed
  const winner = ta === tb ? "tie" : ta > tb ? "a" : "b";
  return { a, b, winner };
}

// ─── TEAM CODEC (order-independent, checksummed) ────────────────────────────
const CODEC_ROLES = ROLES.map((r) => r.id); // dynamic: all roles in order
const SLOT_COUNT = CODEC_ROLES.length;
// ─── FROZEN CODEC ID TABLE ─────────────────────────────────────────────────
// A team/result code stores each fighter as an INDEX into this list. The list
// is therefore frozen: it was seeded from the roster's alphabetical order at
// the time share links first shipped, and every code ever generated points
// into these exact positions.
//
//   *** NEVER insert, reorder, rename or delete an entry. ***
//   *** New characters are APPENDED to the end, always. ***
//
// Inserting a name that sorts early (say "Renji") would shift every index
// after it, and every link already shared would silently decode to a
// DIFFERENT squad — the checksum only covers the payload, not the roster, so
// nothing would look broken. If a character is retired from CHARACTERS, leave
// its id here as a tombstone; decoding an old code that references it returns
// a clean "unknown fighter" error instead of the wrong fighter.
//
// Capacity is 256 (the index is 8 bits per slot).
const CODEC_IDS = [
  "ace-one-piece", "aizawa-my-hero-academia", "aizen-bleach",
  "akaza-demon-slayer", "aki-chainsaw-man", "alphonse-fullmetal-alchemist",
  "android-18-dragon-ball", "armin-attack-on-titan", "asta-black-clover",
  "atomic-samurai-one-punch-man", "bakugo-my-hero-academia", "ban-seven-deadly-sins",
  "bang-one-punch-man", "beam-chainsaw-man", "beerus-dragon-ball",
  "biscuit-hunter-x-hunter", "blast-one-punch-man", "boros-one-punch-man",
  "broly-dragon-ball", "byakuya-bleach", "cell-dragon-ball",
  "choso-jujutsu-kaisen", "chrollo-hunter-x-hunter", "crocodile-one-piece",
  "dabi-my-hero-academia", "deku-my-hero-academia", "denji-chainsaw-man",
  "doflamingo-one-piece", "doma-demon-slayer", "edward-elric-fullmetal-alchemist",
  "endeavor-my-hero-academia", "eren-titan-attack-on-titan", "erwin-attack-on-titan",
  "erza-fairy-tail", "escanor-seven-deadly-sins", "estarossa-seven-deadly-sins",
  "father-fullmetal-alchemist", "feitan-hunter-x-hunter", "gaara-naruto",
  "garou-one-punch-man", "genos-one-punch-man", "geto-jujutsu-kaisen",
  "gildarts-fairy-tail", "giyu-demon-slayer", "gohan-dragon-ball",
  "gojo-satoru-jujutsu-kaisen", "goku-dragon-ball", "gon-hunter-x-hunter",
  "gowther-seven-deadly-sins", "gran-torino-my-hero-academia", "gray-fairy-tail",
  "greed-fullmetal-alchemist", "gremmy-bleach", "gyomei-demon-slayer",
  "hakari-jujutsu-kaisen", "hashirama-naruto", "hisoka-hunter-x-hunter",
  "historia-attack-on-titan", "ichigo-bleach", "illumi-hunter-x-hunter",
  "inosuke-demon-slayer", "itachi-naruto", "jean-attack-on-titan",
  "jellal-fairy-tail", "jiraiya-naruto", "jiren-dragon-ball",
  "julius-black-clover", "kaido-one-piece", "kakashi-naruto",
  "kaneki-tokyo-ghoul", "katana-man-chainsaw-man", "kenpachi-bleach",
  "killua-hunter-x-hunter", "king-bradley-fullmetal-alchemist", "kishibe-chainsaw-man",
  "kisuke-bleach", "kokushibo-demon-slayer", "kurapika-hunter-x-hunter",
  "law-one-piece", "laxus-fairy-tail", "levi-attack-on-titan",
  "luffy-one-piece", "madara-naruto", "mahito-jujutsu-kaisen",
  "majin-buu-dragon-ball", "maki-jujutsu-kaisen", "makima-chainsaw-man",
  "mavis-fairy-tail", "megumi-jujutsu-kaisen", "meliodas-seven-deadly-sins",
  "mereoleona-black-clover", "merlin-seven-deadly-sins", "meruem-hunter-x-hunter",
  "metal-bat-one-punch-man", "might-guy-naruto", "mihawk-one-piece",
  "mikasa-attack-on-titan", "minato-naruto", "mirko-my-hero-academia",
  "muzan-demon-slayer", "nanami-jujutsu-kaisen", "naruto-naruto",
  "natsu-fairy-tail", "neferpitou-hunter-x-hunter", "netero-hunter-x-hunter",
  "nobara-jujutsu-kaisen", "noelle-black-clover", "nozel-black-clover",
  "obito-naruto", "olivier-fullmetal-alchemist", "overhaul-my-hero-academia",
  "pain-naruto", "piccolo-dragon-ball", "power-chainsaw-man",
  "reiner-titan-attack-on-titan", "rengoku-demon-slayer", "reze-chainsaw-man",
  "roy-mustang-fullmetal-alchemist", "saitama-one-punch-man", "sanji-one-piece",
  "scar-fullmetal-alchemist", "shanks-one-piece", "shigaraki-my-hero-academia",
  "shinobu-demon-slayer", "sukuna-jujutsu-kaisen", "tanjiro-demon-slayer",
  "tatsumaki-one-punch-man", "tengen-demon-slayer", "todo-jujutsu-kaisen",
  "todoroki-my-hero-academia", "toshiro-bleach", "touka-tokyo-ghoul",
  "trunks-dragon-ball", "tsunade-naruto", "ulquiorra-bleach",
  "vegeta-dragon-ball", "yami-black-clover", "yhwach-bleach",
  "yoruichi-bleach", "yuji-itadori-jujutsu-kaisen", "yuno-black-clover",
  "yuta-jujutsu-kaisen", "zagred-black-clover", "zeke-attack-on-titan",
  "zeldris-seven-deadly-sins", "zenitsu-demon-slayer", "zeref-fairy-tail",
  "zoro-one-piece",
  // ── appended after the original alphabetical seed (never reorder above) ──
  "sasuke-naruto", "orochimaru-naruto", "sakura-naruto",
  "yamamoto-bleach", "renji-bleach", "orihime-bleach",
  "roger-one-piece", "whitebeard-one-piece"
];

// Guard: catches the mistake above at dev time instead of in users' links.
if (typeof console !== "undefined") {
  const unregistered = CHARACTERS.filter((c) => !CODEC_IDS.includes(c.id)).map((c) => c.id);
  if (unregistered.length) {
    console.error(
      "[animeVS codec] These characters are missing from CODEC_IDS and cannot be encoded.\n" +
      "APPEND them to the END of the list (never insert):\n  " + unregistered.join("\n  ")
    );
  }
  if (CODEC_IDS.length > 256) {
    console.error("[animeVS codec] CODEC_IDS has " + CODEC_IDS.length + " entries; the 8-bit index only addresses 256.");
  }
}
function _b64url(bytes){ let bin=String.fromCharCode(...bytes); let s=btoa(bin); return s.replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,""); }
function _unb64url(str){ str=str.replace(/-/g,"+").replace(/_/g,"/"); while(str.length%4)str+="="; const bin=atob(str); return [...bin].map((c)=>c.charCodeAt(0)); }
function _checksum(str){ let h=0; for(const ch of str) h=(h*31+ch.charCodeAt(0))%36; return h.toString(36).toUpperCase(); }

function encodeTeam(team){ // team: [{character, roleId}] — 11 bits/slot (8 char + 3 role)
  const ordered = CODEC_ROLES.map((rid) => team.find((t) => t.roleId === rid));
  if (ordered.some((m) => !m)) return null;
  let bits = [];
  for (const m of ordered){
    const ci = CODEC_IDS.indexOf(m.character.id), ri = CODEC_ROLES.indexOf(m.roleId);
    if (ci < 0) return null; // not in the frozen table — encoding would produce a wrong code
    for (let b=7;b>=0;b--) bits.push((ci>>b)&1);
    for (let b=2;b>=0;b--) bits.push((ri>>b)&1);
  }
  const bytes=[];
  for (let i=0;i<bits.length;i+=8){ let byte=0; for(let j=0;j<8;j++) byte=(byte<<1)|(bits[i+j]||0); bytes.push(byte); }
  const body=_b64url(bytes);
  return "V2"+body+_checksum(body);
}
// Shared by both decoders. The checksum is a single character, so a mistyped or
// hand-built code can still get this far: reject anything that is not a real
// team (short payload, unknown role, a role or a fighter used twice) instead of
// handing the UI a squad it can't score or render.
function _decodeSlots(bits){
  if(bits.length < SLOT_COUNT*11) return { error:"Code looks mistyped — check it and try again" };
  const team=[];
  for(let s=0;s<SLOT_COUNT;s++){
    let ci=0; for(let b=0;b<8;b++) ci=(ci<<1)|bits[s*11+b];
    let ri=0; for(let b=0;b<3;b++) ri=(ri<<1)|bits[s*11+8+b];
    const character=byId(CODEC_IDS[ci]);
    if(!character) return { error:"Code references an unknown fighter" };
    if(ri >= SLOT_COUNT) return { error:"Not a valid team code" };
    team.push({ character, roleId: CODEC_ROLES[ri] });
  }
  if(new Set(team.map((m)=>m.roleId)).size !== SLOT_COUNT || new Set(team.map((m)=>m.character.id)).size !== SLOT_COUNT)
    return { error:"Not a valid team code" };
  return { team };
}
function decodeTeam(code){
  try{
    if(!code || code.slice(0,2)!=="V2") return { error: code && code.slice(0,2)==="V1" ? "That code is from an older version — teams are now 7 fighters" : "Not a valid team code" };
    const body=code.slice(2,-1), cs=code.slice(-1);
    if(_checksum(body)!==cs) return { error:"Code looks mistyped — check it and try again" };
    const bytes=_unb64url(body);
    let bits=[]; bytes.forEach((byte)=>{ for(let b=7;b>=0;b--) bits.push((byte>>b)&1); });
    const slots=_decodeSlots(bits);
    if(slots.error) return slots;
    const team=slots.team;
    return { team };
  } catch(e){ return { error:"Could not read that code" }; }
}

// ─── RESULT CODEC (team + rung reached, for shareable snapshot links) ───────
// Reuses the same 11-bit-per-slot team packing, plus 4 bits for rung reached
// (0-10 fits in 4 bits). Separate "R" version tag so it's never confused with
// a live PvP challenge code.
function encodeResult(team, reached){
  const ordered = CODEC_ROLES.map((rid) => team.find((t) => t.roleId === rid));
  if (ordered.some((m) => !m)) return null;
  let bits = [];
  for (const m of ordered){
    const ci = CODEC_IDS.indexOf(m.character.id), ri = CODEC_ROLES.indexOf(m.roleId);
    if (ci < 0) return null; // not in the frozen table — encoding would produce a wrong code
    for (let b=7;b>=0;b--) bits.push((ci>>b)&1);
    for (let b=2;b>=0;b--) bits.push((ri>>b)&1);
  }
  for (let b=3;b>=0;b--) bits.push((reached>>b)&1); // 4 bits for rung 0-10, right after team bits
  const bytes=[];
  for (let i=0;i<bits.length;i+=8){ let byte=0; for(let j=0;j<8;j++) byte=(byte<<1)|(bits[i+j]||0); bytes.push(byte); }
  const body=_b64url(bytes);
  return "R2"+body+_checksum(body);
}
function decodeResult(code){
  try{
    if(!code || !["R1","R2"].includes(code.slice(0,2))) return { error:"Not a valid result code" };
    const body=code.slice(2,-1), cs=code.slice(-1);
    if(_checksum(body)!==cs) return { error:"Code looks mistyped — check it and try again" };
    const bytes=_unb64url(body);
    let bits=[]; bytes.forEach((byte)=>{ for(let b=7;b>=0;b--) bits.push((byte>>b)&1); });
    const slots=_decodeSlots(bits);
    if(slots.error) return slots;
    const team=slots.team;
    const base=SLOT_COUNT*11;
    if(bits.length < base+4) return { error:"Code looks mistyped — check it and try again" };
    let reached=0; for(let b=0;b<4;b++) reached=(reached<<1)|bits[base+b];
    if(reached > LADDER.length) return { error:"Not a valid result code" };
    return { team, reached, version:code.slice(0,2) };
  } catch(e){ return { error:"Could not read that code" }; }
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function drawFrom(pool, size, seed) {
  const rng = mulberry32(seed);
  const arr = [...pool];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, size);
}

// ─── AUCTION (live PvP) ─────────────────────────────────────────────────────
// A live ascending auction. One fighter at a time comes up for sale, both
// players bid against a clock, the winner pays what they bid and gets the
// fighter. First to fill all 7 slots wins the right to stop bidding.
//
// Everything below is PURE: state in, new state (or null if illegal) out. The
// room row in Supabase holds exactly one of these state objects.
//
// In a live room these rules are run by the DATABASE, not the browser: the same
// transitions are written in SQL (_auction_step in supabase-auction.sql) and the
// browser only sends moves. The functions here are the reference for those rules.
// The screen uses the read-only ones (max bid, clock, key), healthcheck.mjs plays
// whole auctions through the rest, and any change here must be made in the SQL too.
const AUCTION_BUDGET = 50;      // same scale as Draft credits: a fighter's cost is a fair price
const AUCTION_MIN_BID = 1;
const AUCTION_SPIN_MS = 1800;   // reel runs, then bidding opens
const AUCTION_OPEN_MS = 12000;  // clock to open the bidding on a fresh lot
const AUCTION_RESET_MS = 7000;  // clock after every bid
const AUCTION_SOLD_MS = 4200;   // pause so both players can read the result
const AUCTION_MAX_DRY = 4;      // unsold lots in a row before empty slots are auto-filled
const auctionOther = (who) => (who === "a" ? "b" : "a");

let _auctionOrderCache = { seed: null, order: null };
function auctionOrder(seed) {
  if (_auctionOrderCache.seed === seed) return _auctionOrderCache.order;
  // Sorted first so the shuffle never depends on how the roster array is ordered.
  const ids = CHARACTERS.map((c) => c.id).sort();
  const order = drawFrom(ids, ids.length, seed);
  _auctionOrderCache = { seed, order };
  return order;
}
// In a live room the database draws the order and only reveals the fighter on the block
// (lotId). Offline (the health check) the order comes from the seed.
function auctionLot(s) { return byId(s.lotId || auctionOrder(s.seed)[s.lot]); }

function auctionNew(seed) {
  const side = () => ({ money: AUCTION_BUDGET, won: [] });
  return { seed, phase: "lobby", joined: { a: true, b: false }, lot: 0, seq: 0,
           hi: 0, hiBy: null, folded: null, a: side(), b: side(), dry: 0, last: null,
           teams: { a: null, b: null } };
}

// The most this player may bid right now. $1 stays reserved for every slot they
// still have to fill AFTER this one, so nobody can spend themselves into a team
// they can no longer complete (same idea as Draft's reserve rule).
function auctionMaxBid(s, who) {
  const owned = s[who].won.length;
  if (owned >= PICKS) return 0;
  return s[who].money - (PICKS - owned - 1) * AUCTION_MIN_BID;
}
function auctionClockMs(s) {
  if (s.phase === "spin") return AUCTION_SPIN_MS;
  if (s.phase === "bid") return s.hiBy ? AUCTION_RESET_MS : AUCTION_OPEN_MS;
  if (s.phase === "sold") return AUCTION_SOLD_MS;
  return null;
}
function auctionKey(s) { return `${s.phase}:${s.lot}:${s.seq}`; }

function auctionJoin(s) {
  if (s.phase !== "lobby" || s.joined.b) return null;
  return { ...s, joined: { ...s.joined, b: true } };
}
function auctionStart(s) {
  if (s.phase !== "lobby" || !s.joined.b) return null;
  return { ...s, phase: "spin", lot: 0, seq: s.seq + 1 };
}
function auctionOpen(s) {
  if (s.phase !== "spin") return null;
  return { ...s, phase: "bid", seq: s.seq + 1 };
}

function auctionSell(s) {
  const who = s.hiBy;
  const lotId = auctionOrder(s.seed)[s.lot];
  return { ...s, phase: "sold", seq: s.seq + 1, dry: 0,
    [who]: { money: s[who].money - s.hi, won: [...s[who].won, { id: lotId, price: s.hi }] },
    last: { lot: s.lot, id: lotId, by: who, price: s.hi } };
}
function auctionUnsold(s) {
  const lotId = auctionOrder(s.seed)[s.lot];
  return { ...s, phase: "sold", seq: s.seq + 1, dry: s.dry + 1,
    last: { lot: s.lot, id: lotId, by: null, price: 0 } };
}

function auctionBid(s, who, amount) {
  if (s.phase !== "bid") return null;
  amount = Math.floor(amount);
  if (!Number.isFinite(amount) || amount < AUCTION_MIN_BID) return null;
  if (s.hiBy === who) return null;                 // already leading
  if (amount < s.hi + AUCTION_MIN_BID) return null; // must beat the current bid
  if (amount > auctionMaxBid(s, who)) return null;
  const n = { ...s, hi: amount, hiBy: who, folded: null, seq: s.seq + 1 };
  // If the rival can't raise (full, or out of spendable money) the lot is sold now.
  if (auctionMaxBid(n, auctionOther(who)) < amount + AUCTION_MIN_BID) return auctionSell(n);
  return n;
}
// Folding. Against a standing bid: concede, the leader wins at that price.
// With no bid yet: a pass; once both have passed (or the rival can't bid) it's unsold.
function auctionFold(s, who) {
  if (s.phase !== "bid" || s.hiBy === who) return null;
  if (s.hiBy) return auctionSell(s);
  const rival = auctionOther(who);
  if (s.folded === rival || auctionMaxBid(s, rival) < AUCTION_MIN_BID) return auctionUnsold(s);
  return { ...s, folded: who };
}
function auctionExpire(s) {
  if (s.phase !== "bid") return null;
  return s.hiBy ? auctionSell(s) : auctionUnsold(s);
}

// Anyone still short when the auction ends is topped up with the cheapest
// unclaimed fighters, alternating between players so neither gets first dibs.
function auctionAutofill(s) {
  const order = auctionOrder(s.seed);
  const owned = new Set([...s.a.won, ...s.b.won].map((w) => w.id));
  const seen = order.slice(0, s.lot + 1).filter((id) => !owned.has(id));
  const unseen = order.slice(s.lot + 1).filter((id) => !owned.has(id));
  const pool = [...seen.sort((x, y) => byId(x).cost - byId(y).cost || (x < y ? -1 : 1)), ...unseen];
  const n = { ...s, a: { ...s.a, won: [...s.a.won] }, b: { ...s.b, won: [...s.b.won] } };
  let i = 0;
  while ((n.a.won.length < PICKS || n.b.won.length < PICKS) && i < pool.length) {
    for (const who of ["a", "b"]) {
      if (n[who].won.length < PICKS && i < pool.length) n[who].won.push({ id: pool[i++], price: 0, auto: true });
    }
  }
  return n;
}
function auctionNext(s) {
  if (s.phase !== "sold") return null;
  const full = s.a.won.length >= PICKS && s.b.won.length >= PICKS;
  const exhausted = s.lot + 1 >= auctionOrder(s.seed).length;
  if (full) return { ...s, phase: "lock", seq: s.seq + 1 };
  if (s.dry >= AUCTION_MAX_DRY || exhausted) return { ...auctionAutofill(s), phase: "lock", seq: s.seq + 1 };
  return { ...s, phase: "spin", lot: s.lot + 1, hi: 0, hiBy: null, folded: null, seq: s.seq + 1 };
}
// A locked team is only accepted if it is exactly the 7 fighters that player holds.
function auctionTeamValid(s, who, team) {
  const mine = new Set(s[who].won.map((w) => w.id));
  const ids = team.map((m) => m.character.id);
  return team.length === PICKS && new Set(ids).size === PICKS && ids.every((id) => mine.has(id))
    && new Set(team.map((m) => m.roleId)).size === PICKS;
}
function auctionLock(s, who, code) {
  if (s.phase !== "lock" || s.teams[who]) return null;
  const teams = { ...s.teams, [who]: code };
  return { ...s, teams, phase: teams.a && teams.b ? "done" : "lock", seq: s.seq + 1 };
}

const INK = "#0b0c10";
const RED = "#ff2d35";
// The brand red is too light for white text at button sizes (3.7:1). Filled buttons use
// this slightly deeper red (4.9:1); RED itself stays for accents and text on dark.
const RED_FILL = "#dc1f29";
const TIER_COLOR = { SS:"#ff4d6d", S:"#fbbf24", A:"#f0abfc", B:"#7dd3fc", C:"#a8a29e" };
function TierBadge({ tier, small }) {
  const col = TIER_COLOR[tier] || "#a8a29e";
  return <span className="a" style={{ fontSize: small?11:13, color:"#0b0c10", background:col,
    padding: small?"0px 5px":"1px 7px", borderRadius:4, lineHeight:1.4, letterSpacing:"0.05em" }}>{tier}</span>;
}
const TAG_STYLE = {
  range:{bg:"#0e3a5c",fg:"#7dd3fc",bd:"#38bdf8"}, melee:{bg:"#5c1620",fg:"#fda4af",bd:"#fb7185"},
  mobility:{bg:"#0f3d2e",fg:"#6ee7b7",bd:"#34d399"}, barrier:{bg:"#5c4410",fg:"#fcd34d",bd:"#fbbf24"},
  element:{bg:"#3b1e5c",fg:"#c4b5fd",bd:"#a78bfa"}, giant:{bg:"#5c3410",fg:"#fdba74",bd:"#fb923c"},
  aura:{bg:"#5c1550",fg:"#f0abfc",bd:"#e879f9"}, summon:{bg:"#0f4a4a",fg:"#5eead4",bd:"#2dd4bf"},
  speed:{bg:"#0c4a4e",fg:"#67e8f9",bd:"#22d3ee"}, energy:{bg:"#4a3410",fg:"#fde047",bd:"#facc15"},
  stealth:{bg:"#1e293b",fg:"#cbd5e1",bd:"#94a3b8"}, psychic:{bg:"#4a1d4f",fg:"#f0abfc",bd:"#d946ef"},
  regen:{bg:"#14432a",fg:"#86efac",bd:"#4ade80"}, transform:{bg:"#4a2410",fg:"#fdba74",bd:"#f97316"},
  heal:{bg:"#134e3a",fg:"#6ee7b7",bd:"#10b981"},
};

// ─── ROOT ───────────────────────────────────────────────────────────────────
export default function App() {
  // Open directly into the live PvP room when a room code is present, or into a shared result.
  const [solo, setSolo] = useState(()=>["spin","draft"].includes(readMode()) ? loadSolo(readMode())||{} : {});
  function startSolo(mode, save) {
    setSolo(save || {});
    setMode(mode);
  }
  function readMode() {
    if (["spin","draft","pvp","daily"].includes(history.state?.avsMode) && !location.search) return history.state.avsMode;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("result")) return "result";
      if (params.get("room")) return "pvp";
      if (params.has("daily")) return "daily";
      if (params.has("edit")) return "edit";
    } catch (e) {}
    return null;
  }
  const [mode, changeMode] = useState(readMode);
  const [visits,setVisits]=useState(null);
  function setMode(next) {
    if(next) history.pushState({avsMode:next},"",location.pathname);
    else if(history.state?.avsMode) { history.back(); return; }
    else history.replaceState({}, "", location.pathname);
    changeMode(next);
  }
  React.useEffect(()=>{
    function restore(){
      const next=readMode();
      setSolo(["spin","draft"].includes(next)?loadSolo(next)||{}:{});
      setFeedbackOpen(false);setGuideOpen(false);
      changeMode(next);
    }
    function visit(){
      if(document.hidden)return;
      try {
        const record=advance(JSON.parse(localStorage.getItem("avs-visits")));
        localStorage.setItem("avs-visits",JSON.stringify(record));setVisits(record);
      } catch {}
    }
    visit();
    window.addEventListener("popstate",restore);
    document.addEventListener("visibilitychange",visit);
    return ()=>{window.removeEventListener("popstate",restore);document.removeEventListener("visibilitychange",visit)};
  },[]);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [idle, setIdle] = useState(false);
  React.useEffect(() => { scrollToTop(); }, [mode]);
  React.useEffect(() => {
    const go = () => { setIdle(true); startSmoothScroll(); };
    if ("requestIdleCallback" in window) { const id = window.requestIdleCallback(go, { timeout: 3000 }); return () => window.cancelIdleCallback(id); }
    const t = setTimeout(go, 2000); return () => clearTimeout(t);
  }, []);
  return (
    <div style={{ minHeight:"100vh", background:INK, color:"#e7e5e4", fontFamily:"'Barlow', system-ui, sans-serif" }}>
      <Fonts />
      <div style={{ position:"relative", maxWidth:1024, margin:"0 auto", padding:"28px 20px 48px" }}>
        {mode !== null && <div style={{ position:"absolute", inset:0, pointerEvents:"none", background:"radial-gradient(circle at 50% 0%, rgba(255,45,53,0.10), transparent 45%)", WebkitMaskImage:"linear-gradient(to right, transparent, #000 18%, #000 82%, transparent)", maskImage:"linear-gradient(to right, transparent, #000 18%, #000 82%, transparent)" }} />}
        <div style={{ position:"relative" }}>
          <Header mode={mode} onHome={() => { if (mode === "edit" && window.__animevsEditorDirty && !window.confirm("Leave the editor? Your unsaved changes will be lost.")) return; setMode(null); }} onFeedback={() => setFeedbackOpen(true)} onGuide={() => setGuideOpen(true)} />
          <main id="main">
          {mode === null && <Home {...{setMode, startSolo, visits}} />}
          {mode === "draft" && <DraftMode initial={solo} />}
          {mode === "spin" && <SpinMode initial={solo} />}
          <ScreenBoundary resetKey={mode}>
            <Suspense fallback={<ModeLoading />}>
              {mode === "pvp" && <VersusMode />}
              {mode === "daily" && <DailyGame characters={CHARACTERS} />}
              {mode === "edit" && <FighterEditor />}
            </Suspense>
          </ScreenBoundary>
          {mode === "result" && <SharedResultView setMode={setMode} />}
          </main>
        </div>
      </div>
      {feedbackOpen && <FeedbackModal currentMode={mode} onClose={() => setFeedbackOpen(false)} />}
      {guideOpen && <SystemGuideModal onClose={() => setGuideOpen(false)} />}
      {idle && <Suspense fallback={null}><Analytics beforeSend={pageOnly} /><SpeedInsights beforeSend={pageOnly} /></Suspense>}
    </div>
  );
}

// Screens that load on demand (Versus, Daily, the editor) are fetched by file name,
// and every deploy renames those files. Someone who opened the site before a deploy
// and taps Versus afterwards asks for a file that no longer exists. Without this
// boundary that error unmounted the whole app and left a blank page.
class ScreenBoundary extends React.Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { try { console.error("[animeVS] screen failed to load:", error); } catch (e) {} }
  componentDidUpdate(prev) { if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false }); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" style={{ maxWidth:480, margin:"60px auto", textAlign:"center" }}>
        <div className="a" style={{ fontSize:26, color:"#f5f5f4", marginBottom:8 }}>THIS SCREEN DIDN'T LOAD</div>
        <p className="c" style={{ color:"#a8a29e", marginBottom:20, fontSize:16 }}>The game was probably updated while you had it open. Reloading gets you the new version.</p>
        <button onClick={() => window.location.reload()} className="a redBtn" style={{ padding:"14px 28px", borderRadius:12, background:RED_FILL, color:"#fff", border:"none", cursor:"pointer", fontSize:20 }}>Reload</button>
      </div>
    );
  }
}

function ModeLoading() {
  return (
    <div role="status" aria-live="polite" style={{ padding:"64px 0", textAlign:"center" }}>
      <div className="a" style={{ fontSize:28, color:"#8c8681", animation:"reelFlash 1s ease-in-out infinite" }}>LOADING…</div>
    </div>
  );
}

// ─── HOW TO PLAY ─────────────────────────────────────────────────────────────
// Shown automatically the first time a player enters each mode (remembered via
// localStorage), and reopenable anytime via the "?" button. Falls back to
// showing every time if localStorage is unavailable — never breaks the mode.
const HOW_TO_PLAY = {
  spin: {
    title: "SPIN",
    accent: RED,
    steps: [
      { h:"Spin the reel", b:"Hit SPIN to summon a random fighter from the roster." },
      { h:"Place or reroll", b:"Slot them into one of your 7 roles, or discard and spin again. You get 1 reroll." },
      { h:"Fill all 7 roles", b:"Captain, Vice-Captain, Tank, Damage, Support, Support II, Healer — role-fit and signature bonuses boost fighters placed well." },
      { h:"Climb the ladder", b:"Once your squad is full, take on all 10 rungs. Clear as many as you can — the top is a real challenge." },
    ],
  },
  draft: {
    title: "DRAFT",
    accent: "#3b82f6",
    steps: [
      { h:"Spend a budget", b:"You've got a fixed credit budget to build all 7 fighters — stronger characters cost more." },
      { h:"Pick from 5 options", b:"Each spin draws 5 fighters. Choose one that fits your budget and roles, or reroll (2 allowed)." },
      { h:"Never get stuck", b:"The game always keeps enough budget in reserve so you can finish your team — no dead ends." },
      { h:"The harder challenge", b:"Draft's tighter budget makes the ladder tougher than Spin — a full clear here is a real achievement." },
    ],
  },
  auction: {
    title: "AUCTION",
    accent: "#f59e0b",
    steps: [
      { h:"One fighter at a time", b:"A reel spins and a fighter goes up for sale. You and your rival each start with $50 to fill all 7 roles." },
      { h:"Bid against the clock", b:"Raise the price or pass. Every bid resets a short clock, and when it runs out the top bidder pays what they bid and takes the fighter." },
      { h:"Winner takes them off the table", b:"A fighter you win can never be your rival's. Let one go and they may take him for less than you would have paid." },
      { h:"Place them straight away", b:"Each fighter you win must go into a role before you can bid again, so think about role fit while you bid. $1 is always held back for each slot you still have to fill after this one, so you can never be stranded short of a full team." },
      { h:"Don't pass on everything", b:`If ${AUCTION_MAX_DRY} fighters in a row go unsold, the auction ends and every empty slot is filled with the cheapest fighters nobody bought.` },
      { h:"Lock in and reveal", b:"Once both squads are full, lock in. The two teams are scored head to head; unspent money is worth nothing." },
    ],
  },
  pvp: {
    title: "VERSUS",
    accent: "#a855f7",
    steps: [
      { h:"Build your team", b:"Spin to fill your 7 roles, same as Spin mode — your opponent can't see your picks." },
      { h:"Create or join a room", b:"Create a room and share its code, or enter a friend's room code to join." },
      { h:"Build blind", b:"Both players build privately. Neither side sees the other team before both lock in." },
      { h:"Reveal & resolve", b:"Once both teams are set, it reveals both squads — higher total score wins." },
    ],
  },
};

// Shared behaviour for the pop-up panels: announced as a dialog, closes on Escape, takes
// focus when it opens and hands it back to whatever opened it when it closes.
function useDialog(onClose, label) {
  const ref = React.useRef(null);
  React.useEffect(() => {
    const opener = document.activeElement;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    try { ref.current && ref.current.focus({ preventScroll: true }); } catch (e) {}
    return () => { window.removeEventListener("keydown", onKey); try { opener && opener.focus && opener.focus({ preventScroll: true }); } catch (e) {} };
  }, []);
  return { ref, role: "dialog", "aria-modal": true, "aria-label": label, tabIndex: -1 };
}

function useSeenModal(key) {
  const [seen, setSeen] = useState(() => {
    try { return localStorage.getItem(key) === "1"; } catch (e) { return false; }
  });
  function markSeen() {
    try { localStorage.setItem(key, "1"); } catch (e) {}
    setSeen(true);
  }
  return [seen, markSeen];
}

function HowToPlayModal({ modeId, onClose }) {
  const content = HOW_TO_PLAY[modeId];
  const dialog = useDialog(onClose, `How to play ${content ? content.title : ""}`);
  if (!content) return null;
  return (
    <div data-lenis-prevent onClick={onClose} style={{ position:"fixed", inset:0, zIndex:100, background:"rgba(0,0,0,0.7)",
      display:"flex", alignItems:"center", justifyContent:"center", backdropFilter:"blur(2px)", padding:20 }}>
      <div {...dialog} onClick={(e)=>e.stopPropagation()} className="slam"
        style={{ width:"100%", maxWidth:480, maxHeight:"85vh", overflowY:"auto", background:"#141519",
          borderRadius:18, border:`1px solid ${content.accent}55`, padding:24 }}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:18 }}>
          <div className="a" style={{ fontSize:26, color:"#f5f5f4" }}>HOW TO PLAY <span style={{ color:content.accent }}>{content.title}</span></div>
          <button onClick={onClose} aria-label="Close" className="c" style={{ background:"transparent", border:"none", color:"#948e89", fontSize:22, cursor:"pointer", padding:4, lineHeight:1 }}>✕</button>
        </div>
        <div style={{ display:"flex", flexDirection:"column", gap:16 }}>
          {content.steps.map((s, i) => (
            <div key={i} style={{ display:"flex", gap:14 }}>
              <div className="a" style={{ fontSize:20, color:content.accent, minWidth:26, flexShrink:0 }}>{i+1}</div>
              <div>
                <div className="c" style={{ fontWeight:700, fontSize:15, color:"#f5f5f4" }}>{s.h}</div>
                <div className="c" style={{ fontSize:13, color:"#a8a29e", marginTop:2, lineHeight:1.4 }}>{s.b}</div>
              </div>
            </div>
          ))}
        </div>
        <button onClick={onClose} className="a" style={{ marginTop:22, width:"100%", fontSize:17, padding:"13px", borderRadius:12,
          background:content.accent, color:INK, border:"none", cursor:"pointer" }}>
          GOT IT
        </button>
      </div>
    </div>
  );
}

// Small reopenable "?" button — drop into any mode's header area.
function HowToPlayButton({ onClick }) {
  return (
    <button onClick={onClick} className="c" aria-label="How to play"
      style={{ width:30, height:30, borderRadius:999, border:"1px solid rgba(255,255,255,0.18)", background:"rgba(255,255,255,0.05)",
        color:"#a8a29e", cursor:"pointer", fontWeight:700, fontSize:14, flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center" }}>
      ?
    </button>
  );
}

// ─── SYSTEM GUIDE ────────────────────────────────────────────────────────────
// Full explainer for how scoring actually works — role fit, signature bonus,
// the counter web, and tier tag caps. Opened via the "📖 Guide" header button.
function SystemGuideModal({ onClose }) {
  const [tab, setTab] = useState("roles");
  const dialog = useDialog(onClose, "How scoring works");
  const TABS = [
    { id:"roles",    label:"Role Fit" },
    { id:"signature",label:"Signature" },
    { id:"counters", label:"Counters" },
    { id:"synergy",  label:"Synergy" },
    { id:"tiers",    label:"Tags & Combos" },
  ];

  return (
    <div data-lenis-prevent onClick={onClose} style={{ position:"fixed", inset:0, zIndex:100, background:"rgba(0,0,0,0.75)",
      display:"flex", alignItems:"center", justifyContent:"center", backdropFilter:"blur(2px)", padding:16 }}>
      <div {...dialog} onClick={(e)=>e.stopPropagation()} className="slam"
        style={{ width:"100%", maxWidth:600, maxHeight:"88vh", overflowY:"auto", background:"#141519",
          borderRadius:18, border:"1px solid rgba(255,255,255,0.12)", padding:"20px 20px 26px" }}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:4 }}>
          <div className="a" style={{ fontSize:26, color:"#f5f5f4" }}>HOW SCORING WORKS</div>
          <button onClick={onClose} aria-label="Close" className="c" style={{ background:"transparent", border:"none", color:"#948e89", fontSize:22, cursor:"pointer", padding:4, lineHeight:1 }}>✕</button>
        </div>
        <p className="c" style={{ fontSize:13, color:"#a8a29e", marginTop:6, marginBottom:16, lineHeight:1.5 }}>
          Every fighter's final score in a battle comes from five layers stacked together. Flip through each tab below.
        </p>

        <div style={{ display:"flex", gap:6, marginBottom:18, flexWrap:"wrap" }}>
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className="c"
              style={{ padding:"7px 14px", borderRadius:999, fontSize:12, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.06em",
                cursor:"pointer", border: tab===t.id?`1px solid ${RED}`:"1px solid rgba(255,255,255,0.14)",
                background: tab===t.id?"rgba(255,45,53,0.12)":"rgba(255,255,255,0.03)", color: tab===t.id?"#ff8a8f":"#a8a29e" }}>
              {t.label}
            </button>
          ))}
        </div>

        {tab === "roles" && <GuideRoles />}
        {tab === "signature" && <GuideSignature />}
        {tab === "counters" && <GuideCounters />}
        {tab === "synergy" && <GuideSynergy />}
        {tab === "tiers" && <GuideTiers />}
      </div>
    </div>
  );
}

function GuideSection({ title, children }) {
  return (
    <div style={{ marginBottom:18 }}>
      <div className="c" style={{ fontSize:12, textTransform:"uppercase", letterSpacing:"0.15em", color:RED, fontWeight:700, marginBottom:8 }}>{title}</div>
      {children}
    </div>
  );
}

function GuideRoles() {
  return (
    <div>
      <GuideSection title="How role fit works">
        <p className="c" style={{ fontSize:13, color:"#d6d3d1", lineHeight:1.6, marginBottom:10 }}>
          Every role "wants" a few tags. When you place a fighter into a role, the game checks how many of their tags match — and adds flat points straight onto their rating:
        </p>
        <div style={{ display:"flex", flexDirection:"column", gap:6, marginBottom:12 }}>
          <FitRow tone="great" label="2+ matching tags" val="Perfect fit" pts="+15" />
          <FitRow tone="good" label="1 matching tag" val="Good fit" pts="+5" />
          <FitRow tone="bad" label="0 matching tags" val="Misfit" pts="+0" />
        </div>
        <p className="c" style={{ fontSize:12, color:"#948e89", lineHeight:1.5 }}>
          It's simple addition — a fighter's final score is always their base rating plus every bonus listed next to them. A misfit never loses points, it just doesn't gain any from role fit.
        </p>
      </GuideSection>
      <GuideSection title="What each role wants">
        <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
          {ROLES.map((r) => (
            <div key={r.id} style={{ display:"flex", alignItems:"center", gap:10, padding:"8px 10px", borderRadius:8, background:"rgba(255,255,255,0.03)" }}>
              <span style={{ height:8, width:8, borderRadius:999, background:r.color, flexShrink:0 }} />
              <span className="c" style={{ fontWeight:700, fontSize:13, color:"#f5f5f4", minWidth:100 }}>{r.name}</span>
              <div style={{ display:"flex", gap:4, flexWrap:"wrap" }}>{r.wants.map((t)=><Tag key={t} t={t} small />)}</div>
            </div>
          ))}
        </div>
      </GuideSection>
    </div>
  );
}
function FitRow({ tone, label, val, pts }) {
  const color = tone==="great" ? "#4ade80" : tone==="good" ? "#93c5fd" : "#f87171";
  return (
    <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"8px 12px", borderRadius:8, background:"rgba(255,255,255,0.03)", border:`1px solid ${color}33` }}>
      <span className="c" style={{ fontSize:13, color:"#a8a29e" }}>{label}</span>
      <span className="c" style={{ fontSize:13, fontWeight:700, color }}>{val} · {pts} pts</span>
    </div>
  );
}

function GuideSignature() {
  return (
    <div>
      <GuideSection title="Signature role bonus">
        <p className="c" style={{ fontSize:13, color:"#d6d3d1", lineHeight:1.6, marginBottom:10 }}>
          Every fighter has one canonical role — the one they're known for in their series. Placing them there is always a <b>Perfect fit</b> and grants a flat <b style={{color:"#4ade80"}}>+10 points</b> on top.
        </p>
        <p className="c" style={{ fontSize:13, color:"#d6d3d1", lineHeight:1.6, marginBottom:10 }}>
          That makes <b>Perfect fit + Signature</b>: a full +25 points over their base rating, every time, whatever their tags are.
        </p>
        <p className="c" style={{ fontSize:13, color:"#d6d3d1", lineHeight:1.6 }}>
          Seat them anywhere else and the normal tag-fit rules apply — so lore-accurate placement is always rewarded.
        </p>
      </GuideSection>
      <GuideSection title="Where to see it">
        <p className="c" style={{ fontSize:13, color:"#a8a29e", lineHeight:1.6 }}>
          Look for the "· Signature" label next to a fighter's fit rating when you place them — that's this bonus applying. The spin reel also shows "Best as [Role]" as a hint before you place anyone.
        </p>
      </GuideSection>
    </div>
  );
}

function GuideCounters() {
  return (
    <div>
      <GuideSection title="The counter web">
        <p className="c" style={{ fontSize:13, color:"#d6d3d1", lineHeight:1.6, marginBottom:10 }}>
          Beyond role fit, your whole <b>team</b> can earn bonus points by out-countering the opponent's tags. Each edge starts at a tiered reward, then scales with your tag advantage: the first point of advantage is modest and each further point adds <b>+5</b>, up to a cap of <b>+20</b>. Strong and Core edges reach the cap at a third point, Situational edges at a fourth.
        </p>
        <p className="c" style={{ fontSize:13, color:"#a8a29e", lineHeight:1.6, marginBottom:14 }}>
          This is why a lower-rated team can beat a higher-rated one — the right tag mix against a specific opponent matters as much as raw power.
        </p>
      </GuideSection>
      <GuideSection title="Every counter relationship">
        <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
          {COUNTERS.map((c) => (
            <div key={c.win+c.lose} style={{ display:"flex", alignItems:"center", gap:8, padding:"7px 10px", borderRadius:8, background:"rgba(255,255,255,0.03)" }}>
              <Tag t={c.win} small /><span className="c" style={{ color:"#4ade80", fontWeight:700, fontSize:13 }}>beats</span><Tag t={c.lose} small />
              <span className="c" style={{ marginLeft:"auto", fontSize:10, color: c.tier==="strong"?"#fbbf24":c.tier==="core"?"#93c5fd":"#a8a29e", textTransform:"uppercase", letterSpacing:"0.08em" }}>{COUNTER_TIERS[c.tier]?.label || "Core"}</span>
            </div>
          ))}
        </div>
      </GuideSection>
    </div>
  );
}

function GuideSynergy() {
  const AMBER = "#fbbf24";
  const KINDS = [
    { id:"family", label:"Family" },
    { id:"mentor", label:"Mentor & Student" },
    { id:"rival",  label:"Rivals" },
    { id:"bond",   label:"Partners & Crews" },
  ];
  const bySeries = {};
  for (const [a, b, label, kind] of DUOS) {
    const c = byId(a);
    if (!c) continue;
    (bySeries[c.series] = bySeries[c.series] || []).push({ a, b, label, kind });
  }
  const series = Object.keys(bySeries).sort();
  return (
    <div>
      <GuideSection title="How synergy works">
        <p className="c" style={{ fontSize:13, color:"#d6d3d1", lineHeight:1.6, marginBottom:10 }}>
          Some fighters have history. Put both halves of a canon pairing on your squad — a parent and child, a master and student, sworn rivals, lifelong partners — and the squad earns a flat <b style={{ color:AMBER }}>+{DUO_BONUS}</b>. Role placement doesn't matter; they just both have to be on the team.
        </p>
        <p className="c" style={{ fontSize:13, color:"#a8a29e", lineHeight:1.6, marginBottom:10 }}>
          Every matching pair pays out separately, so a trio like the Shiganshina Trio or the Chainsaw Man flatshare counts as three pairs and stacks to <b style={{ color:AMBER }}>+{DUO_BONUS * 3}</b>. There are <b>{DUOS.length}</b> pairings in the game across <b>{series.length}</b> series.
        </p>
        <p className="c" style={{ fontSize:13, color:"#a8a29e", lineHeight:1.6 }}>
          On the <b>ladder</b>, synergy is yours alone — the enemy squads are canon teams and would otherwise run away with it. In <b>Versus</b>, both players get it, because both players drafted for it.
        </p>
      </GuideSection>

      <GuideSection title="Kinds of pairing">
        <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
          {KINDS.map((k) => (
            <span key={k.id} className="c" style={{ fontSize:11, fontWeight:700, padding:"4px 10px", borderRadius:999,
              background:"rgba(251,191,36,0.12)", color:AMBER, border:"1px solid rgba(251,191,36,0.28)" }}>
              {k.label} · {DUOS.filter((d) => d[3] === k.id).length}
            </span>
          ))}
        </div>
      </GuideSection>

      <GuideSection title="Every pairing">
        <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
          {series.map((s) => (
            <div key={s}>
              <div className="c" style={{ fontSize:10, textTransform:"uppercase", letterSpacing:"0.12em", color:"#948e89", marginBottom:5 }}>{s}</div>
              <div style={{ display:"flex", flexDirection:"column", gap:4 }}>
                {bySeries[s].map((d, i) => (
                  <div key={i} style={{ display:"flex", alignItems:"center", gap:8, padding:"6px 10px", borderRadius:8, background:"rgba(255,255,255,0.03)" }}>
                    <span className="c" style={{ fontSize:13, color:"#f5f5f4", fontWeight:700 }}>
                      {byId(d.a).name} <span style={{ color:"#8c8681" }}>+</span> {byId(d.b).name}
                    </span>
                    <span className="c" style={{ fontSize:11, color:"#a8a29e" }}>{d.label}</span>
                    <span className="a" style={{ marginLeft:"auto", fontSize:13, color:AMBER }}>+{DUO_BONUS}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </GuideSection>
    </div>
  );
}

function GuideTiers() {
  const tiers = [
    { t:"SS", cap:9, color:TIER_COLOR.SS },
    { t:"S",  cap:7, color:TIER_COLOR.S },
    { t:"A",  cap:6, color:TIER_COLOR.A },
    { t:"B",  cap:5, color:TIER_COLOR.B },
    { t:"C",  cap:4, color:TIER_COLOR.C },
  ];
  return (
    <div>
      <GuideSection title="Tier tag caps">
        <p className="c" style={{ fontSize:13, color:"#d6d3d1", lineHeight:1.6, marginBottom:14 }}>
          Every fighter carries only the few tags that define them, and their tier limits how many. Tags decide three things: which roles a fighter fits, which counters your team wins, and which team combos you can build.
        </p>
        <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
          {tiers.map((x) => (
            <div key={x.t} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"9px 12px", borderRadius:8, background:"rgba(255,255,255,0.03)" }}>
              <span className="a" style={{ fontSize:16, color:"#0b0c10", background:x.color, padding:"1px 10px", borderRadius:5 }}>{x.t}</span>
              <span className="c" style={{ fontSize:13, color:"#a8a29e" }}>up to <b style={{color:"#f5f5f4"}}>{x.cap}</b> tags</span>
            </div>
          ))}
        </div>
      </GuideSection>
      <GuideSection title="Team combos">
        <p className="c" style={{ fontSize:13, color:"#d6d3d1", lineHeight:1.6, marginBottom:14 }}>
          Stack enough fighters who share a tag and your team earns a named bonus: +{COMBO_BASE} when you reach the number needed, +{COMBO_STEP} for each fighter beyond it, up to +{COMBO_MAX}. A fighter with a Catalyst ability counts twice. The build board shows which combos are on and which are one fighter short. On the solo ladder combos are yours alone; in Versus both teams earn them.
        </p>
        <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
          {COMBOS.map((k) => (
            <div key={k.tag} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:10, padding:"9px 12px", borderRadius:8, background:"rgba(255,255,255,0.03)" }}>
              <span style={{ display:"flex", alignItems:"center", gap:8, minWidth:0 }}><Tag t={k.tag} small /><b className="c" style={{ fontSize:13, color:"#f5f5f4" }}>{k.name}</b></span>
              <span className="c" style={{ fontSize:13, color:"#a8a29e", flexShrink:0 }}><b style={{color:"#f5f5f4"}}>{k.need}</b> fighters</span>
            </div>
          ))}
        </div>
      </GuideSection>
    </div>
  );
}


// In-app feedback form. Submits to Web3Forms (free, no backend needed) which
// emails the submission straight to you. Get a free access key at web3forms.com
// (no account required beyond an email to receive the key) and paste it below.
const WEB3FORMS_KEY = "0be791f0-f6ee-4c1a-802b-8c5abb172caf"; // <-- paste your key from web3forms.com

const FEEDBACK_CATEGORIES = [
  { id:"bug",       label:"🐞 Bug Report",        hint:"Something broke or didn't work as expected" },
  { id:"suggestion",label:"💡 Suggestion",         hint:"An idea for a new feature or improvement" },
  { id:"balance",   label:"⚖️ Balance Feedback",   hint:"A character, tag, or the ladder feels off" },
];

function FeedbackModal({ currentMode, onClose }) {
  const [category, setCategory] = useState(null);
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("idle"); // idle | sending | sent | error
  const configured = WEB3FORMS_KEY && !WEB3FORMS_KEY.includes("YOUR_");
  const dialog = useDialog(onClose, "Send feedback");

  async function submit() {
    if (!category || !message.trim()) return;
    if (!configured) { setStatus("error"); return; }
    setStatus("sending");
    try {
      const res = await fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          access_key: WEB3FORMS_KEY,
          subject: `animeVS feedback — ${FEEDBACK_CATEGORIES.find((c)=>c.id===category)?.label || category}`,
          category,
          message,
          reply_to: email || undefined,
          page_mode: currentMode || "home",
        }),
      });
      const data = await res.json();
      setStatus(data.success ? "sent" : "error");
    } catch (e) {
      setStatus("error");
    }
  }

  return (
    <div data-lenis-prevent onClick={onClose} style={{ position:"fixed", inset:0, zIndex:100, background:"rgba(0,0,0,0.7)",
      display:"flex", alignItems:"flex-end", justifyContent:"center", backdropFilter:"blur(2px)" }}>
      <div {...dialog} onClick={(e)=>e.stopPropagation()} className="slam"
        style={{ width:"100%", maxWidth:520, maxHeight:"85vh", overflowY:"auto", background:"#141519",
          borderRadius:"18px 18px 0 0", border:"1px solid rgba(255,255,255,0.1)", borderBottom:"none",
          padding:"20px 20px 28px" }}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:16 }}>
          <div className="a" style={{ fontSize:24, color:"#f5f5f4" }}>FEEDBACK</div>
          <button onClick={onClose} aria-label="Close" className="c" style={{ background:"transparent", border:"none", color:"#948e89", fontSize:22, cursor:"pointer", padding:4, lineHeight:1 }}>✕</button>
        </div>

        {status === "sent" ? (
          <div style={{ textAlign:"center", padding:"20px 0" }}>
            <div style={{ fontSize:40, marginBottom:10 }}>✓</div>
            <div className="c" style={{ fontSize:16, fontWeight:700, color:"#4ade80", marginBottom:6 }}>Thanks — got it!</div>
            <div className="c" style={{ fontSize:13, color:"#a8a29e", marginBottom:18 }}>Your feedback helps shape the next update.</div>
            <button onClick={onClose} className="c" style={{ padding:"10px 24px", borderRadius:10, border:"1px solid rgba(255,255,255,0.15)", background:"rgba(255,255,255,0.05)", color:"#e7e5e4", cursor:"pointer", fontWeight:700 }}>Close</button>
          </div>
        ) : (
          <>
            <div className="c" style={{ fontSize:12, textTransform:"uppercase", letterSpacing:"0.15em", color:"#948e89", fontWeight:700, marginBottom:8 }}>What kind of feedback?</div>
            <div style={{ display:"flex", flexDirection:"column", gap:8, marginBottom:16 }}>
              {FEEDBACK_CATEGORIES.map((c) => (
                <button key={c.id} onClick={() => setCategory(c.id)}
                  style={{ textAlign:"left", padding:"12px 14px", borderRadius:10, cursor:"pointer",
                    border: category===c.id ? `1px solid ${RED}` : "1px solid rgba(255,255,255,0.12)",
                    background: category===c.id ? "rgba(255,45,53,0.1)" : "rgba(255,255,255,0.03)" }}>
                  <div className="c" style={{ fontWeight:700, fontSize:14, color:"#f5f5f4" }}>{c.label}</div>
                  <div className="c" style={{ fontSize:12, color:"#a8a29e", marginTop:2 }}>{c.hint}</div>
                </button>
              ))}
            </div>

            <div className="c" style={{ fontSize:12, textTransform:"uppercase", letterSpacing:"0.15em", color:"#948e89", fontWeight:700, marginBottom:8 }}>Details</div>
            <textarea aria-label="Feedback details" value={message} onChange={(e)=>setMessage(e.target.value)} rows={4}
              placeholder={category==="bug" ? "What happened? What did you expect instead?" : category==="balance" ? "Which character/tag/rung, and what feels off?" : "What's your idea?"}
              className="c" style={{ width:"100%", padding:"10px 12px", borderRadius:10, background:"rgba(255,255,255,0.05)",
                border:"1px solid rgba(255,255,255,0.14)", color:"#f5f5f4", fontSize:14, outline:"none", resize:"vertical", boxSizing:"border-box" }} />

            <div className="c" style={{ fontSize:12, textTransform:"uppercase", letterSpacing:"0.15em", color:"#948e89", fontWeight:700, margin:"14px 0 8px" }}>Email (optional — if you want a reply)</div>
            <input aria-label="Your email, optional" value={email} onChange={(e)=>setEmail(e.target.value)} type="email" placeholder="you@example.com"
              className="c" style={{ width:"100%", padding:"10px 12px", borderRadius:10, background:"rgba(255,255,255,0.05)",
                border:"1px solid rgba(255,255,255,0.14)", color:"#f5f5f4", fontSize:14, outline:"none", boxSizing:"border-box" }} />

            {status === "error" && (
              <div className="c" style={{ fontSize:12, color:"#ef4444", marginTop:10 }}>
                {configured ? "Couldn't send — check your connection and try again." : "Feedback form isn't fully set up yet."}
              </div>
            )}

            <button onClick={submit} disabled={!category || !message.trim() || status==="sending"}
              className="a" style={{ marginTop:16, width:"100%", fontSize:18, padding:"14px", borderRadius:12,
                background: (!category||!message.trim()||status==="sending") ? "#44210f" : RED, color:"#fff", border:"none",
                cursor: (!category||!message.trim()||status==="sending") ? "not-allowed" : "pointer" }}>
              {status==="sending" ? "SENDING…" : "SEND FEEDBACK"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
function Fonts() {
  return <style>{`
    .a{font-family:'Anton',sans-serif} .c{font-family:'Barlow Condensed',sans-serif}
    @keyframes tIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
    @keyframes slam{0%{opacity:0;transform:scale(1.35)}60%{transform:scale(.95)}100%{opacity:1;transform:scale(1)}}
    @keyframes spinPop{0%{opacity:0;transform:scale(.6) rotate(-8deg)}70%{transform:scale(1.06) rotate(2deg)}100%{opacity:1;transform:scale(1) rotate(0)}}
    @keyframes reelFlash{0%,100%{opacity:1}50%{opacity:.35}}
    @keyframes clashPulse{0%{transform:scale(1)}50%{transform:scale(1.08)}100%{transform:scale(1)}}
    @keyframes vsShake{0%,100%{transform:translateX(0)}20%{transform:translateX(-6px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(4px)}}
    @keyframes barGrow{from{width:0%}to{width:var(--w)}}
    @keyframes verdictPop{0%{opacity:0;transform:scale(.4)}70%{transform:scale(1.15)}100%{opacity:1;transform:scale(1)}}
    @keyframes sweep{0%{background-position:-200% 0}100%{background-position:200% 0}}
    [role="dialog"]:focus{outline:none}
    .tIn{animation:tIn .3s ease both} .slam{animation:slam .45s cubic-bezier(.2,.8,.2,1) both}
    @keyframes spinReelActive{0%,100%{transform:scale(1) rotate(0deg);filter:brightness(1)}50%{transform:scale(1.012) rotate(-.35deg);filter:brightness(1.14)}}
    @keyframes spinLand{0%{transform:scale(.88);opacity:.25;filter:blur(4px)}55%{transform:scale(1.06);opacity:1;filter:blur(0)}100%{transform:scale(1)}}
    @keyframes slotReveal{0%{opacity:0;transform:translateY(9px) scale(.94)}65%{opacity:1;transform:translateY(-2px) scale(1.015)}100%{transform:translateY(0) scale(1)}}
    @keyframes rolePulse{0%,100%{box-shadow:0 0 0 3px rgba(255,255,255,.02)}50%{box-shadow:0 0 0 6px rgba(255,45,53,.10)}}
    .spinPop{animation:spinPop .4s cubic-bezier(.2,.9,.3,1) both}
    .spinLand{animation:spinLand .38s cubic-bezier(.2,.85,.25,1) both}
    .spinReelActive{animation:spinReelActive .34s ease-in-out infinite}
    .reel{animation:reelFlash .12s linear infinite}
    .reelRolling{filter:blur(.4px)}
    .slotReveal{animation:slotReveal .35s cubic-bezier(.2,.85,.25,1) both}
    .draftOption{animation:slotReveal .32s cubic-bezier(.2,.85,.25,1) both}
    .draftOption:nth-child(2){animation-delay:.04s}.draftOption:nth-child(3){animation-delay:.08s}.draftOption:nth-child(4){animation-delay:.12s}.draftOption:nth-child(5){animation-delay:.16s}
    @media (prefers-reduced-motion: reduce){.spinReelActive,.reel,.spinLand,.slotReveal,.draftOption,.hov{animation:none!important;transition:none!important}}
    .clash{animation:clashPulse .7s ease-in-out infinite}
    .vsShake{animation:vsShake .5s ease-in-out infinite}
    .verdictPop{animation:verdictPop .5s cubic-bezier(.2,.8,.2,1) both}
    .sweepBar{background:linear-gradient(90deg,rgba(255,45,53,.15) 25%,rgba(255,45,53,.5) 50%,rgba(255,45,53,.15) 75%);background-size:200% 100%;animation:sweep 1.1s linear infinite}
    @media(max-width:519px){.slotTags{row-gap:6px!important}}
    .redBtn:active{transform:translateY(2px)}
    .hov{transition:transform .12s,border-color .12s,box-shadow .12s}
    .hov:hover{transform:translateY(-3px);border-color:!important;box-shadow:0 10px 30px -12px rgba(255,45,53,.55)}
    .redBtn{transition:background .12s} .redBtn:hover{background:#ff474e!important}
    .ghostBtn{transition:background .12s} .ghostBtn:hover{background:rgba(255,45,53,.12)!important}
    .darkBtn{transition:background .12s} .darkBtn:hover{background:rgba(255,255,255,.10)!important}
  `}</style>;
}

function Header({ mode, onHome, onFeedback, onGuide }) {
  return (
    <header style={{ marginBottom:28, display:"flex", alignItems:"center", justifyContent:"space-between", gap:8, flexWrap:"wrap" }}>
      <style>{`
        .hdrBtn .hdrLabel { display:none; }
        .supportBtn .supportLabel { display:inline; }
        .supportBtn { padding:7px 9px!important; font-size:11px!important; }
        @media(min-width:480px){ .hdrBtn .hdrLabel { display:inline; } .hdrBtn { padding:7px 12px!important; } }
      `}</style>
      <div style={{ display:"flex", alignItems:"center", gap:12, cursor: mode?"pointer":"default" }} onClick={mode?onHome:undefined}>
        <h1 className="a" style={{ fontSize:40, lineHeight:1, margin:0, color:"#f5f5f4", letterSpacing:"-0.5px" }}>
          ANIME<span style={{ color:RED }}>VS</span>
        </h1>
      </div>
      <div style={{ display:"flex", alignItems:"center", gap:6, flexShrink:0, flexWrap:"wrap" }}>
        <button aria-label="Guide" onClick={onGuide} className="c hdrBtn"
          style={{ display:"flex", alignItems:"center", gap:6, fontSize:12, textTransform:"uppercase", letterSpacing:"0.1em",
            fontWeight:700, borderRadius:8, border:"1px solid rgba(255,255,255,0.14)",
            background:"rgba(255,255,255,0.04)", color:"#a8a29e", cursor:"pointer", whiteSpace:"nowrap" }}>
          📖<span className="hdrLabel">Guide</span>
        </button>
        <button aria-label="Feedback" onClick={onFeedback} className="c hdrBtn"
          style={{ display:"flex", alignItems:"center", gap:6, fontSize:12, textTransform:"uppercase", letterSpacing:"0.1em",
            fontWeight:700, borderRadius:8, border:"1px solid rgba(255,255,255,0.14)",
            background:"rgba(255,255,255,0.04)", color:"#a8a29e", cursor:"pointer", whiteSpace:"nowrap" }}>
          💬<span className="hdrLabel">Feedback</span>
        </button>
        {/* Small, quiet support link — swap the href for your real Ko-fi page */}
        <a href="https://ko-fi.com/animevs" target="_blank" rel="noopener noreferrer"
          className="c hdrBtn supportBtn" style={{ display:"flex", alignItems:"center", gap:6, fontSize:12, textTransform:"uppercase", letterSpacing:"0.1em",
            fontWeight:700, borderRadius:8, border:"1px solid rgba(255,45,53,0.3)",
            background:"rgba(255,45,53,0.08)", color:"#ff8a8f", textDecoration:"none", whiteSpace:"nowrap" }}>
          ☕<span className="supportLabel">Support the dev</span>
        </a>
        {mode && (
          <button aria-label="Back to Modes" onClick={onHome} className="c hdrBtn darkBtn"
            style={{ fontSize:12, textTransform:"uppercase", letterSpacing:"0.1em", fontWeight:700, borderRadius:8,
              border:"1px solid rgba(255,255,255,0.15)", background:"rgba(255,255,255,0.05)", color:"#d6d3d1", cursor:"pointer" }}>
            ←<span className="hdrLabel"> Modes</span>
          </button>
        )}
      </div>
    </header>
  );
}

// ─── HOME ─────────────────────────────────────────────────────────────────
// ─── PLAYER PROFILE (local only) ────────────────────────────────────────────
// Everything the home hub shows about the player lives in this browser's
// localStorage. Nothing is sent anywhere. Every read/write is try/catch'd so a
// blocked or full storage never breaks a game.
const PROFILE_KEY = "animevs-profile-v1";
const RANKS = [
  { xp:0,    name:"Rookie" },
  { xp:60,   name:"Challenger" },
  { xp:160,  name:"Contender" },
  { xp:320,  name:"Veteran" },
  { xp:600,  name:"Elite" },
  { xp:1000, name:"Master" },
  { xp:1600, name:"Legend" },
];
function emptyProfile() { return { seasons:{}, xp:0, runs:0, bestRung:0, champions:0, reachedSum:0, spinRuns:0, draftRuns:0 }; }
function loadProfile() {
  try { return { ...emptyProfile(), ...(JSON.parse(localStorage.getItem(PROFILE_KEY)) || {}) }; } catch (e) { return emptyProfile(); }
}
function recordRun({ reached, champion, kind, pairs }) {
  try {
    const p = loadProfile();
    updateCareer(p,kind,reached,champion,pairs);
    p.runs += 1;
    p.reachedSum += reached;
    p.bestRung = Math.max(p.bestRung, reached);
    if (champion) p.champions += 1;
    if (kind === "spin") p.spinRuns += 1; else if (kind === "draft") p.draftRuns += 1;
    p.xp += 10 + reached * 8 + (champion ? 100 : 0);
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch (e) {}
}
function rankFor(xp) {
  let i = 0;
  for (let k = 0; k < RANKS.length; k++) if (xp >= RANKS[k].xp) i = k;
  const cur = RANKS[i], next = RANKS[i + 1] || null;
  const pct = next ? Math.round(((xp - cur.xp) / (next.xp - cur.xp)) * 100) : 100;
  return { index:i, cur, next, pct, toNext: next ? next.xp - xp : 0 };
}
function dailySnapshot() {
  let save = {};
  try { save = JSON.parse(localStorage.getItem("animevs-daily-v1")) || {}; } catch (e) {}
  const today = dayNumber();
  const doneToday = save.lastResultDay === today;
  const alive = doneToday || save.lastResultDay === today - 1;
  return { today, doneToday, streak: alive ? (save.streak || 0) : 0, best: save.best || 0 };
}

// ─── HOME HUB ───────────────────────────────────────────────────────────────
function HubIcon({ name }) {
  const common = { width:22, height:22, viewBox:"0 0 24 24", fill:"none", stroke:"currentColor", strokeWidth:1.8, strokeLinecap:"round", strokeLinejoin:"round", "aria-hidden":true };
  if (name === "play") return <svg {...common}><path d="M7 4.5v15l12-7.5z" /></svg>;
  if (name === "roster") return <svg {...common}><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M16 5.2a3 3 0 0 1 0 5.6M18 14.3c1.7.8 3 2.5 3 4.7" /></svg>;
  if (name === "guides") return <svg {...common}><path d="M4 5.5C4 4.7 4.7 4 5.5 4H11v15H5.5C4.7 19 4 18.3 4 17.5z" /><path d="M20 5.5c0-.8-.7-1.5-1.5-1.5H13v15h5.5c.8 0 1.5-.7 1.5-1.5z" /></svg>;
  return <svg {...common}><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5M12 7.8v.1" /></svg>;
}

function HubSectionTitle({ children, right }) {
  return (
    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"baseline", margin:"26px 2px 10px" }}>
      <div className="c" style={{ fontSize:13, textTransform:"uppercase", letterSpacing:"0.22em", color:"#a8a29e", fontWeight:700 }}>{children}</div>
      {right}
    </div>
  );
}

function Home({ setMode, startSolo, visits }) {
  const [saves] = useState(() => ["spin","draft"].map(mode=>({mode,save:loadSolo(mode)})).filter(s=>s.save));
  function begin(mode) {
    if (saves.some(s=>s.mode===mode) && !window.confirm("Start over? This replaces your saved "+mode+" run.")) return;
    startSolo(mode);
  }
  const [profile] = useState(loadProfile);
  const [daily] = useState(dailySnapshot);
  const rank = rankFor(profile.xp);
  const season = profile.seasons[SEASON] || {};
  const best = Math.max(season.spin?.best||0,season.draft?.best||0);
  const champion = best >= LADDER.length;
  const nextRung = champion ? LADDER[LADDER.length - 1] : LADDER[best];
  const nextTeam = nextRung.team.map(byId).filter(Boolean);
  const spot = CHARACTERS[Math.floor(Date.now() / (7 * 864e5)) % CHARACTERS.length];
  const spotRole = spot.role ? roleById(spot.role) : null;
  const avgRung = profile.runs ? (profile.reachedSum / profile.runs).toFixed(1) : "–";
  const firstTime = profile.runs === 0;
  const root = React.useRef(null);

  const tiles = [
    { label:"Runs", num: profile.runs },
    { label:"Best rung", num: profile.bestRung, suffix: `/${LADDER.length}` },
    { label:"Avg rung", num: profile.runs ? profile.reachedSum / profile.runs : 0, decimals: 1 },
    { label:"Crowns", num: profile.champions },
  ];

  // Entrance, scroll reveals and parallax. Everything is skipped for reduced motion
  // and is reverted automatically when Home unmounts.
  useGSAP(() => {
    const el = root.current;
    if (!el || prefersReducedMotion()) return undefined;
    const all = Array.from(el.querySelectorAll("[data-reveal]"));
    const vh = window.innerHeight;
    const onScreen = all.filter((n) => n.getBoundingClientRect().top <= vh * 0.92);
    const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
    tl.from(onScreen, { opacity: 0, y: 24, duration: 0.6, stagger: 0.09, clearProps: "opacity,transform" })
      .from(".hub-node", { scale: 0, duration: 0.35, stagger: 0.035, ease: "back.out(2.2)", clearProps: "transform" }, 0.35)
      .from(".hub-xp", { scaleX: 0, transformOrigin: "0 50%", duration: 0.9, ease: "power2.out" }, 0.25)
      .fromTo(".hub-ring", { "--p": 0 }, { "--p": rank.pct * 3.6, duration: 1, ease: "power2.out" }, 0.25);
    const stopReveal = revealOnScroll(all);
    const stopParallax = parallax(el.querySelector(".hub-vs"), { speed: -0.1, rotate: -0.004 });
    return () => { stopReveal(); stopParallax(); };
  }, { scope: root });

  return (
    <div ref={root} className="hub" style={{ position:"relative", paddingBottom:96 }}>

      <style>{`
        @keyframes hubDriftA{0%,100%{transform:translate(-8%,-6%) scale(1)}50%{transform:translate(10%,8%) scale(1.15)}}
        @keyframes hubDriftB{0%,100%{transform:translate(8%,6%) scale(1.1)}50%{transform:translate(-10%,-8%) scale(.95)}}
        @keyframes hubPulse{0%,100%{box-shadow:0 0 0 0 rgba(255,45,53,.55)}60%{box-shadow:0 0 0 9px rgba(255,45,53,0)}}
        @keyframes hubFlame{0%,100%{transform:scale(1) rotate(-2deg)}50%{transform:scale(1.12) rotate(3deg)}}
        .hubGrid2{display:grid;grid-template-columns:1fr;gap:14px}
        @media(min-width:720px){.hubGrid2{grid-template-columns:1fr 1fr}}
        .hubPath::-webkit-scrollbar{display:none}
        .hubBtn{transition:transform .12s,filter .12s,box-shadow .12s}
        .hubBtn:hover{transform:translateY(-2px);filter:brightness(1.08)}
        .hubBtn:active{transform:translateY(1px)}
        .hubTab{display:flex;flex-direction:column;align-items:center;gap:3px;padding:8px 4px;border-radius:12px;text-decoration:none;flex:1;min-width:0}
        .hubTab:hover{background:rgba(255,255,255,.05)}
        @media(prefers-reduced-motion:reduce){.hubBlob,.hubNext,.hubFlame{animation:none!important}.hubBtn{transition:none!important}}
      `}</style>

      {/* ambient backdrop */}
      <div aria-hidden="true" style={{ position:"fixed", inset:0, pointerEvents:"none", overflow:"hidden", zIndex:0 }}>
        <div className="hubBlob" style={{ position:"absolute", top:"-10%", left:"-15%", width:"70vmax", height:"70vmax", borderRadius:"50%",
          background:"radial-gradient(circle, rgba(255,45,53,0.13), transparent 62%)", animation:"hubDriftA 22s ease-in-out infinite" }} />
        <div className="hubBlob" style={{ position:"absolute", bottom:"-20%", right:"-20%", width:"75vmax", height:"75vmax", borderRadius:"50%",
          background:"radial-gradient(circle, rgba(168,85,247,0.12), transparent 62%)", animation:"hubDriftB 28s ease-in-out infinite" }} />
        <div className="a hub-vs" style={{ position:"absolute", right:"-4%", top:"18%", fontSize:"46vmin", lineHeight:1, color:"rgba(255,255,255,0.02)", transform:"rotate(-8deg)", userSelect:"none" }}>VS</div>
      </div>

      <div style={{ position:"relative", zIndex:1 }}>
        {/* tagline + profile strip */}
        <p data-reveal className="c" style={{ margin:"-8px 2px 16px", fontSize:16, letterSpacing:"0.18em", textTransform:"uppercase", color:"#a8a29e" }}>
          Draft seven. Counter the rival. <ShinyText text="Climb ten rungs." color={RED} shineColor="#ffd9db" speed={2.4} delay={2.5} shineWidth={34} style={{ fontWeight:700 }} />
        </p>

        <nav aria-label="Explore AnimeVS" className="c" style={{display:"flex",flexWrap:"wrap",gap:"8px 17px",margin:"0 2px 16px",fontSize:16,fontWeight:700}}>
          <a href="/insights" style={{color:"#fca5a5"}}>Insights</a>
          <a href="#career" onClick={()=>{document.getElementById("career").open=true}} style={{color:"#fcd34d"}}>Career</a>
          <a href="#community" style={{color:"#e7e5e4"}}>Community</a>
          <a href="/insights#build" style={{color:"#e7e5e4"}}>December team</a>
          <a href="/guides/how-to-play" style={{color:"#e7e5e4"}}>How to play</a>
          <a href="/updates" style={{color:"#e7e5e4"}}>Updates</a>
        </nav>
        <div data-reveal style={{ display:"flex", alignItems:"center", gap:14, padding:14, borderRadius:16, border:"1px solid rgba(255,255,255,0.10)", background:"linear-gradient(160deg, rgba(255,255,255,0.06), rgba(255,255,255,0.015))" }}>
          <div className="hub-ring" style={{ position:"relative", width:58, height:58, flexShrink:0, borderRadius:"50%", "--p": rank.pct * 3.6,
            background:`conic-gradient(${RED} calc(var(--p) * 1deg), rgba(255,255,255,0.10) 0)`, display:"grid", placeItems:"center" }}>
            <div className="a" style={{ width:48, height:48, borderRadius:"50%", background:INK, display:"grid", placeItems:"center", fontSize:22, color:"#f5f5f4" }}>
              {rank.cur.name[0]}
            </div>
          </div>
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ display:"flex", alignItems:"baseline", gap:8, flexWrap:"wrap" }}>
              <span className="a" style={{ fontSize:22, color:"#f5f5f4", lineHeight:1.1 }}>{rank.cur.name}</span>
              <span className="c" style={{ fontSize:13, color:"#a8a29e" }}><CountUp to={profile.xp} duration={1.1} /> XP</span>
            </div>
            <div style={{ height:6, borderRadius:99, background:"rgba(255,255,255,0.10)", margin:"7px 0 5px", overflow:"hidden" }}>
              <div className="hub-xp" style={{ width:`${rank.pct}%`, height:"100%", background:RED, borderRadius:99 }} />
            </div>
            <div className="c" style={{ fontSize:12, color:"#948e89" }}>
              {rank.next ? `${rank.toNext} XP to ${rank.next.name}` : "Top rank reached"}
            </div>
          </div>
          <div title="Daily puzzle streak" style={{ textAlign:"center", padding:"8px 12px", borderRadius:12, border:"1px solid rgba(251,191,36,0.3)", background:"rgba(251,191,36,0.07)", flexShrink:0 }}>
            <div className="hubFlame" style={{ fontSize:20, lineHeight:1, animation: daily.streak ? "hubFlame 1.6s ease-in-out infinite" : "none", filter: daily.streak ? "none" : "grayscale(1) opacity(.5)" }}>🔥</div>
            <div className="a" style={{ fontSize:20, color: daily.streak ? "#fbbf24" : "#57534e", lineHeight:1.1 }}>{daily.streak}</div>
          </div>
        </div>

        {/* ladder hero */}
        <SpotlightCard data-reveal spotlightColor="#ff7a80" intensity={0.2} spotlightSize={280}
          style={{ marginTop:16, borderRadius:20, padding:"20px 18px 18px", "--spotlight-card-surface":"transparent", "--spotlight-card-border":"transparent", "--spotlight-card-shadow":"none",
            border:"1px solid rgba(255,45,53,0.35)", background:"linear-gradient(150deg, rgba(255,45,53,0.24), rgba(60,10,14,0.55) 55%, rgba(11,12,16,0.9))" }}>
          <Skyline rung={nextRung.rung} />
          <div style={{ position:"relative" }}>
            <div className="c" style={{ fontSize:12, letterSpacing:"0.24em", textTransform:"uppercase", color:"#fecaca", fontWeight:700 }}>
              {champion ? "Ladder 2 · defend your crown" : firstTime ? "Ladder 2 · start here" : `Ladder 2 · rung ${nextRung.rung} of ${LADDER.length}`}
            </div>
            <div className="a rivalTitle">{nextRung.title}</div>
            <div className="c" style={{ fontSize:15, color:"#e7c8ca" }}>
              {nextRung.universe} · base multiplier ×{nextRung.boost}
            </div>

            {/* rung path */}
            <div className="hubPath" style={{ display:"flex", alignItems:"center", margin:"16px -4px 4px", padding:"6px 4px", overflowX:"auto", scrollbarWidth:"none" }}>
              {LADDER.map((r, i) => {
                const cleared = r.rung <= best;
                const isNext = !champion && r.rung === best + 1;
                return (
                  <React.Fragment key={r.rung}>
                    <div title={`Rung ${r.rung}: ${r.title} (${r.universe})`} className={`hub-node${isNext ? " hubNext" : ""}`}
                      style={{ flex:"0 1 28px", minWidth:20, aspectRatio:"1", boxSizing:"border-box", borderRadius:"50%", display:"grid", placeItems:"center", fontSize:12, fontWeight:800,
                        fontFamily:"'Barlow Condensed',sans-serif",
                        background: cleared ? RED : isNext ? "rgba(255,45,53,0.18)" : "rgba(0,0,0,0.35)",
                        border: cleared ? `2px solid ${RED}` : isNext ? `2px solid ${RED}` : "2px solid rgba(255,255,255,0.14)",
                        color: cleared ? "#fff" : isNext ? "#fecaca" : "#78716c",
                        animation: isNext ? "hubPulse 1.8s ease-out infinite" : "none" }}>
                      {cleared ? "✓" : r.rung}
                    </div>
                    {i < LADDER.length - 1 && <div style={{ flex:"1 1 3px", minWidth:3, height:2, background: r.rung < best + (champion ? 1 : 0) ? RED : "rgba(255,255,255,0.12)" }} />}
                  </React.Fragment>
                );
              })}
            </div>

            {/* opponent squad preview */}
            <div style={{ marginTop:12, padding:"10px 12px", borderRadius:12, background:"rgba(0,0,0,0.38)", border:"1px solid rgba(255,255,255,0.08)" }}>
              <div className="c" style={{ fontSize:11, letterSpacing:"0.2em", textTransform:"uppercase", color:"#a8a29e", marginBottom:6 }}>Their squad</div>
              <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
                {nextTeam.slice(0, 5).map((c) => (
                  <span key={c.id} className="c" style={{ display:"inline-flex", alignItems:"center", gap:5, fontSize:13, fontWeight:700, color:"#e7e5e4", padding:"3px 8px 3px 5px", borderRadius:8, background:"rgba(255,255,255,0.05)", border:"1px solid rgba(255,255,255,0.10)" }}>
                    <TierBadge tier={c.tier} small />{c.name}
                  </span>
                ))}
                {nextTeam.length > 5 && <span className="c" style={{ fontSize:13, color:"#a8a29e", alignSelf:"center" }}>+{nextTeam.length - 5} more</span>}
              </div>
            </div>

            <RoomResume/>
            <ResumeRuns saves={saves} resume={startSolo} />
            <div style={{ display:"flex", gap:10, marginTop:16 }}>
              <Magnet padding={50} magnetStrength={5} style={{ flex:1, display:"block" }}>
                <button onClick={() => begin("spin")} className="a hubBtn"
                  style={{ width:"100%", padding:"14px 10px", fontSize:20, letterSpacing:"0.04em", borderRadius:12, border:"none", cursor:"pointer", background:"#fff", color:INK, boxShadow:"0 4px 0 #b9b9b9" }}>
                  ▶ SPIN
                </button>
              </Magnet>
              <Magnet padding={50} magnetStrength={5} style={{ flex:1, display:"block" }}>
                <button onClick={() => begin("draft")} className="a hubBtn"
                  style={{ width:"100%", padding:"14px 10px", fontSize:20, letterSpacing:"0.04em", borderRadius:12, border:"1px solid rgba(255,255,255,0.28)", cursor:"pointer", background:"rgba(255,255,255,0.10)", color:"#fff", boxShadow:"0 4px 0 rgba(0,0,0,0.35)" }}>
                  DRAFT
                </button>
              </Magnet>
            </div>
            <div className="c" style={{ fontSize:12, color:"#e7c8ca", marginTop:12 }}>
              Spin gives you one fighter at a time. Draft lets you choose from five with 50 credits for your team.
            </div>
          </div>
        </SpotlightCard>

        {/* versus + daily */}
        <section data-reveal>
        <HubSectionTitle>Play someone</HubSectionTitle>
        <div className="hubGrid2">
          <SpotlightCard role="button" tabIndex={0} onClick={() => setMode("pvp")} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setMode("pvp"); } }}
            spotlightColor="#ffffff" intensity={0.22}
            style={{ textAlign:"left", cursor:"pointer", color:"#fff", padding:"18px 18px", borderRadius:18, "--spotlight-card-surface":"transparent", "--spotlight-card-border":"rgba(255,255,255,0.14)", "--spotlight-card-shadow":"none",
              background:"linear-gradient(120deg, #4f2bd6 0%, #a855f7 55%, #ec4899 100%)" }}>
            <div className="a" aria-hidden="true" style={{ position:"absolute", right:10, top:-6, fontSize:78, lineHeight:1, color:"rgba(255,255,255,0.14)" }}>VS</div>
            <div style={{ position:"relative" }}>
              <div className="a" style={{ fontSize:26, lineHeight:1.1 }}>Challenge a friend</div>
              <div className="c" style={{ fontSize:15, color:"#f3e8ff", margin:"4px 0 10px", maxWidth:300 }}>Live two-player rooms. Build blind, or bid against your rival in an auction.</div>
              <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
                {["Blind draft", "Live auction · $50"].map((t) => (
                  <span key={t} className="c" style={{ fontSize:12, fontWeight:700, letterSpacing:"0.08em", textTransform:"uppercase", padding:"3px 9px", borderRadius:99, background:"rgba(0,0,0,0.28)", border:"1px solid rgba(255,255,255,0.25)" }}>{t}</span>
                ))}
              </div>
            </div>
          </SpotlightCard>

          <SpotlightCard role="button" tabIndex={0} onClick={() => setMode("daily")} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setMode("daily"); } }}
            spotlightColor="#fbbf24" intensity={0.2}
            style={{ textAlign:"left", cursor:"pointer", color:"#e7e5e4", padding:"18px 18px", borderRadius:18, "--spotlight-card-surface":"transparent", "--spotlight-card-shadow":"none",
              "--spotlight-card-border": daily.doneToday ? "rgba(34,197,94,0.4)" : "rgba(251,191,36,0.4)",
              background:`linear-gradient(150deg, ${daily.doneToday ? "rgba(34,197,94,0.14)" : "rgba(251,191,36,0.16)"}, rgba(255,255,255,0.02) 70%)` }}>
            <div className="c" style={{ fontSize:12, letterSpacing:"0.22em", textTransform:"uppercase", color: daily.doneToday ? "#86efac" : "#fcd34d", fontWeight:700 }}>
              Daily puzzle #{daily.today}
            </div>
            <div className="a" style={{ fontSize:26, lineHeight:1.1, margin:"5px 0 4px", color:"#f5f5f4" }}>
              {daily.doneToday ? "Done for today ✓" : "Who's the mystery fighter?"}
            </div>
            <div className="c" style={{ fontSize:15, color:"#a8a29e" }}>
              {daily.doneToday ? "Come back tomorrow for a new one." : "Seven guesses. Same puzzle for everyone, every day."}
            </div>
            <div className="c" style={{ marginTop:10, fontSize:13, color:"#fbbf24", fontWeight:700 }}>
              {daily.streak ? `🔥 ${daily.streak}-day streak` : "Start a streak"}{daily.best > 1 ? ` · best ${daily.best}` : ""}
            </div>
          </SpotlightCard>
        </div>

        </section>

        <Career profile={profile} daily={daily} visits={visits}/>
        <SupportPopup variant="entry" />
        <section data-reveal aria-label="Featured strategy">
          <HubSectionTitle right={<a className="c" href="/updates" style={{color:"#fca5a5",fontSize:14}}>Latest updates →</a>}>AnimeVS Insights</HubSectionTitle>
          <a href="/insights" className="hubBtn" style={{display:"block",padding:"20px 18px",borderRadius:16,background:"linear-gradient(120deg,#301922,#16151c 75%)",border:"1px solid #743039",color:"#fafaf9",textDecoration:"none"}}>
            <div className="c" style={{fontWeight:700,color:"#fda4af",fontSize:13,letterSpacing:1.5}}>DECEMBER LADDER · 10,000 SIMULATED MATCHUPS</div>
            <div className="a" style={{fontSize:28,lineHeight:1.2,margin:"9px 0"}}>Ten wins. Twenty credits left.</div>
            <div className="c" style={{fontSize:17,lineHeight:1.4,color:"#d6d3d1"}}>On the December ladder, a 30-credit squad won the last fight 913–912. Change one pick and see which upgrades cost the win.</div>
            <div className="c" style={{fontSize:16,color:"#fca5a5",marginTop:12,fontWeight:700}}>See the team and test a swap →</div>
          </a>
          <nav aria-label="Featured guides" style={{display:"flex",flexWrap:"wrap",gap:"12px 20px",margin:"14px 0"}}>
            {[["/insights/draft-strategy","New · 1,500 drafts"],["/guides/first-run","Your first draft"],["/guides/budget-strategy","Budget picks"],["/guides/ladder","Rival squads"],["/guides","All guides →"]].map(([url,label])=><a className="c" key={url} href={url} style={{fontSize:16,color:"#e7e5e4",textUnderlineOffset:4}}>{label}</a>)}
          </nav>
        </section>
        {/* record */}
        <section data-reveal>
        <HubSectionTitle right={<span className="c" style={{ fontSize:12, color:"#8c8681" }}>saved on this device</span>}>Your record</HubSectionTitle>
        <div style={{ display:"grid", gridTemplateColumns:"repeat(4, 1fr)", gap:8 }}>
          {tiles.map((t) => (
            <div key={t.label} style={{ textAlign:"center", padding:"12px 4px", borderRadius:14, border:"1px solid rgba(255,255,255,0.09)", background:"rgba(255,255,255,0.03)" }}>
              <div className="a" style={{ fontSize:24, lineHeight:1.1, color: t.num ? "#f5f5f4" : "#57534e" }}>
                {t.num ? <CountUp to={t.num} decimals={t.decimals || 0} suffix={t.suffix || ""} duration={1.2} /> : "–"}
              </div>
              <div className="c" style={{ fontSize:11, letterSpacing:"0.14em", textTransform:"uppercase", color:"#a8a29e", marginTop:3 }}>{t.label}</div>
            </div>
          ))}
        </div>
        {firstTime && <p className="c" style={{ fontSize:13, color:"#948e89", margin:"8px 2px 0" }}>Finish a Spin or Draft run and your rank, best rung and averages start filling in here.</p>}

        </section>

        <Community />
        {/* spotlight */}
        <section data-reveal>
        <HubSectionTitle right={<a href="/characters" className="c" style={{ fontSize:13, color:"#fca5a5", textDecoration:"none", fontWeight:700 }}>All {CHARACTERS.length} fighters →</a>}>Fighter of the week</HubSectionTitle>
        <SpotlightCard spotlightColor={TIER_COLOR[spot.tier] || "#ffffff"} intensity={0.16}
          style={{ padding:16, borderRadius:18, "--spotlight-card-surface":"transparent", "--spotlight-card-border":"rgba(255,255,255,0.12)", "--spotlight-card-shadow":"none",
            background:"linear-gradient(160deg, rgba(255,255,255,0.06), rgba(255,255,255,0.015))", display:"flex", gap:14, alignItems:"flex-start" }}>
          <div className="a" style={{ flexShrink:0, width:64, height:84, borderRadius:12, display:"grid", placeItems:"center", fontSize:34, color:INK,
            background:`linear-gradient(160deg, ${TIER_COLOR[spot.tier] || "#a8a29e"}, ${TIER_COLOR[spot.tier] || "#a8a29e"}88)`, boxShadow:`0 8px 24px -10px ${TIER_COLOR[spot.tier] || "#a8a29e"}` }}>
            {spot.name[0]}
          </div>
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
              <TierBadge tier={spot.tier} />
              <span className="a" style={{ fontSize:24, color:"#f5f5f4", lineHeight:1.1 }}>{spot.name}</span>
              <span className="c" style={{ fontSize:15, color:"#a8a29e" }}>{spot.rating}</span>
            </div>
            <div className="c" style={{ fontSize:14, color:"#a8a29e", margin:"2px 0 8px" }}>
              {spot.series} · {spot.cost} credits{spotRole ? <> · best as <span style={{ color:spotRole.color, fontWeight:700 }}>{spotRole.name}</span></> : null}
            </div>
            <div style={{ display:"flex", gap:4, flexWrap:"wrap", marginBottom:8 }}>{spot.tags.slice(0, 6).map((t) => <Tag key={t} t={t} small />)}</div>
            <AbilityChip ability={spot.ability} small />
          </div>
        </SpotlightCard>

        </section>

        {/* roles */}
        <section data-reveal>
        <HubSectionTitle>The seven roles</HubSectionTitle>
        <div style={{ padding:16, borderRadius:14, border:"1px solid rgba(255,255,255,0.08)", background:"rgba(255,255,255,0.02)" }}>
          <div style={{ display:"flex", flexWrap:"wrap", gap:8 }}>
            {ROLES.map((r) => (
              <div key={r.id} style={{ display:"flex", alignItems:"center", gap:6, padding:"5px 10px", borderRadius:8, background:"rgba(0,0,0,0.35)", border:`1px solid ${r.color}55` }}>
                <span style={{ height:8, width:8, borderRadius:99, background:r.color }} />
                <span className="c" style={{ fontWeight:700, fontSize:14, color:"#e7e5e4" }}>{r.name}</span>
                <span className="c" style={{ fontSize:12, color:"#a8a29e" }}>· {r.blurb}</span>
              </div>
            ))}
          </div>
          <p className="c" style={{ fontSize:13, color:"#948e89", margin:"10px 0 0" }}>
            Fit a character's tags to its role for a bonus. A misfit earns no bonus, but never loses points.
          </p>
        </div>

        </section>

        <HomeAbout />

        {/* guides */}
        <section data-reveal>
        <HubSectionTitle>Guides &amp; strategy</HubSectionTitle>
        <nav aria-label="Guides and site info" style={{ padding:16, borderRadius:14, border:"1px solid rgba(255,255,255,0.08)", background:"rgba(255,255,255,0.02)" }}>
          <div style={{ display:"flex", flexWrap:"wrap", gap:"6px 16px" }}>
            {[["/guides/how-to-play","How to play"],["/guides/scoring","How scoring works"],["/guides/counters","Counters"],["/guides/ladder","Ladder guide"],["/guides/budget-strategy","Budget strategy"],["/guides/tier-list","Tier list"],["/guides/synergy","Synergy pairs"],["/guides/auction-strategy","Auction strategy"],["/guides/first-run","Your first run"],["/guides/common-mistakes","Common mistakes"],["/guides/daily-strategy","Daily strategy"],["/guides/design-notes","Design notes"],["/characters","Character database"]].map(([href, label]) => (
              <a key={href} href={href} className="c" style={{ color:"#e7e5e4", fontSize:15, fontWeight:600, textDecoration:"underline", textUnderlineOffset:3 }}>{label}</a>
            ))}
          </div>
          <div style={{ display:"flex", flexWrap:"wrap", gap:"6px 16px", marginTop:12 }}>
            {[["/updates","Updates"],["/about","About"],["/privacy","Privacy"],["/contact","Contact"]].map(([href, label]) => (
              <a key={href} href={href} className="c" style={{ color:"#a8a29e", fontSize:13 }}>{label}</a>
            ))}
          </div>
        </nav>
        </section>
      </div>

      {/* bottom tab bar */}
      <div style={{ position:"fixed", left:0, right:0, bottom:0, zIndex:40, background:"rgba(11,12,16,0.94)", backdropFilter:"blur(8px)", WebkitBackdropFilter:"blur(8px)", borderTop:"1px solid rgba(255,255,255,0.10)" }}>
        <div style={{ maxWidth:1024, margin:"0 auto", display:"flex", padding:"4px 12px calc(4px + env(safe-area-inset-bottom, 0px))" }}>
          {[["play","Play","#",true],["roster","Roster","/characters"],["guides","Guides","/guides"],["about","About","/about"]].map(([icon, label, href, active]) => (
            <a key={label} href={href} className="hubTab c"
              onClick={active ? (e) => { e.preventDefault(); smoothScrollToTop(); } : undefined}
              style={{ color: active ? RED : "#a8a29e", background: active ? "rgba(255,45,53,0.10)" : "transparent" }}>
              <HubIcon name={icon} />
              <span style={{ fontSize:12, fontWeight:700, letterSpacing:"0.06em" }}>{label}</span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── HOME: ABOUT THE GAME ───────────────────────────────────────────────────
// Plain, readable text under the play cards: what the game is, how a run goes,
// how a score is built, the other modes and what changed lately. Every number
// is read from the game data above, so this can't drift when the roster,
// counters or ladder change.
const plainText = (html) => String(html).replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&gt;/g, ">").replace(/&lt;/g, "<");
function HomeAbout() {
  const seriesCount = new Set(CHARACTERS.map((c) => c.series)).size;
  const boosts = LADDER.map((r) => r.boost);
  const ctrMin = Math.min(...Object.values(COUNTER_TIERS).map((t) => t.one));
  const ctrMax = counterReward({ tier: "strong" }, 99);
  const sample = COUNTERS[0];
  const h2 = { fontSize:24, lineHeight:1.15, color:"#f5f5f4", margin:"0 0 8px", fontWeight:400 };
  const p = { fontSize:16, lineHeight:1.6, color:"#d6d3d1", margin:"0 0 12px" };
  const li = { marginBottom:8 };
  const list = { ...p, paddingLeft:22 };
  const b = { color:"#f5f5f4" };
  const link = { color:"#fca5a5", fontWeight:600, textUnderlineOffset:3 };
  const block = { padding:"18px 18px 8px", borderRadius:14, border:"1px solid rgba(255,255,255,0.08)", background:"rgba(255,255,255,0.02)", marginTop:14 };
  return (
    <div style={{ marginTop:26 }}>
      <section data-reveal style={{ ...block, marginTop:0 }}>
        <h2 className="a" style={h2}>What is animeVS?</h2>
        <p style={p}>
          animeVS is a free team-drafting strategy game that runs in your browser. You build a squad of {ROLES.length} fighters
          from a roster of {CHARACTERS.length} characters across {seriesCount} anime series, give each one a role, and send the
          team up a {LADDER.length}-rung ladder of rival squads. There is no account to create and nothing to install.
        </p>
        <p style={p}>
          Battles are decided by the numbers, not by dice. The same team against the same rung always produces the same score,
          so when a run ends you can see exactly which rung stopped you and build differently next time.
        </p>
      </section>

      <section data-reveal style={block}>
        <h2 className="a" style={h2}>How a run works</h2>
        <ol style={list}>
          <li style={li}><b style={b}>Pick Spin or Draft.</b> In Spin the reel hands you one fighter at a time, with {MAX_REROLLS_SPIN} discard for the whole run. In Draft every spin shows {DRAW_SIZE} fighters and you buy one, with {BUDGET} credits to cover all {PICKS} picks and {MAX_REROLLS_DRAFT} rerolls.</li>
          <li style={li}><b style={b}>Place each fighter in a role.</b> The roles are {ROLES.map((r) => r.name).join(", ")}. Once a role is filled it stays filled, so where you put an early pick shapes the rest of the team.</li>
          <li style={li}><b style={b}>Lock in and climb.</b> Your team fights rung 1, then rung 2, and keeps going until a rival squad outscores it. Matching a rung's score is enough to clear it.</li>
          <li style={li}><b style={b}>Keep your record.</b> Your best rung, XP and rank are saved on this device, and any result can be shared as a link.</li>
        </ol>
      </section>

      <section data-reveal style={block}>
        <h2 className="a" style={h2}>How a team is scored</h2>
        <p style={p}>A team's score starts with the ratings of its {PICKS} fighters. Five factors affect the final score.</p>
        <ul style={list}>
          <li style={li}><b style={b}>Role fit.</b> Each role looks for certain tags. Two or more matching tags is a perfect fit (+15), one is a good fit (+5) and none is a misfit (+0). A fighter's signature role always counts as a perfect fit and adds a further +10.</li>
          <li style={li}><b style={b}>Counters.</b> There are {COUNTERS.length} tag match-ups, such as {sample.win} beating {sample.lose}. If your team carries more of the winning tag than the rival carries of the losing one, that match-up pays {ctrMin} to {ctrMax} points.</li>
          <li style={li}><b style={b}>Synergy.</b> {DUOS.length} pairs from the source material (family, mentors and students, sworn rivals) pay +{DUO_BONUS} each when both fighters are on your squad.</li>
          <li style={li}><b style={b}>Combos.</b> Stack enough fighters who share a tag, such as {COMBOS.find((k) => k.tag === "element").need} element fighters for {COMBOS.find((k) => k.tag === "element").name}, and the team earns +{COMBO_BASE} to +{COMBO_MAX}.</li>
          <li style={li}><b style={b}>Abilities.</b> Every fighter has one. Some reward who else is on your team (a crewmate from the same series, or being the only one with a tag), some hunt a tag on the rival squad, some lift the roles next to them, and some cancel the rival's strongest counter.</li>
        </ul>
        <p style={p}>
          The ladder gets harder as you climb: each rung scales the rival squad's strength, from ×{Math.min(...boosts)} on
          rung 1 to ×{Math.max(...boosts).toFixed(2)} at the top. The <a style={link} href="/guides/scoring">scoring guide</a> walks
          through a full example, and the <a style={link} href="/guides/ladder">ladder guide</a> covers every rival squad.
        </p>
      </section>

      <section data-reveal style={block}>
        <h2 className="a" style={h2}>Other ways to play</h2>
        <ul style={list}>
          <li style={li}><b style={b}>Versus: Blind Draft.</b> You and a friend join a live room and each spin a team in secret. Both teams are revealed together once you have both locked in, and the higher score wins.</li>
          <li style={li}><b style={b}>Versus: Auction.</b> Fighters come up one at a time and you both bid from a ${AUCTION_BUDGET} purse against a clock. A fighter you win is gone from your rival's reach, and $1 is always held back for each empty slot so nobody is left short of a full team.</li>
          <li style={li}><b style={b}>Daily puzzle.</b> One mystery fighter a day, the same for everyone. You get {DAILY_GUESSES} guesses, and each guess shows which clues match: anime, debut year, species, hair, affiliation and gender.</li>
        </ul>
      </section>

      <section data-reveal style={block}>
        <h2 className="a" style={h2}>What's new</h2>
        <ul style={{ ...list, listStyle:"none", paddingLeft:0 }}>
          {UPDATES.slice(0, 3).map(([date, title, items]) => (
            <li key={date + title} style={{ marginBottom:12 }}>
              <div><b style={b}>{title}</b> <span style={{ color:"#948e89", fontSize:14 }}>· {date}</span></div>
              <div style={{ color:"#a8a29e", fontSize:15, lineHeight:1.5 }}>{plainText(items[0])}</div>
            </li>
          ))}
        </ul>
        <p style={p}><a style={link} href="/updates">See every update →</a></p>
      </section>
    </div>
  );
}

// ─── shared bits ────────────────────────────────────────────────────────────
function Tag({ t, small }) {
  const s = TAG_STYLE[t] || { bg:"#292524", fg:"#d6d3d1", bd:"#57534e" };
  return <span className="c" style={{ fontSize: small?10:11, fontWeight:700, letterSpacing:"0.08em", textTransform:"uppercase",
    padding: small?"1px 6px":"2px 8px", borderRadius:999, background:s.bg, color:s.fg, border:`1px solid ${s.bd}66` }}>{t}</span>;
}
function SideTitle({ children }) {
  return <div className="c" style={{ textTransform:"uppercase", letterSpacing:"0.25em", fontSize:12, fontWeight:700, color:RED, borderBottom:"1px solid rgba(255,255,255,0.12)", paddingBottom:6 }}>{children}</div>;
}
// `on` is only passed on the build board: true = switched on right now, false = its
// condition is not met yet, null/undefined = no live state to show.
function AbilityChip({ ability, small, on }) {
  if (!ability) return null;
  const lit = on === true, dim = on === false;
  return (
    <div className="abilityDetails" title={lit ? "Active" : dim ? "Not active yet" : undefined} style={{ display:"inline-flex", alignItems:"center", gap:6, padding: small?"2px 8px":"4px 10px", borderRadius:8,
      background: lit ? "rgba(168,85,247,0.26)" : "rgba(168,85,247,0.12)", border: lit ? "1px solid rgba(216,180,254,0.9)" : dim ? "1px dashed rgba(168,85,247,0.4)" : "1px solid rgba(168,85,247,0.4)",
      boxShadow: lit ? "0 0 12px -2px rgba(168,85,247,0.8)" : "none", opacity: dim ? 0.72 : 1, maxWidth:"100%" }}>
      {lit && <span className="c" style={{ fontSize:10, fontWeight:800, color:"#e9d5ff", letterSpacing:"0.08em" }}>ON</span>}
      <span style={{ fontSize: small?11:12, filter:"grayscale(.2)" }}>✦</span>
      <span className="c" style={{ fontWeight:700, fontSize: small?12:13, color:"#d8b4fe" }}>{ability.name}</span>
      <span className="c" style={{ fontSize: small?10:11, color:"#a8a29e" }}>· {abilityText(ability)}</span>
    </div>
  );
}
function SignatureHint({ character }) {
  if (!character || !character.role) return null;
  const role = roleById(character.role);
  if (!role) return null;
  return (
    <div className="c" style={{ marginTop:8, fontSize:12, color:"#a8a29e" }}>
      Best as <span style={{ color:role.color, fontWeight:700 }}>{role.name}</span> · signature role bonus
    </div>
  );
}

// role slot chip used by both modes
function RoleSlot({ role, member, active, onClick, disabled, live=null, preview=null }) {
  const fit = member ? displayFit(member.character, role.id) : null;
  const fitColor = fit ? (fit.tone==="great"?"#22c55e":fit.tone==="good"?"#eab308":"#ef4444") : "#57534e";
  const seat = member ? seatRating(member.character, role.id) : 0;
  const seatExtra = member ? seat - member.character.rating - fit.bonus : 0;
  return (
    <button onClick={onClick} disabled={disabled}
      className={active ? "" : "hov"}
      style={{ textAlign:"left", padding:12, borderRadius:12, width:"100%", cursor: disabled?"default":"pointer", color:"#e7e5e4",
        border: active ? `2px solid ${role.color}` : member ? "1px solid rgba(255,255,255,0.14)" : "1px dashed rgba(255,255,255,0.18)",
        background: active ? `${role.color}18` : member ? "rgba(255,255,255,0.04)" : "rgba(255,255,255,0.015)",
        boxShadow: active ? `0 0 0 3px ${role.color}22` : "none",
        animation: active ? "rolePulse 1.25s ease-in-out infinite" : "none" }}>
      <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom: member?8:0 }}>
        <span style={{ height:10, width:10, borderRadius:99, background:role.color }} />
        <span className="c" style={{ fontWeight:700, fontSize:15, color:"#f5f5f4" }}>{role.name}</span>
        <span className="c" style={{ fontSize:12, color:"#a8a29e" }}>· {role.blurb}</span>
      </div>
      {member ? (
        <div key={member.character.id} className="slotReveal">
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
            <span style={{ display:"flex", alignItems:"center", gap:6 }}>
              <TierBadge tier={member.character.tier} small />
              <span className="c" style={{ fontWeight:700, fontSize:16, color:"#f5f5f4" }}>{member.character.name}</span>
            </span>
            <span className="a" style={{ fontSize:22, color:fitColor }}><small className="c">Rating </small>{seat}</span>
          </div>
          <div style={{ marginTop:2, marginBottom:4 }}>
            <div className="c" style={{ fontSize:11, fontWeight:700, color:fitColor, textTransform:"uppercase", letterSpacing:"0.05em", marginBottom:2 }}>{fit.label}</div>
            <div className="c" style={{ fontSize:11, color:"#948e89", marginBottom:4 }}>
              {member.character.rating} base{fit.bonus>0 && ` + ${fit.bonus} fit`}{seatExtra>0 && ` + ${seatExtra} ability`} = {seat}
              {live && live.bonus > 0 && <b style={{ color:"#d8b4fe" }}> · +{live.bonus} from team</b>}
            </div>
            <div className="slotTags" style={{ display:"flex", gap:4, flexWrap:"wrap" }}>{member.character.tags.map((t)=><Tag key={t} t={t} small />)}</div>
          </div>
          <AbilityChip ability={member.character.ability} small on={live ? live.on : undefined} />
        </div>
      ) : preview ? (
        <div style={{ marginTop:6 }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"baseline", gap:8 }}>
            <span className="c" style={{ fontSize:11, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.05em", color: preview.tone==="great"?"#22c55e":preview.tone==="good"?"#eab308":"#ef4444" }}>{preview.label}</span>
            <span className="a" style={{ fontSize:20, color: preview.best ? "#4ade80" : "#e7e5e4" }}><small className="c">Team </small>+{preview.gain}</span>
          </div>
          {preview.unlocks.length > 0 && <div className="c" style={{ fontSize:11, color:"#fbbf24", fontWeight:700, marginTop:2 }}>Switches on {preview.unlocks.join(", ")}</div>}
          {preview.best && <div className="c" style={{ fontSize:10, color:"#4ade80", textTransform:"uppercase", letterSpacing:"0.12em", marginTop:2 }}>Best seat</div>}
        </div>
      ) : (
        <div className="c" style={{ fontSize:12, color:"#8c8681", textTransform:"uppercase", letterSpacing:"0.15em", marginTop:4 }}>
          {active ? "Placing here…" : "Empty"}
        </div>
      )}
    </button>
  );
}

// The result / climb screen shared by both modes. team = [{character, roleId}]
// Staged battle reveal: plays through each attempted rung with suspense, then
// hands off to the full results screen. Skippable.
function BattleSequence({ team, run, onDone }) {
  const { rungs, reached, champion } = run;
  const attempted = rungs.filter((r) => r.attempted);
  const [idx, setIdx] = useState(0);
  const [showVerdict, setShowVerdict] = useState(false);

  const cur = attempted[idx];

  React.useEffect(() => {
    if (!cur) { onDone(); return; }
    setShowVerdict(false);
    const t1 = setTimeout(() => setShowVerdict(true), 1100);   // "battle in progress" then reveal
    const t2 = setTimeout(() => {
      if (idx + 1 < attempted.length && cur.cleared) setIdx(idx + 1);
      else onDone();                                            // stop on final rung or a loss
    }, 2200);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [idx, cur]);

  if (!cur) return null;

  const myTotal = cur.me.total, oppTotal = cur.them.total;
  const total = myTotal + oppTotal;
  const myPct = Math.max(8, Math.min(92, (myTotal / total) * 100));
  const roleColor = "#a855f7";

  return (
    <div className="tIn" style={{ maxWidth:640, margin:"0 auto", textAlign:"center" }}>
      {/* progress dots */}
      <div style={{ display:"flex", gap:6, justifyContent:"center", marginBottom:24 }}>
        {rungs.map((r,i) => {
          const done = attempted.indexOf(r) > -1 && attempted.indexOf(r) < idx;
          const active = r === cur;
          const doneCleared = done && r.cleared;
          return <div key={r.rung} style={{ height:6, width: active?24:12, borderRadius:999, transition:"all .3s",
            background: active ? "#fbbf24" : doneCleared ? RED : done ? "#57534e" : "rgba(255,255,255,0.10)" }} />;
        })}
      </div>

      <div className="c" style={{ textTransform:"uppercase", letterSpacing:"0.3em", fontSize:13, color:"#fbbf24", marginBottom:4 }}>
        Rung {cur.rung} of {LADDER.length}
      </div>
      <div className="a" style={{ fontSize:34, color:"#f5f5f4", lineHeight:1.05, marginBottom:2, minHeight:36 }}>
        <Suspense fallback={cur.title}>
          <SplitText key={cur.rung} text={cur.title} tag="span" trigger="load" splitType="chars" effect="rise" delay={26} duration={0.8} textAlign="center" />
        </Suspense>
      </div>
      <div className="c" style={{ fontSize:14, color:"#a8a29e", marginBottom:24 }}>{cur.universe} · ⚡{cur.boost}</div>

      {/* the clash */}
      <div style={{ position:"relative", borderRadius:16, padding:"32px 20px", marginBottom:20, overflow:"hidden",
        border:"1px solid rgba(255,255,255,0.12)", background:"linear-gradient(160deg,#17181d,#0b0c10 70%)" }}>
        {!showVerdict ? (
          <div className="clash">
            <div className="a vsShake" style={{ fontSize:60, lineHeight:1, color:"#f5f5f4" }}>VS</div>
            <div className="c" style={{ marginTop:12, fontSize:16, color:"#a8a29e", letterSpacing:"0.15em", textTransform:"uppercase" }}>Battle in progress…</div>
            <div style={{ height:6, borderRadius:999, marginTop:16, overflow:"hidden", background:"rgba(255,255,255,0.06)" }}>
              <div className="sweepBar" style={{ height:"100%", width:"100%" }} />
            </div>
          </div>
        ) : (
          <div className="verdictPop">
            <div className="a" style={{ fontSize:44, lineHeight:1, color: cur.cleared ? "#4ade80" : "#f87171" }}>
              <Suspense fallback={cur.cleared ? "CLEARED" : "DEFEATED"}>
                <SplitText key={`${cur.rung}-${cur.cleared}`} text={cur.cleared ? "CLEARED" : "DEFEATED"} tag="span" trigger="load" splitType="chars" effect="pop" delay={34} duration={0.7} textAlign="center" color={cur.cleared ? "#4ade80" : "#f87171"} />
              </Suspense>
            </div>
            {/* score bar */}
            <div style={{ display:"flex", alignItems:"center", gap:10, marginTop:18 }}>
              <span className="a" style={{ fontSize:22, color:"#f5f5f4", minWidth:60, textAlign:"right" }}>{myTotal.toFixed(0)}</span>
              <div style={{ flex:1, height:14, borderRadius:999, overflow:"hidden", display:"flex", background:"#44403c" }}>
                <div style={{ width:myPct+"%", background: cur.cleared?RED:"#78716c", transition:"width .6s ease" }} />
                <div style={{ flex:1, background:"#3a3a3a" }} />
              </div>
              <span className="a" style={{ fontSize:22, color:"#a8a29e", minWidth:60, textAlign:"left" }}>{oppTotal.toFixed(0)}</span>
            </div>
            <div style={{ display:"flex", justifyContent:"space-between", marginTop:6 }}>
              <span className="c" style={{ fontSize:12, color:"#f5f5f4", textTransform:"uppercase", letterSpacing:"0.1em" }}>Your squad</span>
              <span className="c" style={{ fontSize:12, color:"#a8a29e", textTransform:"uppercase", letterSpacing:"0.1em" }}>{cur.title}</span>
            </div>
            {cur.me.edges.length > 0 && (
              <div className="c" style={{ fontSize:12, color:"#6ee7b7", marginTop:10 }}>+{cur.me.bonus} {cur.me.edges.join(", ")}</div>
            )}
            {cur.me.duos && cur.me.duos.length > 0 && (
              <div className="c" style={{ fontSize:12, color:"#fbbf24", marginTop:4 }}>+{cur.me.duoBonus} synergy · {cur.me.duos.join(", ")}</div>
            )}
            {cur.me.combos && cur.me.combos.length > 0 && (
              <div className="c" style={{ fontSize:12, color:"#fbbf24", marginTop:4 }}>+{cur.me.comboBonus} combos · {cur.me.combos.join(", ")}</div>
            )}
          </div>
        )}
      </div>

      <button onClick={onDone} className="c darkBtn"
        style={{ textTransform:"uppercase", letterSpacing:"0.2em", fontSize:13, fontWeight:700, padding:"10px 24px", borderRadius:10,
          border:"1px solid rgba(255,255,255,0.15)", background:"rgba(255,255,255,0.05)", color:"#a8a29e", cursor:"pointer" }}>
        Skip to results →
      </button>
    </div>
  );
}

// Landing view for a shared result link (?result=CODE). Read-only snapshot of
// someone else's climb, with a clear call to action to build your own team.
function SharedResultView({ setMode }) {
  const [decoded, setDecoded] = useState(null); // {team, reached} | null (loading) 
  const [error, setError] = useState("");

  React.useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const code = params.get("result");
      const res = decodeResult((code || "").trim());
      if (res.error) setError(res.error);
      else setDecoded(res);
    } catch (e) { setError("Could not read that result link."); }
  }, []);

  function playNow() {
    try { window.history.replaceState({}, "", window.location.pathname); } catch (e) {}
    setMode(null);
  }

  if (error) {
    return (
      <div className="tIn" style={{ maxWidth:480, margin:"60px auto", textAlign:"center" }}>
        <div className="a" style={{ fontSize:26, color:"#f5f5f4", marginBottom:8 }}>LINK UNREADABLE</div>
        <p className="c" style={{ color:"#a8a29e", marginBottom:20 }}>{error}</p>
        <button onClick={playNow} className="a redBtn" style={{ padding:"14px 28px", borderRadius:12, background:RED_FILL, color:"#fff", border:"none", cursor:"pointer", fontSize:17 }}>
          Play animeVS →
        </button>
      </div>
    );
  }
  if (!decoded) return null; // brief flash while decoding

  const { team, reached } = decoded;
  const champion = reached === LADDER.length;

  return (
    <div className="tIn" style={{ maxWidth:640, margin:"0 auto" }}>
      <div className="c" style={{ textAlign:"center", fontSize:13, color:"#a8a29e", marginBottom:16, textTransform:"uppercase", letterSpacing:"0.15em" }}>
        A friend's animeVS run · {decoded.version==='R2'?SEASON:'Legacy · difficulty unknown'}
      </div>
      <div className="slam" style={{ position:"relative", overflow:"hidden", borderRadius:16, padding:32, marginBottom:20,
        border: champion?`1px solid ${RED}`:"1px solid rgba(255,255,255,0.12)",
        background: champion?"linear-gradient(160deg,#2a1608,#0b0c10 60%)":"linear-gradient(160deg,#17181d,#0b0c10 60%)" }}>
        <div className="a" style={{ position:"absolute", right:-16, top:-24, fontSize:130, lineHeight:1, color:"rgba(255,255,255,0.035)", userSelect:"none" }}>VS</div>
        <div style={{ position:"relative" }}>
          <div className="c" style={{ textTransform:"uppercase", letterSpacing:"0.3em", fontSize:12, color:"#a8a29e", marginBottom:4 }}>animeVS</div>
          <div className="a" style={{ fontSize:52, lineHeight:1, marginBottom:8, color: champion?"#fbbf24":"#f5f5f4" }}>
            {champion?"CHAMPION":`RUNG ${reached}`}{!champion && <span style={{ color:"#948e89", fontSize:30 }}>/{LADDER.length}</span>}
          </div>
          <p className="c" style={{ color:"#a8a29e", marginBottom:20, fontSize:16 }}>
            {champion?"Toppled every dynasty. Flawless run.":reached===0?"Fell at the first gate.":`Climbed ${reached} before the wall.`}
          </p>
          <div style={{ display:"flex", gap:6, marginBottom:20 }}>
            {LADDER.map((r)=><div key={r.rung} style={{ height:8, flex:1, borderRadius:999, background: r.rung>reached?"rgba(255,255,255,0.09)":RED }} />)}
          </div>
          <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
            {team.map(m=>(
              <span key={m.roleId} className="c" style={{ fontSize:13, padding:"3px 9px", borderRadius:6, background:"rgba(0,0,0,0.45)", border:`1px solid ${roleById(m.roleId).color}55`, color:"#d6d3d1" }}>
                <span style={{ color:roleById(m.roleId).color, fontWeight:700 }}>{roleById(m.roleId).name}:</span> {m.character.name} {seatRating(m.character,m.roleId)}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div style={{ textAlign:"center", borderRadius:16, padding:"28px 20px", border:"1px solid rgba(255,45,53,0.3)", background:"rgba(255,45,53,0.06)" }}>
        <div className="a" style={{ fontSize:24, color:"#f5f5f4", marginBottom:6 }}>Think you can do better?</div>
        <p className="c" style={{ color:"#a8a29e", fontSize:14, marginBottom:18 }}>Draft your own 7-fighter squad and climb the same 10-rung gauntlet.</p>
        <button onClick={playNow} className="a redBtn" style={{ padding:"14px 32px", borderRadius:12, background:RED_FILL, color:"#fff", border:"none", cursor:"pointer", fontSize:18, boxShadow:"0 8px 30px -8px rgba(255,45,53,0.7)" }}>
          Build your own team →
        </button>
      </div>
    </div>
  );
}

// Practice runs stay local to the recap and never trigger XP or session reports.
function Debrief({team,run}) {
  const [trial,setTrial]=useState(team);
  const target=run.champion ? run.rungs.reduce((a,b)=>margin(a)<margin(b)?a:b) : run.rungs[run.reached];
  function margin(r){return Math.round(r.me.total)-Math.round(r.them.total)}
  const seats=team.slice().sort((a,b)=>seatRating(b.character,b.roleId)-seatRating(a.character,a.roleId));
  const fit=m=>m.character.name+" ("+seatRating(m.character,m.roleId)+")";
  const edge=target.them.edgeDetails[0];
  const ids=new Set(team.map(m=>m.character.id));
  const pair=DUOS.find(([a,b])=>ids.has(a)!==ids.has(b));
  const best=useMemo(()=>{
    let best=null;
    for(let i=0;i<team.length;i++)for(let j=i+1;j<team.length;j++){
      const swap=team.slice();
      swap[i]={...team[i],character:team[j].character};
      swap[j]={...team[j],character:team[i].character};
      const delta=margin(resolveRung(swap,target))-margin(target);
      if(delta>0 && (!best || delta>best.delta)) best={delta,swap,names:team[i].character.name+" and "+team[j].character.name};
    }
    return best;
  },[team,target]);
  const firstLoss=LADDER.find(r=>!resolveRung(trial,r).cleared);
  return <section className="career c">
    <b>{SEASON} · {run.champion?"Closest win":"Stopped at rung "+target.rung} · {target.title}</b>
    <p>{Math.round(target.me.total)} vs {Math.round(target.them.total)} · {run.champion?margin(target)+" points ahead":-margin(target)+" more points needed to pass"}</p>
    <p>Highest and lowest role-adjusted ratings: {fit(seats[0])} and {fit(seats.at(-1))}.</p>
    {edge && <p>Strongest rival counter: {edge.label} (+{edge.bonus}).</p>}
    {pair && <p>Pair to watch next time: {byId(pair[0]).name} + {byId(pair[1]).name} ({pair[2]}, +{DUO_BONUS}).</p>}
    <p>{best?"Swap "+best.names+" to improve your margin by "+best.delta+" on rung "+target.rung+".":"No single role swap improves your margin on this rung."}</p>
    <details>
      <summary>Try again with this team · practice</summary>
      <p>Swap roles to replay all ten matchups. Your official result and XP stay the same.</p>
      {best && <button className="careerBtn" onClick={()=>setTrial(best.swap)}>Try suggested swap</button>}
      {trial.map((m,i)=><label key={m.roleId} style={{display:"grid",gridTemplateColumns:"40% 60%",alignItems:"center"}}>
        {roleById(m.roleId).name}
        <select className="careerBtn" value={m.character.id} onChange={e=>{
          const other=trial.findIndex(t=>t.character.id===e.target.value);
          setTrial(trial.map((t,k)=>({...t,character:trial[k===i?other:k===other?i:k].character})));
        }}>{team.map(t=><option key={t.character.id} value={t.character.id}>{t.character.name}</option>)}</select>
      </label>)}
      <p aria-live="polite">Practice · {firstLoss?firstLoss.rung-1:10}/10 cleared · target margin {margin(resolveRung(trial,target))}</p>
      <button className="careerBtn" onClick={()=>setTrial(team)}>Restore original roles</button>
    </details>
  </section>
}

function ClimbResult({ team, onReplay, replayLabel }) {
  const run = useMemo(() => {
    let reached = 0;
    const rungs = LADDER.map((r) => {
      const res = resolveRung(team, r);
      const attempted = reached === r.rung - 1;
      if (attempted && res.cleared) reached = r.rung;
      return { ...r, ...res, attempted };
    });
    return { rungs, reached, champion: reached === LADDER.length };
  }, [team]);
  const { rungs, reached, champion } = run;
  const [phase, setPhase] = useState("battle"); // battle | results
  const recorded=React.useRef(false);
  const kind=replayLabel==="NEW SPIN"?"spin":"draft";
  React.useEffect(() => {
    if(recorded.current)return;
    recorded.current=true;
    recordRun({reached,champion,kind,pairs:activeDuos(team).length});
  }, [run]);
  const [copied, setCopied] = useState(false);
  const resRef = React.useRef(null);

  // Results entrance. This hook sits above the early return below so the hook order
  // never changes between the battle and results phases.
  useGSAP(() => {
    if (phase !== "results" || !resRef.current || prefersReducedMotion()) return;
    const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
    tl.from(".res-pip", { scaleY: 0, transformOrigin: "50% 100%", duration: 0.4, stagger: 0.05 }, 0.15)
      .from(".res-chip", { opacity: 0, y: 10, duration: 0.35, stagger: 0.04, clearProps: "opacity,transform" }, 0.3)
      .from(".res-actions", { opacity: 0, y: 14, duration: 0.45, clearProps: "opacity,transform" }, 0.5)
      .from(".res-row", { opacity: 0, y: 22, duration: 0.5, stagger: 0.06, clearProps: "opacity,transform" }, 0.6);
  }, { scope: resRef, dependencies: [phase] });

  if (phase === "battle") {
    return <BattleSequence team={team} run={run} onDone={() => setPhase("results")} />;
  }

  function shareLink(){
    const code = encodeResult(team, reached);
    if (!code) return;
    let url = code;
    try { url = `${window.location.origin}/?result=${code}`; } catch (e) {}
    copyText(url).then((ok) => { if (ok) { setCopied(true); setTimeout(()=>setCopied(false),1800); } else window.prompt("Copy this link to share your result:", url); });
  }

  return (
    <div ref={resRef} style={{ maxWidth:640, margin:"0 auto" }}>
      {loadProfile().runs >= 3 && <SupportPopup variant="run" />}
      <div className="slam" style={{ position:"relative", overflow:"hidden", borderRadius:16, padding:32, marginBottom:20,
        border: champion?`1px solid ${RED}`:"1px solid rgba(255,255,255,0.12)",
        background: champion?"linear-gradient(160deg,#2a1608,#0b0c10 60%)":"linear-gradient(160deg,#17181d,#0b0c10 60%)" }}>
        <div className="a" style={{ position:"absolute", right:-16, top:-24, fontSize:130, lineHeight:1, color:"rgba(255,255,255,0.035)", userSelect:"none" }}>VS</div>
        <div style={{ position:"relative" }}>
          <div className="c" style={{ textTransform:"uppercase", letterSpacing:"0.3em", fontSize:12, color:"#a8a29e", marginBottom:4 }}>animeVS</div>
          <div className="a" style={{ fontSize:52, lineHeight:1, marginBottom:8, color: champion?"#fbbf24":"#f5f5f4" }}>
            {champion?"CHAMPION":<>RUNG <CountUp to={reached} duration={0.9} delay={0.2} /></>}{!champion && <span style={{ color:"#948e89", fontSize:30 }}>/{LADDER.length}</span>}
          </div>
          <p className="c" style={{ color:"#a8a29e", marginBottom:20, fontSize:16 }}>
            {champion?"Toppled every dynasty. Flawless run.":reached===0?"Fell at the first gate.":`Climbed ${reached} before the wall.`}
          </p>
          <div style={{ display:"flex", gap:6, marginBottom:20 }}>
            {rungs.map(r=><div key={r.rung} className="res-pip" style={{ height:8, flex:1, borderRadius:999, background:!r.attempted?"rgba(255,255,255,0.09)":r.cleared?RED:"#44403c" }} />)}
          </div>
          <div style={{ display:"flex", flexWrap:"wrap", gap:6 }}>
            {team.map(m=>(
              <span key={m.roleId} className="c res-chip" style={{ fontSize:13, padding:"3px 9px", borderRadius:6, background:"rgba(0,0,0,0.45)", border:`1px solid ${roleById(m.roleId).color}55`, color:"#d6d3d1" }}>
                <span style={{ color:roleById(m.roleId).color, fontWeight:700 }}>{roleById(m.roleId).name}:</span> {m.character.name} {seatRating(m.character,m.roleId)}
              </span>
            ))}
          </div>
        </div>
      </div>
      <Debrief team={team} run={run}/>
      <ResultCard team={team} reached={reached} mode={kind.toUpperCase()} role={roleById}/>
      <nav aria-label="Advice for your next run" className="c" style={{display:"flex",flexWrap:"wrap",gap:14,marginBottom:18,fontSize:16}}>
        <a style={{color:"#fca5a5"}} href={"/guides/ladder#rung-"+Math.min(reached+1,LADDER.length)}>{champion?"Review the final squad":"Scout "+LADDER[reached]?.title}</a>
        <a style={{color:"#fca5a5"}} href={replayLabel==="NEW DRAFT"?"/insights/draft-strategy":"/guides/synergy"}>{replayLabel==="NEW DRAFT"?"Compare three draft strategies":"Find synergy pairs"}</a>
        <a style={{color:"#fca5a5"}} href="/guides/counters">Check counters</a>
      </nav>
      <div className="res-actions" style={{ display:"flex", gap:12, marginBottom:24 }}>
        <button onClick={shareLink} className="c darkBtn" style={{ flex:1, textTransform:"uppercase", letterSpacing:"0.15em", fontSize:14, fontWeight:700, padding:12, borderRadius:10, border:"1px solid rgba(255,255,255,0.15)", background:"rgba(255,255,255,0.05)", color:"#e7e5e4", cursor:"pointer" }}>
          {copied?"✓ Link copied!":"Share result"}
        </button>
        <button onClick={onReplay} className="a redBtn" style={{ flex:1, fontSize:18, letterSpacing:"0.03em", padding:12, borderRadius:10, background:RED_FILL, color:"#fff", border:"none", cursor:"pointer" }}>
          {replayLabel}
        </button>
      </div>
      <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
        {[...rungs].reverse().map((r)=>(
          <div key={r.rung} className="res-row" style={{ borderRadius:10, padding:16, border:"1px solid rgba(255,255,255,0.10)",
            borderLeft:!r.attempted?"1px solid rgba(255,255,255,0.10)":r.cleared?`3px solid ${RED}`:"3px solid #57534e",
            background:"rgba(255,255,255,0.02)", opacity:r.attempted?1:0.45 }}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom: r.attempted?8:0 }}>
              <span className="c" style={{ fontWeight:700, color:"#f5f5f4", fontSize:15 }}>
                <span className="a" style={{ color:RED, marginRight:8 }}>R{r.rung}</span>{r.title}
                <span style={{ color:"#a8a29e", fontWeight:400, fontSize:13, marginLeft:6 }}>· {r.universe}</span>
              </span>
              <span className="c" style={{ textTransform:"uppercase", fontSize:12, letterSpacing:"0.15em", color:!r.attempted?"#57534e":r.cleared?RED:"#a8a29e" }}>
                {!r.attempted?"Locked":r.cleared?"Cleared":"Fell"}
              </span>
            </div>
            {r.attempted && (
              <>
              <div style={{ display:"grid", gridTemplateColumns:"1fr auto 1fr", alignItems:"center", gap:12 }}>
                <div>
                  <div className="c" style={{ fontSize:10, textTransform:"uppercase", letterSpacing:"0.15em", color:"#a8a29e" }}>You</div>
                  <div className="a" style={{ fontSize:24, color:"#f5f5f4" }}>{r.me.total.toFixed(0)}</div>
                  {Math.round(r.me.base - teamSeatTotal(team)) !== 0 && <div style={{ fontSize:10, color:"#c4b5fd", lineHeight:1.3 }}>{r.me.base > teamSeatTotal(team) ? "+" : ""}{Math.round(r.me.base - teamSeatTotal(team))} abilities{r.me.abilityNotes.length ? ` (${r.me.abilityNotes.join(", ")})` : ""}</div>}
                  {r.me.sealed && <div>Suppressed: {r.me.sealed}</div>}
                  {r.me.immunityUsed && <div>Blocked: {r.me.immunityUsed.label}</div>}
                  {r.me.edges.length>0 && <div style={{ fontSize:10, color:"#6ee7b7", lineHeight:1.3 }}>+{r.me.bonus} {r.me.edges.join(", ")}</div>}
                  {r.me.combos && r.me.combos.length>0 && <div style={{ fontSize:10, color:"#fbbf24", lineHeight:1.3 }}>+{r.me.comboBonus} {r.me.combos.join(", ")} combo{r.me.combos.length>1?"s":""}</div>}
                  {r.me.duos && r.me.duos.length>0 && <div style={{ fontSize:10, color:"#fbbf24", lineHeight:1.3 }}>+{r.me.duoBonus} {r.me.duos.join(", ")}</div>}
                </div>
                <div className="a" style={{ color:"#8c8681" }}>VS</div>
                <div style={{ textAlign:"right" }}>
                  <div className="c" style={{ fontSize:10, textTransform:"uppercase", letterSpacing:"0.15em", color:"#a8a29e" }}>{r.title}</div>
                  <div className="a" style={{ fontSize:24, color:"#d6d3d1" }}>{r.them.total.toFixed(0)}</div>
                  {r.them.sealed && <div>Suppressed: {r.them.sealed}</div>}
                  {r.them.immunityUsed && <div>Blocked: {r.them.immunityUsed.label}</div>}
                  {r.them.edges.length>0 && <div style={{ fontSize:10, color:"#fda4af", lineHeight:1.3 }}>+{r.them.bonus} {r.them.edges.join(", ")}</div>}
                </div>
              </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── SHARED SPIN STAGE ───────────────────────────────────────────────────────
// Reusable spinner + role-field. Both modes render this; they differ only in
// what `renderReel` shows (1 char vs 5 options) and how a character is chosen.
// Live synergy readout on the build board. Shows duos already locked in, and —
// crucially for Spin, where only ~5% of squads stumble into a pair by luck —
// flags when the fighter currently in hand would complete one.
function SynergyStrip({ team, activeChar }) {
  const placed = ROLES.map((r) => team[r.id]).filter(Boolean);
  const active = activeDuos(placed);
  const potential = potentialDuos(activeChar, placed);
  // Combos: the ones paying now, and the ones the team is one fighter short of.
  const progress = comboProgress(placed);
  const combosOn = progress.filter((k) => k.on);
  const combosNear = progress.filter((k) => !k.on && k.count >= 1 && k.need - k.count === 1);
  const comboPts = combosOn.reduce((n, k) => n + k.bonus, 0);
  if (active.length === 0 && potential.length === 0 && combosOn.length === 0 && combosNear.length === 0) return null;
  const AMBER = "#fbbf24";
  const lit = active.length > 0 || combosOn.length > 0;
  return (
    <div style={{ marginTop:14, padding:"10px 12px", borderRadius:12,
      border:`1px solid ${lit ? "rgba(251,191,36,0.35)" : "rgba(255,255,255,0.12)"}`,
      background: lit ? "rgba(251,191,36,0.07)" : "rgba(255,255,255,0.03)" }}>
      <div style={{ display:"flex", alignItems:"baseline", justifyContent:"space-between", gap:8 }}>
        <span className="c" style={{ fontSize:11, textTransform:"uppercase", letterSpacing:"0.15em", color: lit ? AMBER : "#a8a29e", fontWeight:700 }}>
          Duos &amp; Combos
        </span>
        {lit && (
          <span className="a" style={{ fontSize:16, color:AMBER }}>+{active.length * DUO_BONUS + comboPts}</span>
        )}
      </div>

      {active.length > 0 && (
        <div style={{ display:"flex", flexWrap:"wrap", gap:5, marginTop:8 }}>
          {active.map((d, i) => (
            <span key={i} className="c" style={{ fontSize:11, fontWeight:700, padding:"3px 8px", borderRadius:999,
              background:"rgba(251,191,36,0.16)", color:AMBER, border:"1px solid rgba(251,191,36,0.3)" }}>
              {byId(d.a).name} + {byId(d.b).name} · {d.label} +{d.bonus}
            </span>
          ))}
        </div>
      )}

      {potential.length > 0 && (
        <div style={{ marginTop: active.length ? 8 : 6 }}>
          {potential.map((p, i) => (
            <div key={i} className="c" style={{ fontSize:11, color:"#d6d3d1", lineHeight:1.5 }}>
              Slot <b style={{ color:"#f5f5f4" }}>{activeChar.name}</b> to pair with{" "}
              <b style={{ color:"#f5f5f4" }}>{p.partner.name}</b> — {p.label}{" "}
              <span style={{ color:AMBER, fontWeight:700 }}>+{DUO_BONUS}</span>
            </div>
          ))}
        </div>
      )}

      {(combosOn.length > 0 || combosNear.length > 0) && (
        <div style={{ display:"flex", flexWrap:"wrap", gap:5, marginTop:8 }}>
          {combosOn.map((k) => (
            <span key={k.tag} className="c" style={{ fontSize:11, fontWeight:700, padding:"3px 8px", borderRadius:999,
              background:"rgba(251,191,36,0.16)", color:AMBER, border:"1px solid rgba(251,191,36,0.3)" }}>
              {k.name} · {k.count} {k.tag} +{k.bonus}
            </span>
          ))}
          {combosNear.map((k) => (
            <span key={k.tag} className="c" style={{ fontSize:11, fontWeight:700, padding:"3px 8px", borderRadius:999,
              background:"rgba(255,255,255,0.05)", color:"#d6d3d1", border:"1px dashed rgba(255,255,255,0.28)" }}>
              {k.name} · {k.count}/{k.need} {k.tag}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function SpinStage({
  title, subtitle, team, activeChar, onPlace, allFilled, onClimb,
  reelArea, belowReel, filledCount, footNote, onHelp, lockedIn=false,
  accent=RED, hud=null, quickPlace=true,
}) {
  const openRoles = ROLES.filter((r) => !team[r.id]);
  // Live preview: what the fighter in hand would add in each open seat, and what every
  // seated fighter is getting from the team right now.
  const previews = {};
  if (activeChar && !allFilled) {
    for (const r of openRoles) previews[r.id] = { ...placementPreview(team, activeChar, r.id), ...displayFit(activeChar, r.id) };
    const top = Math.max(...openRoles.map((r) => previews[r.id].gain));
    if (openRoles.length > 1) for (const r of openRoles) previews[r.id].best = previews[r.id].gain === top && openRoles.some((o) => previews[o.id].gain < top);
  }
  const live = teamBonusByRole(team);
  return (
    <div className="tIn">
      <div style={{ display:"grid", gridTemplateColumns:"minmax(0,1fr)", gap:20 }} className="spinGrid">
        <style>{`@media(min-width:820px){.spinGrid{grid-template-columns:320px minmax(0,1fr)!important}.quickPlace{display:none!important}}`}</style>

        {/* left: spinner column */}
        <div style={{ minWidth:0 }}>
          <div style={{ marginBottom:14, padding:"12px 14px 12px", borderRadius:16, border:`1px solid ${accent}44`,
            background:`linear-gradient(150deg, ${accent}22, rgba(255,255,255,0.02) 72%)` }}>
            <div style={{ display:"flex", alignItems:"flex-start", justifyContent:"space-between", gap:10 }}>
              <div style={{ minWidth:0 }}>
                <div className="a" style={{ fontSize:22, lineHeight:1.1, color:"#f5f5f4", overflowWrap:"anywhere" }}>{title}</div>
                {subtitle && <div className="c" style={{ fontSize:13, color:"#a8a29e", marginTop:3 }}>{subtitle}</div>}
              </div>
              {onHelp && <HowToPlayButton onClick={onHelp} />}
            </div>
            <div style={{ display:"flex", gap:5, marginTop:12 }} role="img" aria-label={`${filledCount} of ${ROLES.length} roles filled`}>
              {ROLES.map((r) => (
                <div key={r.id} title={r.name} style={{ flex:1, height:7, borderRadius:99, transition:"background .25s",
                  background: team[r.id] ? r.color : "rgba(255,255,255,0.10)" }} />
              ))}
            </div>
            <div className="c" style={{ display:"flex", justifyContent:"space-between", marginTop:6, fontSize:12, color:"#948e89", letterSpacing:"0.06em", textTransform:"uppercase" }}>
              <span>{filledCount}/{ROLES.length} roles</span>
              {filledCount < ROLES.length && <span>{ROLES.length - filledCount} to go</span>}
            </div>
            {hud}
          </div>
          {reelArea}
          {belowReel}
          {quickPlace && activeChar && !allFilled && openRoles.length > 0 && (
            <div className="quickPlace" style={{ marginTop:12, padding:12, borderRadius:14, border:`1px solid ${accent}66`, background:`${accent}14` }}>
              <div className="c" style={{ fontSize:12, letterSpacing:"0.16em", textTransform:"uppercase", color:"#e7e5e4", fontWeight:700, marginBottom:8 }}>
                Place {activeChar.name} in
              </div>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8 }}>
                {openRoles.map((r) => {
                  const f = displayFit(activeChar, r.id);
                  const fc = f.tone==="great" ? "#22c55e" : f.tone==="good" ? "#eab308" : "#ef4444";
                  const pv = previews[r.id];
                  return (
                    <button key={r.id} onClick={() => onPlace(r.id)} className="c hov"
                      style={{ textAlign:"left", padding:"9px 10px", borderRadius:10, cursor:"pointer", color:"#e7e5e4", minWidth:0,
                        border:`1px solid ${r.color}66`, background:"rgba(0,0,0,0.32)" }}>
                      <span style={{ display:"flex", alignItems:"center", gap:6 }}>
                        <span style={{ height:8, width:8, borderRadius:99, background:r.color, flexShrink:0 }} />
                        <span style={{ fontWeight:700, fontSize:15, color:"#f5f5f4", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap", flex:1, minWidth:0 }}>{r.name}</span>
                        {pv && <span className="a" style={{ fontSize:16, color: pv.best ? "#4ade80" : "#e7e5e4", flexShrink:0 }}>Team +{pv.gain}</span>}
                      </span>
                      <span style={{ display:"block", fontSize:11, fontWeight:700, color:fc, textTransform:"uppercase", letterSpacing:"0.05em", marginTop:3 }}>
                        {f.label}{activeChar.role === r.id && !/signature/i.test(f.label) ? " · ★" : ""}
                      </span>
                      {pv && pv.unlocks.length > 0 && <span style={{ display:"block", fontSize:10, fontWeight:700, color:"#fbbf24", marginTop:2 }}>+ {pv.unlocks.join(", ")}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="c" style={{ marginTop:12, fontSize:12, color:"#948e89", textAlign:"center" }}>{footNote}</div>
        </div>

        {/* right: the seven role slots */}
        <div style={{ minWidth:0 }}>
          <SideTitle>Your Formation</SideTitle>
          <div style={{ display:"grid", gridTemplateColumns:"minmax(0,1fr)", gap:10, marginTop:10 }} className="roleGrid">
            <style>{`@media(min-width:520px){.roleGrid{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important}}`}</style>
            {ROLES.map((role, i) => {
              const member = team[role.id];
              const canPlace = activeChar && !member;
              return (
                <div key={role.id} style={{ gridColumn: (i === ROLES.length - 1 && ROLES.length % 2 === 1 ? "1 / -1" : "auto"), minWidth:0 }}>
                  <RoleSlot role={role} member={member} active={canPlace} disabled={!canPlace}
                    live={member ? live[role.id] : null} preview={canPlace ? previews[role.id] : null}
                    onClick={() => canPlace && onPlace(role.id)} />
                </div>
              );
            })}
          </div>

          <SynergyStrip team={team} activeChar={activeChar} />

          {allFilled ? (
            <button onClick={onClimb} disabled={lockedIn} className="a redBtn"
              style={{ marginTop:16, width:"100%", fontSize:20, letterSpacing:"0.03em", padding:"14px", borderRadius:12, background:lockedIn?"#166534":RED, color:"#fff", border:"none", cursor:lockedIn?"default":"pointer", boxShadow:lockedIn?"none":"0 4px 0 #a31219, 0 12px 30px -10px rgba(255,45,53,0.7)", opacity:lockedIn?0.95:1 }}>
              {lockedIn ? "LOCKED IN ✓" : "LOCK IN TEAM →"}
            </button>
          ) : activeChar ? (
            <p className="c" style={{ marginTop:12, fontSize:13, color:"#a8a29e", textAlign:"center" }}>
              Tap a highlighted role to slot <b style={{color:"#f5f5f4"}}>{activeChar.name}</b>. Match tags to the role for a bonus.
            </p>
          ) : (
            <p className="c" style={{ marginTop:12, fontSize:13, color:"#948e89", textAlign:"center" }}>
              {filledCount}/{ROLES.length} roles filled · spin to continue
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

// Lightweight WebAudio feedback — no external sound files or dependencies.
let spinAudioCtx = null;
function getSpinAudioContext() {
  if (typeof window === "undefined") return null;
  try {
    spinAudioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (spinAudioCtx.state === "suspended") spinAudioCtx.resume();
    return spinAudioCtx;
  } catch { return null; }
}
function playSpinTone(freq=520, duration=0.045, type="square", gain=0.018) {
  const ctx = getSpinAudioContext();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(g).connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + duration + 0.01);
  } catch {}
}
function playSpinStart() {
  playSpinTone(240, 0.08, "sawtooth", 0.022);
  setTimeout(() => playSpinTone(360, 0.07, "square", 0.018), 55);
}
function playSpinTick(progress=0) {
  const freq = 420 + progress * 260;
  playSpinTone(freq, 0.035, "square", 0.012);
}
function playSpinLand() {
  playSpinTone(620, 0.07, "square", 0.026);
  setTimeout(() => playSpinTone(820, 0.11, "sine", 0.021), 55);
}
function playPlaceTone() {
  playSpinTone(700, 0.055, "triangle", 0.018);
  setTimeout(() => playSpinTone(980, 0.09, "sine", 0.016), 45);
}

// Copy text for the player. The modern Clipboard API is missing on plain-http pages and
// in some in-app browsers, so fall back to the old selection method, and report honestly
// whether it worked so the button can say so.
async function copyText(text) {
  try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; } } catch (e) {}
  try {
    const ta = document.createElement("textarea");
    ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch (e) { return false; }
}

// tiny slot-machine reel animation hook shared by both modes
function useReel(seedBase) {
  const [spinning, setSpinning] = useState(false);
  const [reelFace, setReelFace] = useState(null);
  const [settleKey, setSettleKey] = useState(0);
  const timer = React.useRef(null);
  // Leaving the screen mid-spin must stop the reel, or it keeps ticking (and
  // beeping) and settles into a screen that is no longer there.
  React.useEffect(() => () => clearInterval(timer.current), []);
  function run(pool, onSettle) {
    if (spinning || pool.length === 0) return;
    getSpinAudioContext();
    playSpinStart();
    setSpinning(true);
    let ticks = 0;
    const totalTicks = fastReel() ? 2 : 13;
    const iv = timer.current = setInterval(() => {
      setReelFace(pool[(Math.random()*pool.length)|0]);
      playSpinTick(ticks / totalTicks);
      ticks++;
      if (ticks >= totalTicks) {
        clearInterval(iv);
        setReelFace(null); setSpinning(false);
        setSettleKey((k) => k + 1);
        playSpinLand();
        onSettle();
      }
    }, 68);
  }
  return { spinning, reelFace, settleKey, run };
}

// ─── SPIN MODE ───────────────────────────────────────────────────────────────
// Spin → 1 character → take it (place) or spin again.
function SpinMode({initial}) {
  const [seed] = useState(() => initial.seed ?? ((Math.random()*1e9)|0));
  const [team, setTeam] = useState(initial.team ?? {});          // roleId -> {character, roleId}
  const [spinCount, setSpinCount] = useState(initial.spinCount ?? 0);
  const [rerollsUsed, setRerollsUsed] = useState(initial.rerollsUsed ?? 0);
  const [current, setCurrent] = useState(initial.current ?? null);
  const [phase, setPhase] = useState("play");
  const { spinning, reelFace, settleKey, run } = useReel(seed);

  const takenIds = Object.values(team).map((m) => m.character.id);
  const filledCount = Object.keys(team).length;
  const allFilled = filledCount === ROLES.length;
  const MAX_REROLLS = MAX_REROLLS_SPIN;
  const rerollsLeft = MAX_REROLLS - rerollsUsed;
  const finalTeam = useMemo(() => ROLES.map((r) => team[r.id]), [team]);
  const [seenHelp, markSeenHelp] = useSeenModal("animevs_seen_help_spin");
  const [helpOpen, setHelpOpen] = useState(!seenHelp);

  function spin() {
    beginPlay();
    if (current || allFilled) return;
    const pool = CHARACTERS.filter((c) => !takenIds.includes(c.id));
    run(pool, () => {
      const chosen = drawFrom(pool, 1, seed ^ (spinCount*2654435761) ^ (Date.now() & 0xffff))[0];
      setCurrent(chosen); setSpinCount((n) => n + 1);
    });
  }
  function discardAndReroll() {
    beginPlay();
    if (!current || spinning) return;
    if (rerollsUsed >= MAX_REROLLS) return;
    // The fighter being thrown away is left out, so a reroll is never wasted on the same one.
    const pool = CHARACTERS.filter((c) => !takenIds.includes(c.id) && c.id !== current.id);
    setRerollsUsed((r) => r + 1);
    setCurrent(null);
    run(pool, () => {
      const chosen = drawFrom(pool, 1, seed ^ (spinCount*2654435761) ^ (Date.now() & 0xffff))[0];
      setCurrent(chosen); setSpinCount((n) => n + 1);
    });
  }
  function placeInto(roleId) {
    beginPlay();
    if (!current) return;
    setTeam((t) => ({ ...t, [roleId]: { character: current, roleId } }));
    playPlaceTone();
    setCurrent(null);
  }
  function reset() { setTeam({}); setCurrent(null); setSpinCount(0); setRerollsUsed(0); setPhase("play"); }

  const beginPlay=usePlaySession("spin", phase==="play", phase==="done");
  const status = useSoloSave("spin", {seed, team, current, spinCount, rerollsUsed}, spinning, phase);
  if (phase === "done") return <ClimbResult team={finalTeam} onReplay={reset} replayLabel="NEW SPIN" />;

  const reelArea = (
    <div className={`spinReel ${spinning ? "spinReelActive" : ""}`} style={{ borderRadius:16, padding:20, border:"1px solid rgba(255,255,255,0.12)", background:"linear-gradient(160deg,rgba(255,45,53,0.10),rgba(255,255,255,0.02) 60%)", textAlign:"center", minHeight: current ? 0 : 210, display:"flex", flexDirection:"column", justifyContent:"center" }}>
      {current ? (
        <div key={settleKey} className="spinPop spinLand">
          <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:8 }}>
            <TierBadge tier={current.tier} />
            <div className="a" style={{ fontSize:40, lineHeight:1, color:"#f5f5f4" }}>{current.rating}</div>
          </div>
          <div className="c" style={{ fontWeight:700, fontSize:22, color:"#f5f5f4", marginTop:4 }}>{current.name}</div>
          <div className="c" style={{ fontSize:12, textTransform:"uppercase", letterSpacing:"0.08em", color:"#a8a29e", marginBottom:8 }}>{current.series} · {current.cost} cr</div>
          <div style={{ display:"flex", gap:5, justifyContent:"center", flexWrap:"wrap", marginBottom:8 }}>{current.tags.map((t)=><Tag key={t} t={t} />)}</div>
          <AbilityChip ability={current.ability} />
          <SignatureHint character={current} />
          <div className="c" style={{ marginTop:10, fontSize:13, color:RED, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.1em" }}>Pick a role → to place</div>
        </div>
      ) : reelFace ? (
        <div className="reel reelRolling">
          <div className="a" style={{ fontSize:40, lineHeight:1, color:"#948e89" }}>{reelFace.rating}</div>
          <div className="c" style={{ fontWeight:700, fontSize:22, color:"#948e89", marginTop:4 }}>{reelFace.name}</div>
        </div>
      ) : (
        <div>
          <div className="a" style={{ fontSize:30, color:"#8c8681", lineHeight:1.1 }}>READY</div>
          <div className="c" style={{ fontSize:14, color:"#a8a29e", marginTop:6 }}>Spin to summon a fighter</div>
        </div>
      )}
    </div>
  );

  const belowReel = (
    <>
      {!current && (
        <button onClick={spin} disabled={spinning || allFilled} className="a redBtn"
          style={{ marginTop:14, width:"100%", fontSize:26, letterSpacing:"0.05em", padding:"16px", borderRadius:12,
            background:(spinning||allFilled)?"#44210f":RED_FILL, color:"#fff", border:"none",
            cursor:(spinning||allFilled)?"not-allowed":"pointer",
            boxShadow:(spinning||allFilled)?"none":"0 4px 0 #a31219, 0 12px 30px -10px rgba(255,45,53,0.7)" }}>
          {allFilled ? "TEAM FULL" : spinning ? "SPINNING…" : "SPIN"}
        </button>
      )}
      {current && (
        <button onClick={discardAndReroll} disabled={rerollsUsed>=MAX_REROLLS || spinning}
          className={rerollsUsed>=MAX_REROLLS?"":"c ghostBtn"}
          style={{ marginTop:14, width:"100%", textTransform:"uppercase", letterSpacing:"0.15em", fontSize:14, fontWeight:700, padding:"14px", borderRadius:12, background:"transparent",
            border: rerollsUsed>=MAX_REROLLS?"1px solid rgba(255,255,255,0.08)":`1px solid ${RED}66`,
            color: rerollsUsed>=MAX_REROLLS?"#57534e":RED, cursor:(rerollsUsed>=MAX_REROLLS||spinning)?"not-allowed":"pointer" }}>
          {rerollsUsed>=MAX_REROLLS ? "No rerolls left — place this fighter" : `↻ Discard & reroll · ${rerollsLeft} left`}
        </button>
      )}
    </>
  );

  return (
    <>
      {status}
      <RunBar roles={ROLES} team={team} left={MAX_REROLLS-rerollsUsed} />
      <SpinStage
        title="Spin Mode" subtitle="One fighter per spin — take it or risk another."
        team={team} activeChar={current} onPlace={placeInto}
        allFilled={allFilled} onClimb={() => {beginPlay();setPhase("done")}}
        reelArea={reelArea} belowReel={belowReel}
        filledCount={filledCount}
        footNote={`Rerolls left: ${rerollsLeft}/${MAX_REROLLS} · Roles filled: ${filledCount}/${ROLES.length}`}
        onHelp={() => setHelpOpen(true)}
      />
      {helpOpen && <HowToPlayModal modeId="spin" onClose={() => { setHelpOpen(false); markSeenHelp(); }} />}
    </>
  );
}

// ─── DRAFT MODE ──────────────────────────────────────────────────────────────
// Spin → 5 options under a credit budget → pick one → place. 1 reroll.
function DraftMode({initial}) {
  const [seed, setSeed] = useState(() => initial.seed ?? ((Math.random()*1e9)|0));
  const [team, setTeam] = useState(initial.team ?? {});           // roleId -> {character, roleId}
  const [spinCount, setSpinCount] = useState(initial.spinCount ?? 0);
  const [options, setOptions] = useState(() => {
    if (!initial.options) return null;
    // A saved draw may have become unaffordable after a balance update.
    const paid = Object.values(initial.team).map(m => m.character);
    const available = CHARACTERS.filter(c => !paid.some(p => p.id === c.id)).sort((a,b)=>a.cost-b.cost);
    const minimum = pick => [...paid,pick,...available.filter(c=>c.id!==pick.id).slice(0,ROLES.length-paid.length-1)]
      .reduce((sum,c)=>sum+c.cost,0);
    return initial.options.some(c=>minimum(c)<=BUDGET) ? initial.options : [available[0], ...initial.options.slice(1)];
  });   // array of 5 chars, or null
  const [current, setCurrent] = useState(initial.current ?? null);   // the picked-from-options char awaiting placement
  const [rerollsUsed, setRerollsUsed] = useState(initial.rerollsUsed ?? 0);
  const [rerollNonce, setRerollNonce] = useState(initial.rerollNonce ?? 0);
  const [phase, setPhase] = useState("play");
  const { spinning, reelFace, settleKey, run } = useReel(seed);

  const placed = Object.values(team).map((m) => m.character);
  const spent = placed.reduce((s,c)=>s+c.cost,0) + (current ? current.cost : 0);
  const remaining = BUDGET - spent;
  const takenIds = [...placed.map((c)=>c.id), ...(current?[current.id]:[])];
  const filledCount = Object.keys(team).length;
  const allFilled = filledCount === ROLES.length;
  const MAX_REROLLS = MAX_REROLLS_DRAFT;
  const finalTeam = useMemo(() => ROLES.map((r) => team[r.id]), [team]);
  const [seenHelp, markSeenHelp] = useSeenModal("animevs_seen_help_draft");
  const [helpOpen, setHelpOpen] = useState(!seenHelp);

  // What has to be held back so the remaining roles can still be filled: the real cost
  // of the cheapest fighters still available once this pick is made. A flat "cheapest
  // cost times slots" is wrong as soon as the cheapest fighters run out, because each
  // can only be bought once.
  function reserveAfter(pick) {
    const slots = ROLES.length - Object.keys(team).length - 1;
    if (slots <= 0) return 0;
    const costs = CHARACTERS.filter((c) => !takenIds.includes(c.id) && (!pick || c.id !== pick.id)).map((c) => c.cost).sort((x, y) => x - y);
    return costs.slice(0, slots).reduce((sum, x) => sum + x, 0);
  }
  const canAfford = (c) => c.cost + reserveAfter(c) <= BUDGET - placed.reduce((sum, x) => sum + x.cost, 0);
  // Draw 5 options but GUARANTEE at least one is affordable, so the player can
  // always make a legal pick — no softlock, no need for free rerolls.
  function drawAffordable(pool, drawSeed) {
    let opts = drawFrom(pool, DRAW_SIZE, drawSeed);
    if (!opts.some(canAfford)) {
      // none affordable: swap the priciest option for the cheapest affordable fighter in the pool
      const affordable = pool.filter(canAfford).sort((a,b)=>a.cost-b.cost);
      if (affordable.length) {
        opts = [...opts].sort((a,b)=>b.cost-a.cost);
        opts[0] = affordable[0];
      }
    }
    return opts;
  }

  function spin() {
    beginPlay();
    if (current || options || allFilled) return;
    const pool = CHARACTERS.filter((c) => !takenIds.includes(c.id));
    run(pool, () => {
      setOptions(drawAffordable(pool, seed ^ (spinCount*2654435761) ^ (rerollNonce*40503)));
      setSpinCount((n)=>n+1);
    });
  }
  function reroll() {
    beginPlay();
    if (!options || spinning) return;
    if (rerollsUsed >= MAX_REROLLS) return;
    const pool = CHARACTERS.filter((c) => !takenIds.includes(c.id));
    const n = rerollNonce + 1;
    setRerollsUsed((r) => r + 1);                 // functional update — no stale closure
    setRerollNonce(n);
    // The old five go at once. Left on screen they stayed tappable while the reel spun,
    // and picking one handed the player a second set of options drawn against stale state.
    setOptions(null);
    run(pool, () => {
      const next = drawAffordable(pool, seed ^ (spinCount*2654435761) ^ (n*40503));
      // If the same five appear again, keep one
      // affordable choice and swap another card for a previously unseen one.
      if (next.every(c => options.includes(c))) {
        const fresh = pool.filter(c => !options.includes(c));
        const keep = next.find(canAfford);
        const replace = next.findIndex(c => c !== keep);
        next[replace] = fresh.find(canAfford) || fresh[0];
      }
      setOptions(next);
    });
  }
  function choose(c) {
    beginPlay();
    if (spinning || !canAfford(c)) return; // reserve-aware guard
    setCurrent(c); setOptions(null);
  }
  function placeInto(roleId) {
    beginPlay();
    if (!current) return;
    setTeam((t)=>({ ...t, [roleId]: { character: current, roleId } }));
    playPlaceTone();
    setCurrent(null);
  }
  function reset() {
    // A new draft gets a fresh draw seed so replay never reproduces the same opening five.
    setSeed((Math.random()*1e9)|0);
    setTeam({}); setOptions(null); setCurrent(null); setSpinCount(0);
    setRerollsUsed(0); setRerollNonce(0); setPhase("play");
  }

  const beginPlay=usePlaySession("draft", phase==="play", phase==="done");
  const status = useSoloSave("draft", {seed, team, current, spinCount, rerollsUsed, options, rerollNonce}, spinning, phase);
  if (phase === "done") return <ClimbResult team={finalTeam} onReplay={reset} replayLabel="NEW DRAFT" />;

  const budgetLeftForPick = BUDGET - placed.reduce((s,x)=>s+x.cost,0);
  const slotsAfterThis = ROLES.length - Object.keys(team).length - 1;
  const reserveNeeded = reserveAfter(null);

  const reelArea = (
    <div className={`spinReel ${spinning ? "spinReelActive" : ""}`} style={{ borderRadius:16, padding:16, border:"1px solid rgba(59,130,246,0.30)", background:"linear-gradient(160deg,rgba(59,130,246,0.14),rgba(255,255,255,0.02) 60%)", minHeight: current ? 0 : 210 }}>
      {current ? (
        <div key={settleKey} className="spinPop spinLand" style={{ textAlign:"center", padding:"12px 0" }}>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:8 }}>
            <TierBadge tier={current.tier} />
            <div className="a" style={{ fontSize:40, lineHeight:1, color:"#f5f5f4" }}>{current.rating}</div>
          </div>
          <div className="c" style={{ fontWeight:700, fontSize:22, color:"#f5f5f4", marginTop:4 }}>{current.name}</div>
          <div className="c" style={{ fontSize:12, textTransform:"uppercase", letterSpacing:"0.08em", color:"#a8a29e", marginBottom:8 }}>{current.series} · {current.cost} cr</div>
          <div style={{ display:"flex", gap:5, justifyContent:"center", flexWrap:"wrap", marginBottom:8 }}>{current.tags.map((t)=><Tag key={t} t={t} />)}</div>
          <AbilityChip ability={current.ability} />
          <SignatureHint character={current} />
          <div className="c" style={{ marginTop:12, fontSize:13, color:RED, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.1em" }}>Pick a role → to place</div>
        </div>
      ) : options ? (
        <div>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:10, padding:"8px 12px", borderRadius:8, background:"rgba(59,130,246,0.10)", border:"1px solid rgba(59,130,246,0.3)" }}>
            <span className="c" style={{ fontSize:12, textTransform:"uppercase", letterSpacing:"0.12em", color:"#a8a29e" }}>Choose one · your budget</span>
            <span className="a" style={{ fontSize:22, color:"#93c5fd", lineHeight:1 }}>{budgetLeftForPick}<span style={{ color:"#8c8681", fontSize:14 }}> cr left</span></span>
          </div>
          {reserveNeeded > 0 && (
            <div className="c" style={{ fontSize:11, color:"#948e89", marginBottom:8, textAlign:"center" }}>
              Keeping {reserveNeeded} cr in reserve so you can fill your last {slotsAfterThis} role{slotsAfterThis===1?"":"s"}.
            </div>
          )}
          <details className="c comparePicks">
            <summary>Compare best open roles</summary>
            {options.map(c=>{
              const open=ROLES.filter(r=>!team[r.id]).sort((a,b)=>seatRating(c,b.id)-seatRating(c,a.id));
              const best=open[0];
              if(!best)return null;
              return <div key={c.id}><b>{c.name}</b><span>{best.name} · {seatRating(c,best.id)} pts</span><span>{canAfford(c)?c.cost+" cr":"Over budget"}</span></div>
            })}
            <small>Includes role bonuses. Team effects and counters depend on the matchup.</small>
          </details>
          <div className="draftOptions" style={{ display:"flex", flexDirection:"column", gap:7 }}>
            {options.map((c)=>{
              const tooPricey = !canAfford(c);
              const leftAfter = budgetLeftForPick - c.cost;
              return (
                <button key={c.id} onClick={()=>choose(c)} disabled={tooPricey} className={`${tooPricey?"":"hov"} draftOption`}
                  style={{ "--tier":TIER_COLOR[c.tier], textAlign:"left", padding:"10px 12px", borderRadius:9, cursor:tooPricey?"not-allowed":"pointer", color:"#e7e5e4",
                    border:"1px solid rgba(255,255,255,0.12)", background: tooPricey?"rgba(255,255,255,0.02)":"rgba(255,255,255,0.05)", opacity:tooPricey?0.5:1 }}>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:10 }}>
                    <div style={{ minWidth:0 }}>
                      <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                        <TierBadge tier={c.tier} small />
                        <span className="c" style={{ fontWeight:700, fontSize:15, color:"#f5f5f4" }}>{c.name}</span>
                      </div>
                      <div className="c" style={{ fontSize:10, textTransform:"uppercase", letterSpacing:"0.05em", color:"#948e89", marginTop:2 }}>{c.series}</div>
                    </div>
                    {/* prominent cost block */}
                    <div style={{ textAlign:"right", flexShrink:0 }}>
                      <div style={{ display:"flex", alignItems:"baseline", gap:6, justifyContent:"flex-end" }}>
                        <span className="a" style={{ fontSize:20, color:"#f5f5f4" }}>{c.rating}</span>
                        <span className="c" style={{ fontSize:10, color:"#8c8681", textTransform:"uppercase" }}>pwr</span>
                      </div>
                      <div className="a" style={{ fontSize:20, lineHeight:1.1, color: tooPricey?"#ef4444":"#fbbf24", marginTop:2 }}>
                        −{c.cost}<span className="c" style={{ fontSize:11, color:"#a8a29e", fontFamily:"inherit" }}> cr</span>
                      </div>
                    </div>
                  </div>
                  <div style={{ display:"flex", gap:4, marginTop:6, marginBottom:6, flexWrap:"wrap" }}>{c.tags.map((t)=><Tag key={t} t={t} small/>)}</div>
                  <SignatureHint character={c} />
                  <AbilityChip ability={c.ability} small />
                  {/* spend preview */}
                  <div className="c" style={{ marginTop:8, fontSize:12, color: tooPricey?"#ef4444":"#78716c", borderTop:"1px solid rgba(255,255,255,0.06)", paddingTop:6, display:"flex", justifyContent:"space-between" }}>
                    {tooPricey ? (
                      <span style={{ fontWeight:700 }}>Can't afford — would leave too little for your other roles</span>
                    ) : (
                      <><span>Spend <b style={{color:"#fbbf24"}}>{c.cost} cr</b></span><span>→ leaves <b style={{color:"#93c5fd"}}>{leftAfter} cr</b> for {slotsAfterThis} more</span></>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : reelFace ? (
        <div className="reel" style={{ textAlign:"center", padding:"40px 0" }}>
          <div className="a" style={{ fontSize:40, lineHeight:1, color:"#948e89" }}>{reelFace.rating}</div>
          <div className="c" style={{ fontWeight:700, fontSize:22, color:"#948e89", marginTop:4 }}>{reelFace.name}</div>
        </div>
      ) : (
        <div style={{ textAlign:"center", padding:"50px 0" }}>
          <div className="a" style={{ fontSize:30, color:"#8c8681", lineHeight:1.1 }}>READY</div>
          <div className="c" style={{ fontSize:14, color:"#a8a29e", marginTop:6 }}>Spin for five options</div>
        </div>
      )}
    </div>
  );

  const belowReel = (
    <>
      {!options && !current && (
        <button onClick={spin} disabled={spinning || allFilled} className="a redBtn"
          style={{ marginTop:14, width:"100%", fontSize:26, letterSpacing:"0.05em", padding:"16px", borderRadius:12,
            background:(spinning||allFilled)?"#44210f":RED_FILL, color:"#fff", border:"none",
            cursor:(spinning||allFilled)?"not-allowed":"pointer",
            boxShadow:(spinning||allFilled)?"none":"0 4px 0 #a31219, 0 12px 30px -10px rgba(255,45,53,0.7)" }}>
          {allFilled ? "TEAM FULL" : spinning ? "SPINNING…" : "SPIN"}
        </button>
      )}
      {options && (
        <button onClick={reroll} disabled={rerollsUsed>=MAX_REROLLS || spinning}
          className={rerollsUsed>=MAX_REROLLS?"":"ghostBtn"}
          style={{ marginTop:12, width:"100%", textTransform:"uppercase", letterSpacing:"0.1em", fontSize:14, fontWeight:700, padding:"12px", borderRadius:10, background:"transparent",
            border: rerollsUsed>=MAX_REROLLS?"1px solid rgba(255,255,255,0.08)":`1px solid ${RED}66`,
            color: rerollsUsed>=MAX_REROLLS?"#57534e":RED, cursor:(rerollsUsed>=MAX_REROLLS||spinning)?"not-allowed":"pointer" }}>
          {rerollsUsed>=MAX_REROLLS ? "Rerolls used" : `↻ Reroll these options · ${MAX_REROLLS - rerollsUsed} left`}
        </button>
      )}
      {current && (
        <div className="c" style={{ marginTop:12, fontSize:12, color:"#a8a29e", textAlign:"center" }}>
          Place this fighter into a role to continue.
        </div>
      )}
    </>
  );

  return (
    <>
      {status}
      <RunBar roles={ROLES} team={team} left={MAX_REROLLS-rerollsUsed} budget={remaining}/>
      <SpinStage
        title="Draft Mode" subtitle="Pick one fighter, then choose a role." accent="#3b82f6"
        hud={<div style={{ marginTop:10 }}>
          <div className="c" style={{ display:"flex", justifyContent:"space-between", fontSize:12, letterSpacing:"0.06em", textTransform:"uppercase", color:"#93c5fd", marginBottom:4 }}><span>Budget</span><span>{remaining} / {BUDGET} cr</span></div>
          <div style={{ height:7, borderRadius:99, background:"rgba(255,255,255,0.10)", overflow:"hidden" }}><div style={{ width:`${Math.max(0, Math.min(100, (remaining / BUDGET) * 100))}%`, height:"100%", background:"#3b82f6", borderRadius:99, transition:"width .3s" }} /></div>
        </div>}
        team={team} activeChar={current} onPlace={placeInto}
        allFilled={allFilled} onClimb={() => {beginPlay();setPhase("done")}}
        reelArea={reelArea} belowReel={belowReel}
        filledCount={filledCount}
        footNote={`Budget ${BUDGET - placed.reduce((s,x)=>s+x.cost,0)} left · Roles filled: ${filledCount}/${ROLES.length}`}
        onHelp={() => setHelpOpen(true)}
      />
      {helpOpen && <HowToPlayModal modeId="draft" onClose={() => { setHelpOpen(false); markSeenHelp(); }} />}
    </>
  );
}

// Everything the lazily-loaded chunks (Versus, the fighter editor) need from this file.
export {
  COUNTERS,
  ABILITY_TYPE_LIST,
  AbilityChip,
  abilityText,
  ALL_TAGS,
  AUCTION_BUDGET,
  AUCTION_MAX_DRY,
  AUCTION_MIN_BID,
  auctionBid,
  auctionClockMs,
  auctionExpire,
  auctionFold,
  auctionJoin,
  auctionKey,
  auctionLock,
  auctionLot,
  auctionMaxBid,
  auctionNew,
  auctionNext,
  auctionOpen,
  auctionOther,
  auctionStart,
  auctionTeamValid,
  BUDGET,
  byId,
  CHARACTERS,
  copyText,
  decodeTeam,
  drawFrom,
  encodeTeam,
  fittedRating,
  HowToPlayButton,
  HowToPlayModal,
  LADDER,
  MAX_REROLLS,
  MAX_REROLLS_SPIN,
  mulberry32,
  PICKS,
  playPlaceTone,
  RED_FILL,
  resolvePvP,
  resolveRung,
  roleFit,
  ROLES,
  seatRating,
  SignatureHint,
  SpinStage,
  Tag,
  teamSeatTotal,
  TIER_TAG_CAP,
  TierBadge,
  useReel,
  useSeenModal
};
