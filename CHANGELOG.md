# Changelog

## Tags, combos and abilities rework, stage 1 (28 November 2026)
- **Sharper tags.** Fighters averaged 5.8 tags and three tags sat on over 110 of the 156 fighters, so tags rarely decided anything. Every fighter now carries only the 2 to 5 that define them (average 3.9). Tier caps drop from 9/7/6/5/4 to 5/5/4/4/3.
- **Team combos.** 15 named bonuses, one per tag, for stacking fighters who share it: +10 at the number needed, +4 per extra fighter, capped at +18. Common tags need more (6 melee) and rare ones two (giant, heal, psychic). Player-only on the solo ladder, like duos; both teams in Versus.
- **Six new ability kinds**: underdog, series bond, lone wolf, specialist, hunter and catalyst. 68 fighters move to them; "+X in one role" drops from 75 fighters to 7. Ability names are unchanged.
- **Live preview on the build board.** Each open seat shows what the fighter in hand would add there and what it would switch on, the best seat is marked, seated fighters show points received from the team, abilities light up when their condition is met, and the combo bar shows what is paying and what is one fighter short. Works in Spin, Draft, Blind Draft and Auction.
- The fighter editor offers the new kinds and checks that a specialist or catalyst names one of the fighter's own tags. The health check tests each new kind on and off, combo thresholds and caps, and that ladder squads earn no combo.
- Balance after the change: random teams average 4.4 rungs (was 4.0), none clear the ladder, and a strong team still can. Ladder boosts are unchanged.
- Stage 2 (abilities you trigger yourself) is not in this change.

## Auction rules moved into the database (28 November 2026)
- Before, each browser worked out the auction's next state and sent it. A seated player with a modified game could send anything: extra money, a fighter they did not win, a lot closed the instant they bid. Now the browser sends only a move and the database applies the rules (`_auction_step`, `auction_act`).
- The order of the lots is drawn by the database and kept private. Before, it followed from a seed in the room, so a player could work out every fighter still to come.
- The clocks are enforced by the database: the reel, the bidding clock and the pause after a sale cannot be cut short.
- The guest's game checks a fingerprint of the host's fighter list, so two players on different versions of the roster are told to reload.
- The SQL rules were compared with the game's own rules move for move: 30 full auctions, 4,056 moves (2,296 allowed, 1,760 refused), 19 ending in auto-fill, 0 differences.
- The pure `auction*` functions in `src/App.jsx` stay as the reference and for the health check. A rule change must now be made in both places.

## Rooms locked to their two players (28 November 2026)
- Before, anyone who knew a six-character room code could change that room with the site's public key: mark a player ready, overwrite a team, rewrite an auction. Now each tab holds a random seat key (in `sessionStorage`), the database stores only its hash, and every change goes through a function that checks it. Direct inserts and updates on `rooms` and `auction_rooms` are refused; reading stays open, which live updates need.
- A locked team is no longer readable in the room row before the reveal. It waits in a private table and both teams are published together once both players have locked. This closes a way to peek at a rival's team in Blind Draft and at their line-up in Auction.
- A finished auction cannot be changed, and a locked team cannot be swapped.
- Rolled out in three steps so no match broke: functions added, game switched to them, open write access removed. `supabase-auction.sql` describes the final state.

## Ability names (28 November 2026)
- 118 fighters shared seven generic ability names ("Ranged Barrage", "Blinding Speed", "Guard Field" and so on). Each now has its own name from the source material, approved by the owner. All 156 ability names are distinct.
- Names only: every ability keeps its type and numbers, so scores, balance and share links are unchanged.

## Full review pass (28 November 2026)
Two independent reviews (game code; guide pages and SEO) plus Lighthouse and axe audits of the live site. Everything below was verified in a browser or against the source.

**Game bugs**
- A deploy no longer blanks the app for people who already have it open. Screens that load on demand sit behind an error boundary with a Reload button, and the page reloads itself once when a code file from an old deploy is missing.
- Draft: the old five options are removed as soon as a reroll starts. They used to stay tappable while the reel spun, which could hand out a duplicate fighter or a dead end.
- Draft: the reserve is now the real cost of the cheapest fighters still available, not "cheapest cost times slots", so a run cannot be stranded if the cheap fighters run out. The health check asserts the seven cheapest fit the budget.
- Scores are compared as displayed (whole numbers), on the ladder and in Versus. A rung could be lost at "770 to 770".
- Mirko and Reze had a corrupted ability (`rival_bonus` with no bonus, aimed at a squad that is not on the ladder) that printed "+undefined" and never fired. Both are `tag_projection: barrier`, which their stray `tag` field shows was intended. The health check now validates every ability's required fields.
- Per-fighter numbers include seat-fixed ability bonuses (role synergy, adaptable), and results list the remaining "abilities" total, so what is on screen adds up to the team score.
- The battle animation no longer restarts when the app re-renders (the results screen was handed a new team array each time).
- Home parallax now attaches (it asked for the smooth scroller before it existed).
- Copy buttons fall back when the Clipboard API is missing and never fail silently; a cancelled share sheet no longer says "Copied".
- Auction: "Leave" asks for confirmation once the auction is running; the how-to explains the four-unsold rule.

**Fighter editor**
- A failed Undo keeps the roster it was restoring. Edits made before connecting are carried over field by field. A rejected token is forgotten and Connect retries. Leaving with unsaved changes asks first. Every field is labelled.

**Accessibility** (axe: 0 findings on 17 game screens and 19 static pages; guide pages Lighthouse 91 → 100)
- One `<main>` landmark; dialogs are announced, close on Escape and return focus; inputs are labelled; the Daily grid and wide tables scroll from the keyboard; a skip link on static pages.
- Dim grey text lifted to at least 4.6:1. Filled red buttons use a deeper red (`#dc1f29`, 4.9:1 under white text).

**Guides**
- Ladder guide: the per-rung counter advice was backwards ("bring more than 7 psychic tags"). It now lists the cheapest counters against each squad and the rival counters you can block.
- Counters guide: corrected the "weak spot" and "stacking" tips and the reward table (Situational edges cap at a fourth point).
- Corrected statements about rival seating and clutch, Auction bidding, the Support signature family, Daily clue colours, saved progress, and several counts that disagreed with their tables. Stale literals are now computed.
- Privacy: says the feedback email is optional rather than never asked for, discloses that Google's ad script loads site-wide, and names the companies that handle data.

**SEO and speed**
- Fonts are served from the site (`public/fonts`), removing the render-blocking request to Google Fonts.
- Share image (`og.png`), Twitter card, web app manifest, and structured data (WebSite/VideoGame, Article, BreadcrumbList, FAQPage). Titles no longer double the brand; descriptions fit. Sitemap has last-modified dates.
- Security headers on every response (`nosniff`, `SAMEORIGIN`, referrer and permissions policies).
- The content build refuses to write a page whose text contains "undefined", "NaN" or an unrendered template, or whose title or description would be truncated.

## Fighter editor (28 November 2026)
- New owner-only screen at `/?edit` for changing fighters' ratings, costs, tiers, signature roles, tags and abilities from a phone. It lists changes in words, runs a balance check (300 simulated teams, before and after), and saves with one commit to `main` through GitHub's API using a token kept on the device.
- After a save it shows when the change is live or that the build failed, and can undo the save.
- The roster moved from the `CHARACTERS` array in `src/App.jsx` to `src/fighters.json` (one fighter per line). The data is unchanged: every generated page is byte-for-byte identical.
- `npm run build` now runs `healthcheck.mjs` first, so a roster that breaks the game's rules fails the build and never reaches the live site.
- The editor is a separate download; players never load it.
- Commit titles from the editor use the most detail that fits on one line (the change, else the fighter names, else a count) and are never cut mid-sentence. The full change is always in the commit body.

## Blind Draft no longer depends on live pushes alone (21 November 2026)
- Blind Draft rooms now re-check the room every 3 seconds as a safety net, the way Auction rooms already did. Before, a player whose live update was missed (an opponent joining at once, or a dropped connection) kept a stale screen until they reloaded, and a missed "both locked" meant the match never revealed for them.
- Room updates are forward-only, so a late copy of the room can't undo newer state on screen.
- Found by playing real matches on the live site. With one player's live connection cut, the old code passed 1 of 5 checks and the new code passes all 5.

## Database: no public delete, daily clean-up (21 November 2026)
- On the live Supabase project, the single "anyone can do everything" rule on `rooms` and `auction_rooms` was replaced by separate create, read and update rules. The public can no longer delete rooms.
- A daily job (`animevs-delete-old-rooms`, 04:17 UTC) now deletes rooms more than a day old. 656 old Blind Draft rooms and 323 old Auction rooms were removed when it was set up.
- `supabase-auction.sql` now describes both tables, the access rules, live updates and the clean-up job exactly as deployed, and the README points to it for both formats.

## Four new articles (21 November 2026)
- `/guides/first-run`: one ordinary team followed from the draw to the rung that stops it, with every score and the best single swap.
- `/guides/common-mistakes`: six habits that end runs early, each measured across 600 simulated teams.
- `/guides/daily-strategy`: what each Daily clue is worth and the best and worst opening guesses, from testing every fighter against every answer.
- `/guides/design-notes`: the reasons behind the rules, taken from the comments and change log in the source.
- All four are generated in `build-content.mjs` like the other guides: the prose is fixed, and every figure in it is measured at build time from the game data, with seeded samples so builds are repeatable. The content build takes about 12 seconds (it was about 5).
- Linked from the guides hub, the home screen, the static intro in `index.html`, the not-found page, the sitemap and the Updates page.

## Privacy page: contact email (21 November 2026)
- The Privacy page now gives the contact email, in "Your rights" and in a new "Contact" section, and its "Last updated" date is 21 November 2026.
- The list of what is stored in the browser now also mentions the Spin and Draft record (rank, XP, best rung) and the Ko-fi message timer, which were saved on the device but not listed.

## Contact email (21 November 2026)
- The Contact page now shows an email address (`contactEmail` in `build-content.mjs`), both as its own line and as the first route for rights-holder enquiries.

## Readable home page (21 November 2026)
- The home screen now has plain text under the play cards: what animeVS is, how a run works, how a team is scored, the other modes and the latest updates. The numbers in it are read from the game data, so they stay correct when the roster, counters or ladder change.
- The static intro in `index.html` (what search engines and slow connections see before the game loads) carries the same explanations.
- The update log moved to `src/updates.js` so the `/updates` page and the home screen's "What's new" share one list. New entry for 21 November.
- The Daily puzzle's facts database no longer loads with the home screen (`src/dailyClock.js` holds the two small things the home screen needs). First load is slightly smaller than before, even with the new text.

## Real "not found" page (21 November 2026)
- `vercel.json` no longer rewrites every unknown address to the home page. Mistyped or made-up URLs used to return the game as if they were real pages; they now return a proper 404.
- New generated `404.html` with links back to the game and the guides. It is marked `noindex`, carries no ad script and is left out of the sitemap.
- Game links are unaffected: rooms, shared results and the Daily all use `/?...` on the home page.
- Shared result links and auction invite links are now always built on the home page address, and an address with a trailing slash (such as `/guides/`) redirects to the page without it.
- Known edge case: a result link that was copied while the game was open at a wrong address (for example `/play?result=...`) used to work by accident and now shows the not-found page.

## Pinch-zoom enabled (20 November 2026)
- `index.html` no longer sets `maximum-scale=1.0, user-scalable=no`, so players can pinch to zoom the game on phones and tablets.
- Text fields are 16px on touch screens, which stops iOS from zooming the page in by itself when a field is tapped.

## Daily rotation no longer reshuffles (20 November 2026)
- The Daily answer order is now a frozen list (`DAILY_DECK` in `src/animeFacts.js`) instead of a shuffle of the roster done at runtime. The list is today's order, so the schedule that was already running is unchanged.
- Before, adding one character (or even reordering `CHARACTERS`) reshuffled every upcoming puzzle and could bring back an answer from a few days earlier.
- New characters go in `DAILY_ADDED` with the date they were added. They wait for the current cycle to end, then join the end of every later cycle.
- `healthcheck.mjs` fails if a character is in neither list, and proves that adding one leaves the running cycle untouched.

## Bug-fix pass (20 November 2026)
- **Blind Draft rooms:** a third person entering a room code could take over the "Player B" seat of a room that was already full (the seat claim never checked that it had actually won the seat). The claim is now checked, and a full room says so.
- **Blind Draft rooms:** the room code is now kept in the URL, so reloading the page puts you back in the same room and seat, with your locked team restored.
- **Team and result codes:** codes that are too short, repeat a fighter or a role, or point at a role that doesn't exist are now rejected. Before, a hand-edited code could field the same fighter seven times in Versus, or crash the shared-result page.
- **Spin and Blind Draft:** "Discard & reroll" can no longer hand back the fighter you just threw away.
- **Daily:** the streak counter on the puzzle screen now shows 0 once a streak has lapsed (the home screen already did). A puzzle left open past midnight UTC stays on the day it was opened instead of mixing two days' guesses.
- Leaving a screen mid-spin now stops the reel and its sounds.
- Added the missing `supabase-auction.sql` that the README and the in-game error message point to.
- `public/updates.html` is generated at build time and is now git-ignored like the other generated pages.
- Removed the unreachable code-paste flow left over in `src/Versus.jsx`.

## Signature roles always perfect fit (7 November 2026)
- `roleFit` now treats a fighter's signature role as at least 2 matching tags, so it is always "Perfect fit · Signature" (+25). 56 of 156 fighters were only a good fit or no match before.
- Guide text (in-game and generated pages) updated to match.
- Ladder boosts are back at their original values (0.714 up to 1.012). The 7% ladder reduction was removed again.

## New guides (2 November 2026)
- Three new generated guides: `/guides/tier-list` (best picks per role, clutch picks), `/guides/synergy` (every pair, groups of three, single-anime ladder test) and `/guides/auction-strategy` (exact rules, fair prices from 400 seeded simulated auctions).
- New dated `/updates` page; every guide shows an "Updated" date (edit `PAGE_DATES` in `build-content.mjs` when you change a page).
- New pages linked from the home screen, the crawlable intro in `index.html`, the guides hub, the footer and the sitemap.

## Motion + speed pass
- Added **GSAP** (entrances, battle/results sequences, scroll reveals, parallax), **Lenis** (smooth wheel scrolling, desktop mouse/trackpad only) and **React Bits** components (SpotlightCard, ShinyText, Magnet, SplitText, CountUp). Licence: React Bits is MIT + Commons Clause, (c) David Haz; attribution kept in `src/reactbits.jsx` and `src/SplitText.jsx`.
- All motion is skipped for `prefers-reduced-motion`; phones keep native scrolling.
- Speed: Versus (and the Supabase client), the Daily puzzle, SplitText, Lenis, Analytics and Speed Insights are now loaded on demand. The first screen loads about 124 KB gzipped instead of 154 KB, and the live-play code is only fetched when someone opens Versus.
- React and GSAP are split into their own cached chunks, so a normal deploy only makes returning players re-download the small app file.
- Fonts now load from `index.html` (preconnect + `display=swap`) instead of after React starts; built files under `/assets` are cached for a year (`vercel.json`).
- Versus code moved from `App.jsx` into `src/Versus.jsx`; game logic is unchanged.

## Auction mode (Versus)
- Versus now opens on a format picker: **Auction** (new) or **Blind Draft** (the original).
- Auction: a live ascending auction for two players. A reel spins up one fighter at a time and both players bid against a clock. Each starts with $50; the winner pays their bid and the fighter is gone from the other player for good.
- Bids reset a 7s clock, a fresh lot gives 12s to open, and either player can pass or concede. If a rival can't afford to raise, the lot sells immediately.
- $1 is always reserved per empty slot, so nobody can be stranded short of a full team. If lots go unsold four times running, empty slots are filled with the cheapest unclaimed fighters.
- A fighter must be placed into a role right after it is won, with one-tap role buttons showing the fit bonus. Teams lock in and reveal through the existing PvP scoring.
- State lives in a new `auction_rooms` table (`supabase-auction.sql`); writes are compare-and-set on a version number so simultaneous actions can't corrupt a room.
- `healthcheck.mjs` now plays 770 bot-vs-bot auctions and checks money, reserve rule, termination, auto-fill, seat bias and result integrity.

## Counter system pass
- Counter rewards now scale with tag advantage and counter tier, capped at +20 per edge.
- Counter relationships are categorized as situational, core, or strong.
- Counter Immunity now removes the strongest active enemy counter rather than the first hard-coded edge.
- Projected tags remain virtual for counter math only and are surfaced as projected in the team Counter Profile.
- Added an in-build Counter Profile showing direct/projected tags and counter coverage.
- Updated the Guide to explain the revised counter rules and show counter tiers.

## Content pages (AdSense fix)
- Removed the sticky ad bar and "advertisement" placeholder from all game screens.
- New `build-content.mjs` (runs before every build) generates crawlable pages: guides, character database, About, Privacy, Contact, sitemap.xml, robots.txt.
- `index.html` now carries real intro text and links; Home links to the guides.
- `vercel.json` gained `cleanUrls`.

## Home hub
- New home screen: rank/XP profile strip, daily streak, ladder hero card with 10-rung path and next opponent's squad, Versus banner, Daily card, "Your record" tiles, daily fighter spotlight, bottom tab bar.
- Solo Spin/Draft runs now save rank, XP, best rung and averages to this browser (localStorage key `animevs-profile-v1`). Nothing leaves the device.

## Game screens
- Spin, Draft, Versus and Auction share a new header card: role progress pips, plus a credit meter in Draft.
- One-tap "Place X in…" row under the reel (phones/tablets) with each role's fit; Auction keeps its own.
- Role slots hide tag chips on phones to cut scrolling; 3D spin buttons; Draft pick card now shows tier and ability.
- Overflow fixes: Daily search box (box-sizing) and flex room-code inputs (min-width).
