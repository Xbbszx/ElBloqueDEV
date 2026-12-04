"""Construye tests/ui/.site: una copia de public/ con un backend falso,
la misma política de seguridad (CSP) que en producción y el ejecutor de pruebas.

Uso:
  python tests/ui/build_mock.py
  python -m http.server 5174 --bind 127.0.0.1 --directory tests/ui/.site
  Abrir http://localhost:5174/runner.html y pulsar «Ejecutar todo».
"""
import pathlib, re, shutil, time

UI = pathlib.Path(__file__).resolve().parent
ROOT = UI.parents[1]
SITE = UI / ".site"

if SITE.exists():
    shutil.rmtree(SITE)
shutil.copytree(ROOT / "public", SITE)

# Backend falso en lugar de la capa real de Supabase.
api = "\n".join((UI / n).read_text(encoding="utf-8") for n in ("mock-api.js", "mock-trends.js", "mock-extras.js", "mock-security.js", "mock-admin.js", "mock-community.js", "mock-ops.js"))
(SITE / "js" / "api.js").write_text(api, encoding="utf-8")
shutil.copy(UI / "suite.js", SITE / "js" / "suite.js")
shutil.copy(UI / "runner.html", SITE / "runner.html")
shutil.copy(UI / "runner.js", SITE / "runner.js")
shutil.copy(ROOT / "netlify" / "edge-functions" / "seo.js", SITE / "seo.js")

toml = (ROOT / "netlify.toml").read_text(encoding="utf-8")
csp = re.search(r'Content-Security-Policy = "([^"]+)"', toml).group(1).replace("; frame-ancestors 'none'", "").replace("; upgrade-insecure-requests", "")
for page in ("index.html", "tendencias.html", "perfil.html", "admin.html"):
    f = SITE / page
    t = f.read_text(encoding="utf-8")
    t = t.replace('<meta charset="utf-8">', f'<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="{csp}">', 1)
    t = t.replace("</body>", '<script src="js/suite.js"></script></body>', 1)
    f.write_text(t, encoding="utf-8")
# Versión en cada recurso propio para que el navegador no use copias antiguas en caché.
version = str(int(time.time()))
for page in SITE.glob("*.html"):
    t = page.read_text(encoding="utf-8")
    t = re.sub(r'((?:src|href)="(?:js/)?[\w-]+\.(?:js|css))"', rf'\1?v={version}"', t)
    page.write_text(t, encoding="utf-8")
print(f"Listo: {SITE}")
