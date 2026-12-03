-- Content publishing/versioning, idea settings, matrix stars, final decision.

create function public.new_join_code() returns text language sql volatile as $$
  select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
$$;

-- Publish a draft content version: freezes it, makes it current and (first time) opens the idea for joining.
create function public.publish_content_version(ver uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare cv venture_content_versions;
begin
  select * into cv from venture_content_versions where id = ver;
  if cv.id is null or not public.is_owner(cv.venture_id) then raise exception 'forbidden'; end if;
  if cv.status <> 'draft' then raise exception 'not_draft'; end if;
  if cv.version > 1 and coalesce(btrim(coalesce(p_reason, cv.reason)), '') = '' then raise exception 'reason_required'; end if;
  if not exists (select 1 from content_questions where version_id = ver) then raise exception 'no_questions'; end if;

  update venture_content_versions set status = 'superseded' where venture_id = cv.venture_id and status = 'published';
  update venture_content_versions set status = 'published', published_at = now(), reason = coalesce(p_reason, cv.reason) where id = ver;
  update ventures set content_version_id = ver,
    status = case when status = 'draft' then 'published' else status end,
    join_code = coalesce(join_code, public.new_join_code())
  where id = cv.venture_id;
  insert into venture_phases (venture_id, phase_number)
    select cv.venture_id, n from generate_series(0, 5) n
  on conflict (venture_id, phase_number) do nothing;
  perform audit(cv.venture_id, 'content.publish', jsonb_build_object('version', cv.version, 'reason', coalesce(p_reason, cv.reason)));
end $$;

-- Start a new draft version (copy of the current one). A reason is mandatory.
create function public.new_content_version(v uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare cur uuid; nv uuid; n int;
begin
  if not public.is_owner(v) then raise exception 'forbidden'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'reason_required'; end if;
  if exists (select 1 from venture_content_versions where venture_id = v and status = 'draft') then raise exception 'draft_exists'; end if;
  select content_version_id into cur from ventures where id = v;
  select coalesce(max(version), 0) + 1 into n from venture_content_versions where venture_id = v;
  insert into venture_content_versions (venture_id, version, reason, created_by) values (v, n, p_reason, auth.uid()) returning id into nv;
  insert into content_phases (version_id, venture_id, phase_number, title, objective, sections)
    select nv, venture_id, phase_number, title, objective, sections from content_phases where version_id = cur;
  insert into content_questions (version_id, venture_id, phase_number, section, position, code, prompt, why, good_example, bad_example)
    select nv, venture_id, phase_number, section, position, code, prompt, why, good_example, bad_example from content_questions where version_id = cur;
  insert into content_gate_items (version_id, venture_id, phase_number, position, text)
    select nv, venture_id, phase_number, position, text from content_gate_items where version_id = cur;
  insert into content_blocks (version_id, venture_id, phase_number, position, block_type, title, instructions, config)
    select nv, venture_id, phase_number, position, block_type, title, instructions, config from content_blocks where version_id = cur;
  insert into content_glossary (version_id, venture_id, term, definition)
    select nv, venture_id, term, definition from content_glossary where version_id = cur;
  return nv;
end $$;

create function public.rotate_join_code(v uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text := public.new_join_code();
begin
  if not (public.is_owner(v) or public.is_consolidator(v)) then raise exception 'forbidden'; end if;
  update ventures set join_code = c where id = v;
  perform audit(v, 'venture.rotate_code');
  return c;
end $$;

create function public.set_venture_settings(v uuid, video text, min_part int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_owner(v) or public.is_consolidator(v)) then raise exception 'forbidden'; end if;
  update ventures set video_link = nullif(btrim(video), ''), min_committed = greatest(1, min_part) where id = v;
end $$;

-- ⭐ the 2–3 points each person wants to discuss in the meeting
create table public.matrix_stars (
  venture_id uuid not null references public.ventures(id) on delete cascade,
  phase_number int not null,
  round int not null,
  question_id uuid not null references public.content_questions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (question_id, user_id, round)
);
alter table public.matrix_stars enable row level security;
create policy stars_select on public.matrix_stars for select using (public.can_read_phase(venture_id, phase_number, round));
create policy stars_insert on public.matrix_stars for insert
  with check (user_id = auth.uid() and public.can_read_phase(venture_id, phase_number, round));
create policy stars_delete on public.matrix_stars for delete using (user_id = auth.uid());

-- Final decision (phase 5). Claude never calls this: only the Consolidator records what the group decided.
create function public.record_decision(v uuid, d text, plan jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_consolidator(v) then raise exception 'forbidden'; end if;
  if d not in ('GO', 'AJUSTAR', 'NO-GO') then raise exception 'invalid_decision'; end if;
  if not exists (select 1 from venture_phases where venture_id = v and phase_number = 5 and status = 'published') then
    raise exception 'phase_not_published';
  end if;
  insert into consolidated_docs (venture_id, phase_number, round, kind, data, source, confirmed_by, confirmed_at)
    select v, 5, round, 'decision', jsonb_build_object('decision', d, 'plan', plan), 'human', auth.uid(), now()
    from venture_phases where venture_id = v and phase_number = 5
  on conflict (venture_id, phase_number, round, kind)
    do update set data = excluded.data, confirmed_by = excluded.confirmed_by, confirmed_at = now(), updated_at = now();
  update ventures set decision = d, status = 'decided' where id = v;
  update venture_phases set status = 'closed', closed_at = now() where venture_id = v and phase_number = 5;
  perform audit(v, 'venture.decision', jsonb_build_object('decision', d));
end $$;

-- Owner-visible join-request counts for the ideas portal
create function public.venture_summary(v uuid)
returns table (active int, pending int, committed int, current_phase int, current_status text)
language sql stable security definer set search_path = public as $$
  select
    (select count(*)::int from venture_members where venture_id = v and status = 'active'),
    (select count(*)::int from venture_members where venture_id = v and status = 'pending'),
    (select count(*)::int from venture_members where venture_id = v and status = 'active' and committed_at is not null),
    (select phase_number from venture_phases where venture_id = v and status <> 'closed' order by phase_number limit 1),
    (select status from venture_phases where venture_id = v and status <> 'closed' order by phase_number limit 1)
  where public.is_owner(v) or public.has_membership(v)
$$;
