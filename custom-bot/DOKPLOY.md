# NovaLab Bot auf Dokploy

Der Discord-Bot wird als **ein** Docker-Compose-Service aus GitHub gebaut. Die öffentliche Website (GitHub Pages), das Control-Dashboard und die bestehende Supabase-Installation bleiben unverändert.

## 1. Service erstellen

1. In Dokploy unter Git den GitHub-Account verbinden und der Dokploy-App Zugriff auf `akraniss05/NovaLab-Studis-Own-Bot` geben.
2. Projekt/Production → Create Service → Docker Compose. Compose-Typ **Docker Compose**, nicht Docker Stack.
3. Provider GitHub, Repository `NovaLab-Studis-Own-Bot`, Branch `main`, Compose Path `./docker-compose.yml`, Trigger Type **On Push**.
4. Save. Autodeploy einschalten. Mit der GitHub-App ist kein zusätzlicher eigener Webhook nötig. Bei manueller Git-Integration die von Dokploy erzeugte Webhook-URL und ggf. Secret nach Dokploy-Anleitung hinterlegen.
5. Optional bei Watch Paths nur `bot/**`, `main.py`, `Dockerfile`, `docker-compose.yml` hinterlegen, damit reine Website-Änderungen den Bot nicht neu starten. Ohne Filter wird bei jedem Push auf main deployt.

## 2. Environment

Im Dokploy-Environment-Editor die Werte aus dem bisherigen Bot-Host übernehmen, nicht in GitHub einchecken. Insbesondere Token und Supabase-Secret niemals in Logs, Screenshots oder den Browser-Build kopieren.

```dotenv
DISCORD_TOKEN=HIER_BOT_TOKEN
DISCORD_APPLICATION_ID=1576424112480321596
DISCORD_GUILD_ID=1576411358424203418
DISCORD_OWNER_ID=HIER_BISHERIGE_OWNER_ID
SUPABASE_URL=HIER_BISHERIGE_SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY=HIER_BISHERIGER_SERVER_SECRET
ENABLE_PRESENCES=false
ENABLE_MESSAGE_CONTENT=true
POLL_SECONDS=20
```

Die Platzhalter durch die tatsächlichen bisherigen Werte ersetzen. Der Bot gleicht beim Start Application-ID, Guild-ID und Owner-ID mit seiner Installation ab. Supabase-Secret: moderner `sb_secret_`-Key oder Legacy-Service-Role-JWT; kein Publishable Key.

Im Discord Developer Portal muss **Server Members Intent** aktiviert sein. Für inhaltsbasierte Filter/Spam-Erkennung auch **Message Content Intent** aktivieren und `ENABLE_MESSAGE_CONTENT=true` setzen. `ENABLE_PRESENCES` nur aktivieren, wenn die Funktion tatsächlich benötigt und im Portal erlaubt ist. Der Compose-Standard für optionale Intents entspricht dem bestehenden Bot-Code (false).

## 3. Wechsel und erster Start

- **Alten Bot bei Bot-Hosting.net stoppen und dessen Autostart deaktivieren, bevor der neue Bot gestartet wird.** Nur eine aktive Instanz mit diesem Token betreiben. Nicht mehrere Replikate, Staging-Container oder isolierte Parallel-Deployments mit demselben Token starten.
- In Dokploy Environment speichern, dann Deploy starten. Keine Domain, Portweiterleitung oder Traefik-Labels nötig.
- In den Logs auf `NovaLab verbunden | Ticket-System V9.7 | Bot-ID ...` achten und im Dashboard prüfen, ob der Supabase-Heartbeat aktuell ist.
- Verify, ein Supportticket und eine Bestellfunktion mit einem Testaccount prüfen. Die bestehende Datenbank und Discord-Nachrichten werden nicht durch Docker zurückgesetzt. Es werden keine SQL-Migrationen automatisch ausgeführt.
- Bei Fehlern: Deployment stoppen, Logs kontrollieren, Environment und Intents prüfen. Bei einem Wechsel zurück zuerst den Dokploy-Container stoppen.

## 4. Automatische Updates

GitHub push/merge nach main → Dokploy holt den neuen Code → Compose baut das Image → der einzelne Bot-Container wird bei Änderungen ersetzt. Python-Abhängigkeiten werden bei unveränderter requirements.txt aus dem Build-Cache wiederverwendet. `restart: unless-stopped` startet den Container nach Prozessabstürzen erneut; SIGINT ermöglicht den vorhandenen geordneten Bot-Shutdown. Docker-Logs werden auf drei Dateien zu jeweils 10 MB begrenzt. Keine hart codierten CPU/RAM-Limits, bis reale Monitoring-Werte vorliegen.

Autodeploy auf Push bedeutet, dass es nicht auf den Abschluss von GitHub Actions wartet. Für streng kontrollierte Releases stattdessen einen geschützten Hauptbranch mit erfolgreichen Checks vor Merge verwenden oder einen separaten CI-gesteuerten Deployment-Prozess einrichten. Keine Zero-Downtime-Parallelstarts für diesen Single-Instance-Bot.

## 5. Lokale Prüfung

```sh
# Echte Werte nur in einer lokalen .env (gitignored) oder Shell-Umgebung.
docker compose config --quiet
docker compose build
docker compose up -d
docker compose logs -f bot
docker compose stop
```

GitHub Actions prüft zusätzlich die Compose-Konfiguration, den Docker-Build und den Python-Import im Container ohne echte Zugangsdaten. Das ersetzt nicht den Live-Test mit Discord und Supabase.

Offizielle Dokumentation: https://docs.dokploy.com/docs/core/docker-compose · https://docs.dokploy.com/docs/core/github · https://docs.dokploy.com/docs/core/auto-deploy
