import { Prose } from "@/components/site";

export const metadata = { title: "Nutzungsbedingungen" };
export default function Terms() {
  return (
    <Prose title="Nutzungsbedingungen (Vorlage)">
      <p><b>Hinweis:</b> Vorlage – vom Betreiber anzupassen.</p>
      <h2>Leistung</h2><p>Der LiveryLab Community Bot wird ohne Gewähr auf Verfügbarkeit bereitgestellt. Funktionen können sich ändern.</p>
      <h2>Pflichten</h2><p>Server-Administratoren sind für ihre Konfiguration und die Einhaltung der Discord-Richtlinien verantwortlich.</p>
      <h2>Sperrung</h2><p>Der Betreiber kann Konten oder Server bei Missbrauch sperren.</p>
      <h2>Branding</h2><p>Der Hinweis „LiveryLab Community Bot“ darf nicht entfernt werden.</p>
    </Prose>
  );
}
