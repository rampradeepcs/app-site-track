"use client";

/**
 * One mestry's tender: the money first, then the book behind it.
 *
 * Day sheets are the site's daily labour report and out-turn in one; bills
 * are the weekly payment list; rates are the agreement. The day sheets show
 * which bill carried them, because "was Tuesday paid?" is the question that
 * starts most arguments with a mestry.
 */

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { ScreenHeader } from "@/components/shell";
import { CallLink, Chip, EmptyState, Fact, Facts, Segmented } from "@/components/ui";
import { IArrowR, IClipboard, IDownload, IEdit, ILock, IPlus, IWallet } from "@/components/WfIcons";
import { canManageTenders } from "@/lib/access";
import { confirmDestructive } from "@/lib/confirm";
import { fmtDateLong, fmtDateShort, fmtWeekday } from "@/lib/format";
import { fmtINR } from "@/lib/payroll";
import { downloadExcel } from "@/lib/reports";
import { useWorkforce } from "@/lib/store";
import { DayStatusChip } from "@/components/tenders/DaySheet";
import {
  CATEGORY_SHORT,
  REGISTER_HEADERS,
  dayStatus,
  billForLog,
  billsForTender,
  dayTotals,
  lineDays,
  logsForTender,
  rateItemOf,
  registerRows,
  tenderSummary,
} from "@/lib/tenders";
import type { TenderBill, TenderDayLog, WorkTender } from "@/lib/types";

type Tab = "days" | "bills" | "rates";

export default function TenderPage() {
  return (
    <Suspense fallback={null}>
      <TenderScreen />
    </Suspense>
  );
}

function TenderScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const { state, setTenderStatus } = useWorkforce();
  const tender = state.workTenders.find((t) => t.id === params.get("id"));
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) || "days");
  const mayManage = canManageTenders(state, state.session?.userId);

  const logs = useMemo(() => (tender ? logsForTender(state, tender.id) : []), [state, tender]);
  const bills = useMemo(() => (tender ? billsForTender(state, tender.id) : []), [state, tender]);
  const sum = useMemo(() => (tender ? tenderSummary(state, tender) : null), [state, tender]);

  if (!tender || !sum) {
    return (
      <div>
        <ScreenHeader back="/manager/tenders" title="Tender" sub="Not found" />
        <p className="wf-card2 mx-4 px-4 py-8 text-center text-sm text-[var(--wf-muted)]">
          This tender no longer exists.
        </p>
      </div>
    );
  }
  const project = state.projects.find((p) => p.id === tender.projectId);
  const closed = tender.status === "closed";

  const exportRegister = () =>
    downloadExcel(
      `${tender.code}-${tender.mestryName}-labour-register`,
      "Labour register",
      REGISTER_HEADERS,
      registerRows(tender, logs),
      `${tender.code} · ${tender.mestryName} · ${project?.name ?? ""}`,
    );

  return (
    <div>
      <ScreenHeader
        back="/manager/tenders"
        title={tender.mestryName}
        sub={`${tender.code} · ${tender.natureOfWork || project?.name || ""}`}
        action={
          mayManage ? (
            <button className="wf-btn wf-btn-ghost wf-btn-sm" onClick={() => router.push(`/manager/tenders/edit?id=${tender.id}`)}>
              <IEdit size={15} /> Edit
            </button>
          ) : undefined
        }
      />

      <div className="flex flex-col gap-3 px-4 pb-10">
        {closed ? (
          <p className="wf-card2 flex items-center gap-2 px-3.5 py-2.5 text-[0.8rem] text-[var(--wf-muted)]">
            <ILock size={15} /> Closed — no new days can be recorded.
          </p>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <Stat label="Out-turn to date" value={sum.outturn} />
          <Stat label="NMR to date" value={sum.nmr} />
          <Stat label="Approved, unbilled" value={sum.unbilled} tone={sum.unbilled > 0 ? "amber" : undefined} />
          <Stat label={`Retention held (${tender.retentionPct}%)`} value={sum.retentionHeld} />
          <Stat label="Paid" value={sum.paid} tone="green" />
          <Stat label="Approved, unpaid" value={sum.due} tone={sum.due > 0 ? "red" : undefined} />
        </div>

        {mayManage && !closed ? (
          <div className="grid grid-cols-2 gap-2">
            <Link href={`/manager/tender/day?tender=${tender.id}`} className="wf-btn wf-btn-primary">
              <IPlus size={16} /> Add day
            </Link>
            <Link href={`/manager/tender/bill?tender=${tender.id}`} className="wf-btn wf-btn-ghost">
              <IWallet size={16} /> New bill
            </Link>
          </div>
        ) : null}

        <Segmented
          ariaLabel="Tender view"
          size="sm"
          value={tab}
          onChange={setTab}
          options={[
            { value: "days", label: `Day sheets (${sum.days})` },
            { value: "bills", label: `Bills (${bills.length})` },
            { value: "rates", label: "Rates" },
          ]}
        />

        {tab === "days" ? (
          <>
            {sum.awaiting > 0 ? (
              <p className="rounded-xl bg-[var(--wf-violet-soft)] px-3 py-2 text-[0.8rem] text-[var(--wf-violet)]">
                {sum.awaiting} day sheet{sum.awaiting > 1 ? "s" : ""} from the mestry waiting for sign-off. Only
                approved days go on a bill.
              </p>
            ) : null}
            {logs.length === 0 ? (
              <EmptyState
                surface="inset"
                icon={<IClipboard size={22} />}
                title="No days recorded yet."
                body="Each day: heads by category with their timings, and the quantities built."
              />
            ) : (
              <>
                {logs.map((l) => (
                  <DayCard key={l.id} tender={tender} log={l} bill={billForLog(state, l.id)} />
                ))}
                <button className="wf-btn wf-btn-ghost" onClick={exportRegister}>
                  <IDownload size={15} /> Export labour register (.xlsx)
                </button>
              </>
            )}
          </>
        ) : null}

        {tab === "bills" ? (
          bills.length === 0 ? (
            <EmptyState
              surface="inset"
              icon={<IWallet size={22} />}
              title="No bills yet."
              body={
                sum.unbilled > 0
                  ? `${fmtINR(Math.round(sum.unbilled))} of recorded work is waiting to be billed.`
                  : "Record some days, then bill the period."
              }
            />
          ) : (
            bills.map((b) => <BillCard key={b.id} bill={b} />)
          )
        ) : null}

        {tab === "rates" ? <Rates tender={tender} /> : null}

        <div className="wf-card2 px-3.5 py-3">
          <Facts>
            <Fact label="Project" value={project?.name} />
            <Fact label="Phone" value={tender.mestryPhone ? <CallLink phone={tender.mestryPhone} /> : undefined} />
            <Fact label="Address" value={tender.mestryAddress} />
            <Fact
              label="Mestry login"
              value={tender.mestryUserId ? state.users.find((u) => u.id === tender.mestryUserId)?.name ?? "Linked" : "Office keeps his book"}
            />
            <Fact
              label="Site engineer"
              value={tender.siteEngineerId ? state.users.find((u) => u.id === tender.siteEngineerId)?.name : "None — manager approves directly"}
            />
            <Fact
              label="Period"
              value={
                tender.startDate
                  ? `${fmtDateLong(tender.startDate)}${tender.endDate ? ` – ${fmtDateLong(tender.endDate)}` : " onwards"}`
                  : undefined
              }
            />
            <Fact label="Deductions" value={`Retention ${tender.retentionPct}% · TDS ${tender.tdsPct}%`} />
            <Fact label="NMR day" value={`${tender.dayHours} hours`} />
          </Facts>
          {tender.notes ? (
            <p className="mt-2 text-[0.78rem] leading-relaxed text-[var(--wf-muted)]">{tender.notes}</p>
          ) : null}
        </div>

        {mayManage ? (
          <button
            className={`wf-btn ${closed ? "wf-btn-ghost" : "wf-btn-quiet"}`}
            onClick={() =>
              closed
                ? setTenderStatus(tender.id, "active")
                : confirmDestructive(
                    `Close ${tender.code} (${tender.mestryName})?\n\nNo new days can be recorded. Bills already made stay as they are, and it can be reopened.`,
                    () => setTenderStatus(tender.id, "closed"),
                  )
            }
          >
            {closed ? "Reopen tender" : "Close tender"}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "amber" | "green" | "red" }) {
  const color = tone ? `var(--wf-${tone})` : undefined;
  return (
    <div className="wf-card2 min-w-0 px-3 py-2.5">
      <p className="truncate text-[1.05rem] font-bold tabular-nums" style={{ color }}>
        {fmtINR(Math.round(value))}
      </p>
      <p className="truncate text-[0.68rem] text-[var(--wf-muted)]">{label}</p>
    </div>
  );
}

/** Nothing for a full day; "½" for a half; otherwise the fraction. */
function dayMark(days: number): string {
  if (Math.abs(days - 1) < 0.01) return "";
  if (Math.abs(days - 0.5) < 0.01) return " (½ day)";
  return ` (${days.toFixed(2)} day)`;
}

function DayCard({ tender, log, bill }: { tender: WorkTender; log: TenderDayLog; bill?: TenderBill }) {
  const t = dayTotals(tender, log);
  const locked = !!bill && bill.status !== "draft";
  return (
    <Link
      href={`/manager/tender/day?tender=${tender.id}&id=${log.id}`}
      className="wf-card2 flex flex-col gap-2 px-3.5 py-3 transition hover:border-[var(--wf-line-strong)]"
    >
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">
            {fmtWeekday(log.date)}, {fmtDateShort(log.date)}
          </span>
          <span className="block truncate text-[0.72rem] text-[var(--wf-muted)]">
            {t.persons} persons ·{" "}
            {log.labour
              .map((l) => `${CATEGORY_SHORT[l.category] ?? l.category} ${l.persons}${l.basis === "nmr" ? " NMR" : ""}${dayMark(lineDays(tender, l))}`)
              .join(" · ")}
          </span>
        </span>
        {dayStatus(log) !== "approved" ? <DayStatusChip log={log} /> : null}
        {bill ? (
          <Chip tone={locked ? "neutral" : "blue"}>
            {locked ? <ILock size={11} /> : null} Bill {bill.number}
          </Chip>
        ) : null}
        <IArrowR size={15} className="shrink-0 text-[var(--wf-faint)]" />
      </div>
      {log.work.length ? (
        <div className="flex flex-wrap gap-1.5">
          {log.work.map((w) => {
            const it = rateItemOf(tender, w.rateItemId);
            return (
              <span key={w.id} className="rounded-lg bg-[var(--wf-fill-2)] px-2 py-0.5 text-[0.7rem]">
                {it?.description ?? "Item"} <b className="tabular-nums">{w.qty}</b> {it?.unit}
              </span>
            );
          })}
        </div>
      ) : null}
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[0.72rem]">
        <span>
          <span className="text-[var(--wf-muted)]">Out-turn </span>
          <b className="tabular-nums">{fmtINR(t.outturn)}</b>
        </span>
        <span>
          <span className="text-[var(--wf-muted)]">NMR </span>
          <b className="tabular-nums">{fmtINR(t.nmr)}</b>
        </span>
        {t.outturn > 0 && t.rateLabourAtWages > 0 ? (
          <span
            className="ml-auto tabular-nums"
            style={{ color: t.difference >= 0 ? "var(--wf-green)" : "var(--wf-red)" }}
            title="Out-turn less what the rate-work heads would cost on day wages"
          >
            {t.difference >= 0 ? "+" : "−"}
            {fmtINR(Math.abs(t.difference))} vs wages
          </span>
        ) : null}
      </div>
    </Link>
  );
}

function BillCard({ bill }: { bill: TenderBill }) {
  const tone = bill.status === "paid" ? "green" : bill.status === "approved" ? "amber" : "blue";
  return (
    <Link
      href={`/manager/tender/bill?tender=${bill.tenderId}&id=${bill.id}`}
      className="wf-card2 flex items-center gap-3 px-3.5 py-3 transition hover:border-[var(--wf-line-strong)]"
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="font-semibold">Bill {bill.number}</span>
          <Chip tone={tone}>{bill.status === "approved" ? "Approved · unpaid" : bill.status === "paid" ? "Paid" : "Draft"}</Chip>
        </span>
        <span className="mt-0.5 block truncate text-[0.72rem] text-[var(--wf-muted)]">
          {fmtDateShort(bill.from)} – {fmtDateShort(bill.to)} · {bill.dayLogIds.length} days
        </span>
      </span>
      <span className="text-right">
        <span className="block font-semibold tabular-nums">{fmtINR(bill.payable)}</span>
        <span className="block text-[0.66rem] text-[var(--wf-faint)]">payable</span>
      </span>
      <IArrowR size={15} className="shrink-0 text-[var(--wf-faint)]" />
    </Link>
  );
}

function Rates({ tender }: { tender: WorkTender }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="wf-card2 overflow-hidden">
        <p className="border-b border-[var(--wf-line)] px-3.5 py-2 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-[var(--wf-muted)]">
          Rate work
        </p>
        {tender.rateItems.length === 0 ? (
          <p className="px-3.5 py-3 text-sm text-[var(--wf-muted)]">None — this tender is NMR only.</p>
        ) : (
          tender.rateItems.map((r) => (
            <div key={r.id} className="flex items-baseline justify-between gap-3 border-b border-[var(--wf-line)] px-3.5 py-2 last:border-0">
              <span className="text-[0.86rem]">{r.description}</span>
              <span className="tabular-nums text-[0.86rem] font-semibold">
                {fmtINR(r.rate)}
                <span className="font-normal text-[var(--wf-muted)]"> / {r.unit}</span>
              </span>
            </div>
          ))
        )}
      </div>
      <div className="wf-card2 overflow-hidden">
        <p className="border-b border-[var(--wf-line)] px-3.5 py-2 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-[var(--wf-muted)]">
          NMR day wages · {tender.dayHours} h day
        </p>
        {tender.wageRates.length === 0 ? (
          <p className="px-3.5 py-3 text-sm text-[var(--wf-muted)]">None — this tender is rate work only.</p>
        ) : (
          tender.wageRates.map((w) => (
            <div key={w.id} className="flex items-baseline justify-between gap-3 border-b border-[var(--wf-line)] px-3.5 py-2 last:border-0">
              <span className="text-[0.86rem]">{w.category}</span>
              <span className="tabular-nums text-[0.86rem] font-semibold">
                {fmtINR(w.dayRate)}
                <span className="font-normal text-[var(--wf-muted)]"> / day</span>
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
