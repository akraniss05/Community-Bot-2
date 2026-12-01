# Community-Bot-2 – Einrichtung in Reihenfolge

Das Dashboard ist Claudes Next.js-Original, keine statische Ersatzseite. GitHub speichert den Code. GitHub Pages führt weder den Next.js-Server noch Fastify aus. `livery-lab.app` bleibt bis zum erfolgreichen Wechsel auf dem bisherigen Pages-Projekt. Die folgenden Schritte benötigen einen geeigneten Docker-Host für Website und API und später einen für den Bot. Es wird kein kostenpflichtiger Dienst automatisch gebucht.

## 1. GitHub
Lade `claude-project.zip` unverändert in das Wurzelverzeichnis von `akraniss05/Community-Bot-2` (main) hoch. Der Import-Workflow prüft den SHA-256, entpackt die Dateien, verweigert Überschreiben bereits vorhandener Projektdateien und committet das Original. Anschließend die CI unter Actions bei Bedarf manuell ausführen. Die Datei enthält ausschließlich Quellcode und öffentliche Assets; echte Zugangsdaten gehören ausschließlich in Host-Secrets. Nicht noch einmal dasselbe Archiv hochladen.

## 2. Discord-Anwendung
Im Developer Portal eine Anwendung mit Bot erstellen. Application ID, Client Secret, Bot Token und die eigene Discord-Benutzer-ID als Owner bereithalten. Bot-Token und Client Secret nicht in GitHub oder Chat eintragen. Im OAuth2-Bereich als Redirect `https://livery-lab.app/api/auth/callback` registrieren. Für einen Test-Host zusätzlich dessen genaue HTTPS-Callback-URL registrieren. Server Members und Message Content Intents passend zu den aktivierten Modulen einschalten.

## 3. Gemeinsame Datenbank und Redis
Eine PostgreSQL-Datenbank und einen Redis-Dienst bereitstellen, die der Web-Host und später der Bot-Host über ein privates Netz oder authentifizierte, TLS-geschützte Verbindungen erreichen. Keine ungeschützten Datenbank-/Redis-Ports ins Internet stellen. Bei externen Diensten die vollständigen Verbindungs-URLs verwenden (Postgres mit SSL entsprechend Anbieter, Redis `rediss://` falls unterstützt). Beide Prozesse müssen dieselben Daten verwenden, sonst kommen Einstellungen und Panel-Aktionen nicht beim Bot an.

## 4. Website zuerst starten
Repository auf dem Web-Host als Docker-Compose-Projekt verbinden. `docker-compose.web.yml` verwenden, nicht das vollständige Compose-Setup. `.env.example` als Vorlage für lokale `.env` bzw. geschützte Host-Umgebungsvariablen nutzen: DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, DISCORD_BOT_TOKEN, OWNER_DISCORD_IDS, PUBLIC_URL (zunächst Test-HTTPS-Adresse), SESSION_SECRET (mindestens 32 Zeichen), ENCRYPTION_KEY (32 zufällige Bytes, base64 oder hex), DATABASE_URL und REDIS_URL. Zufallswerte lokal mit `openssl rand -base64 48` und `openssl rand -base64 32` erzeugen. Das API-Modul benötigt den Bot-Token bereits vor dem Start des Bot-Prozesses für Discord-API-Abfragen. `docker compose -f docker-compose.web.yml up -d --build` startet Migration, API und Dashboard. Reverse Proxy mit TLS vor Port 3000 setzen; API bleibt intern. Der Loopback-Port ist absichtlich nicht öffentlich gebunden. Bei einem Container-Reverse-Proxy das Dashboard im gemeinsamen Netz über Port 3000 erreichen. Kein Passwort oder Token im Frontend.

## 5. Website prüfen und Domain wechseln
Auf der Test-Adresse Startseite, `/status`, `/login`, Owner-Login und Freigabe eines zweiten Kontos prüfen. Ohne laufenden Bot sind Live-Aktionen und serverbezogene Daten eingeschränkt. Erst nach erfolgreichem Test die Custom Domain im alten Pages-Projekt entfernen und DNS nach den Angaben des neuen Web-Hosts ändern. `PUBLIC_URL=https://livery-lab.app` setzen, API neu starten und das HTTPS-Zertifikat prüfen. `.app` benötigt gültiges HTTPS. Vorhandene Mail-DNS-Einträge nicht verändern.

## 6. Bot später separat starten
Auf dem Bot-Host dieses Repository verbinden (oder entpackten Projektquellcode hochladen), dieselben DATABASE_URL/REDIS_URL, DISCORD_CLIENT_ID, DISCORD_BOT_TOKEN und PUBLIC_URL setzen. Mit `docker compose -f docker-compose.bot.yml up -d --build` starten. Ohne Docker: Node 22 + pnpm gemäß package.json, `pnpm install --frozen-lockfile`, `pnpm db:generate`, `pnpm --filter @liverylab/bot build`, `pnpm --filter @liverylab/bot start` (Umgebungsvariablen am Host hinterlegen). Migrationen wurden bereits durch den Web-Host angewandt. Keine zweite Bot-Instanz mit demselben Token parallel starten.

## 7. End-to-End-Abnahme
Bot in einen eigenen Testserver einladen. Owner-Anmeldung, Freigaben, Serverrechte, Modul speichern, Panel veröffentlichen, Verify, TempVoice, Tickets und Moderationslogs testen. Erst danach Produktionsserver verbinden. Offene Module stehen in FEATURES.md; weder der ursprüngliche Live-Discord-Test noch der neue Hostbetrieb sind durch dieses Paket verifiziert.
