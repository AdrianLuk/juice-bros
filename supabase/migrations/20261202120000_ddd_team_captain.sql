-- Dink Dine & Drink: each Team stores its Captain (issue #737).
--
-- Until now the Captain was read from the player's name: "(C)" after it, or a
-- name matching the Team. The "(C)" then showed in every Lineup, Matchup and
-- result. Now a Team points at its Captain, the paste strips the mark, and an
-- Organizer can pick or change the Captain in the roster editor.

alter table public.ddd_teams
  add column captain_id uuid references public.ddd_players (id) on delete set null;

create index ddd_teams_captain_idx on public.ddd_teams (captain_id);

-- Existing rosters keep their Captain: the first "(C)" player, else the
-- player named like the Team, as src/lib/ddd/roster.ts read it.
update public.ddd_teams t
set captain_id = coalesce(
  (
    select p.id from public.ddd_players p
    where p.team_id = t.id and p.name ~* '\(c\)\s*$'
    order by p.position
    limit 1
  ),
  (
    select p.id from public.ddd_players p
    where p.team_id = t.id and lower(btrim(p.name)) = lower(btrim(t.name))
    order by p.position
    limit 1
  )
);

-- Then the mark comes off the name (never leaving a name empty).
update public.ddd_players
set name = btrim(regexp_replace(name, '\s*\(c\)\s*$', '', 'i'))
where name ~* '\(c\)\s*$'
  and btrim(regexp_replace(name, '\s*\(c\)\s*$', '', 'i')) <> '';

-- ---------------------------------------------------------------------------
-- ddd_replace_roster, setting each Team's Captain
-- ---------------------------------------------------------------------------

/**
 * As in #712, and each Team's optional "captain" is the index of its Captain
 * in "players" (0-based), as src/lib/ddd/roster.ts parses it from the paste.
 */
create or replace function public.ddd_replace_roster(p_event_id uuid, p_teams jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_team jsonb;
  v_team_id uuid;
  v_team_n int := 0;
  v_player jsonb;
  v_player_n int;
begin
  if not public.ddd_is_organizer() then
    raise exception 'Only an Organizer can set the roster.' using errcode = '42501';
  end if;

  if not exists (select 1 from public.ddd_events where id = p_event_id) then
    raise exception 'DDD not found' using errcode = 'P0002';
  end if;

  if jsonb_typeof(p_teams) is distinct from 'array' or jsonb_array_length(p_teams) <> 4 then
    raise exception 'a DDD has exactly 4 Teams' using errcode = '22023';
  end if;

  delete from public.ddd_teams where event_id = p_event_id;

  for v_team in select * from jsonb_array_elements(p_teams) loop
    v_team_n := v_team_n + 1;
    insert into public.ddd_teams (event_id, name, position)
    values (p_event_id, btrim(v_team ->> 'name'), v_team_n)
    returning id into v_team_id;

    v_player_n := 0;
    for v_player in select * from jsonb_array_elements(v_team -> 'players') loop
      v_player_n := v_player_n + 1;
      insert into public.ddd_players (team_id, position, name, gender, dupr, duar, dusr)
      values (
        v_team_id,
        v_player_n,
        btrim(v_player ->> 'name'),
        v_player ->> 'gender',
        (v_player ->> 'dupr')::numeric,
        (v_player ->> 'duar')::numeric,
        (v_player ->> 'dusr')::numeric
      );
    end loop;

    if jsonb_typeof(v_team -> 'captain') = 'number' then
      update public.ddd_teams
      set captain_id = (
        select p.id from public.ddd_players p
        where p.team_id = v_team_id and p.position = (v_team ->> 'captain')::int + 1
      )
      where id = v_team_id;
    end if;
  end loop;

  update public.ddd_events set updated_at = now() where id = p_event_id;
end;
$$;

revoke all on function public.ddd_replace_roster(uuid, jsonb) from public, anon;
grant execute on function public.ddd_replace_roster(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- ddd_link_event, with each Team's Captain
-- ---------------------------------------------------------------------------

/** As in 20261127120000_ddd_short_links.sql, and each Team carries its captainId. */
create or replace function public.ddd_link_event(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'link', case when e.score_token = btrim(p_token) then 'score' else 'public' end,
    'id', e.id,
    'name', e.name,
    'date', e.event_date,
    'playVenue', e.play_venue,
    'dineVenue', e.dine_venue,
    'playVenueMap', e.play_venue_map,
    'dineVenueMap', e.dine_venue_map,
    'courts', coalesce((
      select jsonb_agg(c.name order by c.position)
      from public.ddd_courts c
      where c.event_id = e.id
    ), '[]'::jsonb),
    'teams', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', t.id,
          'name', t.name,
          'captainId', t.captain_id,
          'players', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', p.id,
                'name', p.name,
                'gender', p.gender,
                'dupr', p.dupr,
                'duar', p.duar,
                'dusr', p.dusr,
                'rotation', p.rotation
              ) order by p.position
            )
            from public.ddd_players p
            where p.team_id = t.id
          ), '[]'::jsonb),
          'lineup', (
            select jsonb_object_agg(l.game, jsonb_build_array(l.player_a, l.player_b))
            from public.ddd_lineup_pairs l
            where l.team_id = t.id
          )
        ) order by t.position
      )
      from public.ddd_teams t
      where t.event_id = e.id
    ), '[]'::jsonb),
    'tieOrder', to_jsonb(e.tie_order),
    'punishments', to_jsonb(e.punishments),
    'dreambreakers', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'teamA', d.team_a_id,
          'teamB', d.team_b_id,
          'scoreA', d.score_a,
          'scoreB', d.score_b,
          'editedBy', d.last_edited_by_kind,
          'editedAt', d.updated_at
        ) order by d.updated_at
      )
      from public.ddd_dreambreakers d
      where d.event_id = e.id
    ), '[]'::jsonb),
    'spreads', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'teamA', s.team_a,
          'teamB', s.team_b,
          'game', s.game,
          'lower', s.lower,
          'points', s.points,
          'sig', s.sig
        )
      )
      from public.ddd_spreads s
      join public.ddd_teams t on t.id = s.team_a
      where t.event_id = e.id
    ), '[]'::jsonb),
    'games', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'teamA', g.team_a_id,
          'teamB', g.team_b_id,
          'game', g.game,
          'scoreA', g.score_a,
          'scoreB', g.score_b,
          'editedBy', g.last_edited_by_kind,
          'editedAt', g.updated_at
        ) order by g.updated_at
      )
      from public.ddd_games g
      where g.event_id = e.id
    ), '[]'::jsonb),
    'calls', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'teamA', c.team_a,
          'teamB', c.team_b,
          'winner', c.winner,
          'reason', c.reason
        )
      )
      from public.ddd_matchup_calls c
      join public.ddd_teams t on t.id = c.team_a
      where t.event_id = e.id
    ), '[]'::jsonb),
    'courtPlans', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'teamA', p.team_a,
          'teamB', p.team_b,
          'swapped', p.swapped,
          'moves', p.moves
        )
      )
      from public.ddd_court_plans p
      join public.ddd_teams t on t.id = p.team_a
      where t.event_id = e.id
    ), '[]'::jsonb)
  )
  from public.ddd_events e
  where char_length(btrim(coalesce(p_token, ''))) >= 5
    and btrim(p_token) in (e.score_token, e.public_token);
$$;
