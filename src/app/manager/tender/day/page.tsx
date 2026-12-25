"use client";

/**
 * One mestry's day sheet — the daily labour report and the out-turn on one
 * screen, the way the site writes them in the notebook.
 *
 * Labour: category, heads, timings, and whether they are on rate work or
 * NMR. Work: what was built, how much, where. The totals underneath say what
 * the day costs on NMR, what the out-turn is worth, and how the out-turn
 * compares with the same heads on day wages.
 */

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { ScreenHeader } from "@/components/shell";
import { Field, FormError, SectionTitle, Segmented } from "@/components/ui";
import { ILock, IMinus, IPlus, IRefresh, ITrash } from "@/components/WfIcons";
import { DELETE_DAY, DISCARD_DAY, DISCARD_EDITS, confirmDestructive } from "@/lib/confirm";
import { fmtWeekday, todayISO } from "@/lib/format";
import { fmtINR } from "@/lib/payroll";
import { useWorkforce } from "@/lib/store";
import { uid } from "@/lib/supabase/sync";
import {
  billForLog,
  dayTotals,
  labourCost,
  lineDays,
  lineHours,
  logsForTender,
} from "@/lib/tenders";
import type { LabourBasis, TenderDayLog, TenderLabourLine, TenderWorkLine, WorkTender } from "@/lib/types";
import { useUnsavedGuard } from "@/lib/unsaved";
import { DayStatusChip, ReviewActions, SignOffTrail } from "@/components/tenders/DaySheet";
import { dayStatus, isAwaiting } from "@/lib/tenders";

export default function DayPage() {
  return (
    <Suspense fallback={null}>
      <DayScreen />
    </Suspense>
  );
}

function DayScreen() {
  const params = useSearchParams();
  const { state } = useWorkforce();
  const tender = state.workTenders.find((t) => t.id === params.get("tender"));
  const id = params.get("id");
  const log = id ? state.tenderDayLogs.find((l) => l.id === id) : undefined;
  if (!tender || (id && !log)) {
    return (
      <div>
        <ScreenHeader back="/manager/tenders" title="Day sheet" sub="Not found" />
        <p className="wf-card2 mx-4 px-4 py-8 text-center text-sm text-[var(--wf-muted)]">
          This day sheet no longer exists.
        </p>
      </div>
    );
  }
  return <DayForm key={log?.id ?? "new"} tender={tender} editing={log} />;
}

/** Numbers stay strings while typed, so "0." and "" are not fought over. */
interface WorkDraft {
  id: string;
  rateItemId: string;
  qty: string;
  location: string;
}

function blankLabour(tender: WorkTender, basis: LabourBasis): TenderLabourLine {
  return {
    id: uid(),
    category: tender.wageRates[0]?.category ?? "",
    persons: 1,
    start: "09:00",
    end: "18:00",
    breakMinutes: 60,
    basis,
  };
}

function DayForm({ tender, editing }: { tender: WorkTender; editing?: TenderDayLog }) {
  const router = useRouter();
  const { state, saveDayLog, deleteDayLog } = useWorkforce();
  const backTo = `/manager/tender?id=${tender.id}`;
  const bill = editing ? billForLog(state, editing.id) : undefined;
  const locked = !!bill && bill.status !== "draft";
  const defaultBasis: LabourBasis = tender.rateItems.length ? "rate" : "nmr";

  const [date, setDate] = useState(editing?.date ?? todayISO());
  const [labour, setLabour] = useState<TenderLabourLine[]>(
    () => editing?.labour ?? [blankLabour(tender, defaultBasis)],
  );
  const [work, setWork] = useState<WorkDraft[]>(() =>
    (editing?.work ?? []).map((w) => ({ id: w.id, rateItemId: w.rateItemId, qty: String(w.qty), location: w.location ?? "" })),
  );
  const [remarks, setRemarks] = useState(editing?.remarks ?? "");
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previous = useMemo(
    () => logsForTender(state, tender.id).find((l) => l.id !== editing?.id && l.date < date),
    [state, tender.id, editing?.id, date],
  );
  const clash = state.tenderDayLogs.find(
    (l) => l.tenderId === tender.id && l.date === date && l.id !== editing?.id,
  );

  const asLog = (): TenderDayLog => ({
    id: editing?.id ?? "draft",
    orgId: tender.orgId,
    tenderId: tender.id,
    projectId: tender.projectId,
    date,
    labour,
    work: work
      .map((w): TenderWorkLine => ({ id: w.id, rateItemId: w.rateItemId, qty: Number(w.qty) || 0, location: w.location.trim() || undefined }))
      .filter((w) => w.qty > 0 && w.rateItemId),
    remarks,
    recordedBy: "",
    createdAt: 0,
    updatedAt: 0,
  });
  const totals = dayTotals(tender, asLog());

  const editLabour = (lineId: string, patch: Partial<TenderLabourLine>) => {
    setTouched(true);
    setLabour((ls) => ls.map((l) => (l.id === lineId ? { ...l, ...patch } : l)));
  };
  const editWork = (lineId: string, patch: Partial<WorkDraft>) => {
    setTouched(true);
    setWork((ws) => ws.map((w) => (w.id === lineId ? { ...w, ...patch } : w)));
  };

  const write = (approve: boolean): { ok: boolean; reason?: string } => {
    if (locked) return { ok: false, reason: "This day is on an approved bill." };
    if (!date) return { ok: false, reason: "Pick the date." };
    if (clash) return { ok: false, reason: "This mestry already has a sheet for that date — open it instead." };
    const log = asLog();
    const heads = log.labour.filter((l) => l.category && l.persons > 0);
    if (!heads.length && !log.work.length) return { ok: false, reason: "Add the labour that turned up, or the work done." };
    const bad = heads.find((l) => lineHours(l) <= 0);
    if (bad) return { ok: false, reason: `Check the timings for ${bad.category}: the shift has no working time.` };
    return saveDayLog({ tenderId: tender.id, date, labour: log.labour, work: log.work, remarks }, editing?.id, { approve });
  };
  const submit = () => {
    const res = write(false);
    if (!res.ok) return setError(res.reason ?? "Could not save the day.");
    router.replace(backTo);
  };

  const confirmBack = useUnsavedGuard({
    dirty: touched && !locked,
    message: editing ? DISCARD_EDITS : DISCARD_DAY,
    onLeave: () => router.replace(backTo),
  });

  const categories = tender.wageRates.map((w) => w.category);

  return (
    <div>
      <ScreenHeader
        back={backTo}
        confirmBack={confirmBack}
        title={editing ? "Day sheet" : "Record a day"}
        sub={`${tender.mestryName} · ${tender.code}`}
        action={
          locked ? undefined : (
            <button className="wf-btn wf-btn-primary" onClick={submit}>
              Save
            </button>
          )
        }
      />
      <fieldset disabled={locked} className="flex min-w-0 flex-col gap-3.5 px-4 pb-10">
        {locked ? (
          <p className="wf-card2 flex items-center gap-2 px-3.5 py-2.5 text-[0.8rem] text-[var(--wf-muted)]">
            <ILock size={15} /> On bill {bill!.number} ({bill!.status}) — read only.
          </p>
        ) : null}

        {editing && editing.submittedBy ? (
          <>
            <div className="flex items-center gap-2">
              <DayStatusChip log={editing} />
              {isAwaiting(editing) ? (
                <span className="text-[0.74rem] text-[var(--wf-muted)]">Entered by the mestry</span>
              ) : null}
            </div>
            {!locked ? (
              <ReviewActions
                tender={tender}
                log={editing}
                onDone={() => router.replace(backTo)}
                approve={touched ? () => write(true) : undefined}
              />
            ) : null}
            <SignOffTrail state={state} tender={tender} log={editing} />
            {tender.siteEngineerId === state.session?.userId && dayStatus(editing) === "submitted" ? (
              <p className="text-[0.74rem] text-[var(--wf-muted)]">
                If anything is wrong, send it back to the mestry with a note — he corrects and resubmits.
              </p>
            ) : isAwaiting(editing) ? (
              <p className="text-[0.74rem] text-[var(--wf-muted)]">
                Corrections you make below are saved with your name; approving saves them too.
              </p>
            ) : null}
          </>
        ) : null}

        <Field label="Date" required hint={date ? fmtWeekday(date) : undefined}>
          <input
            type="date"
            className="wf-input"
            value={date}
            max={todayISO()}
            onChange={(e) => {
              setTouched(true);
              setDate(e.target.value);
            }}
          />
        </Field>
        {clash ? (
          <p className="-mt-2 text-[0.76rem] text-[var(--wf-amber)]">
            A sheet for this date exists.{" "}
            <Link className="underline" href={`/manager/tender/day?tender=${tender.id}&id=${clash.id}`} replace>
              Open it
            </Link>
          </p>
        ) : null}

        {/* ---------------------------------------------------- labour */}
        <section>
          <SectionTitle
            action={
              !locked && previous && !editing ? (
                <button
                  type="button"
                  className="wf-btn wf-btn-quiet wf-btn-sm"
                  onClick={() => {
                    setTouched(true);
                    setLabour(previous.labour.map((l) => ({ ...l, id: uid() })));
                  }}
                >
                  <IRefresh size={13} /> Same as {fmtWeekday(previous.date).slice(0, 3)}
                </button>
              ) : undefined
            }
          >
            Labour
          </SectionTitle>
          {categories.length === 0 ? (
            <p className="text-[0.8rem] text-[var(--wf-muted)]">
              This tender has no NMR categories. Add them on the tender to record heads.
            </p>
          ) : null}
          <div className="flex flex-col gap-2">
            {labour.map((l) => {
              const days = lineDays(tender, l);
              return (
                <div key={l.id} className="wf-card2 flex flex-col gap-2 p-2.5">
                  <div className="grid grid-cols-[1fr_auto_2.25rem] items-center gap-1.5">
                    <select
                      className="wf-input"
                      aria-label="Category"
                      value={l.category}
                      onChange={(e) => editLabour(l.id, { category: e.target.value })}
                    >
                      {!categories.includes(l.category) && l.category ? <option value={l.category}>{l.category}</option> : null}
                      {categories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <Stepper value={l.persons} onChange={(n) => editLabour(l.id, { persons: n })} label={`Persons, ${l.category}`} />
                    <button
                      type="button"
                      className="wf-btn wf-btn-quiet wf-btn-sm !px-0"
                      aria-label={`Remove ${l.category}`}
                      onClick={() => {
                        setTouched(true);
                        setLabour((ls) => ls.filter((x) => x.id !== l.id));
                      }}
                    >
                      <ITrash size={15} />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="time"
                      className="wf-input w-full min-w-0"
                      aria-label="From"
                      value={l.start}
                      onChange={(e) => editLabour(l.id, { start: e.target.value })}
                    />
                    <input
                      type="time"
                      className="wf-input w-full min-w-0"
                      aria-label="To"
                      value={l.end}
                      onChange={(e) => editLabour(l.id, { end: e.target.value })}
                    />
                  </div>
                  <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5">
                    <Segmented
                      ariaLabel="Paid as"
                      size="sm"
                      value={l.basis}
                      onChange={(v) => editLabour(l.id, { basis: v })}
                      options={[
                        { value: "rate", label: "Rate work" },
                        { value: "nmr", label: "NMR" },
                      ]}
                    />
                    <select
                      className="wf-input w-full min-w-0"
                      aria-label="Break"
                      value={l.breakMinutes}
                      onChange={(e) => editLabour(l.id, { breakMinutes: Number(e.target.value) })}
                    >
                      {[0, 30, 45, 60, 90].map((m) => (
                        <option key={m} value={m}>
                          {m ? `Break ${m}m` : "No break"}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="flex items-baseline justify-between gap-2 px-0.5 text-[0.74rem] text-[var(--wf-muted)]">
                    <span>
                      {lineHours(l).toFixed(1).replace(/\.0$/, "")} h ·{" "}
                      {Math.abs(days - 1) < 0.01 ? "1 day" : `${days.toFixed(2)} day`} each
                    </span>
                    <span>
                      <b className={l.basis === "nmr" ? "text-[var(--wf-fg)]" : ""}>{fmtINR(labourCost(tender, l))}</b>
                      {l.basis === "rate" ? " at day wages" : " NMR"}
                    </span>
                  </p>
                </div>
              );
            })}
          </div>
          {categories.length ? (
            <button
              type="button"
              className="wf-btn wf-btn-ghost wf-btn-sm mt-2"
              onClick={() => {
                setTouched(true);
                const last = labour[labour.length - 1];
                const used = new Set(labour.map((x) => x.category));
                const next = blankLabour(tender, last?.basis ?? defaultBasis);
                next.category = categories.find((c) => !used.has(c)) ?? categories[0];
                if (last) Object.assign(next, { start: last.start, end: last.end, breakMinutes: last.breakMinutes });
                setLabour((ls) => [...ls, next]);
              }}
            >
              <IPlus size={13} /> Category
            </button>
          ) : null}
        </section>

        {/* ------------------------------------------------------ work */}
        {tender.rateItems.length ? (
          <section>
            <SectionTitle>Work done (out-turn)</SectionTitle>
            <div className="flex flex-col gap-2">
              {work.map((w) => {
                const item = tender.rateItems.find((r) => r.id === w.rateItemId);
                const amount = (Number(w.qty) || 0) * (item?.rate ?? 0);
                return (
                  <div key={w.id} className="wf-card2 flex flex-col gap-2 p-2.5">
                    <div className="grid grid-cols-[1fr_6.4rem_2.25rem] items-center gap-1.5">
                      <select
                        className="wf-input"
                        aria-label="Work item"
                        value={w.rateItemId}
                        onChange={(e) => editWork(w.id, { rateItemId: e.target.value })}
                      >
                        {tender.rateItems.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.description} (₹{r.rate}/{r.unit})
                          </option>
                        ))}
                      </select>
                      <span className="relative block">
                        <input
                          className="wf-input !pr-9 tabular-nums"
                          inputMode="decimal"
                          aria-label={`Quantity in ${item?.unit ?? "units"}`}
                          placeholder="Qty"
                          value={w.qty}
                          onChange={(e) => editWork(w.id, { qty: e.target.value.replace(/[^\d.]/g, "") })}
                        />
                        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[0.7rem] text-[var(--wf-faint)]">
                          {item?.unit}
                        </span>
                      </span>
                      <button
                        type="button"
                        className="wf-btn wf-btn-quiet wf-btn-sm !px-0"
                        aria-label="Remove work item"
                        onClick={() => {
                          setTouched(true);
                          setWork((ws) => ws.filter((x) => x.id !== w.id));
                        }}
                      >
                        <ITrash size={15} />
                      </button>
                    </div>
                    <div className="grid grid-cols-[1fr_auto] items-center gap-2">
                      <input
                        className="wf-input"
                        aria-label="Where"
                        placeholder="Where — Block B, Level 2"
                        value={w.location}
                        onChange={(e) => editWork(w.id, { location: e.target.value })}
                      />
                      <b className="text-[0.82rem] tabular-nums">{fmtINR(amount)}</b>
                    </div>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              className="wf-btn wf-btn-ghost wf-btn-sm mt-2"
              onClick={() => {
                setTouched(true);
                const used = new Set(work.map((x) => x.rateItemId));
                const item = tender.rateItems.find((r) => !used.has(r.id)) ?? tender.rateItems[0];
                setWork((ws) => [...ws, { id: uid(), rateItemId: item.id, qty: "", location: "" }]);
              }}
            >
              <IPlus size={13} /> Work item
            </button>
          </section>
        ) : null}

        <Field label="Remarks">
          <textarea
            className="wf-input"
            rows={2}
            value={remarks}
            placeholder="Rain stopped work at 3 pm."
            onChange={(e) => {
              setTouched(true);
              setRemarks(e.target.value);
            }}
          />
        </Field>

        {/* -------------------------------------------------- totals */}
        <div className="wf-card2 flex flex-col gap-1.5 px-3.5 py-3 text-[0.84rem]">
          <Row label="Persons" value={String(totals.persons)} />
          <Row label="NMR (paid by the day)" value={fmtINR(totals.nmr)} />
          <Row label="Out-turn (paid by the work)" value={fmtINR(totals.outturn)} />
          <div className="my-1 border-t border-[var(--wf-line)]" />
          <Row label="This day's bill" value={fmtINR(totals.nmr + totals.outturn)} strong />
          {totals.outturn > 0 && totals.rateLabourAtWages > 0 ? (
            <p className="text-[0.72rem] leading-snug text-[var(--wf-muted)]">
              The rate-work heads would have cost {fmtINR(totals.rateLabourAtWages)} on day wages, so the out-turn is{" "}
              <b style={{ color: totals.difference >= 0 ? "var(--wf-green)" : "var(--wf-red)" }}>
                {fmtINR(Math.abs(totals.difference))} {totals.difference >= 0 ? "more" : "less"}
              </b>
              .
            </p>
          ) : null}
        </div>

        {error ? <FormError>{error}</FormError> : null}

        {!locked ? (
          <button className="wf-btn wf-btn-primary" onClick={submit}>
            {editing ? "Save day" : "Record day"}
          </button>
        ) : null}
        {editing && !locked ? (
          <button
            className="wf-btn wf-btn-danger-text"
            onClick={() =>
              confirmDestructive(DELETE_DAY, () => {
                const res = deleteDayLog(editing.id);
                if (!res.ok) setError(res.reason ?? "Could not delete.");
                else router.replace(backTo);
              })
            }
          >
            <ITrash size={15} /> Delete day
          </button>
        ) : null}
      </fieldset>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className={strong ? "font-semibold" : "text-[var(--wf-muted)]"}>{label}</span>
      <span className={`tabular-nums ${strong ? "text-[1rem] font-bold" : "font-semibold"}`}>{value}</span>
    </div>
  );
}

function Stepper({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <span className="flex items-center gap-1" role="group" aria-label={label}>
      <button
        type="button"
        className="wf-btn wf-btn-ghost wf-btn-sm !h-9 !w-9 !px-0"
        aria-label="One fewer"
        onClick={() => onChange(Math.max(0, value - 1))}
      >
        <IMinus size={14} />
      </button>
      <input
        className="wf-input !h-9 !w-11 !px-1 text-center tabular-nums"
        inputMode="numeric"
        aria-label="Persons"
        value={String(value)}
        onChange={(e) => onChange(Math.max(0, Math.min(999, Number(e.target.value.replace(/\D/g, "")) || 0)))}
      />
      <button
        type="button"
        className="wf-btn wf-btn-ghost wf-btn-sm !h-9 !w-9 !px-0"
        aria-label="One more"
        onClick={() => onChange(Math.min(999, value + 1))}
      >
        <IPlus size={14} />
      </button>
    </span>
  );
}
