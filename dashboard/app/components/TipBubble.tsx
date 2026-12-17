"use client";
import { useState } from "react";
// @ts-expect-error @types/react-dom is not installed; the portal lets the bubble escape clipped and blurred cards
import { createPortal } from "react-dom";

const W = 260;

/** The ? and its bubble. The bubble is fixed to the screen and kept inside it, so no card edge can cut it off or cover it. */
export default function TipBubble({ text }: { text: string }) {
  const [at, setAt] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  function show(el: HTMLElement) {
    const r = el.getBoundingClientRect();
    const left = Math.min(Math.max(8, r.left + r.width / 2 - W / 2), window.innerWidth - W - 8);
    // not enough room below: open upward
    setAt(r.bottom + 150 > window.innerHeight ? { left, bottom: window.innerHeight - r.top + 8 } : { left, top: r.bottom + 8 });
  }
  return (
    <span className="tip" tabIndex={0} role="note" aria-label={text}
      onMouseEnter={(e) => show(e.currentTarget)} onFocus={(e) => show(e.currentTarget)}
      onMouseLeave={() => setAt(null)} onBlur={() => setAt(null)}>
      ?
      {at ? createPortal(<span className="tipbox" style={{ left: at.left, top: at.top, bottom: at.bottom, width: W }}>{text}</span>, document.body) : null}
    </span>
  );
}
