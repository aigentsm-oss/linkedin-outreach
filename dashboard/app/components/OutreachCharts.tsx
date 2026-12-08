import type { ReactNode } from "react";

export function pct(n: number, d: number) { return d > 0 ? Math.round((n / d) * 100) : 0; }

/** Small trend badge: this 7 days vs the 7 before. */
export function Trend({ cur, prev }: { cur: number; prev: number }) {
  if (cur === 0 && prev === 0) return <span className="trend flat">no change</span>;
  const diff = prev === 0 ? 100 : Math.round(((cur - prev) / prev) * 100);
  return <span className={"trend " + (diff > 0 ? "up" : diff < 0 ? "down" : "flat")}>{diff > 0 ? "▲" : diff < 0 ? "▼" : "•"} {Math.abs(diff)}% vs last week</span>;
}

export function Kpi({ label, value, sub, trend }: { label: string; value: ReactNode; sub?: string; trend?: ReactNode }) {
  return (
    <div className="kpi">
      <div className="kpilabel">{label}</div>
      <div className="kpivalue">{value}</div>
      <div className="kpisub">{trend}{sub ? <span className="muted"> {sub}</span> : null}</div>
    </div>
  );
}

type Day = { day: string; invites: number; messages: number; replies: number };

/** Stacked bars (invites + messages sent) with a daily-limit line and replies as a green line. */
export function SendChart({ data, cap }: { data: Day[]; cap: number }) {
  const W = 640, H = 190, padL = 30, padB = 22, top = 10;
  const max = Math.max(cap, ...data.map((d) => d.invites + d.messages), ...data.map((d) => d.replies), 5);
  const bw = (W - padL) / data.length;
  const y = (v: number) => top + (H - top - padB) * (1 - v / max);
  const line = data.map((d, i) => `${padL + i * bw + bw / 2},${y(d.replies)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Sends and replies per day">
      {[0, 0.5, 1].map((t) => <g key={t}><line x1={padL} x2={W} y1={y(max * t)} y2={y(max * t)} stroke="currentColor" opacity=".12" /><text x="0" y={y(max * t) + 4} fontSize="10" fill="currentColor" opacity=".6">{Math.round(max * t)}</text></g>)}
      {data.map((d, i) => {
        const x = padL + i * bw + bw * 0.18, w = bw * 0.64;
        return (
          <g key={d.day}>
            <rect x={x} y={y(d.invites)} width={w} height={Math.max(0, y(0) - y(d.invites))} rx="3" fill="#0a66c2"><title>{d.day}: {d.invites} invites</title></rect>
            <rect x={x} y={y(d.invites + d.messages)} width={w} height={Math.max(0, y(d.invites) - y(d.invites + d.messages))} rx="3" fill="#7c3aed"><title>{d.day}: {d.messages} messages</title></rect>
            {(data.length <= 14 || i % 3 === 0) && <text x={x + w / 2} y={H - 6} fontSize="9" textAnchor="middle" fill="currentColor" opacity=".6">{d.day.slice(5)}</text>}
          </g>
        );
      })}
      <line x1={padL} x2={W} y1={y(cap)} y2={y(cap)} stroke="#b3261e" strokeDasharray="5 4" strokeWidth="1.5" />
      <polyline points={line} fill="none" stroke="#16794a" strokeWidth="2.4" strokeLinejoin="round" />
      {data.map((d, i) => <circle key={d.day} cx={padL + i * bw + bw / 2} cy={y(d.replies)} r="3" fill="#16794a"><title>{d.day}: {d.replies} replies</title></circle>)}
    </svg>
  );
}

export function Funnel({ steps }: { steps: { label: string; n: number }[] }) {
  const top = Math.max(steps[0]?.n || 0, ...steps.map((s) => s.n), 1);
  return (
    <div className="funnel">
      {steps.map((s, i) => {
        const prev = i === 0 ? null : steps[i - 1].n;
        return (
          <div className="fstep" key={s.label}>
            <div className="fhead"><b>{s.label}</b><span><b>{s.n}</b>{prev !== null && <span className="muted"> · {pct(s.n, prev)}% of previous step</span>}</span></div>
            <div className="ftrack"><i style={{ width: `${Math.max(2, (s.n / top) * 100)}%` }} /></div>
          </div>
        );
      })}
    </div>
  );
}
