#!/usr/bin/env bash
# Export the original dashboard UI, including protected pages, to GitHub Pages.
# Changes below apply only to the CI checkout; the normal Next server remains supported.
set -euo pipefail
export NEXT_TELEMETRY_DISABLED=1
export API_ORIGIN="${API_ORIGIN:-https://public-api.livery-lab.app}"
export NEXT_PUBLIC_API_ORIGIN="$API_ORIGIN"
python3 - <<'PY'
import os, pathlib, shutil, re, json
from urllib.parse import urlparse
root = pathlib.Path("apps/dashboard")
host = os.environ["API_ORIGIN"].rstrip("/")
u = urlparse(host)
if u.scheme != "https" or not u.hostname or u.username or u.password or u.path or u.query or u.fragment:
    raise SystemExit("API_ORIGIN must be an HTTPS origin")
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
# Static URLs represent dynamic server/module IDs as query parameters, not file paths.
guild = root / "app/dashboard/[guildId]"
guild.rename(root / "app/dashboard/server")
guild = root / "app/dashboard/server"
(guild / "m/[module]/page.tsx").rename(guild / "m/page.tsx")
(guild / "m/[module]").rmdir()
leaderboard = root / "app/leaderboard"
(leaderboard / "[guildId]/page.tsx").rename(leaderboard / "page.tsx")
(leaderboard / "[guildId]").rmdir()
(root / "components/pages-link.tsx").write_text('''"use client";
import NextLink from "next/link";
import type { ComponentProps } from "react";
import { usePathname, useSearchParams } from "next/navigation";

function staticHref(href: string) {
  const match = /^\\/dashboard\\/(\\d{17,20})(?:\\/([^?#]*))?(\\?[^#]*)?(#.*)?$/.exec(href);
  if (match) {
    const [, id, rest = "", query = "", hash = ""] = match;
    const q = new URLSearchParams(query);
    q.set("guildId", id);
    let path = rest.replace(/\\/$/, "");
    if (path.startsWith("m/")) {
      q.set("module", path.slice(2));
      path = "m";
    }
    return "/dashboard/server/" + (path ? path + "/" : "") + "?" + q.toString() + hash;
  }
  const rank = /^\\/leaderboard\\/(\\d{17,20})\\/?$/.exec(href);
  if (rank) return "/leaderboard/?guildId=" + rank[1];
  return href;
}
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink {...props} href={typeof props.href === "string" ? staticHref(props.href) : props.href} prefetch={false} />;
}
export function useOriginalPath() {
  const path = usePathname();
  const q = useSearchParams();
  if (path.startsWith("/dashboard/server")) {
    let rest = path.slice("/dashboard/server".length).replace(/\\/$/, "");
    if (rest === "/m") rest += "/" + (q.get("module") ?? "");
    return "/dashboard/" + (q.get("guildId") ?? "") + rest;
  }
  return path.replace(/\\/$/, "") || "/";
}
''')
# Retain the original components. Only adapt route and API addresses in the build.
for base in (root / "app", root / "components"):
    for p in base.rglob("*.tsx"):
        if p.name == "pages-link.tsx":
            continue
        s = p.read_text()
        s = s.replace('from "next/link"', 'from "@/components/pages-link"')
        s = s.replace('href="/invite"', 'href="/invite/"')
        s = s.replace('href="/api/auth/login"', 'href="' + host + '/api/auth/login"')
        s = s.replace('href={`/api/', 'href={`' + host + '/api/')
        s = s.replace('fetch("/api/', 'fetch("' + host + '/api/')
        s = s.replace('fetch(`/api/', 'fetch(`' + host + '/api/')
        p.write_text(s)
p = root / "components/shell.tsx"
s = p.read_text().replace('import { usePathname } from "next/navigation";', 'import { useOriginalPath as usePathname } from "@/components/pages-link";')
p.write_text(s)
# The guild shell is loaded only with a valid ID and a verified session.
p = guild / "layout.tsx"
p.write_text('''"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "@/components/pages-link";
import { GuildProvider } from "@/components/guild";
import { GuildShell } from "@/components/shell";
import { Skeleton } from "@/components/ui";

function ServerLayout({ children }: { children: React.ReactNode }) {
  const id = useSearchParams().get("guildId") ?? "";
  if (!/^\\d{17,20}$/.test(id)) return <div className="p-8"><Link href="/dashboard/" className="text-pink">Bitte zuerst einen Server auswählen.</Link></div>;
  return <GuildProvider key={id} id={id}><GuildShell>{children}</GuildShell></GuildProvider>;
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<Skeleton className="m-8 h-48" />}><ServerLayout>{children}</ServerLayout></Suspense>;
}
''')
p = guild / "m/page.tsx"
s = p.read_text().replace('import { use } from "react";','import { useSearchParams } from "next/navigation";')
s = re.sub(r'export default function P\([^\n]*\) \{\n  const \{ module \} = use\(params\);', 'export default function P() {\n  const module = useSearchParams().get("module") ?? "";', s)
assert 'use(params)' not in s
p.write_text(s)
p = leaderboard / "page.tsx"
s = p.read_text().replace('import { use, useEffect, useState } from "react";','import { Suspense, useEffect, useState } from "react";\nimport { useSearchParams } from "next/navigation";')
s = re.sub(r'export default function Leaderboard\([^\n]*\) \{\n  const \{ guildId \} = use\(params\);', 'function Leaderboard() {\n  const guildId = useSearchParams().get("guildId") ?? "";', s)
assert 'use(params)' not in s
s += '\nexport default function Page() { return <Suspense fallback={<Skeleton className="m-8 h-48" />}><Leaderboard /></Suspense>; }\n'
p.write_text(s)
p = root / "lib/api.ts"
s = p.read_text().replace('fetch(`/api${path}`', 'fetch(`' + host + '/api${path}`').replace('credentials: "same-origin"', 'credentials: "include"')
p.write_text(s)
# Keep invitation functional without DNS if the public Application ID is configured.
shutil.rmtree(root / "app/invite")
(root / "app/invite").mkdir()
client_id = os.environ.get("NEXT_PUBLIC_DISCORD_CLIENT_ID", "")
if client_id and not re.fullmatch(r"\d{17,20}", client_id):
    raise SystemExit("Invalid public Discord application ID")
(root / "app/invite/page.tsx").write_text('''"use client";
import { useEffect, useState } from "react";
import { Prose } from "@/components/site";
import { api } from "@/lib/api";

const clientId = ''' + json.dumps(client_id) + ''';
export default function Invite() {
  const [url, setUrl] = useState(clientId ? "https://discord.com/oauth2/authorize?client_id=" + clientId + "&scope=bot%20applications.commands&permissions=1101927607414" : "");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!clientId) api<{ inviteUrl: string }>("/public/config").then((r) => {
      const u = new URL(r.inviteUrl);
      if (u.origin !== "https://discord.com" || u.pathname !== "/oauth2/authorize") throw new Error("Ungültige Einladung");
      setUrl(u.href);
    }).catch(() => setFailed(true));
  }, []);
  return <Prose title="Bot einladen">
    <p>Lade den LiveryLab Community Bot auf deinen Discord-Server ein.</p>
    {url ? <a href={url} className="inline-flex h-11 items-center rounded-[var(--radius-ctl)] bg-gradient-to-r from-purple to-pink px-5 font-semibold !text-white">Mit Discord einladen</a> : <p role="status">{failed ? "Die Bot-Einladung ist noch nicht verfügbar. Bitte kontaktiere den Support." : "Einladung wird geladen …"}</p>}
    <p><a href="https://discord.gg/mqRSEbb4zA">LiveryLab Support</a></p>
  </Prose>;
}
''')
# All login and dashboard entrypoints are real exported pages, not redirects to an unconfigured host.
PY
pnpm --filter @liverylab/dashboard build
out=apps/dashboard/out
for page in index.html login/index.html dashboard/index.html admin/index.html pending/index.html dashboard/server/index.html dashboard/server/m/index.html leaderboard/index.html invite/index.html; do
  test -s "$out/$page"
done
test -s "$out/brand/logo.webp"
test -d "$out/_next/static"
printf '%s\n' 'livery-lab.app' > "$out/CNAME"
touch "$out/.nojekyll"
grep -q 'LiveryLab' "$out/index.html"
echo "Original Claude website AND dashboard exported successfully."
