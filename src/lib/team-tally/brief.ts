/**
 * Writes the Brief: the message an Organizer pastes into the group chat before
 * a Team Event (team-tally/CONTEXT.md, issue #622).
 *
 * The wording, emoji and punctuation are the Organizer's own, copied from the
 * brief they already send by hand, and are kept exactly. That includes their
 * em-dashes: the site's "no em-dashes" copy rule covers Team Tally's own UI,
 * not text written in someone else's voice. The only lines Team Tally adds are
 * the Public Link (once, under TEAM MATCHUPS), each Team's Score Link (under
 * its roster), and, for the formats the Organizer's brief predates, the SECOND
 * ROUND section and the one-Round Flight sentence.
 *
 * Pure and relative-import-only, so `node --test` loads it directly.
 */

import type { FlightRounds } from "./event-doc.ts";

export type BriefTeam = {
  captain: string;
  slotA: string;
  slotB: string;
  slotC: string;
  /** Printed in quotes after the captain. Null or blank prints no quoted part. */
  nickname: string | null;
  homeCourt: string;
  scoreLink: string;
};

/** One opening Matchup, in the order the Brief numbers them (MATCH 1, 2...). */
export type BriefMatchup = {
  /** Printed first, with 🔴. */
  red: BriefTeam;
  /** Printed second, with 🔵. */
  blue: BriefTeam;
};

export type BriefInput = {
  matchups: BriefMatchup[];
  /**
   * A second opening round (empty or absent for a night with one): its Match k
   * plays on first-round Match k's courts, and is numbered on from the first.
   */
  secondRound?: BriefMatchup[];
  /** Rounds in a Flight: three (the default), or one. */
  flightRounds?: FlightRounds;
  publicLink: string;
};

/**
 * The Organizer's letter emoji for Flights A to G (a 14-Team night has 7),
 * then the same negative-squared letters on to Z for a bigger night.
 */
const FLIGHT_EMOJI = [
  "🅰️", "🅱️", "🅲", "🅳", "🅴", "🅵", "🅶", "🅷", "🅸", "🅹", "🅺", "🅻", "🅼",
  "🅽", "🅾️", "🅿️", "🆀", "🆁", "🆂", "🆃", "🆄", "🆅", "🆆", "🆇", "🆈", "🆉",
];

const FLIGHT_LETTERS = Array.from({ length: 26 }, (_, index) => String.fromCharCode(65 + index));

const OPENING = `🏓🔥 PICKLEBALL TEAM EVENT 🔥🏓
Get ready for an evening of teamwork, competition, and fun! 🎉

🕖 ARRIVAL • WARM-UP • TEAM MEET-UP
Please arrive by 7:00 PM!
When you arrive:

👋 Meet your teammates
🏓 Warm up and get some practice in
📍 Find your assigned court and team
🤝 Get organized and ready for your first round

Please make sure your entire team is ready to go so we can keep the event running smoothly and on schedule.

👥 TEAM MATCHUPS`;

const FORMAT = `🔄 ROUND FORMAT
Each team matchup consists of 3 rounds, with games played simultaneously on two courts.
The Captain will partner with each teammate once and will always play against the opposing Captain.

🏓 COURT 1 — Captain Matches
Round 1: Captain + Player A 🆚 Opposing Captain + Player A
Round 2: Captain + Player B 🆚 Opposing Captain + Player B
Round 3: Captain + Player C 🆚 Opposing Captain + Player C
🏓 COURT 2 — Teammate Matches
In each round, the remaining two players from each team will play against the remaining two players from the opposing team.
📊 Scores from both courts are combined after each round to determine the team's total score.

⏱️ GAME FORMAT
🎯 First to 11 points, win by 2
⏰ OR 15-minute time limit — whichever comes first

🏆 FLIGHTS`;

const TOTALED = "After all team scores are totaled:";
const TOTALED_TWO_ROUNDS = "After both rounds' team scores are totaled:";

const TIEBREAKER = `⚡ TIEBREAKER — DREAMBREAKER
If teams are tied, a Dreambreaker will be played.
Captains/coaches will select the singles order, with players rotating through singles play.

🏆 FLIGHT CHAMPIONSHIPS`;

const FLIGHT_FORMAT = {
  3: "Once teams are placed into their respective flights, the same 3-round team format will be used to determine the winner of each flight.",
  1: "Once teams are placed into their respective flights, a single round decides each flight: Captain + Player A 🆚 Opposing Captain + Player A, and the remaining two players against the remaining two.",
};

const SECOND_ROUND = `🔁 SECOND ROUND
New opponents on the same courts. Score it from the same link.`;

const CLOSING = `🔥 LET'S PLAY!
Come ready to:
🏓 COMPETE
🤝 SUPPORT YOUR TEAM
🎉 HAVE FUN
👋 MEET NEW PEOPLE
💪 BRING YOUR BEST GAME!

Good luck to everyone!

🏓🔥 LET THE GAMES BEGIN! 🔥🏆`;

function teamHeading(marker: string, team: BriefTeam): string {
  const nickname = team.nickname?.trim();
  return nickname ? `${marker} Team ${team.captain} — “${nickname}”` : `${marker} Team ${team.captain}`;
}

function teamBlock(marker: string, team: BriefTeam): string {
  return [
    teamHeading(marker, team),
    `Court ${team.homeCourt}`,
    [team.captain, team.slotA, team.slotB, team.slotC].join(" • "),
    `🔗 Score link: ${team.scoreLink}`,
  ].join("\n");
}

function matchupBlock(matchup: BriefMatchup, index: number): string {
  return [
    `🏓 MATCH ${index + 1} — Courts ${matchup.red.homeCourt} & ${matchup.blue.homeCourt}`,
    teamBlock("🔴", matchup.red),
    "🆚",
    "",
    teamBlock("🔵", matchup.blue),
  ].join("\n");
}

/** One line per Flight: as many Flights as opening Matchups. */
function flightLines(flightCount: number): string {
  return Array.from({ length: flightCount }, (_, index) => {
    const rank = index === 0 ? "Top" : "Next";
    return `${FLIGHT_EMOJI[index]} ${rank} 2 teams → Flight ${FLIGHT_LETTERS[index]}`;
  }).join("\n");
}

/** A second-round Match: on first-round Match `index`'s courts, Teams by name only (their rosters are above). */
function secondRoundBlock(matchup: BriefMatchup, first: BriefMatchup, number: number): string {
  return [
    `🏓 MATCH ${number} — Courts ${first.red.homeCourt} & ${first.blue.homeCourt}`,
    teamHeading("🔴", matchup.red),
    "🆚",
    teamHeading("🔵", matchup.blue),
  ].join("\n");
}

export function generateBrief({ matchups, secondRound = [], flightRounds = 3, publicLink }: BriefInput): string {
  const second =
    secondRound.length > 0
      ? [
          SECOND_ROUND,
          "",
          ...secondRound.map(
            (matchup, index) => `${secondRoundBlock(matchup, matchups[index], matchups.length + index + 1)}\n`,
          ),
        ]
      : [];

  return [
    OPENING,
    `📺 Live standings: ${publicLink}`,
    "",
    ...matchups.map((matchup, index) => `${matchupBlock(matchup, index)}\n`),
    ...second,
    FORMAT,
    secondRound.length > 0 ? TOTALED_TWO_ROUNDS : TOTALED,
    flightLines(matchups.length),
    "",
    TIEBREAKER,
    FLIGHT_FORMAT[flightRounds],
    CLOSING,
  ].join("\n");
}
