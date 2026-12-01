"""Ejecuta la batería de interfaz en un navegador sin ventana (GitHub Actions o la terminal).

Uso:
  pip install -r tests/ui/requirements.txt
  python -m playwright install chromium       # o PW_CHANNEL=msedge para usar el Edge instalado
  python tests/ui/run_headless.py

Sale con código 1 si falla alguna comprobación.
"""
import functools, http.server, os, pathlib, subprocess, sys, threading
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
UI = pathlib.Path(__file__).resolve().parent
subprocess.run([sys.executable, str(UI / "build_mock.py")], check=True)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(UI / ".site")))
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f"http://localhost:{srv.server_address[1]}/runner.html"

with sync_playwright() as p:
    # Sin la marca de navegador automático, para que la página cuente visitas como con una persona.
    browser = p.chromium.launch(channel=os.environ.get("PW_CHANNEL") or None, args=["--disable-blink-features=AutomationControlled"])
    probe = browser.new_page()
    ua = probe.evaluate("navigator.userAgent").replace("HeadlessChrome", "Chrome")
    probe.close()
    page = browser.new_context(user_agent=ua, viewport={"width": 1400, "height": 1000}).new_page()
    page.goto(url)
    page.click("#run")
    page.wait_for_function("window.__done", timeout=15 * 60 * 1000, polling=500)
    done = page.evaluate("window.__done")
    lines = page.eval_on_selector_all("#results li", "els => els.map(e => [e.className, e.textContent])")
    browser.close()
srv.shutdown()

for cls, text in lines:
    print(("FALLA " if cls == "ko" else "bien  ") + text)
print(f"\n{done['ok']} comprobaciones correctas, {done['ko']} fallos")
sys.exit(1 if done["ko"] else 0)
