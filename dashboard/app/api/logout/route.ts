import { NextRequest, NextResponse } from "next/server";
import { COOKIE } from "../../../lib/auth.mjs";

export const dynamic = "force-dynamic";

// Ends this browser's dashboard session. POST only, from our own pages.
export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return NextResponse.json({ error: "bad origin" }, { status: 403 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 0 });
  return res;
}
