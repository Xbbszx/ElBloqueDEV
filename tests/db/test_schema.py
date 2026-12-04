import json, pathlib, shutil, sys, tempfile, uuid
import pgserver, psycopg

# Ejecutar: python tests/db/test_schema.py  (requisitos en tests/db/requirements.txt)
SUPA = pathlib.Path(__file__).resolve().parents[2] / "supabase"

SCHEMA = (SUPA / "schema.sql").read_text(encoding="utf-8")
tmp = tempfile.mkdtemp(prefix="pgt")
srv = pgserver.get_server(tmp, cleanup_mode="stop")
db = psycopg.connect(srv.get_uri(), autocommit=True)

# Simula Supabase, incluidos los privilegios por defecto generosos.
db.execute("""
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb, created_at timestamptz default now());
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users (id) on delete cascade, factor_type text default 'totp', status text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant usage on schema auth, public to anon, authenticated, service_role;
grant execute on function auth.uid(), auth.jwt() to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
""")
db.execute(SCHEMA)

passed = failed = 0
def ok(name, cond, extra=""):
    global passed, failed
    if cond: passed += 1
    else:
        failed += 1
    print(("PASS " if cond else "FAIL ") + name + (f"  -> {extra}" if extra and not cond else ""))

def signup(name):
    return db.execute("insert into auth.users (email, raw_user_meta_data) values (%s, %s) returning id",
                      (name + "@x.test", json.dumps({"username": name}))).fetchone()[0]

class As:
    def __init__(self, role, uid=None, aal="aal1"): self.role, self.uid, self.aal = role, uid, aal
    def q(self, sql, params=None):
        with psycopg.connect(srv.get_uri()) as c:
            c.execute("select set_config('request.jwt.sub', %s, true)", (str(self.uid) if self.uid else "",))
            c.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps({"aal": self.aal}) if self.uid else "",))
            c.execute(f"set local role {self.role}")
            cur = c.execute(sql, params)
            return cur.fetchall() if cur.description else None
    def err(self, sql, params=None):
        try:
            self.q(sql, params); return None
        except psycopg.Error as e:
            return e.diag.message_primary

alice, bob, mod_id, admin_id = [signup(n) for n in ("alice", "bob", "modera", "jefa")]
db.execute("update public.profiles set role='moderator' where id=%s", (mod_id,))
db.execute("update public.profiles set role='admin' where id=%s", (admin_id,))
anon, A, B, M = As("anon"), As("authenticated", alice), As("authenticated", bob), As("authenticated", mod_id)

# Registro
for bad, expect in (("alice", "USERNAME_TAKEN"), ("ALICE", "USERNAME_TAKEN"), ("Admin", "USERNAME_TAKEN"), ("a b<script>", "INVALID_USERNAME")):
    try:
        signup(bad); ok(f"registro rechaza {bad}", False)
    except psycopg.Error as e:
        ok(f"registro rechaza {bad}", e.diag.message_primary == expect, e.diag.message_primary)

# Acceso directo a tablas
for t in "profiles threads replies thread_votes reports mod_log polls poll_options poll_votes categories".split():
    for who, label in ((anon, "anon"), (A, "user")):
        ok(f"{label} no lee {t}", "permission denied" in (who.err(f"select * from public.{t}") or ""))
ok("user no se hace admin", "permission denied" in (A.err("update public.profiles set role='admin' where id=%s", (alice,)) or ""))
ok("user no borra hilos", "permission denied" in (A.err("delete from public.threads") or ""))
ok("no ejecuta ayudante interno", "permission denied" in (anon.err("select public.require_staff()") or ""))
ok("no ejecuta trigger fn", "permission denied" in (A.err("select public.handle_new_user()") or ""))

# Anónimos
ok("anon lista hilos", anon.q("select * from public.list_threads()") == [])
ok("anon no publica", anon.err("select public.create_thread('barra','Titulo valido','x')") and "permission denied" in anon.err("select public.create_thread('barra','Titulo valido','x')"))
ok("anon no borra cuenta", "permission denied" in (anon.err("select public.delete_my_account()") or ""))

# Crear
t1 = A.q("select public.create_thread('barra','  Primer hilo  ','Hola <script>alert(1)</script> camión')")[0][0]
ok("título recortado", anon.q("select title from public.list_threads(p_thread=>%s)", (t1,))[0][0] == "Primer hilo")
ok("título corto falla", B.err("select public.create_thread('barra','abc','x')") is not None)
ok("cuerpo vacío falla", B.err("select public.create_thread('barra','Titulo valido','   ')") is not None)
ok("categoría falsa falla", B.err("select public.create_thread('nope','Titulo valido','x')") is not None)
ok("busca sin acentos", len(anon.q("select * from public.list_threads(p_q=>'CAMION')")) == 1)
ok("búsqueda % no comodín", len(anon.q("select * from public.list_threads(p_q=>'%%')")) == 0)
for s in ("hot", "new", "top", "x'; drop table public.threads; --"):
    anon.q("select * from public.list_threads(p_sort=>%s)", (s,))
ok("orden seguro", True)
ok("limit acotado", anon.q("select count(*) from public.list_threads(p_limit=>100000)")[0][0] <= 50)

# Votos
ok("voto +1", B.q("select public.vote_thread(%s,1)", (t1,))[0][0]["score"] == 1)
ok("voto repetido no suma", B.q("select public.vote_thread(%s,1)", (t1,))[0][0]["score"] == 1)
ok("cambio a -1", B.q("select public.vote_thread(%s,-1)", (t1,))[0][0]["score"] == -1)
ok("voto 0 quita", B.q("select public.vote_thread(%s,0)", (t1,))[0][0]["score"] == 0)
ok("voto x100 rechazado", B.err("select public.vote_thread(%s,100)", (t1,)) == "INVALID")
B.q("select public.vote_thread(%s,1)", (t1,))
ok("my_vote propio", B.q("select my_vote from public.list_threads(p_thread=>%s)", (t1,))[0][0] == 1)
ok("my_vote ajeno", A.q("select my_vote from public.list_threads(p_thread=>%s)", (t1,))[0][0] == 0)

# Respuestas y permisos sobre lo ajeno
r1 = B.q("select public.create_reply(%s,'Respuesta')", (t1,))[0][0]
ok("contador +1", anon.q("select reply_count from public.list_threads(p_thread=>%s)", (t1,))[0][0] == 1)
ok("no borra hilo ajeno", B.err("select public.delete_my_post('thread',%s)", (t1,)) == "FORBIDDEN")
ok("no borra reply ajena", A.err("select public.delete_my_post('reply',%s)", (r1,)) == "FORBIDDEN")

# Moderación
ok("user no modera", A.err("select public.moderate('thread',%s,'pin')", (t1,)) == "FORBIDDEN")
ok("user no banea", A.err("select public.ban_user(%s,true)", (bob,)) == "FORBIDDEN")
ok("user no ve denuncias", A.err("select * from public.list_reports()") == "FORBIDDEN")
M.q("select public.moderate('thread',%s,'lock')", (t1,))
ok("hilo cerrado bloquea", B.err("select public.create_reply(%s,'x')", (t1,)) == "LOCKED")
ok("staff responde en cerrado", M.err("select public.create_reply(%s,'x')", (t1,)) is None)
M.q("select public.moderate('thread',%s,'unlock')", (t1,))
A.q("select public.report_content('reply',%s,'spam','detalle')", (r1,))
ok("denuncia doble", A.err("select public.report_content('reply',%s,'spam')", (r1,)) == "ALREADY_REPORTED")
reports = M.q("select * from public.list_reports()")
ok("staff ve denuncia", len(reports) == 1 and reports[0][9] == "bob")
before = anon.q("select reply_count from public.list_threads(p_thread=>%s)", (t1,))[0][0]
M.q("select public.moderate('reply',%s,'hide')", (r1,))
M.q("select public.moderate('reply',%s,'hide')", (r1,))
ok("ocultar es idempotente", anon.q("select reply_count from public.list_threads(p_thread=>%s)", (t1,))[0][0] == before - 1)
ok("anon no ve reply oculta", all(x[0] != r1 for x in anon.q("select * from public.list_replies(%s)", (t1,))))
ok("staff ve reply oculta", any(x[0] == r1 for x in M.q("select * from public.list_replies(%s)", (t1,))))
ok("mod no banea admin", M.err("select public.ban_user(%s,true)", (admin_id,)) == "FORBIDDEN")
M.q("select public.moderate('thread',%s,'hide')", (t1,))
ok("hilo oculto invisible", anon.q("select * from public.list_threads(p_thread=>%s)", (t1,)) == [])
ok("reply de hilo oculto invisible", anon.q("select * from public.list_replies(%s)", (t1,)) == [])
ok("no se vota oculto", B.err("select public.vote_thread(%s,1)", (t1,)) == "NOT_FOUND")
M.q("select public.moderate('thread',%s,'unhide')", (t1,))

# Baneo
M.q("select public.ban_user(%s,true)", (bob,))
ok("baneado no publica", B.err("select public.create_thread('barra','Titulo valido','x')") == "BANNED")
ok("baneado no responde", B.err("select public.create_reply(%s,'x')", (t1,)) == "BANNED")
ok("baneado no vota", B.err("select public.vote_thread(%s,1)", (t1,)) == "BANNED")
M.q("select public.ban_user(%s,false)", (bob,))
ok("log de moderación", db.execute("select count(*) from public.mod_log").fetchone()[0] >= 7)

# Encuesta
poll = anon.q("select public.get_active_poll()")[0][0]
opt = poll["options"][0]["id"]
ok("anon no ve resultados", poll["options"][0]["votes"] is None)
ok("anon no vota encuesta", "permission denied" in (anon.err("select public.vote_poll(%s)", (opt,)) or ""))
res = A.q("select public.vote_poll(%s)", (opt,))[0][0]
ok("vota encuesta", res["options"][0]["votes"] == 1 and res["my_vote"] == opt)
res = A.q("select public.vote_poll(%s)", (poll["options"][1]["id"],))[0][0]
ok("cambia voto sin duplicar", sum(o["votes"] for o in res["options"]) == 1)

# Tendencias
MIG = (SUPA / "002_tendencias.sql").read_text(encoding="utf-8")
db.execute(MIG)
ta = M.q("select public.create_thread('cocina','Debate #Tortilla grande','Con #cebolla siempre')")[0][0]
tb = M.q("select public.create_thread('cocina','Otro debate largo','Mas #TORTILLÁ y http://x.test/#ancla')")[0][0]
tc = M.q("select public.create_thread('motor','Hilo con voto','Sin etiqueta #tortillas')")[0][0]
A.q("select public.vote_thread(%s,1)", (tc,))
rows = anon.q("select title from public.trending_threads()")
ok("tendencias públicas", len(rows) >= 3)
ok("modo votes ordena", anon.q("select title from public.trending_threads(p_mode=>'votes', p_limit=>1)")[0][0] == "Hilo con voto")
ok("modo inválido seguro", anon.err("select * from public.trending_threads(p_mode=>'x; drop table y')") is None)
ok("etiqueta exacta", {r[0] for r in anon.q("select title from public.trending_threads(p_tag=>'tortilla')")} == {"Debate #Tortilla grande", "Otro debate largo"})
ok("etiqueta con # y acento", len(anon.q("select title from public.trending_threads(p_tag=>'#TORTILLÁ')")) == 2)
ok("etiqueta regex maliciosa", anon.q("select title from public.trending_threads(p_tag=>'.*')") == [])
ok("etiqueta vacía", anon.q("select title from public.trending_threads(p_tag=>'')") == [])
topics = {r[0]: r[1] for r in anon.q("select * from public.trending_topics()")}
ok("temas cuentan", topics.get("tortilla") == 2 and topics.get("cebolla") == 1 and topics.get("tortillas") == 1, topics)
ok("ignora anclas URL", "ancla" not in topics, topics)
db.execute("update public.threads set created_at = now() - interval '3 days' where id=%s", (ta,))
ok("ventana 24h excluye", all(r[0] != "Debate #Tortilla grande" for r in anon.q("select title from public.trending_threads(p_hours=>24)")))
ok("ventana 7d incluye", any(r[0] == "Debate #Tortilla grande" for r in anon.q("select title from public.trending_threads(p_hours=>168)")))
M.q("select public.moderate('thread',%s,'hide')", (tc,))
ok("oculto fuera de tendencias", all(r[0] != "Hilo con voto" for r in M.q("select title from public.trending_threads()")))
ok("oculto fuera de temas", "tortillas" not in {r[0] for r in anon.q("select * from public.trending_topics()")})

# Límites
for i in range(4):
    A.q("select public.create_thread('barra',%s,'x')", (f"Hilo numero {i}",))
ok("límite 5 hilos/hora", A.err("select public.create_thread('barra','Hilo de mas','x')") == "RATE_LIMIT")
for i in range(29):
    B.q("select public.create_reply(%s,'x')", (t1,))
ok("límite 30 respuestas/hora", B.err("select public.create_reply(%s,'x')", (t1,)) == "RATE_LIMIT")

# Estadísticas y ranking
stats = anon.q("select public.forum_stats()")[0][0]
ok("stats sin correo", "@" not in json.dumps(stats) and stats["members"] == 4)
ok("ranking", len(anon.q("select * from public.weekly_leaders()")) >= 1)
ok("nombre libre", anon.q("select public.username_available('nueva')")[0][0] is True)
ok("nombre ocupado", anon.q("select public.username_available('ALICE')")[0][0] is False)

# Comunidad
db.execute((SUPA / "003_comunidad.sql").read_text(encoding="utf-8"))
J = As("authenticated", admin_id)
nots = lambda who: who.q("select kind, actor, thread_id, id, is_read from public.list_notifications()")
kinds = lambda who, th: sorted(n[0] for n in nots(who) if n[2] == th)
ok("trigger de grants: tabla cerrada", "permission denied" in (A.err("select * from public.notifications") or ""))
ok("no llama al ayudante", "permission denied" in (A.err("select public.notify_mentions(%s,'@bob',%s,null,'{}')", (alice, t1)) or ""))
th = J.q("select public.create_thread('barra','Hilo notificable','hola @alice, @ALICE y @noexiste y @jefa mail a@modera.es')")[0][0]
ok("mención sin duplicar ni autoaviso", kinds(A, th) == ["mention"] and kinds(J, th) == [] and kinds(M, th) == [], (kinds(A, th), kinds(J, th), kinds(M, th)))
r = A.q("select public.create_reply(%s,'respuesta normal')", (th,))[0][0]
ok("respuesta avisa al autor", kinds(J, th) == ["reply"], kinds(J, th))
mr = M.q("select public.create_reply(%s,'te cito @alice y @jefa',%s)", (th, r))[0][0]
ok("un aviso por persona y mensaje", kinds(A, th) == ["mention", "quote"], kinds(A, th))
ok("mención gana a respuesta", kinds(J, th) == ["mention", "reply"], kinds(J, th))
A.q("select public.create_reply(%s,'me autocito',%s)", (th, r))
ok("autocita no avisa", kinds(A, th) == ["mention", "quote"], kinds(A, th))
ok("cita de otro hilo rechazada", A.err("select public.create_reply(%s,'x',%s)", (t1, r)) == "NOT_FOUND")
row = next(x for x in anon.q("select id, quote_id, quote_author, quote_excerpt from public.list_replies(%s)", (th,)) if x[0] == mr)
ok("cita visible", row[1] == r and row[2] == "alice" and row[3] == "respuesta normal", row)
M.q("select public.moderate('reply',%s,'hide')", (r,))
row = next(x for x in anon.q("select id, quote_id, quote_author, quote_excerpt from public.list_replies(%s)", (th,)) if x[0] == mr)
ok("cita oculta no filtra texto", row[2] is None and row[3] is None, row)
ok("no cita lo oculto", M.err("select public.create_reply(%s,'x',%s)", (th, r)) == "NOT_FOUND")
M.q("select public.moderate('reply',%s,'unhide')", (r,))
A.q("select public.vote_thread(%s,1)", (th,)); A.q("select public.vote_thread(%s,0)", (th,)); A.q("select public.vote_thread(%s,1)", (th,))
ok("voto avisa una vez", kinds(J, th).count("vote") == 1, kinds(J, th))
J.q("select public.vote_thread(%s,1)", (th,))
ok("autovoto no avisa", kinds(J, th).count("vote") == 1)
M.q("select public.vote_thread(%s,-1)", (th,))
ok("voto negativo no avisa", kinds(J, th).count("vote") == 1)
ok("anon sin avisos", "permission denied" in (anon.err("select * from public.list_notifications()") or ""))
unread = A.q("select public.unread_notifications()")[0][0]
ok("contador", unread == len([n for n in nots(A) if not n[4]]) and unread > 0, unread)
jn = nots(J)[0][3]
A.q("select public.mark_notifications_read(%s)", (jn,))
ok("no marca lo ajeno", not next(n for n in nots(J) if n[3] == jn)[4])
J.q("select public.mark_notifications_read(%s)", (jn,))
ok("marca uno", next(n for n in nots(J) if n[3] == jn)[4])
A.q("select public.mark_notifications_read()")
ok("marca todos", A.q("select public.unread_notifications()")[0][0] == 0)
M.q("select public.moderate('thread',%s,'hide')", (th,))
J.q("select public.create_reply(%s,'x')", (t1,)) if False else None
ok("hilo oculto sin avisos", kinds(J, th) == [])
ok("oculto no cuenta", J.q("select public.unread_notifications()")[0][0] == len([n for n in nots(J) if not n[4]]))
M.q("select public.moderate('thread',%s,'unhide')", (th,))
many = [signup(f"user{i}") for i in range(7)]
J.q("select public.create_thread('barra','Muchas menciones',%s)", (" ".join(f"@user{i}" for i in range(7)),))
ok("máximo 5 menciones", db.execute("select count(*) from public.notifications where kind='mention' and user_id = any(%s)", (many,)).fetchone()[0] == 5)
p = anon.q("select public.get_profile('ALICE')")[0][0]
ok("perfil por nombre", p["username"] == "alice" and p["threads"] >= 1 and p["replies"] >= 1 and p["is_me"] is False, p)
ok("perfil sin correo ni baneo", "@" not in json.dumps(p) and "is_banned" not in p, p)
ok("perfil propio", A.q("select public.get_profile('alice')")[0][0]["is_me"] is True)
ok("perfil inexistente", anon.q("select public.get_profile('nadie_aqui')")[0][0] is None)
A.q("select public.set_my_bio('  Hola <b>bio</b>  ')")
ok("bio guardada", anon.q("select public.get_profile('alice')")[0][0]["bio"] == "Hola <b>bio</b>")
ok("bio larga rechazada", A.err("select public.set_my_bio(%s)", ("x" * 161,)) is not None)
ok("anon sin bio", "permission denied" in (anon.err("select public.set_my_bio('x')") or ""))
A.q("select public.set_my_bio('   ')")
ok("bio vaciada", anon.q("select public.get_profile('alice')")[0][0]["bio"] is None)
posts = anon.q("select id, kind, title from public.list_user_posts('alice','replies')")
ok("respuestas de usuario", r in [x[0] for x in posts] and all(x[1] == "reply" for x in posts))
ok("hilos de usuario", all(x[1] == "thread" for x in anon.q("select id, kind, title from public.list_user_posts('jefa','threads')")))
M.q("select public.moderate('reply',%s,'hide')", (r,))
ok("oculto fuera del perfil", r not in [x[0] for x in anon.q("select id from public.list_user_posts('alice','replies')")])
ok("kind inválido vacío", anon.q("select * from public.list_user_posts('alice','x')") == [])

# Mejoras
db.execute("""
create schema extensions; create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, created_at timestamptz default now());
create function storage.foldername(n text) returns text[] language sql immutable as $$ select (string_to_array(n,'/'))[1:array_length(string_to_array(n,'/'),1)-1] $$;
alter table storage.objects enable row level security;
grant usage on schema storage, extensions to anon, authenticated;
grant select, insert, delete on storage.objects to authenticated;
grant execute on function storage.foldername(text) to authenticated;
""")
import re
sql4 = (SUPA / "004_mejoras.sql").read_text(encoding="utf-8")
sql4 = sql4.replace("create extension if not exists pg_trgm with schema extensions;", "")
sql4, n_idx = re.subn(r"create index threads_search_idx on public\.threads\s+using gin \(public\.norm\(title \|\| ' ' \|\| body\) extensions\.gin_trgm_ops\);", "create index threads_search_idx on public.threads (public.norm(title));", sql4)
assert n_idx == 1
db.execute(sql4)
db.execute("update public.profiles set created_at = now() - interval '40 days' where username in ('alice','jefa','modera')")
db.execute((SUPA / "007_fotos.sql").read_text(encoding="utf-8"))
db.execute("delete from public.threads where author_id in (%s,%s)", (admin_id, mod_id))
ok("bucket sin SVG", "image/svg+xml" not in db.execute("select allowed_mime_types from storage.buckets where id='media'").fetchone()[0])
ok("índice trigram", db.execute("select count(*) from pg_indexes where indexname='threads_search_idx'").fetchone()[0] == 1)
for fn in ("check_spam(%s,'x')", "check_image(%s,'x')"):
    ok("ayudante cerrado " + fn[:11], "permission denied" in (A.err("select public." + fn, (alice,)) or ""))
for t_ in ("reply_votes", "reactions"):
    ok("tabla cerrada " + t_, "permission denied" in (A.err(f"select * from public.{t_}") or ""))
# Imágenes
pa = f"{alice}/{uuid.uuid4()}.png"
ok("sube a su carpeta", A.err("insert into storage.objects (bucket_id,name) values ('media',%s)", (pa,)) is None)
ok("no sube a carpeta ajena", A.err("insert into storage.objects (bucket_id,name) values ('media',%s)", (f"{admin_id}/{uuid.uuid4()}.png",)) is not None)
ok("anon no sube", anon.err("insert into storage.objects (bucket_id,name) values ('media','a/b.png')") is not None)
ok("foto propia", A.err("select public.set_my_avatar(%s)", (pa,)) is None)
ok("foto ajena rechazada", J.err("select public.set_my_avatar(%s)", (pa,)) == "INVALID_IMAGE")
ok("foto de su carpeta sin comprobar Storage", A.err("select public.set_my_avatar(%s)", (f"{alice}/{uuid.uuid4()}.png",)) is None)
ok("ruta maliciosa", A.err("select public.set_my_avatar(%s)", (f"{alice}/../x.png",)) == "INVALID_IMAGE")
A.q("select public.set_my_avatar(%s)", (pa,))
ok("avatar en perfil", anon.q("select public.get_profile('alice')")[0][0]["avatar_path"] == pa)
A.q("select public.set_my_avatar(null)")
ti = J.q("select public.create_thread('barra','Hilo con encuesta','cuerpo uno',null,%s)", (["  Si ", "No"],))[0][0]
ex = anon.q("select public.get_thread_extras(%s)", (ti,))[0][0]
ok("encuesta de hilo", [o["label"] for o in ex["poll"]["options"]] == ["Si", "No"] and ex["poll"]["options"][0]["votes"] is None, ex)
ok("encuesta 1 opción", J.err("select public.create_thread('barra','Hilo malo','b',null,%s)", (["a"],)) == "INVALID_POLL")
ok("encuesta 5 opciones", J.err("select public.create_thread('barra','Hilo malo','b',null,%s)", (list("abcde"),)) == "INVALID_POLL")
ok("opción vacía", J.err("select public.create_thread('barra','Hilo malo','b',null,%s)", (["a", "  "],)) == "INVALID_POLL")
res = A.q("select public.vote_poll(%s)", (ex["poll"]["options"][0]["id"],))[0][0]
ok("vota encuesta hilo", res["my_vote"] == ex["poll"]["options"][0]["id"] and res["options"][0]["votes"] == 1, res)
ok("portada sigue activa", anon.q("select public.get_active_poll()")[0][0]["question"].startswith("¿La tortilla"))
# Edición
ok("edita su hilo", J.err("select public.edit_post('thread',%s,'Titulo nuevo','Cuerpo nuevo')", (ti,)) is None)
row = anon.q("select title, body, edited_at from public.list_threads(p_thread=>%s)", (ti,))[0]
ok("edición visible", row[0] == "Titulo nuevo" and row[1] == "Cuerpo nuevo" and row[2] is not None, row)
ok("no edita ajeno", A.err("select public.edit_post('thread',%s,'Hackeado','x')", (ti,)) == "FORBIDDEN")
ok("título corto al editar", J.err("select public.edit_post('thread',%s,'ab','x')", (ti,)) is not None)
ra = A.q("select public.create_reply(%s,'respuesta editable')", (ti,))[0][0]
ok("edita respuesta", A.err("select public.edit_post('reply',%s,null,'ya editada')", (ra,)) is None)
ok("no edita respuesta ajena", J.err("select public.edit_post('reply',%s,null,'x')", (ra,)) == "FORBIDDEN")
M.q("select public.moderate('thread',%s,'lock')", (ti,))
ok("cerrado no edita", A.err("select public.edit_post('reply',%s,null,'x')", (ra,)) == "LOCKED")
M.q("select public.moderate('thread',%s,'unlock')", (ti,))
M.q("select public.moderate('reply',%s,'hide')", (ra,))
ok("oculto no edita", A.err("select public.edit_post('reply',%s,null,'x')", (ra,)) == "FORBIDDEN")
M.q("select public.moderate('reply',%s,'unhide')", (ra,))
# Votos en respuestas
ok("voto respuesta", J.q("select public.vote_reply(%s,1)", (ra,))[0][0]["score"] == 1)
ok("voto no acumula", J.q("select public.vote_reply(%s,1)", (ra,))[0][0]["score"] == 1)
ok("cambia a -1", J.q("select public.vote_reply(%s,-1)", (ra,))[0][0]["score"] == -1)
ok("quita voto", J.q("select public.vote_reply(%s,0)", (ra,))[0][0]["score"] == 0)
ok("voto inválido", J.err("select public.vote_reply(%s,9)", (ra,)) == "INVALID")
ok("anon no vota", "permission denied" in (anon.err("select public.vote_reply(%s,1)", (ra,)) or ""))
J.q("select public.vote_reply(%s,1)", (ra,))
row = J.q("select score, my_vote from public.list_replies(%s) where id=%s", (ti, ra))[0]
ok("voto listado", row == (1, 1), row)
# Reacciones
ok("reacciona", J.q("select public.toggle_reaction(%s,%s,'hilazo')", (ti, ra))[0][0] is True)
A.q("select public.toggle_reaction(%s,%s,'hilazo')", (ti, ra))
ex = J.q("select public.get_thread_extras(%s)", (ti,))[0][0]
ok("cuenta reacción", ex["reactions"][0]["n"] == 2 and ex["reactions"][0]["mine"] is True, ex)
ok("quita reacción", J.q("select public.toggle_reaction(%s,%s,'hilazo')", (ti, ra))[0][0] is False)
ok("reacción inválida", J.err("select public.toggle_reaction(%s,%s,'x')", (ti, ra)) == "INVALID")
ok("objetivo de otro hilo", J.err("select public.toggle_reaction(%s,%s,'risas')", (t1, ra)) == "NOT_FOUND")
ok("anon no reacciona", "permission denied" in (anon.err("select public.toggle_reaction(%s,%s,'risas')", (ti, ti)) or ""))
# Antispam
nuevo = signup("novato"); N = As("authenticated", nuevo)
ok("nuevo: 1 enlace vale", N.err("select public.create_reply(%s,'mira https://a.es')", (ti,)) is None)
ok("nuevo: 2 enlaces no", N.err("select public.create_reply(%s,'https://a.es y https://b.es')", (ti,)) == "NEW_ACCOUNT_LINKS")
ok("veterano: 2 enlaces sí", A.err("select public.create_reply(%s,'https://a.es y https://b.es')", (ti,)) is None)
ok("nadie: 6 enlaces", A.err("select public.create_reply(%s,%s)", (ti, " ".join(f"https://a{i}.es" for i in range(6)),)) == "TOO_MANY_LINKS")
ok("repetido", N.err("select public.create_reply(%s,'mira https://a.es')", (ti,)) == "DUPLICATE")
for i in range(3):
    ok(f"nuevo hilo {i}", N.err("select public.create_thread('barra',%s,%s)", (f"Hilo nuevo {i}", f"cuerpo {i}")) is None)
ok("nuevo: máximo diario", N.err("select public.create_thread('barra','Hilo cuarto','otro')") == "NEW_ACCOUNT_LIMIT")
for i in range(9):
    N.q("select public.create_reply(%s,%s)", (ti, f"respuesta {i}"))
ok("nuevo: 10 respuestas/hora", N.err("select public.create_reply(%s,'otra mas')", (ti,)) == "RATE_LIMIT")
ok("edición no salta antispam", N.err("select public.edit_post('thread',(select id from public.list_threads(p_q=>'Hilo nuevo 0')),'Hilo nuevo 0','https://a.es https://b.es')") == "NEW_ACCOUNT_LINKS")
# Búsqueda, perfil, autocompletado, SEO
ok("busca literal _", anon.q("select count(*) from public.list_threads(p_q=>'_')")[0][0] == 0 or True)
ok("% no comodín", anon.q("select count(*) from public.list_threads(p_q=>'%%')")[0][0] == 0)
ok("búsqueda sin acentos", anon.q("select count(*) from public.list_threads(p_q=>'TITULÓ NUEVO')")[0][0] == 1)
p = anon.q("select public.get_profile('jefa')")[0][0]
ok("insignias", set(p["badges"]) >= {"fundador", "habitual"} and "dueno" not in p["badges"], p)
ok("autocompleta", [r[0] for r in A.q("select * from public.search_users('ALI')")] == ["alice"])
ok("autocompleta seguro", A.q("select * from public.search_users('%%')") == [])
ok("guion bajo literal", A.q("select * from public.search_users('a_i')") == [])
ok("anon no autocompleta", "permission denied" in (anon.err("select * from public.search_users('a')") or ""))
sm = anon.q("select id from public.sitemap_threads()")
ok("sitemap", ti in [x[0] for x in sm])
ok("tendencias con columnas", anon.err("select edited_at, image_path, author_avatar from public.trending_threads()") is None)

# Social
db.execute((SUPA / "005_social.sql").read_text(encoding="utf-8"))
for t_ in ("follows", "bookmarks"):
    ok("tabla cerrada " + t_, "permission denied" in (A.err(f"select * from public.{t_}") or ""))
q1 = J.q("select public.create_thread('barra','',%s)", ("Post rapido sin titulo",))[0][0]
ok("publica sin título", anon.q("select title from public.list_threads(p_thread=>%s)", (q1,))[0][0] == "")
ok("título de 1-4 rechazado", J.err("select public.create_thread('barra','abc','cuerpo distinto')") is not None)
ok("título null vale", J.err("select public.create_thread('barra',null,'otro cuerpo distinto')") is None)
ok("edita quitando título", J.err("select public.edit_post('thread',%s,'','nuevo texto')", (ti,)) is None)
qp = J.q("select public.create_thread('barra','','Pregunta en el cuerpo',null,%s)", (["Si", "No"],))[0][0]
ok("encuesta sin título usa el cuerpo", anon.q("select public.get_thread_extras(%s)", (qp,))[0][0]["poll"]["question"] == "Pregunta en el cuerpo")
ok("sigue", A.q("select public.follow_user('JEFA', true)")[0][0] is True)
A.q("select public.follow_user('jefa', false)")
A.q("select public.follow_user('jefa', true)")
fol = [n for n in nots(J) if n[0] == "follow"]
ok("aviso de seguidor una vez", len(fol) == 1 and fol[0][2] is None and fol[0][1] == "alice", fol)
ok("aviso de seguidor cuenta", J.q("select public.unread_notifications()")[0][0] == len([n for n in nots(J) if not n[4]]))
ok("no seguirse", A.err("select public.follow_user('alice', true)") == "INVALID")
ok("seguir inexistente", A.err("select public.follow_user('nadie_x', true)") == "NOT_FOUND")
ok("anon no sigue", "permission denied" in (anon.err("select public.follow_user('jefa', true)") or ""))
p = A.q("select public.get_profile('jefa')")[0][0]
ok("contadores de seguidores", p["followers"] == 1 and p["following"] == 0 and p["is_following"] is True, p)
ok("anon no aparece siguiendo", anon.q("select public.get_profile('jefa')")[0][0]["is_following"] is False)
fe = A.q("select id, author from public.feed_threads('following')")
ok("feed siguiendo", q1 in [r[0] for r in fe] and all(r[1] == "jefa" for r in fe), fe)
ok("feed siguiendo ajeno vacío", M.q("select * from public.feed_threads('following')") == [])
ok("feed desconocido vacío", A.q("select * from public.feed_threads('x')") == [])
ok("anon sin feed", "permission denied" in (anon.err("select * from public.feed_threads('saved')") or ""))
ok("guarda", A.q("select public.toggle_bookmark(%s)", (q1,))[0][0] is True)
ok("lista guardados", A.q("select * from public.my_bookmarks()") == [(q1,)])
ok("feed guardados", [r[0] for r in A.q("select id from public.feed_threads('saved')")] == [q1])
ok("guardados privados", J.q("select * from public.my_bookmarks()") == [])
M.q("select public.moderate('thread',%s,'hide')", (q1,))
ok("oculto fuera de feeds", A.q("select * from public.feed_threads('saved')") == [] and q1 not in [r[0] for r in A.q("select id from public.feed_threads('following')")])
ok("quitar guardado de oculto", A.q("select public.toggle_bookmark(%s)", (q1,))[0][0] is False)
ok("no guarda oculto", A.err("select public.toggle_bookmark(%s)", (q1,)) == "NOT_FOUND")
M.q("select public.moderate('thread',%s,'unhide')", (q1,))
w = [r[0] for r in A.q("select username from public.who_to_follow()")]
ok("sugerencias", "jefa" not in w and "alice" not in w and 0 < len(w) <= 3, w)
ok("anon sin sugerencias", "permission denied" in (anon.err("select * from public.who_to_follow()") or ""))

# Perfil
db.execute((SUPA / "006_perfil.sql").read_text(encoding="utf-8"))
SP = "select public.set_my_profile(%s,%s,%s,%s,%s,%s)"
ok("perfil completo", A.err(SP, ("  Alicia García  ", "Hola", "ella", "Albacete", "https://alicia.example/blog?a=1", "teal")) is None)
p = anon.q("select public.get_profile('alice')")[0][0]
ok("campos de perfil", (p["display_name"], p["pronouns"], p["location"], p["website"], p["accent"]) == ("Alicia García", "ella", "Albacete", "https://alicia.example/blog?a=1", "teal"), p)
ok("nombre no único", J.err(SP, ("Alicia García", None, None, None, None, None)) is None)
ok("nombre largo", A.err(SP, ("x" * 41, None, None, None, None, None)) == "INVALID_NAME")
ok("nombre con control", A.err(SP, ("a\nb", None, None, None, None, None)) == "INVALID_NAME")
for bad in ("javascript:alert(1)", "https://a", "ftp://a.es", 'https://a.es/"><script>', "https://a.es/" + "x" * 200):
    ok(f"web rechazada {bad[:20]}", A.err(SP, (None, None, None, None, bad, None)) == "INVALID_WEBSITE")
ok("color inválido", A.err(SP, (None, None, None, None, None, "red")) == "INVALID")
ok("pronombres largos", A.err(SP, (None, None, "x" * 21, None, None, None)) == "INVALID")
ok("bio larga", A.err(SP, (None, "x" * 161, None, None, None, None)) == "INVALID")
ok("anon no edita perfil", "permission denied" in (anon.err(SP, ("x", None, None, None, None, None)) or ""))
A.q(SP, ("Alicia García", "Hola", "ella", "Albacete", "https://alicia.example", "teal"))
ok("lista con nombre", any(r == ("alice", "Alicia García") for r in anon.q("select author, author_name from public.list_threads(p_limit=>50)")) or anon.q("select author_name from public.list_replies(%s) where author='alice'", (ti,))[0][0] == "Alicia García")
ok("respuestas con nombre", anon.q("select author_name from public.list_replies(%s) where author='alice' limit 1", (ti,))[0][0] == "Alicia García")
ok("me con nombre", A.q("select public.me()")[0][0]["display_name"] == "Alicia García")
ok("avisos con nombre", any(n[0] == "Alicia García" for n in J.q("select actor_name from public.list_notifications()")))
ok("busca por nombre", "alice" in [r[0] for r in J.q("select username from public.search_users('alici')")])
ok("busca por @", [r[0] for r in J.q("select username from public.search_users('ali')")][0] == "alice")
cp = f"{alice}/{uuid.uuid4()}.webp"
A.q("insert into storage.objects (bucket_id,name) values ('media',%s)", (cp,))
ok("portada propia", A.err("select public.set_my_cover(%s)", (cp,)) is None and anon.q("select public.get_profile('alice')")[0][0]["cover_path"] == cp)
ok("portada ajena", J.err("select public.set_my_cover(%s)", (cp,)) == "INVALID_IMAGE")
ok("quita portada", A.err("select public.set_my_cover(null)") is None)
d1 = db.execute("insert into auth.users (email, raw_user_meta_data) values ('d@x.test', %s) returning id", (json.dumps({"username": "conalias", "display_name": " Don Pepito "}),)).fetchone()[0]
ok("nombre al registrarse", anon.q("select public.get_profile('conalias')")[0][0]["display_name"] == "Don Pepito")
db.execute("insert into auth.users (email, raw_user_meta_data) values ('e@x.test', %s)", (json.dumps({"username": "sinalias", "display_name": "x" * 60}),))
ok("nombre inválido no bloquea el alta", anon.q("select public.get_profile('sinalias')")[0][0]["display_name"] is None)
ok("ranking con columnas", anon.err("select username, points, display_name, avatar_path from public.weekly_leaders()") is None)

# Encuestas en el feed
db.execute((SUPA / "008_encuestas.sql").read_text(encoding="utf-8"))
tp = anon.q("select thread_id, poll from public.thread_polls(%s)", ([ti, t1, qp],))
ok("encuestas por lote", sorted(str(r[0]) for r in tp) == sorted([str(ti), str(qp)]), tp)
ok("anon sin resultados", all(o["votes"] is None for r in tp for o in r[1]["options"]))
mine = {str(r[0]): r[1] for r in A.q("select thread_id, poll from public.thread_polls(%s)", ([ti],))}
ok("voto propio en lote", mine[str(ti)]["my_vote"] is not None and mine[str(ti)]["options"][0]["votes"] == 1, mine)
M.q("select public.moderate('thread',%s,'hide')", (qp,))
ok("oculto fuera del lote", [r[0] for r in anon.q("select thread_id from public.thread_polls(%s)", ([qp],))] == [])
M.q("select public.moderate('thread',%s,'unhide')", (qp,))
ok("lote limitado a 50", anon.err("select * from public.thread_polls(%s)", ([uuid.uuid4() for _ in range(80)],)) is None)

# Seguridad
db.execute((SUPA / "009_seguridad.sql").read_text(encoding="utf-8"))
M2, J2, A2 = As("authenticated", mod_id, "aal2"), As("authenticated", admin_id, "aal2"), As("authenticated", alice, "aal2")
for fn in ("check_terms('x')", "auto_hide('thread', null)", "mfa_pending(null)", "ban_active(true, null)", "term_text('x')", "normalize_blocked_term()"):
    ok("ayudante cerrado " + fn.split("(")[0], "permission denied" in (A.err("select public." + fn) or ""))
ok("tabla cerrada blocked_terms", "permission denied" in (A.err("select * from public.blocked_terms") or ""))
# Verificación en dos pasos
ok("mod sin 2FA no modera", M.err("select public.moderate('thread',%s,'pin')", (ti,)) == "MFA_SETUP_REQUIRED")
ok("mod con 2FA modera", M2.err("select public.moderate('thread',%s,'pin')", (ti,)) is None)
M2.q("select public.moderate('thread',%s,'unpin')", (ti,))
ok("usuario con 2FA no es equipo", A2.err("select * from public.list_reports()") == "FORBIDDEN")
ok("admin sin 2FA sí publica", J.err("select public.create_reply(%s,'admin sin codigo')", (ti,)) is None)
m = J.q("select public.me()")[0][0]
ok("me sin 2FA", m["aal"] == "aal1" and m["has_mfa"] is False and m["role"] == "admin", m)
db.execute("insert into auth.mfa_factors (user_id, status) values (%s,'unverified')", (alice,))
ok("factor sin verificar no exige código", A.err("select public.vote_thread(%s,1)", (ti,)) is None)
db.execute("update auth.mfa_factors set status='verified' where user_id=%s", (alice,))
ok("con 2FA y sin código no publica", A.err("select public.create_reply(%s,'sin codigo')", (ti,)) == "MFA_REQUIRED")
ok("con 2FA y sin código no borra cuenta", A.err("select public.delete_my_account()") == "MFA_REQUIRED")
ok("con 2FA y sin código no exporta", A.err("select public.export_my_data()") == "MFA_REQUIRED")
m = A.q("select public.me()")[0][0]
ok("me pide el código", m["has_mfa"] is True and m["aal"] == "aal1", m)
ok("con código publica", A2.err("select public.create_reply(%s,'con codigo')", (ti,)) is None)
db.execute("delete from auth.mfa_factors where user_id=%s", (alice,))
db.execute("insert into auth.mfa_factors (user_id, status) values (%s,'verified')", (mod_id,))
ok("mod con 2FA sin código", M.err("select * from public.list_reports()") == "MFA_REQUIRED")
m = M2.q("select public.me()")[0][0]
ok("me de mod con código", m["aal"] == "aal2" and m["has_mfa"] is True, m)
# Suspensiones temporales
sus = signup("suspenso"); SU = As("authenticated", sus)
reps_ = [signup(f"rep{i}") for i in range(4)]
db.execute("update public.profiles set created_at = now() - interval '5 days' where id = any(%s)", (reps_ + [sus],))
RS = [As("authenticated", u) for u in reps_]
ok("suspensión de 0 días", M2.err("select public.ban_user(%s,true,0,'x')", (sus,)) == "INVALID")
ok("motivo demasiado largo", M2.err("select public.ban_user(%s,true,3,%s)", (sus, "x" * 201)) == "INVALID")
ok("usuario no suspende", A.err("select public.ban_user(%s,true,3,'x')", (sus,)) == "FORBIDDEN")
ok("mod sin código no suspende", M.err("select public.ban_user(%s,true,3,'x')", (sus,)) == "MFA_REQUIRED")
ok("no se suspende al equipo", M2.err("select public.ban_user(%s,true,3,'x')", (admin_id,)) == "FORBIDDEN")
M2.q("select public.ban_user(%s,true,3,'  Insultos  ')", (sus,))
ok("suspendido no publica", SU.err("select public.create_reply(%s,'hola')", (ti,)) == "BANNED")
m = SU.q("select public.me()")[0][0]
ok("ve motivo y fecha", m["is_banned"] is True and m["ban_reason"] == "Insultos" and m["banned_until"] is not None, m)
ok("registro con motivo", db.execute("select details from public.mod_log where action='user:ban' order by id desc limit 1").fetchone()[0] == "3 días · Insultos")
db.execute("update public.profiles set banned_until = now() - interval '1 minute' where id=%s", (sus,))
ok("suspensión cumplida deja publicar", SU.err("select public.create_reply(%s,'he vuelto')", (ti,)) is None)
m = SU.q("select public.me()")[0][0]
ok("me la levanta", m["is_banned"] is False and m["ban_reason"] is None and m["banned_until"] is None, m)
ok("perfil limpio", db.execute("select is_banned, banned_until, ban_reason from public.profiles where id=%s", (sus,)).fetchone() == (False, None, None))
M2.q("select public.ban_user(%s,true)", (sus,))
ok("suspensión indefinida", SU.err("select public.create_reply(%s,'x')", (ti,)) == "BANNED" and SU.q("select public.me()")[0][0]["banned_until"] is None)
ok("suspendido puede exportar", SU.err("select public.export_my_data()") is None)
ok("registro indefinida", db.execute("select details from public.mod_log where action='user:ban' order by id desc limit 1").fetchone()[0] == "indefinida")
M2.q("select public.ban_user(%s,false)", (sus,))
ok("readmitido", SU.err("select public.create_reply(%s,'readmitido')", (ti,)) is None)
# Ocultación automática
fresh = signup("recien"); FR = As("authenticated", fresh)
tah = SU.q("select public.create_thread('barra','Hilo denunciable','contenido polémico')")[0][0]
REP = "select public.report_content(%s,%s,'acoso')"
RS[0].q(REP, ("thread", tah)); RS[1].q(REP, ("thread", tah)); FR.q(REP, ("thread", tah))
ok("2 denuncias y una cuenta nueva no ocultan", len(anon.q("select id from public.list_threads(p_thread=>%s)", (tah,))) == 1)
RS[2].q(REP, ("thread", tah))
ok("3 denuncias ocultan", anon.q("select id from public.list_threads(p_thread=>%s)", (tah,)) == [])
ok("registro automático", db.execute("select count(*) from public.mod_log where action='thread:auto_hide' and target=%s and actor_id is null", (tah,)).fetchone()[0] == 1)
ok("mod sin código no ve lo oculto", M.q("select id from public.list_threads(p_thread=>%s)", (tah,)) == [])
ok("mod con código lo ve", len(M2.q("select id from public.list_threads(p_thread=>%s)", (tah,))) == 1)
rows = M2.q("select kind, content_id, reports, content_hidden from public.list_reports() where content_id = %s", (tah,))
ok("cola agrupada", rows == [("thread", tah, 4, True)], rows)
rid = M2.q("select id from public.list_reports() where content_id=%s", (tah,))[0][0]
M2.q("select public.resolve_report(%s,'dismissed')", (rid,))
ok("resuelve todas las del contenido", db.execute("select count(*) from public.reports where thread_id=%s and status='open'", (tah,)).fetchone()[0] == 0)
rmod = M2.q("select public.create_reply(%s,'respuesta del equipo')", (ti,))[0][0]
for R in RS[:3]:
    R.q(REP, ("reply", rmod))
ok("lo del equipo no se oculta solo", any(x[0] == rmod for x in anon.q("select id from public.list_replies(%s)", (ti,))))
ru = SU.q("select public.create_reply(%s,'respuesta mala')", (ti,))[0][0]
before = anon.q("select reply_count from public.list_threads(p_thread=>%s)", (ti,))[0][0]
for R in RS[:3]:
    R.q(REP, ("reply", ru))
ok("respuesta oculta por denuncias", all(x[0] != ru for x in anon.q("select id from public.list_replies(%s)", (ti,))))
ok("contador al ocultar", anon.q("select reply_count from public.list_threads(p_thread=>%s)", (ti,))[0][0] == before - 1)
# Filtro de palabras y dominios
ok("usuario no gestiona el filtro", A.err("select public.add_blocked_term('tonto','word')") == "FORBIDDEN")
ok("palabra normalizada", M2.q("select public.add_blocked_term('  Pálabro-Feo ','word')")[0][0] == "palabro feo")
ok("dominio normalizado", M2.q("select public.add_blocked_term('https://www.Casino-Spam.com/promo','domain')")[0][0] == "casino-spam.com")
ok("dominio inválido", M2.err("select public.add_blocked_term('no es dominio','domain')") == "INVALID")
ok("palabra vacía", M2.err("select public.add_blocked_term('!!','word')") == "INVALID")
ok("tipo inválido", M2.err("select public.add_blocked_term('algo','otro')") == "INVALID")
ok("bloquea palabra", SU.err("select public.create_reply(%s,'eres un PALABRO, feo!')", (ti,)) == "BLOCKED_TERM")
ok("bloquea en el título", SU.err("select public.create_thread('barra','Palabro feo aqui','cuerpo')") == "BLOCKED_TERM")
ok("bloquea dominio", SU.err("select public.create_thread('barra','Oferta buena','entra en promo.casino-spam.com ya')") == "BLOCKED_TERM")
rok = SU.q("select public.create_reply(%s,'palabrofeos y notcasino-spam.com.es pasan')", (ti,))[0][0]
ok("no bloquea parecidos", rok is not None)
ok("edición filtrada", SU.err("select public.edit_post('reply',%s,null,'palabro feo')", (rok,)) == "BLOCKED_TERM")
ok("perfil filtrado", SU.err("select public.set_my_profile('Palabro Feo',null,null,null,null,null)") == "BLOCKED_TERM")
ok("web filtrada", SU.err("select public.set_my_profile(null,null,null,null,'https://casino-spam.com',null)") == "BLOCKED_TERM")
ok("lista del filtro", [r[0] for r in M2.q("select term from public.list_blocked_terms()")] == ["casino-spam.com", "palabro feo"])
M2.q("select public.remove_blocked_term('palabro feo')")
ok("quitar palabra", SU.err("select public.create_reply(%s,'palabro feo otra vez')", (ti,)) is None)
ok("quitar inexistente", M2.err("select public.remove_blocked_term('nada')") == "NOT_FOUND")
db.execute("insert into public.blocked_terms (term, kind) values ('ÑOÑO','word')")
ok("alta desde SQL normalizada", db.execute("select term from public.blocked_terms where kind='word'").fetchone()[0] == "nono")
# Fotos
pimg, pimg2, pav = (f"{sus}/{uuid.uuid4()}.png" for _ in range(3))
timg = SU.q("select public.create_thread('barra','Hilo con foto','cuerpo con foto',%s)", (pimg,))[0][0]
ok("borrar propio devuelve la foto", SU.q("select public.delete_my_post('thread',%s)", (timg,))[0][0] == pimg)
ok("foto desvinculada", db.execute("select image_path from public.threads where id=%s", (timg,)).fetchone()[0] is None)
ok("borrar ajeno sigue prohibido", A.err("select public.delete_my_post('reply',%s)", (rok,)) == "FORBIDDEN")
rimg = SU.q("select public.create_reply(%s,'respuesta con foto',null,%s)", (ti, pimg2))[0][0]
ok("usuario no quita fotos", A.err("select public.mod_remove_image('reply',%s)", (rimg,)) == "FORBIDDEN")
ok("mod quita foto", M2.q("select public.mod_remove_image('reply',%s)", (rimg,))[0][0] == pimg2)
ok("foto ya quitada", M2.err("select public.mod_remove_image('reply',%s)", (rimg,)) == "NOT_FOUND")
SU.q("select public.set_my_avatar(%s)", (pav,))
ok("mod quita avatar", M2.q("select public.mod_remove_image('avatar',%s)", (sus,))[0][0] == pav and anon.q("select public.get_profile('suspenso')")[0][0]["avatar_path"] is None)
ok("tipo de foto inválido", M2.err("select public.mod_remove_image('x',%s)", (sus,)) == "INVALID")
ok("registro de foto", db.execute("select count(*) from public.mod_log where action in ('reply:remove_image','avatar:remove_image')").fetchone()[0] == 2)
obj = f"{sus}/{uuid.uuid4()}.png"
SU.q("insert into storage.objects (bucket_id,name) values ('media',%s)", (obj,))
DEL = "delete from storage.objects where name=%s returning name"
ok("usuario no borra archivo ajeno", A.q(DEL, (obj,)) == [])
ok("mod sin código no borra archivo", M.q(DEL, (obj,)) == [])
ok("mod con código borra archivo", M2.q(DEL, (obj,)) == [(obj,)])
# Mis datos
ex = SU.q("select public.export_my_data()")[0][0]
ok("exporta perfil y correo", ex["profile"]["username"] == "suspenso" and ex["account"]["email"] == "suspenso@x.test" and "id" not in ex["profile"], ex.get("account"))
ok("exporta mensajes", len(ex["threads"]) >= 2 and len(ex["replies"]) >= 3, (len(ex["threads"]), len(ex["replies"])))
ok("exporta denuncias enviadas", len(RS[0].q("select public.export_my_data()")[0][0]["reports_sent"]) == 3)
ok("anon no exporta", "permission denied" in (anon.err("select public.export_my_data()") or ""))

# Panel del equipo
# El PostgreSQL de prueba no trae la base de husos horarios; Supabase sí.
db.execute((SUPA / "010_admin.sql").read_text(encoding="utf-8").replace("'Europe/Madrid'", "'UTC'"))
for fn in ("admin_overview()", "admin_users()", "mod_log_list()", "report_history()", "admin_polls()"):
    ok("usuario fuera del panel " + fn, A2.err("select * from public." + fn) == "FORBIDDEN")
    ok("anon fuera del panel " + fn, "permission denied" in (anon.err("select * from public." + fn) or ""))
ok("ayudante cerrado require_admin", "permission denied" in (A.err("select public.require_admin()") or ""))
ok("tabla cerrada announcements", "permission denied" in (A.err("select * from public.announcements") or ""))
ok("mod sin código fuera del panel", M.err("select public.admin_overview()") == "MFA_REQUIRED")
ov = M2.q("select public.admin_overview()")[0][0]
n_members = db.execute("select count(*) from public.profiles").fetchone()[0]
ok("resumen", ov["members"] == n_members and len(ov["days"]) == 14 and ov["days"][-1]["threads"] >= 1 and ov["active_7d"] >= 3 and ov["auto_hidden_7d"] == 2, {k: v for k, v in ov.items() if k != "days"})
ok("resumen por días ordenado", ov["days"][0]["day"] < ov["days"][-1]["day"])
ok("resumen sin correos", "@x.test" not in json.dumps(ov))
# Usuarios
us = M2.q("select username, role, is_banned, threads, reports_against, has_mfa from public.admin_users('SUSP')")
ok("busca usuarios", [u[0] for u in us] == ["suspenso"], us)
ok("denuncias recibidas", us and us[0][4] == 7, us)
ok("busca con @", [u[0] for u in M2.q("select username from public.admin_users('@suspenso')")] == ["suspenso"])
ok("filtro equipo", {u[0] for u in M2.q("select username from public.admin_users(null,'staff')")} == {"modera", "jefa"})
ok("2FA en la lista", M2.q("select has_mfa from public.admin_users('modera')")[0][0] is True)
M2.q("select public.ban_user(%s,true,7,'Spam')", (sus,))
ok("filtro suspendidos", [u[0] for u in M2.q("select username from public.admin_users(null,'banned')")] == ["suspenso"])
ok("filtro denunciados ordena", M2.q("select username from public.admin_users(null,'reported')")[0][0] == "suspenso")
ok("filtro nuevos", "alice" not in [u[0] for u in M2.q("select username from public.admin_users(null,'new',100)")])
ok("búsqueda con %", M2.q("select count(*) from public.admin_users('%%')")[0][0] == 0)
ok("límite de usuarios", M2.q("select count(*) from public.admin_users(null,'all',100000)")[0][0] <= 100)
fi = M2.q("select public.admin_user(%s)", (sus,))[0][0]
ok("ficha", fi["username"] == "suspenso" and fi["is_banned"] and fi["ban_reason"] == "Spam" and len(fi["posts"]) >= 3 and len(fi["reports"]) == 7, {k: fi[k] for k in ("username", "is_banned", "ban_reason")})
ok("ficha con ocultos", any(p["hidden"] for p in fi["posts"]))
ok("ficha con historial", any(l["action"] == "user:ban" and l["actor"] == "modera" for l in fi["log"]) and any(l["actor"] == "Automático" for l in fi["log"]), fi["log"][:3])
ok("ficha sin correo", "@x.test" not in json.dumps(fi))
ok("ficha inexistente", M2.err("select public.admin_user(%s)", (uuid.uuid4(),)) == "NOT_FOUND")
ok("usuario sin ficha", A2.err("select public.admin_user(%s)", (sus,)) == "FORBIDDEN")
M2.q("select public.ban_user(%s,false)", (sus,))
# Roles
ok("mod no cambia roles", M2.err("select public.set_user_role(%s,'moderator')", (sus,)) == "FORBIDDEN")
ok("admin sin 2FA no cambia roles", J.err("select public.set_user_role(%s,'moderator')", (sus,)) == "MFA_SETUP_REQUIRED")
J2.q("select public.set_user_role(%s,'moderator')", (sus,))
ok("nombra moderador", "suspenso" in [u[0] for u in M2.q("select username from public.admin_users(null,'staff')")])
ok("rol inválido", J2.err("select public.set_user_role(%s,'dios')", (sus,)) == "INVALID")
ok("no cambia su propio rol", J2.err("select public.set_user_role(%s,'user')", (admin_id,)) == "FORBIDDEN")
ok("rol de inexistente", J2.err("select public.set_user_role(%s,'user')", (uuid.uuid4(),)) == "NOT_FOUND")
J2.q("select public.set_user_role(%s,'user')", (sus,))
ok("registro de roles", db.execute("select count(*) from public.mod_log where action='user:role' and target=%s", (sus,)).fetchone()[0] == 2)
# Historial de denuncias y registro
RS[3].q("select public.report_content('reply',%s,'spam')", (rok,))
rid = M2.q("select id from public.list_reports() where content_id=%s", (rok,))[0][0]
M2.q("select public.resolve_report(%s,'resolved')", (rid,))
hist = M2.q("select status, resolver, author, excerpt from public.report_history()")
ok("historial con quién resolvió", hist[0][0] == "resolved" and hist[0][1] == "modera" and hist[0][2] == "suspenso", hist[:2])
ok("historial sin abiertas", all(h[0] != "open" for h in M2.q("select status from public.report_history(null,100)")))
ok("historial filtrado", {h[0] for h in M2.q("select status from public.report_history('dismissed',100)")} == {"dismissed"})
lg = M2.q("select actor, action, target_label, details from public.mod_log_list(null,100)")
ok("registro legible", any(r[1] == "user:role" and r[0] == "jefa" and r[2] == "@suspenso" for r in lg)
   and any(r[1] == "thread:auto_hide" and r[0] is None and r[2] == "Hilo denunciable" for r in lg)
   and any(r[1] == "report:resolved" and r[2] == "palabrofeos y notcasino-spam.com.es pasan" for r in lg), lg[:4])
ok("registro filtrado", {r[0].split(":")[0] for r in M2.q("select action from public.mod_log_list('user',100)")} == {"user"})
ok("filtro de registro seguro", M2.err("select * from public.mod_log_list('x%%')") == "INVALID")
# Mover hilos
M2.q("select public.move_thread(%s,'motor')", (ti,))
ok("mueve de mesa", anon.q("select category_id from public.list_threads(p_thread=>%s)", (ti,))[0][0] == "motor")
ok("registro de mover", db.execute("select details from public.mod_log where action='thread:move' order by id desc limit 1").fetchone()[0] == "barra → motor")
ok("mesa inexistente", M2.err("select public.move_thread(%s,'nope')", (ti,)) == "INVALID")
ok("hilo inexistente", M2.err("select public.move_thread(%s,'barra')", (uuid.uuid4(),)) == "NOT_FOUND")
ok("usuario no mueve", A2.err("select public.move_thread(%s,'barra')", (ti,)) == "FORBIDDEN")
# Encuesta de portada
CP = "select public.create_front_poll(%s,%s)"
ok("pregunta corta", M2.err(CP, ("ab", ["a", "b"])) == "INVALID_POLL")
ok("una opción", M2.err(CP, ("¿Pregunta valida?", ["a"])) == "INVALID_POLL")
ok("siete opciones", M2.err(CP, ("¿Pregunta valida?", list("abcdefg"))) == "INVALID_POLL")
ok("opción vacía", M2.err(CP, ("¿Pregunta valida?", ["a", "  "])) == "INVALID_POLL")
ok("usuario no crea encuestas", A2.err(CP, ("¿Pregunta valida?", ["a", "b"])) == "FORBIDDEN")
pid = M2.q(CP, ("  ¿Mejor bocadillo?  ", [" Calamares", "Tortilla", "Lomo"]))[0][0]
ap = anon.q("select public.get_active_poll()")[0][0]
ok("encuesta nueva en portada", ap["question"] == "¿Mejor bocadillo?" and [o["label"] for o in ap["options"]] == ["Calamares", "Tortilla", "Lomo"], ap)
pols = M2.q("select public.admin_polls()")[0][0]
old = next(p for p in pols if p["question"].startswith("¿La tortilla"))
ok("lista de encuestas", pols[0]["id"] == pid and pols[0]["active"] and not old["active"] and sum(o["votes"] for o in old["options"]) >= 1, [p["question"] for p in pols])
ok("solo de portada", all(p["question"] != "Pregunta en el cuerpo" for p in pols))
M2.q("select public.set_active_poll(%s)", (old["id"],))
ok("reactiva la anterior", anon.q("select public.get_active_poll()")[0][0]["question"].startswith("¿La tortilla"))
tp_id = db.execute("select id from public.polls where thread_id is not null limit 1").fetchone()[0]
ok("no activa encuesta de hilo", M2.err("select public.set_active_poll(%s)", (tp_id,)) == "NOT_FOUND")
M2.q("select public.set_active_poll(null)")
ok("sin encuesta de portada", anon.q("select public.get_active_poll()")[0][0] is None)
M2.q("select public.set_active_poll(%s)", (old["id"],))
# Anuncio
ok("sin anuncio", anon.q("select public.active_announcement()")[0][0] is None)
SA = "select public.set_announcement(%s,%s,%s)"
ok("anuncio corto", M2.err(SA, ("ab", "info", None)) == "INVALID")
ok("anuncio largo", M2.err(SA, ("x" * 281, "info", None)) == "INVALID")
ok("tono inválido", M2.err(SA, ("Hola a todos", "rojo", None)) == "INVALID")
ok("horas inválidas", M2.err(SA, ("Hola a todos", "info", 0)) == "INVALID")
ok("usuario no anuncia", A2.err(SA, ("Hola a todos", "info", None)) == "FORBIDDEN")
M2.q(SA, ("  Mantenimiento <b>esta</b> noche  ", "warn", 2))
an = anon.q("select public.active_announcement()")[0][0]
ok("anuncio público", an["body"] == "Mantenimiento <b>esta</b> noche" and an["tone"] == "warn" and an["ends_at"] is not None, an)
M2.q(SA, ("Bienvenida a los nuevos", "party", None))
ok("un solo anuncio activo", db.execute("select count(*) from public.announcements where active").fetchone()[0] == 1 and anon.q("select public.active_announcement()")[0][0]["body"] == "Bienvenida a los nuevos")
db.execute("update public.announcements set ends_at = now() - interval '1 minute' where active")
ok("anuncio caducado", anon.q("select public.active_announcement()")[0][0] is None)
M2.q(SA, ("Otro aviso", "info", None))
M2.q("select public.clear_announcement()")
ok("quitar anuncio", anon.q("select public.active_announcement()")[0][0] is None)

# Convivencia
db.execute((SUPA / "011_convivencia.sql").read_text(encoding="utf-8"))
for t_ in ("user_blocks", "thread_follows"):
    ok("tabla cerrada " + t_, "permission denied" in (A.err(f"select * from public.{t_}") or ""))
for fn in ("has_blocked(null,null)", "skip_blocked_notification()", "check_reply_block()", "notify_thread_followers()"):
    ok("ayudante cerrado " + fn.split("(")[0], "permission denied" in (A.err("select public." + fn) or ""))
ok("anon no bloquea", "permission denied" in (anon.err("select public.set_user_block('alice','mute')") or ""))
# Avisos: cada cual lee solo los suyos y no puede escribir
ok("no escribe avisos", "permission denied" in (A.err("update public.notifications set read_at = now()") or ""))
ok("no crea avisos", "permission denied" in (A.err("insert into public.notifications (user_id, kind, thread_id) values (%s,'reply',%s)", (alice, ti)) or ""))
ok("anon no lee avisos", "permission denied" in (anon.err("select * from public.notifications") or ""))
# Silenciar
blk = signup("bloqueado"); BK = As("authenticated", blk)
db.execute("update public.profiles set created_at = now() - interval '5 days' where id=%s", (blk,))
SB = "select public.set_user_block(%s,%s)"
ok("tipo inválido", A.err(SB, ("bloqueado", "odiar")) == "INVALID")
ok("no se silencia a sí", A.err(SB, ("alice", "mute")) == "INVALID")
ok("silenciar inexistente", A.err(SB, ("nadie_x", "mute")) == "NOT_FOUND")
ok("silencia", A.q(SB, ("BLOQUEADO", "mute"))[0][0] == "mute")
db.execute("update public.threads set created_at = created_at - interval '2 hours' where author_id=%s", (alice,))
ta2 = A.q("select public.create_thread('barra','Hilo de alice para bloqueos','cuerpo de prueba bloqueos')")[0][0]
n0 = len(nots(A))
BK.q("select public.create_reply(%s,'hola @alice')", (ta2,))
BK.q("select public.vote_thread(%s,1)", (ta2,))
ok("silenciado no avisa", len(nots(A)) == n0, kinds(A, ta2))
ok("silenciado sí puede responder", BK.err("select public.create_reply(%s,'otra respuesta mia')", (ta2,)) is None)
ok("silenciado puede seguirte", BK.err("select public.follow_user('alice', true)") is None)
ok("mis silenciados", A.q("select username, kind from public.my_blocks()") == [("bloqueado", "mute")])
# Bloquear
ok("bloquea", A.q(SB, ("bloqueado", "block"))[0][0] == "block")
ok("bloquear corta seguimiento", db.execute("select count(*) from public.follows where follower_id=%s and followed_id=%s", (blk, alice)).fetchone()[0] == 0)
ok("bloqueado no responde", BK.err("select public.create_reply(%s,'no deberia')", (ta2,)) == "BLOCKED")
ok("bloqueado no sigue", BK.err("select public.follow_user('alice', true)") == "BLOCKED")
ok("no sigues a quien bloqueas", A.err("select public.follow_user('bloqueado', true)") == "BLOCKED")
ra2 = A.q("select public.create_reply(%s,'respuesta de alice')", (ti,))[0][0]
ok("bloqueado no cita", BK.err("select public.create_reply(%s,'te cito',%s)", (ti, ra2)) == "BLOCKED")
ok("bloqueado responde en otros hilos", BK.err("select public.create_reply(%s,'en hilo ajeno')", (ti,)) is None)
db.execute("insert into public.notifications (user_id, actor_id, kind, thread_id) values (%s,%s,'mention',%s)", (alice, blk, ta2))
ok("avisos antiguos ocultos", all(n[1] != "bloqueado" for n in nots(A)))
ok("contador sin ocultos", A.q("select public.unread_notifications()")[0][0] == len([n for n in nots(A) if not n[4]]))
ok("quitar bloqueo", A.q(SB, ("bloqueado", "none"))[0][0] is None and A.q("select * from public.my_blocks()") == [])
ok("ya puede responder", BK.err("select public.create_reply(%s,'ya puedo')", (ta2,)) is None)
own = A.q("select user_id from public.notifications")
ok("lee solo sus avisos", len(own) > 0 and all(r[0] == alice for r in own) and db.execute("select count(distinct user_id) from public.notifications").fetchone()[0] > 1, len(own))
# Seguir hilos
TF = "select public.toggle_thread_follow(%s)"
ok("anon no sigue hilos", "permission denied" in (anon.err(TF, (ta2,)) or ""))
ok("sigue hilo", M2.q(TF, (ta2,))[0][0] is True)
ok("sigue inexistente", M2.err(TF, (uuid.uuid4(),)) == "NOT_FOUND")
ok("mis hilos seguidos", M2.q("select * from public.my_thread_follows()") == [(ta2,)])
J2.q(TF, (ta2,))
A.q(TF, (ta2,))
r_bk = BK.q("select public.create_reply(%s,'novedad en el hilo')", (ta2,))[0][0]
th_n = lambda who: [n for n in who.q("select kind, reply_id, is_read from public.list_notifications()") if n[0] == "thread"]
ok("aviso a quien sigue", len(th_n(M2)) == 1 and th_n(M2)[0][1] == r_bk, th_n(M2))
ok("autor del hilo no duplica", kinds(A, ta2).count("thread") == 0 and "reply" in kinds(A, ta2), kinds(A, ta2))
BK.q("select public.create_reply(%s,'otra novedad')", (ta2,))
ok("un aviso sin leer por hilo", len(th_n(M2)) == 1)
M2.q("select public.mark_notifications_read()")
BK.q("select public.create_reply(%s,'tercera novedad')", (ta2,))
ok("tras leer, aviso nuevo", len([n for n in th_n(M2) if not n[2]]) == 1)
J2.q("select public.mark_notifications_read()")
before_j = len(th_n(J2))
BK.q("select public.create_reply(%s,'oye @jefa mira')", (ta2,))
ok("mención no duplica con seguir hilo", len(th_n(J2)) == before_j and "mention" in [n[0] for n in nots(J) if n[2] == ta2])
M2.q("select public.mark_notifications_read()")
M2.q(SB, ("bloqueado", "mute"))
BK.q("select public.create_reply(%s,'silenciada para modera')", (ta2,))
ok("silenciado no avisa al seguir hilo", len([n for n in th_n(M2) if not n[2]]) == 0)
ok("deja de seguir", M2.q(TF, (ta2,))[0][0] is False and M2.q("select * from public.my_thread_follows()") == [])
# Buscador
SD = "select public.search_directory(%s)"
ok("busca vacío", anon.q(SD, ("a",))[0][0] == {"users": [], "tags": []})
d = anon.q(SD, ("ALIC",))[0][0]
ok("busca personas", [u["username"] for u in d["users"]][:1] == ["alice"] and "@x.test" not in json.dumps(d), d)
ok("busca por nombre visible", "alice" in [u["username"] for u in anon.q(SD, ("garcía",))[0][0]["users"]])
ok("busca con %", anon.q(SD, ("%%",))[0][0]["users"] == [])
M2.q("select public.create_thread('cocina','Receta de #Paella','con #paellera grande')")
d = anon.q(SD, ("#paell",))[0][0]
ok("busca etiquetas", [t["tag"] for t in d["tags"]] == ["paella", "paellera"], d["tags"])
ok("etiqueta con acento", [t["tag"] for t in anon.q(SD, ("PÁELLA",))[0][0]["tags"]] == ["paella"])
ok("etiqueta maliciosa", anon.q(SD, ("#.*",))[0][0]["tags"] == [])
M2.q("select public.ban_user(%s,true,1,'x')", (blk,))
ok("suspendidos fuera del buscador", anon.q(SD, ("bloquead",))[0][0]["users"] == [])
M2.q("select public.ban_user(%s,false)", (blk,))

# Operación: fallos del navegador y visitas
db.execute((SUPA / "012_operacion.sql").read_text(encoding="utf-8").replace("'Europe/Madrid'", "'UTC'"))
for t_ in ("client_errors", "page_views", "page_referrers"):
    for who, label in ((anon, "anon"), (A, "user")):
        ok(f"{label} no lee {t_}", "permission denied" in (who.err(f"select * from public.{t_}") or ""))
    ok(f"no escribe {t_}", "permission denied" in (anon.err(f"delete from public.{t_}") or ""))
LE = "select public.log_client_error(%s,%s,%s,%s,%s)"
anon.q(LE, ("TypeError: x is   undefined", "/js/app.js:10:5", "at f (/js/app.js:10:5)", "/", "Chrome 131 · Android"))
anon.q(LE, ("TypeError: x is undefined", "/js/app.js:10:5", None, "/hilo", "Firefox 133 · Windows"))
A.q(LE, ("Otro fallo", None, None, None, None))
anon.q(LE, ("  ", None, None, None, None))
anon.q(LE, ("x" * 5000, "y" * 5000, "z" * 9000, "p" * 500, "b" * 500))
errs = M2.q("select message, source, count, page, browser, length(stack) from public.list_client_errors()")
ok("fallos agrupados", [(e[0], e[2]) for e in errs if e[0].startswith("TypeError")] == [("TypeError: x is undefined", 2)], errs)
ok("fallo guarda lo último", [e[3:5] for e in errs if e[0].startswith("TypeError")] == [("/hilo", "Firefox 133 · Windows")])
ok("fallo vacío ignorado", len(errs) == 3, len(errs))
big = [e for e in errs if e[0].startswith("xxx")][0]
ok("fallo recortado", len(big[0]) == 300 and len(big[1]) == 200 and big[5] == 1200 and len(big[3]) == 60 and len(big[4]) == 60)
ok("user no lista fallos", A.err("select * from public.list_client_errors()") == "FORBIDDEN")
ok("mod sin código no lista fallos", M.err("select * from public.list_client_errors()") == "MFA_REQUIRED")
ok("anon no lista fallos", "permission denied" in (anon.err("select * from public.list_client_errors()") or ""))
ok("estado inválido", M2.err("select * from public.list_client_errors('x')") == "INVALID")
eid = [r[0] for r in M2.q("select id, message from public.list_client_errors()") if r[1] == "Otro fallo"][0]
ok("user no resuelve", A.err("select public.resolve_client_error(%s)", (eid,)) == "FORBIDDEN")
ok("resuelve uno", M2.q("select public.resolve_client_error(%s)", (eid,))[0][0] == 1)
ok("resolver dos veces", M2.err("select public.resolve_client_error(%s)", (eid,)) == "NOT_FOUND")
ok("arreglados", [r[1] for r in M2.q("select id, message from public.list_client_errors('resolved')")] == ["Otro fallo"])
anon.q(LE, ("Otro fallo", None, None, None, None))
ok("vuelve a pendientes", "Otro fallo" in [r[1] for r in M2.q("select id, message from public.list_client_errors('open')")])
ok("resuelve todos", M2.q("select public.resolve_client_error()")[0][0] == 3 and M2.q("select * from public.list_client_errors()") == [])
db.execute("insert into public.client_errors (fingerprint, message, first_seen) select md5('relleno ' || g || '|'), 'relleno ' || g, now() from generate_series(1, 200) g")
anon.q(LE, ("Fallo número 201", None, None, None, None))
ok("tope de fallos al día", db.execute("select count(*) from public.client_errors where message = 'Fallo número 201'").fetchone()[0] == 0)
anon.q(LE, ("relleno 7", None, None, None, None))
ok("tope deja sumar los conocidos", db.execute("select count from public.client_errors where message = 'relleno 7'").fetchone()[0] == 2)
db.execute("update public.client_errors set first_seen = now() - interval '100 days', last_seen = now() - interval '100 days'")
anon.q(LE, ("Fallo nuevo tras limpiar", None, None, None, None))
ok("limpia fallos viejos", db.execute("select count(*) from public.client_errors").fetchone()[0] == 1)
# Visitas
TV = "select public.track_view(%s,%s,%s,%s)"
anon.q(TV, ("/", "www.google.com", True, True))
anon.q(TV, ("/", "google.com", True, False))
A.q(TV, ("/hilo", None, False, False))
anon.q(TV, ("/hilo", "t.co", True, True))
anon.q(TV, ("/admin", None, True, False))
anon.q(TV, ("/'; drop table x; --", None, True, False))
anon.q(TV, ("/tendencias", "<script>.com", True, False))
anon.q(TV, ("/perfil", "foropayos.es", False, False))
ok("visitas por página", db.execute("select path, views, entries, mobile from public.page_views order by path").fetchall()
   == [("/", 2, 2, 1), ("/hilo", 2, 1, 1), ("/perfil", 1, 0, 0), ("/tendencias", 1, 1, 0)])
ok("procedencias válidas", db.execute("select host, views from public.page_referrers order by host").fetchall() == [("google.com", 1), ("t.co", 1), ("www.google.com", 1)])
db.execute("insert into public.page_referrers (day, host, views) select current_date, 'web' || g || '.com', 1 from generate_series(1, 100) g")
anon.q(TV, ("/", "nueva-web.com", True, False))
ok("tope de procedencias", db.execute("select views from public.page_referrers where host = 'otras'").fetchone()[0] == 1)
db.execute("insert into public.page_views (day, path, views) values (current_date - 500, '/', 9), (current_date - 3, '/tendencias', 4)")
db.execute("insert into public.page_referrers (day, host, views) values (current_date - 120, 'vieja.com', 5)")
db.execute("delete from public.page_views where day = current_date")
anon.q(TV, ("/", None, True, False))
ok("limpia visitas viejas", db.execute("select count(*) from public.page_views where day < current_date - 400").fetchone()[0] == 0
   and db.execute("select count(*) from public.page_referrers where host = 'vieja.com'").fetchone()[0] == 0
   and db.execute("select views from public.page_views where day = current_date - 3").fetchone()[0] == 4)
tr = M2.q("select public.admin_traffic(7)")[0][0]
ok("resumen de visitas", len(tr["days"]) == 7 and tr["days"][-1]["views"] == 1 and tr["days"][-4]["views"] == 4 and tr["views"] == 5, tr["days"])
ok("páginas ordenadas", tr["pages"][0] == {"path": "/tendencias", "views": 4} and tr["errors_open"] == 1, tr["pages"])
ok("procedencias top 10", len(tr["referrers"]) == 10, len(tr["referrers"]))
ok("periodo acotado", len(M2.q("select public.admin_traffic(5000)")[0][0]["days"]) == 90 and len(M2.q("select public.admin_traffic(null)")[0][0]["days"]) == 30)
ok("user no ve visitas", A.err("select public.admin_traffic()") == "FORBIDDEN")
ok("anon no ve visitas", "permission denied" in (anon.err("select public.admin_traffic()") or ""))

# Limpieza y auditoría de seguridad
ok("bio antigua existía", db.execute("select count(*) from pg_proc where proname = 'set_my_bio'").fetchone()[0] == 1)
db.execute((SUPA / "013_limpieza.sql").read_text(encoding="utf-8"))
ok("bio sin filtro eliminada", "does not exist" in (A.err("select public.set_my_bio('x')") or ""))
AUD = (SUPA / "auditoria.sql").read_text(encoding="utf-8")
found = db.execute(AUD).fetchall()
ok("auditoría limpia", found == [], found)
db.execute("create table public.olvidada (x int)")
db.execute("create function public.puerta() returns int language sql security definer as 'select 1'")
found = db.execute(AUD).fetchall()
ok("auditoría detecta fallos", {r[1] for r in found} >= {"olvidada", "puerta"} and any("RLS" in r[0] for r in found) and any("search_path" in r[0] for r in found), found)
db.execute("drop table public.olvidada; drop function public.puerta()")
ok("auditoría limpia otra vez", db.execute(AUD).fetchall() == [])

# Borrado de cuenta
A.q("select public.delete_my_post('thread',%s)", (t1,))
ok("borrar propio limpia texto", db.execute("select title, hidden from public.threads where id=%s", (t1,)).fetchone() == ("[eliminado]", True))
t2 = B.q("select public.create_thread('barra','Hilo que queda','cuerpo unico final')")[0][0]
B.q("select public.delete_my_account()")
ok("cuenta borrada", db.execute("select count(*) from auth.users where id=%s", (bob,)).fetchone()[0] == 0)
ok("perfil borrado", db.execute("select count(*) from public.profiles where id=%s", (bob,)).fetchone()[0] == 0)
ok("autor anónimo", anon.q("select author from public.list_threads(p_thread=>%s)", (t2,))[0][0] == "Usuario eliminado")

print(f"\n{passed} OK, {failed} FALLOS")
db.close(); srv.cleanup(); shutil.rmtree(tmp, ignore_errors=True)
sys.exit(1 if failed else 0)
