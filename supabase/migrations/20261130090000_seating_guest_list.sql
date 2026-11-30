-- The whole seating list, alphabetically, for a guest whose name on the plan
-- is spelled differently from how they would type it.
--
-- This exposes nothing the search did not: any two letters already return
-- names and seats. It just stops a guest having to guess the host's spelling.

create or replace function private.seating_guest_list(p_celebration_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'has_plan', jsonb_array_length(coalesce(s.guests, '[]'::jsonb)) > 0,
    'floorplan_path', s.floorplan_path,
    'guests', coalesce((
      select jsonb_agg(jsonb_build_object('name', l.name, 'seat', l.seat) order by lower(l.name), l.name)
      from (
        select
          trim(g ->> 'name') as name,
          trim(both ', ' from concat_ws(', ', nullif(trim(g ->> 'table'), ''), nullif(trim(g ->> 'seat'), ''))) as seat
        from jsonb_array_elements(coalesce(s.guests, '[]'::jsonb)) g
        where coalesce(trim(g ->> 'name'), '') <> ''
        limit 2000
      ) l
    ), '[]'::jsonb)
  )
  from (select 1) one
  left join public.event_seating s on s.celebration_id = p_celebration_id;
$$;

revoke all on function private.seating_guest_list(uuid) from public;

-- From the join screen, before the guest has a token.
create or replace function public.list_event_seating_by_code(p_event_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_celebration_id uuid;
begin
  select id into v_celebration_id from public.celebrations
  where lower(event_code) = lower(trim(p_event_code))
    and deleted_at is null and status <> 'draft';
  if not found then raise exception 'event not found or unavailable' using errcode = '42501'; end if;

  return private.seating_guest_list(v_celebration_id);
end; $$;

revoke all on function public.list_event_seating_by_code(text) from public;
grant execute on function public.list_event_seating_by_code(text) to anon, authenticated;

-- From inside the event, as a guest who has joined.
create or replace function public.list_guest_seating(p_event_code text, p_guest_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_celebration_id uuid;
  v_session_id uuid;
begin
  select id into v_celebration_id from public.celebrations
  where lower(event_code) = lower(trim(p_event_code))
    and deleted_at is null and status <> 'draft';
  if not found then raise exception 'event not found or unavailable' using errcode = '42501'; end if;

  select id into v_session_id from public.event_sessions
  where celebration_id = v_celebration_id and deleted_at is null
  order by sequence_number asc limit 1;
  if not found then raise exception 'event session not found' using errcode = '42501'; end if;

  perform 1 from public.guest_sessions gs
  where gs.event_session_id = v_session_id
    and gs.anonymous_token_hash = private.digest_token(p_guest_token);
  if not found then raise exception 'invalid guest session' using errcode = '42501'; end if;

  return private.seating_guest_list(v_celebration_id);
end; $$;

revoke all on function public.list_guest_seating(text, text) from public;
grant execute on function public.list_guest_seating(text, text) to anon, authenticated;
