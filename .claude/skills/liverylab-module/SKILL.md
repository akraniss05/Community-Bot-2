---
name: liverylab-module
description: Neues Bot-Modul oder neues Einstellungsfeld im LiveryLab Community Bot hinzufügen (Definition, Bot-Logik, Tests).
---
1. Feld/Modul in `packages/shared/src/modules/definitions.ts` definieren (Helfer aus `fields.ts`, DE+EN-Label, sinnvoller Default).
2. Dashboard braucht nichts: Formular entsteht automatisch unter `/dashboard/<id>/m/<modul>`. Nur Sidebar-Eintrag in `apps/dashboard/components/shell.tsx`.
3. Bot: in `apps/bot/src/modules/*` `const cfg = await bot.mod(guildId, "<modul>")` – `null` = aus. Befehle via `bot.command(json, "<modul>", handler)`, Buttons via `bot.component(prefix, "<modul>", fn)`, Panels via `bot.publisher`.
4. Ausgaben nur über `bot.embed()`/`bot.reply()` (Branding).
5. Tests: Engine-Logik in `packages/shared/test`, Discord-Flows mit Mocks in `apps/bot/test`. `TEST_DATABASE_URL=… pnpm test`.
6. FEATURES.md + SETUP_PROGRESS.md aktualisieren.
