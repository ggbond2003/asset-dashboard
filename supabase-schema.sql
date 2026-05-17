create table if not exists public.assets (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  asset_group text not null,
  currency text not null check (currency in ('CNY', 'HKD', 'USD', 'SGD')),
  asset_type text not null check (asset_type in ('wallet', 'bank', 'stock')),
  amount numeric not null default 0,
  note text not null default '',
  included boolean not null default true,
  visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.assets enable row level security;

drop policy if exists "Users can read their own assets" on public.assets;
create policy "Users can read their own assets"
on public.assets
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own assets" on public.assets;
create policy "Users can insert their own assets"
on public.assets
for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own assets" on public.assets;
create policy "Users can update their own assets"
on public.assets
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own assets" on public.assets;
create policy "Users can delete their own assets"
on public.assets
for delete
to authenticated
using ((select auth.uid()) = user_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists assets_set_updated_at on public.assets;
create trigger assets_set_updated_at
before update on public.assets
for each row
execute function public.set_updated_at();
