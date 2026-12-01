#!/usr/bin/env bash
# Build the original Claude public site in an isolated CI worktree.
# The dynamic Next.js dashboard stays intact in the source repository.
set -euo pipefail
export NEXT_TELEMETRY_DISABLED=1
export DASHBOARD_HOST="${DASHBOARD_HOST:-https://dashboard.livery-lab.app}"
python3 - <<'PY'
import os, pathlib, shutil, re
from urllib.parse import urlparse
root = pathlib.Path("apps/dashboard")
host = os.environ["DASHBOARD_HOST"].rstrip("/")
u = urlparse(host)
if u.scheme != "https" or not u.hostname or u.username or u.password or u.path or u.query or u.fragment:
    raise SystemExit("DASHBOARD_HOST must be an HTTPS origin")
# GitHub Pages cannot serve dynamic server-specific routes or API endpoints.
# Only this temporary build copy is modified, never the tracked source.
for route in ("admin", "dashboard", "leaderboard", "pending", "invite"):
    shutil.rmtree(root / "app" / route)
(root / "next.config.ts").write_text('''import type { NextConfig } from "next";
const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  transpilePackages: ["@liverylab/shared"],
  poweredByHeader: false,
  images: { unoptimized: true },
};
export default config;
''')
# Public pages keep Claude's components, original artwork, colors and typography.
# All authenticated navigation goes directly to the real dashboard host.
for relative in ("app/page.tsx", "components/site.tsx", "app/docs/page.tsx"):
    p = root / relative
    s = p.read_text()
    s = s.replace('href="/invite"', 'href="' + host + '/invite"')
    s = s.replace('href="/login"', 'href="' + host + '/login"')
    p.write_text(s)
# Preserve the original sign-in design, with the login handled by the real host.
p = root / "app/login/page.tsx"
s = p.read_text().replace('href="/api/auth/login"', 'href="' + host + '/api/auth/login"')
s = s.replace("Neue Konten werden vom Betreiber freigegeben.", "Neue Konten werden vom Betreiber freigegeben. Die Anmeldung erfolgt über den separaten Dashboard-Host.")
p.write_text(s)
# No mock data or broken same-origin API calls on a static host.
p = root / "app/status/page.tsx"
p.write_text('''import { Prose } from "@/components/site";
export const metadata = { title: "Status" };
export default function Status() {
  return <Prose title="Systemstatus"><p>Den Live-Status von API, Datenbank und Bot findest du auf dem Dashboard-Host.</p><p><a href="''' + host + '''/status">Live-Status öffnen</a></p><p className="text-sm text-muted">Solange der Bot-Host noch nicht verbunden ist, können keine Live-Daten angezeigt werden.</p></Prose>;
}
''')
# Keep old bookmarks and direct routes usable with an explicit destination.
for route, dest, title, action in (
    ("dashboard", "/dashboard", "Dashboard", "Zum Original-Dashboard"),
    ("invite", "/invite", "Bot einladen", "Discord-Einladung öffnen"),
    ("admin", "/admin", "Administration", "Owner-Dashboard öffnen"),
    ("pending", "/pending", "Kontofreigabe", "Freigabestatus öffnen"),
):
    directory = root / "app" / route
    directory.mkdir()
    (directory / "page.tsx").write_text('''import { Prose } from "@/components/site";
export default function Page() {
  return <Prose title="''' + title + '''"><p>Dieser Bereich wird auf dem Bot-Host ausgeführt.</p><p><a href="''' + host + dest + '''">''' + action + '''</a></p></Prose>;
}
''')
PY
pnpm --filter @liverylab/dashboard build
out=apps/dashboard/out
test -s "$out/index.html"
test -s "$out/login/index.html"
test -s "$out/docs/index.html"
test -s "$out/brand/logo.webp"
test -d "$out/_next/static"
printf '%s\n' 'livery-lab.app' > "$out/CNAME"
touch "$out/.nojekyll"
grep -q 'LiveryLab' "$out/index.html"
grep -q "$DASHBOARD_HOST/login" "$out/index.html"
echo "Original Claude public website exported successfully."
