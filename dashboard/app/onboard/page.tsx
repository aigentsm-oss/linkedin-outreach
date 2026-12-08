import { requireSession } from "../../lib/guard";
import Nav from "../components/Nav";
import OnboardForm from "../components/OnboardForm";

export const dynamic = "force-dynamic";

export default function Onboard() {
  requireSession();
  return (
    <>
      <Nav />
      <main>
        <h1>Add a profile</h1>
        <p className="lead">Give the LinkedIn link, and the BNI details if you are a member. Claude takes it from there: it scores and improves the profile, writes and posts, and shows everything it does on this dashboard.</p>
        <OnboardForm />
        <details className="card how">
          <summary>What happens next</summary>
          <ol>
            <li><b>Claude picks it up</b> within the hour and checks the profile.</li>
            <li><b>You sign in once</b> to that LinkedIn account in the Claude browser. Claude cannot type passwords.</li>
            <li><b>It improves the profile</b> (headline and About), then posts and re-scores on a schedule.</li>
            <li><b>Outreach unlocks at score 70.</b> Invites and messages are still sent by you from the Ready to go out page.</li>
          </ol>
        </details>
      </main>
    </>
  );
}
