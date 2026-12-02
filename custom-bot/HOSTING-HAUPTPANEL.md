# LiveryLab Hauptpanel – unabhängiger Betrieb

Ziel-Repository: https://github.com/akraniss05/Community-Bot-2
Pfad: `custom-bot/`. Der bestehende Node/pnpm-Community-Bot, seine Datenbank und API bleiben unverändert. Dieses Python-Projekt liegt außerhalb der pnpm-Workspace-Globs `apps/*` und `packages/*`.

## Bot-Hosting.net (alter Anbieter)
1. Neuen Python-Dienst (Python 3.12) erstellen, nicht den bisherigen Community-Dienst ersetzen.
2. Einfachste Variante: `LiveryLab-Custom-Bot-BotHosting.zip` in einem leeren Dienst hochladen und entpacken. `main.py` und `requirements.txt` müssen direkt im Dienstordner liegen. Startdatei: `main.py`. Falls kein automatischer Requirements-Install erfolgt: `python -m pip install -r requirements.txt` vor dem Start `python main.py` ausführen.
3. Alternative: Nach Merge in GitHub das Repository `akraniss05/Community-Bot-2` importieren, Branch `main`. Falls der Anbieter eigene Startbefehle erlaubt: `sh custom-bot/start-host.sh`. Dabei installiert das Skript die verschachtelten Requirements und wechselt in den richtigen Ordner. Alternativ die separate ZIP verwenden, falls der Anbieter die Root-Dateien erwartet.
4. `.env.bot.example` als Vorlage für private Environment-Variablen oder eine private `.env` im Bot-Ordner verwenden. Niemals Token und Secret Key in GitHub hinterlegen. Application-ID und Guild-ID müssen zur bestehenden Installation passen; viele Studio-Funktionen sind ausdrücklich an die Guild-ID 1576411358424203418 gebunden. Owner-ID und echte Zugangsdaten sind einzutragen. Bei einer anderen Guild muss der Quellcode gesondert geprüft werden.
5. Server Members Intent aktivieren. Bei `ENABLE_MESSAGE_CONTENT=true` auch Message Content Intent aktivieren. Presence Intent ist optional. Nur eine aktive Instanz pro Token betreiben. Der Bot braucht keinen öffentlich erreichbaren Port. Nicht den DBase-Community-Bot stoppen.

## Cloudflare Pages – getrennte Website
Die bestehende GitHub-Pages-Site bleibt auf `https://livery-lab.app`. Eine GitHub-Pages-Site desselben Repos kann nicht zusätzlich unabhängig auf einer zweiten Domain betrieben werden; daher ein neues Cloudflare-Pages-Projekt anlegen.
- GitHub-Repository: `akraniss05/Community-Bot-2`
- Production branch: `main`
- Root directory: `custom-bot`
- Framework: Vite (oder None)
- Build command: `npm ci && node scripts/build-panel.mjs`
- Build output directory: `dist`
- Environment: `NODE_VERSION=22`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`; nur den öffentlichen Publishable/anon-Key verwenden. Optional `SKIP_DEPENDENCY_INSTALL=true`, da `npm ci` im Build-Befehl enthalten ist.
- Build watch paths (optional): `custom-bot/**`.
- Custom domains: `hauptpanel.livery-lab.app` hinzufügen. Wenn die Domain nicht in Cloudflare verwaltet wird, den angezeigten CNAME zum tatsächlichen Pages-Projekt im DNS-Anbieter eintragen. Keine bestehenden A-/CNAME-Einträge für die Hauptdomain oder `public-api` ändern. HTTPS-Aktivierung abwarten.
- Das Panel verwendet Hash-Routen: `/` bzw. `/#/control` für Bestellungen und `/#/control/dashboard` für die Modulverwaltung. Die bestehende Owner/Admin-Zugangskontrolle bleibt erhalten.

## Supabase und Discord-Login
Bot und Website müssen mit demselben Custom-Bot-Supabase-Projekt verbunden sein (nicht mit der Neon/PostgreSQL-Datenbank des Community-Bots). Bestehendes Projekt weiterverwenden, wenn es diese Installation enthält. Vor Migrationen sichern; nur fehlende Migrationen aus `supabase/migrations/` in chronologischer Reihenfolge ausführen. Für eine Neuinstallation siehe INSTALLATION.md, insbesondere die `installation`-Tabelle und RLS. Keine Tabellen löschen oder Daten migrieren, ohne das Projekt zu prüfen.
- Supabase Auth > URL Configuration: `https://hauptpanel.livery-lab.app/` zu Redirect URLs hinzufügen. Site URL nur dann auf diese Adresse umstellen, wenn dieses Projekt ausschließlich dem Custom-Panel dient. Alte URL zunächst behalten, bis Login geprüft ist.
- Discord OAuth2 Redirect: die im Supabase-Projekt angezeigte Callback-URL (typischerweise `https://PROJECT.supabase.co/auth/v1/callback`). Die Website-Adresse gehört in Supabase Redirect URLs, nicht als Ersatz für den Discord-Callback.
- Discord Client Secret nur in Supabase Auth; Service-Role/Secret Key nur beim Bot-Host.

## Prüfungen nach Deployment
1. Bestehende Community-Website und API unverändert erreichbar.
2. Bot-Logs: `NovaLab verbunden`, richtige Bot-ID, keine 401- oder Installationsfehler.
3. Panel lädt, Discord OAuth funktioniert, Owner/Admin-Zugriff sowie Ablehnung unberechtigter Benutzer prüfen.
4. Aktueller Heartbeat, ein Testticket, ein Modulwechsel und Bestellung auf Testbasis prüfen. Beide Bots im selben Discord-Server dürfen keine überlappenden Automationen (Welcome, Verify, Tickets, Automod etc.) gleichzeitig verwalten. Vor Freigabe die Zuständigkeiten je Modul festlegen.

## Grenzen
Keine Zugangsdaten oder DNS-Einträge in diesem Paket. Die bestehende GitHub-Pages-/DBase-Konfiguration wird nicht geändert. Ein Push auf main kann aufgrund der bisherigen Auto-Deploy-Regeln dennoch einen Community-Rebuild auslösen; gegebenenfalls beim Hoster einen Pfadfilter setzen. Der Python-Code und die vorhandenen Web-Module stammen aus der gelieferten ZIP; das alte Branding in Teilen des Panels bleibt unverändert. Build und Live-Verbindungen konnten nicht ausgeführt werden, weil externe Abhängigkeiten und Zugangsdaten fehlen.
