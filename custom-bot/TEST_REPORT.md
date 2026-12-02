# Testbericht – Version 0.2

Aktueller getesteter Funktionscommit: `f2fc1e7a852d86e0f607bd8abdb49a56afbfa56b`.
[GitHub Checks 46210102744](https://github.com/akraniss05/NovaLab-Studis-Own-Bot/actions/runs/46210102744)

| Prüfung | Ergebnis |
| --- | --- |
| TypeScript strict + Vite | bestanden |
| PostgreSQL/PGlite | 22/22 bestanden |
| Python unittest | 18/18 bestanden |
| Python compileall | bestanden |

Datenbanktests prüfen alle vier Migrationen, RLS, fremden Login, Owner/Support-Rechte, Aktionen-Rate-Limit, atomaren Claim, private Buckets, Website-Rechtstexte, Portfolio-Einwilligung, Review-Einwilligung/Freigabe, Ticketreservierung, beschränkte Kategorie-Rechte und geschützte Ticketverwaltung. Auth und Storage sind lokale Stubs, keine echten Supabase-Dienste.

Python-Tests prüfen Snowflakes, Discord-Embed/Dropdown-Limits, Rechte, Linkvalidierung, Termin-/Antwort-/Status-Helpers, fremde Kanäle, mehrseitige und gemischte Text-/Select-Bewerbungen sowie Routing eines Ticketbuttons mit Mocks. Kein echter Bot-Neustart- oder Discord-API-E2E-Test.

Live nicht verifiziert: OAuth, tatsächliche RLS/Storage-API, echte Discord-Berechtigungen und Aktionen, Netzwerkausfälle, Rate Limits, RAM/Hosting, visuelle Desktop-/Mobile-Abnahme. Kein Bot-Token oder Service-Key im Repository. Keine Live-Migration angewandt; Produktion nicht freigegeben. Siehe NEXT_STEPS.md.
