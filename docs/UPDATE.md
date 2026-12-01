# Update

```bash
git pull
docker compose build
docker compose up -d     # migrate-Service spielt neue Migrationen automatisch ein
```
Vorher Backup (docs/BACKUP.md). Rollback: vorheriges Image/Commit starten; Migrationen sind vorwärtsgerichtet – vor Updates DB-Dump anlegen.
