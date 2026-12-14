import { requireSession } from "../../../lib/guard";
import { peopleList, overview } from "../../../lib/fleet.mjs";
import { SectionHead } from "../../components/bits";
import PeopleTable, { type PersonRow } from "../../components/PeopleTable";
import PoolImport from "../../components/PoolImport";

export const dynamic = "force-dynamic";

export default async function People() {
  requireSession();
  const [rows, profiles]: [any[], any[]] = await Promise.all([peopleList(), overview()]);
  const data: PersonRow[] = rows.map((r) => ({ ...r, last_at: r.last_at ? new Date(r.last_at).toISOString() : null, meeting_at: r.meeting_at ? new Date(r.meeting_at).toISOString() : null }));
  return (
    <>
      <SectionHead desc="Everyone your profiles have picked, with where each conversation stands." />
      <PoolImport />
      <PeopleTable rows={data} profiles={[...profiles.map((p) => p.name), ...(data.some((r) => !r.profile) ? ["Not picked yet"] : [])]} />
    </>
  );
}
