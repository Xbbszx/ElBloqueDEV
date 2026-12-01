-- Foropayos: convivencia y comunidad.
--   · Silenciar (no ves a alguien) y bloquear (además, no puede seguirte ni responderte).
--   · Seguir hilos: aviso cuando alguien responde en un hilo que sigues.
--   · Avisos en tiempo real: cada persona puede escuchar solo sus propias notificaciones.
--   · Buscador de personas y etiquetas.
-- Ejecutar UNA vez en SQL Editor, después de 010_admin.sql.

-- ---------- Tablas ----------

create table public.user_blocks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  target_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('mute', 'block')),
  created_at timestamptz not null default now(),
  primary key (user_id, target_id),
  check (user_id <> target_id)
);
create index user_blocks_target_idx on public.user_blocks (target_id);

create table public.thread_follows (
  user_id uuid not null references public.profiles (id) on delete cascade,
  thread_id uuid not null references public.threads (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, thread_id)
);
create index thread_follows_thread_idx on public.thread_follows (thread_id);

alter table public.user_blocks enable row level security;
alter table public.thread_follows enable row level security;
revoke all on table public.user_blocks from public, anon, authenticated;
revoke all on table public.thread_follows from public, anon, authenticated;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('reply', 'quote', 'mention', 'vote', 'follow', 'thread'));

-- ---------- Silenciar y bloquear ----------

-- ¿p_user ha silenciado o bloqueado a p_other?
create function public.has_blocked(p_user uuid, p_other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_blocks where user_id = p_user and target_id = p_other);
$$;

-- p_kind: mute, block o none (quitar). Devuelve cómo queda.
create function public.set_user_block(p_username text, p_kind text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
  v_target uuid;
begin
  if p_kind not in ('mute', 'block', 'none') then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  select id into v_target from public.profiles where lower(username) = lower(p_username);
  if v_target is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_target = v_uid then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  if p_kind = 'none' then
    delete from public.user_blocks where user_id = v_uid and target_id = v_target;
    return null;
  end if;
  if not exists (select 1 from public.user_blocks where user_id = v_uid and target_id = v_target)
     and (select count(*) from public.user_blocks where user_id = v_uid) >= 1000 then
    raise exception 'RATE_LIMIT' using errcode = 'P0001';
  end if;
  insert into public.user_blocks (user_id, target_id, kind) values (v_uid, v_target, p_kind)
    on conflict (user_id, target_id) do update set kind = excluded.kind;
  -- Bloquear corta el seguimiento en los dos sentidos.
  if p_kind = 'block' then
    delete from public.follows
      where (follower_id = v_uid and followed_id = v_target) or (follower_id = v_target and followed_id = v_uid);
  end if;
  return p_kind;
end $$;

create function public.my_blocks() returns table (
  username text, display_name text, avatar_path text, kind text, created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select p.username, p.display_name, p.avatar_path, b.kind, b.created_at
  from public.user_blocks b join public.profiles p on p.id = b.target_id
  where b.user_id = auth.uid()
  order by b.created_at desc
  limit 1000;
$$;

-- Nadie recibe avisos de quien ha silenciado o bloqueado, venga del camino que venga.
create function public.skip_blocked_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.actor_id is not null and public.has_blocked(new.user_id, new.actor_id) then
    return null;
  end if;
  return new;
end $$;

create trigger notifications_skip_blocked
  before insert on public.notifications
  for each row execute function public.skip_blocked_notification();

-- Quien te ha bloqueado no puede responder en tus hilos ni citarte.
create function public.check_reply_block() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid;
begin
  select author_id into v_owner from public.threads where id = new.thread_id;
  if exists (select 1 from public.user_blocks where user_id = v_owner and target_id = new.author_id and kind = 'block')
     or (new.quote_id is not null and exists (
       select 1 from public.replies r join public.user_blocks b on b.user_id = r.author_id
       where r.id = new.quote_id and b.target_id = new.author_id and b.kind = 'block')) then
    raise exception 'BLOCKED' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger replies_check_block
  before insert on public.replies
  for each row execute function public.check_reply_block();

-- Igual que en 005, pero sin poder seguir a quien te ha bloqueado o a quien has bloqueado.
create or replace function public.follow_user(p_username text, p_follow boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
  v_target uuid;
begin
  select id into v_target from public.profiles where lower(username) = lower(p_username);
  if v_target is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_target = v_uid then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  if not p_follow then
    delete from public.follows where follower_id = v_uid and followed_id = v_target;
    return false;
  end if;
  if exists (select 1 from public.user_blocks
             where kind = 'block'
               and ((user_id = v_target and target_id = v_uid) or (user_id = v_uid and target_id = v_target))) then
    raise exception 'BLOCKED' using errcode = 'P0001';
  end if;
  if (select count(*) from public.follows
      where follower_id = v_uid and created_at > now() - interval '1 hour') >= 100 then
    raise exception 'RATE_LIMIT' using errcode = 'P0001';
  end if;
  insert into public.follows (follower_id, followed_id) values (v_uid, v_target)
  on conflict do nothing;
  if found then
    insert into public.notifications (user_id, actor_id, kind)
    values (v_target, v_uid, 'follow')
    on conflict (user_id, actor_id) where kind = 'follow' do nothing;
  end if;
  return true;
end $$;

-- Los avisos que ya existían de alguien silenciado tampoco se enseñan.
create or replace function public.list_notifications() returns table (
  id uuid, kind text, actor text, thread_id uuid, reply_id uuid,
  thread_title text, excerpt text, is_read boolean, created_at timestamptz,
  actor_name text, actor_avatar text
)
language sql stable security definer set search_path = '' as $$
  select n.id, n.kind, coalesce(a.username, 'Usuario eliminado'), n.thread_id, n.reply_id,
         coalesce(nullif(t.title, ''), left(t.body, 80)), left(coalesce(r.body, t.body), 100),
         n.read_at is not null, n.created_at, a.display_name, a.avatar_path
  from public.notifications n
  left join public.threads t on t.id = n.thread_id
  left join public.replies r on r.id = n.reply_id
  left join public.profiles a on a.id = n.actor_id
  where n.user_id = auth.uid()
    and (n.thread_id is null or not t.hidden)
    and (r.id is null or not r.hidden)
    and not exists (select 1 from public.user_blocks b where b.user_id = auth.uid() and b.target_id = n.actor_id)
  order by n.created_at desc
  limit 30;
$$;

create or replace function public.unread_notifications() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int
  from public.notifications n
  left join public.threads t on t.id = n.thread_id
  left join public.replies r on r.id = n.reply_id
  where n.user_id = auth.uid() and n.read_at is null
    and (n.thread_id is null or not t.hidden)
    and (r.id is null or not r.hidden)
    and not exists (select 1 from public.user_blocks b where b.user_id = auth.uid() and b.target_id = n.actor_id);
$$;

-- ---------- Seguir hilos ----------

create function public.toggle_thread_follow(p_thread uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
begin
  delete from public.thread_follows where user_id = v_uid and thread_id = p_thread;
  if found then return false; end if;
  if not exists (select 1 from public.threads where id = p_thread and not hidden) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if (select count(*) from public.thread_follows where user_id = v_uid) >= 1000 then
    raise exception 'RATE_LIMIT' using errcode = 'P0001';
  end if;
  insert into public.thread_follows (user_id, thread_id) values (v_uid, p_thread);
  return true;
end $$;

create function public.my_thread_follows() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select thread_id from public.thread_follows where user_id = auth.uid() order by created_at desc limit 1000;
$$;

-- Se ejecuta al confirmar la respuesta, después de los avisos de cita, mención y respuesta,
-- para no avisar dos veces a la misma persona. Solo un aviso sin leer por hilo y persona.
create function public.notify_thread_followers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.hidden then return null; end if;
  insert into public.notifications (user_id, actor_id, kind, thread_id, reply_id)
  select f.user_id, new.author_id, 'thread', new.thread_id, new.id
  from public.thread_follows f
  join public.threads t on t.id = f.thread_id
  where f.thread_id = new.thread_id
    and f.user_id is distinct from new.author_id
    and f.user_id is distinct from t.author_id
    and not exists (select 1 from public.notifications n where n.reply_id = new.id and n.user_id = f.user_id)
    and not exists (select 1 from public.notifications n
                    where n.user_id = f.user_id and n.thread_id = new.thread_id and n.kind = 'thread' and n.read_at is null);
  return null;
end $$;

create constraint trigger replies_notify_followers
  after insert on public.replies
  deferrable initially deferred
  for each row execute function public.notify_thread_followers();

-- ---------- Avisos en tiempo real ----------

-- Cada persona puede leer (y por tanto escuchar en tiempo real) solo sus propias notificaciones.
-- Escribir sigue cerrado: todo pasa por las funciones.
grant select on table public.notifications to authenticated;
create policy "notifications_read_own" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

-- ---------- Buscador de personas y etiquetas ----------

create function public.search_directory(p_q text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := btrim(left(coalesce(p_q, ''), 40));
  v_user text := lower(ltrim(v_q, '@'));
  v_tag text := public.norm(ltrim(v_q, '#'));
begin
  if char_length(v_q) < 2 then
    return jsonb_build_object('users', '[]'::jsonb, 'tags', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'users', coalesce((
      select jsonb_agg(jsonb_build_object('username', x.username, 'display_name', x.display_name,
                                          'avatar_path', x.avatar_path, 'bio', x.bio) order by x.rank, x.username)
      from (
        select p.username, p.display_name, p.avatar_path, p.bio,
               case when lower(p.username) = v_user then 0
                    when strpos(lower(p.username), v_user) = 1 then 1 else 2 end as rank
        from public.profiles p
        where not public.ban_active(p.is_banned, p.banned_until)
          and (strpos(lower(p.username), v_user) > 0
               or strpos(public.norm(coalesce(p.display_name, '')), public.norm(v_q)) > 0)
        order by rank, p.username
        limit 5
      ) x), '[]'::jsonb),
    'tags', case when v_tag !~ '^[a-z0-9_]{2,30}$' then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('tag', y.tag, 'threads', y.n) order by y.n desc, y.tag)
      from (
        select m[2] as tag, count(distinct t.id) as n
        from (select * from public.threads where not hidden order by created_at desc limit 3000) t
        cross join lateral regexp_matches(public.norm(t.title || ' ' || t.body), '(^|[^a-z0-9_/&])#([a-z0-9_]{2,30})', 'g') as m
        where strpos(m[2], v_tag) = 1
        group by m[2]
        order by 2 desc, 1
        limit 5
      ) y), '[]'::jsonb) end
  );
end $$;

-- ---------- Permisos ----------

revoke all on function public.has_blocked(uuid, uuid) from public, anon, authenticated;
revoke all on function public.set_user_block(text, text) from public, anon, authenticated;
revoke all on function public.my_blocks() from public, anon, authenticated;
revoke all on function public.skip_blocked_notification() from public, anon, authenticated;
revoke all on function public.check_reply_block() from public, anon, authenticated;
revoke all on function public.toggle_thread_follow(uuid) from public, anon, authenticated;
revoke all on function public.my_thread_follows() from public, anon, authenticated;
revoke all on function public.notify_thread_followers() from public, anon, authenticated;
revoke all on function public.search_directory(text) from public, anon, authenticated;

grant execute on function public.search_directory(text) to anon, authenticated;
grant execute on function
  public.set_user_block(text, text),
  public.my_blocks(),
  public.toggle_thread_follow(uuid),
  public.my_thread_follows()
to authenticated;
