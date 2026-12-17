#!/usr/bin/env python3
"""
fleet.py - the only way Claude Code talks to the fleet database.

Stdlib only, like the rest of the pack. Needs two environment variables, which
belong to the project and not to any Claude account:

  FLEET_API_URL   https://your-dashboard.vercel.app
  FLEET_TOKEN     the bearer token set in Vercel

Because state lives in the database and the instructions live in git, any
Claude account that has these two variables can pick up exactly where another
left off.

Usage
  python fleet.py ping
  python fleet.py context --slug a          (writes .fleet-work/a/voice.md, recent-posts.md, profile.json)
  python fleet.py voice-set --slug a --name "Asha Rao" --file voice.md
  python fleet.py status [--slug a]
  python fleet.py import-csv people.csv --source "march-list"
  python fleet.py claim --slug a --n 10
  python fleet.py queue-draft  --slug a --prospect 12 --kind invite --file note.txt
  python fleet.py queue-post   --slug a --theme pricing --type proof --hook 17 --file post.txt [--slot 2030-01-07T13:15:00Z] [--first-comment c.txt]
  python fleet.py queue-comment --slug a --author "Jane Doe" --ref "post url" --file c.txt
  python fleet.py due --slug a
  python fleet.py find --slug a "meera"      (match a pasted reply to one of this profile's prospects)
  python fleet.py reply --prospect 12
  python fleet.py metrics --post 5 --impressions 1200 --reactions 40 --comments 7 --saves 3
  python fleet.py score draft.txt
  python fleet.py raw ACTION --file payload.json
"""
import argparse
import csv
import json
import os
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
DETECT = os.path.normpath(os.path.join(HERE, "..", "skills", "li-human", "detect.py"))


def die(msg, code=1):
    print(json.dumps({"error": msg}), file=sys.stderr)
    sys.exit(code)


def load_env_file():
    """Fallback for FLEET_API_URL / FLEET_TOKEN: a git-ignored <repo>/.env.fleet file.
    Real environment variables always win. The file belongs to the machine, not to a Claude
    account, so switching accounts needs no re-setup."""
    path = os.path.normpath(os.path.join(HERE, "..", ".env.fleet"))
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8-sig") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k, v = k.strip(), v.strip().strip('"').strip("'")
            if k in ("FLEET_API_URL", "FLEET_TOKEN") and not os.environ.get(k):
                os.environ[k] = v


def api(action, **payload):
    load_env_file()
    base = os.environ.get("FLEET_API_URL", "").rstrip("/")
    token = os.environ.get("FLEET_TOKEN", "")
    if not base or not token:
        die("set FLEET_API_URL and FLEET_TOKEN, or put them in .env.fleet in the repo root (see README.md)")
    if not base.startswith("https://") and not base.startswith("http://localhost") and not base.startswith("http://127.0.0.1"):
        die("FLEET_API_URL must be https (or localhost for tests)")
    req = urllib.request.Request(
        base + "/api/fleet",
        data=json.dumps({"action": action, **payload}).encode("utf-8"),
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + token, "User-Agent": "linkedin-fleet-cli/1"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        try:
            msg = json.load(e).get("error", "")
        except Exception:
            msg = ""
        print(json.dumps({"error": msg or f"HTTP {e.code}", "http": e.code}), file=sys.stderr)
        sys.exit(2)
    except urllib.error.URLError as e:
        die(f"cannot reach {base}: {e.reason}")


def read(path):
    # utf-8-sig: Windows PowerShell and Notepad write a BOM that would break json.loads.
    with open(path, encoding="utf-8-sig") as f:
        return f.read().strip("\n")


def human_score(text, short=False):
    """Score with the real li-human detector. The model never supplies this number."""
    with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8") as t:
        t.write(text)
        tmp = t.name
    try:
        p = subprocess.run([sys.executable, "-I", DETECT, tmp, "--json"], capture_output=True, text=True, encoding="utf-8")
        try:
            data = json.loads(p.stdout)
            if short:
                # detect.py will not judge rhythm, specificity or voice under ~24 words, then starts
                # judging at 25 and marks a normal note down for having no digits. Short messages are
                # scored on the checks that apply to them: invisible/typographic fingerprint and stock words.
                checks = data.get("checks", {})
                vals = [float(v["score"]) for k, v in checks.items() if k.upper().startswith(("FINGERPRINT", "SLOP"))]
                if vals:
                    return min(vals)
            return float(data["human_score"])
        except Exception:
            die("detect.py failed: " + (p.stderr or p.stdout)[:300])
    finally:
        os.unlink(tmp)


def out(obj):
    print(json.dumps(obj, indent=2, default=str))


COLS = {
    "url": ["url", "linkedin", "linkedin_url", "linkedin url", "profile", "profile_url", "profile url", "linkedin profile"],
    "name": ["name", "full name", "full_name", "fullname"],
    "company": ["company", "company name", "organization", "organisation", "employer"],
    "role": ["role", "title", "job title", "position", "headline"],
    "hook": ["hook", "reason", "note", "notes", "context"],
}


def import_csv(args):
    with open(args.file, encoding="utf-8-sig", newline="") as f:
        rd = csv.DictReader(f)
        heads = {(h or "").strip().lower(): h for h in (rd.fieldnames or [])}
        pick = {k: next((heads[c] for c in cands if c in heads), None) for k, cands in COLS.items()}
        if not pick["url"]:
            die("no LinkedIn URL column found. Looked for: " + ", ".join(COLS["url"]) + ". Columns present: " + ", ".join(heads))
        used = {c for c in pick.values() if c}
        rows = []
        for r in rd:
            row = {k: (r.get(c) or "").strip() if c else "" for k, c in pick.items()}
            if not row["name"] and ("first name" in heads or "first_name" in heads):
                fn = r.get(heads.get("first name") or heads.get("first_name")) or ""
                ln = r.get(heads.get("last name") or heads.get("last_name") or "") or ""
                row["name"] = (fn + " " + ln).strip()
            for h, orig in heads.items():
                if orig not in used and (r.get(orig) or "").strip():
                    row[h.replace(" ", "_")] = r[orig].strip()
            rows.append(row)
    total = {"received": 0, "inserted": 0, "already_in_database": 0, "duplicates_in_file": 0, "invalid_urls": 0}
    for i in range(0, len(rows), 500):
        res = api("import_prospects", rows=rows[i:i + 500], source=args.source or os.path.basename(args.file))
        for k in total:
            total[k] += res.get(k, 0)
    out({"columns_mapped": {k: v for k, v in pick.items() if v}, **total})


def context(slug):
    """Write one profile's working files to .fleet-work/<slug>/ so the core skills can read
    them instead of the single-profile ~/.claude/linkedin/ folder. Nothing global is touched."""
    res = api("profile_get", slug=slug)
    p = res["profile"]
    root = os.path.normpath(os.path.join(HERE, "..", ".fleet-work", slug))
    os.makedirs(root, exist_ok=True)
    voice = p.get("voice") or ""
    with open(os.path.join(root, "voice.md"), "w", encoding="utf-8") as f:
        f.write(voice if voice.strip() else "# voice.md\n\n(empty: run /li-fleet-onboard for this profile before drafting)\n")
    recent = res.get("recent_posts") or []
    with open(os.path.join(root, "recent-posts.md"), "w", encoding="utf-8") as f:
        f.write("# Recent posts for this profile (do not repeat these angles)\n\n")
        for r in recent:
            f.write(f"- [{r['status']}] {r['post_type']} / {r['theme']}: {r['first_line']}\n")
    meta = {k: p.get(k) for k in ("slug", "name", "sells", "audience", "themes", "timezone", "score", "outreach_unlock", "daily_invite_cap", "weekly_post_target")}
    with open(os.path.join(root, "profile.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)
    rules = res.get("rules") or ""
    with open(os.path.join(root, "house-rules.md"), "w", encoding="utf-8") as f:
        f.write(rules)
    out({"READ_FIRST": "house-rules.md: follow these rules in everything you write", "house_rules": rules,
         "dir": root, "files": ["house-rules.md", "voice.md", "recent-posts.md", "profile.json"], "profile": meta, "voice_empty": not voice.strip()})


def main():
    ap = argparse.ArgumentParser(description="LinkedIn fleet client")
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("ping")
    sub.add_parser("rules")
    p = sub.add_parser("context"); p.add_argument("--slug", required=True)
    p = sub.add_parser("voice-set"); p.add_argument("--slug", required=True); p.add_argument("--name", required=True); p.add_argument("--file", required=True)
    p = sub.add_parser("status"); p.add_argument("--slug")
    p = sub.add_parser("import-csv"); p.add_argument("file"); p.add_argument("--source")
    p = sub.add_parser("claim"); p.add_argument("--slug", required=True); p.add_argument("--n", type=int, default=10)
    p = sub.add_parser("due"); p.add_argument("--slug", required=True)
    p = sub.add_parser("find"); p.add_argument("--slug", required=True); p.add_argument("query")
    p = sub.add_parser("reply"); p.add_argument("--prospect", type=int); p.add_argument("--url"); p.add_argument("--note", default=""); p.add_argument("--text", default="", help="the prospect's message, shown to the owner in the reply box")
    p = sub.add_parser("queue-draft")
    p.add_argument("--slug", required=True); p.add_argument("--prospect", type=int, required=True)
    p.add_argument("--kind", required=True, choices=["invite", "dm1", "fu1", "fu2"]); p.add_argument("--file", required=True)
    p = sub.add_parser("queue-post")
    p.add_argument("--slug", required=True); p.add_argument("--theme", required=True)
    p.add_argument("--type", required=True, choices=["proof", "opinion", "teach", "story", "offer", "carousel"])
    p.add_argument("--hook", type=int); p.add_argument("--file", required=True); p.add_argument("--slot"); p.add_argument("--first-comment")
    p = sub.add_parser("queue-comment")
    p.add_argument("--slug", required=True); p.add_argument("--kind", default="comment", choices=["comment", "reply"])
    p.add_argument("--author", default=""); p.add_argument("--ref", default=""); p.add_argument("--file", required=True)
    p = sub.add_parser("approved-posts"); p.add_argument("--slug", required=True)
    p = sub.add_parser("posted")
    p.add_argument("--slug", required=True); p.add_argument("--post", type=int, required=True); p.add_argument("--url", default="")
    p = sub.add_parser("metrics")
    p.add_argument("--post", type=int, required=True)
    for m in ("impressions", "reactions", "comments", "saves", "reposts", "clicks"):
        p.add_argument("--" + m, type=int)
    p = sub.add_parser("score"); p.add_argument("file"); p.add_argument("--short", action="store_true", help="score as a short message (invisible characters and stock words only)")
    p = sub.add_parser("raw"); p.add_argument("action"); p.add_argument("--file", help="JSON payload file, or - for stdin")

    a = ap.parse_args()

    if a.cmd == "ping":
        out({"ok": True, "overlap": api("status")["overlap"]})
    elif a.cmd == "rules":
        print(api("house_rules")["rules"])
    elif a.cmd == "context":
        context(a.slug)
    elif a.cmd == "voice-set":
        out(api("profile_upsert", slug=a.slug, name=a.name, voice=read(a.file)))
    elif a.cmd == "status":
        out(api("status", slug=a.slug) if a.slug else api("status"))
    elif a.cmd == "import-csv":
        import_csv(a)
    elif a.cmd == "claim":
        out(api("claim", slug=a.slug, n=a.n))
    elif a.cmd == "due":
        out(api("due_followups", slug=a.slug))
    elif a.cmd == "find":
        out(api("find_prospect", slug=a.slug, q=a.query))
    elif a.cmd == "reply":
        if not a.prospect and not a.url:
            die("give --prospect or --url")
        out(api("record_reply", prospect_id=a.prospect, url=a.url, note=a.note, inbound=a.text))
    elif a.cmd == "queue-draft":
        text = read(a.file)
        out(api("queue_draft", slug=a.slug, prospect_id=a.prospect, kind=a.kind, body=text, humanizer_score=human_score(text, short=True)))
    elif a.cmd == "queue-post":
        text = read(a.file)
        out(api("queue_post", slug=a.slug, theme=a.theme, post_type=a.type, hook_id=a.hook, body=text,
                first_comment=read(a.first_comment) if a.first_comment else "", slot_at=a.slot, humanizer_score=human_score(text)))
    elif a.cmd == "queue-comment":
        text = read(a.file)
        out(api("queue_engagement", slug=a.slug, kind=a.kind, target_author=a.author, target_ref=a.ref, body=text, humanizer_score=human_score(text, short=True)))
    elif a.cmd == "approved-posts":
        out(api("approved_posts", slug=a.slug))
    elif a.cmd == "posted":
        out(api("record_posted", slug=a.slug, post_id=a.post, post_url=a.url))
    elif a.cmd == "metrics":
        m = {k: getattr(a, k) for k in ("impressions", "reactions", "comments", "saves", "reposts", "clicks") if getattr(a, k) is not None}
        out(api("record_metrics", post_id=a.post, metrics=m))
    elif a.cmd == "score":
        print(human_score(read(a.file), short=a.short))
    elif a.cmd == "raw":
        payload = json.loads(sys.stdin.read() if a.file == "-" else read(a.file)) if a.file else {}
        out(api(a.action, **payload))


if __name__ == "__main__":
    main()
