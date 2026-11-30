"use client";

import { useEffect, useMemo, type CSSProperties } from "react";

import { flightMatchups, openingMatchups, ROUND_NAMES } from "@/lib/team-tally/event-doc";
import { eventDateLabel } from "@/lib/team-tally/format";
import type { LiveSeam } from "@/lib/team-tally/live-seam";
import { isStale } from "@/lib/team-tally/live-sync";
import { FlightHandoff } from "./flight-handoff";
import { MatchupBug } from "./matchup-bug";
import { MatchupGames } from "./matchup-games";
import { ResultsSummary } from "./results-summary";
import { StaleNote } from "./stale-note";
import { StandingsTower } from "./standings-tower";
import { TtAppBar } from "./tt-head";
import { TvStage, type PublicView } from "./tv-stage";

/**
 * The Public Link (issues #623, #624, #625). It lays itself out for whatever
 * screen opens it, in CSS (`.tt-public`), so there is no flash: a venue TV or
 * a laptop gets the big-screen stage, a phone gets the scrolling layout, and
 * both are in the page, one hidden. Read-only, kept live.
 *
 * Scrolling layout: once the Flights are placed they lead, each hand-off
 * (Flight and court pair at display size) over its score bug; then the
 * standings tower and every opening Matchup's score bug, each opening to its
 * six Games and who entered them. Once the night has ended it becomes the
 * results page: the Flight champions and Final places, then the opening
 * standings with their tie-break notes, then every Matchup's Games.
 *
 * `view` forces a layout (the link's `?view=`), `screen` pins one big-screen
 * screen (`?screen=`).
 */
/**
 * How many Matchup slots the opening standings stand beside on the desktop
 * results page: the tower's height (a row per Team, a band per Flight) over
 * one Matchup's (a FINAL bug over its folded Games), about 3.9 at 14 Teams,
 * plus the row the "Every Matchup" heading takes.
 */
function towerSpan(teamCount: number): number {
  const towerPx = 80 + teamCount * 42 + (teamCount / 2) * 26;
  return Math.max(1, Math.round(towerPx / 215)) + 1;
}

export function PublicScreen({
  live,
  view: forced = "auto",
  screen,
}: {
  /** Read-only: the Public Link has no writes. */
  live: Pick<LiveSeam, "view" | "freshness">;
  view?: PublicView;
  screen?: string;
}) {
  const { event } = live.view;
  const stale = isStale(live.freshness);
  useReloadWhenReachable(live.freshness === "reload");
  const teams = useMemo(() => new Map(event.teams.map((team) => [team.id, team])), [event.teams]);
  const flights = flightMatchups(event);
  const opening = openingMatchups(event);
  const finished = event.status === "finished";

  const matchupItem = (matchup: (typeof event.matchups)[number]) => (
    <li key={matchup.id} className="grid gap-2">
      <MatchupBug matchup={matchup} teams={teams} />
      <MatchupGames matchup={matchup} teams={teams} />
    </li>
  );

  return (
    <div className="tt-public" data-view={forced} data-stale={stale || undefined}>
      <div className="tt-public-scroll">
        <TtAppBar context={finished ? "Results" : "Live standings"} />
        <div className="tt-wrap tt-livepage">
          <header className="tt-live-head">
            <h1 className="tt-live-title">{event.name}</h1>
            <p className="tt-meta m-0">
              {eventDateLabel(event.date)} · {event.teams.length} Teams
            </p>
            <a href="?view=tv" className="tt-quietlink tt-public-tvlink">
              Big-screen view
            </a>
            <StaleNote freshness={live.freshness} />
          </header>

          {finished && (
            <section aria-label="Results" className="grid gap-2">
              <h2 className="tt-sect">
                Results <span className="tt-final">Final</span>
              </h2>
              <ResultsSummary event={event} teams={teams} />
            </section>
          )}

          {!finished && flights.length > 0 && (
            <section aria-label="Flights" className="grid gap-2">
              <h2 className="tt-sect">
                Flights <span className="tt-live-mark">Now</span>
              </h2>
              <ul className="tt-flight-grid">
                {flights.map((flight) => (
                  <li key={flight.id} className="grid content-start gap-2">
                    <FlightHandoff flight={flight} teams={teams} />
                    <MatchupBug matchup={flight} teams={teams} />
                    <MatchupGames matchup={flight} teams={teams} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {finished ? (
            <>
              {/* Every Matchup two across, Flights first, flowing round the
                  opening standings: the tower takes the left column for as
                  many Matchups as it is tall, then the Matchups run both
                  columns, so no column runs on alone. */}
              <div
                className="tt-results-flow"
                style={{ "--tt-tower-span": towerSpan(event.teams.length) } as CSSProperties}
              >
                <section aria-label="Standings" className="tt-results-tower grid content-start gap-2">
                  <h2 className="sr-only">Opening standings</h2>
                  <StandingsTower event={event} />
                </section>
                <section aria-label="Every Matchup" className="contents">
                  <h2 className="tt-sect tt-results-flow-head">Every Matchup</h2>
                  <ul className="contents">
                    {flights.map(matchupItem)}
                    {opening.map(matchupItem)}
                  </ul>
                </section>
              </div>
            </>
          ) : (
            <div className="tt-live-grid tt-live-grid-public">
              <section aria-label="Standings" className="grid content-start gap-2">
                <h2 className="sr-only">Standings</h2>
                <StandingsTower event={event} />
              </section>

              <section aria-label="Matchups" className="grid content-start gap-2">
                <h2 className="tt-sect">{flights.length > 0 ? (event.openingRounds === 2 ? "Opening rounds" : "Opening round") : "Matchups"}</h2>
                {event.openingRounds === 2 ? (
                  ([1, 2] as const).map((round) => (
                    <section key={round} aria-label={ROUND_NAMES[round]} className="grid gap-2">
                      <h3 className="tt-sect">{ROUND_NAMES[round]}</h3>
                      <ul className="tt-matchup-list">
                        {opening.filter((matchup) => matchup.openingRound === round).map(matchupItem)}
                      </ul>
                    </section>
                  ))
                ) : (
                  <ul className="tt-matchup-list">{opening.map(matchupItem)}</ul>
                )}
              </section>
            </div>
          )}
        </div>
      </div>

      <TvStage event={event} teams={teams} view={forced} pinned={screen} stale={stale} />
    </div>
  );
}

/**
 * The venue TV has nobody holding a remote, so once reads have failed long
 * enough to need a reload (a redeploy retires the read for good) it reloads
 * itself. Only once the page answers, though: reloading on dead wifi would
 * strand the TV on the browser's offline page, which never retries.
 */
function useReloadWhenReachable(due: boolean) {
  useEffect(() => {
    if (!due) return;
    const tryReload = () =>
      // `redirect: "manual"`: a wifi login page redirects, and that must not count as the page answering.
      fetch(window.location.href, { method: "HEAD", cache: "no-store", redirect: "manual" }).then(
        (response) => response.ok && window.location.reload(),
        () => undefined,
      );
    tryReload();
    const retry = setInterval(tryReload, 15_000);
    return () => clearInterval(retry);
  }, [due]);
}
