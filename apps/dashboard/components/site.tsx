import Link from "next/link";
import { BrandMark } from "./ui";

export const inviteUrl = () =>
  `https://discord.com/oauth2/authorize?client_id=${process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID ?? ""}&scope=bot%20applications.commands&permissions=1101927607414`;

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-line/60 bg-bg/80 backdrop-blur">
      <nav className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5">
        <Link href="/" aria-label="Startseite"><BrandMark /></Link>
        <div className="hidden items-center gap-5 text-sm text-muted md:flex">
          <Link href="/#module" className="hover:text-fg">Module</Link>
          <Link href="/#sicherheit" className="hover:text-fg">Sicherheit</Link>
          <Link href="/docs" className="hover:text-fg">Dokumentation</Link>
          <Link href="/faq" className="hover:text-fg">FAQ</Link>
          <Link href="/status" className="hover:text-fg">Status</Link>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Link href="/login" className="hidden h-9 items-center rounded-[var(--radius-ctl)] px-3 text-sm font-semibold text-muted hover:text-fg sm:inline-flex">Anmelden</Link>
          <a href="/invite" className="inline-flex h-9 items-center rounded-[var(--radius-ctl)] bg-gradient-to-r from-purple to-pink px-4 text-sm font-semibold text-white">Bot einladen</a>
        </div>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line/60">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 text-sm text-muted sm:flex-row sm:items-center">
        <div><BrandMark small /> <span className="ml-2">LiveryLab Community Bot</span></div>
        <div className="flex flex-wrap gap-4 sm:ml-auto">
          <Link href="/docs" className="hover:text-fg">Dokumentation</Link>
          <Link href="/faq" className="hover:text-fg">FAQ</Link>
          <Link href="/status" className="hover:text-fg">Status</Link>
          <Link href="/privacy" className="hover:text-fg">Datenschutz</Link>
          <Link href="/terms" className="hover:text-fg">Nutzungsbedingungen</Link>
        </div>
      </div>
    </footer>
  );
}

export function Prose({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-5 py-14">
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        <div className="mt-8 space-y-5 leading-relaxed text-[#cbd5e1] [&_h2]:mt-10 [&_h2]:font-display [&_h2]:text-lg [&_h2]:text-fg [&_code]:rounded [&_code]:bg-card [&_code]:px-1.5 [&_code]:py-0.5 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_a]:text-pink">{children}</div>
      </main>
      <SiteFooter />
    </>
  );
}
