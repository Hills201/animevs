# animeVS

A deterministic anime team-drafting game. Spin or draft a squad of seven, slot them into roles, and climb a ten-rung ladder of anime dynasties. Challenge a friend in a live room: build blind, or bid against each other in an auction. There's also a daily guess-the-character puzzle.

Built with React + Vite. The solo modes and the Daily puzzle are fully static. Live Versus rooms use a small Supabase database (see below).

---

## Run it locally

You need [Node.js](https://nodejs.org) installed (version 18 or newer).

```bash
npm install      # install dependencies (first time only)
npm run dev      # start the local dev server
```

Then open the URL it prints (usually http://localhost:5173).

To make a production build:

```bash
npm run build    # outputs static files into /dist
npm run preview  # preview that build locally
```

---

## Deploy it publicly (free)

### Option A — Vercel (recommended, auto-deploys on every push)

1. Push this folder to a new GitHub repository (see below).
2. Go to [vercel.com](https://vercel.com) and sign in with GitHub.
3. Click **Add New → Project**, pick your repo, and click **Import**.
4. Vercel auto-detects Vite. Leave the defaults:
   - Build command: `npm run build`
   - Output directory: `dist`
5. Click **Deploy**. You'll get a public URL like `animevs.vercel.app`.

Every time you `git push`, Vercel rebuilds and updates the live site automatically.

### Option B — Netlify

Same idea: sign in at [netlify.com](https://netlify.com) with GitHub, import the repo, and it detects Vite. Build command `npm run build`, publish directory `dist`.

### Option C — GitHub Pages

Works too, but needs a small base-path tweak in `vite.config.js`. Vercel/Netlify are simpler; use one of those unless you specifically want Pages.

---

## Push to GitHub

From inside this folder:

```bash
git init
git add .
git commit -m "Initial commit — animeVS"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

Replace `YOUR_USERNAME/YOUR_REPO` with your actual repo (create an empty one first at [github.com/new](https://github.com/new)).

---

## Live Versus rooms (Supabase)

Versus has two formats and each uses its own table:

| Format | Table | Setup |
|---|---|---|
| Blind Draft | `rooms` | `supabase-auction.sql` |
| Auction | `auction_rooms` | `supabase-auction.sql` |

`supabase-auction.sql` describes both tables as they are deployed: the columns, the access rules, the seat-key functions, live updates, and a daily job that removes rooms more than a day old. The live project already has all of it. Run the file in the Supabase SQL Editor only when setting up a new project; it is safe to run again.

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` locally in `.env.local` and in Vercel's Environment Variables (see `.env.example`). Without them the Versus screens show "live rooms unavailable".

### Who can change a room

There are no accounts, so a seat is proved with a random secret (a "seat key") the browser tab makes up when it creates or joins a room and keeps in `sessionStorage`. The database stores only a hash of it in `room_seats`, a table the public cannot read. Anyone who knows a room code can read the room, but every change goes through a database function (`blind_create`, `blind_join`, `blind_lock`, `auction_new`, `auction_sit`, `auction_act`, `auction_lock`) that checks the key first. Direct inserts, updates and deletes are refused.

A locked team stays in `room_seats` until both players have locked, then both are published together, so neither player can read the other's line-up early.

### How Auction mode works

- The database runs the auction. The browser sends a move (`start`, `bid`, `fold`, or "this clock ran out") to `auction_act`, and the SQL function `_auction_step` works out the result. A player with a modified game cannot bid more than they have, raise their own bid, or close a lot early.
- The order the fighters come up in is drawn by the database and kept in `auction_secrets`, which the public cannot read. The room shows only the fighter on the block, so nobody can look ahead.
- The clocks are checked by the database. Each browser runs its own countdown for display and asks for the advance when it ends; asking early does nothing.
- Every move names the position it was made against (`phase:lot:seq`), so a move from an out-of-date screen changes nothing.
- The host's game sends its fighter list (ids and costs) when creating a room and the database publishes a fingerprint of it. The guest's game checks the fingerprint, so two players on different versions of the roster are told to reload instead of playing a broken match.
- Each player must keep $1 back for every empty slot, so nobody can be left unable to finish a team.
- The same rules exist as pure functions (`auction*` in `src/App.jsx`). They are the reference, the health check plays whole auctions through them, and **a rule change must be made in both places**. `supabase-auction.sql` holds the SQL.
- Still decided in the browser: which seat each fighter goes in, and the final score from the two published teams. A line-up that is not the seven fighters that player won is rejected by the rival's game.

## Health check

```bash
node healthcheck.mjs
```

Checks roster data, share-link codec order, duo synergies, NaN safety, ladder difficulty, the Daily puzzle, and plays hundreds of bot-vs-bot auctions. It exits non-zero on any failure, so it can gate a deploy.

## Editing the roster

The fighters live in `src/fighters.json`, one fighter per line.

### The fighter editor

Open the site with `?edit` on the end (for example `https://www.animevs.app/?edit`). It is not linked from the game.

- Search a fighter and change the rating, cost, tier, signature role, tags or ability.
- **Review & save** lists the changes in words and runs a balance check: how far 300 random teams climb before and after.
- **Save** makes one commit to `main`. Vercel then rebuilds, and the editor shows when the change is live, or that the build failed, with an **Undo this save** button.

Without a token the editor is a sandbox: you can try edits and run the balance check, but not save. To save, create a GitHub fine-grained access token (GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens) limited to this repository, with **Contents: Read and write** and **Commit statuses: Read-only**, and paste it into the editor. It is kept in that browser only and sent only to GitHub. Give it an expiry date; anyone who has it can change this repository.

### The build is the gate

`npm run build` runs `healthcheck.mjs` first. If a roster breaks the game's rules (a ladder that luck can clear, one that cannot be cleared at all, an invalid fighter) the build fails, Vercel does not deploy it, and the live site keeps running the previous version.

### By hand

You can also edit `src/fighters.json` directly, then run `node healthcheck.mjs` before you push.

### Adding a fighter

The editor changes existing fighters only. A new fighter also needs:

- its id appended to the end of `CODEC_IDS` in `src/App.jsx`, never inserted, or existing share links will point at the wrong fighters;
- a row in `CHARACTER_FACTS` in `src/animeFacts.js` (the Daily puzzle's clues);
- a line in `DAILY_ADDED` in `src/animeFacts.js` with the date you added it, for example `["new-fighter-id", "2026-12-01"]`. The Daily answer follows a frozen order (`DAILY_DECK`); a new fighter waits for the current cycle to finish and then joins the end of every later cycle.

The health check fails if any of these is missing.

## What the build checks

`npm run build` runs, in order:

1. `healthcheck.mjs`: roster integrity (including every ability's required fields), share-link codec order, ladder difficulty, the Draft budget, the Daily puzzle and simulated auctions.
2. `build-content.mjs`: generates the guide pages. It stops if any page's text would contain "undefined", "NaN" or an unrendered template, or if a title or description would be truncated by search engines.
3. `vite build`.

If any step fails, Vercel does not deploy and the live site keeps the previous version.

Fonts are served from `public/fonts` (Anton and Barlow, both under the SIL Open Font License), not from Google Fonts.

## Notes

- Both players in a Blind Draft need the same roster version for team codes to resolve identically. Auction rooms are always consistent because both clients derive the lot order from the same seed in the room.
