"use client";
import { useAct } from "./act";
import { Tip } from "./bits";

/** Message style: connection notes, messages, follow-ups and comments are written in lowercase (names keep their capitals). Posts are not changed. */
export default function LowercaseToggle({ on }: { on: boolean }) {
  const { run, err, busy } = useAct();
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <button className={"toggle" + (on ? " on" : "")} role="switch" aria-checked={on} aria-label="Write messages in lowercase" disabled={busy} onClick={() => run("set_limits", { style_lowercase: !on })} />
      {err ? <span className="err">{err}</span> : null}
      <Tip text="On: the start of each sentence and the word I are lowercase in connection notes, first messages, follow-ups and comments. Names and capitalised words in the middle of a sentence stay as they are. Posts keep normal capitals. Replies to people are always written by you." />
    </span>
  );
}
