"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/Button";
import { TextField } from "@/components/forms/Field";
import { Badge, Card, CardHeader, Modal, Notice, PageHeader, SelectField } from "@/components/dashboard/ui";
import { RULE_LABEL } from "@/features/interview/proctoring/integrity";
import type { ProctorCode } from "@/features/questionnaire/useProctor";
import {
  adminApi, downloadCsv, useIsAdmin,
  type AdminInterview, type AdminInterviewDetail, type AdminLog, type AdminOverview, type AdminUser, type AdminUserDetail,
} from "@/services/admin";

type Tab = "overview" | "users" | "interviews" | "logs";

const EVENT_LABEL: Record<string, string> = {
  signup: "Signed up", login: "Signed in", login_failed: "Failed sign-in", interview_started: "Interview started",
  interview_completed: "Interview completed", interview_abandoned: "Interview abandoned", proctoring_saved: "Proctoring log saved",
  resume_analyzed: "Resume analysed",
};
const EVENT_TONE: Record<string, "ok" | "warn" | "bad" | "info" | "neutral"> = {
  login_failed: "bad", interview_abandoned: "warn", proctoring_saved: "info", interview_completed: "ok", signup: "ok",
};

const when = (value?: string | null) => (value ? new Date(value).toLocaleString() : "—");
const day = (value?: string | null) => (value ? new Date(value).toLocaleDateString() : "—");
const num = (value: number | null | undefined, suffix = "") => (value == null ? "—" : `${value}${suffix}`);
const minutes = (ms: number) => `${Math.round(ms / 60000)} min`;
const ruleLabel = (code: string) => RULE_LABEL[code as ProctorCode] ?? code;

function integrityTone(score: number | null): "ok" | "warn" | "bad" | "neutral" {
  if (score == null) return "neutral";
  return score >= 80 ? "ok" : score >= 50 ? "warn" : "bad";
}

function metaText(log: AdminLog): string {
  const m = log.meta;
  const parts: string[] = [];
  if (m.role) parts.push(String(m.role));
  if (m.target_role) parts.push(`role: ${m.target_role}`);
  if (m.match_score != null) parts.push(`match ${m.match_score}%`);
  if (m.predicted_role) parts.push(`looks like ${m.predicted_role}`);
  if (m.overall != null) parts.push(`score ${m.overall}`);
  if (m.duration_ms != null) parts.push(minutes(Number(m.duration_ms)));
  if (m.warnings != null) parts.push(`${m.warnings} warnings`);
  if (m.integrity != null) parts.push(`integrity ${m.integrity}`);
  if (m.terminated) parts.push("terminated");
  return parts.join(" · ");
}

/* ---------- small charts (plain SVG, theme colours) ---------- */

function Bars({ values, labels, label, color = "--c-cobalt" }: { values: number[]; labels: string[]; label: string; color?: string }) {
  const w = 640, h = 180, pad = 24;
  const max = Math.max(1, ...values);
  const bw = (w - pad * 2) / Math.max(values.length, 1);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" role="img" aria-label={label}>
      <line x1={pad} x2={w - pad} y1={h - pad} y2={h - pad} stroke="rgb(var(--c-line))" />
      {values.map((v, i) => {
        const bh = ((h - pad * 2) * v) / max;
        return (
          <g key={i}>
            <title>{`${labels[i]}: ${v}`}</title>
            <rect x={pad + i * bw + bw * 0.15} y={h - pad - bh} width={bw * 0.7} height={Math.max(bh, v ? 2 : 0)} rx="2" fill={`rgb(var(${color}))`} opacity="0.85" />
          </g>
        );
      })}
      <text x={pad} y={14} fontSize="11" fill="rgb(var(--c-mute))">max {max}</text>
      <text x={pad} y={h - 6} fontSize="11" fill="rgb(var(--c-mute))">{labels[0]?.slice(5)}</text>
      <text x={w - pad} y={h - 6} fontSize="11" textAnchor="end" fill="rgb(var(--c-mute))">{labels.at(-1)?.slice(5)}</text>
    </svg>
  );
}

function HBars({ rows, empty }: { rows: { label: string; value: number; tone?: string }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.some((r) => r.value)) return <p className="text-sm text-sub">{empty}</p>;
  return (
    <ul className="space-y-2 text-sm">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex justify-between gap-3"><span className="truncate">{r.label}</span><span className="font-mono">{r.value}</span></div>
          <div className="mt-1 h-2 overflow-hidden rounded bg-line"><div className={`h-full rounded ${r.tone ?? "bg-cobalt"}`} style={{ width: `${(100 * r.value) / max}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4">
      <p className="text-xs uppercase tracking-wide text-sub">{label}</p>
      <p className="mt-1 font-display text-3xl text-ink">{value}</p>
      {hint && <p className="mt-1 text-xs text-sub">{hint}</p>}
    </div>
  );
}

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead><tr className="border-b border-line text-xs uppercase tracking-wide text-sub">{head.map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

/* ---------- tabs ---------- */

function OverviewTab() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<AdminOverview>();
  const [error, setError] = useState("");
  useEffect(() => { setData(undefined); adminApi.overview(days).then(setData).catch((e: Error) => setError(e.message)); }, [days]);
  if (error) return <Notice tone="bad">{error}</Notice>;
  if (!data) return <p className="text-sm text-sub">Loading…</p>;
  const t = data.totals;
  const dates = data.daily.map((d) => d.date);
  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <div className="w-44"><SelectField label="Period" hideLabel value={String(days)} onChange={(e) => setDays(Number(e.target.value))}
          options={[7, 30, 90, 365].map((d) => ({ value: String(d), label: `Last ${d} days` }))} /></div>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Users" value={t.users} hint={`${t.new_users_7d} new · ${t.active_users_7d} active this week`} />
        <Stat label="Interviews" value={t.interviews} hint={`${t.completed} completed · ${t.abandoned} abandoned`} />
        <Stat label="Avg interview score" value={num(t.avg_overall)} hint={`speech ${num(t.avg_speech)} · body ${num(t.avg_body)}`} />
        <Stat label="Avg integrity" value={num(t.avg_integrity)} hint={`${t.proctored} proctored · ${t.terminated} terminated`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="Interviews per day" subtitle={`Last ${data.days} days`} /><Bars values={data.daily.map((d) => d.interviews)} labels={dates} label="Interviews per day" /></Card>
        <Card><CardHeader title="Sign-ups per day" subtitle={`Last ${data.days} days`} /><Bars values={data.daily.map((d) => d.signups)} labels={dates} label="Sign-ups per day" color="--c-coffee" /></Card>
        <Card><CardHeader title="Interview score distribution" subtitle="Completed interviews, overall score" />
          <HBars rows={data.score_distribution.map((b) => ({ label: b.band, value: b.count }))} empty="No completed interviews yet." /></Card>
        <Card><CardHeader title="Most practised roles" />
          <HBars rows={data.top_roles.map((r) => ({ label: r.role, value: r.count }))} empty="No interviews yet." /></Card>
        <Card><CardHeader title="Integrity" subtitle="Proctored interviews by band" />
          <HBars rows={[{ label: "High (80+)", value: data.integrity_bands.High, tone: "bg-ok" }, { label: "Medium (50-79)", value: data.integrity_bands.Medium, tone: "bg-warn" },
            { label: "Low (below 50)", value: data.integrity_bands.Low, tone: "bg-bad" }]} empty="No proctored interviews yet." /></Card>
        <Card><CardHeader title="Proctoring warnings" subtitle="Which rules are broken most" />
          <HBars rows={data.warning_codes.map((w) => ({ label: ruleLabel(w.code), value: w.count, tone: "bg-warn" }))} empty="No warnings recorded." /></Card>
      </div>
    </div>
  );
}

function UsersTab({ openUser }: { openUser: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const load = useCallback((skip: number) => {
    adminApi.users(q, skip).then((r) => { setTotal(r.total); setRows((old) => (skip ? old.concat(r.users) : r.users)); }).catch((e: Error) => setError(e.message));
  }, [q]);
  useEffect(() => { const t = window.setTimeout(() => load(0), 300); return () => window.clearTimeout(t); }, [load]);
  return (
    <Card>
      <CardHeader title={`Users (${total})`} action={<Button variant="outline" onClick={() => downloadCsv("oracy-users.csv", rows as unknown as Record<string, unknown>[])}>Export CSV</Button>} />
      <div className="mb-4 max-w-sm"><TextField label="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {error && <Notice tone="bad">{error}</Notice>}
      <Table head={["Name", "Email", "Joined", "Last sign-in", "Interviews", "Avg score", "Avg integrity"]}>
        {rows.map((u) => (
          <tr key={u.id} className="cursor-pointer hover:bg-paper" onClick={() => openUser(u.id)}>
            <td className="px-3 py-2 font-medium">{u.name} {u.is_admin && <Badge tone="info">admin</Badge>}</td>
            <td className="px-3 py-2">{u.email}</td>
            <td className="px-3 py-2">{day(u.created_at)}</td>
            <td className="px-3 py-2">{when(u.last_login_at)}</td>
            <td className="px-3 py-2">{u.completed}/{u.interviews}</td>
            <td className="px-3 py-2">{num(u.avg_overall)}</td>
            <td className="px-3 py-2"><Badge tone={integrityTone(u.avg_integrity)}>{num(u.avg_integrity)}</Badge></td>
          </tr>
        ))}
      </Table>
      {rows.length < total && <div className="mt-4"><Button variant="outline" onClick={() => load(rows.length)}>Load more</Button></div>}
    </Card>
  );
}

function InterviewRows({ rows, onOpen, showUser = true }: { rows: AdminInterview[]; onOpen: (id: string) => void; showUser?: boolean }) {
  return (
    <Table head={[...(showUser ? ["Candidate"] : []), "Role", "Date", "Status", "Length", "Score", "Integrity", "Warnings"]}>
      {rows.map((s) => (
        <tr key={s.id} className="cursor-pointer hover:bg-paper" onClick={() => onOpen(s.id)}>
          {showUser && <td className="px-3 py-2"><span className="font-medium">{s.user_name ?? "—"}</span><br /><span className="text-xs text-sub">{s.user_email}</span></td>}
          <td className="px-3 py-2">{s.role}</td>
          <td className="px-3 py-2">{when(s.started_at)}</td>
          <td className="px-3 py-2"><Badge tone={s.status === "complete" ? "ok" : s.status === "abandoned" ? "warn" : "neutral"}>{s.status}</Badge></td>
          <td className="px-3 py-2">{minutes(s.duration_ms)}</td>
          <td className="px-3 py-2">{num(s.overall)}</td>
          <td className="px-3 py-2"><Badge tone={integrityTone(s.integrity)}>{num(s.integrity)}</Badge></td>
          <td className="px-3 py-2">{s.warnings}{s.terminated && <> <Badge tone="bad">terminated</Badge></>}</td>
        </tr>
      ))}
    </Table>
  );
}

function InterviewsTab({ openInterview }: { openInterview: (id: string) => void }) {
  const [status, setStatus] = useState("");
  const [flagged, setFlagged] = useState(false);
  const [rows, setRows] = useState<AdminInterview[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const load = useCallback((skip: number) => {
    adminApi.interviews(status, flagged, skip).then((r) => { setTotal(r.total); setRows((old) => (skip ? old.concat(r.interviews) : r.interviews)); }).catch((e: Error) => setError(e.message));
  }, [status, flagged]);
  useEffect(() => load(0), [load]);
  return (
    <Card>
      <CardHeader title={`Interviews (${total})`} action={<Button variant="outline" onClick={() => downloadCsv("oracy-interviews.csv", rows as unknown as Record<string, unknown>[])}>Export CSV</Button>} />
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <div className="w-48"><SelectField label="Status" value={status} onChange={(e) => setStatus(e.target.value)}
          options={[{ value: "", label: "All" }, { value: "complete", label: "Completed" }, { value: "abandoned", label: "Abandoned" }, { value: "live", label: "Live now" }, { value: "created", label: "Not started" }]} /></div>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" className="accent-cobalt" checked={flagged} onChange={(e) => setFlagged(e.target.checked)} /> Only interviews with proctoring warnings</label>
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      <InterviewRows rows={rows} onOpen={openInterview} />
      {rows.length < total && <div className="mt-4"><Button variant="outline" onClick={() => load(rows.length)}>Load more</Button></div>}
    </Card>
  );
}

function LogsTab() {
  const [type, setType] = useState("");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<AdminLog[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const load = useCallback((skip: number) => {
    adminApi.logs(type, q, skip).then((r) => { setTotal(r.total); setRows((old) => (skip ? old.concat(r.logs) : r.logs)); }).catch((e: Error) => setError(e.message));
  }, [type, q]);
  useEffect(() => { const t = window.setTimeout(() => load(0), 300); return () => window.clearTimeout(t); }, [load]);
  return (
    <Card>
      <CardHeader title={`Activity log (${total})`} subtitle="Sign-ins, failed sign-ins, interviews, proctoring and resume analyses. Kept for 180 days."
        action={<Button variant="outline" onClick={() => downloadCsv("oracy-activity.csv", rows.map((r) => ({ time: r.at, event: r.type, email: r.email, details: metaText(r) })))}>Export CSV</Button>} />
      <div className="mb-4 flex flex-wrap items-end gap-4">
        <div className="w-56"><SelectField label="Event" value={type} onChange={(e) => setType(e.target.value)}
          options={[{ value: "", label: "All events" }, ...Object.entries(EVENT_LABEL).map(([value, label]) => ({ value, label }))]} /></div>
        <div className="w-72"><TextField label="Email contains" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      <Table head={["Time", "Event", "User", "Details"]}>
        {rows.map((r) => (
          <tr key={r.id}>
            <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{when(r.at)}</td>
            <td className="px-3 py-2"><Badge tone={EVENT_TONE[r.type] ?? "neutral"}>{EVENT_LABEL[r.type] ?? r.type}</Badge></td>
            <td className="px-3 py-2">{r.email ?? <span className="text-sub">anonymous</span>}</td>
            <td className="px-3 py-2 text-sub">{metaText(r)}</td>
          </tr>
        ))}
      </Table>
      {rows.length < total && <div className="mt-4"><Button variant="outline" onClick={() => load(rows.length)}>Load more</Button></div>}
    </Card>
  );
}

/* ---------- detail pop-ups ---------- */

function UserModal({ id, onClose, openInterview }: { id: string; onClose: () => void; openInterview: (id: string) => void }) {
  const [data, setData] = useState<AdminUserDetail>();
  const [error, setError] = useState("");
  useEffect(() => { adminApi.user(id).then(setData).catch((e: Error) => setError(e.message)); }, [id]);
  return (
    <Modal onClose={onClose} title={data?.user.name ?? "User"} description={data?.user.email}>
      {error && <Notice tone="bad">{error}</Notice>}
      {!data ? <p className="text-sm text-sub">Loading…</p> : (
        <div className="space-y-5 text-sm">
          <p className="text-sub">Joined {when(data.user.created_at)} · last sign-in {when(data.user.last_login_at)}</p>
          <div><h3 className="mb-2 font-medium">Interviews ({data.interviews.length})</h3>
            {data.interviews.length ? <InterviewRows rows={data.interviews} onOpen={openInterview} showUser={false} /> : <p className="text-sub">No interviews.</p>}</div>
          <div><h3 className="mb-2 font-medium">Recent activity</h3>
            <ul className="max-h-60 space-y-1 overflow-y-auto">{data.activity.map((a) => (
              <li key={a.id}><span className="mr-2 font-mono text-xs text-sub">{when(a.at)}</span>{EVENT_LABEL[a.type] ?? a.type} <span className="text-sub">{metaText(a)}</span></li>
            ))}</ul></div>
        </div>
      )}
    </Modal>
  );
}

function InterviewModal({ id, onClose }: { id: string; onClose: () => void }) {
  const [data, setData] = useState<AdminInterviewDetail>();
  const [error, setError] = useState("");
  useEffect(() => { adminApi.interview(id).then(setData).catch((e: Error) => setError(e.message)); }, [id]);
  const ts = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
  return (
    <Modal onClose={onClose} title={data ? `${data.role} · ${data.user_name ?? ""}` : "Interview"} description={data ? `${when(data.started_at)} · ${data.user_email ?? ""}` : undefined}>
      {error && <Notice tone="bad">{error}</Notice>}
      {!data ? <p className="text-sm text-sub">Loading…</p> : (
        <div className="space-y-5 text-sm">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Overall" value={num(data.overall)} /><Stat label="Speech" value={num(data.speech_score)} />
            <Stat label="Body" value={num(data.body_score)} /><Stat label="Integrity" value={num(data.integrity)} hint={data.terminated ? "terminated" : undefined} />
          </div>
          <div><h3 className="mb-2 font-medium">Proctoring warnings</h3>
            {data.proctoring?.events.length ? <ul className="space-y-1">{data.proctoring.events.map((e, i) => (
              <li key={i}><span className="mr-2 font-mono text-xs text-sub">{ts(e.at_ms)}</span><Badge tone="warn">{ruleLabel(e.code)}</Badge> {e.reason}</li>
            ))}</ul> : <p className="text-sub">{data.proctoring ? "No warnings." : "No proctoring log for this interview."}</p>}</div>
          <div><h3 className="mb-2 font-medium">Conversation</h3>
            {data.transcript.length ? <ol className="max-h-72 space-y-1 overflow-y-auto">{data.transcript.map((t, i) => (
              <li key={i}><span className="mr-2 font-mono text-xs text-sub">{ts(t.at_ms)}</span><strong>{t.speaker === "interviewer" ? "Maya" : "Candidate"}:</strong> {t.text}</li>
            ))}</ol> : <p className="text-sub">No transcript saved.</p>}</div>
        </div>
      )}
    </Modal>
  );
}

/* ---------- page ---------- */

export function AdminPage() {
  const isAdmin = useIsAdmin();
  const [tab, setTab] = useState<Tab>("overview");
  const [userId, setUserId] = useState<string | null>(null);
  const [interviewId, setInterviewId] = useState<string | null>(null);

  if (isAdmin === null) return <p className="text-sm text-sub">Checking access…</p>;
  if (!isAdmin) {
    return (
      <>
        <PageHeader title="Admin panel" />
        <Notice tone="bad">This page is for administrators. The site owner adds admin emails with the ADMIN_EMAILS setting on the server.</Notice>
      </>
    );
  }
  const tabs: [Tab, string][] = [["overview", "Overview"], ["users", "Users"], ["interviews", "Interviews"], ["logs", "Activity log"]];
  return (
    <>
      <PageHeader eyebrow={<Badge tone="info">Admin</Badge>} title="Admin panel" description="Users, interview results, proctoring integrity and the activity log." />
      <div role="tablist" aria-label="Admin sections" className="mb-6 flex flex-wrap gap-2">
        {tabs.map(([value, label]) => (
          <button key={value} role="tab" aria-selected={tab === value} type="button" onClick={() => setTab(value)}
            className={`rounded-full border px-4 py-2 text-sm font-medium transition ${tab === value ? "border-cobalt bg-cobalt text-onaccent" : "border-line text-ink/75 hover:border-cobalt"}`}>{label}</button>
        ))}
      </div>
      {tab === "overview" && <OverviewTab />}
      {tab === "users" && <UsersTab openUser={setUserId} />}
      {tab === "interviews" && <InterviewsTab openInterview={setInterviewId} />}
      {tab === "logs" && <LogsTab />}
      {userId && <UserModal id={userId} onClose={() => setUserId(null)} openInterview={(id) => { setUserId(null); setInterviewId(id); }} />}
      {interviewId && <InterviewModal id={interviewId} onClose={() => setInterviewId(null)} />}
    </>
  );
}
