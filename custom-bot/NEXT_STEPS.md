# Verbleibende Arbeit nach Version 0.2

1. Pages-Quelle auf GitHub Actions kontrollieren. Neue Migrationen auf einem Test-/neuen Supabase-Projekt in Reihenfolge anwenden, Security Advisors ausführen, echte Owner-/Guild-ID und Discord OAuth einrichten. Bot nur auf eigenem Server starten.
2. Live-E2E: Owner und fremder Login, private Ticketkategorien mit gewöhnlichem Mitglied und Supporter, Ticketbuttons nach Neustart, Rollen-Hierarchie, Mixed-Form, Annahme/Ablehnung, Review, News-Termin, Poll-Abschluss, Statistikkanäle und private Storage-URLs.
3. Vollständige Transkript-/Attachment-Strategie (private Weiterleitung und einmalige Inaktivitätserinnerung sind inzwischen implementiert), Kompensation bei jedem Discord/DB-Teilfehler.
4. Bewerbungen: Abbruch, erneute Bewerbung, Termin-/Gesprächsraum-Workflow. Weitere Frage-Validierung und UI-Verwaltung.
5. Message Studio: Komponenten V2, freie Zeilenreihenfolge, Tastatur-DnD, vollständige Emoji-/Medienverwaltung. News: Massen-Erwähnungen nur nach eigener ausdrücklicher Freigabe, falls gewünscht; derzeit deaktiviert.
6. Umfragen: echte öffentliche Wählerlisten nur nach transparenter Zustimmung, prozessübergreifende Vote-/Abschlussaktionen vollständig serialisieren (innerhalb eines Bots bereits gesichert). Reviews: Meldungen, Dienstleistungsfilter, Zustell-Idempotenz.
7. CRM-Relationen, Custom Commands, Team-/Kundenlisten, Modul-Gating, vollständige Log-Aufbewahrung, weitere Events, vollständige Backup-/Restore-Tests.
8. CMS: Abschnittsreihenfolge, Galerien, Light Mode und Animationseinstellungen. Rechtliche Angaben und Kontaktlinks vor öffentlicher Geschäftsverwendung prüfen.
9. Original-Rasterbanner als echte Assets integrieren, mobile/desktop Browser-Abnahme, Ladezeit und Barrierefreiheit prüfen. Derzeit SVG-Interpretationen, keine echten Videoclips. RAM-Dauertest auf gewähltem Hoster.

Kein Neubau erforderlich. Bestehende Codebasis, Tests und Migrationen beibehalten; neue Migrationen ausschließlich additiv.
