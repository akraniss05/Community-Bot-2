import { MODULES } from "@liverylab/shared";
import { Prose } from "@/components/site";

export const metadata = { title: "Dokumentation" };

export default function Docs() {
  return (
    <Prose title="Dokumentation">
      <p>So richtest du den LiveryLab Community Bot ein und nutzt die Module.</p>
      <h2>Einrichtung</h2>
      <ul>
        <li>Lade den Bot über <a href="/invite">Bot einladen</a> auf deinen Server ein.</li>
        <li>Melde dich im Dashboard mit Discord an. Neue Konten werden über ein Ticket der Kategorie Dashboard-Freigabe im offiziellen LiveryLab-Discord freigeschaltet.</li>
        <li><a href="https://discord.gg/mqRSEbb4zA">LiveryLab-Discord beitreten und Freigabeticket erstellen.</a></li>
        <li>Wähle deinen Server und starte den Einrichtungsassistenten. Vorlagen zeigen vor dem Übernehmen eine Vorschau.</li>
        <li>Panels (Tickets, Verifizierung, Rollenmenüs, Bewerbungen, Teamlisten, Honeypot) veröffentlichst du mit „Im Discord veröffentlichen“ auf der Modulseite.</li>
      </ul>
      <h2>Rechte</h2>
      <p>Das Dashboard prüft bei jeder Anfrage deine echten Discord-Rechte: Server-Eigentümer und Administratoren verwalten alles, „Server verwalten“ erlaubt Einstellungen. Zusätzliche Rollen für Manager, Moderatoren und Analytics-Zugriff legst du unter <code>Allgemein</code> fest.</p>
      <p>Der Bot kann nur Rollen vergeben, die unter seiner höchsten Rolle liegen. Setze die Bot-Rolle deshalb weit oben in der Rollenliste.</p>
      <h2>Befehle</h2>
      <p>Alle Befehle sind Slash-Befehle. Wichtige Beispiele: <code>/warn</code>, <code>/timeout</code>, <code>/ban</code>, <code>/case</code>, <code>/modhistory</code>, <code>/purge</code>, <code>/ticket</code>, <code>/giveaway</code>, <code>/rank</code>, <code>/suggest</code>, <code>/afk</code>, <code>/birthday</code>, <code>/report</code>, <code>/help</code>. Befehle deaktivierter Module antworten mit einem Hinweis.</p>
      <h2>Template-Variablen</h2>
      <p><code>{"{user}"}</code>, <code>{"{username}"}</code>, <code>{"{displayname}"}</code>, <code>{"{avatar}"}</code>, <code>{"{server}"}</code>, <code>{"{membercount}"}</code>, <code>{"{accountage}"}</code>, <code>{"{joindate}"}</code>, <code>{"{boostcount}"}</code>, <code>{"{servericon}"}</code>. Level-Nachrichten kennen zusätzlich <code>{"{level}"}</code>.</p>
      <h2>Module</h2>
      <ul>{MODULES.map((m) => <li key={m.id}><b>{m.name.de}</b> – {m.description.de}</li>)}</ul>
      <h2>Was Backups enthalten</h2>
      <p>Backups sichern ausschließlich die Bot-Einstellungen (alle Module). Nachrichten, Kanäle, Rollen und Mitglieder deines Discord-Servers werden nicht gesichert und können vom Bot nicht wiederhergestellt werden.</p>
    </Prose>
  );
}
