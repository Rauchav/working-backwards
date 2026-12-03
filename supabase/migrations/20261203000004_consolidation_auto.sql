-- 'auto' = proposed by the deterministic consolidation (no AI); 'claude' = proposed by the agent; 'human' = written by a person.
alter table public.consolidation_rows drop constraint consolidation_rows_source_check;
alter table public.consolidation_rows add constraint consolidation_rows_source_check check (source in ('claude', 'human', 'auto'));
alter table public.consolidated_docs drop constraint consolidated_docs_source_check;
alter table public.consolidated_docs add constraint consolidated_docs_source_check check (source in ('claude', 'human', 'auto'));
alter table public.tasks drop constraint tasks_source_check;
alter table public.tasks add constraint tasks_source_check check (source in ('claude', 'human', 'auto'));
alter table public.tasks add column question_id uuid references public.content_questions(id) on delete set null;

-- Answer counts per tag per participant, without revealing content: only after the matrix is readable.
create function public.phase_tag_counts(v uuid, p int, r int)
returns table (user_id uuid, tag text, n int)
language sql stable security definer set search_path = public as $$
  select a.user_id, a.tag, count(*)::int from answers a
  where a.venture_id = v and a.phase_number = p and a.round = r and public.can_read_phase(v, p, r)
  group by a.user_id, a.tag
$$;
