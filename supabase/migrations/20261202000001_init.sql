-- Working Backwards — base schema + RLS.
-- Everything is scoped by venture_id. Privileged state changes go through
-- SECURITY DEFINER functions that check the caller's role.

-- ───────────────────────── profiles ─────────────────────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  whatsapp text,
  city text,
  timezone text,
  created_at timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────────────────── ventures ─────────────────────────
create table public.ventures (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  brief jsonb not null default '{}',
  theme jsonb not null default '{}',
  status text not null default 'draft' check (status in ('draft', 'published', 'decided', 'archived')),
  is_test boolean not null default false,
  ai_mock boolean not null default false,
  time_offset_hours int not null default 0,         -- "accelerate time" for test ideas
  join_code text unique,
  video_link text,
  min_committed int not null default 3 check (min_committed >= 1),
  decision text check (decision in ('GO', 'AJUSTAR', 'NO-GO')),
  content_version_id uuid,                          -- FK added below
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.venture_members (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text check (role in ('consolidator', 'facilitator', 'partner')),
  status text not null default 'pending' check (status in ('pending', 'active', 'rejected')),
  full_name text,
  email text,
  whatsapp text,
  city text,
  timezone text,
  onboarding_step int not null default 1,
  quiz_passed_at timestamptz,
  calendar_accepted_at timestamptz,
  calendar_change_request text,
  role_change_request text,
  committed_at timestamptz,
  commitment_name text,
  created_at timestamptz not null default now(),
  unique (venture_id, user_id)
);
-- one Consolidator and one Facilitator per idea
create unique index venture_members_single_role on public.venture_members (venture_id, role)
  where role in ('consolidator', 'facilitator') and status <> 'rejected';

-- ───────────────────────── helpers ─────────────────────────
create function public.my_role(v uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from venture_members where venture_id = v and user_id = auth.uid() and status = 'active'
$$;

create function public.is_member(v uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from venture_members where venture_id = v and user_id = auth.uid() and status = 'active')
$$;

-- pending members may see the idea name and calendar (onboarding), nothing else
create function public.has_membership(v uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from venture_members where venture_id = v and user_id = auth.uid() and status <> 'rejected')
$$;

create function public.is_owner(v uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from ventures where id = v and created_by = auth.uid())
$$;

create function public.is_consolidator(v uuid) returns boolean
language sql stable as $$ select coalesce(public.my_role(v) = 'consolidator', false) $$;

create function public.venture_now(v uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select now() + make_interval(hours => coalesce((select time_offset_hours from ventures where id = v), 0))
$$;

-- ───────────────────────── content (versioned per idea) ─────────────────────────
create table public.venture_content_versions (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures(id) on delete cascade,
  version int not null,
  status text not null default 'draft' check (status in ('draft', 'published', 'superseded')),
  reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  unique (venture_id, version)
);
alter table public.ventures add constraint ventures_content_version_fk
  foreign key (content_version_id) references public.venture_content_versions(id) on delete set null;

create table public.content_phases (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.venture_content_versions(id) on delete cascade,
  venture_id uuid not null references public.ventures(id) on delete cascade,
  phase_number int not null check (phase_number between 0 and 5),
  title text not null,
  objective text not null default '',
  sections jsonb not null default '[]',
  unique (version_id, phase_number)
);

create table public.content_questions (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.venture_content_versions(id) on delete cascade,
  venture_id uuid not null references public.ventures(id) on delete cascade,
  phase_number int not null check (phase_number between 0 and 5),
  section text not null default '',
  position int not null default 0,
  code text,
  prompt text not null,
  why text not null default '',
  good_example text not null default '',
  bad_example text not null default ''
);
create index on public.content_questions (version_id, phase_number, position);

create table public.content_gate_items (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.venture_content_versions(id) on delete cascade,
  venture_id uuid not null references public.ventures(id) on delete cascade,
  phase_number int not null check (phase_number between 0 and 5),
  position int not null default 0,
  text text not null
);

create table public.content_blocks (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.venture_content_versions(id) on delete cascade,
  venture_id uuid not null references public.ventures(id) on delete cascade,
  phase_number int not null check (phase_number between 0 and 5),
  position int not null default 0,
  block_type text not null,
  title text not null,
  instructions text not null default '',
  config jsonb not null default '{}'
);

create table public.content_glossary (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.venture_content_versions(id) on delete cascade,
  venture_id uuid not null references public.ventures(id) on delete cascade,
  term text not null,
  definition text not null
);

create function public.version_is_draft(ver uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from venture_content_versions where id = ver and status = 'draft')
$$;

-- ───────────────────────── phases ─────────────────────────
create table public.venture_phases (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures(id) on delete cascade,
  phase_number int not null check (phase_number between 0 and 5),
  status text not null default 'locked'
    check (status in ('locked', 'open', 'consolidating', 'published', 'closed')),
  round int not null default 1,
  published_round int not null default 0,
  round_question_ids uuid[],                       -- null = all questions (round 1)
  opens_at timestamptz,
  due_at timestamptz,
  meeting_at timestamptz,
  matrix_published_at timestamptz,
  closed_at timestamptz,
  close_reason text,
  forced_close boolean not null default false,
  unique (venture_id, phase_number),
  constraint delivery_48h_before_meeting
    check (meeting_at is null or due_at is null or meeting_at - due_at >= interval '48 hours')
);

create function public.phase_is_open(v uuid, p int, r int) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from venture_phases where venture_id = v and phase_number = p and status = 'open' and round = r)
$$;

-- Blind answers: nobody reads another person's answers until the matrix of that round is published.
-- Exception: the Consolidator, once consolidation has started (deadline passed or everyone submitted),
-- so they can review Claude's proposal before publishing.
create function public.can_read_phase(v uuid, p int, r int) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from venture_phases vp
    where vp.venture_id = v and vp.phase_number = p and (
      (vp.published_round >= r and public.is_member(v))
      or (vp.status = 'consolidating' and vp.round = r and public.is_consolidator(v))
    )
  )
$$;

-- ───────────────────────── answers ─────────────────────────
create table public.answers (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures(id) on delete cascade,
  phase_number int not null,
  round int not null default 1,
  question_id uuid not null references public.content_questions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null default '',
  tag text check (tag in ('C', 'H', 'D', 'P')),
  evidence text not null default '',
  pending_data text not null default '',
  submitted_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (question_id, user_id, round)
);
create index on public.answers (venture_id, phase_number, round);

create table public.answers_history (
  id bigint generated always as identity primary key,
  answer_id uuid not null references public.answers(id) on delete cascade,
  venture_id uuid not null references public.ventures(id) on delete cascade,
  user_id uuid not null,
  snapshot jsonb not null,
  changed_at timestamptz not null default now()
);

create function public.answers_keep_history() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if row(old.body, old.tag, old.evidence, old.pending_data) is distinct from
     row(new.body, new.tag, new.evidence, new.pending_data) then
    insert into answers_history (answer_id, venture_id, user_id, snapshot)
    values (old.id, old.venture_id, old.user_id, to_jsonb(old));
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger answers_history_trg before update on public.answers
  for each row execute function public.answers_keep_history();

create table public.block_responses (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures(id) on delete cascade,
  phase_number int not null,
  round int not null default 1,
  block_id uuid not null references public.content_blocks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  data jsonb not null default '{}',
  submitted_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (block_id, user_id, round)
);

-- ───────────────────────── consolidation ─────────────────────────
create table public.consolidation_rows (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures(id) on delete cascade,
  phase_number int not null,
  round int not null,
  question_id uuid not null references public.content_questions(id) on delete cascade,
  status text not null check (status in ('coinciden', 'difieren', 'nadie_sabe', 'incompleto')),
  person_summaries jsonb not null default '[]',
  quality_alerts jsonb not null default '[]',
  suggested_tags jsonb not null default '[]',
  difference_kind text check (difference_kind in ('dato', 'decision')),
  candidate_agreement text,
  agreement text,
  source text not null default 'claude' check (source in ('claude', 'human')),
  confirmed_by uuid references auth.users(id) on delete set null,
  confirmed_at timestamptz,
  unique (question_id, round)
);

create table public.consolidated_docs (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures(id) on delete cascade,
  phase_number int not null,
  round int not null,
  kind text not null,   -- agenda, review_checklist, coherence, gate_readiness, minutes, press_release, decision…
  data jsonb not null default '{}',
  source text not null default 'claude' check (source in ('claude', 'human')),
  confirmed_by uuid references auth.users(id) on delete set null,
  confirmed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (venture_id, phase_number, round, kind)
);

create table public.gate_votes (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures(id) on delete cascade,
  phase_number int not null,
  round int not null,
  gate_item_id uuid not null references public.content_gate_items(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  accepted boolean not null,
  comment text not null default '',
  updated_at timestamptz not null default now(),
  unique (gate_item_id, user_id, round)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures(id) on delete cascade,
  phase_number int,
  title text not null,
  detail text not null default '',
  assignee_member_id uuid references public.venture_members(id) on delete set null,
  assignee_text text,                               -- free-text owner (e.g. "abogado externo")
  due_date date,
  status text not null default 'todo' check (status in ('todo', 'doing', 'done', 'verified')),
  evidence_url text,
  evidence_path text,
  source text not null default 'human' check (source in ('claude', 'human')),
  confirmed_by uuid references auth.users(id) on delete set null,
  verified_by uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ───────────────────────── AI, notifications, audit ─────────────────────────
create table public.ai_runs (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures(id) on delete cascade,
  phase_number int not null,
  round int not null,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'error', 'cancelled')),
  step int not null default 0,
  steps jsonb not null default '[]',
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_usd numeric(10, 4) not null default 0,
  mock boolean not null default false,
  error text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.builder_runs (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid not null references public.ventures(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'error')),
  step int not null default 0,
  output jsonb not null default '{}',
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_usd numeric(10, 4) not null default 0,
  mock boolean not null default false,
  error text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  venture_id uuid references public.ventures(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  to_email text not null,
  kind text not null,
  subject text not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'simulated', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  venture_id uuid references public.ventures(id) on delete cascade,
  actor_id uuid,
  action text not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create function public.audit(v uuid, act text, det jsonb default '{}') returns void
language sql security definer set search_path = public as $$
  insert into audit_log (venture_id, actor_id, action, detail) values (v, auth.uid(), act, det)
$$;

-- ───────────────────────── RLS ─────────────────────────
alter table public.profiles enable row level security;
alter table public.ventures enable row level security;
alter table public.venture_members enable row level security;
alter table public.venture_content_versions enable row level security;
alter table public.content_phases enable row level security;
alter table public.content_questions enable row level security;
alter table public.content_gate_items enable row level security;
alter table public.content_blocks enable row level security;
alter table public.content_glossary enable row level security;
alter table public.venture_phases enable row level security;
alter table public.answers enable row level security;
alter table public.answers_history enable row level security;
alter table public.block_responses enable row level security;
alter table public.consolidation_rows enable row level security;
alter table public.consolidated_docs enable row level security;
alter table public.gate_votes enable row level security;
alter table public.tasks enable row level security;
alter table public.ai_runs enable row level security;
alter table public.builder_runs enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_log enable row level security;

-- profiles: self, plus people you share an idea with
create policy profiles_select on public.profiles for select using (
  id = auth.uid() or exists (
    select 1 from venture_members a join venture_members b on a.venture_id = b.venture_id
    where a.user_id = auth.uid() and a.status = 'active' and b.user_id = profiles.id
  )
);
create policy profiles_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- ventures: created only by server (service role, owner check against OWNER_EMAILS)
create policy ventures_select on public.ventures for select
  using (created_by = auth.uid() or public.has_membership(id));
create policy ventures_update on public.ventures for update
  using (created_by = auth.uid()) with check (created_by = auth.uid());

-- members: rows are created/approved/role-changed only via functions below
create policy members_select on public.venture_members for select
  using (user_id = auth.uid() or public.is_member(venture_id) or public.is_owner(venture_id));
create policy members_update_self on public.venture_members for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke insert, update, delete on public.venture_members from anon, authenticated;
grant update (full_name, email, whatsapp, city, timezone, onboarding_step, quiz_passed_at,
  calendar_accepted_at, calendar_change_request, role_change_request, committed_at, commitment_name)
  on public.venture_members to authenticated;

-- content: members read; owner edits only while the version is a draft
create policy versions_select on public.venture_content_versions for select
  using (public.is_member(venture_id) or public.is_owner(venture_id));
create policy versions_write on public.venture_content_versions for all
  using (public.is_owner(venture_id) and status = 'draft')
  with check (public.is_owner(venture_id) and status = 'draft');

create policy content_phases_select on public.content_phases for select
  using (public.is_member(venture_id) or public.is_owner(venture_id));
create policy content_phases_write on public.content_phases for all
  using (public.is_owner(venture_id) and public.version_is_draft(version_id))
  with check (public.is_owner(venture_id) and public.version_is_draft(version_id));
create policy content_questions_select on public.content_questions for select
  using (public.is_member(venture_id) or public.is_owner(venture_id));
create policy content_questions_write on public.content_questions for all
  using (public.is_owner(venture_id) and public.version_is_draft(version_id))
  with check (public.is_owner(venture_id) and public.version_is_draft(version_id));
create policy content_gate_select on public.content_gate_items for select
  using (public.is_member(venture_id) or public.is_owner(venture_id));
create policy content_gate_write on public.content_gate_items for all
  using (public.is_owner(venture_id) and public.version_is_draft(version_id))
  with check (public.is_owner(venture_id) and public.version_is_draft(version_id));
create policy content_blocks_select on public.content_blocks for select
  using (public.is_member(venture_id) or public.is_owner(venture_id));
create policy content_blocks_write on public.content_blocks for all
  using (public.is_owner(venture_id) and public.version_is_draft(version_id))
  with check (public.is_owner(venture_id) and public.version_is_draft(version_id));
create policy content_glossary_select on public.content_glossary for select
  using (public.is_member(venture_id) or public.is_owner(venture_id));
create policy content_glossary_write on public.content_glossary for all
  using (public.is_owner(venture_id) and public.version_is_draft(version_id))
  with check (public.is_owner(venture_id) and public.version_is_draft(version_id));

-- phases: visible to anyone in the idea (pending too, for the calendar); changed only via functions
create policy phases_select on public.venture_phases for select
  using (public.has_membership(venture_id) or public.is_owner(venture_id));

-- answers & block responses: blind until published
create policy answers_select on public.answers for select
  using (user_id = auth.uid() or public.can_read_phase(venture_id, phase_number, round));
create policy answers_insert on public.answers for insert with check (
  user_id = auth.uid() and submitted_at is null and public.is_member(venture_id)
  and public.phase_is_open(venture_id, phase_number, round)
  and exists (select 1 from content_questions q where q.id = question_id
              and q.venture_id = answers.venture_id and q.phase_number = answers.phase_number)
);
create policy answers_update on public.answers for update
  using (user_id = auth.uid() and submitted_at is null and public.phase_is_open(venture_id, phase_number, round))
  with check (user_id = auth.uid() and submitted_at is null and public.phase_is_open(venture_id, phase_number, round));

create policy answers_history_select on public.answers_history for select using (user_id = auth.uid());

create policy blocks_select on public.block_responses for select
  using (user_id = auth.uid() or public.can_read_phase(venture_id, phase_number, round));
create policy blocks_insert on public.block_responses for insert with check (
  user_id = auth.uid() and submitted_at is null and public.is_member(venture_id)
  and public.phase_is_open(venture_id, phase_number, round)
  and exists (select 1 from content_blocks b where b.id = block_id
              and b.venture_id = block_responses.venture_id and b.phase_number = block_responses.phase_number)
);
create policy blocks_update on public.block_responses for update
  using (user_id = auth.uid() and submitted_at is null and public.phase_is_open(venture_id, phase_number, round))
  with check (user_id = auth.uid() and submitted_at is null and public.phase_is_open(venture_id, phase_number, round));

-- consolidation: same visibility as answers; Consolidator edits, Facilitator edits during meeting
create function public.can_edit_consolidation(v uuid, p int) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from venture_phases vp where vp.venture_id = v and vp.phase_number = p and (
      (public.is_consolidator(v) and vp.status in ('consolidating', 'published'))
      or (public.my_role(v) = 'facilitator' and vp.status = 'published')
    )
  )
$$;
create policy crows_select on public.consolidation_rows for select
  using (public.can_read_phase(venture_id, phase_number, round));
create policy crows_write on public.consolidation_rows for all
  using (public.can_edit_consolidation(venture_id, phase_number))
  with check (public.can_edit_consolidation(venture_id, phase_number));
create policy cdocs_select on public.consolidated_docs for select
  using (public.can_read_phase(venture_id, phase_number, round));
create policy cdocs_write on public.consolidated_docs for all
  using (public.can_edit_consolidation(venture_id, phase_number))
  with check (public.can_edit_consolidation(venture_id, phase_number));

-- gate votes: visible to all members; each votes for themselves while the matrix is published
create policy votes_select on public.gate_votes for select using (public.is_member(venture_id));
create policy votes_insert on public.gate_votes for insert with check (
  user_id = auth.uid() and public.is_member(venture_id) and exists (
    select 1 from venture_phases vp where vp.venture_id = gate_votes.venture_id
      and vp.phase_number = gate_votes.phase_number and vp.status = 'published' and vp.round = gate_votes.round)
);
create policy votes_update on public.gate_votes for update
  using (user_id = auth.uid() and exists (
    select 1 from venture_phases vp where vp.venture_id = gate_votes.venture_id
      and vp.phase_number = gate_votes.phase_number and vp.status = 'published' and vp.round = gate_votes.round))
  with check (user_id = auth.uid());

-- tasks
create policy tasks_select on public.tasks for select using (public.is_member(venture_id));
create policy tasks_insert on public.tasks for insert
  with check (public.my_role(venture_id) in ('consolidator', 'facilitator'));
create policy tasks_update on public.tasks for update using (
  public.my_role(venture_id) in ('consolidator', 'facilitator')
  or exists (select 1 from venture_members m where m.id = assignee_member_id and m.user_id = auth.uid())
);
create policy tasks_delete on public.tasks for delete using (public.is_consolidator(venture_id));

-- AI runs / notifications / audit: written by server (service role) or functions
create policy ai_runs_select on public.ai_runs for select
  using (public.is_consolidator(venture_id) or public.is_owner(venture_id));
create policy builder_runs_select on public.builder_runs for select using (public.is_owner(venture_id));
create policy notifications_select on public.notifications for select
  using (user_id = auth.uid() or public.is_consolidator(venture_id) or public.is_owner(venture_id));
create policy audit_select on public.audit_log for select
  using (public.is_consolidator(venture_id) or public.is_owner(venture_id));

-- ───────────────────────── functions (RPC) ─────────────────────────

-- Who must submit / vote: active members who signed the commitment.
create function public.participants(v uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select user_id from venture_members where venture_id = v and status = 'active' and committed_at is not null
$$;

create function public.join_venture(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v ventures; p profiles;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into v from ventures where join_code = code and status = 'published';
  if v.id is null then raise exception 'invalid_code'; end if;
  select * into p from profiles where id = auth.uid();
  insert into venture_members (venture_id, user_id, email, full_name, status)
  values (v.id, auth.uid(), p.email, p.full_name,
          case when v.created_by = auth.uid() then 'active' else 'pending' end)
  on conflict (venture_id, user_id) do nothing;
  perform audit(v.id, 'member.join_request');
  return v.id;
end $$;

create function public.occupied_roles(v uuid) returns table (role text, full_name text)
language sql stable security definer set search_path = public as $$
  select role, full_name from venture_members
  where venture_id = v and role in ('consolidator', 'facilitator') and status <> 'rejected'
    and public.has_membership(v)
$$;

create function public.choose_role(v uuid, r text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if r not in ('consolidator', 'facilitator', 'partner') then raise exception 'invalid_role'; end if;
  if exists (select 1 from venture_members where venture_id = v and role = r and r <> 'partner'
             and status <> 'rejected' and user_id <> auth.uid()) then
    raise exception 'role_taken';
  end if;
  update venture_members set role = r where venture_id = v and user_id = auth.uid() and status <> 'rejected';
  if not found then raise exception 'not_member'; end if;
end $$;

create function public.approve_member(member uuid, approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare m venture_members;
begin
  select * into m from venture_members where id = member;
  if m.id is null or not (public.is_consolidator(m.venture_id) or public.is_owner(m.venture_id)) then
    raise exception 'forbidden';
  end if;
  update venture_members set status = case when approve then 'active' else 'rejected' end where id = member;
  perform audit(m.venture_id, case when approve then 'member.approve' else 'member.reject' end,
                jsonb_build_object('member', member));
end $$;

create function public.assign_role(member uuid, r text) returns void
language plpgsql security definer set search_path = public as $$
declare m venture_members;
begin
  select * into m from venture_members where id = member;
  if m.id is null or not (public.is_consolidator(m.venture_id) or public.is_owner(m.venture_id)) then
    raise exception 'forbidden';
  end if;
  if r in ('consolidator', 'facilitator') then  -- the current holder becomes partner
    update venture_members set role = 'partner' where venture_id = m.venture_id and role = r and id <> member;
  end if;
  update venture_members set role = r, role_change_request = null where id = member;
  perform audit(m.venture_id, 'member.assign_role', jsonb_build_object('member', member, 'role', r));
end $$;

create function public.set_phase_schedule(v uuid, p int, opens timestamptz, due timestamptz, meeting timestamptz)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_consolidator(v) then raise exception 'forbidden'; end if;
  update venture_phases set opens_at = opens, due_at = due, meeting_at = meeting
  where venture_id = v and phase_number = p and status <> 'closed';
end $$;

create function public.open_phase(v uuid, p int) returns void
language plpgsql security definer set search_path = public as $$
declare ve ventures;
begin
  if not public.is_consolidator(v) then raise exception 'forbidden'; end if;
  select * into ve from ventures where id = v;
  if (select count(*) from public.participants(v)) < ve.min_committed then raise exception 'not_enough_committed'; end if;
  if p > 0 and not exists (select 1 from venture_phases where venture_id = v and phase_number = p - 1 and status = 'closed') then
    raise exception 'previous_phase_not_closed';
  end if;
  update venture_phases set status = 'open' where venture_id = v and phase_number = p and status = 'locked';
  if not found then raise exception 'phase_not_locked'; end if;
  perform audit(v, 'phase.open', jsonb_build_object('phase', p));
end $$;

create function public.submit_phase(v uuid, p int) returns void
language plpgsql security definer set search_path = public as $$
declare ph venture_phases; missing int;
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
  update block_responses set submitted_at = now()
   where venture_id = v and phase_number = p and round = ph.round and user_id = auth.uid() and submitted_at is null;
end $$;

create function public.reopen_submission(v uuid, p int, who uuid, reason text) returns void
language plpgsql security definer set search_path = public as $$
declare ph venture_phases;
begin
  select * into ph from venture_phases where venture_id = v and phase_number = p;
  if not public.is_consolidator(v) or ph.status <> 'open' then raise exception 'forbidden'; end if;
  if coalesce(btrim(reason), '') = '' then raise exception 'reason_required'; end if;
  update answers set submitted_at = null where venture_id = v and phase_number = p and round = ph.round and user_id = who;
  update block_responses set submitted_at = null where venture_id = v and phase_number = p and round = ph.round and user_id = who;
  perform audit(v, 'submission.reopen', jsonb_build_object('phase', p, 'user', who, 'reason', reason));
end $$;

-- Progress without revealing content.
create function public.phase_progress(v uuid, p int)
returns table (user_id uuid, full_name text, role text, answered int, submitted boolean)
language sql stable security definer set search_path = public as $$
  select m.user_id, m.full_name, m.role,
    (select count(*)::int from answers a join venture_phases vp on vp.venture_id = a.venture_id and vp.phase_number = a.phase_number
      where a.venture_id = v and a.phase_number = p and a.user_id = m.user_id and a.round = vp.round and btrim(a.body) <> ''),
    exists (select 1 from answers a join venture_phases vp on vp.venture_id = a.venture_id and vp.phase_number = a.phase_number
      where a.venture_id = v and a.phase_number = p and a.user_id = m.user_id and a.round = vp.round and a.submitted_at is not null)
  from venture_members m
  where m.venture_id = v and m.status = 'active' and m.committed_at is not null and public.is_member(v)
$$;

create function public.start_consolidation(v uuid, p int) returns void
language plpgsql security definer set search_path = public as $$
declare ph venture_phases; pending int;
begin
  if not public.is_consolidator(v) then raise exception 'forbidden'; end if;
  select * into ph from venture_phases where venture_id = v and phase_number = p;
  if ph.status <> 'open' then raise exception 'phase_not_open'; end if;
  select count(*) into pending from public.participants(v) u
   where not exists (select 1 from answers a where a.venture_id = v and a.phase_number = p
                     and a.round = ph.round and a.user_id = u and a.submitted_at is not null);
  if pending > 0 and (ph.due_at is null or public.venture_now(v) < ph.due_at) then
    raise exception 'not_all_submitted';
  end if;
  update venture_phases set status = 'consolidating' where id = ph.id;
  perform audit(v, 'phase.consolidate', jsonb_build_object('phase', p, 'round', ph.round, 'missing', pending));
end $$;

create function public.publish_matrix(v uuid, p int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_consolidator(v) then raise exception 'forbidden'; end if;
  update venture_phases set status = 'published', published_round = round, matrix_published_at = now()
   where venture_id = v and phase_number = p and status = 'consolidating';
  if not found then raise exception 'phase_not_consolidating'; end if;
  perform audit(v, 'phase.publish_matrix', jsonb_build_object('phase', p));
end $$;

-- Gate passes when every participant accepted every gate item of the phase.
create function public.gate_is_unanimous(v uuid, p int) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from content_gate_items g cross join public.participants(v) u
    where g.version_id = (select content_version_id from ventures where id = v) and g.phase_number = p
      and not exists (
        select 1 from gate_votes gv join venture_phases vp on vp.venture_id = gv.venture_id and vp.phase_number = gv.phase_number
        where gv.gate_item_id = g.id and gv.user_id = u and gv.round = vp.round and gv.accepted)
  )
$$;

create function public.close_phase(v uuid, p int, force_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare forced boolean := coalesce(btrim(force_reason), '') <> '';
begin
  if not public.is_consolidator(v) then raise exception 'forbidden'; end if;
  if not exists (select 1 from venture_phases where venture_id = v and phase_number = p and status = 'published') then
    raise exception 'phase_not_published';
  end if;
  if not forced and not public.gate_is_unanimous(v, p) then raise exception 'gate_not_unanimous'; end if;
  update venture_phases set status = 'closed', closed_at = now(), forced_close = forced, close_reason = force_reason
   where venture_id = v and phase_number = p;
  update venture_phases set status = 'open' where venture_id = v and phase_number = p + 1 and status = 'locked';
  perform audit(v, 'phase.close', jsonb_build_object('phase', p, 'forced', forced, 'reason', force_reason));
end $$;

-- Short new round with only the pending questions.
create function public.new_round(v uuid, p int, question_ids uuid[], due timestamptz) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_consolidator(v) then raise exception 'forbidden'; end if;
  if coalesce(array_length(question_ids, 1), 0) = 0 then raise exception 'no_questions'; end if;
  update venture_phases set status = 'open', round = round + 1, round_question_ids = question_ids,
    due_at = due, meeting_at = null
   where venture_id = v and phase_number = p and status = 'published';
  if not found then raise exception 'phase_not_published'; end if;
  perform audit(v, 'phase.new_round', jsonb_build_object('phase', p, 'questions', question_ids));
end $$;

revoke execute on function public.audit(uuid, text, jsonb) from public, anon, authenticated;
