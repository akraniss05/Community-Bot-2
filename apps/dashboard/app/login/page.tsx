"use client";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { BrandFooter, BrandMark } from "@/components/ui";

const ERRORS: Record<string, string> = {
  state: "Die Anmeldung ist abgelaufen. Bitte starte sie erneut.",
  invite: "Die Bot-Einladung ist noch nicht konfiguriert. Wende dich an den Betreiber.",
  discord: "Discord hat die Anmeldung nicht bestätigt. Bitte versuche es erneut.",
  suspended: "Dein Konto ist vorübergehend gesperrt. Wende dich an den Betreiber.",
  banned: "Dein Konto wurde gesperrt.",
};

function Login() {
  const err = useSearchParams().get("error");
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden px-5">
      <div className="livery pointer-events-none absolute inset-x-0 top-0 h-48 opacity-40" aria-hidden />
      <div className="panel glow relative w-full max-w-sm p-8 text-center">
        <div className="flex justify-center"><BrandMark /></div>
        <h1 className="mt-6 font-display text-xl">Anmelden</h1>
        <p className="mt-2 text-sm text-muted">Melde dich mit deinem Discord-Konto an. Neue Konten werden ausschließlich über ein Freigabeticket im LiveryLab-Discord freigeschaltet.</p>
        {err && <p role="alert" className="mt-4 rounded-[var(--radius-ctl)] bg-err/10 px-3 py-2 text-sm text-err">{ERRORS[err] ?? "Anmeldung fehlgeschlagen."}</p>}
        <a href="/api/auth/login" className="mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-[var(--radius-ctl)] bg-[#5865F2] font-semibold text-white hover:brightness-110">Mit Discord anmelden</a>
        <a href="https://discord.gg/mqRSEbb4zA" target="_blank" rel="noopener noreferrer" className="mt-4 block text-sm text-pink">Zum offiziellen LiveryLab-Discord</a>
        <BrandFooter className="mt-8" />
      </div>
    </main>
  );
}
export default function Page() { return <Suspense><Login /></Suspense>; }
