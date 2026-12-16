import { NextRequest, NextResponse } from "next/server";
import { COOKIE, sessionOk } from "../../../../lib/auth.mjs";
import { authUrl, configured } from "../../../../lib/gcal.mjs";

export const dynamic = "force-dynamic";

// Step 1 of "Connect Google Calendar": send the signed-in owner to Google to allow calendar access for one profile.
export async function GET(req: NextRequest) {
  if (!sessionOk(req.cookies.get(COOKIE)?.value)) return NextResponse.redirect(new URL("/login", req.nextUrl.origin));
  const slug = req.nextUrl.searchParams.get("slug") || "";
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return NextResponse.json({ error: "bad profile" }, { status: 400 });
  if (!configured()) return NextResponse.json({ error: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not set on the server" }, { status: 500 });
  return NextResponse.redirect(authUrl(`${req.nextUrl.origin}/api/google/callback`, slug));
}
