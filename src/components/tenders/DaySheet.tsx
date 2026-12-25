"use client";

/**
 * A day sheet read back: the crew by sub-category, the work measured, what
 * it comes to, and who has signed it — the DLR's signature row (mestry,
 * site engineer, manager) as a trail rather than three blank boxes.
 *
 * Shared by the mestry (after he submits), the site engineer checking it,
 * and the manager approving it, so all three are looking at the same thing.
 */

import { useState } from "react";
import { Chip } from "@/components/ui";
import { ICheck, IClock } from "@/components/WfIcons";
import { fmtDateShort, fmtWeekday } from "@/lib/format";
import { canManageTenders } from "@/lib/access";
import { fmtINR } from "@/lib/payroll";
import { useWorkforce } from "@/lib/store";
import {
  DAY_STATUS_META,
  dayStatus,
  dayTotals,
  fmtHHMM,
  labourCost,
  lineDays,
  lineHours,
  rateItemOf,
} from "@/lib/tenders";
import type { TenderDayLog, WorkTender, WorkforceState } from "@/lib/types";

export function DayStatusChip({ log }: { log: Pick<TenderDayLog, "status"> }) {
  const meta = DAY_STATUS_META[dayStatus(log)];
  return <Chip tone={meta.tone}>{meta.label}</Chip>;
}

const when = (ms?: number) =>
  ms
    ? new Date(ms).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";

/** Mestry → site engineer → manager, with who and when for each step done. */
export function SignOffTrail({
  state,
  tender,
  log,
}: {
  state: WorkforceState;
  tender: WorkTender;
  log: TenderDayLog;
}) {
  const nameOf = (id?: string) => (id ? state.users.find((u) => u.id === id)?.name ?? "Someone" : undefined);
  const status = dayStatus(log);
  const officeEntry = !log.submittedBy && status === "approved";
  const engineer = nameOf(tender.siteEngineerId);

  const steps: Array<{ label: string; who?: string; at?: number; done: boolean; current: boolean }> = officeEntry
    ? [{ label: "Recorded and approved by the office", who: nameOf(log.approvedBy ?? log.recordedBy), at: log.approvedAt ?? log.createdAt, done: true, current: false }]
    : [
        {
          label: "Mestry submits",
          who: nameOf(log.submittedBy) ?? tender.mestryName,
          at: log.submittedAt,
          done: !!log.submittedAt && status !== "draft" && status !== "returned",
          current: status === "draft" || status === "returned",
        },
        ...(tender.siteEngineerId
          ? [
              {
                label: "Site engineer verifies",
                who: nameOf(log.verifiedBy) ?? engineer,
                at: log.verifiedAt,
                done: !!log.verifiedAt && (status === "verified" || status === "approved"),
                current: status === "submitted",
              },
            ]
          : []),
        {
          label: "Manager approves",
          who: nameOf(log.approvedBy),
          at: log.approvedAt,
          done: status === "approved",
          current: status === "verified" || (status === "submitted" && !tender.siteEngineerId),
        },
      ];

  return (
    <div className="wf-card2 px-3.5 py-3">
      <ol className="flex flex-col gap-2.5">
        {steps.map((s) => (
          <li key={s.label} className="flex items-start gap-2.5">
            <span
              className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full"
              style={{
                background: s.done ? "var(--wf-green-soft)" : s.current ? "var(--wf-amber-soft)" : "var(--wf-fill-2)",
                color: s.done ? "var(--wf-green)" : s.current ? "var(--wf-amber)" : "var(--wf-faint)",
              }}
            >
              {s.done ? <ICheck size={12} /> : <IClock size={11} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className={`block text-[0.84rem] ${s.done || s.current ? "font-semibold" : "text-[var(--wf-muted)]"}`}>
                {s.label}
              </span>
              <span className="block text-[0.72rem] text-[var(--wf-muted)]">
                {s.done ? `${s.who ?? ""}${s.at ? ` · ${when(s.at)}` : ""}` : s.current ? `Waiting${s.who ? ` — ${s.who}` : ""}` : s.who ?? ""}
              </span>
            </span>
          </li>
        ))}
      </ol>
      {status === "returned" && log.returnNote ? (
        <p className="mt-3 rounded-xl bg-[var(--wf-red-soft)] px-3 py-2 text-[0.8rem] text-[var(--wf-red)]">
          <b>Sent back{log.returnedBy ? ` by ${nameOf(log.returnedBy)}` : ""}:</b> {log.returnNote}
        </p>
      ) : null}
    </div>
  );
}

/** The sheet itself, read-only. */
export function DaySheetSummary({ tender, log }: { tender: WorkTender; log: TenderDayLog }) {
  const t = dayTotals(tender, log);
  return (
    <div className="flex flex-col gap-3">
      <div className="wf-card2 overflow-hidden">
        <p className="flex items-baseline justify-between border-b border-[var(--wf-line)] px-3.5 py-2 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-[var(--wf-muted)]">
          <span>Crew · {fmtWeekday(log.date)}, {fmtDateShort(log.date)}</span>
          <span className="tabular-nums">{t.persons} persons</span>
        </p>
        {log.labour.length === 0 ? (
          <p className="px-3.5 py-3 text-sm text-[var(--wf-muted)]">No labour recorded.</p>
        ) : (
          log.labour.map((l) => {
            const days = lineDays(tender, l);
            return (
              <div key={l.id} className="flex items-start justify-between gap-3 border-b border-[var(--wf-line)] px-3.5 py-2 last:border-0">
                <span className="min-w-0">
                  <span className="block text-[0.86rem] font-semibold">
                    {l.category} <span className="tabular-nums">× {l.persons}</span>
                  </span>
                  <span className="block text-[0.72rem] text-[var(--wf-muted)]">
                    {fmtHHMM(l.start)} – {fmtHHMM(l.end)}
                    {l.breakMinutes ? ` · break ${l.breakMinutes}m` : ""} · {lineHours(l).toFixed(1).replace(/\.0$/, "")} h
                    {Math.abs(days - 1) < 0.01 ? "" : ` (${days.toFixed(2)} day)`}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <Chip tone={l.basis === "nmr" ? "violet" : "blue"}>{l.basis === "nmr" ? "NMR" : "Rate work"}</Chip>
                  {l.basis === "nmr" ? (
                    <span className="mt-0.5 block text-[0.72rem] font-semibold tabular-nums">{fmtINR(labourCost(tender, l))}</span>
                  ) : null}
                </span>
              </div>
            );
          })
        )}
      </div>

      {tender.rateItems.length ? (
        <div className="wf-card2 overflow-hidden">
          <p className="border-b border-[var(--wf-line)] px-3.5 py-2 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-[var(--wf-muted)]">
            Work done
          </p>
          {log.work.length === 0 ? (
            <p className="px-3.5 py-3 text-sm text-[var(--wf-muted)]">No rate work measured.</p>
          ) : (
            log.work.map((w) => {
              const it = rateItemOf(tender, w.rateItemId);
              return (
                <div key={w.id} className="flex items-start justify-between gap-3 border-b border-[var(--wf-line)] px-3.5 py-2 last:border-0">
                  <span className="min-w-0">
                    <span className="block text-[0.86rem] font-semibold">
                      {it?.description ?? "Item"} · <span className="tabular-nums">{w.qty}</span> {it?.unit}
                    </span>
                    {w.location ? <span className="block text-[0.72rem] text-[var(--wf-muted)]">{w.location}</span> : null}
                  </span>
                  <span className="shrink-0 text-[0.84rem] font-semibold tabular-nums">
                    {fmtINR(w.qty * (it?.rate ?? 0))}
                  </span>
                </div>
              );
            })
          )}
        </div>
      ) : null}

      {log.remarks ? (
        <p className="wf-card2 px-3.5 py-2.5 text-[0.82rem] text-[var(--wf-muted)]">“{log.remarks}”</p>
      ) : null}

      <div className="wf-card2 flex flex-col gap-1.5 px-3.5 py-3 text-[0.84rem]">
        <Line label="NMR (paid by the day)" value={fmtINR(t.nmr)} />
        <Line label="Out-turn (paid by the work)" value={fmtINR(t.outturn)} />
        <div className="my-1 border-t border-[var(--wf-line)]" />
        <Line label="This day's bill" value={fmtINR(t.nmr + t.outturn)} strong />
      </div>
    </div>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className={strong ? "font-semibold" : "text-[var(--wf-muted)]"}>{label}</span>
      <span className={`tabular-nums ${strong ? "text-[1rem] font-bold" : "font-semibold"}`}>{value}</span>
    </div>
  );
}

/**
 * The buttons for whoever acts next on a sheet: the site engineer verifies
 * or sends back what was submitted; a manager approves or sends back.
 * Renders nothing for anyone with no step to take.
 */
export function ReviewActions({
  tender,
  log,
  onDone,
  approve,
}: {
  tender: WorkTender;
  log: TenderDayLog;
  onDone?: () => void;
  /** Lets a screen with unsaved corrections save and approve in one go. */
  approve?: () => { ok: boolean; reason?: string };
}) {
  const { state, reviewDayLog } = useWorkforce();
  const me = state.session?.userId;
  const status = dayStatus(log);
  const manager = canManageTenders(state, me);
  const engineer = !!me && tender.siteEngineerId === me;
  const [returning, setReturning] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const canVerify = engineer && status === "submitted";
  const canApprove = manager && !canVerify && (status === "submitted" || status === "verified");
  const canReturn = !!log.submittedBy && (canVerify || canApprove);
  if (!canVerify && !canApprove) return null;

  const run = (res: { ok: boolean; reason?: string }) => {
    if (!res.ok) return setError(res.reason ?? "Could not update the sheet.");
    onDone?.();
  };

  return (
    <div className="wf-card flex flex-col gap-2.5 p-3.5">
      <p className="text-[0.82rem] font-semibold">
        {canVerify
          ? `Check ${tender.mestryName}'s crew and quantities against the site`
          : status === "submitted" && tender.siteEngineerId
            ? "Not verified yet — approving passes it without the site engineer's check"
            : "Verified — ready for your approval"}
      </p>
      {returning ? (
        <>
          <textarea
            className="wf-input"
            rows={2}
            autoFocus
            placeholder="What needs fixing — e.g. 2 masons left at 1 pm"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-label="Reason for sending back"
          />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="wf-btn wf-btn-ghost" onClick={() => setReturning(false)}>
              Cancel
            </button>
            <button type="button" className="wf-btn wf-btn-danger" onClick={() => run(reviewDayLog(log.id, "return", note))}>
              Send back
            </button>
          </div>
        </>
      ) : (
        <div className={`grid gap-2 ${canReturn ? "grid-cols-[auto_1fr]" : "grid-cols-1"}`}>
          {canReturn ? (
            <button type="button" className="wf-btn wf-btn-ghost" onClick={() => setReturning(true)}>
              Send back
            </button>
          ) : null}
          <button
            type="button"
            className="wf-btn wf-btn-primary"
            onClick={() =>
              run(canVerify ? reviewDayLog(log.id, "verify") : approve ? approve() : reviewDayLog(log.id, "approve"))
            }
          >
            <ICheck size={15} /> {canVerify ? "Verify" : "Approve"}
          </button>
        </div>
      )}
      {error ? <p className="text-[0.76rem] text-[var(--wf-red)]">{error}</p> : null}
    </div>
  );
}
