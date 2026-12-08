import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE, sessionOk } from "./auth.mjs";

/** Call at the top of every dashboard page: no session, no data. */
export function requireSession() {
  if (!sessionOk(cookies().get(COOKIE)?.value)) redirect("/login");
}
