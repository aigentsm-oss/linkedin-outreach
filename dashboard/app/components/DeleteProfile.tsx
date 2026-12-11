"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { callUi } from "./act";

/**
 * Danger zone on a profile's page. Deleting asks the owner to type the profile's
 * short name, so a stray click cannot remove a sender and its history.
 */
export default function DeleteProfile({ slug, name }: { slug: string; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const ready = typed.trim().toLowerCase() === slug.toLowerCase();

  async function remove() {
    if (!ready || busy) return;
    setBusy(true); setErr("");
    try {
      await callUi("delete_profile", { slug, confirm: typed });
      router.push("/profiles");
      router.refresh();
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ marginTop: 15, borderColor: open ? "#e4b4b4" : undefined }}>
      <div className="cardtitle">Delete this profile</div>
      <div className="sub" style={{ marginTop: -4 }}>
        Removes {name}, its people, drafts, posts, stats and connected accounts. This cannot be undone.
      </div>
      {!open ? (
        <div className="toolbar" style={{ marginTop: 12 }}>
          <button type="button" className="btn" onClick={() => setOpen(true)} style={{ color: "#b42318", borderColor: "#e4b4b4" }}>
            Delete profile
          </button>
        </div>
      ) : (
        <div style={{ marginTop: 12 }}>
          <label className="sub" htmlFor={`delete-${slug}`} style={{ display: "block", marginBottom: 6 }}>
            Type <b>{slug}</b> to confirm.
          </label>
          <div className="toolbar" style={{ margin: 0 }}>
            <input
              id={`delete-${slug}`}
              className="field"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={slug}
              autoComplete="off"
              autoFocus
              style={{ maxWidth: 220 }}
            />
            <button type="button" className="btn" disabled={busy} onClick={() => { setOpen(false); setTyped(""); setErr(""); }}>
              Cancel
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={!ready || busy}
              onClick={remove}
              style={{ background: ready ? "#b42318" : undefined, borderColor: ready ? "#b42318" : undefined }}
            >
              {busy ? "Deleting..." : "Delete for good"}
            </button>
          </div>
          {err ? <div className="err">{err}</div> : null}
        </div>
      )}
    </div>
  );
}
