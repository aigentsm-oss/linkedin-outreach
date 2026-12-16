import { NextRequest, NextResponse } from "next/server";
import { COOKIE, sessionOk } from "../../../../lib/auth.mjs";
import { checkState, exchange } from "../../../../lib/gcal.mjs";
import { gcalSave } from "../../../../lib/fleet.mjs";

export const dynamic = "force-dynamic";

// Step 2: Google sends the owner back here with a one-time code. Keep the long-lived sign-in for that profile only.
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  if (!sessionOk(req.cookies.get(COOKIE)?.value)) return NextResponse.redirect(new URL("/login", origin));
  const slug = checkState(req.nextUrl.searchParams.get("state"));
  if (!slug) return NextResponse.redirect(new URL("/profiles?gcal=bad-state", origin));
  const back = (q: string) => NextResponse.redirect(new URL(`/profiles/${slug}?gcal=${q}`, origin));
  const code = req.nextUrl.searchParams.get("code");
  if (!code) return back("denied");
  try {
    const t = await exchange(code, `${origin}/api/google/callback`);
    await gcalSave(slug, t.refresh_token, t.email);
    return back("ok");
  } catch (e: any) {
    console.error("google connect failed", e.message);
    return back("failed");
  }
}
