import { NextResponse } from "next/server";
import { inviteUrl } from "@/components/site";

export function GET() {
  if (!/^\d{17,20}$/.test(process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID ?? "")) {
    return new Response(null, { status: 307, headers: { Location: "/login?error=invite" } });
  }
  return NextResponse.redirect(inviteUrl());
}
