"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, setCsrf, type Me } from "@/lib/api";
import { logout } from "@/components/session";
import { BrandFooter, BrandMark, Button, Skeleton } from "@/components/ui";

export default function Pending() {
  const [me, setMe] = useState<Me | null | "none">(null);
  useEffect(() => {
    api<{ user: Me; csrfToken: string }>("/auth/me").then((r) => { setCsrf(r.csrfToken); setMe(r.user); }).catch(() => setMe("none"));
  }, []);
  if (me === null) return <div className="grid min-h-dvh place-items-center"><Skeleton className="h-48 w-80" /></div>;
  if (me === "none") return <div className="grid min-h-dvh place-items-center"><Link href="/login" className="text-pink">Zur Anmeldung</Link></div>;
  const rejected = me.status === "REJECTED";
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden px-5">
      <div className="livery pointer-events-none absolute inset-x-0 bottom-0 h-40 opacity-30" aria-hidden />
      <div className="panel glow relative w-full max-w-md p-8">
        <BrandMark />
        {me.avatar && <img src={me.avatar} alt="" className="mt-8 h-14 w-14 rounded-full ring-2 ring-purple/60" />}
        <h1 className="mt-4 font-display text-xl">{rejected ? "Zugang abgelehnt" : `Hallo ${me.username}, fast geschafft`}</h1>
        {rejected ? (
          <p className="mt-3 text-sm leading-relaxed text-muted">Der Betreiber hat deine Anfrage abgelehnt.{me.statusReason ? ` Begründung: ${me.statusReason}` : ""}</p>
        ) : me.status === "APPROVED" ? (
          <p className="mt-3 text-sm text-muted">Du bist freigegeben. <Link className="text-pink" href="/dashboard">Weiter zum Dashboard</Link></p>
        ) : (
          <>
            <p className="mt-3 text-sm leading-relaxed text-muted">Dein Konto wartet auf Freigabe durch den Betreiber. Sobald es freigegeben ist, siehst du hier deine Server – du musst dich nicht erneut anmelden.</p>
            <ol className="mt-6 space-y-3 text-sm">
              <li className="flex gap-3"><span className="text-ok">✓</span> Mit Discord angemeldet</li>
              <li className="flex gap-3"><span className="text-warn">●</span> Freigabe durch den Betreiber</li>
              <li className="flex gap-3 text-muted"><span>○</span> Server auswählen und einrichten</li>
            </ol>
          </>
        )}
        <div className="mt-8 flex gap-2">
          {!rejected && me.status !== "APPROVED" && <Button variant="outline" onClick={() => location.reload()}>Status prüfen</Button>}
          <Button variant="ghost" onClick={logout}>Abmelden</Button>
        </div>
        <BrandFooter className="mt-8" />
      </div>
    </main>
  );
}
