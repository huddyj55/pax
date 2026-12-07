-- Pax server (already applied to your Supabase project "pax").
-- Kept here as a record, or to rebuild on a fresh project: SQL Editor → paste → Run.
-- Accounts are username + password (no email). The page can only reach data through the pax_* functions.

create table public.pax_accounts (
  id uuid primary key default gen_random_uuid(),
  username text not null,
  pass_hash text not null,                 -- bcrypt hash, never the real password
  failed_logins int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
create unique index pax_accounts_username_lower on public.pax_accounts (lower(username));

create table public.pax_sessions (
  token_hash text primary key,             -- sha256 of the login token
  account_id uuid not null references public.pax_accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '60 days'
);
create index pax_sessions_account on public.pax_sessions (account_id);

create table public.pax_brains (
  account_id uuid primary key references public.pax_accounts(id) on delete cascade,
  brain jsonb not null,
  words_learned int not null default 0,
  updated_at timestamptz not null default now()
);
create table public.pax_messages (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.pax_accounts(id) on delete cascade,
  role text not null check (role in ('user','pax','note')),
  content text not null,
  created_at timestamptz not null default now()
);
create index pax_messages_account_time on public.pax_messages (account_id, created_at);
create table public.pax_training_texts (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.pax_accounts(id) on delete cascade,
  title text,
  content text not null,
  word_count int,
  created_at timestamptz not null default now()
);
create index pax_training_texts_account on public.pax_training_texts (account_id);

alter table public.pax_accounts enable row level security;
alter table public.pax_sessions enable row level security;
alter table public.pax_brains enable row level security;
alter table public.pax_messages enable row level security;
alter table public.pax_training_texts enable row level security;
revoke all on public.pax_accounts, public.pax_sessions, public.pax_brains, public.pax_messages, public.pax_training_texts from anon, authenticated;

create or replace function public.pax_new_session(p_account uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare t text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  insert into public.pax_sessions(token_hash, account_id) values (encode(extensions.digest(t, 'sha256'), 'hex'), p_account);
  return t;
end $$;

create or replace function public.pax_account(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a uuid;
begin
  select account_id into a from public.pax_sessions
   where token_hash = encode(extensions.digest(coalesce(p_token,''), 'sha256'), 'hex') and expires_at > now();
  if a is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  return a;
end $$;

create or replace function public.pax_signup(p_username text, p_password text)
returns json language plpgsql security definer set search_path = '' as $$
declare a uuid;
begin
  p_username := trim(p_username);
  if p_username !~ '^[A-Za-z0-9_]{3,20}$' then raise exception 'Username must be 3-20 letters, numbers or _'; end if;
  if length(coalesce(p_password,'')) < 6 then raise exception 'Password must be at least 6 characters'; end if;
  if exists (select 1 from public.pax_accounts where lower(username) = lower(p_username)) then raise exception 'That username is taken'; end if;
  insert into public.pax_accounts(username, pass_hash) values (p_username, extensions.crypt(p_password, extensions.gen_salt('bf', 10))) returning id into a;
  return json_build_object('token', public.pax_new_session(a), 'username', p_username);
end $$;

create or replace function public.pax_login(p_username text, p_password text)
returns json language plpgsql security definer set search_path = '' as $$
declare r public.pax_accounts;
begin
  select * into r from public.pax_accounts where lower(username) = lower(trim(p_username));
  if r.id is null then raise exception 'Wrong username or password'; end if;
  if r.locked_until is not null and r.locked_until > now() then raise exception 'Too many tries. Wait a few minutes and try again.'; end if;
  if r.pass_hash <> extensions.crypt(coalesce(p_password,''), r.pass_hash) then
    if r.failed_logins + 1 >= 5 then
      update public.pax_accounts set failed_logins = 0, locked_until = now() + interval '5 minutes' where id = r.id;
    else
      update public.pax_accounts set failed_logins = r.failed_logins + 1 where id = r.id;
    end if;
    return json_build_object('error', 'Wrong username or password');
  end if;
  update public.pax_accounts set failed_logins = 0, locked_until = null where id = r.id;
  return json_build_object('token', public.pax_new_session(r.id), 'username', r.username);
end $$;

create or replace function public.pax_logout(p_token text)
returns void language sql security definer set search_path = '' as $$
  delete from public.pax_sessions where token_hash = encode(extensions.digest(coalesce(p_token,''), 'sha256'), 'hex');
$$;

create or replace function public.pax_load(p_token text)
returns json language plpgsql security definer set search_path = '' as $$
declare a uuid := public.pax_account(p_token);
begin
  return json_build_object(
    'username', (select username from public.pax_accounts where id = a),
    'brain', (select brain from public.pax_brains where account_id = a),
    'messages', coalesce((select json_agg(m order by m.created_at) from (
        select role, content, created_at from public.pax_messages where account_id = a order by created_at desc limit 150) m), '[]'::json));
end $$;

create or replace function public.pax_save_brain(p_token text, p_brain jsonb, p_words int)
returns void language plpgsql security definer set search_path = '' as $$
declare a uuid := public.pax_account(p_token);
begin
  insert into public.pax_brains(account_id, brain, words_learned, updated_at) values (a, p_brain, p_words, now())
  on conflict (account_id) do update set brain = excluded.brain, words_learned = excluded.words_learned, updated_at = now();
end $$;

create or replace function public.pax_add_message(p_token text, p_role text, p_content text)
returns void language plpgsql security definer set search_path = '' as $$
declare a uuid := public.pax_account(p_token);
begin
  insert into public.pax_messages(account_id, role, content) values (a, p_role, left(p_content, 20000));
end $$;

create or replace function public.pax_add_training(p_token text, p_title text, p_content text, p_words int)
returns void language plpgsql security definer set search_path = '' as $$
declare a uuid := public.pax_account(p_token);
begin
  insert into public.pax_training_texts(account_id, title, content, word_count) values (a, left(p_title, 200), left(p_content, 500000), p_words);
end $$;

revoke execute on function public.pax_new_session(uuid), public.pax_account(text) from public, anon, authenticated;
revoke execute on function public.pax_signup(text,text), public.pax_login(text,text), public.pax_logout(text), public.pax_load(text),
  public.pax_save_brain(text,jsonb,int), public.pax_add_message(text,text,text), public.pax_add_training(text,text,text,int) from public;
grant execute on function public.pax_signup(text,text), public.pax_login(text,text), public.pax_logout(text), public.pax_load(text),
  public.pax_save_brain(text,jsonb,int), public.pax_add_message(text,text,text), public.pax_add_training(text,text,text,int) to anon, authenticated;

-- ===== Added later: images & files in chat =====
alter table public.pax_messages add column if not exists attachments jsonb;  -- image previews + file names

drop function if exists public.pax_add_message(text, text, text);
create function public.pax_add_message(p_token text, p_role text, p_content text, p_attachments jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
declare a uuid := public.pax_account(p_token);
begin
  if p_attachments is not null and pg_column_size(p_attachments) > 4000000 then raise exception 'Attachments too large'; end if;
  insert into public.pax_messages(account_id, role, content, attachments) values (a, p_role, left(coalesce(p_content,''), 20000), p_attachments);
end $$;
revoke execute on function public.pax_add_message(text, text, text, jsonb) from public;
grant execute on function public.pax_add_message(text, text, text, jsonb) to anon, authenticated;

create or replace function public.pax_load(p_token text)
returns json language plpgsql security definer set search_path = '' as $$
declare a uuid := public.pax_account(p_token);
begin
  return json_build_object(
    'username', (select username from public.pax_accounts where id = a),
    'brain', (select brain from public.pax_brains where account_id = a),
    'messages', coalesce((select json_agg(m order by m.created_at) from (
        select role, content, attachments, created_at from public.pax_messages where account_id = a order by created_at desc limit 120) m), '[]'::json));
end $$;

-- ===== Added later: multiple chats =====
create table if not exists public.pax_chats (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.pax_accounts(id) on delete cascade,
  title text not null default 'New chat',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pax_chats_account on public.pax_chats (account_id, updated_at desc);
alter table public.pax_chats enable row level security;
revoke all on public.pax_chats from anon, authenticated;
alter table public.pax_messages add column if not exists chat_id uuid references public.pax_chats(id) on delete cascade;
create index if not exists pax_messages_chat_time on public.pax_messages (chat_id, created_at);
-- Functions added: pax_own_chat, pax_create_chat, pax_rename_chat, pax_delete_chat, pax_load_chat,
-- pax_add_message(token, chat, role, content, attachments), and pax_load now returns the chat list.
-- (Full definitions are in the Supabase migration "pax_multiple_chats".)

-- ===== Added later: shared brain + web search =====
-- Tables: pax_shared_brain (one row: the brain + "upto", the last shared text trained in)
--         pax_shared_texts (everything anyone teaches: kind chat/import/web)
-- Functions: pax_shared_load, pax_shared_feed, pax_shared_add (max 120 per account per 10 min),
--            pax_shared_save (an older snapshot can't overwrite a newer one).
-- Edge Function "pax-search": POST {"q": "..."} → short results from DuckDuckGo + Wikipedia.
-- (Full definitions are in the Supabase migrations "pax_shared_brain" and "pax_shared_load_seed_from_personal".)

-- ===== Added later: folders for chats =====
-- Table pax_folders (id, account_id, name); pax_chats.folder_id (deleting a folder keeps its chats).
-- Functions: pax_create_folder, pax_rename_folder, pax_delete_folder, pax_move_chat; pax_load returns folders.
-- (Full definitions are in the Supabase migration "pax_chat_folders".)
-- Edge Function "pax-search" v6: Tavily web search (keyless, or TAVILY_API_KEY / BRAVE_API_KEY secrets),
-- reads the top pages' own text, plus Wikipedia. No AI-written answers.
