# Sicherheitsmodell und bekannte Grenzen

- Kein Token/Service-Key im Frontend oder Repository. Vite exportiert nur explizite VITE-Variablen.
- Kein Zugang durch beliebigen Discord-Login. Rollen stammen aus serververwalteter Identität und Team-Allowlist.
- RLS auf allen öffentlichen Tabellen, begrenzte Grants und private Storage-Policies.
- Security-Definer-RPCs haben festgelegten search_path und beschränkte EXECUTE-Grants; Worker-Funktionen nur Service-Role.
- Queue begrenzt Aktionen und prüft Rollen vor Einreihen und erneut vor Ausführung. IDs und Ziel-Guild werden im Bot geprüft.
- Geschützte Moderationsrollen und Owner werden nicht automatisch moderiert. Kein Massenbann.
- Nachrichten verwenden grundsätzlich AllowedMentions.none. Massen-Erwähnungen verlangen einen bestätigten API-Auftrag, bleiben in dieser Version aber auch dann unscharfgeschaltet. Aktives @everyone/@here-Pingen ist noch nicht implementiert.
- React rendert Inhalte als Text. Transkripte escapen HTML. Öffentliche Bilderlinks verwenden HTTPS; SVG/HTML ist im öffentlichen Asset-Bucket nicht zugelassen.
- Öffentliche Website enthält nur publizierten CMS-Snapshot und freigegebene Reviews. Nicht genehmigte Portfoliodaten werden bereits serverseitig entfernt.
- Bewertungen werden nicht nach Punktzahl gefiltert; Änderungen am Feedback und Zustimmung bleiben Kunden vorbehalten.

## Noch vor Produktionsfreigabe

Echten Supabase Security Advisor ausführen, OAuth-Callback und Discord-Provider-Identitäten live prüfen. Storage-Grants im echten Projekt prüfen. Moderations- und Rollen-Hierarchien mit minimalen Bot-Berechtigungen testen. Queue besitzt noch keine vollständige idempotente Wiederaufnahme. Ticket-Erstellung und Bewerbungsabgabe sind nur innerhalb einer Instanz gesperrt bzw. nicht vollständig transaktional. Einige JSONB-Konfigurationen haben bislang nur App-/Bot-Validierung statt vollständiger SQL-Constraints.

Datenexport, Löschkonzept, Aufbewahrungsautomatik und vollständige Backups sind noch offen. Keine umfassende DSGVO-Konformität behauptet. Log-Aufbewahrung wird zwar konfigurierbar gespeichert, aber noch nicht automatisch vollzogen. Vertrauliche Transkripte können nach Ausstellung signierter Links für deren kurze Gültigkeit auch ohne aktuelle Teamrolle geladen werden.

Sicherheitsprobleme bitte privat an den Repository-Owner melden. Eine verifizierte öffentliche Kontaktadresse ist nicht hinterlegt.

## Erweiterungen 0.2

Ticketkategorie-Freigaben für Dashboard-Supporter sind explizite Supabase-UUID-Listen. RLS beschränkt Tickets/Nachrichten, die Queue prüft Zugriff bei Anforderung und Worker revalidiert ihn. Transkripte bleiben Owner/Admin. Die Discord-Ticketanlage weist @everyone als Supportrolle ab; Rollen mit globalen Verwaltungsberechtigungen werden nicht als Self-/Reaction-/Autorollen vergeben. Hinzugefügte Ticket-Teilnehmer sind dokumentiert, vorhandene individuelle Kanalrechte werden nicht blind überschrieben. Raids und Honeypot lösen Alarme statt Massenbanns aus. Backups beschränken sich auf Konfiguration; Zeitpläne werden beim Restore auf Entwurf gesetzt. Live-RLS-/Discord-Prüfung bleibt notwendig. Die Architektur unterstützt genau einen aktiven Bot-Worker; nicht alle Discord-Seiteneffekte sind transaktional kompensierbar.
