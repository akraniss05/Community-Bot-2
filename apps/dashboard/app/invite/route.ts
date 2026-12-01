import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  const id = process.env.DISCORD_CLIENT_ID ?? process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID ?? "";
  if (!/^\d{17,20}$/.test(id)) {
    return new Response(null, { status: 307, headers: { Location: "/login?error=invite" } });
  }
  const url = new URL("https://discord.com/oauth2/authorize");
  url.search = new URLSearchParams({ client_id: id, scope: "bot applications.commands", permissions: "1101927607414" }).toString();
  return NextResponse.redirect(url);
}
