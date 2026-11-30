-- Team Tally: two opening rounds, and one-Round Flights (issue #747).
--
-- An Organizer can run a night with a second opening round they pair by hand,
-- seeded on the total of both, and can shorten the Flights to one Round. The
-- defaults are the night as it was: one opening round, three-Round Flights.
--
--   team_tally_matchups.opening_round   1 or 2 for an opening Matchup, null for
--                                       a Flight. Round 2 is numbered on from
--                                       first round (Match 3 and 4 after 1 and 2),
--                                       so (event, stage, number) stays unique,
--                                       and plays on first round Match k's courts
--   team_tally_matchups.number          1 to 52 (was 26): two rounds of 26
--   team_tally_events.flight_rounds     3 or 1 Rounds in a Flight
--
--   team_tally_save_event               takes the second round and the Flight
--                                       length; refuses a rematch
--   team_tally_event_doc                openingRound, openingRounds, flightRounds
--   team_tally_done_problem             every Game the Matchup has, not six
--   team_tally_seed_keys                a Team's counts over every opening
--                                       Matchup it played
--   team_tally_seed_flights             first round's court pairs, flight_rounds Rounds
--   team_tally_current_matchup          a Team's current Matchup (internal)
--   team_tally_write_slots,             pin to the current Matchup, which moves
--   team_tally_player_slots_done_lock   to second round once first round is done
--   team_tally_organizer_set_flight_rounds  the Flight length, on the night,
--                                       until a Flight has a score
--
-- Mirrors src/lib/team-tally: setup.ts, seeding.ts, matchup-done.ts,
-- event-doc.ts (currentMatchup) and transitions.ts (setFlightRounds).

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

alter table public.team_tally_matchups
  add column opening_round smallint check (opening_round in (1, 2));

update public.team_tally_matchups set opening_round = 1 where stage = 'opening';

alter table public.team_tally_matchups
  add constraint team_tally_matchups_opening_round
    check ((stage = 'opening') = (opening_round is not null)),
  drop constraint team_tally_matchups_number_check,
  add constraint team_tally_matchups_number_check check (number between 1 and 52);

comment on column public.team_tally_matchups.opening_round is
  'Which opening round an opening Matchup is in (1 or 2); null for a Flight. The second round is numbered on from the first and plays on first round Match k''s court pair (issue #747).';

alter table public.team_tally_events
  add column flight_rounds smallint not null default 3 check (flight_rounds in (1, 3));

comment on column public.team_tally_events.flight_rounds is
  'Rounds in a Flight Matchup: 3, or 1 for a short night (captain + Player A, and the other two). The Organizer can change it until a Flight has a score (issue #747).';

-- ---------------------------------------------------------------------------
-- The setup form's save
-- ---------------------------------------------------------------------------

drop function public.team_tally_save_event(uuid, text, date, jsonb, jsonb);

/**
 * 20261110120000's save, plus a second opening round and the Flight length.
 * `p_second_round` is empty for a one-round night, else one Match per
 * first-round Match, every Team once, no pair from the first round. Its Match
 * k is numbered on from the first round and plays on first-round Match k's
 * court pair. Mirrors validateSetup in src/lib/team-tally/setup.ts.
 */
create function public.team_tally_save_event(
  p_event_id uuid,
  p_name text,
  p_event_date date,
  p_teams jsonb,
  p_matchups jsonb,
  p_second_round jsonb default '[]'::jsonb,
  p_flight_rounds integer default 3
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event_id uuid;
  v_team_count int := jsonb_array_length(coalesce(p_teams, '[]'::jsonb));
  v_matchup_count int := jsonb_array_length(coalesce(p_matchups, '[]'::jsonb));
  v_second jsonb := coalesce(p_second_round, '[]'::jsonb);
  v_second_count int := jsonb_array_length(coalesce(p_second_round, '[]'::jsonb));
  v_team jsonb;
  v_team_id uuid;
  v_team_ids uuid[] := '{}';
  v_matchup jsonb;
  v_matchup_id uuid;
  v_kept_matchups uuid[] := '{}';
  v_first_round uuid[] := '{}';
  v_red uuid;
  v_blue uuid;
  v_red_index int;
  v_blue_index int;
  v_flipped boolean;
  v_court_one text;
  v_court_two text;
begin
  if v_team_count < 4 or v_team_count > 52 or v_team_count % 2 <> 0 then
    raise exception 'a Team Event needs an even number of Teams, 4 to 52'
      using errcode = '22023';
  end if;

  if v_matchup_count <> v_team_count / 2
     or (select count(distinct pair.team_index::int)
         from jsonb_array_elements(p_matchups) as m (matchup),
              lateral (values (m.matchup ->> 'red'), (m.matchup ->> 'blue')) as pair (team_index))
        <> v_team_count then
    raise exception 'every Team plays in exactly one opening Matchup'
      using errcode = '22023';
  end if;

  if v_second_count <> 0 and (
       v_second_count <> v_matchup_count
       or (select count(distinct pair.team_index::int)
           from jsonb_array_elements(v_second) as m (matchup),
                lateral (values (m.matchup ->> 'red'), (m.matchup ->> 'blue')) as pair (team_index))
          <> v_team_count) then
    raise exception 'every Team plays in exactly one second-round Matchup'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(v_second) as s (matchup)
    join jsonb_array_elements(p_matchups) as f (matchup)
      on least((s.matchup ->> 'red')::int, (s.matchup ->> 'blue')::int)
           = least((f.matchup ->> 'red')::int, (f.matchup ->> 'blue')::int)
     and greatest((s.matchup ->> 'red')::int, (s.matchup ->> 'blue')::int)
           = greatest((f.matchup ->> 'red')::int, (f.matchup ->> 'blue')::int)
  ) then
    raise exception 'Two Teams already play each other in the first round.'
      using errcode = '22023';
  end if;

  if p_flight_rounds is null or p_flight_rounds not in (1, 3) then
    raise exception 'A Flight is one Round or three.' using errcode = '22023';
  end if;

  if p_event_id is null then
    insert into public.team_tally_events (name, event_date, flight_rounds)
    values (btrim(p_name), p_event_date, p_flight_rounds)
    returning id into v_event_id;
  else
    -- Under the caller's RLS: another User's Team Event is not found here.
    if exists (
      select 1 from public.team_tally_events e
      where e.id = p_event_id
        and (e.status <> 'opening' or exists (
          select 1 from public.team_tally_games g
          join public.team_tally_matchups m on m.id = g.matchup_id
          where m.event_id = e.id and g.red_score is not null))
    ) then
      raise exception 'Play has started, so the setup is set. Rosters change from the Score Links now.'
        using errcode = '22023';
    end if;

    update public.team_tally_events
    set name = btrim(p_name), event_date = p_event_date, flight_rounds = p_flight_rounds, updated_at = now()
    where id = p_event_id
    returning id into v_event_id;

    if v_event_id is null then
      raise exception 'Team Event not found' using errcode = 'P0002';
    end if;
  end if;

  -- Teams, in setup order. A known id keeps its row (and its Score Link).
  for i in 0 .. v_team_count - 1 loop
    v_team := p_teams -> i;
    v_team_id := null;

    if nullif(v_team ->> 'id', '') is not null then
      update public.team_tally_teams
      set position = i,
          nickname = nullif(btrim(coalesce(v_team ->> 'nickname', '')), ''),
          home_court = btrim(v_team ->> 'homeCourt')
      where id = (v_team ->> 'id')::uuid and event_id = v_event_id
      returning id into v_team_id;
    end if;

    if v_team_id is null then
      insert into public.team_tally_teams (event_id, position, nickname, home_court)
      values (
        v_event_id, i,
        nullif(btrim(coalesce(v_team ->> 'nickname', '')), ''),
        btrim(v_team ->> 'homeCourt')
      )
      returning id into v_team_id;
    end if;

    insert into public.team_tally_player_slots (team_id, position, name)
    values
      (v_team_id, 'captain', btrim(v_team ->> 'captain')),
      (v_team_id, 'A', btrim(v_team ->> 'slotA')),
      (v_team_id, 'B', btrim(v_team ->> 'slotB')),
      (v_team_id, 'C', btrim(v_team ->> 'slotC'))
    on conflict (team_id, position) do update set name = excluded.name;

    v_team_ids := v_team_ids || v_team_id;
  end loop;

  -- A Team left out of the form is gone, and its Matchups with it.
  delete from public.team_tally_teams
  where event_id = v_event_id and not (id = any (v_team_ids));

  -- Both opening rounds, in MATCH order: first round on its two home courts, then
  -- the second round's Match k on the first round's Match k court pair, numbered on from it.
  for i in 0 .. v_matchup_count + v_second_count - 1 loop
    if i < v_matchup_count then
      v_matchup := p_matchups -> i;
    else
      v_matchup := v_second -> (i - v_matchup_count);
    end if;
    v_red_index := (v_matchup ->> 'red')::int;
    v_blue_index := (v_matchup ->> 'blue')::int;

    if v_red_index is null or v_blue_index is null
       or v_red_index not between 0 and v_team_count - 1
       or v_blue_index not between 0 and v_team_count - 1 then
      raise exception 'Matchup % names a Team that is not in this Team Event', i + 1
        using errcode = '22023';
    end if;

    v_red := v_team_ids[v_red_index + 1];
    v_blue := v_team_ids[v_blue_index + 1];

    if i < v_matchup_count then
      select home_court into v_court_one from public.team_tally_teams where id = v_red;
      select home_court into v_court_two from public.team_tally_teams where id = v_blue;
    else
      select court_one, court_two into v_court_one, v_court_two
      from public.team_tally_matchups
      where id = v_first_round[i - v_matchup_count + 1];
    end if;

    v_matchup_id := null;
    select id, red_team_id = v_blue
    into v_matchup_id, v_flipped
    from public.team_tally_matchups
    where event_id = v_event_id
      and stage = 'opening'
      and opening_round = case when i < v_matchup_count then 1 else 2 end
      and ((red_team_id = v_red and blue_team_id = v_blue)
        or (red_team_id = v_blue and blue_team_id = v_red));

    if v_matchup_id is not null then
      update public.team_tally_matchups
      set number = i + 1,
          red_team_id = v_red,
          blue_team_id = v_blue,
          court_one = v_court_one,
          court_two = v_court_two
      where id = v_matchup_id;

      -- Same two Teams printed the other way round: their scores swap sides.
      if v_flipped then
        update public.team_tally_games
        set red_score = blue_score, blue_score = red_score
        where matchup_id = v_matchup_id;
      end if;
    else
      insert into public.team_tally_matchups
        (event_id, stage, opening_round, number, court_one, court_two, red_team_id, blue_team_id)
      values (
        v_event_id, 'opening', case when i < v_matchup_count then 1 else 2 end, i + 1,
        v_court_one, v_court_two, v_red, v_blue
      )
      returning id into v_matchup_id;

      insert into public.team_tally_games (matchup_id, round, kind)
      select v_matchup_id, round, kind
      from generate_series(1, 3) as round,
           unnest(array['captains', 'teammates']) as kind;
    end if;

    if i < v_matchup_count then
      v_first_round := v_first_round || v_matchup_id;
    end if;
    v_kept_matchups := v_kept_matchups || v_matchup_id;
  end loop;

  delete from public.team_tally_matchups
  where event_id = v_event_id
    and stage = 'opening'
    and not (id = any (v_kept_matchups));

  return v_event_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- The document
-- ---------------------------------------------------------------------------

create or replace function public.team_tally_event_doc(p_event_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', e.id,
    'name', e.name,
    'date', e.event_date,
    'status', e.status,
    'seededAt', e.seeded_at,
    'tieOrder', to_jsonb(e.tie_order),
    'openingRounds', case when exists (
      select 1 from public.team_tally_matchups m2 where m2.event_id = e.id and m2.opening_round = 2
    ) then 2 else 1 end,
    'flightRounds', e.flight_rounds,
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'nickname', t.nickname,
        'homeCourt', t.home_court,
        'captain', (select s.name from public.team_tally_player_slots s where s.team_id = t.id and s.position = 'captain'),
        'slotA', (select s.name from public.team_tally_player_slots s where s.team_id = t.id and s.position = 'A'),
        'slotB', (select s.name from public.team_tally_player_slots s where s.team_id = t.id and s.position = 'B'),
        'slotC', (select s.name from public.team_tally_player_slots s where s.team_id = t.id and s.position = 'C')
      ) order by t.position)
      from public.team_tally_teams t
      where t.event_id = e.id
    ), '[]'::jsonb),
    'matchups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'stage', m.stage,
        'openingRound', m.opening_round,
        'number', m.number,
        'flightLetter', m.flight_letter,
        'courtPair', jsonb_build_array(m.court_one, m.court_two),
        'redTeamId', m.red_team_id,
        'blueTeamId', m.blue_team_id,
        'doneAt', m.done_at,
        'doneByTeamId', m.done_by_team_id,
        'dreambreakerWinnerId', m.dreambreaker_winner_id,
        'games', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', g.id,
            'round', g.round,
            'kind', g.kind,
            'redScore', g.red_score,
            'blueScore', g.blue_score,
            'lastEditedByKind', g.last_edited_by_kind,
            'lastEditedByTeamId', g.last_edited_by_team_id
          ) order by g.round, g.kind)
          from public.team_tally_games g
          where g.matchup_id = m.id
        ), '[]'::jsonb)
      ) order by m.stage = 'flight', m.number)
      from public.team_tally_matchups m
      where m.event_id = e.id
    ), '[]'::jsonb)
  )
  from public.team_tally_events e
  where e.id = p_event_id;
$$;

-- ---------------------------------------------------------------------------
-- Matchup done: every Game the Matchup has
-- ---------------------------------------------------------------------------

create or replace function public.team_tally_done_problem(p_matchup_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_matchup public.team_tally_matchups;
  v_missing record;
  v_red integer;
  v_blue integer;
begin
  select * into v_matchup from public.team_tally_matchups where id = p_matchup_id;
  if v_matchup.done_at is not null then
    return 'This Matchup is already done.';
  end if;

  -- Six Games, or two in a one-Round Flight.
  select g.round, g.kind into v_missing
  from public.team_tally_games g
  where g.matchup_id = p_matchup_id and g.red_score is null
  order by g.round, g.kind
  limit 1;

  if found then
    return format('Round %s''s %s game has no score yet.', v_missing.round,
      case v_missing.kind when 'captains' then 'captains''' else 'teammates''' end);
  end if;

  select sum(red_score), sum(blue_score) into v_red, v_blue
  from public.team_tally_games where matchup_id = p_matchup_id;

  if v_red = v_blue and v_matchup.dreambreaker_winner_id is null then
    return format('Tied %s-%s. Record who won the Dreambreaker first.', v_red, v_blue);
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Seeding over every opening Matchup a Team played
-- ---------------------------------------------------------------------------

/**
 * Seeding's sort key per Team, now added up over both opening rounds on a
 * two-round night: Team score; point differential; the Matchup winner within
 * a pair level on both, when the pair played each other; Games won; the same
 * within a pair level on all three. Rematches are refused at setup, so a pair
 * met at most once. Mirrors src/lib/team-tally/seeding.ts. Internal.
 */
create or replace function public.team_tally_seed_keys(p_event_id uuid)
returns table (
  team_id uuid,
  setup_position integer,
  team_score integer,
  diff integer,
  pair_first integer,
  games_won integer,
  pair_last integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with sides as (
    select t.id as team_id, t.position, m.id as matchup_id,
           t.id = m.red_team_id as is_red,
           case when t.id = m.red_team_id then m.blue_team_id else m.red_team_id end as opponent_id,
           m.dreambreaker_winner_id
    from public.team_tally_teams t
    join public.team_tally_matchups m
      on m.event_id = t.event_id and m.stage = 'opening' and t.id in (m.red_team_id, m.blue_team_id)
    where t.event_id = p_event_id
  ),
  per_matchup as (
    select s.team_id, s.position, s.opponent_id, s.dreambreaker_winner_id,
      coalesce(sum(case when s.is_red then g.red_score else g.blue_score end), 0)::int as team_score,
      coalesce(sum(case when s.is_red then g.blue_score else g.red_score end), 0)::int as against,
      (count(g.id) filter (where case when s.is_red then g.red_score > g.blue_score else g.blue_score > g.red_score end))::int as games_won
    from sides s
    left join public.team_tally_games g on g.matchup_id = s.matchup_id and g.red_score is not null
    group by s.team_id, s.position, s.matchup_id, s.opponent_id, s.is_red, s.dreambreaker_winner_id
  ),
  results as (
    select pm.*,
      case
        when pm.team_score > pm.against then 1
        when pm.team_score < pm.against then 0
        when pm.dreambreaker_winner_id = pm.team_id then 1
        else 0
      end as won
    from per_matchup pm
  ),
  totals as (
    select r.team_id, r.position,
      sum(r.team_score)::int as team_score,
      (sum(r.team_score) - sum(r.against))::int as diff,
      sum(r.games_won)::int as games_won
    from results r
    group by r.team_id, r.position
  ),
  levels as (
    select tt.*,
      count(*) over (partition by tt.team_score, tt.diff) as level_first,
      count(*) over (partition by tt.team_score, tt.diff, tt.games_won) as level_last
    from totals tt
  )
  select l.team_id, l.position::integer, l.team_score, l.diff,
    coalesce((
      select max(r.won) from results r join levels o on o.team_id = r.opponent_id
      where l.level_first = 2 and r.team_id = l.team_id
        and o.team_score = l.team_score and o.diff = l.diff
    ), 0)::integer,
    l.games_won,
    coalesce((
      select max(r.won) from results r join levels o on o.team_id = r.opponent_id
      where l.level_last = 2 and r.team_id = l.team_id
        and o.team_score = l.team_score and o.diff = l.diff and o.games_won = l.games_won
    ), 0)::integer
  from levels l;
$$;

/**
 * Places the Flights: seeds 1 and 2 are Flight A on Match 1's court pair, 3
 * and 4 Flight B on Match 2's, and so on (the first round's Matches: the second round plays on
 * the same courts), the higher seed red, each with the night's Flight length.
 * Internal: the caller holds the Team Event's row lock and has checked it is
 * still in its opening round.
 */
create or replace function public.team_tally_seed_flights(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order uuid[];
  v_opening record;
  v_matchup_id uuid;
  v_rounds integer;
begin
  select array_agg(o.team_id order by o.seed) into v_order
  from public.team_tally_seed_order(p_event_id) o;

  select flight_rounds into v_rounds from public.team_tally_events where id = p_event_id;

  for v_opening in
    select m.number, m.court_one, m.court_two
    from public.team_tally_matchups m
    where m.event_id = p_event_id and m.stage = 'opening' and m.opening_round = 1
    order by m.number
  loop
    insert into public.team_tally_matchups
      (event_id, stage, number, flight_letter, court_one, court_two, red_team_id, blue_team_id)
    values (
      p_event_id, 'flight', v_opening.number, chr(64 + v_opening.number),
      v_opening.court_one, v_opening.court_two,
      v_order[2 * v_opening.number - 1], v_order[2 * v_opening.number]
    )
    returning id into v_matchup_id;

    insert into public.team_tally_games (matchup_id, round, kind)
    select v_matchup_id, round, kind
    from generate_series(1, v_rounds) as round,
         unnest(array['captains', 'teammates']) as kind;
  end loop;

  update public.team_tally_events
  set status = 'flights', seeded_at = now(), updated_at = now()
  where id = p_event_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- A Team's current Matchup, and the slot locks that pin to it
-- ---------------------------------------------------------------------------

/**
 * A Team's current Matchup: its Flight once it has one, else its first opening
 * Matchup not yet done, else its last. Mirrors currentMatchup in
 * src/lib/team-tally/event-doc.ts. Internal.
 */
create function public.team_tally_current_matchup(p_team_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id
  from public.team_tally_matchups m
  where p_team_id in (m.red_team_id, m.blue_team_id)
  order by m.stage = 'flight' desc,
    m.done_at is null desc,
    case when m.done_at is null then m.number else -m.number end
  limit 1;
$$;

create or replace function public.team_tally_player_slots_done_lock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (
    select m.done_at is not null
    from public.team_tally_matchups m
    where m.id = public.team_tally_current_matchup(new.team_id)
  ) then
    raise exception 'This Team''s Matchup is done, so its roster is final.' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- 20261017120000's write_slots, pinned to the current Matchup as above.
create or replace function public.team_tally_write_slots(
  p_team_id uuid,
  p_slot_a text,
  p_slot_b text,
  p_slot_c text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next text[] := array[btrim(coalesce(p_slot_a, '')), btrim(coalesce(p_slot_b, '')), btrim(coalesce(p_slot_c, ''))];
  v_letters text[] := array['A', 'B', 'C'];
  v_current text[];
  v_matchup public.team_tally_matchups;
begin
  if exists (
    select 1 from public.team_tally_teams t
    join public.team_tally_events e on e.id = t.event_id
    where t.id = p_team_id and e.status = 'finished'
  ) then
    raise exception 'This Team Event has finished, so its rosters are final.' using errcode = '22023';
  end if;

  select * into v_matchup
  from public.team_tally_matchups m
  where m.id = public.team_tally_current_matchup(p_team_id);

  if v_matchup.done_at is not null then
    raise exception 'This Team''s Matchup is done, so its roster is final.' using errcode = '22023';
  end if;

  for i in 1 .. 3 loop
    if v_next[i] = '' then
      raise exception 'Player % needs a name.', v_letters[i] using errcode = '22023';
    end if;
    if char_length(v_next[i]) > 80 then
      raise exception 'Player %''s name is too long.', v_letters[i] using errcode = '22023';
    end if;
  end loop;

  select array[
    (select btrim(name) from public.team_tally_player_slots where team_id = p_team_id and position = 'A'),
    (select btrim(name) from public.team_tally_player_slots where team_id = p_team_id and position = 'B'),
    (select btrim(name) from public.team_tally_player_slots where team_id = p_team_id and position = 'C')
  ] into v_current;

  -- A slot moved when it now holds a name one of its teammates held.
  for i in 1 .. 3 loop
    if v_current[i] is distinct from v_next[i]
      and exists (select 1 from generate_series(1, 3) j where j <> i and v_current[j] = v_next[i])
      and exists (
        select 1 from public.team_tally_games g
        where g.matchup_id = v_matchup.id and g.round = i and g.red_score is not null
      ) then
      raise exception 'Round % already has a score, so Player % stays %.', i, v_letters[i], v_current[i]
        using errcode = '22023';
    end if;
  end loop;

  for i in 1 .. 3 loop
    update public.team_tally_player_slots
    set name = v_next[i]
    where team_id = p_team_id and position = v_letters[i] and name is distinct from v_next[i];
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- The Flight length, on the night
-- ---------------------------------------------------------------------------

/**
 * The Organizer sets the Flight length (1 or 3 Rounds). Before Seeding it is
 * only the setting; once the Flights are placed their Games are rebuilt to
 * match. Refused once any Flight has a score, or the night has finished.
 * Mirrors setFlightRounds in src/lib/team-tally/transitions.ts.
 */
create function public.team_tally_organizer_set_flight_rounds(p_event_id uuid, p_rounds integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.team_tally_owns_event(p_event_id) then
    raise exception 'Team Event not found' using errcode = 'P0002';
  end if;
  if p_rounds is null or p_rounds not in (1, 3) then
    raise exception 'A Flight is one Round or three.' using errcode = '22023';
  end if;

  if public.team_tally_lock_event(p_event_id) = 'finished' then
    raise exception 'This Team Event has finished, so its scores are final.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.team_tally_games g
    join public.team_tally_matchups m on m.id = g.matchup_id
    where m.event_id = p_event_id and m.stage = 'flight' and g.red_score is not null
  ) then
    raise exception 'A Flight has a score, so the Flight length stays.' using errcode = '22023';
  end if;

  update public.team_tally_events
  set flight_rounds = p_rounds, updated_at = now()
  where id = p_event_id and flight_rounds <> p_rounds;
  if not found then
    return;
  end if;

  delete from public.team_tally_games g
  using public.team_tally_matchups m
  where g.matchup_id = m.id and m.event_id = p_event_id and m.stage = 'flight' and g.round > p_rounds;

  insert into public.team_tally_games (matchup_id, round, kind)
  select m.id, round, kind
  from public.team_tally_matchups m,
       generate_series(1, p_rounds) as round,
       unnest(array['captains', 'teammates']) as kind
  where m.event_id = p_event_id and m.stage = 'flight'
  on conflict (matchup_id, round, kind) do nothing;
end;
$$;

comment on function public.team_tally_organizer_set_flight_rounds(uuid, integer) is
  'The Organizer sets the Flight length (1 or 3 Rounds) until a Flight has a score (issue #747).';

-- Screens follow a Flight length change live.
drop trigger team_tally_events_broadcast on public.team_tally_events;

create trigger team_tally_events_broadcast
  after update on public.team_tally_events
  for each row
  when (old.status is distinct from new.status
     or old.seeded_at is distinct from new.seeded_at
     or old.tie_order is distinct from new.tie_order
     or old.flight_rounds is distinct from new.flight_rounds)
  execute function public.team_tally_broadcast_change();

-- ---------------------------------------------------------------------------
-- Grants, spelled out (see 20261010120000)
-- ---------------------------------------------------------------------------

revoke all on function public.team_tally_save_event(uuid, text, date, jsonb, jsonb, jsonb, integer) from public, anon, authenticated;
revoke all on function public.team_tally_current_matchup(uuid) from public, anon, authenticated;
revoke all on function public.team_tally_organizer_set_flight_rounds(uuid, integer) from public, anon, authenticated;

grant execute on function
  public.team_tally_save_event(uuid, text, date, jsonb, jsonb, jsonb, integer),
  public.team_tally_organizer_set_flight_rounds(uuid, integer)
  to authenticated;
