import os, re
from playwright.sync_api import sync_playwright, expect
cookie = re.search(r"COOKIE ll_session=(\S+)", open(os.environ.get("MOCK_LOG", "/tmp/mock.log")).read()).group(1)
G = "990000000000000001"
with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox","--no-proxy-server","--disable-background-networking"])
    # Ohne Login -> Weiterleitung zur Anmeldung
    pg = b.new_page(); pg.goto("http://localhost:3100/dashboard"); pg.wait_for_url("**/login", timeout=10000); print("ok: ohne Login -> /login")
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    ctx.add_cookies([{"name": "ll_session", "value": cookie, "domain": "localhost", "path": "/"}])
    pg = ctx.new_page()
    pg.goto(f"http://localhost:3100/dashboard/{G}/m/afk")
    pg.get_by_role("switch", name="Modul aktivieren").click()
    pg.get_by_role("button", name="Änderungen speichern").click()
    expect(pg.get_by_text("Einstellungen gespeichert.")).to_be_visible(timeout=10000); print("ok: Modul speichern mit CSRF")
    pg.screenshot(path="/tmp/shots/saved.png")
    pg.get_by_role("button", name="Versionen").click()
    expect(pg.get_by_text("aktuell")).to_be_visible(timeout=5000); print("ok: Versionshistorie")
    pg.goto(f"http://localhost:3100/dashboard/{G}/templates")
    pg.get_by_role("button", name="Vorschau ansehen").first.click()
    expect(pg.get_by_text("Geplante Änderungen")).to_be_visible(timeout=8000); print("ok: Vorlagen-Vorschau")
    pg.goto("http://localhost:3100/admin"); pg.get_by_role("tab", name="Benutzer").click()
    pg.get_by_role("button", name="Freigeben").first.click()
    expect(pg.get_by_text("freigegeben.")).to_be_visible(timeout=8000); print("ok: Benutzer freigeben")
    b.close()
