"use client";

import { useMemo } from "react";

import { type DocMatchup, flightMatchups, matchupLabel, openingMatchups, scoredRoundsFor, teamName } from "@/lib/team-tally/event-doc";
import type { LiveSeam, OrganizerWrites } from "@/lib/team-tally/live-seam";
import { isStale } from "@/lib/team-tally/live-sync";
import { EndNightPanel } from "./end-night-panel";
import { FlightHandoff } from "./flight-handoff";
import { FlightLengthPanel } from "./flight-length-panel";
import { MatchupBug } from "./matchup-bug";
import { MatchupDonePanel } from "./matchup-done-panel";
import { MatchupRounds } from "./matchup-rounds";
import { RosterForm } from "./roster-form";
import { SeedingPanel } from "./seeding-panel";
import { StaleNote } from "./stale-note";
import { StandingsTower } from "./standings-tower";

/**
 * The Organizer's view of a running Team Event (issues #623, #624): the
 * standings and the Flights sheet (Seed now, a tie on every count, court
 * swaps), then every Matchup, Flights first once placed, with all six Games
 * editable, Matchup done and Reopen, and both rosters. Whatever the
 * Organizer saves is labelled "edited by the organizer".
 *
 * Reads and writes through the live seam (issue #631): the real adapter is
 * `OrganizerBoard`, the demo night's is the demo stage.
 */
export function OrganizerScreen({ live }: { live: LiveSeam<{ by: "organizer" } & OrganizerWrites> }) {
  const { view, writes } = live;
  const { event } = view;
  const teams = useMemo(() => new Map(event.teams.map((team) => [team.id, team])), [event.teams]);
  const flights = flightMatchups(event);
  const opening = openingMatchups(event);
  const openLeft = opening.filter((matchup) => matchup.doneAt === null).length;
  const ended = event.status === "finished";

  const matchupSection = (matchup: DocMatchup) => (
    <section key={matchup.id} aria-label={matchupLabel(matchup)} className="grid content-start gap-3">
      {matchup.stage === "flight" && <FlightHandoff flight={matchup} teams={teams} size="compact" />}
      <MatchupBug matchup={matchup} teams={teams} />
      <MatchupRounds matchup={matchup} teams={teams} writes={writes} locked={matchup.doneAt !== null || ended} />
      {/* An ended night's open Flight takes no more scores or Matchup done until the night is resumed. */}
      {!(ended && matchup.doneAt === null) && (
        <MatchupDonePanel
          matchup={matchup}
          teams={teams}
          writes={writes}
          lastOpening={matchup.stage === "opening" && event.status === "opening" && openLeft === 1}
        />
      )}
      <details className="tt-round">
        <summary className="tt-round-summary">
          <b>Rosters</b>
        </summary>
        <div className="tt-round-body">
          {[matchup.redTeamId, matchup.blueTeamId].map((teamId) => {
            const team = teams.get(teamId)!;
            return (
              <RosterForm
                key={teamId}
                team={team}
                title={`${teamName(team)} roster`}
                scoredRounds={scoredRoundsFor(event, teamId)}
                writes={writes}
              />
            );
          })}
        </div>
      </details>
    </section>
  );

  return (
    <div className="grid gap-6" data-stale={isStale(live.freshness) || undefined}>
      <StaleNote freshness={live.freshness} />
      <div className="tt-organizer-top">
        <section aria-label="Standings" className="grid content-start gap-2">
          <h2 className="sr-only">Standings</h2>
          <StandingsTower event={event} />
        </section>
        <div className="grid content-start gap-4">
          <SeedingPanel event={event} writes={writes} />
          <FlightLengthPanel event={event} writes={writes} />
          <EndNightPanel event={event} writes={writes} />
        </div>
      </div>

      {flights.length > 0 && <div className="tt-organizer-matchups">{flights.map(matchupSection)}</div>}
      {event.openingRounds === 2 ? (
        ([1, 2] as const).map((round) => (
          <section key={round} aria-label={round === 1 ? "First round" : "Second round"} className="grid gap-4">
            <h2 className="tt-sect">{round === 1 ? "First round" : "Second round"}</h2>
            <div className="tt-organizer-matchups">
              {opening.filter((matchup) => matchup.openingRound === round).map(matchupSection)}
            </div>
          </section>
        ))
      ) : (
        <>
          {flights.length > 0 && <h2 className="tt-sect">Opening round</h2>}
          <div className="tt-organizer-matchups">{opening.map(matchupSection)}</div>
        </>
      )}
    </div>
  );
}
