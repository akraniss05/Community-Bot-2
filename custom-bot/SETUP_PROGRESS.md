# Entwicklungsprotokoll – Version 0.2 (29.11.2026)

Aktives Repository: `akraniss05/NovaLab-Studis-Own-Bot`, Branch main. Produktives Frontend: `src/`; historische Vorschau: `docs/`. Keine echte Datenbankmigration oder Discord-Aktion ausgeführt.

| Bereich | Aktueller Code-Stand | Weiter offen / Live-Prüfung |
| --- | --- | --- |
| Design | React-Neon-System, 24 SVG-Hero-Motive plus Logo, mobile Schnellnavigation, CSS-Animationen | Original-Rasterbanner/echte Clips, visueller Desktop-/Handytest |
| Sicherheit/Datenbank | RLS, Owner/Team, atomare Queue und Ticketreservierung, Support-Kategoriefreigaben, Worker-Recheck | Live-Advisor, vollständige Datenvalidierung, Retention |
| Welcome/Goodbye | Text/Embed, verschachtelte Variablen, sichere Autorollen, DM | Live-Event-/DM-Test |
| Tickets | Private Kategorie, bis 5 Fragen, Claim/Release, Close/Reopen, Archiv, Routing, Priorität, Notizen, Zuweisung, zusätzliche Teilnehmer, private Transkripte | Inaktivitätserinnerungen, volle Anhänge/Pagination, Transaktionskompensation bei allen Discord-Seiteneffekten |
| Bewerbungen | Persistente Text-Modals, echte Ja/Nein-/Single-/Multi-Selects, Fragen-Snapshot, Annahme/Ablehnung/Rückfrage/Gespräch als Status und DM, optionale sichere Rolle | Rückfragen-Dialog mit Antwortspeicherung, Wiederbewerbung/Abbruch, Gesprächsraum-Automation |
| Announcements/News | Entwürfe, Edit/Publish, einmalige/geplante/wiederkehrende Veröffentlichung, CAS-Claim | Live-Scheduler-Test; aktive Massmentions bewusst nicht implementiert |
| Umfragen | Select, Rollen-/Zeitprüfung, eindeutige Stimme, Änderung, Ergebnisse, manueller/automatischer Abschluss | öffentliche Wählerlisten, vollständige atomare Ergebnis-Updates |
| Statistik | Member/Online-Schätzung, offene/geschlossene Tickets, Kunden, Aufträge, Bewertungen, Bewerbungen; echter Heartbeat | Historische Zeitreihen, tatsächlicher RAM/RSS-Lasttest |
| Reviews | Opt-in DM mit Wiederholung, allgemeines privates Auftrag-Auswahlpanel, Einwilligung, Freigabe, Bearbeitung, Sterne-Verteilung | Meldesystem, Dienstleistungsfilter, dauerhafte Retry-Idempotenz |
| CRM | Kunden/Aufträge, Status, Kanban und interne Daten | Detailrelationen/Teamverwaltung, Pagination |
| Message Studio | Embeds, Felder, Bilder, Farben, Buttons, echte Dropdowns, Undo/Redo, JSON, Vorschau, Embed-DnD | freie Zeilenanordnung, Komponenten V2, alle DnD-/Tastaturfunktionen |
| Sicherheit | Spam/Link/Wortfilter, Anti-Raid/Honeypot-Alarme, Warnung/Timeout/Kick/Ban/Unban, Rollen-/Owner-Schutz, einige Gateway-Logs | automatisierte Retention, umfassende Eventlogs; Anti-Nuke-Massenmaßnahmen bewusst nicht eingebaut |
| Rollen | Autorollen, Button-/Reaction Roles, idempotente Verifizierung, Aktivitätsanzeige | Team-/Kundenlisten, Custom Commands, alle Modul-Gates |
| Website/CMS | öffentliche Website, Entwurf/Publikation, Preise/Leistungen/Portfolio/FAQ visuell editierbar, Rechtsangaben-Sperre | Abschnittsreihenfolge/-sichtbarkeit, Light Mode, Galerie |
| Medien/Backup | private Medien, öffentliche Grafiken mit Zustimmung, Konfigbackup/Restore ohne CRM- oder Review-Inhalte | vollständige DB-/Storage-Sicherung |

CI für Funktionscommit `f2fc1e7a852d86e0f607bd8abdb49a56afbfa56b`: Vite/TypeScript-Build bestanden, 22 PGlite- und 18 Python-Tests bestanden. [Checks](https://github.com/akraniss05/NovaLab-Studis-Own-Bot/actions/runs/46210102744). Keine Produktionsfreigabe. Die neuen Migrationen müssen einmal in Reihenfolge eingespielt werden. Sie wurden als additive SQL-Dateien erstellt, weil in dieser Arbeitsumgebung kein Supabase-CLI verfügbar war; das CI hat sie zusammen ausgeführt.
