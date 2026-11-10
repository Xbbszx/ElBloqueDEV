-- Foropayos: nombre visible separado del @usuario y perfil personalizable.
-- Ejecutar UNA vez en SQL Editor, después de 005_social.sql.

alter table public.profiles
  add column display_name text check (display_name ~ '^[^[:cntrl:]]{1,40}$' and btrim(display_name) = display_name),
  add column pronouns text check (pronouns ~ '^[^[:cntrl:]]{1,20}$'),
  add column location text check (location ~ '^[^[:cntrl:]]{1,40}$'),
  add column website text check (char_length(website) <= 200 and website ~ '^https?://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:[0-9]{1,5})?(/[^[:space:]<>"'']*)?$'),
  add column accent text check (accent in ('sky', 'lilac', 'orange', 'lime', 'pink', 'mustard', 'teal', 'tomato')),
  add column cover_path text;

-- ---------- Alta: nombre visible opcional ----------

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(new.raw_user_meta_data ->> 'username');
  v_display text := btrim(new.raw_user_meta_data ->> 'display_name');
begin
  if v_name is null or v_name !~ '^[A-Za-z0-9_]{3,20}$' then
    raise exception 'INVALID_USERNAME' using errcode = 'P0001';
  end if;
  if lower(v_name) in ('admin', 'administrador', 'moderador', 'moderator', 'foropayos', 'soporte', 'staff', 'root') then
    raise exception 'USERNAME_TAKEN' using errcode = 'P0001';
  end if;
  -- Un nombre visible no válido no impide el alta: simplemente se queda vacío.
  if v_display is null or v_display !~ '^[^[:cntrl:]]{1,40}$' then
    v_display := null;
  end if;
  insert into public.profiles (id, username, display_name) values (new.id, v_name, v_display);
  return new;
exception when unique_violation then
  raise exception 'USERNAME_TAKEN' using errcode = 'P0001';
end $$;

-- ---------- Edición del perfil ----------

create function public.set_my_profile(
  p_display_name text, p_bio text, p_pronouns text, p_location text, p_website text, p_accent text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
  v_display text := nullif(btrim(p_display_name), '');
  v_bio text := nullif(btrim(p_bio), '');
  v_pronouns text := nullif(btrim(p_pronouns), '');
  v_location text := nullif(btrim(p_location), '');
  v_website text := nullif(btrim(p_website), '');
  v_accent text := nullif(btrim(p_accent), '');
begin
  if v_display is not null and v_display !~ '^[^[:cntrl:]]{1,40}$' then
    raise exception 'INVALID_NAME' using errcode = 'P0001';
  end if;
  if v_website is not null and (char_length(v_website) > 200
     or v_website !~ '^https?://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:[0-9]{1,5})?(/[^[:space:]<>"'']*)?$') then
    raise exception 'INVALID_WEBSITE' using errcode = 'P0001';
  end if;
  if v_accent is not null and v_accent not in ('sky', 'lilac', 'orange', 'lime', 'pink', 'mustard', 'teal', 'tomato') then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  if (v_pronouns is not null and v_pronouns !~ '^[^[:cntrl:]]{1,20}$')
     or (v_location is not null and v_location !~ '^[^[:cntrl:]]{1,40}$')
     or char_length(v_bio) > 160 then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  update public.profiles
    set display_name = v_display, bio = v_bio, pronouns = v_pronouns,
        location = v_location, website = v_website, accent = v_accent
    where id = v_uid;
end $$;

create function public.set_my_cover(p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
begin
  update public.profiles set cover_path = public.check_image(v_uid, p_path) where id = v_uid;
end $$;

create or replace function public.me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('username', username, 'display_name', display_name, 'avatar_path', avatar_path,
                            'role', role, 'is_banned', is_banned)
  from public.profiles where id = auth.uid();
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
    'display_name', b.display_name,
    'role', b.role,
    'bio', b.bio,
    'pronouns', b.pronouns,
    'location', b.location,
    'website', b.website,
    'accent', b.accent,
    'avatar_path', b.avatar_path,
    'cover_path', b.cover_path,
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

-- ---------- Listados con nombre visible ----------

drop function public.list_threads(text, text, text, int, int, uuid);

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
  author text, is_mine boolean, my_vote int,
  edited_at timestamptz, image_path text, author_avatar text, author_name text
)
language sql stable security definer set search_path = '' as $$
  select t.id, t.category_id, t.title, t.body, t.created_at,
         t.pinned, t.locked, t.hidden, t.score, t.reply_count,
         coalesce(p.username, 'Usuario eliminado'),
         coalesce(t.author_id = auth.uid(), false),
         coalesce(v.value, 0)::int,
         t.edited_at, t.image_path, p.avatar_path, p.display_name
  from public.threads t
  left join public.profiles p on p.id = t.author_id
  left join public.thread_votes v on v.thread_id = t.id and v.user_id = auth.uid()
  where (not t.hidden or public.is_staff())
    and (p_thread is null or t.id = p_thread)
    and (p_category is null or t.category_id = p_category)
    and (nullif(btrim(p_q), '') is null
         or public.norm(t.title || ' ' || t.body) like
            '%' || replace(replace(replace(public.norm(btrim(left(p_q, 80))), '\', '\\'), '%', '\%'), '_', '\_') || '%')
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

drop function public.trending_threads(text, int, text, int, int);

create function public.trending_threads(
  p_mode text default 'trend',
  p_hours int default 168,
  p_tag text default null,
  p_limit int default 20,
  p_offset int default 0
) returns table (
  id uuid, category_id text, title text, body text, created_at timestamptz,
  pinned boolean, locked boolean, hidden boolean, score int, reply_count int,
  author text, is_mine boolean, my_vote int,
  edited_at timestamptz, image_path text, author_avatar text, author_name text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_hours int := case when p_hours in (24, 168, 720) then p_hours else 168 end;
  v_tag text := public.norm(ltrim(btrim(p_tag), '#'));
begin
  if p_tag is not null and v_tag !~ '^[a-z0-9_]{2,30}$' then
    return;
  end if;
  return query
    select t.id, t.category_id, t.title, t.body, t.created_at,
           t.pinned, t.locked, t.hidden, t.score, t.reply_count,
           coalesce(p.username, 'Usuario eliminado'),
           coalesce(t.author_id = auth.uid(), false),
           coalesce(v.value, 0)::int,
           t.edited_at, t.image_path, p.avatar_path, p.display_name
    from public.threads t
    left join public.profiles p on p.id = t.author_id
    left join public.thread_votes v on v.thread_id = t.id and v.user_id = auth.uid()
    where not t.hidden
      and t.created_at > now() - make_interval(hours => v_hours)
      and (v_tag is null
           or public.norm(t.title || ' ' || t.body) ~ ('(^|[^a-z0-9_/&])#' || v_tag || '($|[^a-z0-9_])'))
    order by
      case p_mode
        when 'replies' then t.reply_count::double precision
        when 'votes' then t.score::double precision
        when 'recent' then extract(epoch from t.created_at)::double precision
        else (greatest(t.score, -5) + t.reply_count * 3 + 1)
             / power(extract(epoch from now() - t.created_at) / 3600 + 2, 1.2)
      end desc,
      t.created_at desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
    offset least(greatest(coalesce(p_offset, 0), 0), 5000);
end $$;

drop function public.feed_threads(text, int, int);

create function public.feed_threads(p_feed text, p_limit int default 20, p_offset int default 0)
returns table (
  id uuid, category_id text, title text, body text, created_at timestamptz,
  pinned boolean, locked boolean, hidden boolean, score int, reply_count int,
  author text, is_mine boolean, my_vote int,
  edited_at timestamptz, image_path text, author_avatar text, author_name text
)
language sql stable security definer set search_path = '' as $$
  select t.id, t.category_id, t.title, t.body, t.created_at,
         t.pinned, t.locked, t.hidden, t.score, t.reply_count,
         coalesce(p.username, 'Usuario eliminado'),
         coalesce(t.author_id = auth.uid(), false),
         coalesce(v.value, 0)::int,
         t.edited_at, t.image_path, p.avatar_path, p.display_name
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

drop function public.list_replies(uuid);

create function public.list_replies(p_thread uuid) returns table (
  id uuid, body text, created_at timestamptz, hidden boolean, author text, is_mine boolean,
  quote_id uuid, quote_author text, quote_excerpt text,
  score int, my_vote int, edited_at timestamptz, image_path text, author_avatar text,
  author_name text, quote_author_name text
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.body, r.created_at, r.hidden,
         coalesce(p.username, 'Usuario eliminado'),
         coalesce(r.author_id = auth.uid(), false),
         r.quote_id,
         case when q.hidden then null else coalesce(qp.username, 'Usuario eliminado') end,
         case when q.hidden then null else left(q.body, 200) end,
         r.score, coalesce(v.value, 0)::int, r.edited_at, r.image_path, p.avatar_path,
         p.display_name,
         case when q.hidden then null else qp.display_name end
  from public.replies r
  join public.threads t on t.id = r.thread_id
  left join public.profiles p on p.id = r.author_id
  left join public.replies q on q.id = r.quote_id
  left join public.profiles qp on qp.id = q.author_id
  left join public.reply_votes v on v.reply_id = r.id and v.user_id = auth.uid()
  where r.thread_id = p_thread
    and (public.is_staff() or (not r.hidden and not t.hidden))
  order by r.created_at
  limit 500;
$$;

drop function public.list_notifications();

create function public.list_notifications() returns table (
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
  order by n.created_at desc
  limit 30;
$$;

drop function public.weekly_leaders();

create function public.weekly_leaders() returns table (username text, points bigint, display_name text, avatar_path text)
language sql stable security definer set search_path = '' as $$
  select p.username, sum(x.pts)::bigint, p.display_name, p.avatar_path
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
  group by p.username, p.display_name, p.avatar_path
  having sum(x.pts) > 0
  order by 2 desc, 1
  limit 5;
$$;

drop function public.who_to_follow();

create function public.who_to_follow() returns table (username text, avatar_path text, bio text, display_name text)
language sql stable security definer set search_path = '' as $$
  select p.username, p.avatar_path, p.bio, p.display_name
  from public.profiles p
  where p.id <> auth.uid() and not p.is_banned
    and not exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.followed_id = p.id)
  order by (select count(*) from public.threads t
            where t.author_id = p.id and not t.hidden and t.created_at > now() - interval '30 days') desc,
           p.created_at desc
  limit 3;
$$;

drop function public.search_users(text);

-- Busca por @usuario o por nombre visible.
create function public.search_users(p_prefix text) returns table (username text, avatar_path text, display_name text)
language sql stable security definer set search_path = '' as $$
  select p.username, p.avatar_path, p.display_name
  from public.profiles p
  where p_prefix ~ '^[A-Za-z0-9_]{1,20}$'
    and (lower(p.username) like replace(lower(p_prefix), '_', '\_') || '%'
         or public.norm(coalesce(p.display_name, '')) like replace(public.norm(p_prefix), '_', '\_') || '%')
    and not p.is_banned
  order by (lower(p.username) like replace(lower(p_prefix), '_', '\_') || '%') desc, p.username
  limit 6;
$$;

-- ---------- Permisos ----------

revoke all on function public.set_my_profile(text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.set_my_cover(text) from public, anon, authenticated;
revoke all on function public.list_threads(text, text, text, int, int, uuid) from public, anon, authenticated;
revoke all on function public.trending_threads(text, int, text, int, int) from public, anon, authenticated;
revoke all on function public.feed_threads(text, int, int) from public, anon, authenticated;
revoke all on function public.list_replies(uuid) from public, anon, authenticated;
revoke all on function public.list_notifications() from public, anon, authenticated;
revoke all on function public.weekly_leaders() from public, anon, authenticated;
revoke all on function public.who_to_follow() from public, anon, authenticated;
revoke all on function public.search_users(text) from public, anon, authenticated;

grant execute on function
  public.list_threads(text, text, text, int, int, uuid),
  public.trending_threads(text, int, text, int, int),
  public.list_replies(uuid),
  public.weekly_leaders()
to anon, authenticated;

grant execute on function
  public.set_my_profile(text, text, text, text, text, text),
  public.set_my_cover(text),
  public.feed_threads(text, int, int),
  public.list_notifications(),
  public.who_to_follow(),
  public.search_users(text)
to authenticated;
