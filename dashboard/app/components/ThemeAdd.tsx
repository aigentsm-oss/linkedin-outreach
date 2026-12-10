"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ThemeAdd({ slug, themes }: { slug: string; themes: string[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(""); const [err, setErr] = useState("");
  async function add(theme: string) {
    setBusy(theme); setErr("");
    const r = await fetch("/api/ui", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "theme_add", slug, theme }) });
    const j = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) { setErr(j.error || "Something went wrong"); return; }
    router.refresh();
  }
  if (themes.length === 0) return <p className="muted">No more suggestions. This sender already owns the maximum or every suggestion is taken.</p>;
  return (
    <div>
      {err && <p className="health bad">{err}</p>}
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        {themes.map((t) => <button key={t} className="chip" disabled={busy === t} onClick={() => add(t)}>+ {t}</button>)}
      </div>
    </div>
  );
}
