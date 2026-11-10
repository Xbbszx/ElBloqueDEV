-- Foropayos: esquema completo para Supabase.
-- Ejecutar UNA vez en SQL Editor sobre un proyecto vacío.
--
-- Modelo de seguridad: el navegador no tiene ningún permiso directo sobre las
-- tablas. RLS está activo sin políticas y toda lectura o escritura pasa por las
-- funciones listadas al final, que validan identidad, rol, baneo y límites.

-- ---------- Tablas ----------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  role text not null default 'user' check (role in ('user', 'moderator', 'admin')),
  is_banned boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index profiles_username_lower_idx on public.profiles (lower(username));

create table public.categories (
  id text primary key,
  name text not null,
  position int not null default 0
);

insert into public.categories (id, name, position) values
  ('juegos', 'Videojuegos', 1),
  ('tech', 'Tecnología', 2),
  ('motor', 'Motor', 3),
  ('deporte', 'Deportes', 4),
  ('cine', 'Cine y series', 5),
  ('cocina', 'Cocina', 6),
  ('musica', 'Música', 7),
  ('barra', 'La Barra', 8);

create table public.threads (
  id uuid primary key default gen_random_uuid(),
  category_id text not null references public.categories (id),
  author_id uuid references public.profiles (id) on delete set null,
  title text not null check (char_length(title) between 5 and 120),
  body text not null check (char_length(body) between 1 and 5000),
  pinned boolean not null default false,
  locked boolean not null default false,
  hidden boolean not null default false,
  score int not null default 0,
  reply_count int not null default 0,
  created_at timestamptz not null default now()
);
create index threads_created_idx on public.threads (created_at desc);
create index threads_category_idx on public.threads (category_id, created_at desc);
create index threads_author_idx on public.threads (author_id, created_at desc);

create table public.replies (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.threads (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index replies_thread_idx on public.replies (thread_id, created_at);
create index replies_author_idx on public.replies (author_id, created_at desc);

create table public.thread_votes (
  thread_id uuid not null references public.threads (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  value smallint not null check (value in (-1, 1)),
  updated_at timestamptz not null default now(),
  primary key (thread_id, user_id)
);
create index thread_votes_user_idx on public.thread_votes (user_id, updated_at desc);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid references public.threads (id) on delete cascade,
  reply_id uuid references public.replies (id) on delete cascade,
  reporter_id uuid references public.profiles (id) on delete set null,
  reason text not null check (reason in ('spam', 'acoso', 'ilegal', 'otro')),
  details text check (char_length(details) <= 500),
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  check ((thread_id is null) <> (reply_id is null))
);
create unique index reports_thread_once_idx on public.reports (reporter_id, thread_id) where thread_id is not null;
create unique index reports_reply_once_idx on public.reports (reporter_id, reply_id) where reply_id is not null;
create index reports_status_idx on public.reports (status, created_at desc);

create table public.mod_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  target uuid,
  created_at timestamptz not null default now()
);

create table public.polls (
  id bigint generated always as identity primary key,
  question text not null,
  active boolean not null default false
);
create unique index polls_one_active_idx on public.polls (active) where active;

create table public.poll_options (
  id bigint generated always as identity primary key,
  poll_id bigint not null references public.polls (id) on delete cascade,
  label text not null,
  position int not null default 0
);

create table public.poll_votes (
  poll_id bigint not null references public.polls (id) on delete cascade,
  option_id bigint not null references public.poll_options (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (poll_id, user_id)
);

with p as (
  insert into public.polls (question, active) values ('¿La tortilla de patatas…?', true) returning id
)
insert into public.poll_options (poll_id, label, position)
select p.id, o.label, o.position
from p, (values ('Con cebolla', 1), ('Sin cebolla', 2), ('Me da igual, pero cuajada', 3)) as o (label, position);

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.threads enable row level security;
alter table public.replies enable row level security;
alter table public.thread_votes enable row level security;
alter table public.reports enable row level security;
alter table public.mod_log enable row level security;
alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;

-- ---------- Altas de usuario ----------

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(new.raw_user_meta_data ->> 'username');
begin
  if v_name is null or v_name !~ '^[A-Za-z0-9_]{3,20}$' then
    raise exception 'INVALID_USERNAME' using errcode = 'P0001';
  end if;
  if lower(v_name) in ('admin', 'administrador', 'moderador', 'moderator', 'foropayos', 'soporte', 'staff', 'root') then
    raise exception 'USERNAME_TAKEN' using errcode = 'P0001';
  end if;
  insert into public.profiles (id, username) values (new.id, v_name);
  return new;
exception when unique_violation then
  raise exception 'USERNAME_TAKEN' using errcode = 'P0001';
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Ayudantes internos (no expuestos) ----------

create function public.require_active() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_banned boolean;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  select is_banned into v_banned from public.profiles where id = v_uid;
  if v_banned is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  if v_banned then
    raise exception 'BANNED' using errcode = 'P0001';
  end if;
  return v_uid;
end $$;

create function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('moderator', 'admin') and not is_banned
  );
$$;

create function public.require_staff() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
begin
  if not public.is_staff() then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  return v_uid;
end $$;

create function public.norm(p text) returns text
language sql immutable set search_path = '' as $$
  select translate(lower(p), 'áàäâéèëêíìïîóòöôúùüûñç', 'aaaaeeeeiiiioooouuuunc');
$$;

-- ---------- Lectura pública ----------

create function public.list_threads(
  p_sort text default 'hot',
  p_category text default null,
  p_q text default null,
  p_limit int default 20,
  p_offset int default 0,
  p_thread uuid default null
) returns table (
  id uuid, category_id text, title text, body text, created_at timestamptz,
  pinned boolean, locked boolean, hidden boolean, score int, reply_count int,
  author text, is_mine boolean, my_vote int
)
language sql stable security definer set search_path = '' as $$
  select t.id, t.category_id, t.title, t.body, t.created_at,
         t.pinned, t.locked, t.hidden, t.score, t.reply_count,
         coalesce(p.username, 'Usuario eliminado'),
         coalesce(t.author_id = auth.uid(), false),
         coalesce(v.value, 0)::int
  from public.threads t
  left join public.profiles p on p.id = t.author_id
  left join public.thread_votes v on v.thread_id = t.id and v.user_id = auth.uid()
  where (not t.hidden or public.is_staff())
    and (p_thread is null or t.id = p_thread)
    and (p_category is null or t.category_id = p_category)
    and (nullif(btrim(p_q), '') is null
         or strpos(public.norm(t.title || ' ' || t.body), public.norm(btrim(left(p_q, 80)))) > 0)
  order by
    (p_sort = 'hot' and t.pinned) desc,
    case p_sort
      when 'new' then extract(epoch from t.created_at)::double precision
      when 'top' then t.score::double precision
      else (t.score + t.reply_count * 2 + 1)
           / power(extract(epoch from now() - t.created_at) / 3600 + 2, 1.5)
    end desc,
    t.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset least(greatest(coalesce(p_offset, 0), 0), 5000);
$$;

create function public.list_replies(p_thread uuid) returns table (
  id uuid, body text, created_at timestamptz, hidden boolean, author text, is_mine boolean
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.body, r.created_at, r.hidden,
         coalesce(p.username, 'Usuario eliminado'),
         coalesce(r.author_id = auth.uid(), false)
  from public.replies r
  join public.threads t on t.id = r.thread_id
  left join public.profiles p on p.id = r.author_id
  where r.thread_id = p_thread
    and (public.is_staff() or (not r.hidden and not t.hidden))
  order by r.created_at
  limit 500;
$$;

create function public.forum_stats() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'members', (select count(*) from public.profiles),
    'threads', (select count(*) from public.threads where not hidden),
    'replies', (select count(*) from public.replies where not hidden),
    'categories', coalesce((
      select jsonb_object_agg(category_id, n)
      from (select category_id, count(*) n from public.threads where not hidden group by 1) c
    ), '{}'::jsonb)
  );
$$;

create function public.weekly_leaders() returns table (username text, points bigint)
language sql stable security definer set search_path = '' as $$
  select p.username, sum(x.pts)::bigint
  from (
    select t.author_id uid, v.value::int pts
    from public.thread_votes v
    join public.threads t on t.id = v.thread_id
    where v.updated_at > now() - interval '7 days'
      and not t.hidden and v.user_id is distinct from t.author_id
    union all
    select r.author_id, 1
    from public.replies r
    where r.created_at > now() - interval '7 days' and not r.hidden
  ) x
  join public.profiles p on p.id = x.uid and not p.is_banned
  group by p.username
  having sum(x.pts) > 0
  order by 2 desc, 1
  limit 5;
$$;

create function public.get_active_poll() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_poll public.polls;
  v_mine bigint;
begin
  select * into v_poll from public.polls where active limit 1;
  if v_poll.id is null then return null; end if;
  select option_id into v_mine from public.poll_votes
    where poll_id = v_poll.id and user_id = auth.uid();
  return jsonb_build_object(
    'id', v_poll.id,
    'question', v_poll.question,
    'my_vote', v_mine,
    'options', (
      select jsonb_agg(jsonb_build_object(
        'id', o.id,
        'label', o.label,
        'votes', case when v_mine is null then null
                 else (select count(*) from public.poll_votes pv where pv.option_id = o.id) end
      ) order by o.position)
      from public.poll_options o where o.poll_id = v_poll.id
    )
  );
end $$;

create function public.username_available(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_name ~ '^[A-Za-z0-9_]{3,20}$'
    and lower(p_name) not in ('admin', 'administrador', 'moderador', 'moderator', 'foropayos', 'soporte', 'staff', 'root')
    and not exists (select 1 from public.profiles where lower(username) = lower(p_name));
$$;

-- ---------- Acciones de usuario ----------

create function public.me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('username', username, 'role', role, 'is_banned', is_banned)
  from public.profiles where id = auth.uid();
$$;

create function public.create_thread(p_category text, p_title text, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
  v_id uuid;
begin
  if (select count(*) from public.threads
      where author_id = v_uid and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'RATE_LIMIT' using errcode = 'P0001';
  end if;
  insert into public.threads (category_id, author_id, title, body)
  values (p_category, v_uid, btrim(p_title), btrim(p_body))
  returning id into v_id;
  return v_id;
end $$;

create function public.create_reply(p_thread uuid, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
  v_thread public.threads;
  v_id uuid;
begin
  select * into v_thread from public.threads where id = p_thread for update;
  if v_thread.id is null or (v_thread.hidden and not public.is_staff()) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_thread.locked and not public.is_staff() then
    raise exception 'LOCKED' using errcode = 'P0001';
  end if;
  if (select count(*) from public.replies
      where author_id = v_uid and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'RATE_LIMIT' using errcode = 'P0001';
  end if;
  insert into public.replies (thread_id, author_id, body)
  values (p_thread, v_uid, btrim(p_body))
  returning id into v_id;
  update public.threads set reply_count = reply_count + 1 where id = p_thread;
  return v_id;
end $$;

create function public.vote_thread(p_thread uuid, p_value int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
  v_thread public.threads;
  v_old int;
  v_score int;
begin
  if p_value not in (-1, 0, 1) then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  -- El bloqueo de la fila serializa los votos concurrentes sobre un hilo.
  select * into v_thread from public.threads where id = p_thread for update;
  if v_thread.id is null or v_thread.hidden then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if (select count(*) from public.thread_votes
      where user_id = v_uid and updated_at > now() - interval '1 hour') >= 200 then
    raise exception 'RATE_LIMIT' using errcode = 'P0001';
  end if;
  select value into v_old from public.thread_votes where thread_id = p_thread and user_id = v_uid;
  if p_value = 0 then
    delete from public.thread_votes where thread_id = p_thread and user_id = v_uid;
  else
    insert into public.thread_votes (thread_id, user_id, value)
    values (p_thread, v_uid, p_value)
    on conflict (thread_id, user_id) do update set value = excluded.value, updated_at = now();
  end if;
  update public.threads
    set score = score + p_value - coalesce(v_old, 0)
    where id = p_thread
    returning score into v_score;
  return jsonb_build_object('score', v_score, 'my_vote', p_value);
end $$;

create function public.vote_poll(p_option bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
  v_poll bigint;
begin
  select o.poll_id into v_poll
  from public.poll_options o join public.polls p on p.id = o.poll_id
  where o.id = p_option and p.active;
  if v_poll is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  insert into public.poll_votes (poll_id, option_id, user_id)
  values (v_poll, p_option, v_uid)
  on conflict (poll_id, user_id) do update set option_id = excluded.option_id;
  return public.get_active_poll();
end $$;

create function public.report_content(p_kind text, p_id uuid, p_reason text, p_details text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
begin
  if p_kind not in ('thread', 'reply') then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  if (select count(*) from public.reports
      where reporter_id = v_uid and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'RATE_LIMIT' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.threads where p_kind = 'thread' and id = p_id
    union all
    select 1 from public.replies where p_kind = 'reply' and id = p_id
  ) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  insert into public.reports (thread_id, reply_id, reporter_id, reason, details)
  values (
    case when p_kind = 'thread' then p_id end,
    case when p_kind = 'reply' then p_id end,
    v_uid, p_reason, nullif(btrim(left(p_details, 500)), '')
  );
exception when unique_violation then
  raise exception 'ALREADY_REPORTED' using errcode = 'P0001';
end $$;

create function public.delete_my_post(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
  v_thread uuid;
  v_was_hidden boolean;
begin
  if p_kind = 'thread' then
    update public.threads
      set hidden = true, title = '[eliminado]', body = '[eliminado por su autor]'
      where id = p_id and author_id = v_uid;
    if not found then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
  elsif p_kind = 'reply' then
    select thread_id, hidden into v_thread, v_was_hidden
      from public.replies where id = p_id and author_id = v_uid;
    if v_thread is null then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
    perform 1 from public.threads where id = v_thread for update;
    update public.replies set hidden = true, body = '[eliminado por su autor]' where id = p_id;
    if not v_was_hidden then
      update public.threads set reply_count = greatest(reply_count - 1, 0) where id = v_thread;
    end if;
  else
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
end $$;

-- Permite el borrado aunque la cuenta esté baneada (derecho de supresión).
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  delete from auth.users where id = v_uid;
end $$;

-- ---------- Moderación ----------

create function public.moderate(p_kind text, p_id uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_staff();
  v_thread uuid;
  v_hidden boolean;
begin
  if p_kind = 'thread' and p_action in ('pin', 'unpin', 'lock', 'unlock', 'hide', 'unhide') then
    update public.threads set
      pinned = case p_action when 'pin' then true when 'unpin' then false else pinned end,
      locked = case p_action when 'lock' then true when 'unlock' then false else locked end,
      hidden = case p_action when 'hide' then true when 'unhide' then false else hidden end
    where id = p_id;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
  elsif p_kind = 'reply' and p_action in ('hide', 'unhide') then
    select thread_id, hidden into v_thread, v_hidden from public.replies where id = p_id;
    if v_thread is null then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
    perform 1 from public.threads where id = v_thread for update;
    if v_hidden <> (p_action = 'hide') then
      update public.replies set hidden = (p_action = 'hide') where id = p_id;
      update public.threads
        set reply_count = greatest(reply_count + case p_action when 'hide' then -1 else 1 end, 0)
        where id = v_thread;
    end if;
  else
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  insert into public.mod_log (actor_id, action, target) values (v_uid, p_kind || ':' || p_action, p_id);
end $$;

create function public.ban_user(p_user uuid, p_banned boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_staff();
begin
  update public.profiles set is_banned = p_banned where id = p_user and role = 'user';
  if not found then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  insert into public.mod_log (actor_id, action, target)
  values (v_uid, case when p_banned then 'user:ban' else 'user:unban' end, p_user);
end $$;

create function public.list_reports() returns table (
  id uuid, kind text, content_id uuid, thread_id uuid, excerpt text, reason text, details text,
  created_at timestamptz, reporter text, author text, author_id uuid
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff();
  return query
    select rp.id,
           case when rp.thread_id is not null then 'thread' else 'reply' end,
           coalesce(rp.thread_id, rp.reply_id),
           coalesce(rp.thread_id, r.thread_id),
           left(coalesce(t.title, r.body), 200),
           rp.reason, rp.details, rp.created_at,
           coalesce(pr.username, 'Usuario eliminado'),
           coalesce(pa.username, 'Usuario eliminado'),
           coalesce(t.author_id, r.author_id)
    from public.reports rp
    left join public.threads t on t.id = rp.thread_id
    left join public.replies r on r.id = rp.reply_id
    left join public.profiles pr on pr.id = rp.reporter_id
    left join public.profiles pa on pa.id = coalesce(t.author_id, r.author_id)
    where rp.status = 'open'
    order by rp.created_at
    limit 100;
end $$;

create function public.resolve_report(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_staff();
begin
  if p_status not in ('resolved', 'dismissed') then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  update public.reports set status = p_status where id = p_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  insert into public.mod_log (actor_id, action, target) values (v_uid, 'report:' || p_status, p_id);
end $$;

-- ---------- Permisos: todo cerrado salvo la lista explícita ----------

revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.list_threads(text, text, text, int, int, uuid),
  public.list_replies(uuid),
  public.forum_stats(),
  public.weekly_leaders(),
  public.get_active_poll(),
  public.username_available(text)
to anon, authenticated;

grant execute on function
  public.me(),
  public.create_thread(text, text, text),
  public.create_reply(uuid, text),
  public.vote_thread(uuid, int),
  public.vote_poll(bigint),
  public.report_content(text, uuid, text, text),
  public.delete_my_post(text, uuid),
  public.delete_my_account(),
  public.moderate(text, uuid, text),
  public.ban_user(uuid, boolean),
  public.list_reports(),
  public.resolve_report(uuid, text)
to authenticated;
