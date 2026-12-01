# Funktionsstatus

Legende: ✅ implementiert + automatisiert getestet · 🟢 implementiert (Code fertig, Live-Discord-Test ausstehend) · 🟡 teilweise · ⬜ offen

## Plattform
| Bereich | Status | Hinweis |
|---|---|---|
| Discord OAuth2 Login, State-Prüfung | ✅ | Tokens AES-256-GCM verschlüsselt |
| Freigabeprozess Pending/Approved/Rejected/Suspended/Banned | ✅ | Owner per `OWNER_DISCORD_IDS` automatisch frei |
| Globale Rollen + Schutz vor Rechteeskalation | ✅ | Owner nur per ENV |
| Serverrechte serverseitig (Owner/Admin/Manage Guild + Rollen-Zuordnung) | ✅ | Manager/Moderator/Analytics über Modul „Allgemein“ |
| CSRF, Rate-Limit, Security-Header, SSRF-Prüfung | ✅ | |
| Sitzungen ansehen/widerrufen | ✅ | |
| Mehrserverfähigkeit, Trennung per Guild-ID | ✅ | Test „serverübergreifender Zugriff“ |
| Modul-Konfiguration: Validierung, Versionen, Konflikterkennung, Historie, Wiederherstellen, Reset | ✅ | |
| Import/Export, Vorlagen mit Vorschau | ✅ | 8 Server-Profile |
| Owner-Dashboard: Übersicht, Benutzer, Server, System (Wartung, Ankündigung, Feature-Flags, Changelog), Audit | ✅ | |
| Verschlüsselte Konfig-Backups, Integritätsprüfung, Wiederherstellung einzelner Module | ✅ | DB-Dumps: docs/BACKUP.md |
| Mehrsprachigkeit DE/EN | 🟡 | Bot-Texte DE/EN, Moduldefinitionen DE/EN; Dashboard-Oberfläche derzeit nur Deutsch |
| Statusseite, Doku, FAQ, Datenschutz/AGB-Vorlagen | ✅ | |
| Öffentliche Rangliste | ✅ | zeigt Nutzer-IDs (keine Namen, Datenminimierung) |

## Bot-Module
| Modul | Status | Hinweis |
|---|---|---|
| Moderation (/ban /unban /kick /timeout /untimeout /warn /unwarn /warnings /purge /slowmode /lock /unlock /nickname /role /softban /modhistory /case /note /report /userinfo /serverinfo) | 🟢 | Fälle, Eskalation, DM, Bestätigung, Temp-Bans, Beweise; Kernlogik ✅ getestet |
| Einsprüche | 🟢 | DM-Button → Modal → Team-Kanal |
| AutoMod (14 Erkennungen, Regel-Editor, Testmodus) | ✅ Engine / 🟢 Discord | |
| Anti-Raid | ✅ Engine / 🟢 Discord | Quarantäne, Kick, Slowmode, Auto-Ende |
| Anti-Nuke | ✅ Engine / 🟢 Discord | Audit-Log-Zuordnung, Vertrauensliste, Rollenentzug/Ban |
| Honeypot | 🟢 | Kanäle + Button-Panel, Testmodus, Freigabe |
| Verifizierung (Button, Mathe, Regeln, Frage, manuell, Mindestalter, Wartezeit) | 🟢 | |
| Welcome/Leave/Boost/Meilensteine + Live-Vorschau | 🟢 | |
| Autorollen (verzögert) | 🟢 | |
| Rollenmenüs (Buttons/Select, exklusiv, max, Voraussetzung) | 🟢 | |
| Logging (32 Ereignisse einzeln, Kanäle, Filter, Aufbewahrung, Suche) | ✅ Filter / 🟢 Events | |
| TempVoice (Panel, Sperren, Verstecken, Limit, Umbenennen, Einladen, Blockieren, Übertragen, Übernehmen, Neustart-sicher) | 🟢 | |
| Tickets (Panels, Kategorien, Formulare, Kanal/Thread, Claim, Transfer, Priorität, Notizen, Transcripts, Bewertung, Auto-Close, Wiedereröffnen, Blacklist) | 🟢 | |
| Level & XP (Nachricht/Voice, Multiplikatoren, Cooldown, Anti-Farming, Level-Rollen, Wochen/Monat) | 🟢 | Rank-Card als Embed (kein Bild) |
| Giveaways (Bedingungen, Bonus-Lose, Pause, Reroll, nachvollziehbare Ziehung) | ✅ Ziehung / 🟢 Discord | |
| Vorschläge (Votes, Threads, Status, DM) | 🟢 | |
| Bewerbungen (mehrstufige Modals, Status, Rollen, Cooldown) | 🟢 | Formular-Builder als Listen-Editor, kein Drag-and-drop |
| Teamlisten (auto-aktualisiert) | 🟢 | |
| Starboard, Counting, AFK, Auto-Antworten, Geburtstage | 🟢 | |
| Custom Commands (Slash, Rollen, Kanäle, Cooldown, zufällige Antworten, Link-Button) | 🟢 | kein Code-Ausführen |
| Geplante Nachrichten, Statistik-Kanäle | 🟢 | |
| Embed-Builder (Vorschau, Felder, Buttons, Undo, Vorlagen, Import/Export, Limits) | ✅ UI / 🟢 Senden | Vorlagen lokal im Browser; Bearbeiten bereits gesendeter Panels offen |
| Analytics (Tage, Heatmap, Diagramme) | ✅ | Live-Online-Zahlen nicht (Presence-Intent bewusst aus) |
| Community Calls | ⬜ | |
| Automatisierungs-Builder (Wenn-Dann) | ⬜ | |
| Invite-Tracking | ⬜ | |
| Twitch/YouTube | ⬜ | |
| Community-Währung, Abzeichen, Partnerschaften, Erinnerungen, Events | ⬜ | |
| Setup-Assistent: fehlende Rollen/Kanäle automatisch anlegen | ⬜ | Prüfung + Anzeige fehlender Rechte ✅ |
| Sharding | 🟡 | Code shard-sicher (Aktionen filtern nach Guild-Cache), ShardingManager-Start nicht eingebaut |
