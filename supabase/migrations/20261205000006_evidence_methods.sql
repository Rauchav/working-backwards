-- Closed list of methods to obtain the missing evidence (keys must match METHODS in src/method/blueprint.ts).
alter table public.answers add column methods text[] not null default '{}'
  constraint answers_methods_check check (methods <@ array['encuesta','entrevista','focus_group','research_ia','investigacion','experimento','experto','datos_propios']::text[]);
alter table public.tasks add column methods text[] not null default '{}'
  constraint tasks_methods_check check (methods <@ array['encuesta','entrevista','focus_group','research_ia','investigacion','experimento','experto','datos_propios']::text[]);

create or replace function public.answers_keep_history() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if row(old.body, old.tag, old.evidence, old.pending_data, old.methods) is distinct from
     row(new.body, new.tag, new.evidence, new.pending_data, new.methods) then
    insert into answers_history (answer_id, venture_id, user_id, snapshot)
    values (old.id, old.venture_id, old.user_id, to_jsonb(old));
  end if;
  new.updated_at := now();
  return new;
end $$;
