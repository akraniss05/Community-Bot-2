# Deployment

## Linux-VPS mit Docker Compose
- Docker + Compose installieren, Repo kopieren, `.env` ausfüllen, `docker compose up -d --build`.
- Reverse Proxy mit HTTPS davor (Beispiel `docker/Caddyfile.example`: Caddy-Container im selben Compose-Netz oder auf dem Host, Ziel `dashboard:3000`). Nur das Dashboard muss öffentlich sein; die API ist intern über den `/api`-Proxy erreichbar.
- `PUBLIC_URL` auf die https-Domain setzen, Redirect in Discord anpassen.
- Neustarts: `restart: unless-stopped`; Health-Checks: API `/health` + `/ready`, Bot `:4001/health`, Dashboard `/`.

## Dokploy / Coolify
- Projekt aus Git anlegen, Typ „Docker Compose“, Datei `docker-compose.yml`.
- Umgebungsvariablen aus `.env.example` im UI setzen. Domain auf Service `dashboard` (Port 3000) legen, HTTPS aktivieren.

## Externe PostgreSQL
- Service `postgres` aus Compose entfernen (oder ignorieren), `DATABASE_URL` auf externe DB setzen, `depends_on` anpassen. SSL: `?sslmode=require` an URL.

## GitHub Actions
- `.github/workflows/ci.yml`: Typecheck, Tests gegen Postgres, Builds, Docker-Builds.

## Hinweis Build-Variable
- Das Dashboard bindet `API_INTERNAL_URL` beim Build ein (Compose setzt `http://api:4000`).

## Domain livery-lab.app – Umstellung von GitHub Pages
1. Das vollständige Repository als Docker-Compose-Projekt auf einem geeigneten Host bereitstellen. API, Bot, Postgres und Redis bleiben privat; nur der Dashboard-Service wird veröffentlicht.
2. `.env.example` lokal nach `.env` kopieren bzw. die Variablen im Host hinterlegen. `PUBLIC_URL=https://livery-lab.app`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_BOT_TOKEN`, `OWNER_DISCORD_IDS`, `SESSION_SECRET`, `ENCRYPTION_KEY`, DB-Passwort und passende `DATABASE_URL` setzen. Keine echten Secrets in Git oder Chat.
3. In Discord den OAuth-Redirect `https://livery-lab.app/api/auth/callback` registrieren und Server Members sowie Message Content Intents prüfen.
4. Zunächst auf einer Testadresse mit entsprechendem OAuth-Redirect testen: `/`, `/status`, Login, Owner-Freigabe, Serverauswahl und Modul-Speicherung, Panel-Veröffentlichung auf einem Testserver. Bei Wechsel von PUBLIC_URL API neu starten und Redirect ändern.
5. Erst nach erfolgreichen Tests die Domain im Host/Reverse Proxy konfigurieren. Die GitHub-Pages-Domainzuordnung entfernen und die bisherigen GitHub-Pages A/AAAA/CNAME-Einträge durch die konkreten DNS-Vorgaben des Hosts ersetzen. Andere DNS-Einträge unverändert lassen. HTTPS-Zertifikat aktivieren. Bei einer .app-Domain ist gültiges HTTPS zwingend.
6. Den Pages-Workflow deaktivieren, falls er nicht länger benötigt wird. Bis zur Umstellung kann die bisherige Pages-Seite als vorläufige Startseite online bleiben. GitHub bleibt das private Quellcode-Repository.

**Hinweis:** Das vollständige Next.js-Dashboard mit OAuth2-Sitzungen, API-Rewrites und dynamischen Serverrouten ist keine statische GitHub-Pages-Anwendung. Das Originaldesign wird direkt vom Next.js-Dashboard ausgeliefert.
