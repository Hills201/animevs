#!/usr/bin/env node
/**
 * animeVS content-page generator
 * ---------------------------------------------------------------
 * Runs automatically before every `npm run build` (see "prebuild" in
 * package.json). It reads the game data out of src/App.jsx and writes real,
 * crawlable HTML pages into public/ — guides, the character database, About,
 * Privacy, Contact, plus sitemap.xml and robots.txt.
 *
 * Because every table and number is read from the game's own data, these pages
 * can never drift out of date when you re-rate a fighter or add a duo.
 *
 * Settings you may want to change are in SITE just below.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";
import { UPDATES } from "./src/updates.js";
import * as FACTS from "./src/animeFacts.js";

const SITE = {
  url: "https://www.animevs.app",   // your live custom domain (animevs.vercel.app redirects here)
  name: "animeVS",
  adClient: "ca-pub-1027225143628108", // AdSense publisher ID
  adSlot: "",                          // paste your ad-unit slot ID here once AdSense approves you. Empty = no ads anywhere.
  kofi: "https://ko-fi.com/animevs",
  contactEmail: "animevs.app@gmail.com", // shown on the Contact and Privacy pages; leave empty to hide it
  updated: "1 January 2027",         // shown on the Privacy page; change it whenever the policy text changes
};

// ── load the game data ─────────────────────────────────────────────────────
const SRC = process.argv[2] || "src/App.jsx";
const raw = fs.readFileSync(SRC, "utf8");
const a = raw.indexOf("const CHARACTERS"), b = raw.indexOf("const INK =");
if (a < 0 || b <= a) { console.error("build-content: couldn't find the logic section in " + SRC); process.exit(1); }
const tmp = path.join(os.tmpdir(), `animevs-content-${Date.now()}.mjs`);
// The roster is its own JSON file; the sliced logic expects it as FIGHTERS.
const FIGHTERS_JSON = fs.readFileSync(path.join(path.dirname(SRC), "fighters.json"), "utf8");
fs.writeFileSync(tmp, "const FIGHTERS = " + FIGHTERS_JSON + ";\n" + raw.slice(a, b) + `
export { CHARACTERS, LADDER, ROLES, COUNTERS, COUNTER_TIERS, DUOS, DUO_BONUS, TIER_TAG_CAP, seatRating, drawFrom,
  BUDGET, PICKS, AUCTION_BUDGET, byId, roleFit, fittedRating, counterReward, abilityText,
  resolveRung, activeDuos, mulberry32, AUCTION_MIN_BID, AUCTION_OPEN_MS, AUCTION_RESET_MS, AUCTION_MAX_DRY,
  auctionNew, auctionJoin, auctionStart, auctionOpen, auctionBid, auctionFold, auctionExpire, auctionNext,
  auctionMaxBid, auctionOrder, resolvePvP, COMBOS, COMBO_BASE, COMBO_STEP, COMBO_MAX };`);
const G = await import(pathToFileURL(tmp).href);
fs.unlinkSync(tmp);
const { CHARACTERS, LADDER, ROLES, COUNTERS, COUNTER_TIERS, DUOS, DUO_BONUS, TIER_TAG_CAP, seatRating, drawFrom,
        BUDGET, PICKS, AUCTION_BUDGET, byId, roleFit, fittedRating, counterReward, abilityText,
        resolveRung, activeDuos, mulberry32, AUCTION_MIN_BID, AUCTION_OPEN_MS, AUCTION_RESET_MS, AUCTION_MAX_DRY,
        auctionNew, auctionJoin, auctionStart, auctionOpen, auctionBid, auctionFold, auctionExpire, auctionNext,
        auctionMaxBid, auctionOrder, resolvePvP, COMBOS, COMBO_BASE, COMBO_STEP, COMBO_MAX } = G;

// ── helpers ────────────────────────────────────────────────────────────────
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const roleName = (id) => (ROLES.find((r) => r.id === id) || { name: id }).name;
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const tagChip = (t) => `<span class="tag t-${t}">${esc(t)}</span>`;
const TIERS = ["SS", "S", "A", "B", "C"];
const TAGS = [...new Set(CHARACTERS.flatMap((c) => c.tags))].sort();
const MINCOST = Math.min(...CHARACTERS.map((c) => c.cost));
const MAXCOST = Math.max(...CHARACTERS.map((c) => c.cost));
const SERIES = [...new Set(CHARACTERS.map((c) => c.series))].sort();
const avg = (xs) => xs.reduce((s, x) => s + x, 0) / Math.max(xs.length, 1);
const OUT = "public";
const written = [];
const words = (html) => html.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;

const TAG_MEANING = {
  melee: "Close-quarters fighters who win by reaching their target: swordsmen, brawlers, martial artists.",
  range: "Fighters who strike from a distance with beams, projectiles, blasts or thrown weapons.",
  mobility: "Fighters who control space: teleporters, fliers, and anyone who closes or opens distance at will.",
  barrier: "Defensive specialists: shields, walls, domains and anything that blocks incoming attacks.",
  element: "Elemental or element-like power such as fire, ice, lightning, water, earth and wind.",
  giant: "Fighters who win through sheer size, mass or durability.",
  aura: "Presence-based power: haki, spiritual pressure, killing intent and similar force of will.",
  summon: "Fighters who fight through other bodies: summons, familiars, clones, puppets and shikigami.",
  speed: "Raw speed and reflexes, separate from positioning. How fast they act rather than where they can go.",
  energy: "Deep reserves of ki, chakra, cursed energy or similar. The fighters who rarely run out.",
  stealth: "Concealment, ambush and misdirection.",
  psychic: "Mind and telekinetic powers, from mental attacks to moving things without touching them.",
  regen: "Fighters who recover from damage mid-fight, or can barely be killed.",
  transform: "Fighters with forms, awakenings or power-ups that change what they are.",
  heal: "Fighters who can restore others, not just themselves.",
};

// ── page shell ─────────────────────────────────────────────────────────────
const CSS = `
@font-face{font-family:'Anton';font-style:normal;font-weight:400;font-display:swap;src:url(/fonts/anton-400.woff2) format('woff2');unicode-range:U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD}
@font-face{font-family:'Barlow';font-style:normal;font-weight:400;font-display:swap;src:url(/fonts/barlow-400.woff2) format('woff2');unicode-range:U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD}
@font-face{font-family:'Barlow';font-style:normal;font-weight:600;font-display:swap;src:url(/fonts/barlow-600.woff2) format('woff2');unicode-range:U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD}
@font-face{font-family:'Barlow Condensed';font-style:normal;font-weight:600;font-display:swap;src:url(/fonts/barlow-condensed-600.woff2) format('woff2');unicode-range:U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD}
@font-face{font-family:'Barlow Condensed';font-style:normal;font-weight:700;font-display:swap;src:url(/fonts/barlow-condensed-700.woff2) format('woff2');unicode-range:U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD}
:root{--ink:#0b0c10;--panel:#14151a;--line:rgba(255,255,255,.12);--text:#e7e5e4;--muted:#a8a29e;--red:#ff2d35;--fill:#dc1f29;--gold:#f59e0b}
*{box-sizing:border-box}html{background:var(--ink)}
body{margin:0;background:var(--ink);color:var(--text);font:17px/1.65 'Barlow',system-ui,sans-serif;-webkit-text-size-adjust:100%}
a{color:#ff8a8f;text-underline-offset:3px}a:hover{color:#fff}
.wrap{max-width:820px;margin:0 auto;padding:0 20px}
.wide{max-width:1100px}
header.site{border-bottom:1px solid var(--line);background:linear-gradient(180deg,rgba(255,45,53,.10),transparent)}
header.site .wrap{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-top:16px;padding-bottom:16px;flex-wrap:wrap}
.logo{font:400 30px/1 'Anton',Impact,sans-serif;color:#fff;text-decoration:none;letter-spacing:.01em}.logo b{color:var(--red);font-weight:400}
nav.site{display:flex;gap:6px;flex-wrap:wrap}
nav.site a{font:700 13px/1 'Barlow Condensed',sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);text-decoration:none;padding:9px 12px;border:1px solid var(--line);border-radius:8px}
nav.site a:hover,nav.site a.on{color:#fff;border-color:var(--red)}
nav.site a.play{background:var(--fill);border-color:var(--fill);color:#fff}
main{padding:34px 0 60px}
h1{font:400 clamp(34px,6vw,52px)/1.05 'Anton',Impact,sans-serif;margin:0 0 12px;color:#fff}
h2{font:400 28px/1.15 'Anton',Impact,sans-serif;margin:42px 0 10px;color:#fff;letter-spacing:.01em}
h3{font:700 20px/1.25 'Barlow Condensed',sans-serif;margin:26px 0 6px;color:#fff;letter-spacing:.03em}
p{margin:0 0 14px}.lede{font-size:20px;color:#d6d3d1}.muted{color:var(--muted)}.small{font-size:14px}
ul,ol{padding-left:22px;margin:0 0 16px}li{margin:5px 0}
.crumbs{font:700 12px 'Barlow Condensed',sans-serif;letter-spacing:.18em;text-transform:uppercase;color:var(--muted);margin-bottom:14px}
.crumbs a{color:var(--muted)}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px;margin:18px 0}
.card{display:block;padding:18px;border:1px solid var(--line);border-radius:14px;background:linear-gradient(160deg,rgba(255,45,53,.10),rgba(255,255,255,.02) 60%);text-decoration:none;color:var(--text)}
.card:hover{border-color:var(--red)}.card h3{margin:0 0 6px;font-size:22px}.card p{margin:0;color:var(--muted);font-size:15px;line-height:1.5}
.box{padding:16px 18px;border:1px solid var(--line);border-radius:12px;background:rgba(255,255,255,.03);margin:16px 0}
.box.gold{border-color:rgba(245,158,11,.4);background:rgba(245,158,11,.06)}
.tablewrap{overflow-x:auto;border:1px solid var(--line);border-radius:12px;margin:14px 0}
table{border-collapse:collapse;width:100%;font-size:15px;line-height:1.4}
th,td{padding:9px 12px;text-align:left;border-bottom:1px solid rgba(255,255,255,.07);vertical-align:top}
th{font:700 12px 'Barlow Condensed',sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);background:rgba(255,255,255,.04);position:sticky;top:0;white-space:nowrap}
tr:last-child td{border-bottom:none}td.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.tag{display:inline-block;margin:1px 3px 1px 0;padding:1px 8px;border-radius:99px;font:700 11px/1.5 'Barlow Condensed',sans-serif;letter-spacing:.08em;text-transform:uppercase;background:#292524;color:#d6d3d1;border:1px solid #57534e}
.t-range{background:#0e3a5c;color:#7dd3fc}.t-melee{background:#5c1620;color:#fda4af}.t-mobility{background:#0f3d2e;color:#6ee7b7}.t-barrier{background:#5c4410;color:#fcd34d}.t-element{background:#3b1e5c;color:#c4b5fd}.t-giant{background:#5c3410;color:#fdba74}.t-aura{background:#5c1550;color:#f0abfc}.t-summon{background:#0f4a4a;color:#5eead4}.t-speed{background:#0c4a4e;color:#67e8f9}.t-energy{background:#4a3410;color:#fde047}.t-stealth{background:#1e293b;color:#cbd5e1}.t-psychic{background:#4a1d4f;color:#f0abfc}.t-regen{background:#14432a;color:#86efac}.t-transform{background:#4a2410;color:#fdba74}.t-heal{background:#134e3a;color:#6ee7b7}
.tier{display:inline-block;min-width:26px;text-align:center;padding:0 6px;border-radius:4px;font:400 13px/1.5 'Anton',sans-serif;color:#0b0c10}
.tier-SS{background:#ff4d6d}.tier-S{background:#fbbf24}.tier-A{background:#f0abfc}.tier-B{background:#7dd3fc}.tier-C{background:#a8a29e}
.cta{display:inline-block;margin:6px 0 0;padding:13px 22px;border-radius:10px;background:var(--fill);color:#fff;font:400 20px/1 'Anton',sans-serif;letter-spacing:.04em;text-decoration:none}
.cta:hover{color:#fff;filter:brightness(1.1)}
input[type=search],select{font:inherit;color:var(--text);background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.42);border-radius:9px;padding:10px 12px}
input[type=search]{flex:1;min-width:200px}.filters{display:flex;gap:10px;flex-wrap:wrap;margin:14px 0}
.jump{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0 0}.jump a{font-size:13px;padding:4px 10px;border:1px solid var(--line);border-radius:99px;text-decoration:none;color:var(--muted)}
.adslot{margin:28px 0;text-align:center;min-height:90px}
.skip{position:absolute;left:-999px;top:8px;background:#fff;color:#0b0c10;padding:10px 14px;border-radius:8px;z-index:10}.skip:focus{left:8px}
.tablewrap:focus-visible{outline:2px solid var(--red);outline-offset:2px}
.more{margin-top:44px;padding-top:6px;border-top:1px solid var(--line)}.more ul{columns:2;column-gap:28px;padding-left:20px}@media(max-width:560px){.more ul{columns:1}}
footer.site{border-top:1px solid var(--line);padding:26px 0 40px;color:var(--muted);font-size:14px}
footer.site .links{display:flex;gap:6px 18px;flex-wrap:wrap;margin-bottom:12px}footer.site a{color:var(--muted)}footer.site a:hover{color:#fff}
@media(max-width:560px){body{font-size:16px}h2{font-size:25px}th,td{padding:8px 9px;font-size:14px}}
`;

const NAV = [["/insights", "Insights"], ["/guides", "Guides"], ["/characters", "Characters"], ["/about", "About"]];
// [path, link text] for the "More guides" list under every guide. Filled in from GUIDES below.
const GUIDE_LINKS = [];
const headProblems = [];   // titles and descriptions search engines would truncate; reported together at the end
function adUnit() {
  if (!SITE.adSlot) return "";
  return `<div class="adslot"><ins class="adsbygoogle" style="display:block" data-ad-client="${SITE.adClient}" data-ad-slot="${SITE.adSlot}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle=window.adsbygoogle||[]).push({});</script></div>`;
}
// Dates shown under each page title. Bump a page's date when you change its writing.
const PAGE_DATES = {
  "/insights/draft-strategy": "1 January 2027",
  "/": "1 January 2027", "/insights": "1 January 2027",
  "/guides": "1 January 2027", "/guides/how-to-play": "1 January 2027", "/guides/scoring": "1 January 2027",
  "/guides/counters": "1 January 2027", "/guides/ladder": "1 January 2027", "/guides/budget-strategy": "1 January 2027",
  "/guides/tier-list": "1 January 2027", "/guides/synergy": "1 January 2027", "/guides/auction-strategy": "1 January 2027",
  "/guides/first-run": "1 January 2027", "/guides/common-mistakes": "1 January 2027", "/guides/daily-strategy": "1 January 2027", "/guides/design-notes": "1 January 2027",
  "/characters": "30 December 2026", "/updates": "1 January 2027", "/about": "28 November 2026", "/contact": "28 November 2026",
};
// noindex: an error page. It gets no canonical URL, no ad script, and stays out of the sitemap.
const isoDate = (d) => { const t = new Date(d + " UTC"); return Number.isNaN(t.getTime()) ? "" : t.toISOString().slice(0, 10); };
function shell({ file, canonical, title, description, body, wide = false, active = "", noindex = false, jsonLd = null }) {
  const dated = PAGE_DATES[canonical];
  if (dated) body = body.replace(/(<h1>[\s\S]*?<\/h1>)/, `$1\n<p class="small muted" style="margin-top:-6px">Updated ${dated}</p>`);
  // The brand goes in the title once: appended unless the title already names it.
  const full = /animevs/i.test(title) ? title : `${title} | ${SITE.name}`;
  const isGuide = canonical.startsWith("/guides/");
  const study = canonical.startsWith("/insights/");
  if (isGuide) body += `\n<div class="more"><h2>More guides</h2><p><a href="/insights/draft-strategy">Which draft strategy wins? See the 1,500-team test</a></p><ul>${GUIDE_LINKS.filter(([h]) => h !== canonical).map(([h, l]) => `<li><a href="${h}">${esc(l)}</a></li>`).join("")}<li><a href="/characters">Character database</a></li></ul></div>`;
  const iso = dated ? isoDate(dated) : "";
  const ld = [];
  if (!noindex) {
    const trail = [["/", "Home"], ...(isGuide ? [["/guides", "Guides"]] : study ? [["/insights","Insights"]] : []), [canonical, title]];
    ld.push({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: trail.map(([h, l], i) => ({ "@type": "ListItem", position: i + 1, name: l, item: SITE.url + (h === "/" ? "/" : h) })) });
    if (isGuide || study) ld.push({ "@context": "https://schema.org", "@type": "Article", headline: title, description, ...(iso ? { dateModified: iso } : {}), mainEntityOfPage: SITE.url + canonical, image: SITE.url + "/og.png", author: { "@type": "Organization", name: SITE.name, url: SITE.url + "/" }, publisher: { "@type": "Organization", name: SITE.name, url: SITE.url + "/" } });
    if (jsonLd) ld.push(jsonLd);
  }
  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(full)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? `<meta name="robots" content="noindex">` : `<link rel="canonical" href="${SITE.url}${canonical}">
<meta property="og:type" content="${isGuide || study ? "article" : "website"}"><meta property="og:site_name" content="${SITE.name}">
<meta property="og:title" content="${esc(full)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${SITE.url}${canonical}">
<meta property="og:image" content="${SITE.url}/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="animeVS: draft seven anime fighters and climb the ladder">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(full)}"><meta name="twitter:description" content="${esc(description)}"><meta name="twitter:image" content="${SITE.url}/og.png">
${ld.map((x) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, "\\u003c")}</script>`).join("\n")}`}
<meta name="theme-color" content="#0b0c10">
<link rel="icon" type="image/x-icon" href="/favicon.ico"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="manifest" href="/manifest.webmanifest">
<link rel="preload" href="/fonts/barlow-400.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/fonts/anton-400.woff2" as="font" type="font/woff2" crossorigin>
<style>${CSS}</style>
<script>
window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};
window.va("beforeSend",function(event){
  try{
    if(localStorage.getItem("avs-no-analytics")==="yes") return null;
    return {...event,url:location.origin+"${noindex ? '/404' : canonical}"};
  }catch{return null}
});
</script>
<script defer src="/_vercel/insights/script.js"></script>
${SITE.adClient && !noindex ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${SITE.adClient}" crossorigin="anonymous"></script>` : ""}
</head><body>
<a class="skip" href="#content">Skip to content</a>
<header class="site"><div class="wrap${wide ? " wide" : ""}">
<a class="logo" href="/">ANIME<b>VS</b></a>
<nav class="site">${NAV.map(([h, l]) => `<a href="${h}"${active === h ? ' class="on"' : ""}>${l}</a>`).join("")}<a class="play" href="/">Play free</a></nav>
</div></header>
<main id="content"><div class="wrap${wide ? " wide" : ""}">
${body}
</div></main>
<footer class="site"><div class="wrap${wide ? " wide" : ""}">
<div class="links"><a href="/">Play</a><a href="/insights">Insights</a><a href="/guides">Guides</a><a href="/characters">Characters</a><a href="/updates">Updates</a><a href="/about">About</a><a href="/privacy">Privacy</a><a href="/contact">Contact</a></div>
<div>${SITE.name} is a free, independent fan project. Character names and series belong to their respective creators and rights holders; this site is not affiliated with or endorsed by any of them. Ratings and rules are the game's own and are not official.</div>
</div></footer>
</body></html>`;
  const visible = html.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ");
  const bad = visible.match(/\b(undefined|NaN)\b|\$\{|\[object Object\]/);
  if (bad) { console.error(`build-content: ${file} would contain "${bad[0]}" in its text. Refusing to write a half-rendered page.`); process.exit(1); }
  if (!noindex) {
    if (full.length > 65) headProblems.push(`${file}: title is ${full.length} characters (65 at most): ${full}`);
    if (description.length < 70 || description.length > 165) headProblems.push(`${file}: description is ${description.length} characters (want 70 to 165)`);
    if (written.some((w) => w.title === full)) headProblems.push(`${file}: duplicate title "${full}"`);
  }
  const out = path.join(OUT, file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  if (!noindex) written.push({ file, canonical, words: words(body), title: full, lastmod: iso });
}
const crumbs = (...items) => `<div class="crumbs">${items.map(([h, l]) => (h ? `<a href="${h}">${l}</a>` : l)).join(" / ")}</div>`;
const table = (head, rows, cls = []) => `<div class="tablewrap" tabindex="0" role="group" aria-label="Table: ${esc(head.filter(Boolean).join(", "))}"><table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td${cls[i] ? ` class="${cls[i]}"` : ""}>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const tierBadge = (t) => `<span class="tier tier-${t}">${t}</span>`;

// ── derived data ───────────────────────────────────────────────────────────
const byTier = Object.fromEntries(TIERS.map((t) => [t, CHARACTERS.filter((c) => c.tier === t)]));
const tagCounts = Object.fromEntries(TAGS.map((t) => [t, CHARACTERS.filter((c) => c.tags.includes(t)).length]));
const edgesWhere = (tag, side) => COUNTERS.filter((c) => c[side] === tag);
const tierOrder = { strong: 0, core: 1, situational: 2 };
const label = (c) => `${cap(c.win)} &gt; ${cap(c.lose)}`;

// ════════════════════════════════════════════════════════════════════════════
// GUIDES HUB
// ════════════════════════════════════════════════════════════════════════════
const GUIDES = [
  ["/guides/how-to-play", "How to play animeVS", "Every mode explained: Spin, Draft, Versus (Blind and Auction) and the Daily puzzle, plus the seven roles."],
  ["/guides/scoring", "How scoring works", "Everything that turns a team of seven into a score: ratings, role fit, signature roles, abilities, counters, synergy and the ladder boost."],
  ["/guides/counters", "The tag counter web", `All ${COUNTERS.length} tag counters, what each tag beats and what beats it, and how big the reward gets.`],
  ["/guides/ladder", "The 10-rung ladder", "Every rival squad on the ladder, the tags they lean on, and the cheapest counters against each one."],
  ["/guides/budget-strategy", "Budget strategy for Draft and Auction", "Which fighters give the most rating per credit, which cost more than they are worth, and how to bid."],
  ["/guides/tier-list", "Tier list and best picks by role", "Every tier ranked, the strongest fighter for each of the seven roles, and the clutch picks for the back half of the ladder."],
  ["/guides/synergy", "Synergy pairs and single-anime squads", "All the duo bonuses, the cheapest ways to stack them, and how far a team from just one anime gets up the ladder."],
  ["/guides/auction-strategy", "Auction strategy", "The live Auction's exact rules, what a fair price looks like by tier, and what hundreds of simulated auctions say about spending."],
  ["/guides/first-run", "Your first run, step by step", "One ordinary team followed from the draw to the rung that stops it, with the real score at every step and the one swap that takes it further."],
  ["/guides/common-mistakes", "Six mistakes that end runs early", "Why most runs stop at the same rung, measured across hundreds of simulated teams, and what to do instead."],
  ["/guides/daily-strategy", "Daily puzzle strategy", "What each clue is worth, the opening guesses that narrow the field most, and the ones that waste a turn."],
  ["/guides/design-notes", "Design notes", "Why battles have no dice, why bonuses are flat, why ladder squads get no synergy, and what was tried and taken out."],
];
GUIDE_LINKS.push(...GUIDES.map(([h, t]) => [h, t]));
shell({
  file: "guides.html", canonical: "/guides", active: "/guides",
  title: "animeVS guides: rules, scoring and strategy", description: "Guides to animeVS: how each mode works, how scoring is calculated, the counter system, every rung of the ladder, and strategy for Draft and Auction.",
  body: `${crumbs(["/", "Home"], [null, "Guides"])}
<h1>animeVS guides</h1>
<p class="lede">animeVS looks simple, since you pick seven fighters and put them in seven roles, but there is a lot of arithmetic underneath. These guides explain it, using the game's own live data so the numbers always match what you see in play.</p>
<div class="box"><a href="/insights"><b>AnimeVS Insights</b></a> · See a 30-credit December ladder clear and try four different picks in the final fight.</div>
<p><a href="/insights/draft-strategy">Explore 1,500 simulated drafts</a> and compare three ways to choose a fighter.</p>
<h2>All guides</h2>
<div class="cards">${GUIDES.map(([h, t, d]) => `<a class="card" href="${h}"><h3>${t}</h3><p>${d}</p></a>`).join("")}
<a class="card" href="/characters"><h3>Character database</h3><p>All ${CHARACTERS.length} fighters across ${SERIES.length} series with tier, rating, cost, tags, signature role and ability. Searchable.</p></a></div>
<h2>Where to start</h2>
<p>New to the game? Start with <a href="/guides/how-to-play">How to play</a> and <a href="/guides/first-run">Your first run, step by step</a>, then jump into a Spin run, which is the quickest way to learn how roles and tags interact. When you are ready to improve, <a href="/guides/scoring">How scoring works</a>, <a href="/guides/common-mistakes">Six mistakes that end runs early</a> and the <a href="/guides/ladder">ladder guide</a> are where the wins come from.</p>
<p><a class="cta" href="/">Play animeVS</a></p>`,
});

// ════════════════════════════════════════════════════════════════════════════
// HOW TO PLAY
// ════════════════════════════════════════════════════════════════════════════
shell({
  file: "guides/how-to-play.html", canonical: "/guides/how-to-play", active: "/guides",
  title: "How to play AnimeVS | Draft, Spin, Versus and Daily",
  description: "Learn the seven roles, choose a game mode and build your first team. See how Draft credits, Spin rerolls, live Auction and the Daily puzzle work.",
  body: `${crumbs(["/", "Home"], ["/guides", "Guides"], [null, "How to play"])}
<h1>How to play animeVS</h1>
<p class="lede">animeVS is a team-building game. You assemble seven anime fighters, place each into one of seven roles, and your team is scored against an opponent: ten ladder teams in solo play, or a real person in Versus. It is free, needs no account and runs in your browser.</p>
<h2>The goal</h2>
<p>Every fighter has a rating, a tier, a handful of tags and one special ability. Your team's score is built from all of those, plus how well each fighter suits the role you put them in. Higher score wins. The skill is in <em>which</em> seven you choose and <em>where</em> you put them, which is why a well-built team of lower-rated fighters can beat a team of stars.</p>
<h2>The seven roles</h2>
<p>Every team has the same seven slots. Each role "wants" certain tags. A fighter placed in a role that wants their tags gets a bonus, covered in <a href="/guides/scoring">How scoring works</a>.</p>
${table(["Role", "What it is", "Tags it wants"], ROLES.map((r) => [`<b>${esc(r.name)}</b>`, esc(r.blurb), r.wants.map(tagChip).join(" ")]))}
<h2>Spin mode</h2>
<ol>
<li>Press <b>Spin</b>. A reel runs and one random fighter lands.</li>
<li>Either <b>place</b> them into an empty role, or <b>discard and reroll</b>. You get one reroll per run, so use it carefully.</li>
<li>Repeat until all seven roles are filled, then <b>climb the ladder</b>.</li>
</ol>
<p>Spin is pure luck of the draw softened by one choice: where to put each fighter. It is the best mode for learning how tags and roles interact.</p>
<h2>Draft mode</h2>
<ol>
<li>You have a budget of <b>${BUDGET} credits</b> to build all seven fighters. Stronger fighters cost more (from ${MINCOST} to ${MAXCOST} credits in the current roster).</li>
<li>Each draw shows <b>five options</b>. Pick one that fits your budget and an open role, or reroll the draw (two rerolls per run).</li>
<li>The game always keeps enough budget in reserve to finish your team. The most you can spend on a pick is your remaining budget minus the cheapest fighter's cost for every slot still empty after this one, so you can never get stuck.</li>
</ol>
<p>Draft is harder than Spin because you cannot simply take the best fighter on offer every time. The budget forces trade-offs. See the <a href="/guides/budget-strategy">budget strategy guide</a>.</p>
<h2>Versus: two live formats</h2>
<p>Versus is for two players in a shared room. One creates a room and shares a six-character code or invite link, the other joins, and there are two formats.</p>
<h3>Blind Draft</h3>
<p>Both players spin and build their seven in private, using the same rules as Spin mode. Neither sees the other's picks. When both lock in, the two teams are revealed together and scored head to head.</p>
<h3>Auction</h3>
<p>Fighters come up for sale one at a time. A reel spins, a fighter appears, and both players bid against a clock. Each player starts with <b>$${AUCTION_BUDGET}</b>. Every bid resets a short countdown, and when it runs out the top bidder pays what they bid and takes the fighter. A fighter you win can never be your rival's, so every purchase also takes something away from the other side. Winners place each fighter into a role immediately, and $1 per empty slot is always held back so nobody ends up short of a full team. Auction tactics are in the <a href="/guides/auction-strategy">Auction strategy guide</a>.</p>
<h2>Daily puzzle</h2>
<p>Each day has one mystery character, the same for everyone. You have seven guesses. After each guess you see how it compares to the answer across six clue columns (green for a match and grey for a difference; the Debut clue shows an amber arrow pointing towards the answer's year when it is wrong), so you can narrow it down. Your streak is saved in your browser.</p>
<h2>The ladder</h2>
<p>In Spin and Draft your finished team climbs a ladder of ten opponent teams, each a hand-picked squad from one anime and each tuned separately. You keep climbing until you lose a fight or clear all ten. The full list, with the cheapest counters against each squad, is in the <a href="/guides/ladder">ladder guide</a>.</p>
<p><a class="cta" href="/">Start playing</a></p>
${adUnit()}`,
});

// ════════════════════════════════════════════════════════════════════════════
// SCORING
// ════════════════════════════════════════════════════════════════════════════
// Worked example, computed from real data so it can't go stale.
const exChar = byId("might-guy-naruto") || CHARACTERS.find((c) => c.tier === "A");
const exRoles = ROLES.map((r) => ({ r, fit: roleFit(exChar, r.id), total: fittedRating(exChar, r.id) }));
const exBest = exRoles.reduce((m, x) => (x.total > m.total ? x : m));
const exWorst = exRoles.reduce((m, x) => (x.total < m.total ? x : m));
const abilityKinds = [
  ["Role synergy", "A bonus to the fighter's own rating when placed in one specific role named on their ability, for example +5 as Tank."],
  ["Clutch", "Full bonus on solo rungs 6–10. Versus awards half the bonus, rounded up."],
  ["Copy", "Borrows the gap to your highest base rating, up to the listed cap."],
  ["Seal", "Disables the strongest enemy neighbour buff. Equal buffs are resolved in role order."],
  ["Reflect", "Transfers half of the strongest opposing Energy or Aura counter to you, rounded up. Immunity then checks the remaining counters."],
  ["Burst", "Gain the listed bonus against a higher base rating. Lose four points otherwise."],
  ["Giant hunter", "Earn a bonus for each opposing giant, up to two."],
  ["Overwhelm", "A bonus that applies only if this fighter has the highest base rating on your team."],
  ["Underdog", "The reverse: a bonus that applies only if this fighter has the lowest base rating on your team. It makes a cheap fighter worth more than their rating says."],
  ["Series bond", "A bonus for each teammate from the same anime, counting up to two of them. On the solo ladder it is yours alone, like duo synergy."],
  ["Lone wolf", "A bonus that applies only if nobody else on your team is from this fighter's anime."],
  ["Specialist", "A bonus that applies only if this is the one fighter on your team with a named tag. A second fighter with that tag switches it off."],
  ["Hunter", "A bonus against any opponent team that has two or more fighters with a named tag, for example +8 against teams with 2+ giant."],
  ["Catalyst", "Counts twice toward one team combo (see below), so the combo needs one fighter fewer."],
  ["Adaptable", "Guarantees at least +10 from placement even when none of the fighter's tags match the role."],
  ["Aura buff", "Gives a bonus to the fighters in the roles on either side of this one. Roles are ordered Captain, Vice-Captain, Tank, Damage, Support, Support II, Healer, so seating matters."],
  ["Tag projection", "Counts as an extra copy of a tag, for counter calculations only. It never changes the fighter's real tags or role fit."],
  ["Counter immunity", "Cancels the single strongest counter bonus the opponent would otherwise earn against you."],
  ["Rival bonus", "A flat bonus on the solo ladder when facing a specific anime's team."],
];
shell({
  file: "guides/scoring.html", canonical: "/guides/scoring", active: "/guides",
  title: "AnimeVS scoring guide | Role bonuses, combos and counters",
  description: "Work through a team score from base ratings to the final battle. Check signature bonuses, abilities, counters and the solo ladder tie rule.",
  body: `${crumbs(["/", "Home"], ["/guides", "Guides"], [null, "Scoring"])}
<h1>How scoring works</h1>
<p class="lede">A team's score is simple addition on top of each fighter's rating. There is no hidden multiplier on your side, so you can always work out where every point came from. This guide walks through each layer in the order the game applies them.</p>
<h2>1. Base rating</h2>
<p>Every fighter has a rating from ${Math.min(...CHARACTERS.map((c) => c.rating))} to ${Math.max(...CHARACTERS.map((c) => c.rating))}, set by how powerful they are in their own story. It sits next to their tier: <b>SS</b>, <b>S</b>, <b>A</b>, <b>B</b> or <b>C</b>. Currently there are ${TIERS.map((t) => `${byTier[t].length} ${t}`).join(", ")}. Tier also caps how many tags a fighter can carry (${TIERS.map((t) => `${t}: ${TIER_TAG_CAP[t]}`).join(", ")}), so the strongest fighters are also the most versatile.</p>
<h2>2. Role fit</h2>
<p>Each role wants certain tags. When you place a fighter, the game counts how many of their tags the role wants and adds a flat bonus.</p>
${table(["Matching tags", "Result", "Bonus"], [["2 or more", "Perfect fit", "+15"], ["1", "Good fit", "+5"], ["0", "Misfit", "+0"]], ["", "", "n"])}
<p>A misfit is never punished. It just misses out on the bonus.</p>
<h2>3. Signature role</h2>
<p>Every fighter has one role they are known for. Place them there and it always counts as a perfect fit, whatever their tags say, plus a further <b>+10</b>. That is <b>+25</b> over their base rating, every time. Support and Support II count as one signature family, so a Support specialist gets the full +25 in either seat. Anywhere else, the normal tag-fit rules apply.</p>
<div class="box"><b>Worked example: ${esc(exChar.name)}</b> (${esc(exChar.series)}, rating ${exChar.rating}, signature role ${esc(roleName(exChar.role))}).
<ul>
<li>In <b>${esc(exBest.r.name)}</b>: ${exBest.fit.label.toLowerCase()}, ${exBest.fit.bonus >= 0 ? "+" : ""}${exBest.fit.bonus} on top of ${exChar.rating} = <b>${exBest.total}</b>.</li>
<li>In <b>${esc(exWorst.r.name)}</b>: ${exWorst.fit.label.toLowerCase()}, +${exWorst.fit.bonus} on top of ${exChar.rating} = <b>${exWorst.total}</b>.</li>
</ul>
Same fighter, a ${exBest.total - exWorst.total}-point swing from where you seat them.</div>
<h2>4. Abilities</h2>
<p>Every fighter has one ability. There are ${new Set(CHARACTERS.map((c) => c.ability.type)).size} kinds in use:</p>
${table(["Ability type", "What it does"], abilityKinds.map(([a, d]) => [`<b>${a}</b>`, d]))}
<h2>5. Counters</h2>
<p>Your whole team can earn a bonus by out-countering the opponent's tags. This is covered in detail in <a href="/guides/counters">the counter guide</a>. In short: each of 13 relationships, such as Barrier &gt; Element, pays a bonus when your team has more of the winning tag than the opponent has of the losing tag. Rewards start at ${COUNTER_TIERS.situational.one}, ${COUNTER_TIERS.core.one} or ${COUNTER_TIERS.strong.one}, grow by 5 for each extra tag of advantage, and cap at +20.</p>
<h2>6. Duo synergy</h2>
<p>Some fighters have history: parent and child, master and student, sworn rivals, lifelong partners. If both halves of a pairing are on your team, you earn a flat <b>+${DUO_BONUS}</b>, regardless of which roles they hold. The game has ${DUOS.length} pairings across ${new Set(DUOS.map((d) => byId(d[0])?.series)).size} series. Groups of three, like the Shiganshina Trio, count as three pairs and stack to +${DUO_BONUS * 3}.</p>
<p>On the solo ladder, synergy is yours alone, because the ladder teams are canon squads packed with duos and would otherwise run away with it. In Versus, both players get it.</p>
<h2>7. Team combos</h2>
<p>Stack enough fighters who share a tag and the whole team earns a named bonus. A combo pays <b>+${COMBO_BASE}</b> when you reach the number it needs, <b>+${COMBO_STEP}</b> more for each fighter beyond that, up to <b>+${COMBO_MAX}</b>. Common tags need more fighters; rare ones need only two. A fighter with a Catalyst ability counts twice toward their combo.</p>
${table(["Combo", "Tag", "Fighters needed", "Fighters with the tag"], COMBOS.map((k) => [`<b>${esc(k.name)}</b>`, tagChip(k.tag), String(k.need), String(CHARACTERS.filter((c) => c.tags.includes(k.tag)).length)]), ["", "", "n", "n"])}
<p>Several combos can pay at once, and a fighter counts toward every combo their tags belong to. While you build, the board shows which combos are on and which are one fighter short. Like duo synergy, combos are yours alone on the solo ladder; in Versus both teams earn them.</p>
<h2>8. The ladder boost</h2>
<p>On the solo ladder, each opponent team's base score is multiplied by a team-specific factor ranging from <b>${Math.min(...LADDER.map((l) => l.boost))}</b> on rung 1 to <b>${Math.max(...LADDER.map((l) => l.boost))}</b> on rung 10. Stronger squads may need a smaller factor than their predecessors. Your team is never multiplied.</p>
<h2>9. The result</h2>
<p>Your total is the sum of every fighter's rating, fit and ability bonuses, plus any counter, synergy and combo bonus. The higher total wins. In Versus both teams are scored the same way against each other with no boost.</p>
<p>Next: <a href="/guides/counters">the tag counter web</a> or the <a href="/guides/ladder">ladder guide</a>.</p>
${adUnit()}`,
});

// ════════════════════════════════════════════════════════════════════════════
// COUNTERS
// ════════════════════════════════════════════════════════════════════════════
const counterRows = [...COUNTERS].sort((x, y) => tierOrder[x.tier] - tierOrder[y.tier]).map((c) => [
  `<b>${label(c)}</b>`, `${tagChip(c.win)} beats ${tagChip(c.lose)}`, COUNTER_TIERS[c.tier].label, `+${counterReward(c, 1)}`, `+${counterReward(c, 2)}`, `+${counterReward(c, 3)}`, `+${counterReward(c, 4)}`,
]);
shell({
  file: "guides/counters.html", canonical: "/guides/counters", active: "/guides",
  title: "AnimeVS counter chart | Which tags beat each other?",
  description: "Look up every winning tag matchup, see how many tags you need for a bonus and find the fighters who can turn a close battle.",
  body: `${crumbs(["/", "Home"], ["/guides", "Guides"], [null, "Counters"])}
<h1>The tag counter web</h1>
<p class="lede">Every fighter carries tags such as melee, barrier or stealth. Tags are not just labels. There are ${COUNTERS.length} match-ups in which one tag beats another, and a team that has more of the winning tag than the opponent has of the losing one earns a bonus. It is how a lower-rated team beats a stronger one.</p>
<h2>How a counter pays out</h2>
<p>For each relationship, the game compares your count of the winning tag against the opponent's count of the losing tag. If you have more, you earn the edge. Your <em>advantage</em> is the difference. The reward starts at a base set by the relationship's tier (${COUNTER_TIERS.situational.label} ${COUNTER_TIERS.situational.one}, ${COUNTER_TIERS.core.label} ${COUNTER_TIERS.core.one}, ${COUNTER_TIERS.strong.label} ${COUNTER_TIERS.strong.one}), then adds 5 for each extra point of advantage, capped at +20.</p>
${table(["Relationship", "Meaning", "Tier", "Advantage 1", "Advantage 2", "Advantage 3", "Advantage 4+"], counterRows, ["", "", "", "n", "n", "n", "n"])}
<p class="small muted">Counter immunity abilities cancel the opponent's single strongest counter bonus. Tag projection abilities count as an extra copy of a tag for this calculation only.</p>
<h2>What each tag beats, and what beats it</h2>
<p>Use this as a cheat sheet when you can see what the opponent is carrying. The count column is how many of the ${CHARACTERS.length} fighters have the tag, which tells you how easy it is to stack.</p>
${table(["Tag", "Fighters", "Beats", "Weak to"], TAGS.map((t) => [
  tagChip(t), String(tagCounts[t]),
  edgesWhere(t, "win").map((c) => tagChip(c.lose)).join(" ") || '<span class="muted">nothing</span>',
  edgesWhere(t, "lose").map((c) => tagChip(c.win)).join(" ") || '<span class="muted">nothing</span>',
]), ["", "n", "", ""])}
<h2>What the tags mean</h2>
<ul>${TAGS.map((t) => `<li>${tagChip(t)} ${esc(TAG_MEANING[t] || "")}</li>`).join("")}</ul>
<h2>Using counters when you build</h2>
<ul>
<li><b>Count before you commit.</b> One extra copy of a strong-tier tag can be worth more than a handful of rating points. A single point of advantage on a Strong relationship pays +${COUNTER_TIERS.strong.one}.</li>
<li><b>Open a new counter before deepening an old one.</b> The first point of advantage in a match-up pays ${Math.min(...Object.values(COUNTER_TIERS).map((t) => t.one))} to ${Math.max(...Object.values(COUNTER_TIERS).map((t) => t.one))}. Each further point in the same match-up adds only 5, and nothing once it reaches +${counterReward({ tier: "strong" }, 99)}. So a second copy of a tag is worth less than a first copy of a different winning tag.</li>
<li><b>Your weak spot is the tag you lack.</b> A counter is blocked by carrying the losing tag, not by avoiding it. If your team has no melee at all, a single range tag on the other side earns Range &gt; Melee against you. Seven melee fighters cannot be out-counted that way, because the opponent would need eight range tags.</li>
<li><b>Look for what the rival is missing.</b> The cheapest counters are the ones where the opponent has none of the losing tag, since one fighter with the winning tag is then enough. The <a href="/guides/ladder">ladder guide</a> lists those for every rung.</li>
</ul>
${adUnit()}`,
});

// ════════════════════════════════════════════════════════════════════════════
// LADDER
// ════════════════════════════════════════════════════════════════════════════
const rungHtml = LADDER.map((rung) => {
  const chars = rung.team.map(byId);
  const counts = {};
  chars.forEach((c) => c.tags.forEach((t) => (counts[t] = (counts[t] || 0) + 1)));
  const top = Object.entries(counts).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).slice(0, 4);
  // A counter pays when you carry MORE of the winning tag than the rival carries of the
  // losing one. So the counters worth chasing are the ones where the rival has few or
  // none of the losing tag: with none, a single fighter with the winning tag is enough.
  const opps = COUNTERS.map((e) => ({ e, n: counts[e.lose] || 0, need: (counts[e.lose] || 0) + 1 })).filter((x) => x.need <= 3)
    .sort((x, y) => x.need - y.need || counterReward(y.e, 1) - counterReward(x.e, 1) || tagCounts[y.e.win] - tagCounts[x.e.win]).slice(0, 5);
  // The rival's own counters are blocked by carrying enough of the tag they beat.
  const threats = COUNTERS.map((e) => ({ e, n: counts[e.win] || 0 })).filter((x) => x.n > 0 && x.n <= 3)
    .sort((x, y) => counterReward(y.e, 1) - counterReward(x.e, 1) || x.n - y.n).slice(0, 3);
  const rivalClutch = chars.filter((c) => c.ability?.type === "clutch");
  const clutchNote = rung.rung < 6 ? "" : ` ${rung.rung === 6 ? "From this rung up, <b>clutch</b> abilities switch on, for your fighters and for the rival's." : "<b>Clutch</b> abilities are active."}${rivalClutch.length ? ` On this squad that means ${rivalClutch.map((c) => `${esc(c.name)} (+${c.ability.x})`).join(" and ")}.` : ""}`;
  const oppLine = ({ e, n, need }) => (n === 0
    ? `<li><b>${label(e)}</b>: they field no ${e.lose}-tagged fighters, so a single ${e.win} tag earns +${counterReward(e, 1)}. ${tagCounts[e.win]} fighters in the roster have it.</li>`
    : `<li><b>${label(e)}</b>: they field ${n} ${e.lose}-tagged fighter${n === 1 ? "" : "s"}, so ${need} ${e.win} tags earn +${counterReward(e, 1)}.</li>`);
  return `<h2 id="rung-${rung.rung}">Rung ${rung.rung}: ${esc(rung.title)}</h2>
<p><b>${esc(rung.universe)}</b> &middot; opponent boost <b>${rung.boost}</b> &middot; average rating <b>${avg(chars.map((c) => c.rating)).toFixed(1)}</b>.${clutchNote}</p>
${table(["Fighter", "Tier", "Rating", "Tags"], chars.map((c) => [`<b>${esc(c.name)}</b>`, tierBadge(c.tier), String(c.rating), c.tags.map(tagChip).join(" ")]), ["", "", "n", ""])}
<p><b>Their profile:</b> ${top.map(([t, n]) => `${n} &times; ${tagChip(t)}`).join(" ")}.</p>
<p><b>Cheapest counters against them:</b></p>
${opps.length ? `<ul>${opps.map(oppLine).join("")}</ul>` : `<p class="muted">This squad covers every losing tag at least three times over, so no counter comes cheaply here.</p>`}
${threats.length ? `<p><b>Their counters you can block:</b> ${threats.map(({ e, n }) => `${label(e)} (they have ${n} ${e.win}; carry ${n} ${e.lose} tag${n === 1 ? "" : "s"} and it pays them nothing)`).join("; ")}.</p>` : ""}`;
}).join("\n");
shell({
  file: "guides/ladder.html", canonical: "/guides/ladder", active: "/guides",
  title: "AnimeVS ladder guide | All 10 teams and how to beat them",
  description: "Scout every rival from Slayers & Demons to Cosmic Rivals. Compare each team's tags, scoring multiplier and affordable counter picks.",
  body: `${crumbs(["/", "Home"], ["/guides", "Guides"], [null, "Ladder"])}
<h1>The 10-rung ladder</h1>
<p class="lede">In Spin and Draft, your team climbs ten opponent teams in a fixed order. Each is a hand-picked squad of seven well-known fighters from a single anime, and each has its own multiplier. You keep climbing until you lose a fight or clear the top.</p>
<p>The ladder is hard on purpose. In testing, random teams that fit the budget stall around the middle and almost none clear all ten; the measured figures are in <a href="/guides/common-mistakes">Six mistakes that end runs early</a>. A team built carefully inside the ${BUDGET}-credit Draft budget can clear every rung, so the top is reachable but earned.</p>
<div class="box gold"><b>How opponents are scored:</b> the rival fills seven distinct roles, maximising total placement points. The squad's base score is then multiplied by the rung's boost (shown below), and its clutch abilities switch on from rung 6 just as yours do. Ladder squads do not earn duo synergy, but you do. Your team is never multiplied.</div>
${table(["Rung", "Opponent", "Anime", "Boost"], LADDER.map((r) => [String(r.rung), `<a href="#rung-${r.rung}">${esc(r.title)}</a>`, esc(r.universe), String(r.boost)]), ["n", "", "", "n"])}
${adUnit()}
${rungHtml}
<h2>General advice for the climb</h2>
<ul>
<li><b>Rungs 1 to 3 are the proving ground.</b> Most teams that fail early fail because they ignored role fit. Check every placement.</li>
<li><b>The middle is where most runs end.</b> Rival scores step up there while the counters an average team happens to carry stop paying. Check the cheapest counters for rungs 5 to 7 before you draft.</li>
<li><b>Rungs 6 to 10 reward clutch abilities</b> and duo synergy. These are the rungs where an extra +${DUO_BONUS} or +25 decides the fight. Remember the rival's clutch fighters gain too.</li>
${LADDER[LADDER.length - 1].boost === LADDER[LADDER.length - 2].boost ? `<li><b>The last two rungs share the highest boost.</b> There is no soft landing at the top.</li>` : ""}
</ul>
<p><a class="cta" href="/">Climb the ladder</a></p>`,
});

// ════════════════════════════════════════════════════════════════════════════
// BUDGET STRATEGY
// ════════════════════════════════════════════════════════════════════════════
const tierStats = TIERS.map((t) => [tierBadge(t), String(byTier[t].length), avg(byTier[t].map((c) => c.cost)).toFixed(1), avg(byTier[t].map((c) => c.rating)).toFixed(1), (avg(byTier[t].map((c) => c.rating)) / avg(byTier[t].map((c) => c.cost))).toFixed(1)]);
const valueOf = (c) => c.rating / c.cost;
const bestValue = [...CHARACTERS].filter((c) => c.rating >= 80).sort((x, y) => valueOf(y) - valueOf(x) || y.rating - x.rating).slice(0, 15);
const priciest = [...CHARACTERS].sort((x, y) => valueOf(x) - valueOf(y) || x.rating - y.rating).slice(0, 12);
const vrow = (c) => [`<b>${esc(c.name)}</b><br><span class="muted small">${esc(c.series)}</span>`, tierBadge(c.tier), String(c.rating), String(c.cost), valueOf(c).toFixed(1), esc(roleName(c.role))];
shell({
  file: "guides/budget-strategy.html", canonical: "/guides/budget-strategy", active: "/guides",
  title: "AnimeVS budget picks | Spend 50 credits across seven seats",
  description: "Compare fighter ratings per credit, see how the draft reserve works and decide where to save or spend in live auctions.",
  body: `${crumbs(["/", "Home"], ["/guides", "Guides"], [null, "Budget strategy"])}
<h1>Budget strategy for Draft and Auction</h1>
<p class="lede">Draft gives you ${BUDGET} credits for seven fighters. Auction gives you $${AUCTION_BUDGET}. They use the same scale, so a fighter's credit cost is a good guide to what they are worth in an auction too. This guide shows where the bargains are, using the game's real numbers.</p>
<h2>What each tier costs</h2>
${table(["Tier", "Fighters", "Average cost", "Average rating", "Rating per credit"], tierStats, ["", "n", "n", "n", "n"])}
<p>Seven fighters on ${BUDGET} credits works out to about ${(BUDGET / PICKS).toFixed(1)} each. You cannot afford seven SS-tier fighters. A winning team is a few stars surrounded by well-chosen, cheaper fighters who fit their roles.</p>
<h2>Best value: strong fighters for the price</h2>
<p>Fighters rated 80 or higher, ranked by rating per credit. These are the ones that let you spend elsewhere.</p>
${table(["Fighter", "Tier", "Rating", "Cost", "Per credit", "Signature role"], bestValue.map(vrow), ["", "", "n", "n", "n", ""])}
${adUnit()}
<h2>Priciest for what you get</h2>
<p>These cost the most relative to their rating. That is not a reason to avoid them, since abilities, tags and duo partners matter beyond the number, but they should have a clear job on your team.</p>
${table(["Fighter", "Tier", "Rating", "Cost", "Per credit", "Signature role"], priciest.map(vrow), ["", "", "n", "n", "n", ""])}
<h2>Draft tips</h2>
<ul>
<li><b>Fit is worth a star's price.</b> A perfect fit in the signature role adds +25. A cheaper fighter in the right seat can outscore a more expensive one in the wrong seat.</li>
<li><b>Plan for duos.</b> A pairing is worth +${DUO_BONUS}, which is more than the gap between many neighbouring fighters. If one half comes up cheaply, look for the other.</li>
<li><b>Don't blow the budget early.</b> The reserve rule stops you getting stuck, but the cheapest fighters are far weaker than average. Leave room for at least one or two mid-priced picks.</li>
<li><b>Use rerolls on bad boards, not good ones.</b> Two rerolls per run are for draws where nothing fits.</li>
</ul>
<h2 id="auction">Auction tips</h2>
<p>In the live Auction, a fighter is on offer to both players and only one can have them. That changes the maths in a few ways. For the full rules and prices from simulated auctions, see the <a href="/guides/auction-strategy">Auction strategy guide</a>.</p>
<ul>
<li><b>Anchor to the credit cost.</b> It is a fair-price guide on the same scale as your $${AUCTION_BUDGET}. Paying well over it for a fighter needs a reason, such as a perfect fit or a duo partner you already hold.</li>
<li><b>Every win is also a denial.</b> A fighter you buy is gone from your rival for good. Sometimes pushing the price up on a fighter you don't want hurts them by draining their money. Be careful: it can leave you holding the fighter.</li>
<li><b>The reserve rule shapes late bidding.</b> Each player always keeps $1 back for every slot still to fill after the one being bid on. That reserve starts at $6 and falls to nothing as your team fills, so the most you can bid on one fighter is your money minus the reserve.</li>
<li><b>If your rival cannot raise, the lot sells at once.</b> A bid they cannot beat ends it immediately, and matching the most they could bid is enough; you do not need to go a dollar over. Knowing their remaining money tells you when a modest bid will do.</li>
<li><b>Passing is a move.</b> If you are the top bidder and your rival passes, the fighter is yours at that price, so you can pick up value when they are conserving money. With no bid yet, a pass is only a pass: the lot goes unsold if you both pass.</li>
<li><b>Think about roles as you win.</b> You must place each fighter straight away, so the role fit hints on the placement buttons are part of your decision to bid.</li>
</ul>
<p><a class="cta" href="/">Try a Draft run</a></p>`,
});

// ════════════════════════════════════════════════════════════════════════════
// CHARACTER DATABASE
// ════════════════════════════════════════════════════════════════════════════
const sections = SERIES.map((s) => {
  const list = CHARACTERS.filter((c) => c.series === s).sort((x, y) => y.rating - x.rating || (x.name < y.name ? -1 : 1));
  return `<section class="series" id="${slug(s)}"><h2>${esc(s)} <span class="muted small">${list.length} fighters</span></h2>
${table(["Fighter", "Tier", "Rating", "Cost", "Signature role", "Tags", "Ability"], list.map((c) => [
    `<b>${esc(c.name)}</b>`, tierBadge(c.tier), String(c.rating), String(c.cost), esc(roleName(c.role)), c.tags.map(tagChip).join(" "),
    c.ability ? `<b>${esc(c.ability.name)}</b><br><span class="muted small">${esc(abilityText(c.ability))}</span>` : "",
  ]), ["", "", "n", "n", "", "", ""]).replace("<tr>", "<tr class=\"hdr\">")}</section>`;
}).join("\n");
shell({
  file: "characters.html", canonical: "/characters", active: "/characters", wide: true,
  title: "Character database", description: `All ${CHARACTERS.length} fighters in animeVS across ${SERIES.length} anime: tier, rating, credit cost, tags, signature role and ability. Search and filter by name, series, tag or tier.`,
  body: `${crumbs(["/", "Home"], [null, "Characters"])}
<h1>Character database</h1>
<p class="lede">All ${CHARACTERS.length} fighters in animeVS, across ${SERIES.length} anime. Search by name, series or tag, or filter by tier.</p>
<p>Ratings come from each fighter's in-story power and feats, hand-tuned and then checked against the game's balance tests so that no single fighter breaks the ladder. They are judgement calls, not official rankings, and the roster is revised over time. Tags and signature roles follow how each fighter is best known. Cost is their price in Draft and a guide price in Auction. For how these numbers combine, see <a href="/guides/scoring">How scoring works</a>.</p>
<div class="filters">
<input type="search" id="q" placeholder="Search name, series or tag…" aria-label="Search fighters">
<select id="tier" aria-label="Filter by tier"><option value="">All tiers</option>${TIERS.map((t) => `<option>${t}</option>`).join("")}</select>
</div>
<div class="jump">${SERIES.map((s) => `<a href="#${slug(s)}">${esc(s)}</a>`).join("")}</div>
<p id="count" class="muted small" style="margin-top:14px" aria-live="polite"></p>
${adUnit()}
${sections}
<script>
(function(){
  var q=document.getElementById('q'),t=document.getElementById('tier'),c=document.getElementById('count');
  var rows=[].slice.call(document.querySelectorAll('section.series tbody tr'));
  function run(){
    var s=q.value.trim().toLowerCase(),tv=t.value,n=0;
    document.querySelectorAll('section.series').forEach(function(sec){
      var head=sec.querySelector('h2').textContent.toLowerCase(),any=false;
      sec.querySelectorAll('tbody tr').forEach(function(r){
        var ok=(!s||r.textContent.toLowerCase().indexOf(s)>-1||head.indexOf(s)>-1)&&(!tv||r.children[1].textContent.trim()===tv);
        r.style.display=ok?'':'none'; if(ok){any=true;n++;}
      });
      sec.style.display=any?'':'none';
    });
    c.textContent=n+' fighter'+(n===1?'':'s')+' shown';
  }
  q.addEventListener('input',run);t.addEventListener('change',run);run();
})();
</script>`,
});

// ════════════════════════════════════════════════════════════════════════════
// ABOUT / PRIVACY / CONTACT
// ════════════════════════════════════════════════════════════════════════════
shell({
  file: "about.html", canonical: "/about", active: "/about",
  title: "About animeVS, the anime team-drafting game", description: "About animeVS: a free, independent anime team-drafting game. What it is, how it is built, how the ratings are decided and how to support it.",
  body: `${crumbs(["/", "Home"], [null, "About"])}
<h1>About animeVS</h1>
<p class="lede">animeVS is a free browser game about building the best seven-fighter anime team. It is made and run by one independent developer, with no studio, no publisher and no account system.</p>
<h2>What it is</h2>
<p>You draft a squad from ${CHARACTERS.length} fighters across ${SERIES.length} series, place each into one of seven roles, and see how far the team climbs a ten-rung ladder of anime dynasties. You can also challenge a friend in a live room, either building blind or bidding against each other in an auction, or try the daily guess-the-character puzzle. The idea came from basketball's "82-0" team-building games: a deterministic game where the same team always gets the same result, so every win comes from your choices rather than dice.</p>
<h2>Deterministic by design</h2>
<p>There is no randomness in scoring. Randomness only appears when fighters are drawn. Once you have a team, the result is pure arithmetic that the <a href="/guides/scoring">scoring guide</a> lays out in full. That is what makes the game worth analysing: you can reason about why a team won.</p>
<h2>How the ratings are decided</h2>
<p>Ratings reflect each fighter's power in their own story. They are hand-tuned, then run through automated balance tests: well over a thousand random teams are sent up the ladder and fewer than one in twenty may clear it, a well-built team must still be able to, no calculation may produce an invalid number, and live auctions are simulated bot against bot to check they always finish fairly. These are judgement calls and fans will disagree. Tell us where you think a fighter is mis-rated through the Feedback button in the game.</p>
<h2>Built with</h2>
<p>animeVS is a React and Vite web app. Live rooms use a small Supabase database. The guides and character pages on this site are generated from the same data file the game runs on, so they always match the game.</p>
<h2>Fan project notice</h2>
<p>animeVS is an unofficial fan project made for enjoyment. All characters, names and series belong to their respective creators, studios and rights holders. This site is not affiliated with, endorsed by or sponsored by any of them. No official artwork is used. If you are a rights holder and have a concern, please get in touch through the <a href="/contact">contact page</a> and it will be looked at promptly.</p>
<h2>Supporting the project</h2>
<p>The game is free. If you enjoy it, you can <a href="${SITE.kofi}" rel="noopener">support the developer on Ko-fi</a>. Some content pages on this site may show advertising; the game screens never do.</p>
<p><a class="cta" href="/">Play animeVS</a></p>`,
});

shell({
  file: "privacy.html", canonical: "/privacy", active: "",
  title: "Privacy policy", description: "How animeVS handles data: no accounts, what is stored in your browser, what live rooms store, analytics, the feedback form and Google advertising.",
  body: `${crumbs(["/", "Home"], [null, "Privacy"])}
<h1>Privacy policy</h1>
<p class="muted">Last updated: ${SITE.updated}</p>
<p class="lede">The short version: animeVS has no accounts and never requires your name or email. This page explains everything that is stored or shared, so you can decide what you are comfortable with.</p>
<h2>What is stored in your browser</h2>
<p>The game saves a few things on your own device, using your browser's local storage and session storage, so it can remember you between visits. These are not sent to us:</p>
<ul>
<li>Whether you have already seen each mode's how-to-play pop-up.</li>
<li>Your Daily puzzle progress and streak.</li>
<li>Your record from Spin and Draft runs: rank, XP, best rung, season totals, badges and the eight most recent solo finishes per ladder version. Visit and solo streaks use UTC dates. Fast spins are a local preference.</li>
<li>When the Ko-fi support message was last shown, so it does not appear too often.</li>
<li>While you are in a live room, which seat you hold and which fighters you have placed, plus your current Blind Draft fighter and rerolls, so a page reload does not lose your place. A rematch shares a fresh room code with listeners in the previous room. The seat is held with a random key made up by your browser tab; it is sent to the room database only to prove the seat is yours, and it says nothing about you.</li>
</ul>
<p>You can clear all of this at any time from your browser's site-data settings.</p>
<h2>Live Versus rooms</h2>
<p>When you create or join a live room, the game stores a room record in a hosted database (Supabase). It contains a six-character room code, the state of the game (which fighters were bid on, the prices, the locked teams) and a timestamp. Alongside it the database keeps a scrambled copy (a hash) of each player's random seat key, so that only the two players can change the room. None of this contains names, emails or other personal information. Rooms are intended to be short-lived and are removed periodically.</p>
<h2 id="analytics">Analytics and gameplay choices</h2>
<p>We measure page views on the game and the reading pages. Our analytics filters remove query strings and fragments from the page URL, including shared results and room links.</p>
<button class="cta" id="analytics-choice" type="button">Turn off page analytics</button>
<span id="analytics-status" role="status"></span>
<script>
(function(){
 const btn=document.getElementById("analytics-choice"),msg=document.getElementById("analytics-status");
 function display(){btn.textContent=localStorage.getItem("avs-no-analytics")==="yes"?"Turn on page analytics":"Turn off page analytics"}
 function unavailable(){btn.disabled=true;msg.textContent="Browser storage is unavailable."}
 try{display()}catch{unavailable()}
 btn.onclick=()=>{try{
 localStorage.setItem("avs-no-analytics",localStorage.getItem("avs-no-analytics")==="yes"?"no":"yes");
 display();msg.textContent="Choice saved on this browser.";
 }catch{unavailable()}};
})();
</script>
<p>The game saves activity totals and the first play date on this browser. The Community panel lets you clear those totals. Sessions begin with a gameplay action such as spinning, placing, bidding or guessing. Resuming and playing again starts another session. We ignore unfinished visits shorter than two seconds. Time stops while hidden or after a minute without input, with a one-hour cap. Live matches count each participating browser separately.</p>
<p>Sharing gameplay is separate and off by default. If enabled under <a href="/#community">Community</a>, a session sends its mode, completion flag, active seconds and whether this browser played on a previous UTC day to Supabase. The counter only stores daily sums by mode. No player identifier, team, guess or room code is included in the summary. Hosting providers may process network information to deliver requests. Only the previous 30 full days are displayed, with at least ten sessions per mode. Older totals expire on the next submission. Reports are voluntary and may be incomplete or inaccurate. Turn sharing off at any time to stop new contributions.</p>
<p>We use Vercel Web Analytics and Vercel Speed Insights to understand how many people visit and how fast the site loads. These collect aggregated page-view and performance information such as the page visited, referrer, country, browser and device type. They are designed not to use cookies or to track individuals across sites.</p>
<h2>The feedback form</h2>
<p>If you use Feedback in the game, what you type is sent through the Web3Forms service to the developer's inbox, along with the mode you were in. Only include contact details if you want a reply.</p>
<h2>Advertising</h2>
<p>Some content pages on this site (guides and the character database) may show ads served by Google AdSense. No ad units are placed on the game screens. Google's advertising script is loaded on every page of the site, including the game page, so that Google can review the site and serve those ads; that script is Google's and may set or read cookies. Third-party vendors, including Google, use cookies to serve ads based on a user's prior visits to this and other websites. Google's use of advertising cookies enables it and its partners to serve ads to you based on your visit to this site and/or other sites on the internet.</p>
<ul>
<li>You can opt out of personalised advertising at <a href="https://adssettings.google.com" rel="noopener">Google Ads Settings</a>, or at <a href="https://www.aboutads.info" rel="noopener">aboutads.info</a>.</li>
<li>You can read how Google uses information from sites that use its services at <a href="https://policies.google.com/technologies/partner-sites" rel="noopener">policies.google.com/technologies/partner-sites</a>.</li>
<li>Where required, such as in the UK and EEA, a consent message lets you choose whether cookies are used for ads.</li>
</ul>
<h2>Companies that handle data for this site</h2>
<p>Like any website, this one cannot be shown to you without your browser connecting to the services that run it, and each of them necessarily sees your IP address and basic browser details when it does:</p>
<ul>
<li><b>Vercel</b> hosts the site and provides the analytics described above.</li>
<li><b>Supabase</b> stores live Versus rooms and carries the live updates between the two players while a room is open.</li>
<li><b>Web3Forms</b> delivers the feedback form, only if you send feedback. An email address is optional and is used only to reply.</li>
<li><b>Google</b> provides the advertising script described above.</li>
</ul>
<p>The fonts are served from this site itself, not from a font service. Tapping the Ko-fi support link takes you to Ko-fi, which has its own privacy policy.</p>
<h2>Children</h2>
<p>animeVS is a general-audience game and is not directed at children under 13. We do not knowingly collect personal information from children.</p>
<h2>Your rights</h2>
<p>If you are in the UK or EEA you have rights over personal data held about you, including access, correction and deletion. Because the game does not collect personal identifiers, there is usually nothing to look up, but you can ask${SITE.contactEmail ? ` by email at <a href="mailto:${esc(SITE.contactEmail)}">${esc(SITE.contactEmail)}</a> or` : ""} through the <a href="/contact">contact page</a>.</p>
<h2>Contact</h2>
<p>Questions about this policy or about your data can be sent${SITE.contactEmail ? ` to <a href="mailto:${esc(SITE.contactEmail)}">${esc(SITE.contactEmail)}</a>, or` : ""} through the <a href="/contact">contact page</a>.</p>
<h2>Changes</h2>
<p>If this policy changes, the date at the top will change with it.</p>`,
});

const faq = [
  ["Why is my favourite fighter rated so low?", "Ratings are the developer's judgement of in-story power, tuned so the ladder stays fair. Tell us your case through the Feedback button in the game; balance suggestions are read and often acted on."],
  ["Can you add a character or anime?", `Requests are welcome. Roster additions need tags, a signature role, an ability and a balanced rating, so they are added in batches. The roster currently has ${CHARACTERS.length} fighters across ${SERIES.length} series.`],
  ["Does the game save my progress?", "A run in progress is not saved if you leave it. Your record (rank, XP, best rung and run counts) and your Daily streak are kept in your browser, and any finished result can be shared as a link."],
  ["How do I play with a friend?", "Open Versus, choose Auction or Blind Draft, create a room and send them the invite link. They join on their own device."],
  ["Is it really free?", "Yes. There are no accounts, no paywalls and no in-game purchases. Optional support is through Ko-fi."],
  ["Is animeVS official?", "No. It is an independent fan project and is not affiliated with any anime studio, publisher or rights holder."],
];
shell({
  file: "contact.html", canonical: "/contact", active: "",
  jsonLd: { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, an]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: an } })) },
  title: "Contact animeVS and FAQ", description: "How to contact the animeVS developer about bugs, balance, character requests and rights-holder enquiries, plus answers to common questions.",
  body: `${crumbs(["/", "Home"], [null, "Contact"])}
<h1>Contact</h1>
<p class="lede">The quickest way to reach the developer is the <b>Feedback</b> button at the top of the game. It lets you send a bug report, a suggestion or a balance comment in a few taps.</p>
<ul>
<li><b>Bugs, suggestions and balance feedback:</b> open <a href="/">the game</a> and tap Feedback.</li>
<li><b>Support the project:</b> <a href="${SITE.kofi}" rel="noopener">Ko-fi</a>.</li>
${SITE.contactEmail ? `<li><b>Email:</b> <a href="mailto:${esc(SITE.contactEmail)}">${esc(SITE.contactEmail)}</a></li>` : ""}
<li><b>Rights holders and copyright concerns:</b> ${SITE.contactEmail ? `email <a href="mailto:${esc(SITE.contactEmail)}">${esc(SITE.contactEmail)}</a>, or ` : ""}use Feedback and choose a category that fits, mentioning that it concerns content or rights. These are looked at promptly.</li>
</ul>
<h2>Frequently asked questions</h2>
${faq.map(([q, an]) => `<h3>${esc(q)}</h3><p>${esc(an)}</p>`).join("")}`,
});

// ════════════════════════════════════════════════════════════════════════════
// SHARED ANALYSIS HELPERS (used by the tier list, synergy and auction guides)
// ════════════════════════════════════════════════════════════════════════════
// Use exactly the same seat values as the game.
const fitIn = seatRating;

const ROLE_IDS = ROLES.map((r) => r.id);
const PERMS = (() => {
  const out = [];
  const go = (rest, acc) => { if (!rest.length) { out.push(acc); return; } rest.forEach((x, i) => go([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, x])); };
  go(ROLE_IDS, []);
  return out;
})();
// Best one-to-one role assignment for seven fighters (all 5,040 orders checked).
function assignRoles(chars) {
  let best = null, bestScore = -1;
  for (const perm of PERMS) {
    let sc = 0;
    for (let i = 0; i < 7; i++) sc += fitIn(chars[i], perm[i]);
    if (sc > bestScore) { bestScore = sc; best = perm; }
  }
  return chars.map((c, i) => ({ character: c, roleId: best[i] }));
}
function ladderReach(team) {
  let reached = 0, margin = 0;
  for (const r of LADDER) {
    const res = resolveRung(team, r);
    margin += res.me.total - res.them.total;
    if (res.cleared && reached === r.rung - 1) reached = r.rung;
  }
  return { reached, margin };
}
const seriesOf = (id) => byId(id)?.series;
const pairKey = (x, y) => [x, y].sort().join("~");
const PAIRS = new Set(DUOS.map(([x, y]) => pairKey(x, y)));
const nameList = (cs) => cs.map((c) => esc(c.name)).join(", ");
const fmt1 = (n) => (Math.round(n * 10) / 10).toFixed(1);

// ════════════════════════════════════════════════════════════════════════════
// TIER LIST + BEST BY ROLE
// ════════════════════════════════════════════════════════════════════════════
{
  const top10 = [...CHARACTERS].sort((x, y) => y.rating - x.rating || x.cost - y.cost || (x.name < y.name ? -1 : 1)).slice(0, 10);
  const roleTables = ROLES.map((r) => {
    const ranked = [...CHARACTERS].map((c) => ({ c, v: fitIn(c, r.id) })).sort((x, y) => y.v - x.v || x.c.cost - y.c.cost);
    const top = ranked.slice(0, 5);
    const budget = ranked.find((x) => x.c.cost <= 5);
    return `<h3 id="role-${r.id}">${esc(r.name)} <span class="muted small">wants ${r.wants.map(tagChip).join(" ")}</span></h3>
${table(["#", "Fighter", "Tier", "Base", "In this role", "Cost"], top.map((x, i) => [String(i + 1), `<b>${esc(x.c.name)}</b><br><span class="muted small">${esc(x.c.series)}</span>`, tierBadge(x.c.tier), String(x.c.rating), `<b>${x.v}</b>`, String(x.c.cost)]), ["n", "", "", "n", "n", "n"])}
${budget ? `<p class="small">Budget pick (5 credits or less): <b>${esc(budget.c.name)}</b> (${esc(budget.c.series)}) at <b>${budget.v}</b> in this role for ${budget.c.cost} credits.</p>` : ""}`;
  }).join("\n");
  const clutch = CHARACTERS.filter((c) => c.ability?.type === "clutch").sort((x, y) => (y.ability.x || 0) - (x.ability.x || 0) || y.rating - x.rating);
  const overwhelm = CHARACTERS.filter((c) => c.ability?.type === "overwhelm").sort((x, y) => y.rating - x.rating);
  const tierLists = TIERS.map((t) => {
    const list = [...byTier[t]].sort((x, y) => y.rating - x.rating || (x.name < y.name ? -1 : 1));
    return `<h3>${tierBadge(t)} tier <span class="muted small">${list.length} fighters, ratings ${Math.min(...list.map((c) => c.rating))}–${Math.max(...list.map((c) => c.rating))}, costs ${Math.min(...list.map((c) => c.cost))}–${Math.max(...list.map((c) => c.cost))}</span></h3>
<p>${list.map((c) => `${esc(c.name)} <span class="muted">${c.rating}</span>`).join(" · ")}</p>`;
  }).join("\n");
  const bigSwing = [...CHARACTERS].map((c) => {
    const vals = ROLE_IDS.map((rid) => fitIn(c, rid));
    return { c, best: Math.max(...vals), worst: Math.min(...vals) };
  }).sort((x, y) => (y.best - y.worst) - (x.best - x.worst) || y.c.rating - x.c.rating).slice(0, 6);
  shell({
    file: "guides/tier-list.html", canonical: "/guides/tier-list", active: "/guides",
  title: "AnimeVS tier list | Top fighters for all seven roles",
  description: "Compare the top five fighters in each role, check budget alternatives and find clutch picks for Cursed Elite and the late ladder.",
  body: `${crumbs(["/", "Home"], ["/guides", "Guides"], [null, "Tier list"])}
<h1>Tier list and best picks by role</h1>
<p class="lede">A raw tier list only tells you who is strongest on paper. In animeVS a fighter's real value depends on the seat you give them, so this page ranks fighters both ways: by base rating, and by what they actually score in each of the seven roles.</p>
<p>Every number here is calculated from the game's live data each time the site is built, so it always matches what you see in a run. For how role fit and signature bonuses are added, see <a href="/guides/scoring">How scoring works</a>.</p>
<h2>The top ten by base rating</h2>
${table(["#", "Fighter", "Series", "Tier", "Rating", "Cost", "Signature role"], top10.map((c, i) => [String(i + 1), `<b>${esc(c.name)}</b>`, esc(c.series), tierBadge(c.tier), String(c.rating), String(c.cost), esc(roleName(c.role))]), ["n", "", "", "", "n", "n", ""])}
<p>The top of the roster is crowded: several fighters share the highest ratings, and the gap between first and tenth is only ${top10[0].rating - top10[9].rating} point${top10[0].rating - top10[9].rating === 1 ? "" : "s"}. Role placement alone is worth up to +25, so the order of this table is far less important than it looks.</p>
<h2>Best picks for each role</h2>
<p>"In this role" is base rating plus the role-fit bonus (+15 for two or more matching tags, +5 for one), the +10 signature bonus where it applies, and any ability that only works in that seat. Counters, duo synergy and ladder-only bonuses are left out because they depend on the rest of your team and the opponent.</p>
${roleTables}
${adUnit()}
<h2>Fighters whose seat matters most</h2>
<p>These fighters have the biggest gap between their best and worst role. Misplace them and you throw away more points than anyone else.</p>
${table(["Fighter", "Best role score", "Worst role score", "Swing"], bigSwing.map((x) => [`<b>${esc(x.c.name)}</b><br><span class="muted small">best as ${esc(roleName(x.c.role))}</span>`, String(x.best), String(x.worst), `+${x.best - x.worst}`]), ["", "n", "n", "n"])}
<h2>Clutch picks for rungs 6 to 10</h2>
<p>Clutch abilities give the full bonus on rungs 6 to 10 and half, rounded up, in Versus. If your team keeps falling at Cursed Elite or Soul Society, these are the fighters to look for.</p>
${table(["Fighter", "Tier", "Rating", "Clutch bonus", "Cost"], clutch.map((c) => [`<b>${esc(c.name)}</b><br><span class="muted small">${esc(c.ability.name)}</span>`, tierBadge(c.tier), String(c.rating), `+${c.ability.x || 0}`, String(c.cost)]), ["", "", "n", "n", "n"])}
${overwhelm.length ? `<p>A different kind of power spike: <b>overwhelm</b> abilities pay out only if that fighter is the highest-rated member of your team. ${overwhelm.length} fighters have one (${nameList(overwhelm.slice(0, 6))}${overwhelm.length > 6 ? " and others" : ""}), so they shine as the star of a budget team and do nothing beside a stronger captain.</p>` : ""}
<h2>Every tier at a glance</h2>
${tierLists}
<h2>How to use this list</h2>
<ul>
<li><b>In Spin</b>, you can't choose who lands, so use the role tables to decide where each fighter goes. The best seat is often not the obvious one.</li>
<li><b>In Draft</b>, a budget pick that fits its seat is often worth more than a star in the wrong one. Compare "In this role" against the cost.</li>
<li><b>In Auction</b>, use the role tables to judge how much a fighter is worth to <em>your</em> empty seats, not just their rating. See <a href="/guides/auction-strategy">Auction strategy</a>.</li>
</ul>
<p>Ratings are judgement calls based on each fighter's feats in their own story, tuned by automated balance tests. Disagree with one? Tell us through the Feedback button in the game. Full stats for every fighter are in the <a href="/characters">character database</a>.</p>
<p><a class="cta" href="/">Build a team</a></p>`,
  });
}

// ════════════════════════════════════════════════════════════════════════════
// SYNERGY PAIRS + SINGLE-ANIME SQUADS
// ════════════════════════════════════════════════════════════════════════════
{
  const pairs = DUOS.map(([x, y, lab, kind]) => ({ a: byId(x), b: byId(y), lab, kind })).filter((p) => p.a && p.b);
  const bySeries = SERIES.map((sr) => ({ sr, n: CHARACTERS.filter((c) => c.series === sr).length, p: pairs.filter((p) => p.a.series === sr).length })).sort((x, y) => y.p - x.p || (x.sr < y.sr ? -1 : 1));
  const cheap = [...pairs].sort((x, y) => (x.a.cost + x.b.cost) - (y.a.cost + y.b.cost) || (y.a.rating + y.b.rating) - (x.a.rating + x.b.rating)).slice(0, 12);
  const strong = [...pairs].sort((x, y) => (y.a.rating + y.b.rating) - (x.a.rating + x.b.rating)).slice(0, 10);
  const degree = {};
  for (const p of pairs) { degree[p.a.id] = (degree[p.a.id] || 0) + 1; degree[p.b.id] = (degree[p.b.id] || 0) + 1; }
  const hubs = Object.entries(degree).sort((x, y) => y[1] - x[1] || byId(y[0]).rating - byId(x[0]).rating).slice(0, 8).map(([id, n]) => ({ c: byId(id), n }));
  // groups of three where all three pairs exist (+36)
  const trios = [];
  const ids = [...new Set(pairs.flatMap((p) => [p.a.id, p.b.id]))].sort();
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    if (!PAIRS.has(pairKey(ids[i], ids[j]))) continue;
    for (let k = j + 1; k < ids.length; k++) {
      if (PAIRS.has(pairKey(ids[i], ids[k])) && PAIRS.has(pairKey(ids[j], ids[k]))) trios.push([ids[i], ids[j], ids[k]].map(byId));
    }
  }
  trios.sort((x, y) => x.reduce((s, c) => s + c.cost, 0) - y.reduce((s, c) => s + c.cost, 0));

  // Single-anime squads: for every series, the best seven it can field inside the Draft
  // budget (every legal combination is checked), seated optimally, then sent up the ladder.
  const mono = SERIES.map((sr) => {
    const pool = CHARACTERS.filter((c) => c.series === sr);
    if (pool.length < PICKS) return { sr, note: `only ${pool.length} fighter${pool.length === 1 ? "" : "s"} in the roster` };
    const cands = [];
    const pick = (start, chosen, cost) => {
      if (chosen.length === PICKS) {
        let duos = 0;
        for (let i = 0; i < PICKS; i++) for (let j = i + 1; j < PICKS; j++) if (PAIRS.has(pairKey(chosen[i].id, chosen[j].id))) duos++;
        cands.push({ chosen, cost, proxy: chosen.reduce((s2, c) => s2 + c.rating, 0) + duos * DUO_BONUS });
        return;
      }
      for (let i = start; i < pool.length; i++) {
        const c = pool[i];
        if (cost + c.cost > BUDGET) continue;
        pick(i + 1, [...chosen, c], cost + c.cost);
      }
    };
    pick(0, [], 0);
    if (!cands.length) return { sr, note: `its seven cheapest fighters cost ${pool.map((c) => c.cost).sort((x, y) => x - y).slice(0, 7).reduce((s2, x) => s2 + x, 0)} credits, over the ${BUDGET}-credit budget` };
    cands.sort((x, y) => y.proxy - x.proxy);
    let best = null;
    for (const cand of cands.slice(0, 30)) {
      const team = assignRoles(cand.chosen);
      const r = ladderReach(team);
      const score = r.reached * 1e5 + r.margin;
      if (!best || score > best.score) best = { team, cost: cand.cost, duos: activeDuos(team).length, ...r, score };
    }
    return { sr, ...best };
  });
  const ranked = mono.filter((m) => m.team).sort((x, y) => y.reached - x.reached || y.margin - x.margin);
  const blocked = mono.filter((m) => !m.team);
  const top = ranked[0];
  const fullClears = ranked.filter((m) => m.reached === LADDER.length);
  shell({
    file: "guides/synergy.html", canonical: "/guides/synergy", active: "/guides",
  title: "AnimeVS synergy guide | Best duos, trios and budget pairs",
  description: "Find every duo bonus, compare low-cost pairs and see which single-series teams can clear the ladder within a 50-credit budget.",
  body: `${crumbs(["/", "Home"], ["/guides", "Guides"], [null, "Synergy"])}
<h1>Synergy pairs and single-anime squads</h1>
<p class="lede">Put both halves of a famous pairing on your team (family, master and student, rivals, partners) and the team earns a flat <b>+${DUO_BONUS}</b>. There are ${pairs.length} of these pairings across ${bySeries.filter((x) => x.p).length} series. This guide shows which ones are cheap, which ones stack, and whether building around one anime is a real strategy.</p>
<p>Seats don't matter for synergy: both fighters just have to be on the team. Ladder opponents never earn synergy, so on the solo ladder it is purely your advantage. Rules in full: <a href="/guides/scoring">How scoring works</a>.</p>
<h2>Which anime have the most pairs</h2>
${table(["Series", "Fighters", "Synergy pairs"], bySeries.map((x) => [esc(x.sr), String(x.n), String(x.p)]), ["", "n", "n"])}
<h2>The cheapest pairs</h2>
<p>A pair is worth +${DUO_BONUS} whatever it costs. Cheap pairs give you that bonus while leaving credits for stars elsewhere.</p>
${table(["Pair", "Bond", "Combined cost", "Combined rating"], cheap.map((p) => [`<b>${esc(p.a.name)}</b> + <b>${esc(p.b.name)}</b><br><span class="muted small">${esc(p.a.series)}</span>`, esc(p.lab), String(p.a.cost + p.b.cost), String(p.a.rating + p.b.rating)]), ["", "", "n", "n"])}
<h2>The strongest pairs</h2>
${table(["Pair", "Bond", "Combined rating", "Combined cost"], strong.map((p) => [`<b>${esc(p.a.name)}</b> + <b>${esc(p.b.name)}</b><br><span class="muted small">${esc(p.a.series)}</span>`, esc(p.lab), String(p.a.rating + p.b.rating), String(p.a.cost + p.b.cost)]), ["", "", "n", "n"])}
<p>Strong pairs cost a lot of credits: the top ten average ${fmt1(avg(strong.map((p) => p.a.cost + p.b.cost)))} credits for two of your seven slots, against ${fmt1(BUDGET / PICKS * 2)} for an average two picks. They work in Spin, where cost doesn't apply, and in Draft only if the rest of the team is cheap.</p>
${adUnit()}
<h2>Fighters who connect to the most partners</h2>
<p>Some fighters belong to several pairings. Draft one of them early and every later pick from the same series has a better chance of completing a pair.</p>
${table(["Fighter", "Series", "Pairs they belong to", "Cost"], hubs.map((h) => [`<b>${esc(h.c.name)}</b>`, esc(h.c.series), String(h.n), String(h.c.cost)]), ["", "", "n", "n"])}
<h2>Groups of three: +${DUO_BONUS * 3}</h2>
<p>When three fighters are all paired with each other, the team collects three bonuses. There are ${trios.length} such groups in the current roster, cheapest first:</p>
${table(["Group", "Series", "Total cost", "Bonus"], trios.map((t) => [`<b>${nameList(t)}</b>`, esc(t[0].series), String(t.reduce((s2, c) => s2 + c.cost, 0)), `+${DUO_BONUS * 3}`]), ["", "", "n", "n"])}
<h2>Can a team from one anime clear the ladder?</h2>
<p>Synergy pushes you towards picking from one series, so we tested it. For each anime we checked every possible seven-fighter team from that series that fits the ${BUDGET}-credit Draft budget, kept the strongest candidates, gave each fighter its best seat, and sent the team up the real ladder. The table shows each anime's best result.</p>
${table(["Series", "Best team found", "Cost", "Pairs", "Rungs cleared"], ranked.map((m) => [`<b>${esc(m.sr)}</b>`, `<span class="small">${nameList(m.team.map((x) => x.character))}</span>`, String(m.cost), String(m.duos), `<b>${m.reached}</b>/${LADDER.length}`]), ["", "", "n", "n", "n"])}
${blocked.length ? `<p class="small muted">Not in the table: ${blocked.map((m) => `${esc(m.sr)} (${m.note})`).join("; ")}.</p>` : ""}
<p><b>What it shows:</b> ${fullClears.length ? `${fullClears.length === 1 ? "One anime" : `${fullClears.length} of the ${ranked.length} anime tested`} can clear the whole ladder on their own (${fullClears.map((m) => esc(m.sr)).join(", ")}), so a single-series team is a real strategy, not just a fun theme.` : `No single anime clears the whole ladder by itself; ${top ? `${esc(top.sr)} gets furthest, reaching rung ${top.reached}` : ""}.`} ${(() => { const most = [...ranked].sort((x, y) => y.duos - x.duos)[0]; return most ? `${esc(most.sr)} stacks the most synergy: its best team holds ${most.duos} pairs, worth +${most.duos * DUO_BONUS} before a single role bonus is counted.` : ""; })()} ${(() => { const low = ranked.filter((m) => m.reached < 7); return low.length ? `It doesn't work for every anime: ${low.map((m) => esc(m.sr)).join(", ")} ${low.length === 1 ? "stalls" : "stall"} before rung 7, usually because the series has few pairs or can't fit its strongest fighters into the budget together.` : ""; })()} These are best-case teams found by searching every combination; in Spin or Draft you won't always be offered the pieces, so treat a single-anime run as something to steer towards when the draws allow it.</p>
<h2>Every pairing</h2>
${SERIES.filter((sr) => pairs.some((p) => p.a.series === sr)).map((sr) => `<h3>${esc(sr)}</h3><p>${pairs.filter((p) => p.a.series === sr).map((p) => `${esc(p.a.name)} + ${esc(p.b.name)} <span class="muted">(${esc(p.lab)})</span>`).join(" · ")}</p>`).join("\n")}
<p><a class="cta" href="/">Try a synergy team</a></p>`,
  });
}

// ════════════════════════════════════════════════════════════════════════════
// AUCTION STRATEGY (with a seeded simulation so the numbers are stable)
// ════════════════════════════════════════════════════════════════════════════
{
  const GAMES = 400;
  const rng = mulberry32(20261102);
  const valueBot = (st, me) => {
    const c = byId(auctionOrder(st.seed)[st.lot]);
    const worth = Math.round(c.cost * (0.7 + rng() * 0.8));
    const next = st.hi + (rng() < 0.25 ? 2 : 1);
    return next <= Math.min(worth, auctionMaxBid(st, me)) ? { bid: next } : { fold: true };
  };
  const paidByTier = Object.fromEntries(TIERS.map((t) => [t, []]));
  let spent = 0, players = 0, lots = 0, autoFilled = 0, decided = 0, spenderWins = 0, leftover = 0;
  for (let g = 0; g < GAMES; g++) {
    let st = auctionStart(auctionJoin(auctionNew((rng() * 1e9) | 0)));
    let guard = 0;
    while (st.phase !== "lock" && guard++ < 5000) {
      if (st.phase === "spin") { st = auctionOpen(st); lots++; continue; }
      if (st.phase === "sold") { st = auctionNext(st); continue; }
      const first = rng() < 0.5 ? "a" : "b";
      let acted = false;
      for (const who of [first, first === "a" ? "b" : "a"]) {
        if (st.phase !== "bid" || st.hiBy === who) continue;
        const act = valueBot(st, who);
        const n = act.bid ? auctionBid(st, who, act.bid) : auctionFold(st, who);
        if (n) { st = n; acted = true; }
      }
      if (st.phase === "bid" && !acted) st = auctionExpire(st);
    }
    const teams = {};
    for (const w of ["a", "b"]) {
      players++;
      spent += AUCTION_BUDGET - st[w].money;
      leftover += st[w].money;
      if (st[w].won.some((x) => x.auto)) autoFilled++;
      for (const x of st[w].won) if (!x.auto) paidByTier[byId(x.id).tier].push(x.price);
      teams[w] = assignRoles(st[w].won.map((x) => byId(x.id)));
    }
    const res = resolvePvP(teams.a, teams.b);
    const spA = AUCTION_BUDGET - st.a.money, spB = AUCTION_BUDGET - st.b.money;
    if (res.winner !== "tie" && spA !== spB) { decided++; if ((res.winner === "a") === (spA > spB)) spenderWins++; }
  }
  const priceRows = TIERS.map((t) => [tierBadge(t), paidByTier[t].length ? `$${fmt1(avg(paidByTier[t]))}` : "–", fmt1(avg(byTier[t].map((c) => c.cost))), String(paidByTier[t].length)]);
  const spenderPct = decided ? Math.round(100 * spenderWins / decided) : 50;
  const maxBidRows = Array.from({ length: PICKS }, (_, k) => {
    const keep = (PICKS - k - 1) * AUCTION_MIN_BID;
    return [String(k), `$${keep}`, `$${Math.max(0, 30 - keep)}`, `$${Math.max(0, 15 - keep)}`];
  });
  shell({
    file: "guides/auction-strategy.html", canonical: "/guides/auction-strategy", active: "/guides",
  title: "AnimeVS Auction guide | When to bid and when to fold",
  description: "Check the bidding clock and reserve rule, compare prices by tier and see which spending habits worked in simulated two-player auctions.",
  body: `${crumbs(["/", "Home"], ["/guides", "Guides"], [null, "Auction strategy"])}
<h1>Auction strategy</h1>
<p class="lede">Auction is the two-player mode where every fighter is up for sale and only one of you can have them. It rewards a different kind of thinking from Draft: you are not just building your team, you are deciding what your rival is allowed to have.</p>
<h2>The exact rules</h2>
<ul>
<li>Both players start with <b>$${AUCTION_BUDGET}</b> and need seven fighters.</li>
<li>A reel spins and one fighter goes up for sale. Bidding opens with a <b>${AUCTION_OPEN_MS / 1000}-second</b> clock; every bid resets it to <b>${AUCTION_RESET_MS / 1000} seconds</b>. The minimum raise is $${AUCTION_MIN_BID}.</li>
<li>When the clock runs out, the top bidder pays their bid and takes the fighter. Nobody else can ever have that fighter in this match.</li>
<li>You can pass. If your rival has already bid, passing concedes the fighter to them at their price. If neither of you bids, the fighter goes unsold.</li>
<li>If your rival can no longer afford to raise, your bid wins at once without waiting for the clock.</li>
<li>You must place each fighter you win into a role before you can bid again.</li>
<li>If ${AUCTION_MAX_DRY} fighters in a row go unsold, any empty slots are filled with the cheapest fighters nobody bought, so the match always finishes.</li>
<li>Money left at the end is worth nothing. Both teams are scored head to head exactly like Blind Draft.</li>
</ul>
<h2>The reserve rule: how much you can really bid</h2>
<p>The game always keeps <b>$1 back for every empty slot after this one</b>, so nobody can spend themselves into an unfinishable team. Your real maximum bid is your money minus that reserve. The table shows what that means in practice:</p>
${table(["Fighters you already own", "Held back", "Max bid with $30 left", "Max bid with $15 left"], maxBidRows, ["n", "n", "n", "n"])}
<p>Early on, $6 of your money is untouchable. Watch your rival's money and fighter count: you can work out the most they can bid, and a bid equal to that ends the lot immediately, because they would have to beat it.</p>
${adUnit()}
<h2>What a fair price looks like</h2>
<p>To see where prices settle, we ran ${GAMES} complete auctions between two simple bots that each value a fighter at roughly their Draft cost (with some randomness either way) and stop bidding once the price passes that. These are not real players, but they show the shape of the market.</p>
${table(["Tier", "Average price paid", "Average Draft cost", "Fighters sold"], priceRows, ["", "n", "n", "n"])}
<ul>
<li>On average each bot spent <b>$${fmt1(spent / players)}</b> of its $${AUCTION_BUDGET} and finished with $${fmt1(leftover / players)} unspent.</li>
<li>A match took about <b>${Math.round(lots / GAMES)}</b> fighters going up for sale.</li>
${autoFilled ? `<li>${Math.round(100 * autoFilled / players)}% of players ended with at least one slot auto-filled after a run of unsold fighters.</li>` : `<li>No simulated match needed the auto-fill: there is always someone willing to bid a dollar.</li>`}
<li>In matches where one bot spent more than the other, <b>the bigger spender won ${spenderPct}%</b> of the time.</li>
</ul>
<p>${spenderPct >= 65 ? "Spending your money matters: the player who leaves cash unspent usually loses." : spenderPct >= 55 ? "Spending more helps a little, but far from always. What you buy and where you seat it matters more than how much you spend." : spenderPct >= 45 ? "Spending more is close to a coin flip. What you buy and where you seat it matters more than how much you spend." : "Spending more does not reliably win. Bargains and good seats matter more than outbidding your rival on every star."} Money left at the end is wasted, so plan to finish close to $0.</p>
<h2>Tactics that work</h2>
<ul>
<li><b>Price fighters by your empty seats, not their rating.</b> A fighter who scores a perfect fit plus signature in one of your open roles is worth more to you than a higher-rated fighter with nowhere good to sit. The <a href="/guides/tier-list">tier list</a> shows each fighter's score in every role.</li>
<li><b>Count synergy before you bid.</b> If you already own one half of a pair, the other half is worth an extra +${DUO_BONUS} to you and nothing extra to your rival. The <a href="/guides/synergy">synergy guide</a> lists every pair.</li>
<li><b>Deny, carefully.</b> Raising the price of a fighter your rival needs drains their money, but if they pass you are left holding a fighter you didn't want.</li>
<li><b>Use the cheap middle of the match.</b> When your rival is holding money back for a star, good-fit B and C tier fighters can go for a few dollars. Take them rather than leaving seats for the auto-fill.</li>
<li><b>Don't finish with cash.</b> Unspent money scores nothing. In the last few slots, bid up to your maximum on anything that fits.</li>
</ul>
<p>New to the mode? Read <a href="/guides/how-to-play">How to play</a>, then challenge a friend from the Versus menu.</p>
<p><a class="cta" href="/">Start an auction</a></p>`,
  });
}

// ════════════════════════════════════════════════════════════════════════════
// ARTICLES (first run, common mistakes, daily strategy, design notes)
// ════════════════════════════════════════════════════════════════════════════
// Prose-led guides. Every figure in them is measured here, at build time, from
// the game's own rules and data, so the text stays true when the roster or the
// ladder changes. The samples are seeded, so two builds give the same numbers.
{
  const cost = (cs) => cs.reduce((s, c) => s + c.cost, 0);
  const rng = mulberry32(4242);
  const randomTeam = () => {
    for (;;) {
      const pool = [...CHARACTERS], t = [];
      for (let i = 0; i < PICKS; i++) t.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
      if (cost(t) <= BUDGET) return t;
    }
  };
  const inOrder = (cs) => cs.map((c, i) => ({ character: c, roleId: ROLE_IDS[i] }));
  const fitPoints = (team) => team.reduce((s, m) => s + fitIn(m.character, m.roleId) - m.character.rating, 0);
  const rungName = (r) => `${esc(r.title)} (${esc(r.universe)})`;

  // ── one sample of legal teams, measured several ways ──
  const SAMPLE = 600;
  const stats = { lost: 0, reachBest: 0, reachNaive: 0, dist: Array(LADDER.length + 1).fill(0),
    mine: LADDER.map(() => 0), theirs: LADDER.map(() => 0), counters: LADDER.map(() => 0) };
  let example = null;
  for (let i = 0; i < SAMPLE; i++) {
    const cs = randomTeam();
    const best = assignRoles(cs), naive = inOrder(cs);
    const rb = ladderReach(best).reached, rn = ladderReach(naive).reached;
    stats.lost += fitPoints(best) - fitPoints(naive);
    stats.reachBest += rb; stats.reachNaive += rn; stats.dist[rb]++;
    LADDER.forEach((r, k) => { const res = resolveRung(best, r); stats.mine[k] += res.me.total; stats.theirs[k] += res.them.total; stats.counters[k] += res.me.bonus; });
    // The walkthrough team: the first ordinary one, a team that stalls mid-ladder
    // and gets visibly worse when its fighters are seated in the order they arrived.
    if (!example && rb >= 4 && rb <= 6 && rn < rb) example = { cs, best, naive, rb, rn };
  }
  const per = (x) => x / SAMPLE;
  const modeRung = stats.dist.indexOf(Math.max(...stats.dist));
  const modeShare = Math.round((100 * stats.dist[modeRung]) / SAMPLE);
  const wallIdx = Math.min(modeRung, LADDER.length - 1);          // the rung most teams fall at
  const wall = LADDER[wallIdx];
  const counterAvg = stats.counters.map(per);

  // ── the walkthrough team, rung by rung, and its best single swap ──
  const ex = example;
  const exRows = [], exCost = cost(ex.cs);
  let exFall = null;
  for (const r of LADDER) {
    const res = resolveRung(ex.best, r);
    exRows.push([String(r.rung), rungName(r), `<b>${res.me.total.toFixed(0)}</b>`, res.me.bonus ? `+${res.me.bonus}` : "0", res.me.duoBonus ? `+${res.me.duoBonus}` : "0", res.them.total.toFixed(0), res.cleared ? "Cleared" : "<b>Fell</b>"]);
    if (!res.cleared) { exFall = { r, res }; break; }
  }
  let swap = null;
  ex.cs.forEach((out, i) => {
    for (const c of CHARACTERS) {
      if (ex.cs.includes(c) || exCost - out.cost + c.cost > BUDGET) continue;
      const cs = ex.cs.map((x, j) => (j === i ? c : x));
      const team = assignRoles(cs), lr = ladderReach(team);
      if (!swap || lr.reached > swap.reached || (lr.reached === swap.reached && lr.margin > swap.margin)) swap = { out, c, team, reached: lr.reached, margin: lr.margin };
    }
  });
  const seat = (team, c) => roleName(team.find((m) => m.character === c).roleId);
  const exTable = (team) => table(["Role", "Fighter", "Tier", "Cost", "Base rating", "In this role", "Fit"], ROLES.map((r) => {
    const m = team.find((x) => x.roleId === r.id), f = roleFit(m.character, r.id);
    return [esc(r.name), `<b>${esc(m.character.name)}</b><br><span class="muted small">${esc(m.character.series)}</span>`, tierBadge(m.character.tier), String(m.character.cost), String(m.character.rating), `<b>${fitIn(m.character, r.id)}</b>`, esc(f.label)];
  }), ["", "", "", "n", "n", "n", ""]);
  const fallEdges = exFall ? exFall.res.them.edgeDetails.map((e) => `${esc(e.label)} (+${e.bonus})`) : [];

  shell({
    file: "guides/first-run.html", canonical: "/guides/first-run", active: "/guides",
  title: "AnimeVS for beginners | A full seven-fighter walkthrough",
  description: "Follow one team from the first pick to its final battle. See every role, each score and the swap that helps the squad climb further.",
  body: `${crumbs(["/", "Home"], ["/guides", "Guides"], [null, "Your first run"])}
<h1>Your first run, step by step</h1>
<p class="lede">The rules of animeVS fit on a postcard, but it is hard to see how they add up until you watch one team go through them. This page follows a single, ordinary team from the draw to the rung that stops it, with the real scores at every step. The team was not picked to look good: it is the first of ${SAMPLE} randomly drawn teams that stalls in the middle of the ladder and scores worse when seated carelessly. Most teams do both.</p>
<h2>The seven fighters</h2>
<p>These seven cost ${exCost} of the ${BUDGET} credits a Draft run allows: ${nameList(ex.cs)}. On paper their ratings add up to ${ex.cs.reduce((s, c) => s + c.rating, 0)}. That number is not the team's score. It is only the starting point, and the first decision you make moves it a long way.</p>
<h2>Step one: who sits where</h2>
<p>Suppose you seat the fighters in the order they arrived, filling Captain first and Healer last. That earns ${fitPoints(ex.naive)} points of role fit and the team clears ${ex.rn} rung${ex.rn === 1 ? "" : "s"}. Seat the same seven fighters where their tags and signature roles point, and they earn ${fitPoints(ex.best)} points of role fit and clear ${ex.rb}. Nothing was bought and nothing was swapped. The only difference is the seating.</p>
${exTable(ex.best)}
<p>The last column is why. A perfect fit is worth +15 and a signature role adds +10 on top, so a fighter in the right seat can be worth 25 points more than the same fighter in the wrong one. Over seven seats that gap decides more runs than any single star does.</p>
${adUnit()}
<h2>Step two: the climb</h2>
<p>With the seating settled, the team's score is recalculated against every rival, because counters depend on who you are facing. This is the whole climb:</p>
${table(["Rung", "Rival squad", "Your score", "From counters", "From synergy", "Rival score", "Result"], exRows, ["n", "", "n", "n", "n", "n", ""])}
<p>Three things are worth noticing. Your own score moves from rung to rung even though the team never changes, and nearly all of that movement comes from the counters column. Synergy does not move at all: a pair pays the same against every rival. And the rival's score tends to climb, because every rung multiplies the rival squad's strength a little more than the last.</p>
${exFall ? `<h2>Step three: where it ends, and why</h2>
<p>The run ends at rung ${exFall.r.rung} against ${rungName(exFall.r)}, ${exFall.res.them.total.toFixed(0)} to ${exFall.res.me.total.toFixed(0)}. The gap is ${(exFall.res.them.total - exFall.res.me.total).toFixed(0)} points. ${fallEdges.length ? `The rival squad also earned counters of its own against this team: ${fallEdges.join(", ")}.` : "The rival squad earned no counters against this team, so the gap is rating and role fit alone."} However small the gap is, it will be exactly the same on the next attempt, because there is no luck in a battle. It only closes if the team changes.</p>` : ""}
${swap && swap.reached > ex.rb ? `<h2>Step four: one change</h2>
<p>Every possible single swap that still fits the budget was tried. The best one takes out <b>${esc(swap.out.name)}</b> (${swap.out.cost} credits) and brings in <b>${esc(swap.c.name)}</b> (${swap.c.cost} credits, ${esc(swap.c.series)}), seated as ${esc(seat(swap.team, swap.c))}. With that one change, and the seats re-chosen around it, the team clears ${swap.reached} rungs instead of ${ex.rb}.</p>
<p>The lesson is not that ${esc(swap.c.name)} is the answer. It is that the result screen tells you which rung beat you and by how much, and one well-chosen fighter is often the difference. The <a href="/guides/ladder">ladder guide</a> shows what each rival squad is weak to, which is the quickest way to find that fighter.</p>` : `<h2>Step four: what to change</h2>
<p>No single swap within the budget takes this team further, which is its own lesson: when a team is short on rating across the board, the fix is the draft, not one seat. The <a href="/guides/budget-strategy">budget guide</a> covers how to spend ${BUDGET} credits so that no seat is weak.</p>`}
<h2>What to take from it</h2>
<ul>
<li><b>Seat first, spend second.</b> Role fit is free points. Check each fighter's signature role before you place them.</li>
<li><b>Read the counters column.</b> It is the part of your score that changes most from rung to rung (clutch abilities also switch on from rung 6), so it is where a stalled team finds its next rung.</li>
<li><b>Treat a loss as a measurement.</b> The same team will lose to the same rung by the same margin every time, which means the margin is a target you can plan against.</li>
</ul>
<p><a class="cta" href="/">Start a run</a></p>`,
  });

  // ── common mistakes ──
  const swings = CHARACTERS.map((c) => { const v = ROLE_IDS.map((rid) => fitIn(c, rid)); return Math.max(...v) - Math.min(...v); });
  const tierAvg = Object.fromEntries(TIERS.map((t) => [t, avg(byTier[t].map((c) => c.rating))]));
  const tierGap = tierAvg.SS - tierAvg.S;
  // Best raw rating seven fighters can reach on budget with exactly k SS-tier picks.
  const bestWithStars = (k) => {
    const NEG = -1e9, dp = Array.from({ length: PICKS + 1 }, () => Array.from({ length: k + 1 }, () => Array(BUDGET + 1).fill(NEG)));
    dp[0][0][0] = 0;
    for (const c of CHARACTERS) {
      const s = c.tier === "SS" ? 1 : 0;
      for (let n = PICKS - 1; n >= 0; n--) for (let j = k - s; j >= 0; j--) for (let b = BUDGET - c.cost; b >= 0; b--) {
        if (dp[n][j][b] > NEG && dp[n][j][b] + c.rating > dp[n + 1][j + s][b + c.cost]) dp[n + 1][j + s][b + c.cost] = dp[n][j][b] + c.rating;
      }
    }
    return Math.max(...dp[PICKS][k]);
  };
  const starRows = [0, 1, 2, 3, 4, 5].map((k) => ({ k, total: bestWithStars(k) })).filter((x) => x.total > 0);
  const starBest = starRows.reduce((a, b) => (b.total > a.total ? b : a));
  const starFlat = starRows.filter((x) => starBest.total - x.total <= 6);
  const starCliff = starRows.find((x) => x.k > starFlat[starFlat.length - 1].k);
  const clutch = CHARACTERS.filter((c) => c.ability?.type === "clutch");
  const clutchX = clutch.map((c) => c.ability.x || 0);
  const strongDuos = DUOS.filter(([x, y]) => byId(x).rating >= tierAvg.S && byId(y).rating >= tierAvg.S).length;
  const lopsided = DUOS.filter(([x, y]) => Math.abs(byId(x).rating - byId(y).rating) > DUO_BONUS).length;

  shell({
    file: "guides/common-mistakes.html", canonical: "/guides/common-mistakes", active: "/guides",
  title: "Six AnimeVS draft mistakes that cost you ladder wins",
  description: "See how much poor role placement costs, why expensive picks can backfire and where simulated teams run into trouble on the ladder.",
  body: `${crumbs(["/", "Home"], ["/guides", "Guides"], [null, "Common mistakes"])}
<h1>Six mistakes that end runs early</h1>
<p class="lede">Most runs do not end because of a bad draw. They end because of a handful of decisions that feel reasonable and cost more than they look. To put numbers on them, ${SAMPLE} random teams that fit the ${BUDGET}-credit budget were run up the ladder under the game's real rules. The figures below all come from that test.</p>
<h2>1. Seating fighters in the order they arrive</h2>
<p>Filling Captain first and Healer last, with whoever turns up, is the most expensive habit in the game. Across the test teams it gave away ${fmt1(per(stats.lost))} points of role fit on average compared with seating the same seven fighters in their best roles. In ladder terms the careless seating cleared ${fmt1(per(stats.reachNaive))} rungs on average and the careful seating cleared ${fmt1(per(stats.reachBest))}. That is about ${fmt1(per(stats.reachBest) - per(stats.reachNaive))} rungs for free.</p>
<p><b>Instead:</b> look at the signature role under each fighter before you place them, and keep that seat open if you can.</p>
<h2>2. Reading the rating and stopping there</h2>
<p>A fighter's rating is what they are worth before they sit down. Between their best role and their worst, the average fighter moves by ${fmt1(avg(swings))} points. For comparison, the average SS-tier fighter is only ${fmt1(tierGap)} points ahead of the average S-tier fighter. A well-seated S-tier fighter regularly outscores a badly seated SS-tier one, and costs less.</p>
<p><b>Instead:</b> compare fighters by what they will score in the seat you have open. The <a href="/guides/tier-list">tier list</a> ranks every role that way.</p>
${adUnit()}
<h2>3. Expecting stars to carry the team</h2>
<p>The budget works out to about ${(BUDGET / PICKS).toFixed(1)} credits a seat and an SS-tier fighter costs about ${fmt1(avg(byTier.SS.map((c) => c.cost)))}. The table shows the highest total rating seven fighters can reach on ${BUDGET} credits if you insist on a given number of SS-tier picks.</p>
${table(["SS-tier picks", "Best total rating possible", "Compared with the best"], starRows.map((x) => [String(x.k), String(x.total), x.total === starBest.total ? "<b>best</b>" : String(x.total - starBest.total)]), ["n", "n", "n"])}
<p>The striking thing is how flat it is. With anywhere from ${starFlat[0].k} to ${starFlat[starFlat.length - 1].k} SS-tier picks, the best possible total stays within ${starBest.total - Math.min(...starFlat.map((x) => x.total))} points. Cost tracks rating closely, so whatever extra rating a star brings is paid back by a cheaper fighter in another seat. Stars do not buy a higher total. ${starCliff ? `And there is a limit: at ${starCliff.k} the total falls by ${starBest.total - starCliff.total} points, because the remaining seats have to be filled from the very bottom of the roster.` : ""}</p>
<p><b>Instead:</b> spend on fit, not on tier. Since the raw total hardly changes, the points that separate teams are the role fit, counters and pairs from the other mistakes on this page. The <a href="/guides/budget-strategy">budget guide</a> lists the best value at each price.</p>
<h2>4. Not planning for rung ${wall.rung}</h2>
<p>In the test, ${modeShare}% of well-seated teams cleared exactly ${modeRung} rungs, which means rung ${wall.rung}, ${rungName(wall)}, is where they fell. The rival averaged ${per(stats.theirs[wallIdx]).toFixed(0)} points, compared with ${per(stats.theirs[Math.max(wallIdx - 1, 0)]).toFixed(0)} on the previous rung. Your team's average counter points went from ${fmt1(counterAvg[Math.max(wallIdx - 1, 0)])} to ${fmt1(counterAvg[wallIdx])}. Compare the two total scores below to see why counters alone do not decide the fight.</p>
${table(["Rung", "Rival squad", "Average team's score", "Of which counters", "Rival's score"], LADDER.map((r, k) => [String(r.rung), rungName(r), per(stats.mine[k]).toFixed(0), fmt1(counterAvg[k]), per(stats.theirs[k]).toFixed(0)]), ["n", "", "n", "n", "n"])}
<p>These are averages across all tested squads. Your own margin depends on your role choices, abilities, pairs and counters.</p>
<p><b>Instead:</b> read the rung ${wall.rung} entry in the <a href="/guides/ladder">ladder guide</a> before you draft, and keep a seat for a fighter whose tags pay there.</p>
<h2>5. Taking a weak fighter to complete a pair</h2>
<p>A synergy pair pays +${DUO_BONUS}. That is real, but it is a fixed amount, and it is easy to give back more than it pays. Of the ${DUOS.length} pairs in the game, ${lopsided} have partners more than ${DUO_BONUS} rating points apart, and only ${strongDuos} have both partners at or above the S-tier average. Taking the weaker half of a lopsided pair into a seat that does not suit them can cost the 25 points of a signature fit to gain ${DUO_BONUS}.</p>
<p><b>Instead:</b> take a pair when both halves would have earned their seat anyway. The <a href="/guides/synergy">synergy guide</a> lists every pair with both ratings.</p>
<h2>6. Leaving late-ladder abilities on the bench</h2>
<p>${clutch.length} fighters have a clutch ability, which adds between ${Math.min(...clutchX)} and ${Math.max(...clutchX)} rating on rungs 6 to 10 and nothing before that. On the early rungs they look ordinary, so they get passed over. But the early rungs are not where runs end. An ability that only switches on from rung 6 is switching on exactly where the average team starts losing.</p>
<p><b>Instead:</b> if you are choosing between two similar fighters, take the one whose ability works on the back half of the ladder.</p>
<h2>The short version</h2>
<p>Seat by signature role, judge fighters by the seat you have open, do not count on stars to lift the total, and draft with rung ${wall.rung} in mind. None of that needs a lucky draw.</p>
<p><a class="cta" href="/">Put it to the test</a></p>`,
  });

  // ── daily puzzle strategy ──
  const sig = (g, a) => FACTS.compare(g, a).map((x) => x.state).join("|");
  const openers = CHARACTERS.map((g) => {
    const buckets = {};
    for (const a of CHARACTERS) { const k = sig(g, a); buckets[k] = (buckets[k] || 0) + 1; }
    return { g, left: Object.values(buckets).reduce((s, n) => s + n * n, 0) / CHARACTERS.length };
  }).sort((x, y) => x.left - y.left || (x.g.name < y.g.name ? -1 : 1));
  const medianLeft = openers[Math.floor(openers.length / 2)].left;
  const colRows = FACTS.COLUMNS.map((col) => {
    const counts = {};
    for (const c of CHARACTERS) { const v = FACTS.factsFor(c)[col.key]; counts[v] = (counts[v] || 0) + 1; }
    const top = Object.entries(counts).sort((x, y) => y[1] - x[1])[0];
    return { col, distinct: Object.keys(counts).length, top, share: Math.round((100 * top[1]) / CHARACTERS.length) };
  });
  const colBy = (key) => colRows.find((r) => r.col.key === key);
  const openerRow = (o) => [`<b>${esc(o.g.name)}</b>`, esc(o.g.series), fmt1(o.left)];
  const debutOf = (c) => FACTS.factsFor(c).year;
  const years = CHARACTERS.map(debutOf), firstYear = Math.min(...years), lastYear = Math.max(...years);
  const worst = openers.slice(-6).reverse();
  const worstAtEnds = worst.every((o) => debutOf(o.g) === firstYear || debutOf(o.g) === lastYear);
  const seriesIn = (y) => [...new Set(CHARACTERS.filter((c) => debutOf(c) === y).map((c) => c.series))].map(esc).join(" and ");
  const bestInMiddle = openers.slice(0, 10).every((o) => debutOf(o.g) !== firstYear && debutOf(o.g) !== lastYear);

  shell({
    file: "guides/daily-strategy.html", canonical: "/guides/daily-strategy", active: "/guides",
  title: "AnimeVS Daily | Best opening guesses and how to read clues",
  description: "Narrow down the mystery fighter in seven guesses. Compare opening picks and learn which clues eliminate the most candidates without revealing today’s answer.",
  body: `${crumbs(["/", "Home"], ["/guides", "Guides"], [null, "Daily strategy"])}
<h1>Daily puzzle strategy and the best opening guesses</h1>
<p class="lede">The Daily puzzle hides one of the game's ${CHARACTERS.length} fighters and gives you ${FACTS.GUESSES} guesses to find them. Every guess is scored on ${FACTS.COLUMNS.length} clues. This page works out what each clue is worth and which first guess leaves you with the least work, by testing every fighter as an opener against every possible answer.</p>
<h2>How the clues work</h2>
<p>Each guess shows ${FACTS.COLUMNS.length} cells: ${FACTS.COLUMNS.map((c) => esc(c.label)).join(", ")}. A green cell means your guess and the answer share that fact exactly. A grey cell means they differ. Debut is the exception: when it is not green it shows an arrow, pointing up if the answer's anime first aired later than your guess's and down if it aired earlier. Hair is always the character's colour when they first appear, so later forms and power-ups do not count.</p>
<h2>What each clue is worth</h2>
<p>A clue is useful when it splits the roster into many small groups, and weak when most fighters share one value.</p>
${table(["Clue", "Different values", "Most common value", "Share of roster"], colRows.map((r) => [esc(r.col.label), String(r.distinct), esc(String(r.top[0])), `${r.share}%`]), ["", "n", "", "n"])}
<ul>
<li><b>Affiliation is the strongest clue.</b> There are ${colBy("affil").distinct} different affiliations, so a green cell usually leaves only a handful of fighters. A grey one tells you little, because almost every guess is grey here.</li>
<li><b>Anime is the workhorse.</b> With ${colBy("anime").distinct} series, a green cell cuts the field to one cast and a grey cell removes a whole cast.</li>
<li><b>Debut works even when it misses.</b> The arrow removes every series on the wrong side of your guess, so a guess from the middle of the timeline is worth more than one from either end.</li>
<li><b>Species and hair are lopsided.</b> ${colBy("species").share}% of the roster is ${esc(String(colBy("species").top[0]))} and ${colBy("hair").share}% has ${esc(String(colBy("hair").top[0]))} hair. A green cell on the common value barely helps. A grey one, or a green on a rare value, helps a great deal.</li>
<li><b>Gender is the weakest clue.</b> ${colBy("gender").share}% of the roster is ${esc(String(colBy("gender").top[0]))}, so it only narrows things when the answer is in the minority.</li>
</ul>
${adUnit()}
<h2>The best opening guesses</h2>
<p>For each fighter, the test asked: if you open with them, how many fighters are still possible afterwards, on average across every answer? Lower is better. A typical opener leaves about ${fmt1(medianLeft)}. The best leave half that.</p>
${table(["Opening guess", "Anime", "Fighters still possible, on average"], openers.slice(0, 10).map(openerRow), ["", "", "n"])}
<p>What these have in common is balance. ${bestInMiddle ? `None of them comes from the oldest or the newest series, so the Debut arrow splits the roster instead of pointing the same way for everyone. They also` : `They`} share a species, hair colour or affiliation with a good number of other fighters without sharing it with too many, so each cell has a real chance of coming back either colour.</p>
<h2>The openers that waste a turn</h2>
${table(["Opening guess", "Anime", "Fighters still possible, on average"], worst.map(openerRow), ["", "", "n"])}
<p>${worstAtEnds ? `Every one of these comes from one end of the timeline: ${seriesIn(firstYear)} (${firstYear}) is the oldest series in the game and ${seriesIn(lastYear)} (${lastYear}) is the newest. Open with one of them and the Debut arrow points the same way for almost every answer, so the most reliable clue tells you next to nothing. Several of them also have a species or affiliation that few other fighters share, so those cells come back grey nearly every time.` : `These are fighters whose facts few others share. Almost every answer comes back grey across the board, which rules out very little.`} They are fine as a final guess when the clues point at them, and poor as a first one.</p>
<h2>Playing the middle of the puzzle</h2>
<ul>
<li><b>Guess to learn, not to be right.</b> On the second and third guess, pick a fighter who tests the clues you have not settled yet, even if you know they cannot be the answer.</li>
<li><b>Follow the Debut arrow first.</b> It is the one clue that narrows the field every single time, so use it to choose which series to try next.</li>
<li><b>Once Anime is green, switch to Affiliation.</b> Inside one cast, affiliation and species separate nearly everyone.</li>
<li><b>Count before the last two guesses.</b> If more fighters fit the clues than you have guesses left, pick one who splits the remaining group rather than one you merely suspect.</li>
</ul>
<p>The answer is the same for everyone each day and changes at midnight UTC. Your streak is kept on your device.</p>
<p><a class="cta" href="/?daily">Play today's puzzle</a></p>`,
  });

  // ── design notes ──
  const boosts = LADDER.map((r) => r.boost);
  shell({
    file: "guides/design-notes.html", canonical: "/guides/design-notes", active: "/guides",
  title: "How AnimeVS balances fighters, roles and rival teams",
  description: "See how the battle engine handles role fit, draft limits and rival squads, and how simulated runs help tune the difficulty of each rung.",
  body: `${crumbs(["/", "Home"], ["/guides", "Guides"], [null, "Design notes"])}
<h1>Design notes: why the game works the way it does</h1>
<p class="lede">Every rule in animeVS is there for a reason, and most of the reasons are about keeping the game readable: you should be able to look at a result and say why it happened. These notes are drawn from the comments and change log in the game's own source, where the reasons are written down next to the rules.</p>
<h2>No dice in a battle</h2>
<p>Randomness decides which fighters you are offered. It decides nothing after that. Once a team is locked in, its score against a given rival is plain arithmetic, and the same team gets the same score every time. The idea comes from basketball's "82-0" team-building games. The point is that you can reason about why a team won or lost. A result tells you exactly how many points short you were and against whom.</p>
<h2>Flat bonuses you can add in your head</h2>
<p>Role fit is +15, +5 or nothing. A signature role is +10. A synergy pair is +${DUO_BONUS}. None of these are percentages, and that is deliberate. Every scoring layer is a flat number so that the breakdown on the result screen still adds up in a player's head.</p>
<h2>Why a counter stops at +${counterReward({ tier: "strong" }, 99)}</h2>
<p>Counters grow as your advantage in a tag grows, and they come in three strengths, starting at ${Object.values(COUNTER_TIERS).map((t) => t.one).sort((x, y) => x - y).join(", ").replace(/, (\d+)$/, " or $1")} points. But each one is capped, so that no single match-up can dominate a rung by itself, however heavily a team leans on one tag.</p>
<h2>Why ladder squads earn no synergy</h2>
<p>On the ladder, synergy is the player's bonus only. The rival squads are well-known teams from their series, so they are full of famous pairs. If they collected synergy too, the squads with the most pairs would gain the most, and those are the late ones, which are already the hardest. Meanwhile several early and middle rungs would gain nothing at all. In Versus both sides are players who drafted for it, so both sides get it.</p>
<h2>Rivals get fair seats</h2>
<p>Rival squads are placed in the roles that suit them best, using the same role-fit numbers you play under, so they earn their role bonuses too. Each side uses all seven roles exactly once.</p>
${adUnit()}
<h2>A signature role is always a perfect fit</h2>
<p>This one was a correction. Role fit is counted from tags, and for a time a fighter's signature role only added its +10 on top of whatever the tags said. The result was that 56 of the 156 fighters at the time were merely a good fit, or no fit at all, in the one role named as their best. That read as a mistake to anyone looking at it, so the rule changed: a signature role now always counts as a perfect fit, whatever the tags say.</p>
<h2>A budget that cannot strand you</h2>
<p>Draft gives you ${BUDGET} credits for ${PICKS} picks. Two rules stop a run from reaching a dead end. First, the game always holds back enough credits to fill your remaining seats with the cheapest fighters, and will not let you spend into that reserve. Second, every set of five options is guaranteed to contain at least one fighter you can afford. Without those, a player could make one greedy pick and discover three spins later that the run could not be finished.</p>
<h2>An auction that always ends fairly</h2>
<p>The live Auction applies the same thinking to two players. Each player must keep $1 back for every seat still to fill after the one being bid on, so nobody can be bid out of a full team. If a rival cannot afford to raise, the lot sells immediately. And if ${AUCTION_MAX_DRY} lots in a row go unsold, the remaining seats are filled from the cheapest unclaimed fighters, handed out one at a time, turn about, so neither player takes all the better ones.</p>
<p>The room itself is built so that two people acting in the same instant cannot corrupt it. Every action is checked against the exact state it was based on, so exactly one of two simultaneous bids lands and the other player sees the new price.</p>
<h2>A ladder tested against luck</h2>
<p>The rival squads are scaled from ×${Math.min(...boosts)} on rung 1 to ×${Math.max(...boosts).toFixed(2)} at the top. Those numbers are held in place by the automated balance tests the game ships with. Well over a thousand random teams are sent up the ladder and fewer than one in twenty may clear it, while a carefully built team must still be able to reach the top. In December we gave each rival seven distinct roles. On 1 January we increased the multipliers for rungs 2 through 10, keeping the opening fight unchanged. A lower multiplier can still produce a tougher fight. <a href="/insights#study">See the original December test across 1,000 squads</a>.</p>
<h2>The Daily puzzle's clues</h2>
<p>The Daily shows ${FACTS.COLUMNS.length} clues and used to have a seventh, the animation studio. It was removed for two reasons. It is trivia about the production rather than something a viewer knows about the character, and with it the puzzle became noticeably too easy. Gender stayed in even though most of the roster shares one value, because on the days it does not match it narrows the field sharply. Hair colour is always the character's first appearance, so the answer does not depend on which arc you are thinking of.</p>
<p>The order of answers is fixed rather than reshuffled each cycle. Reshuffling sounds fairer, but it allows the same fighter to turn up at the end of one cycle and the start of the next, a few days apart.</p>
<h2>Links that keep working</h2>
<p>A shared result or team is a short code, and the code refers to fighters by their position in a list that is never reordered. New fighters are only ever added to the end. That is why an old result link still opens the same team today, and the game's tests check that the list has not been disturbed.</p>
<h2>What stays off the game screens</h2>
<p>Advertising is kept to guide pages like this one and never appears on a game screen. Animation is switched off for anyone whose device asks for reduced motion, and phones keep their own native scrolling.</p>
<p><a class="cta" href="/">Play animeVS</a></p>`,
  });
}

// ════════════════════════════════════════════════════════════════════════════
// UPDATES (dated log of what changed: keep adding to the top)
// ════════════════════════════════════════════════════════════════════════════
{
  shell({
    file: "updates.html", canonical: "/updates", active: "",
    title: "animeVS updates and patch notes", description: "What's new in animeVS: a dated log of new modes, balance changes, guides and fixes.",
    body: `${crumbs(["/", "Home"], [null, "Updates"])}
<h1>Updates</h1>
<p class="lede">animeVS is built and maintained by one developer and changes often. This page lists what changed and when, newest first.</p>
<p>Today the game has ${CHARACTERS.length} fighters across ${SERIES.length} series, ${DUOS.length} synergy pairs and a ${LADDER.length}-rung ladder.</p>
${UPDATES.map(([d, t, items]) => `<h2>${esc(d)}: ${esc(t)}</h2><ul>${items.map((x) => `<li>${x}</li>`).join("")}</ul>`).join("\n")}
<p>Found a bug or want a fighter added? Use the Feedback button in the game, or see <a href="/contact">Contact</a>.</p>`,
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// NOT FOUND
// ═══════════════════════════════════════════════════════════════════════════
// Vercel serves /404.html, with a real 404 status, for any address that is not a
// file. Before this existed every mistyped or made-up URL returned the home page
// as if it were a real page, which search engines read as endless duplicates.
shell({
  file: "404.html", canonical: "/404", noindex: true,
  title: "Page not found", description: "That page does not exist on animeVS.",
  body: `<h1>Page not found</h1>
<p class="lede">There is nothing at this address. The link may be mistyped, or the page may have moved.</p>
<p><a class="cta" href="/">Play animeVS</a></p>
<h2>Looking for something?</h2>
<ul>
${GUIDES.map(([h, l]) => `<li><a href="${h}">${esc(l)}</a></li>`).join("\n")}
<li><a href="/characters">Character database</a></li>
<li><a href="/updates">Updates</a></li>
</ul>`,
});

// ════════════════════════════════════════════════════════════════════════════
// sitemap + robots
// ════════════════════════════════════════════════════════════════════════════

// Frozen editorial results from the 30 Dec builds. Do not silently update historical numbers with live roster edits.
{
  const results = [
    [1000,960,887,714,562,32,72,11,1,0],
    [1000,984,914,794,649,429,258,121,45,3],
    [1000,1000,1000,999,994,951,897,802,645,174]
  ];
  const rivals = ["The Hashira","Hero Association","Magic Knights","The Sins","The Nen Masters","Cursed Elite","Soul Society","Leaf Legends","The Yonko","Gods of Destruction"];
  const margins = [243,184,142,151,134,97,83,73,15,1];
  const bars = (n,i) => `<div style="min-width:64px;font-variant-numeric:tabular-nums">${(n/10).toFixed(1)}%<div style="height:5px;background:#303039;border-radius:5px"><div style="height:100%;width:${n/10}%;background:${["#aaa6a5","#fc8585","#5ee4bf"][i]};border-radius:5px"></div></div></div>`;
  shell({
    file:"insights.html",canonical:"/insights",active:"/insights",
    title:"AnimeVS Insights | The 30-credit ladder clear",
    description:"See how a 30-credit team beat all ten rivals by a single point at the top. Compare four Damage picks and explore 10,000 matchups before and after the patch.",
    body:`${crumbs(["/", "Home"], [null,"Insights"])}
<h1>AnimeVS Insights</h1>
<a class="card" style="display:block" href="/insights/draft-strategy"><h3>Three strategies, 1,500 drafts</h3><p>Which wins more often, the highest rating, the best fit or the best value? Compare the clear rates and follow one draft pick by pick. →</p></a>
<h2>How a 30-credit team cleared the ladder</h2>
<p class="lede">Can you beat all ten rivals with 20 credits left over? We found a squad that won the last fight 913 to 912. Then we spent seven more credits on its Damage slot and lost.</p>
<p class="muted small">December balance study · Simulated battles using the 30 December 2026 rules. The solo ladder got harder on 1 January. For current results, see the <a href="/insights/draft-strategy">new draft study</a>.</p>
<nav aria-label="In this study"><a href="#build">The team</a> · <a href="#swap">Test a swap</a> · <a href="#study">10,000 matchups</a> · <a href="#roles">Role changes</a> · <a href="#method">Method</a></nav>
<h2 id="build">The 30-credit clear</h2>
<p>Start with the three friends from Shiganshina. Eren, Armin and Mikasa form three distinct pairs, worth 36 points together. Add Zeke and his bond with Eren brings the total to 48. That gives four of the seven seats a purpose before you look at the opposition.</p>
${table(["Role","Fighter","Credits"],[["Captain","Eren (Titan)",8],["Vice-Captain","Zeke",4],["Tank","Armin",4],["Damage","Mikasa",3],["Support","Giyu",7],["Support II","Beam",2],["Healer","Olivier",2]])}
<p>Olivier in Healer looks odd. She gets just 66 placement points there, but the team can keep Giyu in Support and Beam in Support II. With two credits left for this seat, that compromise works. It also makes the build fragile.</p>
<details class="box"><summary style="cursor:pointer"><b>See all ten winning margins</b></summary>
${table(["Rung","Rival","Points ahead"],rivals.map((name,i)=>[i+1,name,"+"+margins[i]]))}
</details>
<p>Against the Gods of Destruction, the team scored 712 base points, 105 from counters, 48 from bonds and 48 from combos. Hit and Run, Final Forms, Undying and Colossi all activated. Losing even a small bonus here could cost the run.</p>
<h2 id="swap">Change one pick</h2>
<p>Keep the other six seats fixed. Which Damage pick would you take into the last fight? Open each result to compare. Only Mikasa keeps this team within the 30-credit challenge. All four fit the usual 50-credit budget.</p>
${[
  ["Mikasa",77,30,"913–912","Win by 1","Her two bonds keep 24 points on the board. Four mobility tags trigger Hit and Run."],
  ["Goku",96,37,"910–917","Lose by 7","Base rises by 27, but you lose 24 in bonds and six net combo points. The rival also gains five. On rung nine this swap actually increases the lead from 15 to 17."],
  ["Asta",96,37,"912–912","Tie, advance","Asta has the same rating and price as Goku. He keeps Hit and Run and the team earns 52 combo points. A rounded tie advances you on the solo ladder."],
  ["Saitama",99,38,"928–912","Win by 16","Here the upgrade pays off. You keep all four combos, gain 34 base points and add five counter points. That more than covers the lost bonds."]
].map(([name,rating,cost,score,outcome,why])=>`<details class="box"><summary style="cursor:pointer"><b>${name}</b> · Rating ${rating} · Team cost ${cost}</summary><h3>${score} · ${outcome}</h3><p>${why}</p></details>`).join("")}
<p><b>Try this on your next draft.</b> When a higher-rated pick appears, count the pairs and combo thresholds that depend on your other choices. If two players complete the same role, check what each does to the rival’s counters too. The <a href="/guides/counters">counter guide</a> explains both sides of that calculation.</p>
<h2 id="study">Where the ladder changed</h2>
<p>We tested 1,000 squads against each of the ten rivals. We ran those same 10,000 matchups three ways. First we used the previous rules and random roles. Then we kept those roles and applied the December update. Finally we reassigned the same fighters to maximise their combined placement scores under the updated rules.</p>
<p>On the old ladder, 32 squads beat Cursed Elite while 72 beat the next rival, Soul Society. The patch put those fights in a more natural order. With the same random placements, 429 beat Cursed Elite and 258 beat Soul Society.</p>
<p class="small muted">Each row tests all 1,000 teams independently, even if they lost an earlier fight. The percentages show wins against that rival. They do not measure how many players reached it.</p>
${table(["Rival","Before","After","After + best fit"],rivals.map((name,i)=>[name,...results.map((col,j)=>bars(col[i],j))]))}
<p>For a more realistic measure of progress we also stopped each run at its first loss. Average rungs cleared rose from <b>4.19 to 5.16</b> after the patch, then to <b>8.43</b> when we optimised placement. The final rival still beat 826 of the 1,000 optimised squads in direct tests.</p>
<h2 id="roles">A 33-credit role puzzle</h2>
<p>One team lost to Hero Association by six. With different seats it won that fight by 130 and reached the final rival. This was the biggest improvement we saw, so treat it as a puzzle rather than a typical gain. Before opening the solution, decide which of these seven should take Captain and which should move to Healer.</p>
<details class="box"><summary style="cursor:pointer">Eren, Levi, Beam, Zeke, Historia, Android 18 and Tsunade</summary>
${table(["Fighter","Original","Reassigned","Seat gain"],[["Eren (Titan)","Damage","Captain","+20"],["Levi","Support","Vice-Captain","+20"],["Beam","Captain","Support","+25"],["Zeke","Healer","Tank","+5"],["Historia","Tank","Support II","+20"],["Android 18","Vice-Captain","Damage","+25"],["Tsunade","Support II","Healer","+25"]])}
<p>Those moves add 140 placement points. The fight margin moves by 136 because placement also affects ability interactions. The reassigned team beats the Yonko by three, then loses the final fight by 46.</p></details>
<h2 id="method">How we tested it</h2>
<p>We compared revisions <code>40294ad</code> and <code>d7fac8d</code>. For each seat we drew a fighter uniformly from the remaining affordable roster and then a random unused role. Each pick used the higher of its two prices with two credits reserved for every unfilled seat. We restarted incomplete draws. This kept the same seven eligible under both budgets.</p>
<p>For reproducibility we started at seed 20261230. Each draw updates the seed to (1664525 × seed + 1013904223) modulo 2³². We divide by 2³², multiply by the remaining list length and round down, keeping roster and role order. Best fit uses the game’s one-to-one role assignment and ignores opponent-specific effects when choosing seats.</p>
<p>The separate 30-credit challenge used a search that tried replacing one fighter at a time, retaining teams whose smallest winning margin held or improved. It demonstrates one possible lineup. It cannot tell us how often a five-option Draft will offer those picks. The patch also changed several rules at once, so the comparison cannot isolate the effect of a single ability.</p>
<p><a class="cta" href="/">Play a run</a> &nbsp; <a href="/guides/first-run">Walk through a first draft</a> · <a href="/updates">Read the patch notes</a></p>`
  });
}

// Compare legal Draft policies. Keep seeds fixed and score each climb only up to its first loss.
{
  const policies = ["Highest rating", "Best open role", "Best role per credit"];
  function trial(seed,policy) {
    let credits=BUDGET, pool=CHARACTERS.slice(), roles=ROLES.slice(), team=[], forced=0;
    while(roles.length){
      const reserve = pool.slice().sort((a,b)=>a.cost-b.cost).slice(0,roles.length);
      const legal = c=>c.cost+reserve.filter(x=>x!==c).slice(0,roles.length-1).reduce((n,x)=>n+x.cost,0)<=credits;
      let options=drawFrom(pool,5,seed^(team.length*2654435761)).filter(legal);
      if(!options.length){ options=[reserve[0]];forced++; }
      let top=null;
      for(const character of options)for(const {id:roleId} of roles){
        const fit=seatRating(character,roleId);
        const score=[character.rating*1000+fit,fit,fit/character.cost][policy];
        if(!top || score>top.score) top={character,roleId,fit,score};
      }
      const {character,roleId}=top;
      credits-=character.cost;
      pool=pool.filter(c=>c!==character);
      roles=roles.filter(r=>r.id!==roleId);
      team.push(top);
    }
    const ordered=ROLES.map(r=>team.find(m=>m.roleId===r.id));
    const reached=ladderReach(ordered).reached;
    return {team,credits,forced,reached};
  }
  const samples=policies.map((_,i)=>Array.from({length:500},(_,n)=>trial(10001+n,i)));
  const metrics=samples.map((runs,i)=>({
    label:policies[i],avg:avg(runs.map(r=>r.reached)),spent:BUDGET-avg(runs.map(r=>r.credits)),
    forced:runs.filter(r=>r.forced).length,clears:runs.filter(r=>r.reached===10).length
  }));
  const example=samples[1].findIndex((r,i)=>r.reached>samples[0][i].reached && r.team[0].character!==samples[0][i].team[0].character);
  const best=metrics.reduce((a,b)=>a.clears>b.clears?a:b);
  const fmt=n=>n.toFixed(2);
  const exampleTable = example<0?"":`
    <h2>Play through draft ${10001+example}</h2>
    <p>This is the first seed where choosing for the seat changed the opening pick and cleared more rungs. It illustrates a decision, not the average outcome. Try hiding the later picks and decide which roles you would save.</p>
    ${table(["Pick","Highest rating","Best open role"],Array.from({length:PICKS},(_,i)=>[i+1,...samples.slice(0,2).map(batch=>{
      const {character,roleId,fit}=batch[example].team[i];
      return `<b>${esc(character.name)}</b><br>${esc(ROLES.find(r=>r.id===roleId).name)} · ${character.rating} → ${fit} pts`;
    })]))}
    <p>Read the arrow as base rating to placement points. On the opening draw, the two choices scored ${samples[0][example].team[0].fit} and ${samples[1][example].team[0].fit} respectively. Even an equal score can change the next decision because only one seat of each kind exists. Compare the second picks to see which roles were still available.</p>
    <details class="box"><summary style="cursor:pointer">Reveal both results</summary><p>The highest-rating team cleared ${samples[0][example].reached} rungs. The placement team cleared ${samples[1][example].reached}. Choosing by points per credit instead cleared ${samples[2][example].reached}. These teams diverge after the first pick, so one fighter alone cannot explain the gap.</p></details>`;
  shell({
    file:"insights/draft-strategy.html",canonical:"/insights/draft-strategy",active:"/insights",
    title:"Best AnimeVS draft strategy? We tested 1,500 teams",
    description:"Compare three ways to spend 50 credits in AnimeVS. Explore ladder clear rates, forced budget picks and a seven-turn example from 1,500 simulated drafts.",
    body:`${crumbs(["/","Home"],["/insights","Insights"],[null,"Draft strategy"])}
    <h1>What wins more drafts with 50 credits?</h1>
    <p class="lede">A strong fighter, a good fit or a bargain? We played the same 500 starting seeds three ways. <b>${best.label}</b> led the test with ${best.clears} full clears out of 500.</p>
    <p>Imagine your first draw offers a high-rated Captain and a lower-rated Healer. Before comparing prices, check the points each would actually put on the board. If the Healer matches the Captain, you can take that score now and keep Captain available for the next draw.</p>
    <h2>How often did each strategy win?</h2>
    ${metrics.map((m,i)=>`<div style="margin:16px 0"><strong>${m.label}</strong> · ${m.clears} clears (${(m.clears/5).toFixed(1)}%)<div style="height:10px;border-radius:8px;background:#303039"><div style="border-radius:8px;height:100%;width:${m.clears/5}%;background:${["#fb918b","#5ee4bf","#f8c862"][i]}"></div></div></div>`).join("")}
    <p>These are simulated runs with the current roster. Real players can reroll, plan combos and change tactics. None of the three approaches used those advantages.</p>
    <h2>What happened to the budget?</h2>
    ${table(["Rule","Mean rungs","Mean spend","Forced picks¹"],metrics.map(m=>[m.label,fmt(m.avg),fmt(m.spent),m.forced+"/500"]))}
    <p class="small muted">¹ Runs with at least one draw where the game had to offer a cheap replacement because all five options would have broken the reserve rule.</p>
    <p>The two top-scoring approaches spent an average of ${fmt(metrics[0].spent)} and ${fmt(metrics[1].spent)} credits. The bargain strategy left ${fmt(BUDGET-metrics[2].spent)} unused. Credits only buy the next pick. You get no bonus for taking them into the final fight.</p>
    <p>That distinction matters if you have seen our <a href="/insights#build">December 30-credit ladder clear</a>. That squad was deliberately assembled for overlapping bonds and tags. Buying the cheapest source of placement points on every turn makes no such promise.</p>
    ${exampleTable}
    <h2>Try it in your next run</h2>
    <ol><li>Compare each affordable fighter in their strongest remaining seat. Use the <a href="/guides/tier-list">role rankings</a> for close calls.</li>
    <li>Before you spend, count the seats left and check which cheap fighters can still fit them. Watch for the reserve rule on your last two draws.</li>
    <li>Break a close tie by checking <a href="/guides/synergy">duo bonuses</a> or the tag you need for a combo. Those points are outside the placement calculation.</li></ol>
    <h2>How to repeat the test</h2>
    <p>For seeds 10001 through 10500 we used the game’s five-option draw, excluding previous picks. On turn zero through six the draw seed is the starting seed XOR the turn number multiplied by 2654435761. We reserved the cost of the cheapest remaining distinct fighters needed for a full squad. If no option qualified we used the cheapest available fighter.</p>
    <p>Highest rating selects by base rating, breaking ties by placement score. Best open role maximises placement points across affordable fighter and seat combinations. The third rule divides that score by cost. Remaining ties use draw order then role order. Picks stay in their original seats. Each run stops at the first loss, with rounded ties advancing. The calculations run again when the site builds, so a future roster update may change the results.</p>
    <p><a class="cta" href="/">Try Draft</a> &nbsp; <a href="/guides/budget-strategy">Compare budget picks</a></p>`
  });
}

if (headProblems.length) { console.error("build-content: fix these before the pages can be built:\n  " + headProblems.join("\n  ")); process.exit(1); }
const urls = ["/", ...written.map((w) => w.canonical)];
fs.writeFileSync(path.join(OUT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => { const w = written.find((x) => x.canonical === u); const mod = u === "/" ? isoDate(PAGE_DATES["/"]) : w && w.lastmod; return `  <url><loc>${SITE.url}${u}</loc>${mod ? `<lastmod>${mod}</lastmod>` : ""}</url>`; }).join("\n")}\n</urlset>\n`);
fs.writeFileSync(path.join(OUT, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE.url}/sitemap.xml\n`);

const total = written.reduce((s, w) => s + w.words, 0);
console.log(`build-content: ${written.length} pages, ~${total.toLocaleString()} words of body text`);
for (const w of written) console.log(`  ${w.canonical.padEnd(26)} ${String(w.words).padStart(6)} words`);
