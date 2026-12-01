-- Foropayos · 012 · Operación
-- Avisos de los fallos que tienen los navegadores y estadísticas de visitas sin cookies.
-- No se guarda quién era: ni cuenta, ni IP, ni identificadores. Solo recuentos por día.
-- Ejecutar después de 011_convivencia.sql.

-- ---------- Fallos del navegador ----------

create table public.client_errors (
  id bigint generated always as identity primary key,
  fingerprint text not null unique,
  message text not null,
  source text,
  stack text,
  page text,
  browser text,
  count int not null default 1,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  resolved_at timestamptz
);
create index client_errors_open_idx on public.client_errors (last_seen desc) where resolved_at is null;
alter table public.client_errors enable row level security;
revoke all on public.client_errors from public, anon, authenticated;

-- Cualquiera puede avisar de un fallo. El mismo fallo suma en la misma fila, y si ya estaba
-- marcado como arreglado vuelve a pendientes. Como mucho 200 fallos distintos nuevos al día.
create function public.log_client_error(
  p_message text, p_source text default null, p_stack text default null, p_page text default null, p_browser text default null
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_msg text := left(btrim(regexp_replace(coalesce(p_message, ''), '\s+', ' ', 'g')), 300);
  v_src text := nullif(left(btrim(coalesce(p_source, '')), 200), '');
  v_page text := nullif(left(btrim(coalesce(p_page, '')), 60), '');
  v_browser text := nullif(left(btrim(coalesce(p_browser, '')), 60), '');
  v_fp text;
begin
  if length(v_msg) < 3 then return; end if;
  v_fp := md5(v_msg || '|' || coalesce(v_src, ''));
  update public.client_errors
     set count = least(count + 1, 1000000000), last_seen = now(), resolved_at = null,
         page = coalesce(v_page, page), browser = coalesce(v_browser, browser)
   where fingerprint = v_fp;
  if found then return; end if;
  if (select count(*) from public.client_errors where first_seen > now() - interval '1 day') >= 200 then return; end if;
  delete from public.client_errors where last_seen < now() - interval '90 days';
  insert into public.client_errors (fingerprint, message, source, stack, page, browser)
  values (v_fp, v_msg, v_src, nullif(left(btrim(coalesce(p_stack, '')), 1200), ''), v_page, v_browser)
  on conflict (fingerprint) do update set count = public.client_errors.count + 1, last_seen = now(), resolved_at = null;
end $$;

-- p_status: open (pendientes) o resolved (arreglados).
create function public.list_client_errors(p_status text default 'open', p_limit int default 30, p_offset int default 0)
returns table (
  id bigint, message text, source text, stack text, page text, browser text,
  count int, first_seen timestamptz, last_seen timestamptz, resolved_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff();
  if p_status not in ('open', 'resolved') then raise exception 'INVALID' using errcode = 'P0001'; end if;
  return query
    select e.id, e.message, e.source, e.stack, e.page, e.browser, e.count, e.first_seen, e.last_seen, e.resolved_at
    from public.client_errors e
    where (p_status = 'open') = (e.resolved_at is null)
    order by case when p_status = 'open' then e.last_seen else e.resolved_at end desc, e.id desc
    limit least(greatest(coalesce(p_limit, 30), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- Marca un fallo como arreglado; sin id, todos los pendientes. Devuelve cuántos.
create function public.resolve_client_error(p_id bigint default null)
returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_n int;
begin
  perform public.require_staff();
  update public.client_errors set resolved_at = now()
   where resolved_at is null and (p_id is null or id = p_id);
  get diagnostics v_n = row_count;
  if p_id is not null and v_n = 0 then raise exception 'NOT_FOUND' using errcode = 'P0001'; end if;
  return v_n;
end $$;

-- ---------- Visitas ----------

-- Una fila por día y página: vistas, entradas desde fuera del foro y vistas desde el móvil.
create table public.page_views (
  day date not null,
  path text not null,
  views int not null default 0,
  entries int not null default 0,
  mobile int not null default 0,
  primary key (day, path)
);
create table public.page_referrers (
  day date not null,
  host text not null,
  views int not null default 0,
  primary key (day, host)
);
alter table public.page_views enable row level security;
alter table public.page_referrers enable row level security;
revoke all on public.page_views, public.page_referrers from public, anon, authenticated;

create function public.track_view(p_path text, p_ref text default null, p_entry boolean default false, p_mobile boolean default false)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_day date := (now() at time zone 'Europe/Madrid')::date;
  v_host text := lower(btrim(coalesce(p_ref, '')));
begin
  if p_path is null or p_path not in ('/', '/hilo', '/tendencias', '/perfil') then return; end if;
  -- Limpieza una vez al día: un año de visitas y tres meses de procedencias.
  if not exists (select 1 from public.page_views where day = v_day) then
    delete from public.page_views where day < v_day - 400;
    delete from public.page_referrers where day < v_day - 90;
  end if;
  insert into public.page_views as pv (day, path, views, entries, mobile)
  values (v_day, p_path, 1, coalesce(p_entry, false)::int, coalesce(p_mobile, false)::int)
  on conflict (day, path) do update
    set views = pv.views + 1, entries = pv.entries + excluded.entries, mobile = pv.mobile + excluded.mobile;
  if coalesce(p_entry, false) and v_host ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$' and length(v_host) <= 60 then
    if not exists (select 1 from public.page_referrers where day = v_day and host = v_host)
       and (select count(*) from public.page_referrers where day = v_day) >= 100 then
      v_host := 'otras';
    end if;
    insert into public.page_referrers as pr (day, host, views) values (v_day, v_host, 1)
    on conflict (day, host) do update set views = pr.views + 1;
  end if;
end $$;

-- Resumen de los últimos p_days días (de 7 a 90), con los días sin visitas a cero.
create function public.admin_traffic(p_days int default 30)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_days int := least(greatest(coalesce(p_days, 30), 7), 90);
  v_today date := (now() at time zone 'Europe/Madrid')::date;
  v_from date := v_today - (v_days - 1);
begin
  perform public.require_staff();
  return jsonb_build_object(
    'days', (
      select jsonb_agg(jsonb_build_object('day', d.day, 'views', coalesce(s.views, 0), 'entries', coalesce(s.entries, 0)) order by d.day)
      from (select (v_from + g)::date as day from generate_series(0, v_days - 1) g) d
      left join (
        select pv.day, sum(pv.views)::int as views, sum(pv.entries)::int as entries
        from public.page_views pv where pv.day >= v_from group by pv.day
      ) s on s.day = d.day
    ),
    'views', (select coalesce(sum(views), 0) from public.page_views where day >= v_from),
    'entries', (select coalesce(sum(entries), 0) from public.page_views where day >= v_from),
    'mobile', (select coalesce(sum(mobile), 0) from public.page_views where day >= v_from),
    'pages', (
      select coalesce(jsonb_agg(jsonb_build_object('path', x.path, 'views', x.views) order by x.views desc, x.path), '[]'::jsonb)
      from (select path, sum(views)::int as views from public.page_views where day >= v_from group by path) x
    ),
    'referrers', (
      select coalesce(jsonb_agg(jsonb_build_object('host', x.host, 'views', x.views) order by x.views desc, x.host), '[]'::jsonb)
      from (select host, sum(views)::int as views from public.page_referrers where day >= v_from
            group by host order by sum(views) desc, host limit 10) x
    ),
    'errors_open', (select count(*) from public.client_errors where resolved_at is null)
  );
end $$;

-- ---------- Permisos ----------

revoke all on function public.log_client_error(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.list_client_errors(text, int, int) from public, anon, authenticated;
revoke all on function public.resolve_client_error(bigint) from public, anon, authenticated;
revoke all on function public.track_view(text, text, boolean, boolean) from public, anon, authenticated;
revoke all on function public.admin_traffic(int) from public, anon, authenticated;

grant execute on function
  public.log_client_error(text, text, text, text, text),
  public.track_view(text, text, boolean, boolean)
to anon, authenticated;

grant execute on function
  public.list_client_errors(text, int, int),
  public.resolve_client_error(bigint),
  public.admin_traffic(int)
to authenticated;
