# Installation und Inbetriebnahme

## 1. Voraussetzungen und Repository

Node.js 22, Python 3.12, ein Discord-Server mit Owner-Zugriff und ein Supabase-Projekt. Repository `akraniss05/NovaLab-Studis-Own-Bot` klonen. Den Integrationsbranch bzw. den zusammengeführten Stand verwenden. `npm ci` installiert die durch package-lock.json festgelegten Pakete. Keine Zugangsdaten committen.

## 2. Discord Developer Portal

Für diese Installation: **NovaLab Studio Bot**, Application-ID `1576424112480321596`. Der Server-Setup-Bot aus dem anderen Repository bleibt getrennt. Der Business-Bot prüft seine tatsächliche Bot-ID vor Datenbankzugriff und Discord-Aktionen; standardmäßig wird diese Application erwartet. Bei einem bewusst vorgenommenen Bot-Wechsel muss `DISCORD_APPLICATION_ID` auf dem Host angepasst werden. Client Secret nur in Supabase Auth, Bot-Token nur auf dem Bot-Host.

1. Unter https://discord.com/developers/applications eine Application anlegen oder die eigene verwenden.
2. Unter Bot einen Bot erstellen und Token sicher auf dem Bot-Host hinterlegen. Falls ein Token jemals veröffentlicht wurde: zurücksetzen.
3. Public Bot deaktivieren, soweit das Portal dies für die Application unterstützt.
4. Unter Privileged Gateway Intents **Server Members Intent** einschalten. Bot verwendet diesen Intent für Welcome und Autorollen.
5. **Message Content Intent** einschalten, wenn Wort-/Linkfilter und vollständige Nachrichteninhalte in Transkripten benötigt werden. Host-Variable `ENABLE_MESSAGE_CONTENT=true` setzen. Andernfalls können Transkripte keine vollständigen Inhalte garantieren.
6. Presence Intent ist optional (`ENABLE_PRESENCES=true`). Die Online-Statistik nutzt Discords ungefähren Presence-Count aus der Guild-Abfrage; falls Discord keinen Wert liefert, wird der Kanal nicht geändert. Member-Cache bleibt deaktiviert.
7. Unter OAuth2 → URL Generator die Scopes `bot` und `applications.commands` auswählen. Bot auf genau den eigenen Server einladen.
8. Berechtigungen nach eingesetzten Modulen: View Channels, Send Messages, Embed Links, Read Message History, Manage Channels, Manage Roles, Add Reactions (für Reaction Roles); optional Manage Messages, Moderate Members, Kick Members und Ban Members. Kein Administrator notwendig. Die Bot-Rolle über verwaltete Rollen, aber unter geschützte Teamrollen setzen.
9. Entwickler-Modus in Discord aktivieren und Server-ID sowie eigene Nutzer-ID kopieren.

## 3. Supabase

1. Projekt erstellen. Projekt-URL und Publishable Key kopieren. Einen modernen `sb_secret_`-Key (empfohlen) oder Legacy Service-Role-Key ausschließlich für den Bot verwenden. Beide werden in `SUPABASE_SERVICE_ROLE_KEY` hinterlegt; moderne Keys werden nur im apikey-Header gesendet.
2. Auf einem neuen Projekt alle SQL-Migrationen aus `supabase/migrations/` in chronologischer Dateinamen-Reihenfolge jeweils einmal ausführen (Core, Business Features, Ticket Privacy, Ticket and Form Workflows). Auf einem bestehenden Projekt zuerst sichern und ausschließlich noch nicht angewandte Migrationen ausführen. Alte Migrationen wurden nicht überschrieben. Das lokale CI führt alle Migrationen in einem frischen PGlite-Test aus.
3. Installation über SQL anlegen, echte IDs einsetzen:

```sql
insert into public.installation(id,guild_id,owner_discord_id)
values (true, 'DEINE_SERVER_ID', 'DEINE_DISCORD_USER_ID');
```

Die ID-Spalten akzeptieren ausschließlich Discord-Snowflakes. Die Beispieltexte müssen ersetzt werden.

4. Prüfen: RLS ist für jede öffentliche Tabelle aktiv. Buckets `private` (vertraulich) und `brand-assets` (bewusst öffentliche Grafiken) existieren. Niemals Transkripte, Bewerbungen oder Kundenscreenshots ohne Einwilligung in `brand-assets` laden.
5. Data API für das Schema `public` aktivieren. Die Migration erteilt nur erforderliche Grants. Standardmäßige maximale REST-Ergebnismenge beachten; die aktuelle App ist noch nicht für große Bestände paginiert.
6. Supabase Security Advisors im echten Projekt ausführen. Lokale Tests ersetzen keine Prüfung der Projekteinstellungen.

## 4. Discord OAuth2

1. In Supabase Authentication → Sign In / Providers → Discord aktivieren.
2. Discord Client-ID und Client-Secret dort hinterlegen, niemals im Frontend.
3. Im Discord Developer Portal unter OAuth2 als Redirect `https://PROJECT.supabase.co/auth/v1/callback` eintragen.
4. In Supabase URL Configuration die endgültige Website als Site URL setzen und exakte Redirect URLs erlauben: lokal `http://localhost:5173/`, produktiv `https://OWNER.github.io/REPOSITORY/`.
5. PKCE ist im Client aktiviert. Login beginnt im Dashboard unter `/#/control`. Der Callback landet an der Website-Wurzel und führt wieder zum Dashboard.
6. Kein automatischer Teamzugriff durch Login. Owner-Zugriff wird anhand der von Supabase Auth verwalteten Discord-Provider-Identität mit der Installation verglichen, nicht anhand editierbarer User-Metadaten.

## 5. Frontend lokal

`.env.example` als Referenz verwenden. `.env.local` enthält ausschließlich:

```dotenv
VITE_SUPABASE_URL=https://PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE
```

`npm run dev`, dann `http://localhost:5173/#/control` öffnen. Erst als festgelegter Owner anmelden. Unter Einstellungen einmalig eine Konfiguration anlegen. Welcome/Goodbye, Sicherheit und Serverstatistiken sind zunächst deaktiviert.

Weitere Teammitglieder nach deren erstem Discord-Login ausschließlich als Owner über SQL freigeben:

```sql
insert into public.staff(user_id,role)
values ('SUPABASE_AUTH_USER_UUID','support');
```

Zulässige Rollen: `admin`, `support`, `editor`. Owner wird nicht über diese Tabelle vergeben. Die UUID stammt aus Supabase Auth, nicht aus Discord. Eine komfortable Teamverwaltungsoberfläche ist noch offen. Für Supporter zusätzlich im jeweiligen Ticketkategorie-Datensatz `dashboard_support_ids` mit den berechtigten Supabase-Benutzer-UUIDs konfigurieren. Standardmäßig sieht Support im Dashboard keine Tickets ohne ausdrückliche Kategoriefreigabe. Owner/Admin haben Zugriff.

## 6. Bot-Host / FadeHost-kompatibel

1. Python-Host mit Python 3.12 wählen und Repository verbinden bzw. Dateien hochladen.
2. Arbeitsverzeichnis Repository-Wurzel, Installation `pip install -r bot/requirements.txt`, Start `python bot/main.py`.
3. Host-Umgebungsvariablen: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DISCORD_TOKEN`, `DISCORD_APPLICATION_ID`, `DISCORD_GUILD_ID`, `DISCORD_OWNER_ID`. Optionale Variablen siehe .env.example.
4. Guild/Owner müssen exakt mit `public.installation` übereinstimmen, sonst bricht der Start ab.
5. Nur **eine Bot-Instanz** starten. Queue-Claims sind atomar; Interaktionssperren und Konfigurationsabläufe sind noch nicht für mehrere Bot-Instanzen ausgelegt.
6. Auto-Restart aktivieren. `POLL_SECONDS=20` genügt. Keine zusätzlichen Keepalive-Webserver oder Ping-Dienste nötig.
7. Auto-Updates nur aktivieren, wenn der Hoster Git-Pulls unterstützt. Vor Updates Sicherung erstellen und Tests ausführen. Ein GitHub-Push allein startet auf beliebigen Hostern keinen Bot neu.
8. 256 MB sind das Optimierungsziel, kein gemessener Grenzwert. RSS im Hoster unter realer Last beobachten. Kein Message-Cache, kein vollständiger Member-Cache, keine Supabase-Websocket-Verbindung.

## 7. GitHub Pages

1. Repository Settings → Pages → Source **GitHub Actions** auswählen. Die historische Einstellung `main /docs` ersetzen.
2. Repository Settings → Secrets and variables → Actions → Variables: `VITE_SUPABASE_URL` und `VITE_SUPABASE_PUBLISHABLE_KEY` setzen. **Keine Service-Keys oder Discord-Tokens** dort als VITE-Variable hinterlegen.
3. Workflow GitHub Pages manuell ausführen oder nach Integration nach `main` pushen. Er baut `dist/`, nutzt den Repository-Unterpfad und veröffentlicht nur den statischen Build.
4. Bei einem privaten Repository hängt die Verfügbarkeit von Pages vom GitHub-Tarif ab. Falls Pages nicht verfügbar ist, nicht einfach das Repository mit vertraulichen Inhalten öffentlich schalten. Ein kompatibler statischer Hoster kann denselben `dist/`-Build verwenden.
5. Öffentliches Dashboard-JavaScript ist normal; Zugriffsschutz erfolgt auf Datenbankebene. Die App verwendet Hash-Routing, sodass keine SPA-404-Weiterleitung nötig ist.
6. Kein Deployment wurde in dieser Entwicklung durchgeführt. Infrastruktur, Tarif und Domains müssen zuerst eingerichtet werden.

## 8. Erster vollständiger Ablauf

1. Bot starten und Heartbeat im Dashboard prüfen.
2. Ticketkategorien anlegen; je Kategorie Discord-Kategorie und Supportrollen setzen. Standardkategorien können automatisch angelegt werden, bleiben aber ohne konfigurierte IDs unbenutzbar.
3. Ticketpanel erstellen, Zielkanal setzen, Button-Aktion `ticket`, Ziel UUID der Ticketkategorie. Speichern → Test → Veröffentlichen.
4. Als normaler Nutzer Ticket öffnen. Fremde Mitglieder dürfen den Kanal nicht sehen. Nach Bot-Neustart Übernahme und Schließen erneut testen.
5. Formular mit zwölf Fragen anlegen, aktivieren; Panel-Button `apply` mit Formular-UUID. Nach zwei Seiten abbrechen, später fortsetzen und einreichen.
6. Kunden mit `discord_id` anlegen. Auftrag `customer_id` auf die Datensatz-UUID setzen. Auftrag abschließen. Bot sendet freiwillige Bewertungsanfrage. Kunde bewertet; Team ändert nur `approved`. Bei Einwilligung erscheint Bewertung öffentlich. Auch ein Stern wird veröffentlicht.
7. Umfrage anlegen, Kanal-ID und 2–25 Optionen setzen, speichern und senden. Mehrfachabgabe verändert die bestehende Stimme.
8. Website-Entwurf erstellen, Links, Inhalte und vollständige reale Rechtstexte ergänzen. Prüfung bestätigen, speichern, dann ausdrücklich veröffentlichen. Nicht freigegebene Portfolioprojekte werden serverseitig entfernt.
9. Mit einem fremden Discord-Login Dashboard-Zugriff und RPC-Aktionen testen: Zugriff muss abgelehnt werden.

## 9. Updates, Fehler und kostenlose Tarife

`npm ci && npm run build && npm test` sowie `python -m unittest discover -s bot/tests -v` vor Updates ausführen. Neue Migrationen gesondert anwenden. Die erste Migration nicht erneut ausführen. Produktionsbackup von Datenbank **und** Storage separat sichern; das Dashboard-Backup enthält nur Konfiguration.

Kostenlose Tarife haben wechselnde Speicher-, Egress-, Rechenzeit- und Inaktivitätsgrenzen; Supabase-Projekte können pausieren, Bot-Hosts können schlafen oder neu starten. Keine permanente Verfügbarkeit versprechen. Bei einem Ausfall bleiben Queue-Aktionen liegen. Eine nach Absturz auf `running` verbliebene Aktion zuerst auf Discord prüfen, dann gegebenenfalls bewusst zurücksetzen; automatisches Wiederholen könnte Nachrichten doppelt senden.

Offene Funktionen vor produktivem Einsatz in NEXT_STEPS.md prüfen.

## 10. Neue Module und sicherer Ersttest

- Ticketkategorien: echte Discord-Kategorie-ID, Supportrollen ohne @everyone, optional Bearbeitungs-/Archivkategorie, bis fünf Formularfragen. Ticketpanel-Buttons bzw. Dropdown-Optionen verweisen auf die UUID der Kategorie. Private Tickets auch mit einem gewöhnlichen Testmitglied prüfen.
- Bewerbungen: Form UUID an apply-Button binden; echte Dropdown-Fragen und Text-Modals kombinieren. Die Fragen werden beim Start gespeichert. Owner/Admin können entscheiden und optional eine ausdrücklich bestätigte, nicht privilegierte Rolle vergeben.
- Bewertungspanel: Buttonaktion review mit Ziel self; Nutzer sehen nur eigene abgeschlossene Aufträge. Bewertungs-DM ist am Auftrag opt-in (`request_review`).
- Zeitplanung: News/Ankündigung als scheduled speichern, ISO-8601-Zeit mit Zeitzone, Wiederholung 0 oder mindestens fünf Minuten. Running nach Absturz nicht blind erneut veröffentlichen.
- Statistikkanäle: `members`, `online`, `open_tickets`, `closed_tickets`, `customers`, `completed_orders`, `reviews`, `rating`, `open_applications`; Namen enthalten `{value}`. Online-Zahl ist eine Discord-Schätzung, Bewertung beruht auf freigegebenen öffentlichen Reviews.
- Reaction Roles: Typ reaction, Kanal-/Nachrichten-ID, Emoji und ungefährliche Rollen-ID; Reaktion über Dashboard einrichten. Sicherheitsalarm-Kanal muss privat sein. Anti-Raid/Honeypot alarmieren, bannen nicht automatisch.
- Pages: unbedingt Source **GitHub Actions** wählen, nicht main /docs. Die historische Designvorschau enthält keine produktiven Funktionen. Erst nach echter OAuth-/Bot-Konfiguration live testen.

## Bot-Hosting.net (Repository-Hauptordner)

Python 3.12 auswählen. Startdatei `main.py`, Requirements-Datei `requirements.txt` (beide im Repository-Hauptordner). Der Startwrapper führt `bot/main.py` aus. Der Hoster muss das aktuelle Repository `main` synchronisieren; kein Löschen bestehender Host-Dateien oder Umgebungsvariablen erforderlich. Alternativ bleibt `python bot/main.py` mit `pip install -r bot/requirements.txt` möglich. Keine Secrets in Git speichern.
