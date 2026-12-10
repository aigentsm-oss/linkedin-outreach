import Link from "next/link";
import { requireSession } from "../../lib/guard";
import { accountsOverview } from "../../lib/fleet.mjs";
import Nav from "../components/Nav";
import ConnectGrid from "../components/ConnectGrid";

export const dynamic = "force-dynamic";

export default async function Connect() {
  requireSession();
  const senders: any[] = await accountsOverview();
  const linked = senders.filter((s) => s.linkedin.status === "connected").length;
  return (
    <>
      <Nav />
      <main>
        <h1>Connect accounts</h1>
        <p className="lead">
          {linked} of {senders.length} senders connected. Press Connect on a sender: Claude then checks, in the browser where you are
          already signed in, that it is the right LinkedIn or BNI account. No passwords are asked for or stored.
        </p>
        <ConnectGrid senders={senders} />
        <p className="muted">Need another sender? <Link href="/onboard">Add a profile</Link>.</p>
      </main>
    </>
  );
}
