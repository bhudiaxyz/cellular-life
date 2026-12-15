-- Cellular Life: user rule presets (Supabase / Postgres).
--
-- Purpose
--   Store each signed-in user's saved rule presets, mirroring the browser store
--   (src/store/user-presets.ts): name, birth / survival counts, cell states and neighbourhood.
--
-- Usage
--   Run once in the Supabase SQL editor (or as a migration). Then add "cellular_life" to
--   Project Settings -> API -> Exposed schemas so the client can reach it.
--
-- Highlights
--   - Row level security: users read and write only their own rows (auth.uid()).
--   - The same limits as the app: names 1-32 characters, counts 0-26, states 2-16,
--     at most 40 presets per user, one preset per name per user.
--   - Idempotent: safe to re-run.

create schema if not exists cellular_life;

create table if not exists cellular_life.user_preset (
    id            uuid primary key default gen_random_uuid(),
    user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
    name          text not null check (char_length(btrim(name)) between 1 and 32),
    birth         smallint[] not null default '{}'
                  check (birth <@ '{0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26}'::smallint[]),
    survive       smallint[] not null default '{}'
                  check (survive <@ '{0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26}'::smallint[]),
    states        smallint not null default 2 check (states between 2 and 16),
    neighbourhood text not null default 'moore' check (neighbourhood in ('moore', 'von-neumann')),
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now(),
    unique (user_id, name)
);

create index if not exists user_preset_user_id_idx on cellular_life.user_preset (user_id);

-- Keep updated_at current.
create or replace function cellular_life.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists user_preset_touch on cellular_life.user_preset;
create trigger user_preset_touch
    before update on cellular_life.user_preset
    for each row execute function cellular_life.touch_updated_at();

-- At most 40 presets per user (PRESET_MAX in src/store/user-presets.ts).
create or replace function cellular_life.limit_user_presets()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if (select count(*) from cellular_life.user_preset where user_id = new.user_id) >= 40 then
        raise exception 'At most 40 presets can be saved; delete one first.';
    end if;
    return new;
end;
$$;

drop trigger if exists user_preset_limit on cellular_life.user_preset;
create trigger user_preset_limit
    before insert on cellular_life.user_preset
    for each row execute function cellular_life.limit_user_presets();

-- Row level security: each user sees and changes only their own presets.
alter table cellular_life.user_preset enable row level security;

drop policy if exists "own presets: select" on cellular_life.user_preset;
create policy "own presets: select" on cellular_life.user_preset
    for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "own presets: insert" on cellular_life.user_preset;
create policy "own presets: insert" on cellular_life.user_preset
    for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "own presets: update" on cellular_life.user_preset;
create policy "own presets: update" on cellular_life.user_preset
    for update to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

drop policy if exists "own presets: delete" on cellular_life.user_preset;
create policy "own presets: delete" on cellular_life.user_preset
    for delete to authenticated using ((select auth.uid()) = user_id);

-- Signed-in users only; anonymous visitors keep presets in the browser.
grant usage on schema cellular_life to authenticated;
grant select, insert, update, delete on cellular_life.user_preset to authenticated;
revoke all on cellular_life.user_preset from anon;
