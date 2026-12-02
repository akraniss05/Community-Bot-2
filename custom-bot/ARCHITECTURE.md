# Architektur

Browser (statisches Vite/React) → Supabase Auth / PostgREST / Storage → Queue → Python discord.py → genau ein Discord-Server. Es ist kein eigener dauerhafter Webserver nötig.

## Grenzen und Daten

`installation` bindet genau eine Guild und Owner-Discord-ID. `staff` verknüpft Supabase-UUIDs mit Rollen. Autorisierung verwendet Auth-Identitäten statt `user_metadata`. Die Funktionen `private.access_level` und `worker_access` lesen Auth-Identitäten unter einem festgelegten leeren search_path. Letztere ist ausschließlich dem Service-Role-Kontext zugänglich.

`records` speichert versionierte Modulkonfigurationen, Panels, CRM-Daten, CMS-Entwürfe und Reviews als typisierte Kategorien mit JSONB. Das ist bewusst eine kompakte Implementierung und keine vollständig normalisierte Fachdomäne. Einige Typen benötigen vor Produktion zusätzliche SQL-Datenvalidierung und Foreign Keys. Tickets, Ticketnachrichten, Transkripte, Bewerbungssitzungen, Stimmen, Queue, Audit und Heartbeat haben eigene Tabellen. Indizes unterstützen Typen, offene Aktionen und Ticketnutzer.

Jeder öffentliche Tabellenzugriff unterliegt RLS. Browser dürfen Tickets/Bewerbungen nur als freigegebenes Team lesen. Privilegierte Discord-Aktionen werden per `enqueue_action` eingereiht (10 pro Minute und Nutzer) und vom Worker nach erneuter Rollenprüfung ausgeführt. Claims verwenden `FOR UPDATE SKIP LOCKED`. Externe Seiteneffekte sind nicht transaktional mit Postgres; genau-einmalige Ausführung ist nicht garantiert. Running-Aktionen werden nach einem Absturz zur manuellen Prüfung stehen gelassen.

Der Bot pollt Konfiguration und Queue alle mindestens 15 Sekunden über eine einzige aiohttp-Session. Cache für Nachrichten und vollständige Memberlisten ist deaktiviert. Statistikkanäle werden mindestens fünf Minuten auseinander und nur bei Namensänderungen bearbeitet.

## Veröffentlichung

Nur `website_public` und `public_reviews` sind öffentlich lesbar. Website-Entwürfe sind privat. `publish_website` verlangt Owner/Admin, Rechtstexte und ausdrückliche Prüfung. Portfolio ohne Einwilligung oder Veröffentlichungsstatus wird vor Speicherung in der öffentlichen Tabelle entfernt.

Kundenreviews benötigen einen abgeschlossenen Auftrag und dessen verknüpften Kunden. Pro Auftrag gibt es nur eine Bewertung. Der Bot kann eigenes Kundenfeedback erstellen/ändern. Browser dürfen nur `approved` verändern. Öffentliche Kopien entstehen nur bei Zustimmung und Freigabe; die Sternezahl beeinflusst die Freigabe nicht. Die aktuelle öffentliche Darstellung ist immer anonym.

Storage `private`: vertrauliche Dateien, nur Owner/Admin über RLS, kurzlebige signierte Links. `brand-assets`: ausdrücklich öffentliche PNG/JPEG/WebP-Markenbilder mit Upload für Owner/Admin/Editor. Der Editor verlangt vor Upload eine Bestätigung. Keine SVG-/HTML-Uploads in öffentliche Assets.

## Frontend

`App.tsx`: Auth, Dashboard und Datenverwaltung. `Editor.tsx`: Message Studio und Discord-Vorschau. `PublicSite.tsx`: Website und CMS-Vorschau. `model.ts`: Defaults und clientseitige Discord-Limits. Python `core.py` validiert die Nachricht unabhängig erneut. Inline-Style von Emojis, Markdown und mobilem Discord kann vom tatsächlichen Client abweichen; normale Embeds bieten keine freie Positionierung oder Schriftgrößen.

## Hosting

GitHub Actions erstellt statischen Build für GitHub Pages. GitHub Pages liefert weder Bot noch Datenbank aus. FadeHost oder kompatibler Python-Host führt `bot/main.py` aus. OAuth-Secret gehört ausschließlich in Supabase, Service-Key/Discord-Token ausschließlich auf den Bot-Host. Supabase-Realtime wird aktuell nicht verwendet; Dashboard aktualisiert alle 30 Sekunden.
