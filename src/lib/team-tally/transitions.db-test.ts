/**
 * Parity between the database and the port (issue #631). Placing the Flights
 * and ending the night are the database's to do on a real night
 * (`team_tally_finish_matchup`, `team_tally_seed_flights`); the demo night
 * does them in the browser through `transitions.ts`. This plays one night
 * through both, Matchup done for Matchup done, and checks they land in the
 * same place: the same Flights on the same court pairs with the same Teams,
 * then the same night ended with the same Final places.
 */

import assert from "node:assert/strict";
import { after, test } from "node:test";

import { anonClient, createTestUser, deleteTestUser, type TestUser } from "../db-test-support.ts";
import { flightMatchups, type TeamEventDoc } from "./event-doc.ts";
import { loadTeamEvent, saveTeamEvent, SetupRefused } from "./events.ts";
import { finalPlaces } from "./final-places.ts";
import {
  loadOrganizerEvent,
  markDoneByLink,
  saveScoreAsOrganizer,
  setDreambreakerByLink,
  setFlightRoundsAsOrganizer,
  setSlotsByLink,
} from "./live-events.ts";
import type { TeamEventSetup } from "./setup.ts";
import { finishMatchup, setFlightRounds } from "./transitions.ts";

const users: TestUser[] = [];

after(async () => {
  await Promise.all(users.map(deleteTestUser));
});

const NIGHT: TeamEventSetup = {
  name: "Parity Night",
  date: "2026-10-13",
  teams: [
    { nickname: "Golden Set", captain: "Ben Johns", slotA: "Anna Leigh Waters", slotB: "Collin Johns", slotC: "Anna Bright", homeCourt: "16" },
    { nickname: "", captain: "Federico Staksrud", slotA: "Catherine Parenteau", slotB: "Andrei Daescu", slotC: "Jorja Johnson", homeCourt: "19" },
    { nickname: "Kitchen Kings", captain: "Hayden Patriquin", slotA: "Tyra Black", slotB: "Gabriel Tardio", slotC: "Lea Jansen", homeCourt: "17" },
    { nickname: "", captain: "Christian Alshon", slotA: "Jessie Irvine", slotB: "JW Johnson", slotC: "Kaitlyn Christian", homeCourt: "18" },
    { nickname: "", captain: "Tyson McGuffin", slotA: "Parris Todd", slotB: "Dylan Frazier", slotC: "Callie Smith", homeCourt: "21" },
    { nickname: "", captain: "Jay Devilliers", slotA: "Rachel Rohrabacher", slotB: "Connor Garnett", slotC: "Vivienne David", homeCourt: "22" },
  ],
  matchups: [
    { red: 0, blue: 1 },
    { red: 2, blue: 3 },
    { red: 4, blue: 5 },
  ],
  secondRound: [],
  flightRounds: 3,
};

type Score = [number, number];

/** Six Games per Matchup, Round order, captains' game first. Match 1 is tied 60-60. */
const OPENING: Score[][] = [
  [[11, 9], [9, 11], [11, 9], [9, 11], [11, 9], [9, 11]],
  [[11, 8], [11, 9], [7, 11], [11, 6], [9, 11], [11, 4]],
  [[8, 11], [9, 11], [11, 7], [6, 11], [11, 10], [5, 11]],
];

/** Flight A tied (decided by its Dreambreaker), then two clear wins. */
const FLIGHTS: Score[][] = [
  [[11, 9], [9, 11], [11, 9], [9, 11], [11, 9], [9, 11]],
  [[4, 11], [11, 9], [3, 11], [11, 7], [10, 12], [11, 5]],
  [[11, 2], [11, 3], [11, 4], [11, 5], [11, 6], [11, 7]],
];

const AT = "2026-10-13T20:15:00.000Z";

/** What both sides must agree on, without the ids and times each side makes up. */
function shape(event: TeamEventDoc) {
  return {
    status: event.status,
    seeded: event.seededAt !== null,
    flights: flightMatchups(event)
      .sort((a, b) => a.number - b.number)
      .map((flight) => ({
        number: flight.number,
        flightLetter: flight.flightLetter,
        courtPair: flight.courtPair,
        redTeamId: flight.redTeamId,
        blueTeamId: flight.blueTeamId,
        done: flight.doneAt !== null,
        games: flight.games.map((game) => [game.round, game.kind, game.redScore, game.blueScore]),
      })),
  };
}

function scoreLocally(event: TeamEventDoc, matchupId: string, scores: Score[]): TeamEventDoc {
  return {
    ...event,
    matchups: event.matchups.map((matchup) =>
      matchup.id !== matchupId
        ? matchup
        : {
            ...matchup,
            games: matchup.games.map((game, index) => ({
              ...game,
              redScore: scores[index][0],
              blueScore: scores[index][1],
              lastEditedByKind: "organizer" as const,
            })),
          },
    ),
  };
}

function doneLocally(event: TeamEventDoc, matchupId: string, byTeamId: string): TeamEventDoc {
  const result = finishMatchup(event, matchupId, byTeamId, AT);
  assert.ok(result.ok, result.ok ? "" : result.problem);
  return result.event;
}

test("the database and the port place the same Flights and end the night the same way", async () => {
  const organizer = await createTestUser("Team Tally Parity");
  users.push(organizer);
  const eventId = await saveTeamEvent(organizer.supabase, NIGHT);
  const tokens = (await loadTeamEvent(organizer.supabase, eventId))!.teams.map((team) => team.scoreToken);
  const read = async () => (await loadOrganizerEvent(organizer.supabase, eventId))!;
  const tokenOf = (event: TeamEventDoc, teamId: string) => tokens[event.teams.findIndex((team) => team.id === teamId)];

  // The opening round, scored in the database.
  let db = await read();
  for (const [index, matchup] of db.matchups.entries()) {
    for (const [g, [red, blue]] of OPENING[index].entries()) {
      assert.deepEqual(await saveScoreAsOrganizer(organizer.supabase, matchup.games[g].id, red, blue), { ok: true });
    }
  }
  const tied = db.matchups[0];
  assert.deepEqual(await setDreambreakerByLink(anonClient(), tokens[1], tied.id, tied.blueTeamId), { ok: true });

  // From here, the port starts from exactly what the database holds.
  db = await read();
  let local = db;

  for (const matchup of db.matchups) {
    assert.deepEqual(await markDoneByLink(anonClient(), tokenOf(db, matchup.redTeamId), matchup.id), { ok: true });
    local = doneLocally(local, matchup.id, matchup.redTeamId);
  }

  db = await read();
  assert.equal(db.status, "flights");
  assert.deepEqual(shape(local), shape(db));

  // The Flights, scored the same on both sides, then done in Flight order.
  const dbFlights = flightMatchups(db).sort((a, b) => a.number - b.number);
  const localFlights = flightMatchups(local).sort((a, b) => a.number - b.number);
  for (const [index, flight] of dbFlights.entries()) {
    for (const [g, [red, blue]] of FLIGHTS[index].entries()) {
      assert.deepEqual(await saveScoreAsOrganizer(organizer.supabase, flight.games[g].id, red, blue), { ok: true });
    }
    local = scoreLocally(local, localFlights[index].id, FLIGHTS[index]);
  }
  const flightA = dbFlights[0];
  assert.deepEqual(await setDreambreakerByLink(anonClient(), tokenOf(db, flightA.blueTeamId), flightA.id, flightA.blueTeamId), {
    ok: true,
  });
  local = {
    ...local,
    matchups: local.matchups.map((matchup) =>
      matchup.id === localFlights[0].id ? { ...matchup, dreambreakerWinnerId: localFlights[0].blueTeamId } : matchup,
    ),
  };

  for (const [index, flight] of dbFlights.entries()) {
    assert.deepEqual(await markDoneByLink(anonClient(), tokenOf(db, flight.redTeamId), flight.id), { ok: true });
    local = doneLocally(local, localFlights[index].id, flight.redTeamId);
    assert.equal(local.status, (await read()).status, `after Flight ${flight.flightLetter} is done`);
  }

  db = await read();
  assert.equal(db.status, "finished");
  assert.deepEqual(shape(local), shape(db));
  assert.deepEqual(finalPlaces(local), finalPlaces(db));
});

/** Four of the parity night's Teams over two opening rounds, with one-Round Flights. */
const TWO_ROUNDS: TeamEventSetup = {
  ...NIGHT,
  name: "Two Rounds Night",
  teams: NIGHT.teams.slice(0, 4),
  matchups: [
    { red: 0, blue: 1 },
    { red: 2, blue: 3 },
  ],
  secondRound: [
    { red: 0, blue: 2 },
    { red: 1, blue: 3 },
  ],
  flightRounds: 1,
};

test("two opening rounds: the second round on the first round's courts, seeded on the total, one-Round Flights, the same in both", async () => {
  const organizer = await createTestUser("Team Tally Two Rounds");
  users.push(organizer);

  await assert.rejects(
    saveTeamEvent(organizer.supabase, { ...TWO_ROUNDS, secondRound: [{ red: 1, blue: 0 }, { red: 2, blue: 3 }] }),
    (error: unknown) => error instanceof SetupRefused && error.message === "Two Teams already play each other in the first round.",
  );

  const eventId = await saveTeamEvent(organizer.supabase, TWO_ROUNDS);
  const loaded = (await loadTeamEvent(organizer.supabase, eventId))!;
  assert.deepEqual([loaded.matchups, loaded.secondRound, loaded.flightRounds], [TWO_ROUNDS.matchups, TWO_ROUNDS.secondRound, 1]);
  const tokens = loaded.teams.map((team) => team.scoreToken);
  const read = async () => (await loadOrganizerEvent(organizer.supabase, eventId))!;
  const tokenOf = (event: TeamEventDoc, teamId: string) => tokens[event.teams.findIndex((team) => team.id === teamId)];

  let db = await read();
  assert.deepEqual([db.openingRounds, db.flightRounds], [2, 1]);
  assert.deepEqual(
    db.matchups.map(({ openingRound, number, courtPair }) => [openingRound, number, courtPair]),
    [
      [1, 1, ["16", "19"]],
      [1, 2, ["17", "18"]],
      [2, 3, ["16", "19"]],
      [2, 4, ["17", "18"]],
    ],
  );

  // Every opening Matchup scored (Match 1 tied, its Dreambreaker to blue), then done in order.
  for (const [index, matchup] of db.matchups.entries()) {
    for (const [g, [red, blue]] of [...OPENING, OPENING[1]][index].entries()) {
      assert.deepEqual(await saveScoreAsOrganizer(organizer.supabase, matchup.games[g].id, red, blue), { ok: true });
    }
  }
  const tied = db.matchups[0];
  assert.deepEqual(await setDreambreakerByLink(anonClient(), tokens[1], tied.id, tied.blueTeamId), { ok: true });

  db = await read();
  let local = db;
  for (const matchup of db.matchups) {
    assert.deepEqual(await markDoneByLink(anonClient(), tokenOf(db, matchup.redTeamId), matchup.id), { ok: true });
    local = doneLocally(local, matchup.id, matchup.redTeamId);
    assert.equal(local.status, (await read()).status, `after Match ${matchup.number} is done`);
    if (matchup.number === 1) {
      // Ben's first round is done, but his roster stays open for his second round Matchup: a sub can come in.
      const ben = TWO_ROUNDS.teams[0];
      const swapped = { slotA: ben.slotA, slotB: ben.slotB, slotC: "Jack Sock" };
      assert.deepEqual(await setSlotsByLink(anonClient(), tokens[0], swapped), { ok: true });
      assert.deepEqual(await setSlotsByLink(anonClient(), tokens[0], ben), { ok: true });
    }
  }

  db = await read();
  assert.equal(db.status, "flights");
  assert.deepEqual(shape(local), shape(db));
  assert.deepEqual(
    flightMatchups(db).map((flight) => flight.games.length),
    [2, 2],
  );

  // The Flight length switches both ways until a Flight has a score.
  assert.deepEqual(await setFlightRoundsAsOrganizer(organizer.supabase, eventId, 3), { ok: true });
  const long = setFlightRounds(local, 3);
  assert.ok(long.ok);
  db = await read();
  assert.deepEqual(shape(long.event), shape(db));
  assert.deepEqual(await setFlightRoundsAsOrganizer(organizer.supabase, eventId, 1), { ok: true });
  db = await read();
  assert.deepEqual(shape(local), shape(db));

  // Two Games each, then done: the night ends.
  for (const flight of flightMatchups(db)) {
    for (const [g, [red, blue]] of FLIGHTS[2].slice(0, 2).entries()) {
      assert.deepEqual(await saveScoreAsOrganizer(organizer.supabase, flight.games[g].id, red, blue), { ok: true });
    }
  }
  assert.deepEqual(await setFlightRoundsAsOrganizer(organizer.supabase, eventId, 3), {
    ok: false,
    problem: "A Flight has a score, so the Flight length stays.",
  });
  db = await read();
  local = db;
  for (const flight of flightMatchups(db)) {
    assert.deepEqual(await markDoneByLink(anonClient(), tokenOf(db, flight.redTeamId), flight.id), { ok: true });
    local = doneLocally(local, flight.id, flight.redTeamId);
  }
  db = await read();
  assert.equal(db.status, "finished");
  assert.deepEqual(shape(local), shape(db));
});
