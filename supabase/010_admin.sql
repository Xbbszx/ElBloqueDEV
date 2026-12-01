-- Foropayos: panel del equipo (admin.html).
--   · Resumen con la actividad de los últimos 14 días.
--   · Usuarios: buscar, ver su historial, suspender, readmitir y cambiar el rol.
--   · Historial de denuncias resueltas y registro de moderación legible.
--   · Mover hilos de mesa, encuesta de portada y anuncio fijo, sin SQL.
-- Ejecutar UNA vez en SQL Editor, después de 009_seguridad.sql.

-- ---------- Tablas y columnas ----------

alter table public.reports
  add column resolved_by uuid references public.profiles (id) on delete set null,
  add column resolved_at timestamptz;

create table public.announcements (
  id bigint generated always as identity primary key,
  body text not null check (char_length(body) between 3 and 280),
  tone text not null default 'info' check (tone in ('info', 'warn', 'party')),
  active boolean not null default true,
  ends_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index announcements_one_active_idx on public.announcements (active) where active;
alter table public.announcements enable row level security;
revoke all on table public.announcements from public, anon, authenticated;

create index mod_log_created_idx on public.mod_log (created_at desc);
create index profiles_created_idx on public.profiles (created_at desc);

-- ---------- Ayudantes ----------

create function public.require_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_staff();
begin
  if not exists (select 1 from public.profiles where id = v_uid and role = 'admin') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  return v_uid;
end $$;

-- Igual que en 009, pero apuntando quién y cuándo cierra cada denuncia.
create or replace function public.resolve_report(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_staff();
  v_r public.reports;
begin
  if p_status not in ('resolved', 'dismissed') then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  select * into v_r from public.reports where id = p_id;
  if v_r.id is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  update public.reports set status = p_status, resolved_by = v_uid, resolved_at = now()
    where status = 'open'
      and (id = p_id
           or (v_r.thread_id is not null and thread_id = v_r.thread_id)
           or (v_r.reply_id is not null and reply_id = v_r.reply_id));
  insert into public.mod_log (actor_id, action, target) values (v_uid, 'report:' || p_status, p_id);
end $$;

-- ---------- Resumen ----------

create function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Europe/Madrid')::date;
begin
  perform public.require_staff();
  return jsonb_build_object(
    'members', (select count(*) from public.profiles),
    'new_7d', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'active_7d', (select count(distinct x.uid) from (
        select author_id as uid from public.threads where created_at > now() - interval '7 days'
        union all select author_id from public.replies where created_at > now() - interval '7 days'
        union all select user_id from public.thread_votes where updated_at > now() - interval '7 days'
      ) x where x.uid is not null),
    'threads', (select count(*) from public.threads where not hidden),
    'replies', (select count(*) from public.replies where not hidden),
    'open_reports', (select count(distinct coalesce(thread_id, reply_id)) from public.reports where status = 'open'),
    'banned', (select count(*) from public.profiles where public.ban_active(is_banned, banned_until)),
    'auto_hidden_7d', (select count(*) from public.mod_log where action like '%:auto_hide' and created_at > now() - interval '7 days'),
    'days', (
      select jsonb_agg(jsonb_build_object(
        'day', d.day,
        'signups', (select count(*) from public.profiles p where (p.created_at at time zone 'Europe/Madrid')::date = d.day),
        'threads', (select count(*) from public.threads t where (t.created_at at time zone 'Europe/Madrid')::date = d.day),
        'replies', (select count(*) from public.replies r where (r.created_at at time zone 'Europe/Madrid')::date = d.day),
        'reports', (select count(*) from public.reports rp where (rp.created_at at time zone 'Europe/Madrid')::date = d.day)
      ) order by d.day)
      from (select (v_today - g)::date as day from generate_series(0, 13) g) d
    )
  );
end $$;

-- ---------- Usuarios ----------

-- p_filter: all, new (última semana), banned, staff o reported (con denuncias recibidas).
create function public.admin_users(
  p_q text default null, p_filter text default 'all', p_limit int default 30, p_offset int default 0
) returns table (
  id uuid, username text, display_name text, avatar_path text, role text,
  is_banned boolean, banned_until timestamptz, ban_reason text, created_at timestamptz,
  threads bigint, replies bigint, reports_against bigint, has_mfa boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := nullif(btrim(left(p_q, 40)), '');
begin
  perform public.require_staff();
  return query
    select p.id, p.username, p.display_name, p.avatar_path, p.role,
           public.ban_active(p.is_banned, p.banned_until), p.banned_until, p.ban_reason, p.created_at,
           c.n_threads, c.n_replies, c.n_reports,
           exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')
    from public.profiles p
    cross join lateral (
      select
        (select count(*) from public.threads t where t.author_id = p.id) as n_threads,
        (select count(*) from public.replies r where r.author_id = p.id) as n_replies,
        (select count(*) from public.reports rp
           left join public.threads t on t.id = rp.thread_id
           left join public.replies r on r.id = rp.reply_id
           where coalesce(t.author_id, r.author_id) = p.id) as n_reports
    ) c
    where (v_q is null
           or strpos(lower(p.username), lower(ltrim(v_q, '@'))) > 0
           or strpos(public.norm(coalesce(p.display_name, '')), public.norm(v_q)) > 0)
      and case coalesce(p_filter, 'all')
            when 'new' then p.created_at > now() - interval '7 days'
            when 'banned' then public.ban_active(p.is_banned, p.banned_until)
            when 'staff' then p.role in ('moderator', 'admin')
            when 'reported' then c.n_reports > 0
            else true
          end
    order by case when p_filter = 'reported' then c.n_reports end desc nulls last, p.created_at desc
    limit least(greatest(coalesce(p_limit, 30), 1), 100)
    offset least(greatest(coalesce(p_offset, 0), 0), 10000);
end $$;

-- Ficha de una persona: datos, últimos mensajes (también los ocultos), denuncias recibidas
-- y lo que el equipo ha hecho con ella o con sus mensajes.
create function public.admin_user(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_p public.profiles;
begin
  perform public.require_staff();
  select * into v_p from public.profiles where id = p_user;
  if v_p.id is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'id', v_p.id, 'username', v_p.username, 'display_name', v_p.display_name,
    'avatar_path', v_p.avatar_path, 'cover_path', v_p.cover_path, 'bio', v_p.bio,
    'role', v_p.role, 'created_at', v_p.created_at,
    'is_banned', public.ban_active(v_p.is_banned, v_p.banned_until),
    'banned_until', v_p.banned_until, 'ban_reason', v_p.ban_reason,
    'has_mfa', exists (select 1 from auth.mfa_factors f where f.user_id = v_p.id and f.status = 'verified'),
    'posts', coalesce((select jsonb_agg(x order by x.created_at desc) from (
        select 'thread' as kind, t.id, t.id as thread_id, coalesce(nullif(t.title, ''), left(t.body, 140)) as text,
               t.hidden, t.created_at, t.score
        from public.threads t where t.author_id = p_user
        union all
        select 'reply', r.id, r.thread_id, left(r.body, 140), r.hidden, r.created_at, r.score
        from public.replies r where r.author_id = p_user
        order by created_at desc limit 20
      ) x), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(x order by x.created_at desc) from (
        select rp.reason, rp.details, rp.status, rp.created_at,
               coalesce(pr.username, 'Usuario eliminado') as reporter,
               left(coalesce(nullif(t.title, ''), t.body, r.body), 140) as excerpt
        from public.reports rp
        left join public.threads t on t.id = rp.thread_id
        left join public.replies r on r.id = rp.reply_id
        left join public.profiles pr on pr.id = rp.reporter_id
        where coalesce(t.author_id, r.author_id) = p_user
        order by rp.created_at desc limit 20
      ) x), '[]'::jsonb),
    'log', coalesce((select jsonb_agg(x order by x.created_at desc) from (
        select l.action, l.details, l.created_at, coalesce(a.username, 'Automático') as actor
        from public.mod_log l left join public.profiles a on a.id = l.actor_id
        where l.target = p_user
           or l.target in (select t.id from public.threads t where t.author_id = p_user)
           or l.target in (select r.id from public.replies r where r.author_id = p_user)
        order by l.created_at desc limit 30
      ) x), '[]'::jsonb)
  );
end $$;

-- Solo la administración cambia roles, y nunca el suyo (para no quedarse fuera sin querer).
create function public.set_user_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_admin();
begin
  if p_role not in ('user', 'moderator', 'admin') then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  if p_user = v_uid then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  update public.profiles set role = p_role where id = p_user;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  insert into public.mod_log (actor_id, action, target, details) values (v_uid, 'user:role', p_user, p_role);
end $$;

-- ---------- Denuncias y registro ----------

create function public.report_history(p_status text default null, p_limit int default 30, p_offset int default 0)
returns table (
  id uuid, kind text, content_id uuid, thread_id uuid, excerpt text, reason text, details text,
  status text, created_at timestamptz, resolved_at timestamptz, reporter text, author text, resolver text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff();
  return query
    select rp.id,
           case when rp.thread_id is not null then 'thread' else 'reply' end,
           coalesce(rp.thread_id, rp.reply_id),
           coalesce(rp.thread_id, r.thread_id),
           left(coalesce(nullif(t.title, ''), t.body, r.body), 200),
           rp.reason, rp.details, rp.status, rp.created_at, rp.resolved_at,
           coalesce(pr.username, 'Usuario eliminado'),
           coalesce(pa.username, 'Usuario eliminado'),
           ps.username
    from public.reports rp
    left join public.threads t on t.id = rp.thread_id
    left join public.replies r on r.id = rp.reply_id
    left join public.profiles pr on pr.id = rp.reporter_id
    left join public.profiles pa on pa.id = coalesce(t.author_id, r.author_id)
    left join public.profiles ps on ps.id = rp.resolved_by
    where rp.status <> 'open' and (p_status is null or rp.status = p_status)
    order by rp.resolved_at desc nulls last, rp.created_at desc
    limit least(greatest(coalesce(p_limit, 30), 1), 100)
    offset least(greatest(coalesce(p_offset, 0), 0), 10000);
end $$;

-- p_action filtra por el principio de la acción: user, thread, reply, report, term, poll, announce, avatar, cover.
create function public.mod_log_list(p_action text default null, p_limit int default 50, p_offset int default 0)
returns table (id bigint, created_at timestamptz, actor text, action text, target uuid, target_label text, details text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff();
  if p_action is not null and p_action !~ '^[a-z_]{1,20}$' then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  return query
    select l.id, l.created_at, a.username, l.action, l.target,
           coalesce(
             (select '@' || p.username from public.profiles p where p.id = l.target),
             (select coalesce(nullif(t.title, ''), left(t.body, 80)) from public.threads t where t.id = l.target),
             (select left(r.body, 80) from public.replies r where r.id = l.target),
             (select left(coalesce(nullif(t.title, ''), t.body, r.body), 80)
                from public.reports rp
                left join public.threads t on t.id = rp.thread_id
                left join public.replies r on r.id = rp.reply_id
                where rp.id = l.target)
           ),
           l.details
    from public.mod_log l
    left join public.profiles a on a.id = l.actor_id
    where p_action is null or split_part(l.action, ':', 1) = p_action
    order by l.id desc
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
    offset least(greatest(coalesce(p_offset, 0), 0), 10000);
end $$;

-- ---------- Contenido ----------

create function public.move_thread(p_thread uuid, p_category text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_staff();
  v_old text;
begin
  if not exists (select 1 from public.categories where id = p_category) then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  select category_id into v_old from public.threads where id = p_thread for update;
  if v_old is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  update public.threads set category_id = p_category where id = p_thread;
  insert into public.mod_log (actor_id, action, target, details)
  values (v_uid, 'thread:move', p_thread, v_old || ' → ' || p_category);
end $$;

-- Encuestas de portada (las que no pertenecen a ningún hilo).
create function public.admin_polls() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'question', p.question, 'active', p.active,
      'options', (select jsonb_agg(jsonb_build_object(
          'id', o.id, 'label', o.label,
          'votes', (select count(*) from public.poll_votes v where v.option_id = o.id)) order by o.position)
        from public.poll_options o where o.poll_id = p.id)
    ) order by p.active desc, p.id desc)
    from (select * from public.polls where thread_id is null order by active desc, id desc limit 20) p
  ), '[]'::jsonb);
end $$;

create function public.create_front_poll(p_question text, p_options text[], p_activate boolean default true)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_staff();
  v_q text := btrim(coalesce(p_question, ''));
  v_opts text[];
  v_id bigint;
begin
  select coalesce(array_agg(btrim(o)), '{}') into v_opts from unnest(coalesce(p_options, '{}')) o;
  if char_length(v_q) not between 5 and 140
     or cardinality(v_opts) not between 2 and 6
     or exists (select 1 from unnest(v_opts) o where char_length(o) not between 1 and 60) then
    raise exception 'INVALID_POLL' using errcode = 'P0001';
  end if;
  if p_activate then
    update public.polls set active = false where active;
  end if;
  insert into public.polls (question, active) values (v_q, coalesce(p_activate, false)) returning id into v_id;
  insert into public.poll_options (poll_id, label, position)
  select v_id, o, n from unnest(v_opts) with ordinality as t (o, n);
  insert into public.mod_log (actor_id, action, details) values (v_uid, 'poll:create', v_q);
  return v_id;
end $$;

-- p_id nulo = quitar la encuesta de portada.
create function public.set_active_poll(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_staff();
begin
  if p_id is not null and not exists (select 1 from public.polls where id = p_id and thread_id is null) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  update public.polls set active = false where active;
  if p_id is not null then
    update public.polls set active = true where id = p_id;
  end if;
  insert into public.mod_log (actor_id, action, details)
  values (v_uid, case when p_id is null then 'poll:clear' else 'poll:activate' end, p_id::text);
end $$;

-- ---------- Anuncio fijo ----------

create function public.active_announcement() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'body', a.body, 'tone', a.tone, 'ends_at', a.ends_at)
  from public.announcements a
  where a.active and (a.ends_at is null or a.ends_at > now())
  limit 1;
$$;

-- p_hours nulo = hasta que se quite a mano.
create function public.set_announcement(p_body text, p_tone text default 'info', p_hours int default null)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_staff();
  v_body text := btrim(coalesce(p_body, ''));
  v_id bigint;
begin
  if char_length(v_body) not between 3 and 280 or v_body ~ '[[:cntrl:]]'
     or coalesce(p_tone, 'info') not in ('info', 'warn', 'party')
     or (p_hours is not null and p_hours not between 1 and 720) then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  update public.announcements set active = false where active;
  insert into public.announcements (body, tone, ends_at, created_by)
  values (v_body, coalesce(p_tone, 'info'), case when p_hours is not null then now() + make_interval(hours => p_hours) end, v_uid)
  returning id into v_id;
  insert into public.mod_log (actor_id, action, details) values (v_uid, 'announce:set', v_body);
  return v_id;
end $$;

create function public.clear_announcement() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_staff();
begin
  update public.announcements set active = false where active;
  insert into public.mod_log (actor_id, action) values (v_uid, 'announce:clear');
end $$;

-- ---------- Permisos ----------

revoke all on function public.require_admin() from public, anon, authenticated;
revoke all on function public.admin_overview() from public, anon, authenticated;
revoke all on function public.admin_users(text, text, int, int) from public, anon, authenticated;
revoke all on function public.admin_user(uuid) from public, anon, authenticated;
revoke all on function public.set_user_role(uuid, text) from public, anon, authenticated;
revoke all on function public.report_history(text, int, int) from public, anon, authenticated;
revoke all on function public.mod_log_list(text, int, int) from public, anon, authenticated;
revoke all on function public.move_thread(uuid, text) from public, anon, authenticated;
revoke all on function public.admin_polls() from public, anon, authenticated;
revoke all on function public.create_front_poll(text, text[], boolean) from public, anon, authenticated;
revoke all on function public.set_active_poll(bigint) from public, anon, authenticated;
revoke all on function public.active_announcement() from public, anon, authenticated;
revoke all on function public.set_announcement(text, text, int) from public, anon, authenticated;
revoke all on function public.clear_announcement() from public, anon, authenticated;

grant execute on function public.active_announcement() to anon, authenticated;

grant execute on function
  public.admin_overview(),
  public.admin_users(text, text, int, int),
  public.admin_user(uuid),
  public.set_user_role(uuid, text),
  public.report_history(text, int, int),
  public.mod_log_list(text, int, int),
  public.move_thread(uuid, text),
  public.admin_polls(),
  public.create_front_poll(text, text[], boolean),
  public.set_active_poll(bigint),
  public.set_announcement(text, text, int),
  public.clear_announcement()
to authenticated;
