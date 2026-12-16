"use client";
import { useEffect, useRef, useState } from "react";
// @ts-ignore react-dom ships no types in this project (no @types/react-dom); the module exists at runtime
import { createRoot } from "react-dom/client";

type Opts = { title: string; message?: string; input?: boolean; placeholder?: string; ok?: string; danger?: boolean };

function Box({ o, done }: { o: Opts; done: (v: string | null) => void }) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") done(null); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [done]);
  return (
    <div className="dlg-back" onMouseDown={(e) => { if (e.target === e.currentTarget) done(null); }}>
      <div className="dlg" role="dialog" aria-modal="true" aria-label={o.title}>
        <div className="dlg-title">{o.title}</div>
        {o.message ? <div className="dlg-msg">{o.message}</div> : null}
        {o.input ? <input ref={ref} className="field" value={text} placeholder={o.placeholder} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") done(text); }} /> : null}
        <div className="dlg-row">
          <button className="btn" onClick={() => done(null)}>Cancel</button>
          <button className={"btn " + (o.danger ? "danger" : "primary")} autoFocus={!o.input} onClick={() => done(o.input ? text : "")}>{o.ok || "OK"}</button>
        </div>
      </div>
    </div>
  );
}

function show(o: Opts): Promise<string | null> {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const done = (v: string | null) => { root.unmount(); host.remove(); resolve(v); };
    root.render(<Box o={o} done={done} />);
  });
}

/** A centred "are you sure" box in place of the browser's own pop-up. Resolves true on OK. */
export async function askConfirm(title: string, message?: string, ok = "OK", danger = false) { return (await show({ title, message, ok, danger })) !== null; }

/** A centred box with one text line. Resolves to the text (may be empty), or null when cancelled. */
export function askText(title: string, message?: string, placeholder?: string, ok = "OK") { return show({ title, message, placeholder, ok, input: true }); }
