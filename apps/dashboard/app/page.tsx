import Link from "next/link";
import { MODULES, PLANNED_MODULES, type ModuleCategory } from "@liverylab/shared";
import { SiteFooter, SiteHeader } from "@/components/site";

const GROUPS: { id: ModuleCategory; title: string; text: string }[] = [
  { id: "security", title: "Schutz", text: "Raids, kompromittierte Admins und Spam-Bots erkennen, bevor sie Schaden anrichten." },
  { id: "moderation", title: "Moderation", text: "Fälle mit Nummern, Eskalationsstufen, Einsprüche per DM und ein AutoMod mit Testmodus." },
  { id: "community", title: "Community", text: "Begrüßung, Level, Giveaways, Vorschläge und Rollenmenüs ohne eine Zeile Code." },
  { id: "support", title: "Support", text: "Tickets mit Formularen, Claim, Transcripts und Bewertungen; Bewerbungen in mehreren Schritten." },
  { id: "voice", title: "Voice", text: "Join-to-Create-Kanäle mit Bedienpanel, die Neustarts überstehen." },
  { id: "tools", title: "Werkzeuge", text: "Eigene Befehle, Auto-Antworten, geplante Nachrichten, Statistik-Kanäle." },
];

function DiscordPreview() {
  return (
    <div className="panel glow relative w-full max-w-md overflow-hidden p-4 text-[14px]">
      <div className="flex gap-3">
        <div className="h-10 w-10 shrink-0 rounded-full bg-gradient-to-br from-purple to-pink" aria-hidden />
        <div className="min-w-0 flex-1">
          <p><span className="font-semibold text-[#c4b5fd]">LiveryLab</span> <span className="rounded bg-purple px-1 text-[10px] font-bold text-white">APP</span> <span className="text-xs text-muted">heute um 21:14</span></p>
          <div className="mt-1.5 rounded-md border-l-4 border-warn bg-bg2 p-3">
            <p className="font-semibold">Anti-Raid</p>
            <p className="mt-1 text-[#cbd5e1]">⚠️ Raid erkannt: 14 Beitritte in 15 s. Neue Mitglieder kommen 15 Minuten lang in Quarantäne.</p>
            <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
              <div><p className="font-semibold">Junge Accounts</p><p className="text-muted">11 von 14</p></div>
              <div><p className="font-semibold">Maßnahme</p><p className="text-muted">Quarantäne-Rolle</p></div>
            </div>
            <p className="mt-3 text-[11px] text-muted">LiveryLab Community Bot</p>
          </div>
          <div className="mt-2 flex gap-2">
            <span className="rounded bg-ok/80 px-3 py-1 text-xs font-semibold text-white">Raid beenden</span>
            <span className="rounded bg-white/10 px-3 py-1 text-xs font-semibold">Verlauf</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        <section className="relative overflow-hidden">
          <div className="livery reveal pointer-events-none absolute -right-40 top-0 h-full w-[900px] opacity-60" aria-hidden />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pb-28 pt-16 md:grid-cols-[1.15fr_1fr] md:pt-24">
            <div>
              <h1 className="font-display text-[clamp(2.4rem,6vw,4.4rem)] font-semibold leading-[1.02] tracking-[-0.03em]">
                Jede Regel deines Servers, an einem Ort einstellbar.
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-[#cbd5e1]">
                Der LiveryLab Community Bot verbindet Moderation, Raid-Schutz, Tickets, Level und TempVoice. Jedes Modul lässt sich einzeln einschalten und bis ins Detail anpassen – im Dashboard, nicht über Befehle.
              </p>
              <div className="mt-9 flex flex-wrap gap-3">
                <a href="/invite" className="inline-flex h-12 items-center rounded-[var(--radius-ctl)] bg-gradient-to-r from-purple to-pink px-6 font-semibold text-white">Bot einladen</a>
                <Link href="/login" className="inline-flex h-12 items-center rounded-[var(--radius-ctl)] border border-line px-6 font-semibold hover:border-purple/60">Zum Dashboard</Link>
              </div>
            </div>
            <div className="relative flex justify-center md:justify-end">
              <img src="/brand/logo.webp" alt="LiveryLab Maskottchen" width={420} height={420} className="w-[78%] max-w-[420px] rounded-full drop-shadow-[0_0_60px_rgba(139,92,246,0.45)]" />
              <div className="absolute -bottom-10 left-0 w-[88%] md:-left-10"><DiscordPreview /></div>
            </div>
          </div>
        </section>

        <section id="module" className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="max-w-2xl font-display text-2xl font-semibold tracking-tight sm:text-3xl">{MODULES.length} Module, jedes mit eigener Einstellungsseite</h2>
          <div className="mt-10 grid gap-x-10 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
            {GROUPS.map((g) => (
              <div key={g.id} className="border-l-2 border-purple/50 pl-5">
                <h3 className="font-display text-lg">{g.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{g.text}</p>
                <ul className="mt-4 flex flex-wrap gap-1.5">
                  {MODULES.filter((m) => m.category === g.id).map((m) => <li key={m.id} className="rounded-full bg-card px-2.5 py-1 text-xs ring-1 ring-line">{m.name.de}</li>)}
                  {PLANNED_MODULES.filter((m) => m.category === g.id).map((m) => <li key={m.id} className="rounded-full px-2.5 py-1 text-xs text-muted ring-1 ring-dashed ring-line">{m.name.de} (geplant)</li>)}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section id="sicherheit" className="mx-auto max-w-6xl px-5 py-16">
          <div className="panel grid gap-10 p-8 md:grid-cols-2 md:p-12">
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-tight">Sicher, bevor es eilig wird</h2>
              <p className="mt-4 leading-relaxed text-[#cbd5e1]">Anmeldung über Discord allein reicht nicht: Jedes Konto wird vom Betreiber freigegeben, und jede Anfrage prüft serverseitig deine echten Discord-Rechte.</p>
            </div>
            <ul className="space-y-3 text-sm text-[#cbd5e1]">
              {["Freigabe neuer Dashboard-Konten durch den Owner", "Rechteprüfung bei jeder API-Anfrage, getrennt nach Server", "CSRF-Schutz, Rate-Limits, Sicherheitsheader", "Discord-Tokens verschlüsselt gespeichert (AES-256-GCM)", "Konservative Standardwerte, Testmodus für AutoMod und Honeypot", "Audit-Log für jede Änderung im Dashboard"].map((x) => (
                <li key={x} className="flex gap-3"><span className="livery-edge mt-1.5 h-3 w-1 shrink-0 rounded-full" aria-hidden />{x}</li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16 text-center">
          <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">In zwei Minuten eingerichtet</h2>
          <p className="mx-auto mt-3 max-w-xl text-muted">Bot einladen, anmelden, eine Vorlage für deinen Servertyp wählen. Der Assistent zeigt vorher, was sich ändert.</p>
          <a href="/invite" className="mt-8 inline-flex h-12 items-center rounded-[var(--radius-ctl)] bg-gradient-to-r from-purple to-pink px-6 font-semibold text-white">Bot einladen</a>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
