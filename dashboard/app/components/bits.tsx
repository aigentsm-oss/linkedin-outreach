import type { ReactNode } from "react";

export const initials = (name?: string) => (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";

export function Avatar({ name, small }: { name?: string; small?: boolean }) {
  return <div className={"avatar" + (small ? " sm" : "")}>{initials(name)}</div>;
}

export function Pill({ tone = "", children }: { tone?: "" | "green" | "amber" | "blue" | "red"; children: ReactNode }) {
  return <span className={"pill " + tone}>{children}</span>;
}

/** A small ? that shows its text on hover or keyboard focus. Keeps long explanations out of the page. */
export function Tip({ text }: { text: string }) {
  return <span className="tip" tabIndex={0} role="note" aria-label={text} data-tip={text}>?</span>;
}

export function Metric({ label, value, foot }: { label: string; value: ReactNode; foot?: ReactNode }) {
  return (
    <div className="card">
      <div className="metriclabel">{label}</div>
      <div className="metricvalue">{value}</div>
      <div className="metricfoot">{foot}</div>
    </div>
  );
}

export function Bar({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <>
      <div className="activityline"><span>{label}</span><b>{value} / {max}</b></div>
      <div className="progress"><span style={{ width: `${pct}%` }} /></div>
    </>
  );
}

export function SectionHead({ title, desc, children }: { title?: string; desc?: string; children?: ReactNode }) {
  return (
    <div className="sectionhead">
      <div>{title ? <div className="h2">{title}</div> : null}{desc ? <div className="desc" style={title ? undefined : { marginTop: 0 }}>{desc}</div> : null}</div>
      {children}
    </div>
  );
}

/** Plain words and a colour for where a person is in the conversation. */
export const PERSON_STATUS: Record<string, { text: string; tone: "" | "green" | "amber" | "blue" | "red" }> = {
  new: { text: "Not contacted", tone: "" },
  claimed: { text: "Picked", tone: "" },
  drafted: { text: "Note ready", tone: "blue" },
  invited: { text: "Asked", tone: "blue" },
  connected: { text: "Said yes", tone: "green" },
  messaged: { text: "Talking", tone: "green" },
  replied: { text: "Replied", tone: "amber" },
  closed: { text: "Closed", tone: "" },
  stopped: { text: "Stopped", tone: "red" },
};

export function StatusPill({ status }: { status: string }) {
  const s = PERSON_STATUS[status] || { text: status, tone: "" as const };
  return <Pill tone={s.tone}>{s.text}</Pill>;
}

export const fmtDate = (d: any) => (d ? new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "");
export const fmtTime = (d: any) => (d ? new Date(d).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
