# Foropayos

Foro público: web estática en `public/` y backend en Supabase (`supabase/schema.sql`).

## Puesta en marcha

### 1. Supabase

1. Crea un proyecto en [supabase.com](https://supabase.com), preferiblemente en una región de la UE.
2. En **SQL Editor**, pega y ejecuta todo `supabase/schema.sql` (una sola vez, con el proyecto vacío), después `supabase/002_tendencias.sql`, `supabase/003_comunidad.sql`, `supabase/004_mejoras.sql`, `supabase/005_social.sql`, `supabase/006_perfil.sql`, `supabase/007_fotos.sql`, `supabase/008_encuestas.sql`, `supabase/009_seguridad.sql`, `supabase/010_admin.sql`, `supabase/011_convivencia.sql`, `supabase/012_operacion.sql` y por último `supabase/013_limpieza.sql`.
3. En **Authentication > Sign In / Providers > Email**, deja activado **Confirm email**.
4. En **Authentication**, busca **Minimum password length** y ponlo en **12** (la web ya lo exige al registrarse y al cambiar la contraseña). Activa la protección contra contraseñas filtradas si tu plan la incluye.
5. En **Authentication > Multi-Factor**, deja activado **TOTP** (viene activado de serie). Sin él no funciona la verificación en dos pasos, que es obligatoria para moderar.
6. En **Authentication > Sign In / Providers > Email**, activa **Secure email change** para que cambiar el correo exija confirmar en la dirección antigua y en la nueva.
7. En **Project Settings > Auth > SMTP**, configura un proveedor de correo propio. El de serie solo admite unos pocos correos por hora y no sirve para producción.
8. En **Project Settings > API**, copia `Project URL` y la clave `anon public` en `public/js/config.js`. La clave `service_role` no debe salir nunca de Supabase.

### 2. Netlify

1. Sube el repositorio a GitHub y conéctalo a Netlify, o arrastra la carpeta del proyecto. La configuración está en `netlify.toml`.
2. Asigna tu dominio y comprueba que el HTTPS está activo.
3. Vuelve a Supabase, **Authentication > URL Configuration**: pon tu dominio en **Site URL** y en **Redirect URLs**.

### 3. Antes de abrir al público

- [ ] Rellena todos los campos marcados `[ASÍ]` en `aviso-legal.html`, `privacidad.html` y `condiciones.html`, y haz que un profesional revise los textos.
- [ ] Regístrate en la web y hazte administrador en **SQL Editor**:
      `update public.profiles set role = 'admin' where username = 'TU_NOMBRE';`
- [ ] Activa la verificación en dos pasos en **Mi cuenta**: sin ella no aparecen las herramientas de moderación.
- [ ] Publica un primer hilo de bienvenida y fíjalo.
- [ ] Prueba registro, confirmación por correo, recuperación de contraseña, publicar, denunciar y eliminar cuenta en el dominio real.
- [ ] Activa la copia de seguridad diaria en GitHub (sección «Copias de seguridad»). Los proyectos gratuitos de Supabase no tienen copias propias y se pausan por inactividad.
- [ ] CAPTCHA (recomendado): crea un widget en Cloudflare Turnstile, activa **Authentication > Attack Protection** en Supabase con su clave secreta y pon la clave de sitio en `turnstileSiteKey` de `public/js/config.js`.
- [ ] Si cambias de proyecto de Supabase, actualiza también la URL y la clave de `netlify/edge-functions/seo.js`.

## Moderación

El equipo tiene su propio panel en `admin.html` (enlace «Panel del equipo» en «Mi cuenta»), que no aparece en buscadores. Para entrar hace falta ser moderador o administrador y tener activada la verificación en dos pasos. Desde ahí se puede:

- **Resumen:** miembros, actividad y denuncias, con gráficas de los últimos 14 días.
- **Denuncias:** las pendientes, agrupadas por mensaje, y el historial de las ya gestionadas, con quién las resolvió.
- **Usuarios:** buscar, ver la ficha de cada persona (mensajes, denuncias recibidas, historial), suspender, readmitir y quitar su foto o su portada. Solo la administración cambia roles, y nunca el suyo propio.
- **Registro:** todo lo que ha hecho el equipo, y lo que el foro ha hecho solo.
- **Contenido:** mover hilos de mesa y gestionar la encuesta de portada.
- **Anuncio:** un aviso fijo arriba en todas las páginas, con duración opcional.
- **Filtro:** las palabras y webs bloqueadas.
- **Visitas:** páginas vistas, visitas, páginas más vistas y de dónde llega la gente, en 7, 30 o 90 días.
- **Fallos:** los errores que han tenido los navegadores de quienes usan el foro, agrupados, para marcarlos como arreglados.

Lo que sigue también se puede hacer por SQL:

- Nombrar moderador: `update public.profiles set role = 'moderator' where username = 'NOMBRE';`
- **El equipo necesita la verificación en dos pasos.** Sin ella, moderadores y administradores entran como un usuario más y la web les avisa en «Mi cuenta».
- Moderadores y administradores ven acciones extra en cada hilo (fijar, cerrar, ocultar, quitar foto) y **Denuncias pendientes** en «Mi cuenta».
- Las suspensiones llevan duración (1 día, 3 días, 1 semana, 1 mes o indefinida) y motivo. La persona los ve, y al acabar el plazo la suspensión se levanta sola.
- Quitar una suspensión antes de tiempo: `update public.profiles set is_banned = false, banned_until = null, ban_reason = null where username = 'NOMBRE';`
- **Ocultación automática:** si 3 cuentas distintas, con más de un día de antigüedad, denuncian lo mismo, se oculta hasta que alguien del equipo lo revise. Lo publicado por el equipo nunca se oculta solo.
- **Filtro de palabras y dominios:** los mensajes, títulos y perfiles que los contengan se rechazan. Se busca la palabra entera, sin distinguir mayúsculas ni tildes. Los dominios cuentan también sus subdominios.
  ```sql
  insert into public.blocked_terms (term, kind) values ('palabra fea', 'word'), ('web-de-spam.com', 'domain');
  delete from public.blocked_terms where term = 'palabra fea';
  ```
- Historial de acciones: tabla `mod_log` (con detalles como el motivo de una suspensión o la foto retirada).

## Convivencia

- **Silenciar** (desde el perfil de alguien): dejas de ver sus hilos y respuestas (salen plegadas) y no recibes sus avisos. No se entera.
- **Bloquear:** además, no puede seguirte, ni responder en tus hilos, ni citarte, y se corta el seguimiento en los dos sentidos.
- La lista de cuentas silenciadas y bloqueadas está en «Mi cuenta», donde se pueden quitar.
- **Seguir un hilo** («Seguir hilo» al abrirlo): avisa cuando alguien responde. Solo un aviso sin leer por hilo, para no llenar la campana.
- **Avisos en tiempo real:** la campana se actualiza al instante. Para eso cada persona puede leer sus propias notificaciones (solo las suyas) mediante Supabase Realtime. Si el tiempo real falla, sigue la consulta de cada minuto.
- **Buscador:** además de hilos, enseña personas y etiquetas que coinciden.

## Visitas y fallos

Todo se guarda en tu propio Supabase, sin servicios externos, sin cookies y sin datos de quién era:

- **Visitas:** cada vez que alguien abre la portada, un hilo, Tendencias o un perfil se suma 1 al contador de ese día y esa página. Se apunta también si llegó desde fuera (y desde qué web, solo el dominio) y si era un móvil. Recargar o volver atrás no cuenta, ni los buscadores automáticos, ni quien tenga activado «No rastrear». Se guardan un año (las webs de procedencia, tres meses). Las cifras son orientativas: no hay forma de distinguir personas sin identificarlas.
- **Fallos:** si a alguien le falla algo en el navegador, se guarda el mensaje del error, el archivo y la línea, la página y el navegador (por ejemplo «Chrome 131 · Android»). Se quitan correos y parámetros de las direcciones. El mismo fallo suma veces en la misma fila. Como mucho 5 avisos por página abierta y 200 fallos nuevos al día; los que llevan 90 días sin repetirse se borran solos.

## Encuesta

Se gestiona desde el panel del equipo («Contenido»). Por SQL, solo puede haber una activa:

```sql
update public.polls set active = false where active;
with p as (insert into public.polls (question, active) values ('¿Tu pregunta?', true) returning id)
insert into public.poll_options (poll_id, label, position)
select p.id, o.label, o.position from p, (values ('Sí', 1), ('No', 2)) as o (label, position);
```

## Seguridad

El navegador no tiene permisos sobre las tablas: RLS está activo sin políticas y todo pasa por las funciones de `schema.sql`, que comprueban sesión, rol, suspensión y límites (5 hilos, 30 respuestas y 200 votos por hora).

Para añadir una función nueva, recuerda que Supabase la expone por defecto: revoca sus permisos y concede `execute` solo a quien corresponda, como al final del esquema.

Si actualizas la librería de Supabase, cambia la versión y su hash `integrity` en las cuatro páginas (`index`, `tendencias`, `perfil` y `admin`).

Las diez comprobaciones básicas y dónde están:

1. **HTTPS en todas las páginas:** Netlify sirve todo por HTTPS; `netlify.toml` añade HSTS y `upgrade-insecure-requests`.
2. **Ninguna clave escondida en el código:** solo está la clave `anon`, que es pública por diseño. `tests/check_secrets.py` hace fallar las pruebas de GitHub si aparece cualquier otra.
3. **Contraseña larga y doble factor:** mínimo 12 caracteres para contraseñas nuevas, y el equipo no puede moderar sin la verificación en dos pasos. Activa también el doble factor en tus cuentas de Supabase, GitHub y Netlify.
4. **Copia de seguridad automática:** diaria y cifrada, en GitHub (ver «Copias de seguridad»).
5. **Todo actualizado:** Dependabot (`.github/dependabot.yml`) propone cada mes las actualizaciones de las herramientas; la librería de Supabase se actualiza a mano.
6. **Formulario protegido contra bots:** Cloudflare Turnstile en registro, acceso y recuperación (ver «Antes de abrir al público»), más los límites por hora de la base de datos.
7. **Límite de intentos al iniciar sesión:** Supabase limita los intentos por conexión (**Authentication > Rate Limits**) y la web hace esperar tras 5 fallos seguidos (30 s, 1 min, 2 min… hasta 15 min).
8. **Que cada usuario solo vea sus datos:** RLS sin accesos directos. `supabase/auditoria.sql` lo comprueba: pégalo en el SQL Editor y no debe devolver ninguna fila.
9. **Errores que no enseñen nada interno:** quien usa el foro ve un aviso genérico; el detalle llega al equipo en «Fallos» del panel.
10. **Borrar lo que no uses:** `013_limpieza.sql` quita una función antigua que seguía abierta.

## Copias de seguridad

`.github/workflows/copia.yml` hace cada noche una copia de toda la base de datos (usuarios incluidos), la cifra con tu contraseña y la guarda 30 días en la pestaña **Actions** de GitHub. Las fotos (Storage) no entran en la copia.

Para activarla, en GitHub: **Settings > Secrets and variables > Actions > New repository secret**, y crea dos:

- `SUPABASE_DB_URL`: en Supabase, botón **Connect** (arriba) > **Session pooler** > copia la cadena `postgresql://…` y cambia `[YOUR-PASSWORD]` por la contraseña de la base de datos (si no la recuerdas, se cambia en **Project Settings > Database**).
- `BACKUP_PASSPHRASE`: una contraseña larga (20 caracteres o más) solo para cifrar las copias. Guárdala en tu gestor de contraseñas: sin ella las copias no se pueden abrir.

Después, en **Actions > Copia de seguridad > Run workflow**, lánzala una vez para comprobar que sale en verde. GitHub desactiva las tareas programadas de un repositorio público si pasan 60 días sin cambios: si te avisa, vuelve a activarla en **Actions**.

Para recuperar una copia: descárgala desde **Actions** (aparece al final de cada ejecución), y en una terminal:

```bash
gpg -d foropayos-AAAA-MM-DD.tar.gz.gpg > copia.tar.gz
tar -xzf copia.tar.gz
```

Dentro están `roles.sql`, `esquema.sql` y `datos.sql`, que se cargan en ese orden en un proyecto nuevo de Supabase siguiendo su guía de restauración («Migrating within Supabase»).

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

También se puede pasar sin abrir el navegador, como hace GitHub:

```bash
.venv\Scripts\python -m pip install -r tests/ui/requirements.txt
.venv\Scripts\python -m playwright install chromium
.venv\Scripts\python tests/ui/run_headless.py
```

**En GitHub:** `.github/workflows/pruebas.yml` busca claves secretas y pasa las dos baterías cada vez que subes cambios. Si algo falla, GitHub te avisa por correo y el cambio aparece con una cruz roja en la pestaña **Actions**. Netlify publica aunque fallen, así que mira la cruz antes de dar nada por bueno.

## Desarrollo local

```bash
python -m http.server 5173 --bind 127.0.0.1 --directory public
```
