# Sicherheit

## Umgesetzt
- **Authentifizierung:** Discord OAuth2 (`identify guilds`), `state` in signiertem Cookie. Sessions: zufälliges Token (32 Byte), in DB nur SHA-256, Cookie `httpOnly`, `SameSite=Lax`, `Secure` bei https, signiert.
- **Freigabe:** Neue Konten `PENDING`; Zugriff auf Server-Daten nur mit `APPROVED`. Gesperrte Nutzer verlieren sofort alle Sitzungen.
- **Autorisierung:** Bei jeder Anfrage serverseitig: `requireGuild` (Discord-Rechte live aus OAuth-Token, 60 s Cache) bzw. `requireGlobal`. Globale Rollen und Serverrollen getrennt. Owner-Rolle nur über ENV, Rollenvergabe nur an niedrigere Ränge.
- **CSRF:** HMAC-Token je Session im Header `x-csrf-token` für alle schreibenden Anfragen.
- **Eingaben:** zod-Validierung aller Bodies/Queries; Moduldaten strikt gegen Schema, unbekannte Felder werden entfernt; Discord-IDs per Regex.
- **SQL-Injection:** nur Prisma/parametrisierte Queries.
- **XSS:** React-Escaping, keine `dangerouslySetInnerHTML`; CSP-Header; Mass-Mentions in Nutzertexten neutralisiert.
- **SSRF:** externe URLs (Banner, Embed-Bilder, Beweise) nur https, keine privaten/lokalen Ziele (DNS-Prüfung).
- **Rate-Limit:** global 180/min, Login 20/min.
- **Header:** Helmet (API), X-Frame-Options/CSP/Referrer-Policy (Dashboard).
- **Secrets:** nur ENV; Discord-Tokens AES-256-GCM verschlüsselt; Backups verschlüsselt + Prüfsumme; Logger schwärzt Cookies/CSRF.
- **Kritische Aktionen:** Bestätigung (Ban, Purge, XP-Reset, Nutzer bannen, Bot entfernen, Restore, Import, Vorlagen). Audit-Log für alle Dashboard- und Owner-Aktionen.
- **Bot:** Rollenhierarchie-Prüfung, nur verwaltbare Rollen, Custom Commands führen keinen Code aus, minimale Intents (kein Presence).

## Betreiber-Pflichten
- `SESSION_SECRET` ≥ 32 Zeichen, `ENCRYPTION_KEY` genau 32 Byte, nie committen.
- HTTPS über Reverse Proxy (docker/Caddyfile.example).
- Bot-Rolle nur mit benötigten Rechten (Liste im Setup-Assistenten).
- Sicherheitslücken bitte vertraulich an den Betreiber melden.
