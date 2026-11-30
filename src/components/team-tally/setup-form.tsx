"use client";

import { useActionState, useId, useState } from "react";

import { VenueCourts, type MapMatchup } from "@/components/team-tally/venue-courts";
import { saveTeamEventAction, type SetupFormState } from "@/lib/team-tally/actions/events";
import { courtOnVenue, firstOpen, offVenue, placedPairs, type TapResult } from "@/lib/team-tally/court-pairs";
import { parseBrief, type ParsedBrief, type ParsedTeam, type TeamField } from "@/lib/team-tally/parse-brief";
import type { SetupTeam, TeamEventSetup } from "@/lib/team-tally/setup";
import type { Venue } from "@/lib/team-tally/venues";

const EMPTY: SetupFormState = {};

/** 26 opening Matchups is 52 Teams: Flights A to Z. */
const MAX_MATCHUPS = 26;
const MIN_MATCHUPS = 2;

/** `flagged` is the fields a pasted brief left unreadable, until the Organizer edits them. */
type TeamDraft = SetupTeam & { key: string; flagged?: TeamField[] };
type MatchupDraft = { key: string; red: TeamDraft; blue: TeamDraft };

let draftKey = 0;
function nextKey(): string {
  draftKey += 1;
  return `draft-${draftKey}`;
}

function blankTeam(): TeamDraft {
  return { key: nextKey(), nickname: "", captain: "", slotA: "", slotB: "", slotC: "", homeCourt: "" };
}

function blankMatchup(): MatchupDraft {
  return { key: nextKey(), red: blankTeam(), blue: blankTeam() };
}

function draftFromParsed(team: ParsedTeam): TeamDraft {
  const { flagged, ...fields } = team;
  return { key: nextKey(), ...fields, flagged };
}

/** A pasted brief as Matchup blocks: at most the form's maximum, at least its minimum. */
function draftsFromBrief(brief: ParsedBrief): MatchupDraft[] {
  const drafts = brief.matchups.slice(0, MAX_MATCHUPS).map(({ red, blue }) => ({
    key: nextKey(),
    red: draftFromParsed(red),
    blue: draftFromParsed(blue),
  }));
  while (drafts.length < MIN_MATCHUPS) drafts.push(blankMatchup());
  return drafts;
}

function hasEnteredTeams(matchups: MatchupDraft[]): boolean {
  return matchups.some(({ red, blue }) =>
    [red, blue].some((team) =>
      [team.captain, team.slotA, team.slotB, team.slotC, team.nickname, team.homeCourt].some(
        (value) => value.trim() !== "",
      ),
    ),
  );
}

/** A second-round Match: two Teams by their draft keys. */
type PairDraft = { red: string; blue: string };

/** The saved setup as Matchup blocks, which is how the form shows it, and its second round by Team key. */
function toDrafts(setup: TeamEventSetup): { matchups: MatchupDraft[]; secondRound: PairDraft[] } {
  const keyOf = new Map<number, string>();
  const matchups = setup.matchups.map(({ red, blue }) => {
    const drafts = { key: nextKey(), red: { ...setup.teams[red], key: nextKey() }, blue: { ...setup.teams[blue], key: nextKey() } };
    keyOf.set(red, drafts.red.key);
    keyOf.set(blue, drafts.blue.key);
    return drafts;
  });
  const secondRound = setup.secondRound.map(({ red, blue }) => ({ red: keyOf.get(red) ?? "", blue: keyOf.get(blue) ?? "" }));
  return { matchups, secondRound };
}

/**
 * The second round the form starts from: each first-round red Team against
 * the next Match's blue Team, which never repeats a first-round pairing.
 */
function rotation(matchups: MatchupDraft[]): PairDraft[] {
  return matchups.map((matchup, index) => ({
    red: matchup.red.key,
    blue: matchups[(index + 1) % matchups.length].blue.key,
  }));
}

/** The picked second round, while it still names every current Team; else the rotation. */
function secondRoundFor(picked: PairDraft[], matchups: MatchupDraft[]): PairDraft[] {
  const keys = new Set(matchups.flatMap(({ red, blue }) => [red.key, blue.key]));
  const fits = picked.length === matchups.length && picked.every(({ red, blue }) => keys.has(red) && keys.has(blue));
  return fits ? picked : rotation(matchups);
}

/** Back to the setup shape: Teams in Matchup order, each Matchup a pair. */
function toSetup(
  name: string,
  date: string,
  matchups: MatchupDraft[],
  secondRound: PairDraft[],
  flightRounds: TeamEventSetup["flightRounds"],
): TeamEventSetup {
  const indexOf = new Map(matchups.flatMap(({ red, blue }, index) => [[red.key, index * 2], [blue.key, index * 2 + 1]] as const));
  const strip = (team: TeamDraft): SetupTeam => ({
    ...(team.id ? { id: team.id } : {}),
    nickname: team.nickname,
    captain: team.captain,
    slotA: team.slotA,
    slotB: team.slotB,
    slotC: team.slotC,
    homeCourt: team.homeCourt,
  });
  return {
    name,
    date,
    teams: matchups.flatMap((matchup) => [strip(matchup.red), strip(matchup.blue)]),
    matchups: matchups.map((_, index) => ({ red: index * 2, blue: index * 2 + 1 })),
    secondRound: secondRound.map(({ red, blue }) => ({ red: indexOf.get(red) ?? -1, blue: indexOf.get(blue) ?? -1 })),
    flightRounds,
  };
}

/** What the map calls a Team: its nickname, its captain's Team name, or its side. */
function mapName(team: TeamDraft, side: "red" | "blue"): string {
  return team.nickname.trim() || (team.captain.trim() ? `Team ${team.captain.trim()}` : `the ${side} Team`);
}

/**
 * The Venue setup opens on. A saved night opens on the Venue holding every
 * one of its Home courts, else none, so its text boxes show as they were
 * typed. A new night opens on the Venue saved most recently.
 */
function openingVenue(venues: Venue[], initial: TeamEventSetup | undefined): string {
  if (!initial) return venues[0]?.id ?? "";
  const courts = initial.teams.map((team) => team.homeCourt);
  return venues.find((venue) => courts.every((court) => courtOnVenue(venue.grid, court) !== null))?.id ?? "";
}

/**
 * The Organizer's setup form: the night, then each opening Matchup as its two
 * Teams. Building it Matchup by Matchup puts every Team in exactly one
 * Matchup by construction; `validateSetup` on the server checks the rest.
 *
 * Each Matchup is one sheet with its two Teams side by side, red then blue,
 * the way the brief lists them.
 */
export function SetupForm({
  eventId,
  initial,
  defaultDate,
  venues: savedVenues,
}: {
  eventId?: string;
  initial?: TeamEventSetup;
  defaultDate: string;
  /** The Organizer's own Venues, most recently saved first. */
  venues: Venue[];
}) {
  const [state, formAction, pending] = useActionState(saveTeamEventAction, EMPTY);
  const [name, setName] = useState(initial?.name ?? "");
  const [date, setDate] = useState(initial?.date ?? defaultDate);
  const [drafted] = useState(() => (initial ? toDrafts(initial) : null));
  const [matchups, setMatchups] = useState<MatchupDraft[]>(() => drafted?.matchups ?? [blankMatchup(), blankMatchup()]);
  const [twoRounds, setTwoRounds] = useState((initial?.secondRound.length ?? 0) > 0);
  const [pickedSecond, setPickedSecond] = useState<PairDraft[]>(drafted?.secondRound ?? []);
  const secondRound = secondRoundFor(pickedSecond, matchups);
  const [flightRounds, setFlightRounds] = useState<TeamEventSetup["flightRounds"]>(initial?.flightRounds ?? 3);
  const teamOptions = matchups.flatMap(({ red, blue }) => [
    { key: red.key, label: mapName(red, "red") },
    { key: blue.key, label: mapName(blue, "blue") },
  ]);

  function pickSecond(index: number, side: "red" | "blue", teamKey: string) {
    setPickedSecond(secondRound.map((pair, at) => (at === index ? { ...pair, [side]: teamKey } : pair)));
  }

  const pasteId = useId();
  const [pasted, setPasted] = useState("");
  const [pasteNotice, setPasteNotice] = useState("");
  // A pasted brief read while the form already has Teams in it: held here
  // until the Organizer confirms the replacement.
  const [awaiting, setAwaiting] = useState<ParsedBrief | null>(null);

  const [venues, setVenues] = useState(savedVenues);
  const [venueId, setVenueId] = useState(() => openingVenue(savedVenues, initial));
  const venue = venues.find((each) => each.id === venueId);
  // The Matchup being placed on the map, by key so it survives adding and removing Matchups.
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const mapMatchups: MapMatchup[] = matchups.map(({ key, red, blue }) => ({
    key,
    red: red.homeCourt,
    blue: blue.homeCourt,
    redName: mapName(red, "red"),
    blueName: mapName(blue, "blue"),
  }));
  const keyedActive = matchups.findIndex((matchup) => matchup.key === activeKey);
  const active =
    keyedActive !== -1 ? keyedActive : venue ? firstOpen(placedPairs(venue.grid, mapMatchups)) : 0;

  function placeCourts({ writes, active: next }: TapResult) {
    for (const { index, side, homeCourt } of writes) {
      updateTeam(matchups[index].key, side, "homeCourt", homeCourt);
    }
    setActiveKey(matchups[next]?.key ?? null);
  }

  function updateTeam(matchupKey: string, side: "red" | "blue", field: keyof SetupTeam, value: string) {
    setMatchups((current) =>
      current.map((matchup) => {
        if (matchup.key !== matchupKey) return matchup;
        const team = matchup[side];
        // Editing a highlighted field means the Organizer has looked at it.
        const flagged = team.flagged?.filter((flag) => flag !== field);
        return { ...matchup, [side]: { ...team, [field]: value, flagged } };
      }),
    );
  }

  function applyBrief(brief: ParsedBrief) {
    const drafts = draftsFromBrief(brief);
    const unreadable = drafts.reduce(
      (total, { red, blue }) => total + (red.flagged?.length ?? 0) + (blue.flagged?.length ?? 0),
      0,
    );
    setMatchups(drafts);
    setAwaiting(null);
    setPasted("");
    setActiveKey(null);
    const cut = brief.matchups.length - Math.min(brief.matchups.length, MAX_MATCHUPS);
    // Courts the paste read but the picked Venue has no court for: flagged on their boxes.
    const offMap = venue
      ? drafts.flatMap(({ red, blue }) => [red, blue]).filter((team) => offVenue(venue.grid, team.homeCourt)).length
      : 0;
    setPasteNotice(
      [
        `Filled in ${brief.matchups.length - cut} Matches from the brief.`,
        cut > 0 ? `Team Tally runs up to ${MAX_MATCHUPS} Matches, so the last ${cut} were left out.` : "",
        unreadable > 0
          ? `${unreadable} ${unreadable === 1 ? "field" : "fields"} could not be read and ${unreadable === 1 ? "is" : "are"} highlighted. Check ${unreadable === 1 ? "it" : "them"}, then save.`
          : "Check the Teams, then save.",
        venue && offMap > 0
          ? `${offMap} home ${offMap === 1 ? "court is" : "courts are"} not on ${venue.name} and ${offMap === 1 ? "is" : "are"} highlighted.`
          : "",
      ]
        .filter(Boolean)
        .join(" "),
    );
  }

  function readPasted() {
    const brief = parseBrief(pasted);
    if (brief.matchups.length === 0) {
      setAwaiting(null);
      setPasteNotice("No Matches found in that text. Paste the whole brief, starting at the MATCH 1 line.");
      return;
    }
    if (hasEnteredTeams(matchups)) {
      setPasteNotice("");
      setAwaiting(brief);
    } else {
      applyBrief(brief);
    }
  }

  return (
    <form action={formAction} className="flex flex-col gap-8">
      <input
        type="hidden"
        name="setup"
        value={JSON.stringify(toSetup(name, date, matchups, twoRounds ? secondRound : [], flightRounds))}
      />
      {eventId && <input type="hidden" name="eventId" value={eventId} />}

      <div className="tt-sheet tt-section-body flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor={`${pasteId}-paste`} className="tt-label">
            Paste an old brief
            <span className="font-normal text-(--tt-ink-dim)"> (optional)</span>
          </label>
          <p className="text-sm text-(--tt-ink-dim)">
            Copy the brief you sent before and paste it here. The Teams, nicknames, home courts and
            court pairs fill the form below.
          </p>
          <textarea
            id={`${pasteId}-paste`}
            className="tt-field min-h-32 text-sm"
            value={pasted}
            onChange={(event) => setPasted(event.target.value)}
            spellCheck={false}
          />
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            className="tt-btn tt-btn-ghost"
            disabled={pasted.trim() === ""}
            onClick={readPasted}
          >
            Fill the form from this brief
          </button>
        </div>
        {awaiting && (
          <div role="alertdialog" aria-label="Replace the Teams in the form" className="flex flex-col gap-4 rounded-lg border-[1.5px] border-(--tt-ink) p-4">
            <p className="text-[0.9375rem]">
              The form already has Teams in it. Replace them with the {awaiting.matchups.length} Matches
              from the pasted brief?
              {eventId && " Teams you replace get new Score Links, so the Score Links in the brief you already sent stop working."}
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <button type="button" className="tt-btn" onClick={() => applyBrief(awaiting)}>
                Replace the form
              </button>
              <button type="button" className="tt-quietlink" onClick={() => setAwaiting(null)}>
                Keep what is there
              </button>
            </div>
          </div>
        )}
        <p role="status" className="text-sm text-(--tt-ink-dim)">
          {pasteNotice}
        </p>
      </div>

      <div className="tt-sheet tt-section-body grid gap-6 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <div className="flex flex-col gap-2">
          <label htmlFor="tt-event-name" className="tt-label">
            Name of the night
          </label>
          <input
            id="tt-event-name"
            className="tt-field"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Tuesday Team Night"
            required
          />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="tt-event-date" className="tt-label">
            Date
          </label>
          <input
            id="tt-event-date"
            type="date"
            className="tt-field"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </div>
      </div>

      <VenueCourts
        venues={venues}
        venueId={venueId}
        matchups={mapMatchups}
        active={active}
        onVenues={(next, picked) => {
          setVenues(next);
          setVenueId(picked);
          setActiveKey(null);
        }}
        onPick={(picked) => {
          setVenueId(picked);
          setActiveKey(null);
        }}
        onTap={placeCourts}
        onActive={(index) => setActiveKey(matchups[index]?.key ?? null)}
      />

      <ol className="flex flex-col gap-6">
        {matchups.map((matchup, index) => (
          <li key={matchup.key} className="tt-sheet">
            <div className="tt-section-head">
              <h2 className="tt-h2">Match {index + 1}</h2>
              <p className="tt-meta m-0">
                {matchup.red.homeCourt.trim() && matchup.blue.homeCourt.trim()
                  ? `Courts ${matchup.red.homeCourt.trim()} & ${matchup.blue.homeCourt.trim()}`
                  : "Courts from the two home courts"}
              </p>
            </div>
            <div className="tt-section-body grid gap-8 lg:grid-cols-2">
              <TeamFields
                legend={`Match ${index + 1}, team 1`}
                side="red"
                team={matchup.red}
                offVenue={venue ? offVenue(venue.grid, matchup.red.homeCourt) : false}
                onChange={(field, value) => updateTeam(matchup.key, "red", field, value)}
              />
              <TeamFields
                legend={`Match ${index + 1}, team 2`}
                side="blue"
                team={matchup.blue}
                offVenue={venue ? offVenue(venue.grid, matchup.blue.homeCourt) : false}
                onChange={(field, value) => updateTeam(matchup.key, "blue", field, value)}
              />
            </div>
            {matchups.length > MIN_MATCHUPS && (
              <button
                type="button"
                className="tt-quietlink mx-5 mb-5 sm:mx-7 sm:mb-6"
                onClick={() => setMatchups((current) => current.filter((item) => item.key !== matchup.key))}
              >
                Remove Match {index + 1}
              </button>
            )}
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center gap-4">
        {matchups.length < MAX_MATCHUPS && (
          <button
            type="button"
            className="tt-btn tt-btn-ghost"
            onClick={() => setMatchups((current) => [...current, blankMatchup()])}
          >
            Add a Matchup
          </button>
        )}
        <p className="text-sm text-(--tt-ink-dim)">
          {matchups.length * 2} Teams, {matchups.length} Flights. Up to 52 Teams.
        </p>
      </div>

      <div className="tt-sheet">
        <div className="tt-section-head">
          <h2 className="tt-h2">Format</h2>
        </div>
        <div className="tt-section-body grid gap-6 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <label htmlFor="tt-opening-rounds" className="tt-label">
              Before the Flights
            </label>
            <select
              id="tt-opening-rounds"
              className="tt-field"
              value={twoRounds ? "2" : "1"}
              onChange={(event) => setTwoRounds(event.target.value === "2")}
            >
              <option value="1">One opening round</option>
              <option value="2">Two opening rounds</option>
            </select>
            <p className="text-sm text-(--tt-ink-dim)">
              {twoRounds
                ? "You pair the second round too. Flights seed on the total of both."
                : "Flights seed on the opening round."}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="tt-flight-rounds" className="tt-label">
              Each Flight
            </label>
            <select
              id="tt-flight-rounds"
              className="tt-field"
              value={String(flightRounds)}
              onChange={(event) => setFlightRounds(event.target.value === "1" ? 1 : 3)}
            >
              <option value="3">Three Rounds</option>
              <option value="1">One Round</option>
            </select>
            <p className="text-sm text-(--tt-ink-dim)">
              {flightRounds === 1
                ? "Captain and Player A against the other captain and Player A, and the other two against each other. You can change this on the night until a Flight has a score."
                : "The same three Rounds as the opening round. You can change this on the night until a Flight has a score."}
            </p>
          </div>
        </div>
      </div>

      {twoRounds && (
        <div className="tt-sheet">
          <div className="tt-section-head">
            <h2 className="tt-h2">Second round</h2>
            <p className="tt-meta m-0">Same courts as the first round</p>
          </div>
          <ol className="tt-section-body flex flex-col gap-6">
            {secondRound.map((pair, index) => {
              const number = matchups.length + index + 1;
              const first = matchups[index];
              const courts =
                first.red.homeCourt.trim() && first.blue.homeCourt.trim()
                  ? `Courts ${first.red.homeCourt.trim()} & ${first.blue.homeCourt.trim()}`
                  : `Match ${index + 1}'s courts`;
              return (
                <li key={first.key} className="flex flex-col gap-3">
                  <p className="tt-legend m-0">
                    Match {number}
                    <span className="tt-meta font-normal normal-case tracking-normal">{courts}</span>
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(["red", "blue"] as const).map((side) => (
                      <div key={side} className="flex min-w-0 flex-col gap-2">
                        <label htmlFor={`tt-second-${index}-${side}`} className="tt-label flex items-center gap-2">
                          <span aria-hidden className={`tt-side ${side === "red" ? "tt-side-red" : "tt-side-blue"}`} />
                          Match {number}, team {side === "red" ? 1 : 2}
                        </label>
                        <select
                          id={`tt-second-${index}-${side}`}
                          className="tt-field"
                          value={pair[side]}
                          onChange={(event) => pickSecond(index, side, event.target.value)}
                        >
                          {teamOptions.map((option) => (
                            <option key={option.key} value={option.key}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {state.problems && state.problems.length > 0 && (
        <div role="alert" className="tt-sheet tt-section-body border-(--tt-flag)">
          <p className="tt-label">Fix these before saving:</p>
          <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-[0.9375rem] text-(--tt-ink-dim)">
            {state.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      )}

      <button type="submit" disabled={pending} className="tt-btn w-fit">
        {pending ? "Saving…" : eventId ? "Save changes" : "Save and write the brief"}
      </button>
    </form>
  );
}

/** `wide` fields take the whole row on a phone, where two-up would cut a full name short. */
const TEAM_FIELDS: { field: keyof SetupTeam; label: string; optional?: boolean; short?: boolean; wide?: boolean }[] = [
  { field: "captain", label: "Captain", wide: true },
  { field: "slotA", label: "Player A", wide: true },
  { field: "slotB", label: "Player B", wide: true },
  { field: "slotC", label: "Player C", wide: true },
  { field: "nickname", label: "Nickname", optional: true },
  { field: "homeCourt", label: "Home court", short: true },
];

function TeamFields({
  legend,
  side,
  team,
  offVenue,
  onChange,
}: {
  legend: string;
  side: "red" | "blue";
  team: TeamDraft;
  /** The Home court names no court on the picked Venue. */
  offVenue: boolean;
  onChange: (field: keyof SetupTeam, value: string) => void;
}) {
  const id = useId();

  return (
    <fieldset className="flex min-w-0 flex-col gap-4">
      <legend className="tt-legend mb-4">
        <span aria-hidden className={`tt-side ${side === "red" ? "tt-side-red" : "tt-side-blue"}`} />
        {legend}
      </legend>
      <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:gap-x-4">
        {TEAM_FIELDS.map(({ field, label, optional, short, wide }) => {
          const unread = team.flagged?.includes(field as TeamField) ?? false;
          const offMap = field === "homeCourt" && offVenue && !unread;
          const flagged = unread || offMap;
          return (
            <div key={field} className={`flex min-w-0 flex-col gap-2 ${wide ? "col-span-2 sm:col-span-1" : ""}`}>
              <label htmlFor={`${id}-${field}`} className="tt-label">
                {label}
                {optional && <span className="font-normal text-(--tt-ink-dim)"> (optional)</span>}
                {unread && <span className="tt-flag-note"> (check this)</span>}
                {offMap && <span className="tt-flag-note"> (not on this venue)</span>}
              </label>
              <input
                id={`${id}-${field}`}
                className={short ? "tt-field max-w-[8rem]" : "tt-field"}
                value={team[field] ?? ""}
                onChange={(event) => onChange(field, event.target.value)}
                required={!optional}
                aria-invalid={flagged || undefined}
                data-flagged={flagged || undefined}
                autoComplete="off"
              />
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
