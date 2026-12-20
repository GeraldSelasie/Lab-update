create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('member','admin'))
);
alter table public.profiles enable row level security;
create policy "read own profile" on public.profiles for select to authenticated using (id = auth.uid());
grant select on public.profiles to authenticated;

create function public.create_profile() returns trigger language plpgsql security definer
set search_path = public as $$
begin
  insert into public.profiles(id) values (new.id) on conflict do nothing;
  return new;
end;
$$;
create trigger create_ger_profile after insert on auth.users for each row execute function public.create_profile();
insert into public.profiles(id) select id from auth.users on conflict do nothing;

create table public.workspaces (
  owner uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now()
);
alter table public.workspaces enable row level security;
create policy "own workspace select" on public.workspaces for select to authenticated using (owner = auth.uid());
create policy "own workspace insert" on public.workspaces for insert to authenticated with check (owner = auth.uid());
create policy "own workspace update" on public.workspaces for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
grant select, insert, update on public.workspaces to authenticated;

create table public.workspace_versions (
  owner uuid not null references auth.users(id) on delete cascade,
  revision bigint not null,
  data jsonb not null,
  saved_at timestamptz not null default now(),
  primary key(owner, revision)
);
alter table public.workspace_versions enable row level security;
create policy "own history select" on public.workspace_versions for select to authenticated using (owner = auth.uid());
grant select on public.workspace_versions to authenticated;
create function public.archive_workspace() returns trigger language plpgsql security definer
set search_path = public as $$
begin
  insert into public.workspace_versions(owner,revision,data) values (new.owner,new.revision,new.data);
  return new;
end;
$$;
create trigger archive_ger_workspace after insert or update on public.workspaces
for each row execute function public.archive_workspace();

create table public.request_limits (bucket text primary key, hits integer not null, expires_at timestamptz not null);
alter table public.request_limits enable row level security;
create function public.take_request_slot(p_bucket text, p_limit integer, p_seconds integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into public.request_limits(bucket,hits,expires_at)
  values(p_bucket,1,now()+make_interval(secs=>p_seconds))
  on conflict(bucket) do update set
    hits=case when request_limits.expires_at <= now() then 1 else request_limits.hits+1 end,
    expires_at=case when request_limits.expires_at <= now() then now()+make_interval(secs=>p_seconds) else request_limits.expires_at end
  returning hits into n;
  return n <= p_limit;
end;
$$;
revoke all on function public.take_request_slot(text,integer,integer) from public, anon, authenticated;
grant execute on function public.take_request_slot(text,integer,integer) to service_role;
revoke all on function public.create_profile() from public;
revoke all on function public.archive_workspace() from public;
