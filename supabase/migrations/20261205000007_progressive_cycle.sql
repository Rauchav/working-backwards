-- Progressive cycle: tasks with done criteria and result, disputed classifications, schedule defined phase by phase,
-- validation rounds with their own meeting, resumable AI runs of more than one kind (consolidation, final report).

-- 1. Methods: closed list grows with "consulta a proveedor o cliente" (keys must match METHODS in src/method/blueprint.ts).
alter table public.answers drop constraint answers_methods_check;
alter table public.answers add constraint answers_methods_check check (methods <@ array['encuesta','entrevista','focus_group','research_ia','investigacion','experimento','experto','datos_propios','proveedor_cliente']::text[]);
alter table public.tasks drop constraint tasks_methods_check;
alter table public.tasks add constraint tasks_methods_check check (methods <@ array['encuesta','entrevista','focus_group','research_ia','investigacion','experimento','experto','datos_propios','proveedor_cliente']::text[]);

-- 2. Tasks: what closes the doubt, and what was found.
alter table public.tasks add column if not exists done_criteria text;
alter table public.tasks add column if not exists methods text[] not null default '{}';
alter table public.tasks add column if not exists result_summary text;

-- 3. Questions where some said [D] and others [C]/[H]/[P]: the team decides in the meeting if it stays a decision or becomes data.
alter table public.consolidation_rows add column tag_dispute boolean not null default false;
alter table public.consolidation_rows add column dispute_resolution text check (dispute_resolution in ('decision', 'dato'));

-- 4. AI runs of several kinds.
alter table public.ai_runs add column kind text not null default 'consolidation' check (kind in ('consolidation', 'final_report'));

-- 5. A phase opens only with its own deadline and meeting (later phases stay empty until defined).
create or replace function public.open_phase(v uuid, p int) returns void
language plpgsql security definer set search_path = public as $$
declare ve ventures;
begin
  if not public.is_consolidator(v) then raise exception 'forbidden'; end if;
  select * into ve from ventures where id = v;
  if (select count(*) from public.participants(v)) < ve.min_committed then raise exception 'not_enough_committed'; end if;
  if p > 0 and not exists (select 1 from venture_phases where venture_id = v and phase_number = p - 1 and status = 'closed') then
    raise exception 'previous_phase_not_closed';
  end if;
  if exists (select 1 from venture_phases where venture_id = v and phase_number = p and (due_at is null or meeting_at is null)) then
    raise exception 'schedule_required';
  end if;
  update venture_phases set status = 'open', opens_at = coalesce(opens_at, now()) where venture_id = v and phase_number = p and status = 'locked';
  if not found then raise exception 'phase_not_locked'; end if;
  perform audit(v, 'phase.open', jsonb_build_object('phase', p));
end $$;

-- 6. Closing a phase opens the next one: its deadline and meeting must be defined first.
create or replace function public.close_phase(v uuid, p int, force_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare forced boolean := coalesce(btrim(force_reason), '') <> '';
begin
  if not public.is_consolidator(v) then raise exception 'forbidden'; end if;
  if not exists (select 1 from venture_phases where venture_id = v and phase_number = p and status = 'published') then
    raise exception 'phase_not_published';
  end if;
  if not forced and not public.gate_is_unanimous(v, p) then raise exception 'gate_not_unanimous'; end if;
  if p < 5 and exists (select 1 from venture_phases where venture_id = v and phase_number = p + 1 and (due_at is null or meeting_at is null)) then
    raise exception 'schedule_required';
  end if;
  update venture_phases set status = 'closed', closed_at = now(), forced_close = forced, close_reason = force_reason
   where venture_id = v and phase_number = p;
  update venture_phases set status = 'open', opens_at = now() where venture_id = v and phase_number = p + 1 and status = 'locked';
  perform audit(v, 'phase.close', jsonb_build_object('phase', p, 'forced', forced, 'reason', force_reason));
end $$;

-- 7. Validation round: short round with only the pending questions and its own validation meeting.
drop function public.new_round(uuid, int, uuid[], timestamptz);
create function public.new_round(v uuid, p int, question_ids uuid[], due timestamptz, meeting timestamptz) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_consolidator(v) then raise exception 'forbidden'; end if;
  if coalesce(array_length(question_ids, 1), 0) = 0 then raise exception 'no_questions'; end if;
  if due is null or meeting is null or meeting <= due then raise exception 'meeting_before_due'; end if;
  update venture_phases set status = 'open', round = round + 1, round_question_ids = question_ids,
    due_at = due, meeting_at = meeting
   where venture_id = v and phase_number = p and status = 'published';
  if not found then raise exception 'phase_not_published'; end if;
  perform audit(v, 'phase.new_round', jsonb_build_object('phase', p, 'questions', question_ids, 'meeting', meeting));
end $$;
