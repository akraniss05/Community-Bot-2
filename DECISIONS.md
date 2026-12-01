# Architekturentscheidungen

1. **Fastify statt Next-API-Routes** – getrennte API skaliert unabhängig, klare Rechteprüfung, testbar per `inject`.
2. **Moduldefinitionen als Daten** (`packages/shared`) – Validierung (zod), Dashboard-Formulare und Bot-Defaults aus einer Quelle; verhindert „nur optische“ Einstellungen.
3. **Bot liest Konfig tolerant** (`safeModuleConfig`) – kaputte Werte fallen feldweise auf Defaults zurück, Bot stürzt nicht ab. API validiert streng.
4. **Redis Pub/Sub** für Konfig-Invalidierung und Aktionen (Panel veröffentlichen etc.) mit Ergebnis-Key; ohne Redis Polling-Fallback.
5. **Optimistische Sperre** über `version` – gleichzeitige Admins bekommen 409 statt stillem Überschreiben.
6. **Prisma 7 mit Driver-Adapter `pg`** – keine Rust-Query-Engine zur Laufzeit.
7. **Initiale Migration per Generator-Skript** (Sandbox ohne Prisma-Binaries); per Integrationstest gegen alle 36 Modelle verifiziert.
8. **Eigene UI-Komponenten statt shadcn-CLI** (Registry nicht erreichbar); gleiche Prinzipien (Tailwind, zugänglich, Tastatur-Fokus).
9. **esbuild-Bundle** für API/Bot: Workspace-TS wird eingebunden, npm-Pakete bleiben extern.
10. **Presence-Intent aus** – Datensparsamkeit und keine Freigabe nötig; daher keine Live-Online-Statistik.
11. **Kryptografischer Zufall** (`crypto.getRandomValues`) für Giveaways, Ziehung wird mit Pool-Größe protokolliert.
12. **Design**: Schwarz-Lila-Pink laut Vorgabe, Maskottchen-Logo des Nutzers, Signatur „Livery-Streifen“ (diagonal wie Fahrzeugfolierung), Schriften Unbounded + Manrope.
