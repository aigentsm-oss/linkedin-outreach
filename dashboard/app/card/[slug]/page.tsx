import Link from "next/link";
import { requireSession } from "../../../lib/guard";
import { getCard } from "../../../lib/fleet.mjs";
import Nav from "../../components/Nav";
import CardEditor from "../../components/CardEditor";

export const dynamic = "force-dynamic";

export default async function CardPage({ params }: { params: { slug: string } }) {
  requireSession();
  let card: any = null;
  try { card = await getCard(params.slug); } catch { /* unknown sender */ }
  return (
    <>
      <Nav />
      <main>
        {!card ? (
          <div className="card empty">Sender not found. <Link href="/connect">Back to Connect accounts</Link></div>
        ) : (
          <>
            <h1>{card.name}: voice and strategy card</h1>
            <p className="lead">
              Claude drafts this after you connect LinkedIn and BNI. Check it, fix anything that is wrong, then approve.
              Every first message uses this card, so the angle for each category matters most.
            </p>
            <CardEditor card={card} />
            <p className="muted"><Link href="/connect">Back to Connect accounts</Link></p>
          </>
        )}
      </main>
    </>
  );
}
