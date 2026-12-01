import { Prose } from "@/components/site";

export const metadata = { title: "Datenschutz" };
export default function Privacy() {
  return (
    <Prose title="Datenschutzerklärung (Vorlage)">
      <p><b>Hinweis:</b> Dies ist eine Vorlage. Der Betreiber muss sie an seine Situation anpassen und rechtlich prüfen lassen.</p>
      <h2>Verantwortlicher</h2><p>[Name, Anschrift, E-Mail des Betreibers]</p>
      <h2>Verarbeitete Daten</h2>
      <ul>
        <li>Discord-Kontodaten bei Anmeldung: ID, Name, Avatar, Serverliste mit Rechten (Scope <code>identify guilds</code>).</li>
        <li>OAuth-Tokens, verschlüsselt gespeichert, zur Prüfung deiner Serverrechte.</li>
        <li>Moderationsfälle, Tickets inkl. Transcript, Bewerbungen, XP, Giveaway-Teilnahmen, Sicherheitsereignisse.</li>
        <li>Log-Zusammenfassungen mit konfigurierbarer Aufbewahrungszeit.</li>
      </ul>
      <h2>Nicht verarbeitet</h2><p>Keine Sprachaufzeichnungen, keine Speicherung privater Direktnachrichten, keine Weitergabe an Dritte zu Werbezwecken.</p>
      <h2>Rechtsgrundlage</h2><p>Art. 6 Abs. 1 lit. b und f DSGVO. [Vom Betreiber zu prüfen]</p>
      <h2>Speicherdauer und Löschung</h2><p>Logs werden nach der eingestellten Frist gelöscht. Auf Anfrage löscht der Betreiber personenbezogene Daten eines Nutzers oder alle Daten eines Servers.</p>
      <h2>Deine Rechte</h2><p>Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit, Widerspruch, Beschwerde bei einer Aufsichtsbehörde.</p>
    </Prose>
  );
}
