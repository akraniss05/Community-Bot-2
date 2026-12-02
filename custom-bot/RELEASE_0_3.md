# NovaLab Business – Version 0.3: Stabilisierung

## Änderungen in dieser Runde
- Tickets: private Weiterleitung mit expliziter ACL und Rücksetzversuch bei DB-Fehler, optionale einmalige Inaktivitätserinnerung pro Ticket-Lebenszyklus, Prüfung von Zielkategorien vor Seiteneffekten, bessere Meldung bei fehlgeschlagenen Begrüßungen.
- Bewerbungen: gespeicherte Rückfragen und Antworten über einen eigenen Discord-Modal, Review-Verlauf im Dashboard, CAS-Prüfung bei konkurrierenden Entscheidungen, Pflicht-/Längenvalidierung.
- Umfragen: im einzelnen Bot-Prozess serialisierte Votes und Abschluss, geschlossener Status vor Discord-Update, erneuter Ergebnisversuch bei Fehler, veraltete Umfrage-Nachrichten abweisen.
- Panels: Testaktionen ohne interaktive Bot-Buttons, Kopien ohne ursprüngliche Nachrichten-ID, Versionsprüfung beim Veröffentlichen, Emoji- und Reihenfolge-Editor.
- Dashboard: Schutz gegen veraltete OAuth-Rollenabfragen, Benutzerwechsel setzt privaten Zustand zurück, paginierte Abfragen mit expliziter Obergrenze, Owner-Teamverwaltung.
- CMS: konfigurierbare Sichtbarkeit der Abschnitte, Entwurfskennzeichnung, keine öffentlichen Kontaktlinks aus einem unveröffentlichten Entwurf.

## Weiter bestehende Grenzen
Keine echten Discord-/Supabase-Verbindungen, keine Änderung an produktiven Daten. Ein einzelner aktiver Bot-Worker ist vorausgesetzt; Discord und PostgreSQL bilden keine gemeinsame Transaktion. Weiterhin offen: vollständige Anhänge/Transkripte, Wiederbewerbung/Abbruch und Gesprächsraum-Automation, öffentliche Wählerlisten, vollständige Review-Moderation, historische Statistikzeitreihen, Team-/Kundenlisten und Custom Commands, sämtliche Modul-Gates, automatische Retention, vollständige DB-/Storage-Sicherung, freie Komponenten-V2-Layouts, CMS-Abschnittsreihenfolge/Galerie/Light Mode, Original-Rasterbanner/Video und echte Browser- sowie Live-End-to-End-Abnahme. Kein Produktionsfreigabe-Versprechen.

## Verifikation
Alle neuen Prüfungen laufen im bestehenden GitHub-Checks-Workflow. Maßgeblich sind die tatsächlich erfolgreichen CI-Läufe zum jeweiligen Commit. Live-Tests benötigen die eigene Guild, Supabase-Installation und Bot-Host gemäß INSTALLATION.md.
