"use client";
import { BrandMark, Button } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="grid min-h-dvh place-items-center px-5 text-center">
      <div>
        <BrandMark />
        <h1 className="mt-8 font-display text-xl">Diese Ansicht konnte nicht geladen werden</h1>
        <p className="mt-2 text-sm text-muted">Lade sie neu. Bleibt der Fehler, ist die API eventuell nicht erreichbar – siehe Statusseite.</p>
        <div className="mt-6 flex justify-center gap-2"><Button onClick={reset}>Neu laden</Button><a href="/status" className="inline-flex h-10 items-center px-4 text-muted hover:text-fg">Status</a></div>
        <p className="mt-12 text-xs text-muted/70">LiveryLab Community Bot</p>
      </div>
    </main>
  );
}
