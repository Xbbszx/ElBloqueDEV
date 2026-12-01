-- Foropayos: seguridad y privacidad.
--   · Verificación en dos pasos: obligatoria para moderar y respetada en toda la web.
--   · Suspensiones temporales con motivo.
--   · Ocultación automática por denuncias de varias cuentas.
--   · Filtro de palabras y dominios.
--   · Fotos: el autor y el equipo pueden borrarlas de verdad.
--   · Descarga de mis datos (RGPD).
-- Ejecutar UNA vez en SQL Editor, después de 008_encuestas.sql.

-- Comprobación previa: si esto falla, no se aplica nada del archivo.
do $$ begin perform 1 from auth.mfa_factors limit 1; end $$;

-- ---------- Tablas y columnas ----------

alter table public.profiles
  add column banned_until timestamptz,
  add column ban_reason text check (char_length(ban_reason) <= 200);
alter table public.mod_log add column details text;

create table public.blocked_terms (
  term text primary key check (char_length(term) between 2 and 100),
  kind text not null check (kind in ('word', 'domain')),
  created_at timestamptz not null default now()
);
alter table public.blocked_terms enable row level security;
revoke all on table public.blocked_terms from public, anon, authenticated;

-- Se guardan normalizadas, también si se añaden a mano desde SQL Editor:
-- palabras sin tildes ni signos y dominios sin «https://» ni «www.».
create function public.normalize_blocked_term() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.kind = 'domain' then
    new.term := regexp_replace(lower(btrim(new.term)), '^(https?://)?(www\.)?([^/:?#[:space:]]+).*$', '\3');
    if new.term !~ '^([a-z0-9-]+\.)+[a-z]{2,}$' then
      raise exception 'INVALID' using errcode = 'P0001';
    end if;
  else
    new.term := btrim(regexp_replace(public.norm(new.term), '[^a-z0-9]+', ' ', 'g'));
  end if;
  return new;
end $$;

create trigger blocked_terms_normalize
  before insert or update on public.blocked_terms
  for each row execute function public.normalize_blocked_term();

-- ---------- Ayudantes internos ----------

-- Una suspensión con fecha de fin deja de valer sola al llegar esa fecha.
create function public.ban_active(p_banned boolean, p_until timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select p_banned and (p_until is null or p_until > now());
$$;

-- Quien tiene la verificación en dos pasos activada y aún no ha metido el código.
create function public.mfa_pending(p_uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
     and exists (select 1 from auth.mfa_factors f where f.user_id = p_uid and f.status = 'verified');
$$;

create or replace function public.require_active() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_p public.profiles;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  select * into v_p from public.profiles where id = v_uid;
  if v_p.id is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  if public.mfa_pending(v_uid) then
    raise exception 'MFA_REQUIRED' using errcode = 'P0001';
  end if;
  if public.ban_active(v_p.is_banned, v_p.banned_until) then
    raise exception 'BANNED' using errcode = 'P0001';
  end if;
  return v_uid;
end $$;

-- El equipo solo actúa como tal con la verificación en dos pasos hecha en esta sesión.
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' and exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('moderator', 'admin')
      and not public.ban_active(is_banned, banned_until)
  );
$$;

create or replace function public.require_staff() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
begin
  if not public.is_staff() then
    if exists (select 1 from public.profiles where id = v_uid and role in ('moderator', 'admin')) then
      raise exception 'MFA_SETUP_REQUIRED' using errcode = 'P0001';
    end if;
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  return v_uid;
end $$;

-- Texto en minúsculas, sin tildes y con los signos convertidos en espacios.
create function public.term_text(p text) returns text
language sql immutable set search_path = '' as $$
  select ' ' || btrim(regexp_replace(public.norm(coalesce(p, '')), '[^a-z0-9]+', ' ', 'g')) || ' ';
$$;

create function public.check_terms(p_text text) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_words text;
  v_hosts text[];
begin
  if p_text is null or btrim(p_text) = '' then return; end if;
  v_words := public.term_text(p_text);
  v_hosts := array(select (regexp_matches(lower(p_text), '([a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,})', 'g'))[1]);
  if exists (
    select 1 from public.blocked_terms b
    where (b.kind = 'word' and strpos(v_words, ' ' || b.term || ' ') > 0)
       or (b.kind = 'domain' and exists (
             select 1 from unnest(v_hosts) h
             where h = b.term or right(h, char_length(b.term) + 1) = '.' || b.term))
  ) then
    raise exception 'BLOCKED_TERM' using errcode = 'P0001';
  end if;
end $$;

-- Igual que en 004, más el filtro de palabras y dominios.
create or replace function public.check_spam(p_uid uuid, p_text text, p_dupes boolean default true) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_links int := (select count(*) from regexp_matches(p_text, 'https?://|www\.', 'gi'));
  v_new boolean := (select created_at > now() - interval '24 hours' from public.profiles where id = p_uid);
begin
  perform public.check_terms(p_text);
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

-- Oculta el contenido cuando lo denuncian 3 cuentas distintas con más de un día de antigüedad.
-- Lo del equipo no se oculta solo. La denuncia sigue abierta para que alguien lo revise.
create function public.auto_hide(p_kind text, p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_thread uuid;
begin
  if (select count(*) from public.reports rp
      join public.profiles p on p.id = rp.reporter_id
      where rp.status = 'open'
        and (case when p_kind = 'thread' then rp.thread_id else rp.reply_id end) = p_id
        and p.created_at < now() - interval '24 hours'
        and not public.ban_active(p.is_banned, p.banned_until)) < 3 then
    return false;
  end if;
  if p_kind = 'thread' then
    update public.threads t set hidden = true
      where t.id = p_id and not t.hidden
        and not exists (select 1 from public.profiles a where a.id = t.author_id and a.role in ('moderator', 'admin'));
    if not found then return false; end if;
  else
    select r.thread_id into v_thread from public.replies r
      where r.id = p_id and not r.hidden
        and not exists (select 1 from public.profiles a where a.id = r.author_id and a.role in ('moderator', 'admin'));
    if v_thread is null then return false; end if;
    perform 1 from public.threads where id = v_thread for update;
    update public.replies set hidden = true where id = p_id;
    update public.threads set reply_count = greatest(reply_count - 1, 0) where id = v_thread;
  end if;
  insert into public.mod_log (actor_id, action, target, details)
  values (null, p_kind || ':auto_hide', p_id, 'Ocultado por denuncias');
  return true;
end $$;

-- ---------- Cuenta ----------

-- Además de los datos de siempre, levanta una suspensión ya cumplida y cuenta el estado de la
-- verificación en dos pasos para que la web pida el código o avise al equipo.
create or replace function public.me() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_p public.profiles;
begin
  update public.profiles set is_banned = false, banned_until = null, ban_reason = null
    where id = auth.uid() and is_banned and banned_until <= now();
  select * into v_p from public.profiles where id = auth.uid();
  if v_p.id is null then return null; end if;
  return jsonb_build_object(
    'username', v_p.username,
    'display_name', v_p.display_name,
    'avatar_path', v_p.avatar_path,
    'role', v_p.role,
    'is_banned', public.ban_active(v_p.is_banned, v_p.banned_until),
    'banned_until', v_p.banned_until,
    'ban_reason', v_p.ban_reason,
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'),
    'has_mfa', exists (select 1 from auth.mfa_factors f where f.user_id = v_p.id and f.status = 'verified')
  );
end $$;

create or replace function public.set_my_profile(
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
  perform public.check_terms(concat_ws(' ', v_display, v_bio, v_pronouns, v_location, v_website));
  update public.profiles
    set display_name = v_display, bio = v_bio, pronouns = v_pronouns,
        location = v_location, website = v_website, accent = v_accent
    where id = v_uid;
end $$;

-- Con la verificación activada, borrar la cuenta también exige el código.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  if public.mfa_pending(v_uid) then
    raise exception 'MFA_REQUIRED' using errcode = 'P0001';
  end if;
  delete from auth.users where id = v_uid;
end $$;

-- Devuelve la ruta de la foto para que la web la borre del almacenamiento.
drop function public.delete_my_post(text, uuid);

create function public.delete_my_post(p_kind text, p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
  v_thread uuid;
  v_was_hidden boolean;
  v_image text;
begin
  if p_kind = 'thread' then
    select image_path into v_image from public.threads where id = p_id and author_id = v_uid for update;
    if not found then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
    update public.threads
      set hidden = true, title = '[eliminado]', body = '[eliminado por su autor]', image_path = null
      where id = p_id;
  elsif p_kind = 'reply' then
    select thread_id, hidden, image_path into v_thread, v_was_hidden, v_image
      from public.replies where id = p_id and author_id = v_uid;
    if v_thread is null then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
    perform 1 from public.threads where id = v_thread for update;
    update public.replies set hidden = true, body = '[eliminado por su autor]', image_path = null where id = p_id;
    if not v_was_hidden then
      update public.threads set reply_count = greatest(reply_count - 1, 0) where id = v_thread;
    end if;
  else
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  return v_image;
end $$;

-- Copia de todo lo que el foro guarda sobre la persona que lo pide.
create function public.export_my_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  if public.mfa_pending(v_uid) then
    raise exception 'MFA_REQUIRED' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'generated_at', now(),
    'account', (select jsonb_build_object('email', u.email, 'created_at', u.created_at) from auth.users u where u.id = v_uid),
    'profile', (select to_jsonb(p) - 'id' from public.profiles p where p.id = v_uid),
    'threads', coalesce((select jsonb_agg(jsonb_build_object(
        'id', t.id, 'category', t.category_id, 'title', t.title, 'body', t.body, 'image_path', t.image_path,
        'created_at', t.created_at, 'edited_at', t.edited_at, 'hidden', t.hidden, 'score', t.score) order by t.created_at)
      from public.threads t where t.author_id = v_uid), '[]'::jsonb),
    'replies', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'thread_id', r.thread_id, 'quote_id', r.quote_id, 'body', r.body, 'image_path', r.image_path,
        'created_at', r.created_at, 'edited_at', r.edited_at, 'hidden', r.hidden, 'score', r.score) order by r.created_at)
      from public.replies r where r.author_id = v_uid), '[]'::jsonb),
    'thread_votes', coalesce((select jsonb_agg(jsonb_build_object('thread_id', v.thread_id, 'value', v.value, 'at', v.updated_at))
      from public.thread_votes v where v.user_id = v_uid), '[]'::jsonb),
    'reply_votes', coalesce((select jsonb_agg(jsonb_build_object('reply_id', v.reply_id, 'value', v.value, 'at', v.updated_at))
      from public.reply_votes v where v.user_id = v_uid), '[]'::jsonb),
    'reactions', coalesce((select jsonb_agg(jsonb_build_object('target_id', x.target_id, 'reaction', x.reaction, 'at', x.created_at))
      from public.reactions x where x.user_id = v_uid), '[]'::jsonb),
    'poll_votes', coalesce((select jsonb_agg(jsonb_build_object('poll_id', v.poll_id, 'option_id', v.option_id))
      from public.poll_votes v where v.user_id = v_uid), '[]'::jsonb),
    'following', coalesce((select jsonb_agg(p.username order by p.username)
      from public.follows f join public.profiles p on p.id = f.followed_id where f.follower_id = v_uid), '[]'::jsonb),
    'followers_count', (select count(*) from public.follows f where f.followed_id = v_uid),
    'bookmarks', coalesce((select jsonb_agg(b.thread_id) from public.bookmarks b where b.user_id = v_uid), '[]'::jsonb),
    'reports_sent', coalesce((select jsonb_agg(jsonb_build_object(
        'thread_id', rp.thread_id, 'reply_id', rp.reply_id, 'reason', rp.reason, 'details', rp.details,
        'status', rp.status, 'created_at', rp.created_at) order by rp.created_at)
      from public.reports rp where rp.reporter_id = v_uid), '[]'::jsonb),
    'notifications', coalesce((select jsonb_agg(jsonb_build_object(
        'kind', n.kind, 'thread_id', n.thread_id, 'reply_id', n.reply_id, 'created_at', n.created_at, 'read_at', n.read_at)
        order by n.created_at desc)
      from (select * from public.notifications where user_id = v_uid order by created_at desc limit 500) n), '[]'::jsonb)
  );
end $$;

-- ---------- Denuncias ----------

create or replace function public.report_content(p_kind text, p_id uuid, p_reason text, p_details text default null)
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
  begin
    insert into public.reports (thread_id, reply_id, reporter_id, reason, details)
    values (
      case when p_kind = 'thread' then p_id end,
      case when p_kind = 'reply' then p_id end,
      v_uid, p_reason, nullif(btrim(left(p_details, 500)), '')
    );
  exception when unique_violation then
    raise exception 'ALREADY_REPORTED' using errcode = 'P0001';
  end;
  perform public.auto_hide(p_kind, p_id);
end $$;

-- Una fila por contenido, con cuántas denuncias abiertas tiene y si ya está oculto.
drop function public.list_reports();

create function public.list_reports() returns table (
  id uuid, kind text, content_id uuid, thread_id uuid, excerpt text, reason text, details text,
  created_at timestamptz, reporter text, author text, author_id uuid,
  reports int, content_hidden boolean, image_path text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff();
  return query
    select x.* from (
      select distinct on (coalesce(rp.thread_id, rp.reply_id))
             rp.id,
             case when rp.thread_id is not null then 'thread' else 'reply' end,
             coalesce(rp.thread_id, rp.reply_id),
             coalesce(rp.thread_id, r.thread_id),
             left(coalesce(nullif(t.title, ''), t.body, r.body), 200),
             rp.reason, rp.details, rp.created_at,
             coalesce(pr.username, 'Usuario eliminado'),
             coalesce(pa.username, 'Usuario eliminado'),
             coalesce(t.author_id, r.author_id),
             (count(*) over (partition by coalesce(rp.thread_id, rp.reply_id)))::int,
             coalesce(t.hidden, r.hidden),
             coalesce(t.image_path, r.image_path)
      from public.reports rp
      left join public.threads t on t.id = rp.thread_id
      left join public.replies r on r.id = rp.reply_id
      left join public.profiles pr on pr.id = rp.reporter_id
      left join public.profiles pa on pa.id = coalesce(t.author_id, r.author_id)
      where rp.status = 'open'
      order by coalesce(rp.thread_id, rp.reply_id), rp.created_at
    ) x
    order by x.created_at
    limit 100;
end $$;

-- Cierra a la vez todas las denuncias abiertas sobre el mismo contenido.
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
  update public.reports set status = p_status
    where status = 'open'
      and (id = p_id
           or (v_r.thread_id is not null and thread_id = v_r.thread_id)
           or (v_r.reply_id is not null and reply_id = v_r.reply_id));
  insert into public.mod_log (actor_id, action, target) values (v_uid, 'report:' || p_status, p_id);
end $$;

-- ---------- Moderación ----------

-- p_days nulo = indefinida. Solo se suspende a usuarios normales.
drop function public.ban_user(uuid, boolean);

create function public.ban_user(p_user uuid, p_banned boolean, p_days int default null, p_reason text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_staff();
  v_reason text := nullif(btrim(p_reason), '');
begin
  if (p_days is not null and p_days not between 1 and 365) or char_length(v_reason) > 200 then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  update public.profiles set
    is_banned = p_banned,
    banned_until = case when p_banned and p_days is not null then now() + make_interval(days => p_days) end,
    ban_reason = case when p_banned then v_reason end
  where id = p_user and role = 'user';
  if not found then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  insert into public.mod_log (actor_id, action, target, details)
  values (v_uid, case when p_banned then 'user:ban' else 'user:unban' end, p_user,
          case when p_banned then concat_ws(' · ', coalesce(p_days || ' días', 'indefinida'), v_reason) end);
end $$;

-- Quita la foto de un hilo, una respuesta, o el avatar o la portada de alguien (p_id = su id).
-- Devuelve la ruta para que la web borre el archivo del almacenamiento.
create function public.mod_remove_image(p_kind text, p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_staff();
  v_path text;
begin
  if p_kind = 'thread' then
    select image_path into v_path from public.threads where id = p_id for update;
    update public.threads set image_path = null where id = p_id;
  elsif p_kind = 'reply' then
    select image_path into v_path from public.replies where id = p_id for update;
    update public.replies set image_path = null where id = p_id;
  elsif p_kind = 'avatar' then
    select avatar_path into v_path from public.profiles where id = p_id for update;
    update public.profiles set avatar_path = null where id = p_id;
  elsif p_kind = 'cover' then
    select cover_path into v_path from public.profiles where id = p_id for update;
    update public.profiles set cover_path = null where id = p_id;
  else
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  if v_path is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  insert into public.mod_log (actor_id, action, target, details)
  values (v_uid, p_kind || ':remove_image', p_id, v_path);
  return v_path;
end $$;

-- Filtro de palabras y dominios, gestionado por el equipo.
create function public.list_blocked_terms() returns table (term text, kind text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff();
  return query select b.term, b.kind, b.created_at from public.blocked_terms b order by b.kind, b.term;
end $$;

create function public.add_blocked_term(p_term text, p_kind text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_staff();
  v_term text;
begin
  if p_kind not in ('word', 'domain') then
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
  insert into public.blocked_terms (term, kind) values (left(coalesce(p_term, ''), 200), p_kind)
    on conflict (term) do update set kind = excluded.kind
    returning term into v_term;
  insert into public.mod_log (actor_id, action, details) values (v_uid, 'term:add', v_term);
  return v_term;
exception when check_violation then
  raise exception 'INVALID' using errcode = 'P0001';
end $$;

create function public.remove_blocked_term(p_term text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_staff();
begin
  delete from public.blocked_terms where term = p_term;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  insert into public.mod_log (actor_id, action, details) values (v_uid, 'term:remove', p_term);
end $$;

-- ---------- Almacenamiento: el equipo puede borrar fotos de cualquiera ----------

create function public.can_moderate_media() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_staff();
$$;

create policy "media_select_staff" on storage.objects for select to authenticated
  using (bucket_id = 'media' and public.can_moderate_media());
create policy "media_delete_staff" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and public.can_moderate_media());

-- ---------- Permisos ----------

revoke all on function public.normalize_blocked_term() from public, anon, authenticated;
revoke all on function public.ban_active(boolean, timestamptz) from public, anon, authenticated;
revoke all on function public.mfa_pending(uuid) from public, anon, authenticated;
revoke all on function public.term_text(text) from public, anon, authenticated;
revoke all on function public.check_terms(text) from public, anon, authenticated;
revoke all on function public.auto_hide(text, uuid) from public, anon, authenticated;
revoke all on function public.delete_my_post(text, uuid) from public, anon, authenticated;
revoke all on function public.export_my_data() from public, anon, authenticated;
revoke all on function public.list_reports() from public, anon, authenticated;
revoke all on function public.ban_user(uuid, boolean, int, text) from public, anon, authenticated;
revoke all on function public.mod_remove_image(text, uuid) from public, anon, authenticated;
revoke all on function public.list_blocked_terms() from public, anon, authenticated;
revoke all on function public.add_blocked_term(text, text) from public, anon, authenticated;
revoke all on function public.remove_blocked_term(text) from public, anon, authenticated;
revoke all on function public.can_moderate_media() from public, anon, authenticated;

grant execute on function
  public.delete_my_post(text, uuid),
  public.export_my_data(),
  public.list_reports(),
  public.ban_user(uuid, boolean, int, text),
  public.mod_remove_image(text, uuid),
  public.list_blocked_terms(),
  public.add_blocked_term(text, text),
  public.remove_blocked_term(text),
  public.can_moderate_media()
to authenticated;
