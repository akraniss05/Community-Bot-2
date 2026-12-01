# Backups

## Bot-Konfiguration (eingebaut)
- Admin-Bereich → Backups: verschlüsselt (AES-256-GCM mit `ENCRYPTION_KEY`), SHA-256-Prüfsumme, Integritätsprüfung, Vorschau, Wiederherstellung ganzer Server oder einzelner Module.
- Server-Admins: Import/Export als JSON pro Server.
- Ablage: Volume `backups` (`BACKUP_DIR`). **Ohne `ENCRYPTION_KEY` sind Backups nicht lesbar – Schlüssel sicher aufbewahren.**

## Datenbank
```bash
docker compose exec postgres pg_dump -U liverylab liverylab | gzip > db-$(date +%F).sql.gz
gunzip -c db-DATUM.sql.gz | docker compose exec -T postgres psql -U liverylab liverylab
```
Automatisch z. B. per Cron täglich.

## Was technisch wiederherstellbar ist
| Wiederherstellbar | Nicht wiederherstellbar |
|---|---|
| Alle Moduleinstellungen | Discord-Nachrichten, gelöschte Kanäle/Rollen |
| Moderationsfälle, Tickets inkl. Transcript, XP, Giveaways (DB-Dump) | Rollenzuweisungen der Mitglieder auf Discord |
| Dashboard-Nutzer und Freigaben (DB-Dump) | Discord-Servereinstellungen, Emojis, Webhooks |
