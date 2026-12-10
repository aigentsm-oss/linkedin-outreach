import { requireSession } from "../../lib/guard";
import Nav from "../components/Nav";
import AddProfileForm from "../components/AddProfileForm";

export const dynamic = "force-dynamic";

export default function AddAProfile() {
  requireSession();
  return (
    <>
      <Nav />
      <main>
        <h1>Add a profile</h1>
        <p className="lead">Give the LinkedIn link, and the BNI details if this person is a member. The machine takes it from there and shows everything it does here.</p>
        <AddProfileForm />
        <details className="card how">
          <summary>What happens next</summary>
          <ol>
            <li><b>You connect the account</b> on the Connect accounts page and sign in to LinkedIn yourself.</li>
            <li><b>The machine checks the profile</b> and writes a plan for who to reach. You read the plan and approve it.</li>
            <li><b>It improves the profile</b>, writes posts and starts reaching out once the profile is strong enough.</li>
            <li><b>You answer replies.</b> Every reply to a person is written by you.</li>
          </ol>
        </details>
      </main>
    </>
  );
}
