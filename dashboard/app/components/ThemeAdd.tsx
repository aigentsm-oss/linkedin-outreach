"use client";
import { useAct } from "./act";

/** One click adds a suggested post theme to this profile. A theme belongs to one profile only. */
export default function ThemeAdd({ slug, themes }: { slug: string; themes: string[] }) {
  const { run, err, busy } = useAct();
  if (themes.length === 0) return <div className="sub">No more suggestions. This profile owns the most themes it can, or every suggestion is taken.</div>;
  return (
    <div>
      {err && <div className="err">{err}</div>}
      <div className="toolbar" style={{ marginBottom: 0 }}>
        {themes.map((t) => <button key={t} className="btn" disabled={busy} onClick={() => run("theme_add", { slug, theme: t })}>＋ {t}</button>)}
      </div>
    </div>
  );
}
