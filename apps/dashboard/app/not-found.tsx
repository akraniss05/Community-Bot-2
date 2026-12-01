import Link from "next/link";
import { BrandMark } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-5 text-center">
      <div>
        <BrandMark />
        <p className="mt-10 font-display text-7xl font-semibold tracking-tighter text-transparent [-webkit-text-stroke:1px_#8B5CF6]">404</p>
        <h1 className="mt-4 font-display text-xl">Diese Seite gibt es nicht</h1>
        <p className="mt-2 text-sm text-muted">Prüfe die Adresse oder gehe zurück zur Startseite.</p>
        <Link href="/" className="mt-6 inline-block text-pink">Zur Startseite</Link>
        <p className="mt-12 text-xs text-muted/70">LiveryLab Community Bot</p>
      </div>
    </main>
  );
}
