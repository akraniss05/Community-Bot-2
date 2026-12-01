import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ui";

export const metadata: Metadata = {
  title: { default: "LiveryLab Community Bot", template: "%s · LiveryLab Community Bot" },
  description: "Moderation, Sicherheit, Tickets, Level und mehr für deinen Discord-Server – vollständig im Dashboard einstellbar.",
};
export const viewport: Viewport = { themeColor: "#09090F" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <body className="min-h-dvh bg-bg text-fg">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
