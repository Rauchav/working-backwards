-- A phase may consist only of blocks (no questions). "Submitted" = submitted answers OR submitted block responses.
create or replace function public.has_submitted(v uuid, p int, r int, u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (auth.uid() is null or public.is_member(v)) and (
    exists (select 1 from answers where venture_id = v and phase_number = p and round = r and user_id = u and submitted_at is not null)
    or exists (select 1 from block_responses where venture_id = v and phase_number = p and round = r and user_id = u and submitted_at is not null))
$$;
-- members (checked above) and the server only; never anonymous visitors
revoke execute on function public.has_submitted(uuid, int, int, uuid) from public, anon;

create or replace function public.phase_progress(v uuid, p int)
returns table (user_id uuid, full_name text, role text, answered int, submitted boolean)
language sql stable security definer set search_path = public as $$
  select m.user_id, m.full_name, m.role,
    (select count(*)::int from answers a join venture_phases vp on vp.venture_id = a.venture_id and vp.phase_number = a.phase_number
      where a.venture_id = v and a.phase_number = p and a.user_id = m.user_id and a.round = vp.round and btrim(a.body) <> ''),
    public.has_submitted(v, p, (select round from venture_phases where venture_id = v and phase_number = p), m.user_id)
  from venture_members m
  where m.venture_id = v and m.status = 'active' and m.committed_at is not null and public.is_member(v)
$$;

create or replace function public.start_consolidation(v uuid, p int) returns void
language plpgsql security definer set search_path = public as $$
declare ph venture_phases; pending int;
begin
  if not public.is_consolidator(v) then raise exception 'forbidden'; end if;
  select * into ph from venture_phases where venture_id = v and phase_number = p;
  if ph.status <> 'open' then raise exception 'phase_not_open'; end if;
  select count(*) into pending from public.participants(v) u where not public.has_submitted(v, p, ph.round, u);
  if pending > 0 and (ph.due_at is null or public.venture_now(v) < ph.due_at) then
    raise exception 'not_all_submitted';
  end if;
  update venture_phases set status = 'consolidating' where id = ph.id;
  perform audit(v, 'phase.consolidate', jsonb_build_object('phase', p, 'round', ph.round, 'missing', pending));
end $$;

-- submit with no questions must still mark something: require at least one block response when the phase has no questions
create or replace function public.submit_phase(v uuid, p int) returns void
language plpgsql security definer set search_path = public as $$
declare ph venture_phases; missing int; nq int; marked int := 0; n int;
begin
  select * into ph from venture_phases where venture_id = v and phase_number = p;
  if ph.status is distinct from 'open' or not public.is_member(v) then raise exception 'phase_not_open'; end if;
  select count(*) into missing from content_questions q
   where q.version_id = (select content_version_id from ventures where id = v) and q.phase_number = p
     and (ph.round_question_ids is null or q.id = any (ph.round_question_ids))
     and not exists (select 1 from answers a where a.question_id = q.id and a.user_id = auth.uid()
                     and a.round = ph.round and btrim(a.body) <> '' and a.tag is not null);
  if missing > 0 then raise exception 'incomplete_answers: %', missing; end if;
  update answers set submitted_at = now()
   where venture_id = v and phase_number = p and round = ph.round and user_id = auth.uid() and submitted_at is null;
  get diagnostics n = row_count; marked := marked + n;
  update block_responses set submitted_at = now()
   where venture_id = v and phase_number = p and round = ph.round and user_id = auth.uid() and submitted_at is null;
  get diagnostics n = row_count; marked := marked + n;
  if marked = 0 and not public.has_submitted(v, p, ph.round, auth.uid()) then raise exception 'incomplete_answers: 0'; end if;
end $$;
