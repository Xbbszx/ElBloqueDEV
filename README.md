# Foropayos

Foro público: web estática en `public/` y backend en Supabase (`supabase/schema.sql`).

## Puesta en marcha

### 1. Supabase

1. Crea un proyecto en [supabase.com](https://supabase.com), preferiblemente en una región de la UE.
2. En **SQL Editor**, pega y ejecuta todo `supabase/schema.sql` (una sola vez, con el proyecto vacío), después `supabase/002_tendencias.sql`, `supabase/003_comunidad.sql`, `supabase/004_mejoras.sql`, `supabase/005_social.sql`, `supabase/006_perfil.sql`, `supabase/007_fotos.sql` y por último `supabase/008_encuestas.sql`.
3. En **Authentication > Sign In / Providers > Email**, deja activado **Confirm email**.
4. En **Authentication > Providers/Policies**, sube la longitud mínima de contraseña a 8 y activa la protección contra contraseñas filtradas si tu plan la incluye.
5. En **Project Settings > Auth > SMTP**, configura un proveedor de correo propio. El de serie solo admite unos pocos correos por hora y no sirve para producción.
6. En **Project Settings > API**, copia `Project URL` y la clave `anon public` en `public/js/config.js`. La clave `service_role` no debe salir nunca de Supabase.

### 2. Netlify

1. Sube el repositorio a GitHub y conéctalo a Netlify, o arrastra la carpeta del proyecto. La configuración está en `netlify.toml`.
2. Asigna tu dominio y comprueba que el HTTPS está activo.
3. Vuelve a Supabase, **Authentication > URL Configuration**: pon tu dominio en **Site URL** y en **Redirect URLs**.

### 3. Antes de abrir al público

- [ ] Rellena todos los campos marcados `[ASÍ]` en `aviso-legal.html`, `privacidad.html` y `condiciones.html`, y haz que un profesional revise los textos.
- [ ] Regístrate en la web y hazte administrador en **SQL Editor**:
      `update public.profiles set role = 'admin' where username = 'TU_NOMBRE';`
- [ ] Publica un primer hilo de bienvenida y fíjalo.
- [ ] Prueba registro, confirmación por correo, recuperación de contraseña, publicar, denunciar y eliminar cuenta en el dominio real.
- [ ] Activa las copias de seguridad automáticas (incluidas en los planes de pago de Supabase). Los proyectos gratuitos se pausan por inactividad.
- [ ] CAPTCHA (recomendado): crea un widget en Cloudflare Turnstile, activa **Authentication > Attack Protection** en Supabase con su clave secreta y pon la clave de sitio en `turnstileSiteKey` de `public/js/config.js`.
- [ ] Si cambias de proyecto de Supabase, actualiza también la URL y la clave de `netlify/edge-functions/seo.js`.

## Moderación

- Nombrar moderador: `update public.profiles set role = 'moderator' where username = 'NOMBRE';`
- Moderadores y administradores ven acciones extra en cada hilo y **Denuncias pendientes** en «Mi cuenta».
- Quitar una suspensión: `update public.profiles set is_banned = false where username = 'NOMBRE';`
- Historial de acciones: tabla `mod_log`.

## Encuesta

Solo puede haber una activa:

```sql
update public.polls set active = false where active;
with p as (insert into public.polls (question, active) values ('¿Tu pregunta?', true) returning id)
insert into public.poll_options (poll_id, label, position)
select p.id, o.label, o.position from p, (values ('Sí', 1), ('No', 2)) as o (label, position);
```

## Seguridad

El navegador no tiene permisos sobre las tablas: RLS está activo sin políticas y todo pasa por las funciones de `schema.sql`, que comprueban sesión, rol, suspensión y límites (5 hilos, 30 respuestas y 200 votos por hora).

Para añadir una función nueva, recuerda que Supabase la expone por defecto: revoca sus permisos y concede `execute` solo a quien corresponda, como al final del esquema.

Si actualizas la librería de Supabase, cambia también su hash `integrity` en `public/index.html`.

## Pruebas

Pásalas antes de publicar cualquier cambio.

**Base de datos** (levanta un PostgreSQL temporal y ataca permisos, límites y moderación):

```bash
python -m venv .venv
.venv\Scripts\python -m pip install -r tests/db/requirements.txt
.venv\Scripts\python tests/db/test_schema.py
```

Aplica `schema.sql` y las migraciones en orden, así que si añades una nueva hay que cargarla también en el script. El entorno de prueba no tiene la extensión `pg_trgm`, así que el índice de búsqueda solo se comprueba en Supabase.

**Interfaz** (copia de `public/` con un backend falso y la misma CSP que en producción):

```bash
python tests/ui/build_mock.py
python -m http.server 5174 --bind 127.0.0.1 --directory tests/ui/.site
```

Abre `http://localhost:5174/runner.html` y pulsa **Ejecutar todo**. Vuelve a ejecutar `build_mock.py` después de cada cambio en `public/`.

## Desarrollo local

```bash
python -m http.server 5173 --bind 127.0.0.1 --directory public
```
