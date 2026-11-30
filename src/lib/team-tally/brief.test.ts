import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { generateBrief, type BriefMatchup, type BriefTeam } from "./brief.ts";

/**
 * The Brief is the Organizer's own group-chat message (issue #622), so it is
 * checked against hand-written goldens built from the layout in the issue, not
 * against anything the generator computes. Every name is a PPA Tour pro: this
 * repo is public, and the organizer's real briefs carry real players' names.
 */

const SITE = "https://juicebrospickleball.com/tools/team-tally";

function golden(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8")
    .replace(/\r\n/g, "\n")
    .replace(/\n$/, "");
}

let tokenCounter = 0;
function team(
  captain: string,
  nickname: string | null,
  homeCourt: string,
  slotA: string,
  slotB: string,
  slotC: string,
): BriefTeam {
  tokenCounter += 1;
  return {
    captain,
    nickname,
    homeCourt,
    slotA,
    slotB,
    slotC,
    scoreLink: `${SITE}/score/team-${String(tokenCounter).padStart(2, "0")}`,
  };
}

function twelveTeamMatchups(): BriefMatchup[] {
  tokenCounter = 0;
  return [
    {
      red: team("Ben Johns", "Golden Set", "16", "Anna Leigh Waters", "Collin Johns", "Anna Bright"),
      blue: team("Federico Staksrud", "Third Shot Drop", "19", "Catherine Parenteau", "Andrei Daescu", "Jorja Johnson"),
    },
    {
      // No nickname: the line is just "Team <captain>", no quoted part.
      red: team("Hayden Patriquin", null, "17", "Tyra Black", "Gabriel Tardio", "Lea Jansen"),
      blue: team("Christian Alshon", "Kitchen Kings", "18", "Jessie Irvine", "JW Johnson", "Kaitlyn Christian"),
    },
    {
      red: team("Riley Newman", "Erne Gang", "20", "Parris Todd", "Tyson McGuffin", "Callie Smith"),
      blue: team("Jay Devilliers", "Dink Dynasty", "21", "Lucy Kovalova", "Dylan Frazier", "Vivienne David"),
    },
    {
      red: team("Connor Garnett", "Spin Doctors", "22", "Allyce Jones", "Hunter Johnson", "Jade Kawamoto"),
      blue: team("Pablo Tellez", "Lob City", "23", "Etta Wright", "Zane Navratil", "Mary Brascia"),
    },
    {
      red: team("Matt Wright", "Net Rushers", "24", "Rachel Rohrabacher", "James Ignatowich", "Sofia Sewing"),
      blue: team("Augustus Ge", "Paddle Up", "25", "Meghan Dizon", "Jaume Martinez Vich", "Kate Fahey"),
    },
    {
      red: team("Quang Duong", "Around the Post", "26", "Lacy Schneemann", "Thomas Wilson", "Jackie Kawamoto"),
      blue: team("Eric Oncins", "Speed Up", "27", "Genie Erokhina", "Jack Sock", "Judit Castillo"),
    },
  ];
}

test("a 12-Team event's Brief matches the Organizer's layout, with Flights A to F", () => {
  const brief = generateBrief({
    publicLink: `${SITE}/live/public-twelve`,
    matchups: twelveTeamMatchups(),
  });

  assert.equal(brief, golden("brief-12-teams.txt"));
});

test("a 14-Team event's Brief runs to Flight G", () => {
  const matchups = twelveTeamMatchups();
  matchups.push({
    red: team("Rob Nunnery", "Drop Zone", "28", "Alix Truong", "CJ Klinger", "Salome Devidze"),
    blue: team("Will Howells", null, "29", "Simone Jardim", "Dekel Bar", "Tyler Loong"),
  });

  const brief = generateBrief({
    publicLink: `${SITE}/live/public-fourteen`,
    matchups,
  });

  assert.equal(brief, golden("brief-14-teams.txt"));
});

test("an 18-Team event's Brief runs to Flight I", () => {
  const matchups = twelveTeamMatchups();
  for (let index = 0; index < 3; index++) {
    matchups.push({
      red: team(`Red ${index}`, null, String(30 + index * 2), "A", "B", "C"),
      blue: team(`Blue ${index}`, null, String(31 + index * 2), "A", "B", "C"),
    });
  }

  const brief = generateBrief({ publicLink: `${SITE}/live/public-eighteen`, matchups });

  assert.ok(brief.includes("🅶 Next 2 teams → Flight G\n🅷 Next 2 teams → Flight H\n🅸 Next 2 teams → Flight I\n"));
  assert.doesNotMatch(brief, /undefined/);
});

test("a blank nickname prints like no nickname at all", () => {
  tokenCounter = 0;
  const brief = generateBrief({
    publicLink: `${SITE}/live/p`,
    matchups: [
      {
        red: team("Ben Johns", "   ", "1", "Anna Leigh Waters", "Collin Johns", "Anna Bright"),
        blue: team("Federico Staksrud", "", "2", "Catherine Parenteau", "Andrei Daescu", "Jorja Johnson"),
      },
      {
        red: team("Hayden Patriquin", null, "3", "Tyra Black", "Gabriel Tardio", "Lea Jansen"),
        blue: team("Christian Alshon", null, "4", "Jessie Irvine", "JW Johnson", "Kaitlyn Christian"),
      },
    ],
  });

  assert.match(brief, /^🔴 Team Ben Johns$/m);
  assert.match(brief, /^🔵 Team Federico Staksrud$/m);
  assert.doesNotMatch(brief, /“”/);
});

test("a two-round night's Brief lists the second round on the first round's courts, numbered on", () => {
  const [match1, match2] = twelveTeamMatchups().slice(0, 2);
  const brief = generateBrief({
    publicLink: `${SITE}/live/public-four`,
    matchups: [match1, match2],
    secondRound: [
      { red: match1.red, blue: match2.red },
      { red: match1.blue, blue: match2.blue },
    ],
  });

  const section = [
    "🔁 SECOND ROUND",
    "Same teams, new opponents, on the same courts. Score it from the same link.",
    "",
    "🏓 MATCH 3 — Courts 16 & 19",
    "🔴 Team Ben Johns — “Golden Set”",
    "🆚",
    "🔵 Team Hayden Patriquin",
    "",
    "🏓 MATCH 4 — Courts 17 & 18",
    "🔴 Team Federico Staksrud — “Third Shot Drop”",
    "🆚",
    "🔵 Team Christian Alshon — “Kitchen Kings”",
    "",
    "🔄 ROUND FORMAT",
  ].join("\n");
  assert.ok(brief.includes(section), brief);

  const flights = ["After both rounds' team scores are totaled:", "🅰️ Top 2 teams → Flight A", "🅱️ Next 2 teams → Flight B"];
  assert.ok(brief.includes(flights.join("\n")), brief);
});

test("a one-Round Flight's Brief says a single round decides each flight", () => {
  const brief = generateBrief({ publicLink: `${SITE}/live/x`, matchups: twelveTeamMatchups(), flightRounds: 1 });
  assert.ok(
    brief.includes(
      "Once teams are placed into their respective flights, a single round decides each flight: Captain + Player A 🆚 Opposing Captain + Player A, and the remaining two players against the remaining two.",
    ),
    brief,
  );
  assert.ok(!brief.includes("the same 3-round team format"));
});
