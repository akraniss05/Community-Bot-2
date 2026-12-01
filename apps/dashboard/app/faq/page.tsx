import { Prose } from "@/components/site";

export const metadata = { title: "FAQ" };
const QA: [string, string][] = [
  ["Warum muss mein Konto freigegeben werden?", "Erstelle im offiziellen LiveryLab-Discord ein Ticket der Kategorie Dashboard-Freigabe. Das Team prüft und genehmigt deinen Zugang. Danach gelten zusätzlich deine Discord-Rechte auf jedem Server."],
  ["Der Bot vergibt eine Rolle nicht.", "Die Rolle liegt vermutlich über der Bot-Rolle oder wird von einer Integration verwaltet. Schiebe die Bot-Rolle höher."],
  ["Bestraft AutoMod sofort?", "Neue AutoMod-Regeln starten im Testmodus: Treffer werden nur protokolliert. Schalte den Testmodus erst aus, wenn die Regeln passen."],
  ["Was passiert bei einem Raid?", "Ab der eingestellten Beitrittsschwelle startet der Raid-Modus. Neue Mitglieder werden je nach Einstellung gemeldet, in Quarantäne gesetzt oder gekickt. Der Modus endet automatisch."],
  ["Speichert der Bot Nachrichten?", "Für Logs wird eine kurze Zusammenfassung gespeichert und nach der eingestellten Aufbewahrungszeit gelöscht. Direktnachrichten und Sprache werden nicht gespeichert."],
  ["Kann ich das Branding entfernen?", "Nein. Der Hinweis „LiveryLab Community Bot“ bleibt dezent in Embeds und Nachrichten erhalten."],
];
export default function Faq() {
  return <Prose title="Häufige Fragen">{QA.map(([q, a]) => <div key={q}><h2>{q}</h2><p>{a}</p></div>)}</Prose>;
}
