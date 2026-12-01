# GitHub Pages + eigener Bot-Host

## Architektur
- https://livery-lab.app – öffentliche Originalwebsite von Claude, automatisch per GitHub Actions auf GitHub Pages veröffentlicht.
- https://dashboard.livery-lab.app – Claudes vollständiges dynamisches Dashboard, Discord OAuth2 und Fastify-API auf deinem Bot-Host.
- Bot, PostgreSQL und Redis: eigener Host bzw. abgesicherte Dienste. Die Anwendung benötigt Node.js 22 oder Docker. Der Host muss dauerhaft einen HTTPS-Webdienst auf Port 3000 (hinter einem Reverse Proxy) ermöglichen; ein reiner Discord-Prozess ohne Web-Port genügt nicht.

Das GitHub-Pages-Build verändert nur eine temporäre Kopie. Originaldesign, Assets, CSS, Bot und Dashboard bleiben im Repository. Die öffentlichen Seiten enthalten echte Links zum Dashboard-Host. Keine API-Secrets werden in den Pages-Build übernommen.

## 1. Alte Domain freigeben
https://github.com/akraniss05/NovaLab-Community-bot/settings/pages
Unpublish site und Custom Domain entfernen. Das alte Repository ist bereits leer. Die Domain anschließend unmittelbar beim neuen Repository hinterlegen.

## 2. GitHub Pages aktivieren
https://github.com/akraniss05/Community-Bot-2/settings/pages
Source: GitHub Actions; Custom domain: livery-lab.app. Enforce HTTPS aktivieren, sobald das Zertifikat bereit ist.
https://github.com/akraniss05/Community-Bot-2/actions/workflows/pages.yml
Run workflow, Branch main. Der Workflow baut Claudes öffentliche Originalseiten.

## 3. DNS
Die Root-Domain verbleibt bei GitHub Pages: A @ auf 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153. CNAME www auf akraniss05.github.io.
Zusätzlich für dashboard einen A- oder CNAME-Eintrag nach den konkreten Angaben des Bot-Hosters erstellen. Keine Platzhalter als echte DNS-Werte verwenden.
Wenn zwischenzeitlich Render-DNS-Einträge gesetzt wurden, durch GitHub-Pages-Einträge ersetzen. Mail-Einträge unverändert lassen.

## 4. Bot-Host
Repo https://github.com/akraniss05/Community-Bot-2 verbinden bzw. den Quellcode herunterladen. Auf einem Docker-fähigen Host .env anhand .env.example anlegen und PUBLIC_URL=https://dashboard.livery-lab.app setzen. Die Discord-Anwendungsdaten, OWNER_DISCORD_IDS, SESSION_SECRET, ENCRYPTION_KEY, POSTGRES_PASSWORD, DATABASE_URL und REDIS_URL als Secrets setzen.
Für den vollständigen Stack: docker compose up -d --build
Oder Web + API und Bot separat über docker-compose.web.yml und docker-compose.bot.yml mit gemeinsamer externer PostgreSQL- und Redis-Verbindung starten.
Am Host HTTPS für dashboard.livery-lab.app auf den Dashboard-Port 3000 konfigurieren. Die API bleibt intern. Alternativ einen Node-fähigen Webservice mit bash scripts/render-build.sh und bash scripts/render-start.sh starten (unabhängig von Render; PUBLIC_URL explizit setzen); den Bot als separaten Prozess mit pnpm --filter @liverylab/bot start betreiben, nachdem pnpm db:generate und pnpm --filter @liverylab/bot build ausgeführt wurden.
In Discord Developer Portal → OAuth2 → Redirects exakt https://dashboard.livery-lab.app/api/auth/callback hinterlegen.

## 5. Prüfen
Root-Website, Login, Kontofreigabe, Serverauswahl und Panel-Aktionen auf einem eigenen Testserver prüfen. Ohne aktiven Host ist nur die öffentliche Website erreichbar. Keine echten Zugangsdaten ins öffentliche GitHub-Repository schreiben.


## DBase: minimale Umgebungsvariablen und Ticket-Freigabe
Der Root-`Dockerfile` startet Bot, API und Dashboard. In DBase unter Quelle & Build: Dockerfile, Pfad Dockerfile, Kontext ., Start-Befehl/Stage leer. In Variablen (nur dort, nie im öffentlichen Repository) eintragen:
```dotenv
PUBLIC_URL=https://dashboard.livery-lab.app
DISCORD_CLIENT_ID=
DISCORD_CLIENT_SECRET=
DISCORD_BOT_TOKEN=
OWNER_DISCORD_IDS=
SUPPORT_GUILD_ID=
SESSION_SECRET=
ENCRYPTION_KEY=
DATABASE_URL=
REDIS_URL=
```
Die Docker-Standardwerte sind NODE_ENV=production, PORT=3000, START_BOT=true. Die beiden Schlüssel einmalig privat erzeugen (openssl rand -hex 32); nicht bei jedem Deployment wechseln. Externe PostgreSQL- und Redis-Dienste müssen erreichbar sein. HTTPS-Proxy für dashboard.livery-lab.app auf Port 3000 konfigurieren. Der Bot braucht die notwendigen Discord-Intents.

Der Owner meldet sich zuerst an und richtet in seinem offiziellen LiveryLab-Server das integrierte Ticketmodul ein. Die Kategorie muss exakt **Dashboard-Freigabe** heißen. Den offiziellen Server über SUPPORT_GUILD_ID (Server-ID, nicht Benutzer-ID) festlegen. Nutzer melden sich an, erhalten PENDING und öffnen über https://discord.gg/mqRSEbb4zA ein Freigabeticket. Die Teamleitung kopiert den Kanallink des offenen Tickets, sucht den Nutzer im globalen Admin-Dashboard und fügt den Link bei Freigeben ein. Die API verifiziert Server-ID, Ticketinhaber, Kategorie und offenen Status in der Bot-Datenbank. Ein Ticket eines anderen Bots wird nicht erkannt. Der Ticketkanal wird im Audit-Log dokumentiert. Nur die in OWNER_DISCORD_IDS konfigurierten Betreiber werden beim Login ohne Ticket freigeschaltet. Bestehende freigeschaltete Nutzer behalten ihren Zugang.
