import assert from "node:assert/strict";
import { test } from "node:test";

import { flightMatchups, type DocGame, type DocMatchup, type TeamEventDoc } from "./event-doc.ts";
import { endNight, finishMatchup, placeFlights, resumeNight, setFlightRounds } from "./transitions.ts";

type Score = [number, number] | null;

function games(matchupId: string, scores: Score[]): DocGame[] {
  return scores.map((score, index) => ({
    id: `${matchupId}-g${index}`,
    round: (Math.floor(index / 2) + 1) as 1 | 2 | 3,
    kind: index % 2 === 0 ? "captains" : "teammates",
    redScore: score?.[0] ?? null,
    blueScore: score?.[1] ?? null,
    lastEditedByKind: score ? "organizer" : null,
    lastEditedByTeamId: null,
  }));
}

function opening(number: number, red: string, blue: string, courts: [string, string], scores: Score[]): DocMatchup {
  const id = `m${number}`;
  return {
    id,
    stage: "opening",
    openingRound: 1,
    number,
    flightLetter: null,
    courtPair: courts,
    redTeamId: red,
    blueTeamId: blue,
    games: games(id, scores),
    doneAt: null,
    doneByTeamId: null,
    dreambreakerWinnerId: null,
  };
}

// Match 1: t1 60, t2 49. Match 2: t3 50, t4 61. So the order is t4, t1, t3, t2.
const RED_60_49: Score[] = [
  [11, 8],
  [11, 9],
  [7, 11],
  [11, 6],
  [9, 11],
  [11, 4],
];
const RED_50_61: Score[] = [
  [8, 11],
  [9, 11],
  [11, 7],
  [6, 11],
  [11, 10],
  [5, 11],
];
const UNSCORED: Score[] = [null, null, null, null, null, null];

function night(overrides: Partial<TeamEventDoc> = {}): TeamEventDoc {
  const team = (id: string, captain: string) => ({
    id,
    nickname: null,
    homeCourt: "1",
    captain,
    slotA: `${captain} A`,
    slotB: `${captain} B`,
    slotC: `${captain} C`,
  });
  return {
    id: "event-1",
    name: "Tuesday Team Night",
    date: "2026-10-13",
    status: "opening",
    teams: [team("t1", "Ben Johns"), team("t2", "Federico Staksrud"), team("t3", "Hayden Patriquin"), team("t4", "Christian Alshon")],
    matchups: [
      opening(1, "t1", "t2", ["16", "19"], RED_60_49),
      opening(2, "t3", "t4", ["17", "18"], RED_50_61),
    ],
    seededAt: null,
    tieOrder: [],
    openingRounds: 1,
    flightRounds: 3,
    ...overrides,
  };
}

const AT = "2026-10-13T20:15:00.000Z";

function done(event: TeamEventDoc, matchupId: string, byTeamId: string | null = null): TeamEventDoc {
  const result = finishMatchup(event, matchupId, byTeamId, AT);
  assert.ok(result.ok, result.ok ? "" : result.problem);
  return result.event;
}

test("Matchup done locks it and says who marked it", () => {
  const after = done(night(), "m1", "t2");
  const m1 = after.matchups.find((matchup) => matchup.id === "m1")!;
  assert.equal(m1.doneAt, AT);
  assert.equal(m1.doneByTeamId, "t2");
  assert.equal(after.status, "opening");
  assert.deepEqual(flightMatchups(after), []);
});

test("Matchup done is refused with the database's words", () => {
  const event = night({ matchups: [opening(1, "t1", "t2", ["16", "19"], UNSCORED), night().matchups[1]] });
  assert.deepEqual(finishMatchup(event, "m1", "t1", AT), {
    ok: false,
    problem: "Round 1's captains' game has no score yet.",
  });

  const once = done(night(), "m1");
  assert.deepEqual(finishMatchup(once, "m1", null, AT), { ok: false, problem: "This Matchup is already done." });

  assert.deepEqual(finishMatchup(night({ status: "finished" }), "m1", null, AT), {
    ok: false,
    problem: "This Team Event has finished, so its scores are final.",
  });
  assert.deepEqual(finishMatchup(night(), "nope", null, AT), { ok: false, problem: "Matchup not found" });
});

test("the last opening Matchup done places the Flights on the opening court pairs, higher seed red", () => {
  const seeded = done(done(night(), "m1"), "m2", "t4");

  assert.equal(seeded.status, "flights");
  assert.equal(seeded.seededAt, AT);
  const flights = flightMatchups(seeded);
  assert.deepEqual(
    flights.map(({ number, flightLetter, courtPair, redTeamId, blueTeamId, doneAt }) => ({
      number,
      flightLetter,
      courtPair,
      redTeamId,
      blueTeamId,
      doneAt,
    })),
    [
      { number: 1, flightLetter: "A", courtPair: ["16", "19"], redTeamId: "t4", blueTeamId: "t1", doneAt: null },
      { number: 2, flightLetter: "B", courtPair: ["17", "18"], redTeamId: "t3", blueTeamId: "t2", doneAt: null },
    ],
  );
  for (const flight of flights) {
    assert.deepEqual(
      flight.games.map((game) => [game.round, game.kind, game.redScore, game.blueScore]),
      [
        [1, "captains", null, null],
        [1, "teammates", null, null],
        [2, "captains", null, null],
        [2, "teammates", null, null],
        [3, "captains", null, null],
        [3, "teammates", null, null],
      ],
    );
  }
  // Every Game id is new and distinct.
  const ids = seeded.matchups.flatMap((matchup) => [matchup.id, ...matchup.games.map((game) => game.id)]);
  assert.equal(new Set(ids).size, ids.length);
});

test("the Organizer's order settles a tie on every count when the Flights are placed", () => {
  const level = night({
    matchups: [opening(1, "t1", "t2", ["16", "19"], RED_60_49), opening(2, "t3", "t4", ["17", "18"], RED_60_49)],
  });
  // t1 and t3 are level on every count, as are t2 and t4: setup order puts t1 then t3.
  assert.deepEqual(
    flightMatchups(placeFlights(level, AT)).map((flight) => [flight.redTeamId, flight.blueTeamId]),
    [
      ["t1", "t3"],
      ["t2", "t4"],
    ],
  );
  assert.deepEqual(
    flightMatchups(placeFlights({ ...level, tieOrder: ["t3", "t1"] }, AT)).map((flight) => [
      flight.redTeamId,
      flight.blueTeamId,
    ]),
    [
      ["t3", "t1"],
      ["t2", "t4"],
    ],
  );
});

test("reopening an opening Matchup after Seeding and finishing it again leaves the Flights where they are", () => {
  const seeded = done(done(night(), "m1"), "m2");
  const reopened: TeamEventDoc = {
    ...seeded,
    matchups: seeded.matchups.map((matchup) => (matchup.id === "m1" ? { ...matchup, doneAt: null } : matchup)),
  };
  const again = done(reopened, "m1");
  assert.equal(again.status, "flights");
  assert.equal(flightMatchups(again).length, 2);
});

test("the last Flight Matchup done ends the night", () => {
  const seeded = done(done(night(), "m1"), "m2");
  const scored: TeamEventDoc = {
    ...seeded,
    matchups: seeded.matchups.map((matchup) =>
      matchup.stage === "flight" ? { ...matchup, games: games(matchup.id, RED_60_49) } : matchup,
    ),
  };
  const [flightA, flightB] = flightMatchups(scored);

  const one = done(scored, flightA.id);
  assert.equal(one.status, "flights");
  const over = done(one, flightB.id);
  assert.equal(over.status, "finished");
  assert.deepEqual(finishMatchup(over, flightA.id, null, AT), {
    ok: false,
    problem: "This Team Event has finished, so its scores are final.",
  });
});

// ---------------------------------------------------------------------------
// End the night and Resume the night (issue #684)
// ---------------------------------------------------------------------------

const LEVEL_60_60: Score[] = [
  [11, 9],
  [9, 11],
  [11, 9],
  [9, 11],
  [11, 9],
  [9, 11],
];
const ONE_GAME: Score[] = [[11, 6], null, null, null, null, null];

/** A night in its Flights: Flight A is t4 v t1, Flight B is t3 v t2. Each Flight takes the given scores. */
function inFlights(a: Score[], b: Score[], dreambreaker: { a?: string; b?: string } = {}): TeamEventDoc {
  const seeded = done(done(night(), "m1"), "m2");
  const scores: Record<string, { scores: Score[]; winner: string | null }> = {
    A: { scores: a, winner: dreambreaker.a ?? null },
    B: { scores: b, winner: dreambreaker.b ?? null },
  };
  return {
    ...seeded,
    matchups: seeded.matchups.map((matchup) =>
      matchup.stage === "flight"
        ? {
            ...matchup,
            games: games(matchup.id, scores[matchup.flightLetter!].scores),
            dreambreakerWinnerId: scores[matchup.flightLetter!].winner,
          }
        : matchup,
    ),
  };
}

function ended(event: TeamEventDoc): TeamEventDoc {
  const result = endNight(event, AT);
  assert.ok(result.ok, result.ok ? "" : result.problem);
  return result.event;
}

const flightNamed = (event: TeamEventDoc, letter: string) =>
  flightMatchups(event).find((flight) => flight.flightLetter === letter)!;

test("End the night marks done a fully scored untied Flight and leaves a partly scored one open, scores untouched", () => {
  const before = inFlights(RED_60_49, ONE_GAME);
  const after = ended(before);

  assert.equal(after.status, "finished");
  const a = flightNamed(after, "A");
  assert.equal(a.doneAt, AT);
  assert.equal(a.doneByTeamId, null);
  const b = flightNamed(after, "B");
  assert.equal(b.doneAt, null);
  assert.deepEqual(b.games, flightNamed(before, "B").games);
  assert.deepEqual(a.games, flightNamed(before, "A").games);
});

test("End the night marks done a tied Flight with a Dreambreaker winner and leaves one without open", () => {
  const withWinner = ended(inFlights(LEVEL_60_60, UNSCORED, { a: "t4" }));
  assert.equal(flightNamed(withWinner, "A").doneAt, AT);

  const without = ended(inFlights(LEVEL_60_60, UNSCORED));
  assert.equal(flightNamed(without, "A").doneAt, null);
  assert.equal(without.status, "finished");
});

test("End the night leaves Flights that were already done as they are", () => {
  const scored = inFlights(RED_60_49, RED_60_49);
  const early = done(scored, flightNamed(scored, "A").id, "t4");
  const after = ended(early);
  assert.equal(flightNamed(after, "A").doneByTeamId, "t4");
  assert.equal(flightNamed(after, "B").doneAt, AT);
});

test("End the night is refused in the opening round and once the night has finished", () => {
  assert.deepEqual(endNight(night(), AT), { ok: false, problem: "The Flights aren't placed yet." });
  assert.deepEqual(endNight(ended(inFlights(RED_60_49, ONE_GAME)), AT), {
    ok: false,
    problem: "This Team Event has already finished.",
  });
});

test("Resume the night puts an ended night back in its Flights and leaves the Flights End the night closed done", () => {
  const over = ended(inFlights(RED_60_49, ONE_GAME));
  const result = resumeNight(over);
  assert.ok(result.ok, result.ok ? "" : result.problem);

  assert.equal(result.event.status, "flights");
  assert.equal(flightNamed(result.event, "A").doneAt, AT);
  assert.equal(flightNamed(result.event, "B").doneAt, null);
  assert.deepEqual(flightNamed(result.event, "B").games, flightNamed(over, "B").games);
});

test("Resume the night is refused while the night is running and when every Flight is done", () => {
  assert.deepEqual(resumeNight(inFlights(RED_60_49, ONE_GAME)), {
    ok: false,
    problem: "This Team Event is still running.",
  });
  assert.deepEqual(resumeNight(night()), { ok: false, problem: "This Team Event is still running." });

  const scored = inFlights(RED_60_49, RED_60_49);
  const everyFlightDone = done(done(scored, flightNamed(scored, "A").id), flightNamed(scored, "B").id);
  assert.equal(everyFlightDone.status, "finished");
  assert.deepEqual(resumeNight(everyFlightDone), {
    ok: false,
    problem: "Every Flight is done. Reopen a Flight to play it again.",
  });
});

/** Four Teams over two opening rounds: t1 v t2 and t3 v t4, then t1 v t3 (Match 3) and t2 v t4 (Match 4). */
function twoRounds(overrides: Partial<TeamEventDoc> = {}): TeamEventDoc {
  return night({
    openingRounds: 2,
    matchups: [
      opening(1, "t1", "t2", ["16", "19"], RED_60_49),
      opening(2, "t3", "t4", ["17", "18"], RED_50_61),
      { ...opening(3, "t1", "t3", ["16", "19"], RED_50_61), openingRound: 2 },
      { ...opening(4, "t2", "t4", ["17", "18"], RED_60_49), openingRound: 2 },
    ],
    ...overrides,
  });
}

test("on a two-round night the Flights wait for both rounds, then seed on the total", () => {
  const roundOneDone = done(done(twoRounds(), "m1"), "m2");
  assert.equal(roundOneDone.status, "opening");

  const seeded = done(done(roundOneDone, "m3"), "m4");
  assert.equal(seeded.status, "flights");
  // Totals: t1 60+50, t2 49+60, t3 50+61, t4 61+49.
  assert.deepEqual(
    flightMatchups(seeded).map(({ number, courtPair, redTeamId, blueTeamId, openingRound }) => ({
      number,
      courtPair,
      redTeamId,
      blueTeamId,
      openingRound,
    })),
    [
      { number: 1, courtPair: ["16", "19"], redTeamId: "t3", blueTeamId: "t1", openingRound: null },
      { number: 2, courtPair: ["17", "18"], redTeamId: "t4", blueTeamId: "t2", openingRound: null },
    ],
  );
});

test("a one-Round Flight is placed with two Games, and is done once they are in", () => {
  const seeded = done(done(night({ flightRounds: 1 }), "m1"), "m2");
  const [flightA] = flightMatchups(seeded);
  assert.deepEqual(
    flightA.games.map((game) => [game.round, game.kind]),
    [
      [1, "captains"],
      [1, "teammates"],
    ],
  );

  const scored: TeamEventDoc = {
    ...seeded,
    matchups: seeded.matchups.map((matchup) =>
      matchup.id === flightA.id ? { ...matchup, games: games(matchup.id, [[11, 3], [11, 5]]) } : matchup,
    ),
  };
  assert.equal(done(scored, flightA.id).matchups.find((matchup) => matchup.id === flightA.id)?.doneAt, AT);
});

test("the Flight length switches until a Flight has a score, rebuilding the placed Flights' Games", () => {
  const before = setFlightRounds(night(), 1);
  assert.ok(before.ok);
  assert.equal(before.event.flightRounds, 1);

  const seeded = done(done(night(), "m1"), "m2");
  const short = setFlightRounds(seeded, 1);
  assert.ok(short.ok);
  assert.deepEqual(
    flightMatchups(short.event).map((flight) => flight.games.length),
    [2, 2],
  );
  const long = setFlightRounds(short.event, 3);
  assert.ok(long.ok);
  assert.deepEqual(
    flightMatchups(long.event).map((flight) => flight.games.length),
    [6, 6],
  );

  const [flightA] = flightMatchups(long.event);
  const started: TeamEventDoc = {
    ...long.event,
    matchups: long.event.matchups.map((matchup) =>
      matchup.id === flightA.id ? { ...matchup, games: games(matchup.id, [[11, 3], null, null, null, null, null]) } : matchup,
    ),
  };
  assert.deepEqual(setFlightRounds(started, 1), { ok: false, problem: "A Flight has a score, so the Flight length stays." });
});
