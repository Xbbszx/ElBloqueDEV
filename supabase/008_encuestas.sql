-- Foropayos: encuestas visibles en el feed sin abrir el hilo.
-- Ejecutar UNA vez en SQL Editor, después de 007_fotos.sql.

-- Devuelve las encuestas de una página de hilos (máximo 50) en una sola consulta.
create function public.thread_polls(p_threads uuid[]) returns table (thread_id uuid, poll jsonb)
language sql stable security definer set search_path = '' as $$
  select p.thread_id, public.poll_json(p.id)
  from public.polls p
  join public.threads t on t.id = p.thread_id
  where p.thread_id = any (p_threads[1:50])
    and (not t.hidden or public.is_staff());
$$;

revoke all on function public.thread_polls(uuid[]) from public, anon, authenticated;
grant execute on function public.thread_polls(uuid[]) to anon, authenticated;
