# LiveryLab Community Bot

All-in-One Discord Community Bot mit Web-Dashboard: Moderation, AutoMod, Anti-Raid, Anti-Nuke, Honeypot, Verifizierung, Logging, TempVoice, Tickets, Level, Giveaways, Vorschläge, Bewerbungen, Teamlisten, Custom Commands und mehr. Jedes Modul ist einzeln schaltbar und vollständig im Dashboard konfigurierbar.

![Dashboard-Branding](apps/dashboard/public/brand/banner.webp)

## Aufbau

| Pfad | Inhalt |
|---|---|
| `apps/bot` | Discord-Bot (discord.js 14, TypeScript) |
| `apps/api` | REST-API (Fastify 5): OAuth2, Freigaben, Rechte, Konfiguration, Admin |
| `apps/dashboard` | Website + Dashboard (Next.js 16, React 19, Tailwind 4) |
| `packages/database` | Prisma 7 Schema, Migrationen, DB-Helfer |
| `packages/shared` | Moduldefinitionen (Single Source of Truth), AutoMod/Raid/Nuke-Engines, i18n, Branding |
| `packages/security` | Verschlüsselung, CSRF, SSRF-Schutz |
| `docker/` | Dockerfile (Ziele api, bot, dashboard, migrate), Caddy-Beispiel |
| `docs/` | Installation, Deployment, Update, Backup, Datenschutz-Daten |

Kommunikation: Dashboard → (`/api` Proxy) → API → PostgreSQL. API → Redis Pub/Sub → Bot (Konfig-Änderungen sofort, Panels veröffentlichen, Aktionen). Ohne Redis lädt der Bot Konfiguration alle 60 s neu.

## Schnellstart (Docker)

```bash
cp .env.example .env      # ausfüllen (Discord, Secrets, DB-Passwort)
docker compose up -d --build
```
Dashboard: `http://localhost:3000`. Details: [docs/INSTALL.md](docs/INSTALL.md), [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Entwicklung

```bash
pnpm install
pnpm db:generate
pnpm db:migrate            # gegen DATABASE_URL
pnpm dev:api & pnpm dev:bot & pnpm dev:dashboard
pnpm typecheck
TEST_DATABASE_URL=postgresql://… pnpm test
```

## Status

Ehrlicher Stand pro Modul: [FEATURES.md](FEATURES.md). Fortschritt: [SETUP_PROGRESS.md](SETUP_PROGRESS.md). Sicherheit: [SECURITY.md](SECURITY.md).

---
LiveryLab Community Bot

## Community-Bot-2: Website zuerst, Bot getrennt

[Schritt-fuer-Schritt-Anleitung](docs/GET_STARTED_COMMUNITY_BOT_2.md) | `docker-compose.web.yml` | `docker-compose.bot.yml`


### Hosting der Original-Website (ohne Bot-Prozess)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/akraniss05/Community-Bot-2)

[Render-Einrichtung, Discord OAuth2 und Domain-Wechsel](docs/RENDER_SETUP.md)

Der Blueprint startet Next.js und Fastify in einem Webservice. Eine externe PostgreSQL-Datenbank und ein authentifizierter Redis-Dienst werden auch vom späteren Bot-Host genutzt. Der Free-Tarif dient zum Testen (Kaltstart und flüchtiger Dateispeicher); für Dauerbetrieb und dauerhafte Backup-Dateien ist ein geeigneter Host erforderlich. Keine Secrets in GitHub eintragen.

### GitHub Pages (gewünschtes Hosting) + eigener Bot-Host

[Einrichtung für livery-lab.app](docs/GITHUB_PAGES_SETUP.md) – öffentliche Originalwebsite und vollständiges Original-Dashboard auf GitHub Pages. Die API und der Bot laufen beim eigenen DBase-Host, die API ist über `public-api.livery-lab.app` erreichbar. Der optionale integrierte Cloudflare Tunnel verbindet die API ohne öffentliche Host-IP. Render ist nicht erforderlich.
