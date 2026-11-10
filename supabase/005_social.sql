-- Foropayos: publicaciones rápidas sin título, seguir a usuarios, guardados y sugerencias.
-- Ejecutar UNA vez en SQL Editor, después de 004_mejoras.sql.

-- ---------- Título opcional ----------

alter table public.threads drop constraint threads_title_check;
alter table public.threads add constraint threads_title_check
  check (title = '' or char_length(title) between 5 and 120);

create or replace function public.create_thread(
  p_category text, p_title text, p_body text, p_image text default null, p_options text[] default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
  v_title text := btrim(coalesce(p_title, ''));
  v_id uuid;
  v_poll bigint;
  v_image text := public.check_image(v_uid, p_image);
  v_opts text[];
begin
  if (select count(*) from public.threads
      where author_id = v_uid and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'RATE_LIMIT' using errcode = 'P0001';
  end if;
  if (select created_at > now() - interval '24 hours' from public.profiles where id = v_uid)
     and (select count(*) from public.threads
          where author_id = v_uid and created_at > now() - interval '24 hours') >= 3 then
    raise exception 'NEW_ACCOUNT_LIMIT' using errcode = 'P0001';
  end if;
  perform public.check_spam(v_uid, v_title || ' ' || btrim(p_body), false);
  perform public.check_spam(v_uid, btrim(p_body), true);

  if p_options is not null then
    select coalesce(array_agg(btrim(o)), '{}') into v_opts from unnest(p_options) o;
    if cardinality(v_opts) not between 2 and 4
       or exists (select 1 from unnest(v_opts) o where char_length(o) not between 1 and 60) then
      raise exception 'INVALID_POLL' using errcode = 'P0001';
    end if;
  end if;

  insert into public.threads (category_id, author_id, title, body, image_path)
  values (p_category, v_uid, v_title, btrim(p_body), v_image)
  returning id into v_id;

  if v_opts is not null then
    insert into public.polls (question, active, thread_id)
    values (coalesce(nullif(v_title, ''), left(btrim(p_body), 120)), false, v_id)
    returning id into v_poll;
    insert into public.poll_options (poll_id, label, position)
    select v_poll, o, n from unnest(v_opts) with ordinality as t (o, n);
  end if;

  perform public.notify_mentions(v_uid, v_title || ' ' || btrim(p_body), v_id, null, '{}'::uuid[]);
  return v_id;
end $$;

create or replace function public.edit_post(p_kind text, p_id uuid, p_title text, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
  v_thread uuid;
begin
  if p_kind = 'thread' then
    v_thread := p_id;
  elsif p_kind = 'reply' then
    select thread_id into v_thread from public.replies where id = p_id and author_id = v_uid and not hidden;
  else
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  if v_thread is null or (p_kind = 'thread' and not exists (
    select 1 from public.threads where id = p_id and author_id = v_uid and not hidden
  )) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if (select locked from public.threads where id = v_thread) and not public.is_staff() then
    raise exception 'LOCKED' using errcode = 'P0001';
  end if;
  perform public.check_spam(v_uid, btrim(coalesce(p_title, '')) || ' ' || btrim(p_body), false);
  if p_kind = 'thread' then
    update public.threads set title = btrim(coalesce(p_title, '')), body = btrim(p_body), edited_at = now() where id = p_id;
  else
    update public.replies set body = btrim(p_body), edited_at = now() where id = p_id;
  end if;
end $$;

-- ---------- Seguir ----------

create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followed_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);
create index follows_followed_idx on public.follows (followed_id);

create table public.bookmarks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  thread_id uuid not null references public.threads (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, thread_id)
);

alter table public.follows enable row level security;
alter table public.bookmarks enable row level security;
revoke all on table public.follows from public, anon, authenticated;
revoke all on table public.bookmarks from public, anon, authenticated;

-- Los avisos de seguidor no van ligados a ningún hilo.
alter table public.notifications alter column thread_id drop not null;
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('reply', 'quote', 'mention', 'vote', 'follow'));
create unique index notifications_follow_once_idx on public.notifications (user_id, actor_id) where kind = 'follow';

create function public.follow_user(p_username text, p_follow boolean) returns boolean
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

-- ---------- Guardados ----------

create function public.toggle_bookmark(p_thread uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
begin
  delete from public.bookmarks where user_id = v_uid and thread_id = p_thread;
  if found then return false; end if;
  if not exists (select 1 from public.threads where id = p_thread and not hidden) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if (select count(*) from public.bookmarks where user_id = v_uid) >= 1000 then
    raise exception 'RATE_LIMIT' using errcode = 'P0001';
  end if;
  insert into public.bookmarks (user_id, thread_id) values (v_uid, p_thread);
  return true;
end $$;

create function public.my_bookmarks() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select thread_id from public.bookmarks where user_id = auth.uid() order by created_at desc limit 1000;
$$;

-- ---------- Feeds personales ----------

create function public.feed_threads(p_feed text, p_limit int default 20, p_offset int default 0)
returns table (
  id uuid, category_id text, title text, body text, created_at timestamptz,
  pinned boolean, locked boolean, hidden boolean, score int, reply_count int,
  author text, is_mine boolean, my_vote int,
  edited_at timestamptz, image_path text, author_avatar text
)
language sql stable security definer set search_path = '' as $$
  select t.id, t.category_id, t.title, t.body, t.created_at,
         t.pinned, t.locked, t.hidden, t.score, t.reply_count,
         coalesce(p.username, 'Usuario eliminado'),
         coalesce(t.author_id = auth.uid(), false),
         coalesce(v.value, 0)::int,
         t.edited_at, t.image_path, p.avatar_path
  from public.threads t
  left join public.profiles p on p.id = t.author_id
  left join public.thread_votes v on v.thread_id = t.id and v.user_id = auth.uid()
  left join public.bookmarks b on b.thread_id = t.id and b.user_id = auth.uid()
  where not t.hidden and auth.uid() is not null
    and ((p_feed = 'following' and t.author_id in (select followed_id from public.follows where follower_id = auth.uid()))
      or (p_feed = 'saved' and b.user_id is not null))
  order by case when p_feed = 'saved' then b.created_at else t.created_at end desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset least(greatest(coalesce(p_offset, 0), 0), 5000);
$$;

create function public.who_to_follow() returns table (username text, avatar_path text, bio text)
language sql stable security definer set search_path = '' as $$
  select p.username, p.avatar_path, p.bio
  from public.profiles p
  where p.id <> auth.uid() and not p.is_banned
    and not exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.followed_id = p.id)
  order by (select count(*) from public.threads t
            where t.author_id = p.id and not t.hidden and t.created_at > now() - interval '30 days') desc,
           p.created_at desc
  limit 3;
$$;

-- ---------- Lecturas actualizadas ----------

create or replace function public.list_notifications() returns table (
  id uuid, kind text, actor text, thread_id uuid, reply_id uuid,
  thread_title text, excerpt text, is_read boolean, created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select n.id, n.kind, coalesce(a.username, 'Usuario eliminado'), n.thread_id, n.reply_id,
         coalesce(nullif(t.title, ''), left(t.body, 80)), left(coalesce(r.body, t.body), 100),
         n.read_at is not null, n.created_at
  from public.notifications n
  left join public.threads t on t.id = n.thread_id
  left join public.replies r on r.id = n.reply_id
  left join public.profiles a on a.id = n.actor_id
  where n.user_id = auth.uid()
    and (n.thread_id is null or not t.hidden)
    and (r.id is null or not r.hidden)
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
    and (r.id is null or not r.hidden);
$$;

create or replace function public.get_profile(p_username text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with base as (
    select p.*,
      (select count(*) from public.threads t where t.author_id = p.id and not t.hidden) as n_threads,
      (select count(*) from public.replies r join public.threads t on t.id = r.thread_id
       where r.author_id = p.id and not r.hidden and not t.hidden) as n_replies,
      (select coalesce(sum(t.score), 0) from public.threads t where t.author_id = p.id and not t.hidden)
      + (select coalesce(sum(r.score), 0) from public.replies r where r.author_id = p.id and not r.hidden) as points,
      (select count(*) from public.follows f where f.followed_id = p.id) as n_followers,
      (select count(*) from public.follows f where f.follower_id = p.id) as n_following
    from public.profiles p
    where lower(p.username) = lower(p_username)
  )
  select jsonb_build_object(
    'username', b.username,
    'role', b.role,
    'bio', b.bio,
    'avatar_path', b.avatar_path,
    'created_at', b.created_at,
    'is_me', coalesce(b.id = auth.uid(), false),
    'threads', b.n_threads,
    'replies', b.n_replies,
    'points', b.points,
    'followers', b.n_followers,
    'following', b.n_following,
    'is_following', exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.followed_id = b.id),
    'badges', to_jsonb(array_remove(array[
      case when (select count(*) from public.profiles x where x.created_at < b.created_at) < 100 then 'fundador' end,
      case when b.created_at < now() - interval '30 days' then 'habitual' end,
      case when b.n_threads >= 10 then 'abridor' end,
      case when b.n_replies >= 100 then 'tertuliano' end,
      case when b.points >= 500 then 'dueno' end
    ], null))
  )
  from base b;
$$;

-- ---------- Permisos ----------

revoke all on function public.follow_user(text, boolean) from public, anon, authenticated;
revoke all on function public.toggle_bookmark(uuid) from public, anon, authenticated;
revoke all on function public.my_bookmarks() from public, anon, authenticated;
revoke all on function public.feed_threads(text, int, int) from public, anon, authenticated;
revoke all on function public.who_to_follow() from public, anon, authenticated;

grant execute on function
  public.follow_user(text, boolean),
  public.toggle_bookmark(uuid),
  public.my_bookmarks(),
  public.feed_threads(text, int, int),
  public.who_to_follow()
to authenticated;
