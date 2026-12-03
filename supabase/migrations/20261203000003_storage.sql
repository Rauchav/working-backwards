-- Storage: private "files" bucket (reference docs, task evidence) scoped by venture folder,
-- public "logos" bucket for optional idea logos. Path convention: <venture_id>/<kind>/<file>.
insert into storage.buckets (id, name, public) values ('files', 'files', false), ('logos', 'logos', true)
on conflict (id) do nothing;

create function public.storage_venture(name text) returns uuid
language sql immutable as $$
  select case when split_part(name, '/', 1) ~ '^[0-9a-f-]{36}$' then split_part(name, '/', 1)::uuid end
$$;

create policy files_select on storage.objects for select to authenticated using (
  bucket_id = 'files' and (public.is_member(public.storage_venture(name)) or public.is_owner(public.storage_venture(name)))
);
create policy files_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'files' and (public.is_member(public.storage_venture(name)) or public.is_owner(public.storage_venture(name)))
);
create policy logos_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'logos' and public.is_owner(public.storage_venture(name))
);
