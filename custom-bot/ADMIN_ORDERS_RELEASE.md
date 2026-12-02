# Private Discord Commerce – Release-Kandidat

## Umgesetzt
- Root und #/control zeigen nach Discord-OAuth eine private Bestellübersicht. Owner/Admin gemäß bestehender Supabase-RPC my_access; keine neue öffentliche Store-Route. Bot-Control: #/control/dashboard. Setup Studio: #/control/setup (Owner, externer Setup-Workspace unverändert).
- Bestellbuch liest dieselben tickets/metadata.shop_order wie Discord. Keine CRM-Duplikate, keine Website-Zahlungsbestätigung, keine Änderungen an Bestelldaten über die neue Übersicht.
- Suche, Statusfilter, Pagination, Aktualisierung alle 15 Sekunden; Tages-/Monatswert in Europe/Berlin, Gesamtwert, offene Bestellungen, Kunden. Nur bestätigte Beträge; Gratis-Gewinne zählen nicht als Einnahme. Keine erfundenen Daten.
- Neue Zahlungsaufforderungen ausschließlich Gift Card; bestehende historische Zahlungsarten bleiben erhalten. Owner prüft den Eingang außerhalb Discord. Keine PINs, Codes, Codebilder oder Zugangsdaten abfragen oder speichern. Nur vom Anbieter erlaubte Einlöse-/Zahlungswege nutzen.
- Zahlungsbestätigung für bezahlte Aufträge erfordert bestehende Aufforderung. Bestätigungstoken bindet auch Zahlungsart und Aufforderungszeit. Nach Deployment alte Bestätigungsbuttons neu erzeugen.
- Discord /revenue ergänzt Tages-, Monats- und Jahreswerte.
- Raid-Alarm versucht direkte Zustellung im geprüften privaten Sicherheitskanal unabhängig von Logging. Bei Fehler wird die bisherige Log-Route versucht.
- Container-Healthcheck überwacht lokalen Worker-Heartbeat; unhealthy allein startet Docker Compose nicht automatisch neu. Nur eine Bot-Instanz betreiben.

## Deployment / Abnahme
1. GitHub-Checks für diesen Branch vollständig prüfen. Kein ungeprüftes Merge nach main (Dokploy Autodeploy).
2. Keine Datenbankmigration für diese Änderung nötig. Bestehende RLS und Discord-OAuth prüfen, insbesondere Fremdlogin/Supporter/Editor/Owner/Admin. Bestehende Support-Kategorie-RLS und öffentliche CMS-API sind absichtlich unverändert; die öffentliche UI-Route wurde entfernt, dies entzieht anderen Clients keine früheren API-Berechtigungen. Für eine ausschließlich private Daten-API ist ein separater RLS-/CMS-Review erforderlich.
3. Testbestellung in Discord anlegen, Entwickler zuweisen, fertigstellen, Gift Card anfordern, Owner bestätigt extern geprüften Eingang; neue Ansicht muss die Änderungen nach spätestens einem erfolgreichen Poll zeigen. Altbestellungen und Gratis-Gewinn prüfen.
4. Supabase-Einstellungen/Secrets und OAuth-Redirect der neuen GitHub-Organisation kontrollieren; das Setup Studio bleibt eine separate Anwendung.
5. Docker-Healthcheck mit echter Verbindung und kontrolliertem Verbindungsverlust prüfen. Backup/Restore und Rollback vorbereiten. Keine Live-Zugangsdaten ins Repo.
6. Website und Bot erst nach Abnahme über GitHub Pages bzw. Dokploy deployen.

## Noch nicht implementiert
Dynamische Produktkategorien/Uploads, automatische Produktlieferung und Lizenzen, PDF-Belege, neue Community-/Level-/Moderationsmodule, Aufgaben-/Deadline-System, vollständige Backups, Queue-Recovery und transaktionale Gutscheinreservierung, Änderungen am separaten Server-Setup-Repository. Diese benötigen eigene Änderungen und End-to-End-Tests. Dieser Branch ist ein Teilrelease, kein vollständiger Abschluss der Roadmap.
