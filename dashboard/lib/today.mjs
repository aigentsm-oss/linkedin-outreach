// Plain-language summaries for the Today page. Pure functions: no database, no network.
// Words are chosen for a business owner, not a developer: "picked", "said yes", "plan", not claim, accept, strategy card.

const plural = (n, one, many) => (n === 1 ? one : many);

/** The line: seven stations from "picked" to "meeting". A station lights up when anything has reached it. */
export function stations(t) {
  const list = [
    { key: "claimed", label: "Picked", help: "People chosen for you", n: t.claimed },
    { key: "matched", label: "Checked", help: "Right person confirmed", n: t.matched },
    { key: "invited", label: "Asked", help: "Connection request sent", n: t.invited },
    { key: "connected", label: "Said yes", help: "They accepted", n: t.connected },
    { key: "messaged", label: "Talking", help: "First message sent", n: t.messaged },
    { key: "replied", label: "Replied", help: "They wrote back", n: t.replied },
    { key: "meetings", label: "Meeting", help: "A call is set", n: t.meetings },
  ];
  return list.map((s) => ({ ...s, n: s.n || 0, lit: (s.n || 0) > 0 }));
}

/** One plain sentence about one profile. */
export function senderStatus(s) {
  if (!s.accounts_connected) return { tone: "bad", text: "Not connected yet. Connect the LinkedIn account to begin." };
  if (s.score == null) return { tone: "warn", text: "Waiting for the first profile check." };
  if (s.score < s.unlock) return { tone: "warn", text: `Making the profile stronger first (${s.score} of ${s.unlock} points).` };
  if (s.card_status !== "approved") return { tone: "warn", text: "Waiting for you to check the plan." };
  if (s.replies_waiting > 0) return { tone: "warn", text: `${s.replies_waiting} ${plural(s.replies_waiting, "reply is", "replies are")} waiting for you.` };
  return { tone: "ok", text: "Working. Nothing needed from you." };
}

/**
 * What needs the owner, most urgent first, at most five.
 * @param {any[]} [notes]
 * @param {number} [waiting]
 */
export function needsList(notes = [], waiting = 0) {
  const out = [];
  for (const n of notes.filter((x) => x.kind === "reply_waiting")) out.push({ title: "Someone replied", detail: n.text, preview: n.preview, href: n.href, go: "Write your answer" });
  for (const n of notes.filter((x) => x.kind === "reply_failed")) out.push({ title: "A reply did not send", detail: n.text, href: n.href, go: "Try again" });
  if (waiting > 0) out.push({ title: `${waiting} ${plural(waiting, "thing", "things")} to check and approve`, detail: "Messages and posts wait for your OK before they go out.", href: "/approvals", go: "Review" });
  for (const n of notes.filter((x) => x.kind === "card_draft")) out.push({ title: "Check the plan", detail: n.text, href: n.href, go: "Open the plan" });
  for (const n of notes.filter((x) => x.kind === "signin_needed")) out.push({ title: "Sign in again", detail: n.text, href: n.href, go: "See how" });
  for (const n of notes.filter((x) => x.kind === "run_blocked")) out.push({ title: "The machine stopped", detail: n.text, href: n.href, go: "See what happened" });
  return out.slice(0, 5);
}

/**
 * The morning briefing: one headline, then short lines. Good news is marked so it can be shown calmly.
 * @param {{ totals: any, senders?: any[], notes?: any[], waiting?: number }} input
 */
export function briefing({ totals: t, senders = [], notes = [], waiting = 0 }) {
  const needs = needsList(notes, waiting);
  const headline = needs.length === 0 ? "All clear. Nothing needs you today." : `${needs.length} ${plural(needs.length, "thing needs", "things need")} you today.`;
  const items = [];
  if (t.replies_waiting > 0) items.push({ text: `${t.replies_waiting} ${plural(t.replies_waiting, "person has", "people have")} replied. Write your answer and the machine sends it.` });
  if (waiting > 0) items.push({ text: `${waiting} ${plural(waiting, "item waits", "items wait")} for your OK before ${plural(waiting, "it goes", "they go")} out.` });
  const stuck = senders.filter((s) => senderStatus(s).tone === "bad" || (s.score != null && s.score < s.unlock));
  if (stuck.length) items.push({ text: `${stuck.map((s) => s.name).join(", ")} ${plural(stuck.length, "is", "are")} not ready to reach out yet.` });
  if (t.claimed_today > 0) items.push({ text: `${t.claimed_today} new ${plural(t.claimed_today, "person was", "people were")} picked today.`, good: true });
  if (t.connected > 0) items.push({ text: `${t.connected} ${plural(t.connected, "person has", "people have")} said yes to a connection request so far.`, good: true });
  if (t.meetings > 0) items.push({ text: `${t.meetings} ${plural(t.meetings, "meeting is", "meetings are")} set.`, good: true });
  if (items.length === 0) items.push({ text: "The machine is ready. Connect an account and approve the plan to start.", good: true });
  return { headline, items, needs };
}
