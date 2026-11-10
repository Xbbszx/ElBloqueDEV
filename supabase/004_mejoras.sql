-- Foropayos: edición, votos en respuestas, reacciones, encuestas de usuario,
-- imágenes, avatares, insignias, antispam y búsqueda indexada.
-- Ejecutar UNA vez en SQL Editor, después de 003_comunidad.sql.

create extension if not exists pg_trgm with schema extensions;

-- ---------- Tablas y columnas ----------

alter table public.profiles add column avatar_path text;
alter table public.threads add column edited_at timestamptz, add column image_path text;
alter table public.replies
  add column edited_at timestamptz,
  add column image_path text,
  add column score int not null default 0;
alter table public.polls add column thread_id uuid references public.threads (id) on delete cascade;
create unique index polls_thread_idx on public.polls (thread_id) where thread_id is not null;

create table public.reply_votes (
  reply_id uuid not null references public.replies (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  value smallint not null check (value in (-1, 1)),
  updated_at timestamptz not null default now(),
  primary key (reply_id, user_id)
);
create index reply_votes_user_idx on public.reply_votes (user_id, updated_at desc);

create table public.reactions (
  target_id uuid not null,
  thread_id uuid not null references public.threads (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  reaction text not null check (reaction in ('hilazo', 'salseo', 'risas')),
  created_at timestamptz not null default now(),
  primary key (target_id, user_id, reaction)
);
create index reactions_thread_idx on public.reactions (thread_id);
create index reactions_user_idx on public.reactions (user_id, created_at desc);

alter table public.reply_votes enable row level security;
alter table public.reactions enable row level security;
revoke all on table public.reply_votes from public, anon, authenticated;
revoke all on table public.reactions from public, anon, authenticated;

create index threads_search_idx on public.threads
  using gin (public.norm(title || ' ' || body) extensions.gin_trgm_ops);

-- ---------- Almacenamiento de imágenes ----------

-- Sin SVG a propósito: puede contener código.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 2097152, array['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

create function public.can_upload() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
begin
  return (select count(*) from storage.objects
          where bucket_id = 'media' and name like v_uid::text || '/%'
            and created_at > now() - interval '1 hour') < 20;
end $$;

create policy "media_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text and public.can_upload());
create policy "media_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "media_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- Ayudantes internos ----------

create function public.check_image(p_uid uuid, p_path text) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_path is null then return null; end if;
  if p_path !~ ('^' || p_uid::text || '/[0-9a-f-]{36}\.(jpg|png|webp|gif)$')
     or not exists (select 1 from storage.objects where bucket_id = 'media' and name = p_path) then
    raise exception 'INVALID_IMAGE' using errcode = 'P0001';
  end if;
  return p_path;
end $$;

-- Reglas de enlaces y, si p_dupes, de mensajes repetidos.
create function public.check_spam(p_uid uuid, p_text text, p_dupes boolean default true) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_links int := (select count(*) from regexp_matches(p_text, 'https?://|www\.', 'gi'));
  v_new boolean := (select created_at > now() - interval '24 hours' from public.profiles where id = p_uid);
begin
  if v_links > 5 then
    raise exception 'TOO_MANY_LINKS' using errcode = 'P0001';
  end if;
  if v_new and v_links > 1 then
    raise exception 'NEW_ACCOUNT_LINKS' using errcode = 'P0001';
  end if;
  if p_dupes and exists (
    select 1 from public.replies
    where author_id = p_uid and created_at > now() - interval '10 minutes' and body = btrim(p_text)
    union all
    select 1 from public.threads
    where author_id = p_uid and created_at > now() - interval '10 minutes' and body = btrim(p_text)
  ) then
    raise exception 'DUPLICATE' using errcode = 'P0001';
  end if;
end $$;

create function public.poll_json(p_poll bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_poll public.polls;
  v_mine bigint;
begin
  select * into v_poll from public.polls where id = p_poll;
  if v_poll.id is null then return null; end if;
  select option_id into v_mine from public.poll_votes where poll_id = p_poll and user_id = auth.uid();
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
      from public.poll_options o where o.poll_id = p_poll
    )
  );
end $$;

-- ---------- Publicar ----------

drop function public.create_thread(text, text, text);

create function public.create_thread(
  p_category text, p_title text, p_body text, p_image text default null, p_options text[] default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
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
  perform public.check_spam(v_uid, btrim(p_title) || ' ' || btrim(p_body), false);
  perform public.check_spam(v_uid, btrim(p_body), true);

  if p_options is not null then
    select coalesce(array_agg(btrim(o)), '{}') into v_opts from unnest(p_options) o;
    if cardinality(v_opts) not between 2 and 4
       or exists (select 1 from unnest(v_opts) o where char_length(o) not between 1 and 60) then
      raise exception 'INVALID_POLL' using errcode = 'P0001';
    end if;
  end if;

  insert into public.threads (category_id, author_id, title, body, image_path)
  values (p_category, v_uid, btrim(p_title), btrim(p_body), v_image)
  returning id into v_id;

  if v_opts is not null then
    insert into public.polls (question, active, thread_id) values (btrim(p_title), false, v_id)
    returning id into v_poll;
    insert into public.poll_options (poll_id, label, position)
    select v_poll, o, n from unnest(v_opts) with ordinality as t (o, n);
  end if;

  perform public.notify_mentions(v_uid, btrim(p_title) || ' ' || btrim(p_body), v_id, null, '{}'::uuid[]);
  return v_id;
end $$;

drop function public.create_reply(uuid, text, uuid);

create function public.create_reply(
  p_thread uuid, p_body text, p_quote uuid default null, p_image text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
  v_thread public.threads;
  v_quoted uuid;
  v_id uuid;
  v_skip uuid[] := '{}'::uuid[];
  v_image text := public.check_image(v_uid, p_image);
  v_max int := case when (select created_at > now() - interval '24 hours' from public.profiles where id = v_uid)
                    then 10 else 30 end;
begin
  select * into v_thread from public.threads where id = p_thread for update;
  if v_thread.id is null or (v_thread.hidden and not public.is_staff()) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_thread.locked and not public.is_staff() then
    raise exception 'LOCKED' using errcode = 'P0001';
  end if;
  if (select count(*) from public.replies
      where author_id = v_uid and created_at > now() - interval '1 hour') >= v_max then
    raise exception 'RATE_LIMIT' using errcode = 'P0001';
  end if;
  perform public.check_spam(v_uid, btrim(p_body), true);
  if p_quote is not null then
    select author_id into v_quoted from public.replies
      where id = p_quote and thread_id = p_thread and not hidden;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
  end if;

  insert into public.replies (thread_id, author_id, body, quote_id, image_path)
  values (p_thread, v_uid, btrim(p_body), p_quote, v_image)
  returning id into v_id;
  update public.threads set reply_count = reply_count + 1 where id = p_thread;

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

create function public.edit_post(p_kind text, p_id uuid, p_title text, p_body text) returns void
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
  perform public.check_spam(v_uid, coalesce(btrim(p_title) || ' ', '') || btrim(p_body), false);
  if p_kind = 'thread' then
    update public.threads set title = btrim(p_title), body = btrim(p_body), edited_at = now() where id = p_id;
  else
    update public.replies set body = btrim(p_body), edited_at = now() where id = p_id;
  end if;
end $$;

-- ---------- Votos, reacciones y encuestas ----------

create function public.vote_reply(p_reply uuid, p_value int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
  v_reply public.replies;
  v_old int;
  v_score int;
begin
  if p_value not in (-1, 0, 1) then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  select * into v_reply from public.replies where id = p_reply for update;
  if v_reply.id is null or v_reply.hidden then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if (select count(*) from public.reply_votes
      where user_id = v_uid and updated_at > now() - interval '1 hour') >= 200 then
    raise exception 'RATE_LIMIT' using errcode = 'P0001';
  end if;
  select value into v_old from public.reply_votes where reply_id = p_reply and user_id = v_uid;
  if p_value = 0 then
    delete from public.reply_votes where reply_id = p_reply and user_id = v_uid;
  else
    insert into public.reply_votes (reply_id, user_id, value) values (p_reply, v_uid, p_value)
    on conflict (reply_id, user_id) do update set value = excluded.value, updated_at = now();
  end if;
  update public.replies set score = score + p_value - coalesce(v_old, 0)
    where id = p_reply returning score into v_score;
  return jsonb_build_object('score', v_score, 'my_vote', p_value);
end $$;

create function public.toggle_reaction(p_thread uuid, p_target uuid, p_reaction text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
begin
  if p_reaction not in ('hilazo', 'salseo', 'risas') then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.threads where id = p_thread and not hidden)
     or (p_target <> p_thread and not exists (
       select 1 from public.replies where id = p_target and thread_id = p_thread and not hidden
     )) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  delete from public.reactions where target_id = p_target and user_id = v_uid and reaction = p_reaction;
  if found then return false; end if;
  if (select count(*) from public.reactions
      where user_id = v_uid and created_at > now() - interval '1 hour') >= 200 then
    raise exception 'RATE_LIMIT' using errcode = 'P0001';
  end if;
  insert into public.reactions (target_id, thread_id, user_id, reaction) values (p_target, p_thread, v_uid, p_reaction);
  return true;
end $$;

create function public.get_thread_extras(p_thread uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'poll', (select public.poll_json(p.id) from public.polls p where p.thread_id = t.id),
    'reactions', coalesce((
      select jsonb_agg(jsonb_build_object('target', x.target_id, 'reaction', x.reaction, 'n', x.n, 'mine', x.mine))
      from (
        select target_id, reaction, count(*) n, bool_or(user_id = auth.uid()) as mine
        from public.reactions where thread_id = t.id group by 1, 2
      ) x
    ), '[]'::jsonb)
  )
  from public.threads t
  where t.id = p_thread and (not t.hidden or public.is_staff());
$$;

create or replace function public.vote_poll(p_option bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
  v_poll bigint;
begin
  select o.poll_id into v_poll
  from public.poll_options o
  join public.polls p on p.id = o.poll_id
  left join public.threads t on t.id = p.thread_id
  where o.id = p_option and (p.active or (p.thread_id is not null and not t.hidden));
  if v_poll is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  insert into public.poll_votes (poll_id, option_id, user_id)
  values (v_poll, p_option, v_uid)
  on conflict (poll_id, user_id) do update set option_id = excluded.option_id;
  return public.poll_json(v_poll);
end $$;

-- ---------- Lecturas ----------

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
  edited_at timestamptz, image_path text, author_avatar text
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
           t.edited_at, t.image_path, p.avatar_path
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

drop function public.list_replies(uuid);

create function public.list_replies(p_thread uuid) returns table (
  id uuid, body text, created_at timestamptz, hidden boolean, author text, is_mine boolean,
  quote_id uuid, quote_author text, quote_excerpt text,
  score int, my_vote int, edited_at timestamptz, image_path text, author_avatar text
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.body, r.created_at, r.hidden,
         coalesce(p.username, 'Usuario eliminado'),
         coalesce(r.author_id = auth.uid(), false),
         r.quote_id,
         case when q.hidden then null else coalesce(qp.username, 'Usuario eliminado') end,
         case when q.hidden then null else left(q.body, 200) end,
         r.score, coalesce(v.value, 0)::int, r.edited_at, r.image_path, p.avatar_path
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

create or replace function public.get_profile(p_username text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with base as (
    select p.*,
      (select count(*) from public.threads t where t.author_id = p.id and not t.hidden) as n_threads,
      (select count(*) from public.replies r join public.threads t on t.id = r.thread_id
       where r.author_id = p.id and not r.hidden and not t.hidden) as n_replies,
      (select coalesce(sum(t.score), 0) from public.threads t where t.author_id = p.id and not t.hidden)
      + (select coalesce(sum(r.score), 0) from public.replies r where r.author_id = p.id and not r.hidden) as points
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

create function public.set_my_avatar(p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
begin
  update public.profiles set avatar_path = public.check_image(v_uid, p_path) where id = v_uid;
end $$;

create function public.search_users(p_prefix text) returns table (username text, avatar_path text)
language sql stable security definer set search_path = '' as $$
  select p.username, p.avatar_path
  from public.profiles p
  where p_prefix ~ '^[A-Za-z0-9_]{1,20}$'
    and lower(p.username) like replace(lower(p_prefix), '_', '\_') || '%'
    and not p.is_banned
  order by p.username
  limit 6;
$$;

create function public.sitemap_threads() returns table (id uuid, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select t.id, coalesce(t.edited_at, t.created_at)
  from public.threads t where not t.hidden
  order by t.created_at desc limit 5000;
$$;

-- ---------- Permisos ----------

revoke all on function public.can_upload() from public, anon, authenticated;
revoke all on function public.check_image(uuid, text) from public, anon, authenticated;
revoke all on function public.check_spam(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.poll_json(bigint) from public, anon, authenticated;
revoke all on function public.create_thread(text, text, text, text, text[]) from public, anon, authenticated;
revoke all on function public.create_reply(uuid, text, uuid, text) from public, anon, authenticated;
revoke all on function public.edit_post(text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.vote_reply(uuid, int) from public, anon, authenticated;
revoke all on function public.toggle_reaction(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.get_thread_extras(uuid) from public, anon, authenticated;
revoke all on function public.list_threads(text, text, text, int, int, uuid) from public, anon, authenticated;
revoke all on function public.trending_threads(text, int, text, int, int) from public, anon, authenticated;
revoke all on function public.list_replies(uuid) from public, anon, authenticated;
revoke all on function public.set_my_avatar(text) from public, anon, authenticated;
revoke all on function public.search_users(text) from public, anon, authenticated;
revoke all on function public.sitemap_threads() from public, anon, authenticated;

grant execute on function
  public.get_thread_extras(uuid),
  public.list_threads(text, text, text, int, int, uuid),
  public.trending_threads(text, int, text, int, int),
  public.list_replies(uuid),
  public.sitemap_threads()
to anon, authenticated;

grant execute on function
  public.can_upload(),
  public.create_thread(text, text, text, text, text[]),
  public.create_reply(uuid, text, uuid, text),
  public.edit_post(text, uuid, text, text),
  public.vote_reply(uuid, int),
  public.toggle_reaction(uuid, uuid, text),
  public.set_my_avatar(text),
  public.search_users(text)
to authenticated;
