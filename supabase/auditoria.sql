-- Foropayos · Comprobación de seguridad (solo lee, no cambia nada).
-- Pégalo en el SQL Editor de Supabase cuando quieras: si todo está bien, NO devuelve ninguna fila.
-- Cada fila que salga es algo que revisar. Las pruebas automáticas pasan esta misma comprobación.
with
-- Lo único que puede hacer alguien sin cuenta: leer el foro, buscar y mandar visitas y fallos.
para_visitantes(fn) as (values
  ('active_announcement'), ('forum_stats'), ('get_active_poll'), ('get_profile'), ('get_thread_extras'),
  ('list_replies'), ('list_threads'), ('list_user_posts'), ('log_client_error'), ('search_directory'),
  ('sitemap_threads'), ('thread_polls'), ('track_view'), ('trending_threads'), ('trending_topics'),
  ('username_available'), ('weekly_leaders')
),
funciones as (
  select p.oid, p.proname::text as nombre, p.prosecdef, p.proconfig, p.prorettype
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
),
problemas(problema, objeto) as (
  select 'Tabla sin seguridad por filas (RLS)', c.relname::text
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
  union all
  select 'Permiso directo sobre una tabla: ' || g.grantee || ' puede ' || g.privilege_type, g.table_name::text
  from information_schema.role_table_grants g
  where g.table_schema = 'public' and g.grantee in ('anon', 'authenticated', 'PUBLIC')
    and not (g.table_name = 'notifications' and g.grantee = 'authenticated' and g.privilege_type = 'SELECT')
  union all
  select 'Regla de acceso inesperada', (p.tablename || ' · ' || p.policyname)::text
  from pg_policies p
  where p.schemaname = 'public' and p.policyname <> 'notifications_read_own'
  union all
  select 'Función con permisos especiales sin search_path fijo', f.nombre
  from funciones f
  where f.prosecdef and not exists (select 1 from unnest(coalesce(f.proconfig, '{}'::text[])) c where c like 'search_path=%')
  union all
  select 'Función abierta a visitantes sin cuenta', f.nombre
  from funciones f
  where has_function_privilege('anon', f.oid, 'EXECUTE') and f.nombre not in (select fn from para_visitantes)
  union all
  select 'Función interna que se puede llamar desde fuera', f.nombre
  from funciones f
  where f.prorettype = 'trigger'::regtype
    and (has_function_privilege('anon', f.oid, 'EXECUTE') or has_function_privilege('authenticated', f.oid, 'EXECUTE'))
  union all
  select 'Quedan versiones antiguas de la función', f.nombre
  from funciones f group by f.nombre having count(*) > 1
)
select problema, objeto from problemas order by problema, objeto;
