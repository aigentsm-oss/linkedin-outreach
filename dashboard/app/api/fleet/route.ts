import { NextRequest, NextResponse } from "next/server";
import { tokenOk } from "../../../lib/auth.mjs";
import { fleetAction, FleetError } from "../../../lib/fleet.mjs";

export const dynamic = "force-dynamic";

// Door for Claude Code. Bearer FLEET_TOKEN. Queue and read only: approvals are not reachable from here.
export async function POST(req: NextRequest) {
  if (!tokenOk(req.headers.get("authorization"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  try {
    const { action, ...rest } = body || {};
    return NextResponse.json(await fleetAction(String(action), rest));
  } catch (e: any) {
    if (e instanceof FleetError) return NextResponse.json({ error: e.message }, { status: e.code });
    console.error("fleet action failed", e);
    return NextResponse.json({ error: "internal error" }, { status: 500 });
  }
}
