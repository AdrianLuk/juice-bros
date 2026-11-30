import assert from "node:assert/strict";
import { test } from "node:test";

import { currentMatchup, liveRound, roundsOf, setupIsSet, type DocMatchup, type TeamEventDoc } from "./event-doc.ts";

function matchup(scored: boolean): DocMatchup {
  return {
    id: "m1",
    stage: "opening",
    openingRound: 1,
    number: 1,
    flightLetter: null,
    courtPair: ["16", "19"],
    redTeamId: "ben",
    blueTeamId: "fed",
    games: [
      {
        id: "g1",
        round: 1,
        kind: "captains",
        redScore: scored ? 11 : null,
        blueScore: scored ? 9 : null,
        lastEditedByKind: scored ? "team" : null,
        lastEditedByTeamId: scored ? "ben" : null,
      },
    ],
    doneAt: null,
    doneByTeamId: null,
    dreambreakerWinnerId: null,
  };
}

function night(status: TeamEventDoc["status"], scored: boolean): TeamEventDoc {
  return {
    id: "e",
    name: "Tuesday Team Night",
    date: "2026-10-13",
    status,
    teams: [],
    matchups: [matchup(scored)],
    seededAt: null,
    tieOrder: [],
    openingRounds: 1,
    flightRounds: 3,
  };
}

test("the setup stays editable until a Game has a score", () => {
  assert.equal(setupIsSet(night("opening", false)), false);
  assert.equal(setupIsSet(night("opening", true)), true);
});

test("the setup is set once the Flights are placed, scored or not", () => {
  assert.equal(setupIsSet(night("flights", false)), true);
  assert.equal(setupIsSet(night("finished", false)), true);
});

test("a Team's current Matchup moves to second round once its own first round Matchup is done", () => {
  const round1 = { ...matchup(true), id: "r1", number: 1, openingRound: 1 as const };
  const round2 = { ...matchup(false), id: "r2", number: 3, openingRound: 2 as const };
  assert.equal(currentMatchup({ matchups: [round2, round1] }, "ben")?.id, "r1");

  const done = { ...round1, doneAt: "2026-12-01T20:00:00Z" };
  assert.equal(currentMatchup({ matchups: [done, round2] }, "ben")?.id, "r2");
  assert.equal(currentMatchup({ matchups: [done, { ...round2, doneAt: "2026-12-01T21:00:00Z" }] }, "ben")?.id, "r2");

  const flight = { ...matchup(false), id: "f", stage: "flight" as const, openingRound: null, flightLetter: "A" };
  assert.equal(currentMatchup({ matchups: [round1, round2, flight] }, "ben")?.id, "f");
});

test("a one-Round Flight has one Round, live until both of its Games are in", () => {
  const unscored = matchup(false).games[0];
  const short = { games: [matchup(true).games[0], { ...unscored, id: "g2", kind: "teammates" as const }] };
  assert.deepEqual(roundsOf(short), [1]);
  assert.equal(liveRound(short), 1);
  assert.equal(liveRound({ games: short.games.map((game) => ({ ...game, redScore: 11, blueScore: 5 })) }), undefined);
});
