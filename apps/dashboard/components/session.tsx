"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, setCsrf, type Me } from "@/lib/api";
import { BrandFooter, Button, Skeleton } from "./ui";

const Ctx = createContext<{ me: Me; refresh: () => Promise<void> } | null>(null);
export const useMe = () => useContext(Ctx)!;

/** Lädt Sitzung; leitet bei fehlender Anmeldung/Freigabe um. */
export function SessionGate({ children, require = "approved" }: { children: ReactNode; require?: "approved" | "any" | "admin" }) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);
  const load = async () => {
    setFailed(false);
    try {
      const r = await api<{ user: Me; csrfToken: string }>("/auth/me");
      setCsrf(r.csrfToken);
      if (require !== "any" && r.user.status !== "APPROVED") { setMe(null); router.replace("/pending"); return; }
      if (require === "admin" && !["OWNER", "SUPER_ADMIN", "ADMIN", "SUPPORT"].includes(r.user.globalRole)) { setMe(null); router.replace("/dashboard"); return; }
      setMe(r.user);
    } catch (e) {
      setMe(null);
      setCsrf(null);
      if (e instanceof ApiError && e.status === 401) router.replace("/login");
      else setFailed(true);
    }
  };
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (failed) return (
    <main className="mx-auto max-w-lg px-5 py-14">
      <div className="panel glow p-8 text-center" role="alert">
        <h1 className="font-display text-xl">Dashboard nicht erreichbar</h1>
        <p className="mt-3 text-sm text-muted">Die Verbindung zur API ist fehlgeschlagen. Prüfe den Systemstatus oder versuche es erneut.</p>
        <div className="mt-6 flex justify-center gap-2">
          <Button onClick={() => void load()}>Erneut versuchen</Button>
          <a href="/status" className="inline-flex h-10 items-center px-4 text-muted hover:text-fg">Status</a>
        </div>
        <BrandFooter className="mt-8" />
      </div>
    </main>
  );
  if (!me) return <div className="mx-auto max-w-5xl space-y-4 p-8"><Skeleton className="h-10 w-64" /><Skeleton className="h-40" /><Skeleton className="h-40" /></div>;
  return <Ctx.Provider value={{ me, refresh: load }}>{children}</Ctx.Provider>;
}

export async function logout() {
  await api("/auth/logout", { method: "POST" }).catch(() => undefined);
  window.location.href = "/";
}
