// The dated log of what changed, newest first. One list, used in two places:
// build-content.mjs turns it into the /updates page, and the home screen shows
// the latest entries under "What's new". Add new entries at the TOP.
//
// Each entry: [date, title, [items]]. Items may contain simple HTML (<a>, <b>);
// the home screen strips the tags and shows plain text.
export const UPDATES = [
  ["1 January 2027", "Career badges, rematches and practice runs", [
    "Open Career below the game modes to track Ladder 2, earn badges and follow your visit, solo and Daily streaks.",
    "Test role swaps on your results screen without changing XP. Save your team as a PNG or invite your rival to another Versus match.",
    "Blind Draft now restores picks and rerolls in the same tab. Some rival squads have new names. Their lineups and difficulty are unchanged."
  ]],
  ["1 January 2027", "A tougher solo ladder", [
    "Spin and Draft still open against the same Hashira squad. Rivals on rungs 2 to 10 now hit harder, especially from Cursed Elite onwards.",
    "The budget stays at 50 credits. See <a href='/guides/ladder'>every rival multiplier</a> and the new results from <a href='/insights/draft-strategy'>1,500 simulated drafts</a>."
  ]],
  ["1 January 2027", "Three ways to spend 50 credits", [
    "Compare three strategies across <a href='/insights/draft-strategy'>1,500 simulated drafts</a>. Find advice for your next opponent on the results screen.",
    "See your active play time by mode under Community. Sharing session summaries is optional."
  ]],
  ["1 January 2027", "A ladder clear with 20 credits to spare", [
    "The first <a href='/insights'>AnimeVS Insights study</a> breaks down a 30-credit squad, four Damage picks and 10,000 simulated matchups.",
    "The home screen now features strategy guides and a weekly fighter. A small support banner replaces the welcome dialog."
  ]],
  ["30 December 2026", "Seven roles for both sides", [
    "Ladder rivals now fill every role once. We retuned all ten opponents and kept the mixed roster and 50-credit draft.",
    "Counter immunity now works even when only one side has it. Clutch grants half its bonus in Versus, rounded up.",
    "New ability effects include copying rating, suppressing a neighbour buff and reflecting a counter. Selected fighters now show their form alongside their name.",
    "Revised prices apply to future picks. Fighters already chosen in a saved draft keep their original price."
  ]],
  ["28 November 2026", "Sharper tags, team combos and new abilities", [
    "Every fighter now carries only the few tags that define them, so where you seat them and who you pair them with matters more.",
    "New team combos: stack fighters who share a tag, such as four element fighters for Elemental Storm, and your team earns a named bonus. There are 15 to find.",
    "Six new kinds of ability. Some reward crewmates from the same series, some reward going it alone, some hunt a tag on the rival squad, and some double up toward a combo.",
    "The build board now shows what each open seat would add before you commit, marks the best seat, and lights up abilities and combos as they switch on.",
  ]],
  ["28 November 2026", "A full review: fixes, clearer numbers and corrected guides", [
    "The numbers next to each fighter now include their ability bonuses, and the results screen lists the rest, so everything on screen adds up to your team's score.",
    "Fixed a Draft bug where tapping an old option during a reroll could hand you a duplicate fighter or a dead end.",
    "A rung is never lost when the two scores shown are equal. Scores are compared exactly as displayed.",
    "If the game updates while you have it open, it now offers a reload instead of going blank.",
    "Mirko and Reze had a broken ability that did nothing. Both now have a working one.",
    "Every fighter's ability now has its own name from their series, such as Kakashi's Copy Ninja and Reiner's Armored Titan. Before, most fighters shared one of seven generic names. The effects are unchanged.",
    "The <a href=\"/guides/ladder\">ladder guide</a> now lists the cheapest counters against every rival squad, and several mistakes in the <a href=\"/guides/counters\">counters</a> and <a href=\"/guides/budget-strategy\">budget</a> guides are corrected.",
    "Pages load faster and work better with screen readers and keyboards.",
    "Versus rooms are now locked to their two players. Nobody else can change a room, and your locked team stays hidden from your rival until you have both locked in.",
    "Auction rooms are now refereed by the server. It deals the fighters in an order neither player can see in advance, keeps the clocks, and checks every bid.",
  ]],
  ["21 November 2026", "Fixes, zoom and a steadier Daily", [
    "Four new guides: <a href=\"/guides/first-run\">a full run worked through step by step</a>, <a href=\"/guides/common-mistakes\">six mistakes that end runs early</a>, <a href=\"/guides/daily-strategy\">Daily puzzle strategy with the best opening guesses</a> and <a href=\"/guides/design-notes\">design notes</a> on why the rules are what they are.",
    "You can now pinch to zoom the game on phones and tablets.",
    "The Daily puzzle keeps a fixed order of answers, so adding new fighters no longer reshuffles upcoming puzzles. The streak counter also resets correctly when a streak lapses.",
    "Blind Draft rooms: a full room can no longer be entered by a third player, and reloading the page puts you back in your seat.",
    "Blind Draft rooms also recover by themselves if a live update is missed, so a match can no longer get stuck waiting for a reveal.",
    "Discard and reroll never hands back the fighter you just threw away.",
    "The home page now explains how a run works and how a team is scored, and mistyped addresses show a proper not-found page.",
  ]],
  ["7 November 2026", "Signature roles are always a perfect fit", [
    "A fighter placed in their signature role now always counts as a <a href=\"/guides/scoring\">perfect fit</a>, plus the +10 signature bonus. Before, 56 of the 156 fighters only got a good fit or no tag match there, which looked wrong for their best role.",
    "Opponent teams on the ladder benefit too, since they are placed in the roles that suit them best.",
  ]],
  ["2 November 2026", "New strategy guides", [
    "Added a <a href=\"/guides/tier-list\">tier list with the best picks for every role</a>, including budget picks and clutch fighters for rungs 6 to 10.",
    "Added a <a href=\"/guides/synergy\">synergy guide</a> covering every pair, the groups of three, and a test of single-anime teams on the ladder.",
    "Added an <a href=\"/guides/auction-strategy\">Auction strategy guide</a> with fair prices by tier from simulated auctions.",
    "Every guide now shows when it was last updated.",
  ]],
  ["27 October 2026", "Smoother and faster", [
    "New animations on the home screen, battles and results, with smooth scrolling on desktop. Everything respects your device's reduced-motion setting.",
    "The game now loads less on first visit; Versus and the Daily puzzle download only when you open them.",
  ]],
  ["15 October 2026", "New home screen and game screens", [
    "Redesigned home screen with your rank, XP, best rung and daily streak, all saved on your device.",
    "Spin and Draft screens show your role progress, and you can place a fighter with one tap right under the reel.",
    "Fixed the Daily puzzle search box spilling off narrow phone screens.",
  ]],
  ["13 October 2026", "Guides and character database", [
    "Launched the <a href=\"/guides\">guides</a> and the searchable <a href=\"/characters\">character database</a>.",
    "Removed the advertising bar from game screens.",
  ]],
  ["11 October 2026", "Auction mode", [
    "Versus now has a live <b>Auction</b>: fighters come up one at a time and you bid against your rival with $50.",
  ]],
];
