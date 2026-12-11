"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

export type Note = { kind: string; text: string; href: string; at: string; urgent: boolean };
export type SideProfile = { slug: string; name: string; tone: "ok" | "warn" | "bad"; text: string; replies: number };

const PATHS: Record<string, ReactNode> = {
  overview: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  people: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><circle cx="17.5" cy="9" r="2.5" /><path d="M17 14.2c2.6.2 4.5 2 4.5 5" /></>,
  inbox: <path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z" />,
  approvals: <><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.7 2.7L16 9.5" /></>,
  followups: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  performance: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  profiles: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></>,
  accounts: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  settings: <><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></>,
  collapse: <path d="m11 17-5-5 5-5M18 17l-5-5 5-5" />,
  expand: <path d="m13 17 5-5-5-5M6 17l5-5-5-5" />,
  bell: <><path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" /></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
};

export function Icon({ name }: { name: string }) {
  return <svg className="svgico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>;
}

type Item = { href: string; label: string; icon: string; badge?: "approvals" | "replies" };
const WORKSPACE: Item[] = [
  { href: "/", label: "Overview", icon: "overview" },
  { href: "/people", label: "People", icon: "people" },
  { href: "/inbox", label: "Conversations", icon: "inbox", badge: "replies" },
  { href: "/approvals", label: "Approvals", icon: "approvals", badge: "approvals" },
  { href: "/followups", label: "Follow-ups", icon: "followups" },
  { href: "/performance", label: "Performance", icon: "performance" },
];
const MANAGE: Item[] = [
  { href: "/profiles", label: "Profiles", icon: "profiles" },
  { href: "/accounts", label: "Accounts", icon: "accounts" },
  { href: "/settings", label: "Settings", icon: "settings" },
];
const TITLES: Record<string, string> = {
  "/": "Overview", "/people": "People", "/inbox": "Conversations", "/approvals": "Approvals", "/followups": "Follow-ups",
  "/performance": "Performance", "/profiles": "Profiles", "/accounts": "Accounts", "/settings": "Settings",
};

const fmt = (d: string) => new Date(d).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";

export default function Shell({ pending, replies, profiles, auto, notes, children }: { pending: number; replies: number; profiles: SideProfile[]; auto: boolean; notes: Note[]; children: ReactNode }) {
  const path = usePathname() || "/";
  const [sideOpen, setSideOpen] = useState(true);
  const [mobile, setMobile] = useState(false);
  const [open, setOpen] = useState(false);
  const base = "/" + (path.split("/")[1] || "");
  const title = TITLES[base] || "Overview";
  const on = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  const unread = notes.filter((n) => n.urgent).length;
  const count = (b?: Item["badge"]) => (b === "approvals" ? pending : b === "replies" ? replies : 0);
  const toggleMenu = () => { if (typeof window !== "undefined" && window.innerWidth <= 900) setMobile(!mobile); else setSideOpen(!sideOpen); };

  const link = (i: Item) => {
    const n = count(i.badge);
    return (
      <Link key={i.href} href={i.href} className={"nav" + (on(i.href) ? " active" : "")} aria-current={on(i.href) ? "page" : undefined} title={i.label} onClick={() => setMobile(false)}>
        <span className="ico"><Icon name={i.icon} />{n > 0 ? <span className="icodot" /> : null}</span>
        <span className="navtext">{i.label}{n > 0 ? <span className={"navbadge" + (i.badge === "replies" ? " hot" : "")}>{n}</span> : null}</span>
      </Link>
    );
  };

  return (
    <div className="app">
      <aside className={"sidebar" + (!sideOpen ? " hidden" : "") + (mobile ? " open" : "")} aria-label="Main menu">
        <div className="brand"><div className="brandmark">F</div><div className="brandcopy"><div className="brandname">Fleet Control</div><div className="brandsub">Outreach workspace</div></div></div>

        <div className="navlabel">WORKSPACE</div>
        {WORKSPACE.map(link)}

        <div className="navlabel">YOUR PROFILES</div>
        {profiles.length === 0 && <Link href="/profiles" className="nav" onClick={() => setMobile(false)}><span className="ico"><Icon name="profiles" /></span><span className="navtext">Add your first profile</span></Link>}
        {profiles.map((p) => (
          <Link key={p.slug} href={`/profiles/${p.slug}`} className={"nav prof" + (path === `/profiles/${p.slug}` ? " active" : "")} title={`${p.name}: ${p.text}`} onClick={() => setMobile(false)}>
            <span className="ico"><span className="profav">{initials(p.name)}<i className={"statusdot " + p.tone} /></span></span>
            <span className="navtext"><span className="profname">{p.name}</span>{p.replies > 0 ? <span className="navbadge hot">{p.replies}</span> : null}</span>
          </Link>
        ))}

        <div className="navlabel">MANAGE</div>
        {MANAGE.map(link)}

        <Link href="/settings" className="autochip" title="Change in Settings" onClick={() => setMobile(false)}>
          <i className={"statusdot " + (auto ? "ok" : "warn")} />
          <span className="autotext"><b>{auto ? "Auto-approve is on" : "Auto-approve is off"}</b><small>{auto ? "The machine approves its own work" : "You approve everything"}</small></span>
        </Link>

        <div className="userbox"><div className="avatar">YO</div><div className="usercopy"><b>You</b><small>Workspace owner</small></div></div>
      </aside>
      {mobile && <div className="scrim" onClick={() => setMobile(false)} />}

      <main className="main">
        <header className="topbar">
          <div className="top-left">
            <button className="hamb" onClick={toggleMenu} title="Show or hide the menu" aria-label="Show or hide the menu"><Icon name="menu" /></button>
            <div><div className="eyebrow">FLEET CONTROL / {title.toUpperCase()}</div><h1 className="pagetitle">{title}</h1></div>
          </div>
          <div className="topright">
            <div className="notice">
              <button className="iconbtn" onClick={() => setOpen(!open)} aria-label="What needs you" aria-expanded={open}><Icon name="bell" />{unread > 0 ? <span className="dot" /> : null}</button>
              <div className={"noticepanel" + (open ? " open" : "")}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}><b>What needs you</b><span className="pill">{unread}</span></div>
                {notes.length === 0 && <div className="sub" style={{ padding: "10px 2px" }}>Nothing needs you right now.</div>}
                {notes.map((n, i) => (
                  <Link key={i} href={n.href} className={"noticeitem" + (n.urgent ? " unread" : "")} onClick={() => setOpen(false)}>
                    {n.text}<div className="sub" suppressHydrationWarning>{fmt(n.at)}</div>
                  </Link>
                ))}
              </div>
            </div>
            <Link href="/settings" className="iconbtn" style={{ display: "grid", placeItems: "center", fontSize: 12, fontWeight: 700 }} aria-label="Settings">YO</Link>
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}
