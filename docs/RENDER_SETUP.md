# Community-Bot-2 – Render, Discord und livery-lab.app

## 1. Projekt
Das Original von Claude ist auf main importiert. Die GitHub Actions prüfen Typen, Module, Datenbankmigrationen, Docker-Images und den Start des Webservice. Es ist kein statischer GitHub-Pages-Ersatz. Der Discord-Bot-Prozess bleibt separat.

## 2. Voraussetzungen
- Discord-Anwendung mit Bot: https://discord.com/developers/applications
- PostgreSQL mit TLS und Redis mit TLS und Passwort, erreichbar vom späteren Bot-Host. Keine offenen ungeschützten Datenbankports. Externe Dienste sind nicht automatisch gebucht.
- Discord-Benutzer-ID des Betreibers (Entwicklermodus → Benutzer-ID kopieren).
- Discord-Client-ID, Client-Secret und Bot-Token derselben Anwendung.

## 3. Render
[Deploy to Render](https://render.com/deploy?repo=https://github.com/akraniss05/Community-Bot-2)
Den Plan prüfen und freigeben. Der Blueprint erstellt einen Webservice im Free-Tarif, Region Frankfurt. Er erstellt keine Datenbank oder Redis-Instanz; die folgenden URLs sind zuvor beim gewünschten Anbieter zu erzeugen. Für private Daten einen geeigneten Anbieter mit passenden Sicherheits-/Datenschutzeinstellungen wählen.

| Environment-Key | Wert |
|---|---|
| DISCORD_CLIENT_ID | Application ID |
| DISCORD_CLIENT_SECRET | OAuth2 Client Secret |
| DISCORD_BOT_TOKEN | Bot Token |
| OWNER_DISCORD_IDS | Eigene Discord-Benutzer-ID |
| DATABASE_URL | PostgreSQL Connection String (SSL nach Anbieter) |
| REDIS_URL | Authentifizierte Redis-TLS-URL (rediss://...) |
| SESSION_SECRET | Wird automatisch generiert |
| ENCRYPTION_KEY | Wird automatisch generiert; sicher sichern, niemals unüberlegt wechseln |
| PUBLIC_URL | Zunächst automatisch die Render-HTTPS-Adresse, nach Domainwechsel explizit https://livery-lab.app |

Secrets ausschließlich bei Render unter Environment eingeben. Keine Werte ins öffentliche Repository schreiben. Render führt die Migrationen beim Start aus. Der API-Port 4000 bleibt lokal; Next.js übernimmt /api. Der Free-Tarif schläft bei Inaktivität ein und besitzt keinen dauerhaften Dateispeicher. Backup-Dateien im temporären Verzeichnis herunterladen und sicher extern speichern; für dauerhafte Backups produktiven Speicher einrichten.

## 4. Discord-Login
Im Developer Portal unter OAuth2 → Redirects die exakte URL des Render-Webservices plus /api/auth/callback hinterlegen (mit https). Zusätzlich https://livery-lab.app/api/auth/callback eintragen. Im Bot-Bereich die für die eingesetzten Module notwendigen Intents freigeben (Server Members, Message Content; Presence nur falls tatsächlich benötigt).
Nach erfolgreichem Start auf der Render-Adresse /, /status, /login und /admin prüfen. Der konfigurierte Owner wird beim ersten Login automatisch freigegeben. Andere Nutzer erhalten zunächst Pending. Die erste Discord-Zustimmung ist ausdrücklich erlaubt. Ohne laufenden Bot bleiben Discord-Aktionen eingeschränkt.

## 5. Domain umstellen
1. Erst neue Render-Adresse testen.
2. Render → Webservice → Settings → Custom Domains → Add Custom Domain: livery-lab.app.
3. Im DNS-Verwaltungsbereich die alten GitHub-Pages-A/AAAA-Einträge für die Website entfernen und die von Render angezeigten Werte eintragen. Standard bei DNS ohne ALIAS/ANAME: A @ → 216.24.57.1; CNAME www → die tatsächlich angezeigte onrender.com-Adresse. Andere Einträge (MX, Mail-TXT) nicht verändern.
4. Bei Render Domain verifizieren und TLS prüfen.
5. Alte Pages-Veröffentlichung in https://github.com/akraniss05/NovaLab-Community-bot/settings/pages über Unpublish site abschalten und die Custom Domain dort entfernen. Alte DNS-Einträge müssen bereits entfernt sein, um Domainübernahmen zu vermeiden. Der alte main-Quellcode wurde gelöscht; die Pages-Einstellung ist davon unabhängig.
6. Render → Environment → PUBLIC_URL=https://livery-lab.app setzen, neu deployen. Discord-Login und HTTPS auf der neuen Domain testen.

## 6. Bot-Host später
Die Datei liverylab-bot-host-source aus einem erfolgreichen GitHub-Actions-Lauf herunterladen und entpacken. Auf dem Host die gleichen DATABASE_URL, REDIS_URL, DISCORD_CLIENT_ID, DISCORD_BOT_TOKEN und PUBLIC_URL sicher als Umgebungsvariablen setzen. Docker: docker compose -f docker-compose.bot.yml up -d --build. Alternativ Node 22 + pnpm: pnpm install --frozen-lockfile, pnpm db:generate, pnpm --filter @liverylab/bot build, pnpm --filter @liverylab/bot start.
Keinen zweiten Bot-Prozess mit demselben Token parallel starten.

## 7. Abnahme
Login, Freigabe, Rechte, Speichern, Logs, TempVoice, Tickets und Panel-Veröffentlichung zunächst auf einem eigenen Testserver prüfen. FEATURES.md nennt fehlende und teilweise implementierte Module. Automatisierte Tests sind keine Live-Discord-Abnahme.