"""Busca claves secretas en los archivos del repositorio. Sale con código 1 si encuentra alguna.

Uso: python tests/check_secrets.py

La clave «anon» de Supabase es pública por diseño y se permite; cualquier otra clave
de Supabase (service_role, sb_secret_…), claves privadas, tokens de GitHub o
cadenas de conexión con contraseña hacen fallar la comprobación.
"""
import base64, json, pathlib, re, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.stdout.reconfigure(encoding="utf-8")

PATTERNS = [
    ("clave secreta de Supabase", re.compile(r"sb_secret_[A-Za-z0-9_-]{10,}")),
    ("clave privada", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    ("token de GitHub", re.compile(r"\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}")),
    ("clave de AWS", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("clave de Stripe", re.compile(r"\b[sr]k_live_[A-Za-z0-9]{16,}")),
    ("clave de Resend", re.compile(r"\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}")),
    ("conexión a base de datos con contraseña", re.compile(r"postgres(?:ql)?://[^:\s/@]+:(?!\[|\$|\{|<|CONTRA|PASSWORD|password@)[^@\s]{4,}@")),
]
JWT = re.compile(r"eyJ[A-Za-z0-9_-]{5,}\.(eyJ[A-Za-z0-9_-]{5,})\.[A-Za-z0-9_-]{10,}")
FORBIDDEN_FILES = re.compile(r"(^|/)(\.env(\..+)?|.*\.pem|.*\.p12|.*\.key|credentials\.json|service[-_]?account.*\.json)$", re.I)
ALLOWED_FILES = {".env.example"}


def jwt_role(payload):
    try:
        data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        return data.get("role")
    except Exception:
        return "ilegible"


files = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True).stdout.decode().split("\0")
problems = []
for name in filter(None, files):
    if FORBIDDEN_FILES.search(name) and pathlib.Path(name).name not in ALLOWED_FILES:
        problems.append(f"{name}: este tipo de archivo no debe subirse al repositorio")
        continue
    path = ROOT / name
    if not path.is_file() or path.stat().st_size > 2_000_000:
        continue
    try:
        text = path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        continue
    for n, line in enumerate(text.splitlines(), 1):
        for label, rx in PATTERNS:
            if rx.search(line):
                problems.append(f"{name}:{n}: {label}")
        for m in JWT.finditer(line):
            role = jwt_role(m.group(1))
            if role != "anon":
                problems.append(f"{name}:{n}: clave de Supabase con rol «{role}» (solo se permite la «anon»)")

if problems:
    print("Se han encontrado posibles claves secretas:")
    for p in problems:
        print("  - " + p)
    print("\nQuítalas del código, cámbialas en el servicio correspondiente (ya se consideran expuestas) y guárdalas como secreto.")
    sys.exit(1)
print(f"Sin claves secretas en {len([f for f in files if f])} archivos.")
