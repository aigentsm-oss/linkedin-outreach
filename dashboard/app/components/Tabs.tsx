"use client";
import { useState, type ReactNode } from "react";

/** Browser-style tabs: click a name, its panel opens in place. The first tab is open at the start. */
export default function Tabs({ tabs }: { tabs: { name: string; node: ReactNode }[] }) {
  const [i, setI] = useState(0);
  return (
    <>
      <div className="toolbar" role="tablist" style={{ marginBottom: 15, flexWrap: "wrap" }}>
        {tabs.map((t, k) => (
          <button key={t.name} role="tab" aria-selected={k === i} className={"btn" + (k === i ? " primary" : "")} onClick={() => setI(k)}>{t.name}</button>
        ))}
      </div>
      <div role="tabpanel">{tabs[i].node}</div>
    </>
  );
}
