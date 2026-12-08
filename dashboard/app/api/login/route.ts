import { NextRequest, NextResponse } from "next/server";
import { COOKIE, passwordOk, sessionValue, loginAllowed, loginFailed, configProblems } from "../../../lib/auth.mjs";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const problems = configProblems();
  if (problems.length) return NextResponse.json({ error: "server not configured: " + problems.join("; ") }, { status: 503 });
  const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
  if (!loginAllowed(ip)) return NextResponse.json({ error: "too many attempts, try again in 10 minutes" }, { status: 429 });
  let body: any = {};
  try { body = await req.json(); } catch {}
  if (!passwordOk(body.password)) {
    loginFailed(ip);
    return NextResponse.json({ error: "wrong password" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, sessionValue() as string, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
