import { NextRequest, NextResponse } from "next/server";
import { COOKIE, sessionOk } from "../../../../lib/auth.mjs";
import { imageData } from "../../../../lib/fleet.mjs";

export const dynamic = "force-dynamic";

// A picture from a profile's image bank, for the signed-in owner only.
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  if (!sessionOk(req.cookies.get(COOKIE)?.value)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const img = await imageData(params.id).catch(() => null);
  if (!img) return NextResponse.json({ error: "not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(img.data), { headers: { "content-type": img.mime, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" } });
}
