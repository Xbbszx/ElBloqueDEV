-- Foropayos: la subida de fotos deja de depender de poder leer storage.objects.
-- En algunos proyectos de Supabase el rol que ejecuta estas funciones no puede consultar
-- el catálogo de Storage, y guardar un hilo con imagen fallaba con un error genérico.
-- Ejecutar UNA vez en SQL Editor, después de 006_perfil.sql.

-- Basta con que la ruta esté en la carpeta del propio usuario y tenga el formato que genera la web.
-- Si alguien apunta a un archivo inexistente de su carpeta, solo verá una imagen rota.
create or replace function public.check_image(p_uid uuid, p_path text) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_path is null then return null; end if;
  if p_path !~ ('^' || p_uid::text || '/[0-9a-f-]{36}\.(jpg|png|webp|gif)$') then
    raise exception 'INVALID_IMAGE' using errcode = 'P0001';
  end if;
  return p_path;
end $$;

-- El límite de 20 subidas por hora se mantiene si se puede leer Storage; si no, no bloquea.
create or replace function public.can_upload() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := public.require_active();
  v_count int := 0;
begin
  begin
    select count(*) into v_count from storage.objects
    where bucket_id = 'media' and name like v_uid::text || '/%'
      and created_at > now() - interval '1 hour';
  exception when insufficient_privilege or undefined_table or undefined_column then
    v_count := 0;
  end;
  return v_count < 20;
end $$;
