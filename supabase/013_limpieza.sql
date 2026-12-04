-- Foropayos · 013 · Limpieza
-- Quita lo que la web ya no usa: menos puertas abiertas.
-- Ejecutar después de 012_operacion.sql.

-- La biografía se guarda con set_my_profile (que pasa el filtro de palabras).
-- Esta función antigua seguía abierta y se lo saltaba.
drop function if exists public.set_my_bio(text);
