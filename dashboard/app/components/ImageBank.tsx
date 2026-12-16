"use client";
import { useRef, useState } from "react";
import { callUi, useAct } from "./act";
import { Pill } from "./bits";
import { askConfirm } from "./dialog";

type Img = { id: number; name: string; bytes: number; used_at: string | null };

const toBase64 = (f: File) => new Promise<string>((ok, bad) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(",")[1] || "");
  r.onerror = () => bad(new Error("could not read the file"));
  r.readAsDataURL(f);
});

/** This profile's own pictures. They are never shown to or used by another profile. */
export default function ImageBank({ slug, name, images }: { slug: string; name: string; images: Img[] | null }) {
  const { run, router, err, busy } = useAct();
  const pick = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState("");
  const [working, setWorking] = useState(false);

  if (images === null) return <div className="card" style={{ marginTop: 15 }}><div className="cardtitle">Picture bank</div><div className="sub">The database needs one small update before pictures can be added. Ask Claude to run it.</div></div>;

  const unused = images.filter((i) => !i.used_at).length;

  async function upload(files: FileList | null) {
    if (!files || !files.length) return;
    setWorking(true); setMsg("");
    let ok = 0; const bad: string[] = [];
    for (const f of Array.from(files)) {
      try { await callUi("image_upload", { slug, name: f.name, mime: f.type, data: await toBase64(f) }); ok++; }
      catch (e: any) { bad.push(`${f.name}: ${e.message}`); }
    }
    setWorking(false);
    setMsg(`${ok} added.${bad.length ? " Not added: " + bad.join("; ") : ""}`);
    if (pick.current) pick.current.value = "";
    router.refresh();
  }

  return (
    <div className="card" style={{ marginTop: 15 }}>
      <div className="cardtitle">Picture bank for {name} <Pill tone={unused >= 3 ? "green" : "amber"}>{unused} unused</Pill></div>
      <div className="sub" style={{ marginBottom: 10 }}>
        Pictures here are only used for {name}&apos;s posts, and each one goes on one post only. Add many at once (PNG, JPG or WEBP, up to 3 MB each).
        {unused < 3 ? " Running low: when the bank is empty a post goes out with text only." : ""}
      </div>
      <input ref={pick} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => upload(e.target.files)} />
      <button className="btn primary" disabled={working || busy} onClick={() => pick.current?.click()}>{working ? "Adding…" : "Add pictures"}</button>
      {msg ? <div className="sub" style={{ marginTop: 8 }}>{msg}</div> : null}
      {err ? <div className="err">{err}</div> : null}
      {images.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(120px,1fr))", gap: 10, marginTop: 12 }}>
          {images.map((i) => (
            <div key={i.id} style={{ opacity: i.used_at ? 0.55 : 1 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/images/${i.id}`} alt={i.name} style={{ width: "100%", height: 96, objectFit: "cover", borderRadius: 8 }} />
              <div className="sub" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
                <span>{i.used_at ? "Used" : "Unused"}</span>
                <button type="button" className="btn" disabled={busy} onClick={async () => { if (await askConfirm("Remove this picture?", "It leaves the bank for good and will not be used in a post.", "Remove", true)) run("image_delete", { id: i.id }); }}>Remove</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
