# Gespeicherte Daten (Transparenz)

| Daten | Zweck | Löschung |
|---|---|---|
| Discord-ID, Name, Avatar, OAuth-Tokens (verschlüsselt) der Dashboard-Nutzer | Login, Rechteprüfung | auf Anfrage / Kontolöschung |
| Moderationsfälle, Notizen, Einsprüche | Moderation | auf Anfrage, mit Server-Daten |
| Tickets inkl. Transcript | Support | mit Server-Daten |
| XP, Nachrichten-/Voice-Zähler | Level | `/xp reset` |
| Log-Zusammenfassungen | Logs im Dashboard | automatisch nach `retentionDays` |
| Tagesstatistiken (aggregiert) | Analytics | mit Server-Daten |
| Geburtstag (Tag/Monat, kein Jahr) | Glückwünsche | auf Anfrage |
| Sicherheitsereignisse, Quarantäne | Schutz | mit Server-Daten |

Nicht gespeichert: Sprachaufnahmen, private DMs, Presence/Online-Status, IP-Adressen außer Login-Zugriffsprotokoll.
