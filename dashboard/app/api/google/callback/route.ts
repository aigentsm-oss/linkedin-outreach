import { NextRequest, NextResponse } from "next/server";
import { COOKIE, sessionOk } from "../../../../lib/auth.mjs";
import { checkState, exchange } from "../../../../lib/gcal.mjs";
import { gcalSave } from "../../../../lib/fleet.mjs";

export const dynamic = "force-dynamic";

const page = (text: string) =>
  new NextResponse(`<!doctype html><meta charset="utf-8"><title>Google</title><body style="font:16px system-ui;max-width:30em;margin:4em auto;padding:0 1em"><p>${text}</p>`, { headers: { "content-type": "text/html; charset=utf-8" } });

// Step 2: Google sends the owner back here with a one-time code. Keep the long-lived sign-in for that profile only.
// The signed, 10-minute state (made only for a signed-in owner) proves who asked, so the profile's own browser window,
// which has no dashboard login, can finish the connection. A signed-in owner still lands back on the profile page.
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const signedIn = sessionOk(req.cookies.get(COOKIE)?.value);
  const slug = checkState(req.nextUrl.searchParams.get("state"));
  if (!slug) return signedIn ? NextResponse.redirect(new URL("/profiles?gcal=bad-state", origin)) : page("This Google link has expired. Go back to the dashboard and click Connect Google again.");
  const back = (q: string, text: string) => (signedIn ? NextResponse.redirect(new URL(`/profiles/${slug}?gcal=${q}`, origin)) : page(text));
  const code = req.nextUrl.searchParams.get("code");
  if (!code) return back("denied", "Google was not allowed. You can close this window and try again from the dashboard.");
  try {
    const t = await exchange(code, `${origin}/api/google/callback`);
    await gcalSave(slug, t.refresh_token, t.email);
    return back("ok", "Google Calendar is connected. You can close this window.");
  } catch (e: any) {
    console.error("google connect failed", e.message);
    return back("failed", "Google did not finish connecting. Close this window and try again from the dashboard.");
  }
}
