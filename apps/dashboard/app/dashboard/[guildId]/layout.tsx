"use client";
import { use } from "react";
import { GuildProvider } from "@/components/guild";
import { GuildShell } from "@/components/shell";

export default function L({ children, params }: { children: React.ReactNode; params: Promise<{ guildId: string }> }) {
  const { guildId } = use(params);
  return <GuildProvider id={guildId}><GuildShell>{children}</GuildShell></GuildProvider>;
}
