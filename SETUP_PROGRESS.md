# Entwicklungsstand

Stand: 2026-11-30

## Phasen
| Phase | Status |
|---|---|
| 1 Fundament (Repo, DB, Bot-Core, API, Auth, Freigabe, Dashboard-Grundlage) | ✅ fertig, getestet |
| 2 Sicherheit (Moderation, AutoMod, Anti-Raid, Anti-Nuke, Honeypot, Verifizierung, Logging) | ✅ implementiert, Logik getestet; Live-Discord-Test offen |
| 3 Community (Welcome, Mitglieder, Rollen, Level, Giveaways, Vorschläge) | ✅ implementiert; Events-Modul offen |
| 4 Voice & Support (TempVoice, Tickets, Bewerbungen, Teamlisten) | ✅ implementiert; Community Calls offen |
| 5 Tools (Embed-Builder, Custom Commands, Analytics, geplante Nachrichten) | 🟡 teilweise; Automatisierungs-Builder, Twitch/YouTube offen |
| 6 Design | ✅ Schwarz-Lila-Pink, Maskottchen-Logo, responsive, Skeletons, Toasts, Dialoge |
| 7 Finalisierung (Docker, Doku, Tests) | 🟡 Docker-Dateien fertig, Image-Build hier nicht ausführbar (kein Docker-Daemon) |

## Teststatus
- `pnpm test`: **59/59 grün** (Shared-Engines, Security, DB-Integration mit echter PostgreSQL, API-Integration inkl. Auth/CSRF/Rechte/serverübergreifende Zugriffe/Konflikte/Backups, Bot-Registrierung + Moderation/Eskalation mit simulierten Discord-Objekten).
- Typecheck: alle Pakete fehlerfrei.
- Builds: API- und Bot-Bundle starten (API-Smoketest: /health, /ready, Status, OAuth-Redirect ok). Dashboard `next build` ok, Standalone-Server ok.
- Browser-E2E (Chrome headless gegen Mock-API): Login-Umleitung, Modul speichern mit CSRF, Versionshistorie, Vorlagen-Vorschau, Benutzerfreigabe – ok.
- **Nicht getestet:** echter Discord-Gateway (Sandbox ohne Netzzugang zu discord.com), Docker-Image-Build.

## Nächste Aufgabe
Siehe TASKS.md (P1: Live-Test mit echtem Bot-Token auf Testserver).

## Ergänzung 2026-12-01 – Hosting-Vorbereitung
- Originaldesign, Brand-Assets, Module, API- und Bot-Architektur beibehalten.
- Session-Gate: sichtbare Verbindungsfehler mit Wiederholungsfunktion statt dauerhaftem Skeleton; CSRF und sichtbare Sitzung bei Fehler zurücksetzen.
- API-Client mit Timeout; Statusseite prüft HTTP-Ergebnis und Antwortstruktur; Status-API behandelt Ausfälle von Redis und Einstellungen separat.
- Fehlende Discord-Client-ID erzeugt verständlichen Hinweis statt ungültiger Einladung.
- Docker: Backup-Verzeichnis für non-root API-Benutzer vorbereiten. Domain- und OAuth-Umstellung dokumentiert.
- Änderungen sind lokal vorbereitet; kein neuer vollständiger Build, Docker- oder Discord-Live-Test durchgeführt. Claudes frühere Testergebnisse gelten für den ursprünglichen Stand.
