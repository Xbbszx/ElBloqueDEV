-- Foropayos: funciones de la página de tendencias.
-- Ejecutar UNA vez en SQL Editor, después de schema.sql.

create function public.trending_threads(
  p_mode text default 'trend',
  p_hours int default 168,
  p_tag text default null,
  p_limit int default 20,
  p_offset int default 0
) returns table (
  id uuid, category_id text, title text, body text, created_at timestamptz,
  pinned boolean, locked boolean, hidden boolean, score int, reply_count int,
  author text, is_mine boolean, my_vote int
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
           coalesce(v.value, 0)::int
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

create function public.trending_topics(p_hours int default 168)
returns table (tag text, threads bigint, activity bigint)
language sql stable security definer set search_path = '' as $$
  select x.tag, count(*)::bigint, sum(1 + greatest(x.score, 0) + x.reply_count)::bigint
  from (
    select distinct t.id, m[2] as tag, t.score, t.reply_count
    from public.threads t
    cross join lateral regexp_matches(
      public.norm(t.title || ' ' || t.body), '(^|[^a-z0-9_/&])#([a-z0-9_]{2,30})', 'g'
    ) as m
    where not t.hidden
      and t.created_at > now() - make_interval(
        hours => case when p_hours in (24, 168, 720) then p_hours else 168 end
      )
  ) x
  group by x.tag
  order by 3 desc, 1
  limit 10;
$$;

revoke all on function public.trending_threads(text, int, text, int, int) from public, anon, authenticated;
revoke all on function public.trending_topics(int) from public, anon, authenticated;
grant execute on function public.trending_threads(text, int, text, int, int) to anon, authenticated;
grant execute on function public.trending_topics(int) to anon, authenticated;
