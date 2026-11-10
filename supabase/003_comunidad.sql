-- Foropayos: notificaciones, perfiles públicos, citas y menciones.
-- Ejecutar UNA vez en SQL Editor, después de 002_tendencias.sql.

alter table public.profiles add column bio text check (char_length(bio) <= 160);
alter table public.replies add column quote_id uuid references public.replies (id) on delete set null;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('reply', 'quote', 'mention', 'vote')),
  thread_id uuid not null references public.threads (id) on delete cascade,
  reply_id uuid references public.replies (id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;
create unique index notifications_vote_once_idx on public.notifications (user_id, actor_id, thread_id) where kind = 'vote';
alter table public.notifications enable row level security;
revoke all on table public.notifications from public, anon, authenticated;

-- ---------- Ayudante interno ----------

-- Crea un aviso por cada @usuario citado (máximo 5) y devuelve a quién ha avisado.
create function public.notify_mentions(
  p_actor uuid, p_text text, p_thread uuid, p_reply uuid, p_skip uuid[]
) returns uuid[]
language sql security definer set search_path = '' as $$
  with names as (
    select distinct lower(m[2]) as name
    from regexp_matches(p_text, '(^|[[:space:](])@([A-Za-z0-9_]{3,20})', 'g') as m
    limit 5
  ), ins as (
    insert into public.notifications (user_id, actor_id, kind, thread_id, reply_id)
    select p.id, p_actor, 'mention', p_thread, p_reply
    from names n
    join public.profiles p on lower(p.username) = n.name
    where p.id <> p_actor and not (p.id = any (p_skip))
    returning user_id
  )
  select coalesce(array_agg(user_id), '{}'::uuid[]) from ins;
$$;

-- ---------- Publicar con avisos ----------

create or replace function public.create_thread(p_category text, p_title text, p_body text) returns uuid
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
  perform public.notify_mentions(v_uid, btrim(p_title) || ' ' || btrim(p_body), v_id, null, '{}'::uuid[]);
  return v_id;
end $$;

drop function public.create_reply(uuid, text);

create function public.create_reply(p_thread uuid, p_body text, p_quote uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
  v_thread public.threads;
  v_quoted uuid;
  v_id uuid;
  v_skip uuid[] := '{}'::uuid[];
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
  if p_quote is not null then
    select author_id into v_quoted from public.replies
      where id = p_quote and thread_id = p_thread and not hidden;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
  end if;

  insert into public.replies (thread_id, author_id, body, quote_id)
  values (p_thread, v_uid, btrim(p_body), p_quote)
  returning id into v_id;
  update public.threads set reply_count = reply_count + 1 where id = p_thread;

  -- Cada persona recibe un solo aviso por mensaje: cita, luego mención, luego respuesta.
  if v_quoted is not null and v_quoted <> v_uid then
    insert into public.notifications (user_id, actor_id, kind, thread_id, reply_id)
    values (v_quoted, v_uid, 'quote', p_thread, v_id);
    v_skip := array[v_quoted];
  end if;
  v_skip := v_skip || public.notify_mentions(v_uid, p_body, p_thread, v_id, v_skip);
  if v_thread.author_id is not null and v_thread.author_id <> v_uid
     and not (v_thread.author_id = any (v_skip)) then
    insert into public.notifications (user_id, actor_id, kind, thread_id, reply_id)
    values (v_thread.author_id, v_uid, 'reply', p_thread, v_id);
  end if;
  return v_id;
end $$;

create or replace function public.vote_thread(p_thread uuid, p_value int) returns jsonb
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
  -- Un solo aviso por persona e hilo, aunque quite y vuelva a poner el voto.
  if p_value = 1 and v_thread.author_id is not null and v_thread.author_id <> v_uid then
    insert into public.notifications (user_id, actor_id, kind, thread_id)
    values (v_thread.author_id, v_uid, 'vote', p_thread)
    on conflict (user_id, actor_id, thread_id) where kind = 'vote' do nothing;
  end if;
  return jsonb_build_object('score', v_score, 'my_vote', p_value);
end $$;

drop function public.list_replies(uuid);

create function public.list_replies(p_thread uuid) returns table (
  id uuid, body text, created_at timestamptz, hidden boolean, author text, is_mine boolean,
  quote_id uuid, quote_author text, quote_excerpt text
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.body, r.created_at, r.hidden,
         coalesce(p.username, 'Usuario eliminado'),
         coalesce(r.author_id = auth.uid(), false),
         r.quote_id,
         case when q.hidden then null else coalesce(qp.username, 'Usuario eliminado') end,
         case when q.hidden then null else left(q.body, 200) end
  from public.replies r
  join public.threads t on t.id = r.thread_id
  left join public.profiles p on p.id = r.author_id
  left join public.replies q on q.id = r.quote_id
  left join public.profiles qp on qp.id = q.author_id
  where r.thread_id = p_thread
    and (public.is_staff() or (not r.hidden and not t.hidden))
  order by r.created_at
  limit 500;
$$;

-- ---------- Notificaciones ----------

create function public.list_notifications() returns table (
  id uuid, kind text, actor text, thread_id uuid, reply_id uuid,
  thread_title text, excerpt text, is_read boolean, created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select n.id, n.kind, coalesce(a.username, 'Usuario eliminado'), n.thread_id, n.reply_id,
         t.title, left(coalesce(r.body, t.body), 100), n.read_at is not null, n.created_at
  from public.notifications n
  join public.threads t on t.id = n.thread_id
  left join public.replies r on r.id = n.reply_id
  left join public.profiles a on a.id = n.actor_id
  where n.user_id = auth.uid() and not t.hidden and (r.id is null or not r.hidden)
  order by n.created_at desc
  limit 30;
$$;

create function public.unread_notifications() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int
  from public.notifications n
  join public.threads t on t.id = n.thread_id
  left join public.replies r on r.id = n.reply_id
  where n.user_id = auth.uid() and n.read_at is null
    and not t.hidden and (r.id is null or not r.hidden);
$$;

-- Con p_id marca ese aviso; sin él, todos los del usuario.
create function public.mark_notifications_read(p_id uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  update public.notifications set read_at = now()
  where user_id = v_uid and read_at is null and (p_id is null or id = p_id);
end $$;

-- ---------- Perfiles ----------

create function public.get_profile(p_username text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'username', p.username,
    'role', p.role,
    'bio', p.bio,
    'created_at', p.created_at,
    'is_me', coalesce(p.id = auth.uid(), false),
    'threads', (select count(*) from public.threads t where t.author_id = p.id and not t.hidden),
    'replies', (select count(*) from public.replies r join public.threads t on t.id = r.thread_id
                where r.author_id = p.id and not r.hidden and not t.hidden),
    'points', (select coalesce(sum(t.score), 0) from public.threads t where t.author_id = p.id and not t.hidden)
  )
  from public.profiles p
  where lower(p.username) = lower(p_username);
$$;

create function public.list_user_posts(
  p_username text, p_kind text default 'threads', p_limit int default 20, p_offset int default 0
) returns table (
  id uuid, kind text, thread_id uuid, title text, body text, created_at timestamptz,
  category_id text, score int, reply_count int
)
language sql stable security definer set search_path = '' as $$
  with u as (select id from public.profiles where lower(username) = lower(p_username))
  select x.* from (
    select t.id, 'thread'::text as kind, t.id as thread_id, t.title, t.body, t.created_at,
           t.category_id, t.score, t.reply_count
    from public.threads t, u
    where p_kind = 'threads' and t.author_id = u.id and not t.hidden
    union all
    select r.id, 'reply'::text, t.id, t.title, r.body, r.created_at, t.category_id, 0, 0
    from public.replies r join public.threads t on t.id = r.thread_id, u
    where p_kind = 'replies' and r.author_id = u.id and not r.hidden and not t.hidden
  ) x
  order by x.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset least(greatest(coalesce(p_offset, 0), 0), 5000);
$$;

create function public.set_my_bio(p_bio text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
begin
  update public.profiles set bio = nullif(btrim(p_bio), '') where id = v_uid;
end $$;

-- ---------- Permisos ----------

revoke all on function public.notify_mentions(uuid, text, uuid, uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.create_reply(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.list_replies(uuid) from public, anon, authenticated;
revoke all on function public.list_notifications() from public, anon, authenticated;
revoke all on function public.unread_notifications() from public, anon, authenticated;
revoke all on function public.mark_notifications_read(uuid) from public, anon, authenticated;
revoke all on function public.get_profile(text) from public, anon, authenticated;
revoke all on function public.list_user_posts(text, text, int, int) from public, anon, authenticated;
revoke all on function public.set_my_bio(text) from public, anon, authenticated;

grant execute on function
  public.list_replies(uuid),
  public.get_profile(text),
  public.list_user_posts(text, text, int, int)
to anon, authenticated;

grant execute on function
  public.create_reply(uuid, text, uuid),
  public.list_notifications(),
  public.unread_notifications(),
  public.mark_notifications_read(uuid),
  public.set_my_bio(text)
to authenticated;
