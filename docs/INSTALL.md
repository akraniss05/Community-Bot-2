# Installation

1. **Discord-Anwendung** anlegen: https://discord.com/developers/applications
   - Bot erstellen, Token kopieren (`DISCORD_BOT_TOKEN`).
   - Privilegierte Intents aktivieren: **Server Members**, **Message Content**.
   - OAuth2 → Redirects: `https://DEINE-DOMAIN/api/auth/callback` (lokal `http://localhost:3000/api/auth/callback`).
   - Client-ID und Client-Secret kopieren.
2. `cp .env.example .env` und ausfüllen. Secrets erzeugen:
   ```bash
   openssl rand -base64 48   # SESSION_SECRET
   openssl rand -base64 32   # ENCRYPTION_KEY
   ```
   `DATABASE_URL` muss zu `POSTGRES_*` passen. Deine Discord-ID in `OWNER_DISCORD_IDS`.
3. `docker compose up -d --build` – startet Postgres, Redis, Migration, API, Bot, Dashboard.
4. Dashboard öffnen, mit Discord anmelden (Owner ist automatisch freigegeben), Bot einladen, Setup-Assistent folgen.

Ohne Docker: Node 22 + pnpm 10, PostgreSQL 14+, optional Redis 7. `pnpm install && pnpm db:generate && pnpm db:migrate`, dann `pnpm --filter @liverylab/api build` usw. und `node apps/api/dist/main.js`, `node apps/bot/dist/main.js`, Dashboard `API_INTERNAL_URL=http://127.0.0.1:4000 pnpm --filter @liverylab/dashboard build && pnpm --filter @liverylab/dashboard start`.
