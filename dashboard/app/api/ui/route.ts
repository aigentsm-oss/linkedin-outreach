import { NextRequest, NextResponse } from "next/server";
import { COOKIE, sessionOk } from "../../../lib/auth.mjs";
import { uiAction, FleetError } from "../../../lib/fleet.mjs";

export const dynamic = "force-dynamic";

// Door for the signed-in human. Approve, reject, mark sent / posted / applied.
export async function POST(req: NextRequest) {
  if (!sessionOk(req.cookies.get(COOKIE)?.value)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // Block cross-site form posts: only JSON from our own pages.
  if (!(req.headers.get("content-type") || "").includes("application/json")) return NextResponse.json({ error: "bad content type" }, { status: 415 });
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return NextResponse.json({ error: "bad origin" }, { status: 403 });
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  try {
    const { action, ...rest } = body || {};
    return NextResponse.json(await uiAction(String(action), rest));
  } catch (e: any) {
    if (e instanceof FleetError) return NextResponse.json({ error: e.message }, { status: e.code });
    console.error("ui action failed", e);
    return NextResponse.json({ error: "internal error" }, { status: 500 });
  }
}
