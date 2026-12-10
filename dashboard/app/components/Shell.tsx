"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

export type Note = { kind: string; text: string; href: string; at: string; urgent: boolean };

const WORKSPACE = [
  { href: "/", label: "Overview", ico: "▦" },
  { href: "/people", label: "People", ico: "♙" },
  { href: "/inbox", label: "Conversations", ico: "✉" },
  { href: "/approvals", label: "Approvals", ico: "✓", badge: true },
  { href: "/followups", label: "Follow-ups", ico: "◷" },
  { href: "/performance", label: "Performance", ico: "▥" },
];
const MANAGE = [
  { href: "/profiles", label: "Profiles", ico: "◎" },
  { href: "/accounts", label: "Accounts", ico: "⌘" },
  { href: "/settings", label: "Settings", ico: "⚙" },
];
const TITLES: Record<string, string> = {
  "/": "Overview", "/people": "People", "/inbox": "Conversations", "/approvals": "Approvals", "/followups": "Follow-ups",
  "/performance": "Performance", "/profiles": "Profiles", "/accounts": "Accounts", "/settings": "Settings",
};

const fmt = (d: string) => new Date(d).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export default function Shell({ pending, notes, children }: { pending: number; notes: Note[]; children: ReactNode }) {
  const path = usePathname() || "/";
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  const base = "/" + (path.split("/")[1] || "");
  const title = TITLES[base] || "Overview";
  const on = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  const unread = notes.filter((n) => n.urgent).length;
  const link = (i: { href: string; label: string; ico: string; badge?: boolean }) => (
    <Link key={i.href} href={i.href} className={"nav" + (on(i.href) ? " active" : "")} aria-current={on(i.href) ? "page" : undefined} title={i.label}>
      <span className="ico" aria-hidden="true">{i.ico}</span>
      <span className="navtext">{i.label}{i.badge && pending > 0 ? <span className="pill amber">{pending}</span> : null}</span>
    </Link>
  );
  return (
    <div className="app">
      <aside className={"sidebar" + (collapsed ? " collapsed" : "")}>
        <div className="brand"><div className="brandmark">F</div><div className="brandcopy"><div className="brandname">Fleet Control</div><div className="brandsub">Outreach workspace</div></div></div>
        <div className="navlabel">WORKSPACE</div>
        {WORKSPACE.map(link)}
        <div className="navlabel">MANAGE</div>
        {MANAGE.map(link)}
        <button className="nav collapsebtn" onClick={() => setCollapsed(!collapsed)}><span className="ico" aria-hidden="true">{collapsed ? "⇥" : "⇤"}</span><span className="navtext collapseword">Collapse sidebar</span></button>
        <div className="userbox"><div className="avatar">YO</div><div className="usercopy"><b>You</b><small>Workspace owner</small></div></div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div className="top-left">
            <button className="hamb" onClick={() => setCollapsed(!collapsed)} title="Show or hide the sidebar" aria-label="Show or hide the sidebar">☰</button>
            <div><div className="eyebrow">FLEET CONTROL / {title.toUpperCase()}</div><h1 className="pagetitle">{title}</h1></div>
          </div>
          <div className="topright">
            <div className="notice">
              <button className="iconbtn" onClick={() => setOpen(!open)} aria-label="Notifications" aria-expanded={open}>♧{unread > 0 ? <span className="dot" /> : null}</button>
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
