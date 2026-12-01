# LiveryLab Community Bot – Projektregeln

- Monorepo pnpm. TS überall, `moduleResolution: Bundler`, Workspace-Pakete als TS-Quellen (`main: src/index.ts`). API/Bot werden mit `scripts/bundle.mjs` (esbuild) gebündelt.
- **Single Source of Truth:** `packages/shared/src/modules/definitions.ts`. Neues Modul/Feld = dort definieren → API validiert automatisch (zod), Dashboard rendert Formular automatisch, Bot liest via `bot.mod(guildId, id)`.
- Branding: immer `bot.embed()` / `brandedFooter()` / `brandedText()` – nie eigene Footer.
- Rechte: API prüft serverseitig (`requireGuild(req, id, level)`), Bot prüft `hasModAccess` + `hierarchyOk`.
- Keine Secrets im Repo. Destruktives nur mit Bestätigung.
- Fortschritt pflegen: SETUP_PROGRESS.md, FEATURES.md, TASKS.md, BUGS.md, DECISIONS.md.
- Antwortstil: Caveman (kurz), Format DONE/TEST/FIX/NEXT/BLOCKER.

## Befehle
- `pnpm typecheck` · `TEST_DATABASE_URL=… pnpm test` · `pnpm db:generate` · `pnpm --filter @liverylab/<app> build`
- Mock-API für UI-Tests: `DATABASE_URL=… API_PORT=4600 pnpm --filter @liverylab/api exec tsx scripts/mock-server.ts` + Dashboard mit `API_INTERNAL_URL=http://127.0.0.1:4600` bauen/starten, dann `python3 tests/e2e/dashboard_e2e.py`.
- Migration ohne Schema-Engine (Notfall): `python3 packages/database/scripts/schema-to-sql.py packages/database/prisma/schema.prisma`.
