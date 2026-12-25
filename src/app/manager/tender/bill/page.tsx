"use client";

/**
 * A bill for one mestry — the weekly payment list, one line worked through.
 *
 *   Out-turn + NMR                 gross
 *   − retention (5%)               payment
 *   − advance − other deductions   net
 *   − TDS (1%)                     payable
 *
 * A draft is figured live from the days it carries. Approving freezes the
 * figures and locks the days, so the paper the mestry signed and the screen
 * agree for good.
 */

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { ScreenHeader } from "@/components/shell";
import { Chip, EmptyState, Field, FormError, SectionTitle } from "@/components/ui";
import { ICheck, IClipboard, IDownload, ITrash } from "@/components/WfIcons";
import { canManageTenders } from "@/lib/access";
import { DELETE_BILL, confirmDestructive } from "@/lib/confirm";
import { fmtDateLong, fmtDateShort, fmtWeekday } from "@/lib/format";
import { fmtINR } from "@/lib/payroll";
import { downloadExcel } from "@/lib/reports";
import { useWorkforce } from "@/lib/store";
import {
  type BillFigures,
  billFigures,
  billableLogs,
  isAwaiting,
  dayTotals,
  nextBillNumber,
  nextBillPeriod,
  storedFigures,
  sumDays,
} from "@/lib/tenders";
import type { TenderBill, WorkTender } from "@/lib/types";

export default function BillPage() {
  return (
    <Suspense fallback={null}>
      <BillScreen />
    </Suspense>
  );
}

function BillScreen() {
  const params = useSearchParams();
  const { state } = useWorkforce();
  const tender = state.workTenders.find((t) => t.id === params.get("tender"));
  const id = params.get("id");
  const bill = id ? state.tenderBills.find((b) => b.id === id) : undefined;
  if (!tender || (id && !bill)) {
    return (
      <div>
        <ScreenHeader back="/manager/tenders" title="Bill" sub="Not found" />
        <p className="wf-card2 mx-4 px-4 py-8 text-center text-sm text-[var(--wf-muted)]">This bill no longer exists.</p>
      </div>
    );
  }
  return bill && bill.status !== "draft" ? (
    <BillRecord tender={tender} bill={bill} />
  ) : (
    <BillDraft key={bill?.id ?? "new"} tender={tender} editing={bill} />
  );
}

/* --------------------------------------------------------------- draft */

function BillDraft({ tender, editing }: { tender: WorkTender; editing?: TenderBill }) {
  const router = useRouter();
  const { state, saveBill, deleteBill } = useWorkforce();
  const backTo = `/manager/tender?id=${tender.id}&tab=bills`;
  const start = editing ?? nextBillPeriod(state, tender.id);
  const [from, setFrom] = useState(start.from);
  const [to, setTo] = useState(start.to);
  const days = useMemo(
    () => billableLogs(state, tender.id, from, to, editing?.id),
    [state, tender.id, from, to, editing?.id],
  );
  const [picked, setPicked] = useState<Set<string>>(
    () => new Set(editing ? editing.dayLogIds : billableLogs(state, tender.id, start.from, start.to).map((l) => l.id)),
  );
  const [advance, setAdvance] = useState(editing?.advance ? String(editing.advance) : "");
  const [other, setOther] = useState(editing?.otherDeductions ? String(editing.otherDeductions) : "");
  const [otherNote, setOtherNote] = useState(editing?.otherNote ?? "");
  const [error, setError] = useState<string | null>(null);

  const chosen = days.filter((l) => picked.has(l.id));
  const pending = state.tenderDayLogs.filter(
    (l) => l.tenderId === tender.id && l.date >= from && l.date <= to && isAwaiting(l),
  ).length;
  const fig = billFigures(tender, sumDays(tender, chosen), {
    advance: Number(advance) || 0,
    otherDeductions: Number(other) || 0,
  });
  const number = editing?.number ?? nextBillNumber(state, tender.id);

  const changePeriod = (f: string, t: string) => {
    setFrom(f);
    setTo(t);
    // A new period means a new set of days; all of them, until told otherwise.
    setPicked(new Set(billableLogs(state, tender.id, f, t, editing?.id).map((l) => l.id)));
  };

  const save = (approve: boolean) => {
    if (!from || !to || to < from) return setError("The period ends before it starts.");
    const res = saveBill(
      {
        tenderId: tender.id,
        from,
        to,
        dayLogIds: chosen.map((l) => l.id),
        advance: Number(advance) || 0,
        otherDeductions: Number(other) || 0,
        otherNote,
        approve,
      },
      editing?.id,
    );
    if (!res.ok || !res.bill) return setError(res.reason ?? "Could not save the bill.");
    router.replace(backTo);
  };

  return (
    <div>
      <ScreenHeader
        back={backTo}
        title={`Bill ${number}${editing ? " · draft" : ""}`}
        sub={`${tender.mestryName} · ${tender.code}`}
        action={
          <button className="wf-btn wf-btn-ghost wf-btn-sm" onClick={() => save(false)} disabled={!chosen.length}>
            Save draft
          </button>
        }
      />
      <div className="flex flex-col gap-3.5 px-4 pb-10">
        <div className="grid grid-cols-2 gap-2.5">
          <Field label="From">
            <input type="date" className="wf-input" value={from} onChange={(e) => changePeriod(e.target.value, to)} />
          </Field>
          <Field label="To">
            <input type="date" className="wf-input" value={to} onChange={(e) => changePeriod(from, e.target.value)} />
          </Field>
        </div>

        <section>
          <SectionTitle>
            Days ({chosen.length} of {days.length})
          </SectionTitle>
          {pending > 0 ? (
            <p className="mb-2 rounded-xl bg-[var(--wf-violet-soft)] px-3 py-2 text-[0.76rem] text-[var(--wf-violet)]">
              {pending} day sheet{pending > 1 ? "s" : ""} in this period still waiting for sign-off — not included
              until approved.
            </p>
          ) : null}
          {days.length === 0 ? (
            <EmptyState
              surface="inset"
              icon={<IClipboard size={22} />}
              title="No unbilled days in this period."
              body="Widen the dates, or record the days first."
            />
          ) : (
            <div className="wf-card2 overflow-hidden">
              {days.map((l) => {
                const t = dayTotals(tender, l);
                const on = picked.has(l.id);
                return (
                  <label
                    key={l.id}
                    className="flex cursor-pointer items-center gap-3 border-b border-[var(--wf-line)] px-3.5 py-2.5 last:border-0"
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[var(--wf-fg)]"
                      checked={on}
                      onChange={() =>
                        setPicked((p) => {
                          const n = new Set(p);
                          if (on) n.delete(l.id);
                          else n.add(l.id);
                          return n;
                        })
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[0.86rem] font-semibold">
                        {fmtWeekday(l.date).slice(0, 3)}, {fmtDateShort(l.date)}
                      </span>
                      <span className="block text-[0.7rem] text-[var(--wf-muted)]">{t.persons} persons</span>
                    </span>
                    <span className="text-right text-[0.72rem] tabular-nums">
                      <span className="block font-semibold">{fmtINR(t.outturn + t.nmr)}</span>
                      <span className="block text-[var(--wf-faint)]">
                        {t.outturn ? `OT ${fmtINR(Math.round(t.outturn))}` : ""}
                        {t.outturn && t.nmr ? " · " : ""}
                        {t.nmr ? `NMR ${fmtINR(Math.round(t.nmr))}` : ""}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </section>

        <section>
          <SectionTitle>Deductions</SectionTitle>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Advance paid">
              <input
                className="wf-input tabular-nums"
                inputMode="decimal"
                placeholder="₹0"
                value={advance}
                onChange={(e) => setAdvance(e.target.value.replace(/[^\d.]/g, ""))}
              />
            </Field>
            <Field label="Other deductions">
              <input
                className="wf-input tabular-nums"
                inputMode="decimal"
                placeholder="₹0"
                value={other}
                onChange={(e) => setOther(e.target.value.replace(/[^\d.]/g, ""))}
              />
            </Field>
          </div>
          {Number(other) > 0 ? (
            <input
              className="wf-input mt-2"
              placeholder="What for — tools lost, material recovered…"
              value={otherNote}
              onChange={(e) => setOtherNote(e.target.value)}
            />
          ) : null}
        </section>

        <Figures tender={tender} fig={fig} />

        {error ? <FormError>{error}</FormError> : null}

        <button className="wf-btn wf-btn-primary" disabled={!chosen.length} onClick={() => save(true)}>
          <ICheck size={16} /> Approve bill · {fmtINR(fig.payable)}
        </button>
        <p className="-mt-1.5 text-center text-[0.7rem] text-[var(--wf-faint)]">
          Approving fixes the figures and locks these days.
        </p>
        {editing ? (
          <button
            className="wf-btn wf-btn-danger-text"
            onClick={() =>
              confirmDestructive(DELETE_BILL, () => {
                deleteBill(editing.id);
                router.replace(backTo);
              })
            }
          >
            <ITrash size={15} /> Delete draft
          </button>
        ) : null}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- record */

function BillRecord({ tender, bill }: { tender: WorkTender; bill: TenderBill }) {
  const { state, setBillStatus } = useWorkforce();
  const mayManage = canManageTenders(state, state.session?.userId);
  const fig = storedFigures(bill);
  const project = state.projects.find((p) => p.id === tender.projectId);
  const days = state.tenderDayLogs
    .filter((l) => bill.dayLogIds.includes(l.id))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const approver = state.users.find((u) => u.id === bill.approvedBy);

  const exportBill = () => {
    const headers = [
      "S. No",
      "Name / day",
      "Out-turn (₹)",
      "NMR (₹)",
      `Retention ${bill.retentionPct}% (₹)`,
      "Payment (₹)",
      "Other deductions (₹)",
      "Advance (₹)",
      "Net payment (₹)",
      `TDS ${bill.tdsPct}% (₹)`,
      "Payable amount (₹)",
      "Remarks",
    ];
    const rows: Array<Array<string | number>> = days.map((l, i) => {
      const t = dayTotals(tender, l);
      return [i + 1, `${l.date} (${fmtWeekday(l.date).slice(0, 3)})`, t.outturn, t.nmr, "", "", "", "", "", "", "", l.remarks ?? ""];
    });
    rows.push([
      "",
      `${tender.mestryName} — bill ${bill.number}`,
      fig.outturn,
      fig.nmr,
      fig.retention,
      fig.payment,
      fig.otherDeductions,
      fig.advance,
      fig.net,
      fig.tds,
      fig.payable,
      bill.otherNote ?? "",
    ]);
    downloadExcel(
      `${tender.code}-${tender.mestryName}-bill-${bill.number}`,
      "Weekly payment list",
      headers,
      rows,
      `${project?.name ?? ""} · ${tender.code} · ${bill.from} to ${bill.to} · ${bill.status}`,
    );
  };

  return (
    <div>
      <ScreenHeader
        back={`/manager/tender?id=${tender.id}&tab=bills`}
        title={`Bill ${bill.number}`}
        sub={`${tender.mestryName} · ${fmtDateShort(bill.from)} – ${fmtDateShort(bill.to)}`}
      />
      <div className="flex flex-col gap-3.5 px-4 pb-10">
        <div className="flex items-center gap-2">
          <Chip tone={bill.status === "paid" ? "green" : "amber"}>{bill.status === "paid" ? "Paid" : "Approved · unpaid"}</Chip>
          <span className="text-[0.72rem] text-[var(--wf-muted)]">
            {bill.status === "paid" && bill.paidAt
              ? `Paid ${fmtDateLong(bill.paidAt)}`
              : bill.approvedAt
                ? `Approved ${fmtDateLong(bill.approvedAt)}${approver ? ` by ${approver.name}` : ""}`
                : ""}
          </span>
        </div>

        <Figures tender={tender} fig={fig} pct={{ retention: bill.retentionPct, tds: bill.tdsPct }} note={bill.otherNote} />

        <section>
          <SectionTitle>Days on this bill ({days.length})</SectionTitle>
          <div className="wf-card2 overflow-hidden">
            {days.map((l) => {
              const t = dayTotals(tender, l);
              return (
                <div key={l.id} className="flex items-center gap-3 border-b border-[var(--wf-line)] px-3.5 py-2.5 last:border-0">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.86rem] font-semibold">
                      {fmtWeekday(l.date).slice(0, 3)}, {fmtDateShort(l.date)}
                    </span>
                    <span className="block text-[0.7rem] text-[var(--wf-muted)]">{t.persons} persons</span>
                  </span>
                  <span className="text-[0.8rem] font-semibold tabular-nums">{fmtINR(t.outturn + t.nmr)}</span>
                </div>
              );
            })}
          </div>
        </section>

        {mayManage && bill.status === "approved" ? (
          <>
            <button
              className="wf-btn wf-btn-primary"
              onClick={() =>
                confirmDestructive(
                  `Mark bill ${bill.number} paid?\n\n${fmtINR(bill.payable)} to ${tender.mestryName}.`,
                  () => setBillStatus(bill.id, "paid"),
                )
              }
            >
              <ICheck size={16} /> Mark paid · {fmtINR(bill.payable)}
            </button>
            <button className="wf-btn wf-btn-quiet" onClick={() => setBillStatus(bill.id, "draft")}>
              Back to draft
            </button>
          </>
        ) : null}
        <button className="wf-btn wf-btn-ghost" onClick={exportBill}>
          <IDownload size={15} /> Export payment list (.xlsx)
        </button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- figures */

function Figures({
  tender,
  fig,
  pct,
  note,
}: {
  tender: WorkTender;
  fig: BillFigures;
  pct?: { retention: number; tds: number };
  note?: string;
}) {
  const ret = pct?.retention ?? tender.retentionPct;
  const tds = pct?.tds ?? tender.tdsPct;
  return (
    <div className="wf-card2 flex flex-col gap-1.5 px-3.5 py-3 text-[0.84rem]">
      <Line label="Out-turn (rate work)" value={fig.outturn} />
      <Line label="NMR (day wages)" value={fig.nmr} />
      <Line label="Gross" value={fig.gross} strong rule />
      <Line label={`Less retention ${ret}%`} value={-fig.retention} />
      <Line label="Payment" value={fig.payment} strong rule />
      {fig.advance ? <Line label="Less advance" value={-fig.advance} /> : null}
      {fig.otherDeductions ? <Line label={`Less other${note ? ` — ${note}` : ""}`} value={-fig.otherDeductions} /> : null}
      {fig.advance || fig.otherDeductions ? <Line label="Net payment" value={fig.net} strong rule /> : null}
      <Line label={`Less TDS ${tds}% on gross`} value={-fig.tds} />
      <div className="mt-1 flex items-baseline justify-between gap-3 rounded-xl bg-[var(--wf-fill-2)] px-3 py-2">
        <span className="font-semibold">Payable to mestry</span>
        <span
          className="text-[1.15rem] font-bold tabular-nums"
          style={{ color: fig.payable < 0 ? "var(--wf-red)" : undefined }}
        >
          {fmtINR(fig.payable)}
        </span>
      </div>
    </div>
  );
}

function Line({ label, value, strong, rule }: { label: string; value: number; strong?: boolean; rule?: boolean }) {
  return (
    <div
      className={`flex items-baseline justify-between gap-3 ${rule ? "border-t border-[var(--wf-line)] pt-1.5" : ""}`}
    >
      <span className={`min-w-0 truncate ${strong ? "font-semibold" : "text-[var(--wf-muted)]"}`}>{label}</span>
      <span className={`tabular-nums ${strong ? "font-bold" : "font-semibold"}`}>
        {value < 0 ? "− " : ""}
        {fmtINR(Math.abs(value))}
      </span>
    </div>
  );
}
