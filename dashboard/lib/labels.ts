// Plain-language wording for everything the dashboard shows, so nobody has to learn the system's internal terms.

export const PROSPECT_STATUS: Record<string, string> = {
  new: "Not contacted yet",
  claimed: "Picked for outreach",
  drafted: "Connection note ready",
  invited: "Connection request sent",
  connected: "Connected",
  messaged: "Messaged",
  replied: "Replied",
  closed: "Closed",
  stopped: "Stopped",
};

export const POST_STATUS: Record<string, { text: string; tone: "" | "ok" | "warn" | "bad" }> = {
  idea: { text: "Idea", tone: "" },
  pending: { text: "Waiting for your OK", tone: "warn" },
  approved: { text: "Approved", tone: "ok" },
  posted: { text: "Live on LinkedIn", tone: "ok" },
  measured: { text: "Live, results recorded", tone: "ok" },
  rejected: { text: "Rejected", tone: "bad" },
};

const DRAFT_KIND: Record<string, { title: string; what: string }> = {
  invite: { title: "Connection request note", what: "OK to send this note with the connection request." },
  dm1: { title: "First message", what: "OK to send as the first message, once the person accepts." },
  fu1: { title: "Follow-up message (4 days later)", what: "OK to send as the first follow-up." },
  fu2: { title: "Last follow-up (10 days later)", what: "OK to send as the final, polite close-the-loop message." },
};

export type Described = { title: string; subtitle: string; what: string };

/** Turn a queue item (as returned by pendingQueue / toDoQueue) into words a non-technical person understands. */
export function describeItem(it: { entity: string; label: string; who?: string; company?: string }): Described {
  const who = it.who ? `to ${it.who}${it.company ? `, ${it.company}` : ""}` : "";
  if (it.entity === "profile_version") {
    const section = it.label.replace(/^profile:\s*/i, "");
    const option = (section.match(/\(([^)]*)\)/) || [])[1] || "";
    const isHeadline = /headline/i.test(section);
    const isAbout = /about/i.test(section);
    return {
      title: isHeadline ? "New LinkedIn headline" : isAbout ? "New About section" : `New profile text: ${section}`,
      subtitle: option ? `Option: ${option.replace(/, approved in chat/, "")}` : "Replaces the current text on the profile",
      what: "OK to use this wording on the LinkedIn profile.",
    };
  }
  if (it.entity === "post") {
    const [type, theme] = it.label.split(" / ");
    return { title: "LinkedIn post", subtitle: theme ? `${type} post about "${theme}"` : it.label, what: "OK to publish this on LinkedIn at its time slot." };
  }
  if (it.entity === "engagement") {
    return it.label === "reply"
      ? { title: "Reply", subtitle: who, what: "OK to send as a reply." }
      : { title: "Comment on someone's post", subtitle: who, what: "OK to post this comment." };
  }
  const k = DRAFT_KIND[it.label] || { title: it.label, what: "OK to send." };
  return { title: k.title, subtitle: who, what: k.what };
}

export const ACTIVITY_TEXT: Record<string, string> = {
  profile_upsert: "Profile details saved",
  audit: "Profile scored",
  import: "People added to the outreach list",
  claim: "People picked for outreach",
  draft: "A message was written and queued for your OK",
  post: "A post was written and queued for your OK",
  reply: "A reply came in, so messages to that person stopped",
  posted: "A post was published",
};

/** What each part of the profile score means, and what would add points. Keys match the scoring rubric. */
export const SCORE_PARTS: { key: string; label: string; max: number; tip: string }[] = [
  { key: "headline", label: "Headline", max: 12, tip: "Say who you help and what changes for them. Add one proof number." },
  { key: "about_open", label: "About: first two lines", max: 10, tip: "Open with the reader's problem, not your name." },
  { key: "about_body", label: "About: the rest", max: 10, tip: "One proof number and a clear next step." },
  { key: "featured", label: "Featured section", max: 8, tip: "Add 3 items: your best post, a proof or demo, and a way to contact you." },
  { key: "banner", label: "Banner image", max: 6, tip: "One line of what you do and one way to reach you." },
  { key: "photo", label: "Profile photo", max: 6, tip: "Face fills most of the frame, taken in the last two years." },
  { key: "current_role", label: "Current role", max: 10, tip: "Add a current role line with 2 or 3 results that have numbers." },
  { key: "experience_depth", label: "Experience detail", max: 8, tip: "Detail the last two roles with results, not duties." },
  { key: "skills", label: "Skills", max: 6, tip: "Put the 3 skills you want to be hired for at the top, and remove noise." },
  { key: "recommendations", label: "Recommendations", max: 8, tip: "Ask for 3 recommendations that name a specific result." },
  { key: "activity", label: "Recent activity", max: 10, tip: "Post or comment at least once a week." },
  { key: "contact", label: "Contact details", max: 6, tip: "Set a custom profile URL and add an email or booking link." },
];

/** Parse "8/12" or "0/10 (note)" into a number of points, or null if the part was not scored. */
export function pointsFrom(value: unknown): number | null {
  const m = String(value ?? "").match(/^\s*(\d+(?:\.\d+)?)\s*\/\s*\d+/);
  return m ? Number(m[1]) : null;
}
