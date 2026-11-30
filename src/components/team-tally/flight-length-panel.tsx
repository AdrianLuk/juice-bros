"use client";

import { useState, useTransition } from "react";

import { flightMatchups, isScored, type TeamEventDoc } from "@/lib/team-tally/event-doc";
import type { OrganizerWrites } from "@/lib/team-tally/live-seam";

const LENGTHS = { 3: "Three Rounds", 1: "One Round" } as const;

/**
 * The Flight length on the night (issue #747): one Round when the night runs
 * short, three when there is time. It changes until a Flight has a score;
 * placed Flights get their Games rebuilt to match. Not on the demo night: its
 * adapter has no such write, so nothing shows.
 */
export function FlightLengthPanel({ event, writes }: { event: TeamEventDoc; writes: OrganizerWrites }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const { setFlightRounds } = writes;
  if (!setFlightRounds || event.status === "finished") return null;
  if (flightMatchups(event).some((flight) => flight.games.some(isScored))) return null;

  const other = event.flightRounds === 3 ? 1 : 3;

  return (
    <section className="tt-sheet" aria-label="Flight length">
      <div className="tt-section-head">
        <h2 className="tt-h2">Flight length</h2>
        <span className="tt-meta">{LENGTHS[event.flightRounds]}</span>
      </div>
      <div className="tt-done-body">
        <p className="tt-body">
          {event.flightRounds === 1
            ? "Each Flight is one Round: captain and Player A against the other captain and Player A, and the other two against each other."
            : "Each Flight plays the same three Rounds as the opening round."}{" "}
          You can change it until a Flight has a score.
        </p>
        <button
          type="button"
          className="tt-btn tt-btn-ghost tt-done-btn"
          disabled={pending}
          onClick={() => {
            setProblem(null);
            startTransition(async () => {
              const result = await setFlightRounds(other);
              if (!result.ok) setProblem(result.problem);
            });
          }}
        >
          {pending ? "Saving" : `Make it ${LENGTHS[other].toLowerCase()}`}
        </button>
        {problem && (
          <p className="tt-flag-note m-0" role="alert">
            {problem}
          </p>
        )}
      </div>
    </section>
  );
}
