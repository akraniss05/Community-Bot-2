# LiveryLab Modul-Center + Banner Studio

Additive Erweiterung. Kein Neubau, keine fremden Server, keine zweite Shop-Plattform, keine neuen Zahlungsarten.

## Einspielen
1. Migration `supabase/migrations/20261201120000_liverylab_modules.sql` einspielen (neue Datensatztypen, Tabellen `member_xp`, `temp_voice_channels`, `suggestions`, `suggestion_votes`, `mod_cases`, neue Dashboard-Aktionen, GIF-Upload für Emojis).
2. Bot neu deployen. Slash-Befehle werden beim Start synchronisiert. Neue Log-Kanäle (Zahlungen, Bewerbungen, Developer) entstehen einmalig (`logs_setup_v2`).
3. Bot-Rechte: **Server verwalten** (native AutoMod), **Kanäle verwalten** + **Mitglieder verschieben** (TempVoice), **Mitglieder moderieren/kicken/bannen**, **Nachrichten verwalten**.
4. Präfix-Befehle und Auto-Antworten nur mit `ENABLE_MESSAGE_CONTENT=true` + Intent im Developer-Portal. `/cmd` und `/faq` funktionieren ohne.
5. Dashboard neu bauen (`npm run build`).

## Modulliste (Prüfung)
| Modul | Stand | Dashboard-Seite | Discord |
|---|---|---|---|
| Shop & Produkte | erweitert: Status offen/pausiert/geschlossen, Kapazität, Texte, Bilder, Liefer-/Supportzeit, Preis-Overrides, Custom an/aus | `shop` | Store-Panel, /store |
| Bestellungen & Zahlungen | erweitert: kompakte Übersicht mit geforderten 9 Spalten + Umsatz | `shop_orders` | Owner-Bestätigung im Ticket (unverändert) |
| Kunden & Umsatz | neu: Profile, Historie, Stornos, Umsatz Tag/Monat/Jahr/gesamt (nur bestätigt, ohne Gewinne) | `customers_revenue` | /customer, /revenue |
| Developer Center | neu: Warteschlangen, Priorität, Deadline, Checkliste, Notizen, Verfügbarkeit/Abwesenheit | `developer_center` | Entwickler-Menü im Ticket (unverändert) |
| Ticketsystem | erweitert: Panel-Texte/Farbe/Banner, Speichern & veröffentlichen (Update statt Duplikat) | `tickets` | bestehend |
| Kundenbewertungen | erweitert: Durchschnitt, Anzahl, Produktfilter | `reviews` | bestehend |
| Rabatte & Empfehlungen | erweitert: Codes im Dashboard erstellen + Listen | `marketing` | /coupon, /referral, /loyalty |
| Portfolio | erweitert: Panel-Banner | `portfolio` | /portfolio |
| Teamliste | vorhanden + Sofort-Aktualisierung | `teamlist` | Auto-Teamliste |
| Bewerbungen | vorhanden + Panel-Banner | `applications` | bestehend |
| Welcome & Leave | erweitert: Kanal, Texte, Banner, DM, Test | `welcome_leave` | bestehend |
| Autorollen & Rollenmenüs | erweitert: Rollenmenü-Generator (Buttons/Dropdown, Freigabe automatisch) | `autoroles` | bestehend |
| Level & XP | **neu** | `levels` | /rank, /leaderboard, Level-Rollen |
| TempVoice | **neu** | `tempvoice` | Join-to-Create + Steuer-Buttons |
| Vorschläge | **neu** | `suggestions` | Panel, /vorschlag, Voting, Teamentscheidung |
| Umfragen | vorhanden | `polls` | bestehend |
| Giveaways | erweitert: Erstellen im Dashboard mit Shop-Gewinn + Banner | `giveaways` | /giveaway, /redeem |
| Ankündigungen & Planung | vorhanden | `announcements`, `news` | bestehend |
| Statistiken | vorhanden + Schalter | `statistics` | bestehend |
| Custom Commands | **neu** | `custom_commands` | /cmd (+ Präfix optional) |
| FAQ & Auto-Antworten | **neu** | `faq` | FAQ-Panel, /faq, Stichwort-Antworten |
| Verifizierung | vorhanden + Panel-Banner | `verification` | Mathe-Verify |
| Honeypot | vorhanden + Schalter | `honeypot` | bestehend |
| AutoMod | erweitert: native Discord-AutoMod-Regeln | `automod` | wirkt ohne Panel |
| Anti-Raid / Anti-Nuke | vorhanden + Schalter | `antiraid`, `antinuke` | bestehend |
| Moderation | erweitert: /warn /timeout /kick /ban /warnings /purge, Fallakte, Eskalation | `moderation` | neu |
| Logging | erweitert: + Zahlungs-, Bewerbungs-, Developer-Logs, Kategorien abschaltbar | `logs` | private Kanäle |

Übersicht aller Module mit Status: Dashboard → **Modul-Center**.

## Banner Studio
Dashboard → Studio → **Banner Studio** (oder „Neu gestalten“ an jedem Panel-Bild-Feld).
- 24 Vorlagen (Tickets, Shop, Willkommen, Regeln, Giveaway, Level-Up, …) × 12 Farbpaletten, 7 Formate.
- Ebenen: Text (12 Schriften, Verlauf, Kontur, Glow), Emojis, Bilder, Formen; Ziehen, Skalieren, Drehen, Undo/Redo, Ebenen sortieren/sperren.
- Emoji-Import: Datei (PNG/WebP/GIF), Discord-Code `<:name:id>`, Bild-URL, Server-Emojis aus dem Bot-Inventar.
- Speichern → öffentliches PNG in `brand-assets` + Bibliothek. In jedem Modul unter „Panel-Bild“ wählbar, auch im Embed-Designer (Tab Bilder).

## Grenzen
- Kein Live-Test gegen echten Discord/Supabase in dieser Umgebung. Automatisch geprüft: 114 Python-Tests, 26 Datenbanktests, TypeScript/Vite-Build, Browser-Test des Editors.
- Teamliste: Reihenfolge/Farben kommen aus den Discord-Rollen (nicht frei im Dashboard).
- Twemoji/Google-Fonts werden vom Browser geladen (jsDelivr, Google Fonts). Ohne Zugriff zeigt der Editor System-Emojis.

## Update: Store, Kundennummern, Dashboard-Rolle
Zusätzliche Migration: `supabase/migrations/20261201180000_store_customers_dashboard_role.sql` (nach der ersten einspielen).

- **Store getrennt vom Ticketsystem:** Eigene Navigation „Store“ (Store-Zentrale, Laufende Aufträge, Abgeschlossene Käufe, Kunden & Umsatz, Rabatte, Portfolio) und „Support“ (Tickets, Bewertungen). Shop-Bestellungen erscheinen nicht mehr in Ticketlisten oder Ticket-Kennzahlen.
- **Kundennummer:** Jeder Käufer bekommt beim ersten Kauf eine feste Nummer `LL-00001 …` (atomar in der Datenbank, keine Überschneidung). Sie steht auf der Bestellkarte, in der DM, im Shop-Log und im Dashboard. Ältere Bestellungen bekommen ihre Nummer automatisch nachträglich.
- **Abgeschlossene Käufe:** Das Dashboard zeigt nur beendete Käufe (bezahlt bzw. Gewinn bestätigt und übergeben). Der Owner kann Käufe löschen – sie verschwinden aus Liste und Umsatz. Das Transkript bleibt gespeichert, der Kanal wird nur gelöscht, wenn ein Transkript existiert. Admins dürfen nicht löschen.
- **Kundenrolle:** Erst wenn der Kauf wirklich abgeschlossen ist (Zahlung vom Owner bestätigt **und** Kaufabschluss/Übergabe gespeichert). Gewinne erhalten keine Kundenrolle.
- **Dashboard-Rolle:** Der Bot erstellt „Dashboard“ (ohne Serverrechte). Nur der Owner und Mitglieder mit dieser Rolle können das Dashboard öffnen. Abgleich nach Rollenänderung sofort (Audit-Log) und alle 5 Minuten vollständig.
  **Wichtig:** Nach dem Einspielen haben bisherige Admins erst wieder Zugriff, wenn sie die Rolle besitzen. Die Rolle hoch genug schieben, dass nur Administratoren sie vergeben können.
- **Behoben:** Dashboard brach bei mehr als 10.000 Log-Einträgen ab (Logs werden jetzt getrennt geladen, neueste 500). Store-Eingaben gingen bei einem Fehler verloren.

## Update: Owner-Rolle & Panels direkt einstellen
Zusätzliche Migration: `supabase/migrations/20261201190000_owner_role.sql` (als letzte einspielen).

- **Dashboard *:** Der Bot erstellt die Rolle (mit Administrator-Recht, falls der Bot selbst Administrator ist; direkt unter der Bot-Rolle einsortiert). Inhaber haben überall Owner-Rechte: Dashboard (inkl. Teamzugriffe), Store, Zahlungsbestätigung, Kaufabschluss, Käufe löschen, Anti-Nuke-Notfallmaßnahme. Nur der echte Serverinhaber darf die Rolle vergeben – vergibt sie jemand anderes, entzieht der Bot sie sofort und meldet es im Security-Log. Owner-Inhaber sind vor Moderationsbefehlen geschützt.
- **Panels ohne Extra-Schritt:** Fehlt ein Standardpanel, steht es sofort fertig ausgefüllt im Modul – Kanal wählen, „Speichern & veröffentlichen“. Panels lassen sich in einen anderen Kanal verschieben; der Bot sendet neu und löscht die alte Bot-Nachricht. Fest verbunden bleiben Store, Verifizierung und Honeypot (an feste Kanäle gebunden).
- **Ticketsystem:** Support-Kategorien direkt im Modul einstellen (aktiv, Discord-Kategorie, Supportrollen); Panel-Auswahl per Klick aus den Kategorien erzeugen.
