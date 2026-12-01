# Bekannte Fehler / Einschränkungen

- Keine reproduzierbaren offenen Fehler aus Tests.
- Einschränkung: Discord erlaubt Kanal-Umbenennung nur 2x/10 Min – Statistik-Kanäle aktualisieren alle 10 Min.
- Einschränkung: Gelöschte Nachrichten außerhalb des Caches liefern keinen Inhalt („nicht im Cache“).
- Einschränkung: Anti-Nuke reagiert nur, wenn das Audit-Log den Verursacher eindeutig nennt (max. 10 s alt) und die Rollenhierarchie es erlaubt.
- Einschränkung: `API_INTERNAL_URL` wird beim Dashboard-Build fest eingebaut (Next-Rewrites) – bei Änderung neu bauen.
