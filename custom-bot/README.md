# NovaLab Business

Single-Guild-Business-System für NovaLab Studios: Python-Discord-Bot, privates React-Control-Dashboard und öffentliche Business-Website mit Supabase als gemeinsamer Daten- und Berechtigungsschicht.

**Entwicklungsstand 0.2: integriertes NovaLab-Neon-Frontend und erweiterte Bot-Systeme; automatisierte Prüfungen bestanden, Live-Inbetriebnahme und einige Spezialfunktionen offen.** Implementierte Abläufe und verbleibende Lücken stehen in [SETUP_PROGRESS.md](SETUP_PROGRESS.md) und [NEXT_STEPS.md](NEXT_STEPS.md). Es sind keine echten Zugangsdaten enthalten. Ohne Einrichtung werden weder Discord-Aktionen noch ein Dashboard-Zugriff vorgetäuscht.

```sh
npm ci
cp .env.example .env.local
# Nur VITE_* in .env.local ausfüllen
npm run dev
```

Privates Owner-/Admin-Portal: `/` oder `/#/control` (Discord-Bestellungen). Bot-Verwaltung: `/#/control/dashboard`. Server Setup Studio (nur Owner): `/#/control/setup`. Kein öffentlicher Store in diesem Frontend.

Neue Zahlungsanforderungen ausschließlich per Gift Card; Owner bestätigt nach externer Prüfung. Keine PINs/Codes in Discord oder Supabase. Historische Zahlungsarten bleiben unverändert. Siehe [ADMIN_ORDERS_RELEASE.md](ADMIN_ORDERS_RELEASE.md).

```sh
python -m venv .venv
. .venv/bin/activate
pip install -r bot/requirements.txt
# Bot-Umgebung sicher beim Hoster hinterlegen
python bot/main.py
```

## Enthalten

- Discord OAuth über Supabase mit serverseitiger Owner-/Teamprüfung und konsequenter RLS.
- Aktionswarteschlange mit Rate-Limit, atomarer Übernahme und erneuter Berechtigungsprüfung im Bot.
- Private Tickets, Übernahme/Freigabe, Schließen/Wiederöffnen, private HTML-Transkripte.
- Mehrseitige Textbewerbungen mit persistentem Zwischenstand, auch mit mehr als fünf Fragen.
- Visuelles Message Studio: Drag-and-drop für Embeds, Vorschau, Inspector-Tabs, Felder, Farben, Bilder, Buttons, Variablen, Undo/Redo und JSON-Import/-Export.
- Ankündigungen und Panels senden/aktualisieren; Umfragen mit Auswahlmenü, Rollen-/Zeitprüfung und Ergebnissen.
- CRM-Datensätze und Auftrags-Kanban. Kundenbewertungen nach Abschluss mit Einwilligung und Freigabe.
- Welcome/Goodbye, Selfrole-Buttons, konfigurierbare Filter und manuelle Moderationsaktionen.
- CMS-Entwürfe, ausdrückliche Website-Veröffentlichung mit Rechtstext-Sperre und serverseitigem Portfolio-Einwilligungsfilter.
- Eigene austauschbare NovaLab-SVG-Grafik; keine erfundenen Referenzen, Bewertungen oder Kennzahlen.

## Repository-Struktur

| Pfad | Zweck |
| --- | --- |
| `src/` | Produktives React-Frontend mit Dashboard, Editor und Website |
| `bot/` | Python-Bot, REST-Anbindung und Tests |
| `supabase/migrations/` | Datenbank, RPCs, RLS, Audit, Storage-Policies |
| `.github/workflows/` | Checks und optionales GitHub-Pages-Deployment |
| `docs/` | Vorhandene ältere Design-Vorschau; keine produktive App |
| `public/nova-grid.svg` | Originalgrafik, austauschbar |

Die frühere Vorschau und DESIGN_HANDOFF.md bleiben als Referenz erhalten. **Nicht `docs/` als fertiges Dashboard veröffentlichen:** dort liegen weiterhin historische Beispieldaten.

Installation: [INSTALLATION.md](INSTALLATION.md) · Architektur: [ARCHITECTURE.md](ARCHITECTURE.md) · Prüfungen: [TEST_REPORT.md](TEST_REPORT.md) · Sicherheit: [SECURITY.md](SECURITY.md).

## Hosting mit Dokploy

Der Discord-Bot kann direkt über das GitHub-Repository als einzelner Docker-Compose-Service mit Autodeploy betrieben werden. Siehe [Dokploy-Einrichtung](DOKPLOY.md). Website und Supabase bleiben separat. Den alten Bot vor dem Wechsel stoppen.
