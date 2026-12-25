"use client";

/**
 * The mestry's day — his crew by sub-category, the work they measured, then
 * his signature. Three steps because that is the order he knows it in:
 * who came, what they did, sign.
 *
 *   1 Crew      every sub-category on his tender (mason, man coolie, female
 *               coolie, helpers…) with a count; tap one to change its hours
 *               or split it when some of them worked a different spell
 *   2 Work      the quantities of rate work, against the tender's items
 *   3 Review    the sheet as the site engineer will see it, then submit
 *
 * Once submitted it is read-only for him until it is approved, or sent back
 * with a note saying what to fix.
 */

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { ScreenHeader } from "@/components/shell";
import { Field, FormError, Segmented } from "@/components/ui";
import { IChevronD, IMinus, IPlus, IRefresh, ITrash } from "@/components/WfIcons";
import { DaySheetSummary, DayStatusChip, SignOffTrail } from "@/components/tenders/DaySheet";
import { DELETE_DAY, DISCARD_DAY, confirmDestructive } from "@/lib/confirm";
import { fmtDateShort, fmtWeekday, isoAddDays, todayISO } from "@/lib/format";
import { fmtINR } from "@/lib/payroll";
import { useWorkforce } from "@/lib/store";
import { uid } from "@/lib/supabase/sync";
import {
  CATEGORY_SHORT,
  DEFAULT_TIMINGS,
  dayStatus,
  dayTotals,
  fmtHHMM,
  labourCost,
  lineHours,
  logsForTender,
} from "@/lib/tenders";
import type { LabourBasis, TenderDayLog, TenderLabourLine, TenderWorkLine, WorkTender } from "@/lib/types";
import { useUnsavedGuard } from "@/lib/unsaved";

export default function MestryDayPage() {
  return (
    <Suspense fallback={null}>
      <MestryDayScreen />
    </Suspense>
  );
}

function MestryDayScreen() {
  const params = useSearchParams();
  const { state, currentUser } = useWorkforce();
  const tender = state.workTenders.find((t) => t.id === params.get("tender"));
  const id = params.get("id");
  const log = id ? state.tenderDayLogs.find((l) => l.id === id) : undefined;
  if (!tender || (id && !log) || tender.mestryUserId !== currentUser?.id) {
    return (
      <div>
        <ScreenHeader back="/employee/labour" title="Day sheet" sub="Not found" />
        <p className="wf-card2 mx-4 px-4 py-8 text-center text-sm text-[var(--wf-muted)]">
          This day sheet isn&apos;t yours to open.
        </p>
      </div>
    );
  }
  const status = log ? dayStatus(log) : "draft";
  if (log && status !== "draft" && status !== "returned") {
    return (
      <div>
        <ScreenHeader back="/employee/labour" title={`${fmtWeekday(log.date)}, ${fmtDateShort(log.date)}`} sub={`${tender.code} · ${tender.natureOfWork}`} />
        <div className="flex flex-col gap-3 px-4 pb-10">
          <div className="flex items-center gap-2">
            <DayStatusChip log={log} />
          </div>
          <SignOffTrail state={state} tender={tender} log={log} />
          <DaySheetSummary tender={tender} log={log} />
        </div>
      </div>
    );
  }
  return <Wizard key={log?.id ?? params.get("date") ?? "new"} tender={tender} editing={log} startDate={params.get("date")} />;
}

type Step = 0 | 1 | 2;
const STEPS = ["Crew", "Work done", "Review"] as const;

interface WorkDraft {
  rateItemId: string;
  qty: string;
  location: string;
}

function Wizard({ tender, editing, startDate }: { tender: WorkTender; editing?: TenderDayLog; startDate: string | null }) {
  const router = useRouter();
  const { state, saveMestryDay, deleteDayLog } = useWorkforce();
  const defaultBasis: LabourBasis = tender.rateItems.length ? "rate" : "nmr";

  const [step, setStep] = useState<Step>(0);
  const [date, setDate] = useState(editing?.date ?? startDate ?? todayISO());
  const [labour, setLabour] = useState<TenderLabourLine[]>(() => editing?.labour ?? []);
  const [work, setWork] = useState<Record<string, WorkDraft>>(() => {
    const out: Record<string, WorkDraft> = {};
    for (const r of tender.rateItems) {
      const w = editing?.work.find((x) => x.rateItemId === r.id);
      out[r.id] = { rateItemId: r.id, qty: w ? String(w.qty) : "", location: w?.location ?? "" };
    }
    return out;
  });
  const [remarks, setRemarks] = useState(editing?.remarks ?? "");
  const [open, setOpen] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previous = useMemo(
    () => logsForTender(state, tender.id, { includeDrafts: true }).find((l) => l.id !== editing?.id && l.date < date),
    [state, tender.id, editing?.id, date],
  );
  const clash = state.tenderDayLogs.find((l) => l.tenderId === tender.id && l.date === date && l.id !== editing?.id);

  const asLog = (): TenderDayLog => ({
    id: editing?.id ?? "draft",
    orgId: tender.orgId,
    tenderId: tender.id,
    projectId: tender.projectId,
    date,
    labour: labour.filter((l) => l.persons > 0),
    work: Object.values(work)
      .map((w): TenderWorkLine => ({ id: uid(), rateItemId: w.rateItemId, qty: Number(w.qty) || 0, location: w.location.trim() || undefined }))
      .filter((w) => w.qty > 0),
    remarks: remarks.trim() || undefined,
    recordedBy: "",
    status: "draft",
    createdAt: 0,
    updatedAt: 0,
  });
  const draft = asLog();
  const totals = dayTotals(tender, draft);

  const edit = (fn: (ls: TenderLabourLine[]) => TenderLabourLine[]) => {
    setTouched(true);
    setError(null);
    setLabour(fn);
  };
  const timingsFor = () => {
    const base = labour[0] ?? previous?.labour[0];
    return base
      ? { start: base.start, end: base.end, breakMinutes: base.breakMinutes }
      : { ...DEFAULT_TIMINGS };
  };
  const newLine = (category: string, persons: number): TenderLabourLine => ({
    id: uid(),
    category,
    persons,
    ...timingsFor(),
    basis: labour.find((l) => l.category === category)?.basis ?? defaultBasis,
  });
  const countOf = (c: string) => labour.filter((l) => l.category === c).reduce((n, l) => n + l.persons, 0);

  /** The stepper on a sub-category moves its first spell; extra spells are edited in the panel. */
  /** `n` may be a number, or a step from whatever the count is by then. */
  const setCount = (category: string, to: number | ((current: number) => number)) =>
    edit((ls) => {
      const mine = ls.filter((l) => l.category === category);
      const current = mine.reduce((a, l) => a + l.persons, 0);
      const n = Math.max(0, Math.min(999, typeof to === "function" ? to(current) : to));
      if (!mine.length) return n > 0 ? [...ls, newLine(category, n)] : ls;
      if (n <= 0) return ls.filter((l) => l.category !== category);
      const [first, ...rest] = mine;
      const others = rest.reduce((a, l) => a + l.persons, 0);
      const firstCount = n - others;
      return firstCount > 0
        ? ls.map((l) => (l.id === first.id ? { ...l, persons: firstCount } : l))
        : ls.filter((l) => l.id !== first.id);
    });

  const save = (submit: boolean) => {
    if (!date) return setError("Pick the date.");
    if (clash) return setError("You already have a sheet for that date.");
    const heads = draft.labour;
    if (!heads.length && !draft.work.length) {
      setStep(0);
      return setError("Add the crew that came today.");
    }
    const bad = heads.find((l) => lineHours(l) <= 0);
    if (bad) {
      setStep(0);
      setOpen(bad.category);
      return setError(`Check the hours for ${bad.category}.`);
    }
    const res = saveMestryDay(
      { tenderId: tender.id, date, labour: draft.labour, work: draft.work, remarks },
      { submit },
      editing?.id,
    );
    if (!res.ok) return setError(res.reason ?? "Could not save.");
    setTouched(false);
    router.replace("/employee/labour");
  };

  const leave = () => router.replace("/employee/labour");
  useUnsavedGuard({ dirty: touched, message: DISCARD_DAY, onLeave: leave });
  const onBack = () => {
    if (step > 0) return setStep((step - 1) as Step);
    if (touched) confirmDestructive(DISCARD_DAY, leave);
    else leave();
  };

  const categories = tender.wageRates.map((w) => w.category);
  const returned = editing && dayStatus(editing) === "returned";

  return (
    <div>
      <ScreenHeader
        onBack={onBack}
        back="/employee/labour"
        title={editing ? "Day sheet" : "Today's crew"}
        sub={`${tender.code} · ${tender.natureOfWork || tender.mestryName}`}
      />

      <div className="flex min-w-0 flex-col gap-3.5 px-4 pb-10">
        {/* steps */}
        <ol className="grid grid-cols-3 gap-1.5" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button
                type="button"
                className="w-full text-left"
                onClick={() => setStep(i as Step)}
                aria-current={i === step ? "step" : undefined}
              >
                <span
                  className="block h-1 rounded-full"
                  style={{ background: i <= step ? "var(--wf-accent, var(--wf-blue))" : "var(--wf-fill-2)" }}
                />
                <span className={`mt-1 block text-[0.7rem] ${i === step ? "font-semibold" : "text-[var(--wf-muted)]"}`}>
                  {i + 1}. {s}
                </span>
              </button>
            </li>
          ))}
        </ol>

        {returned && editing?.returnNote ? (
          <p className="rounded-xl bg-[var(--wf-red-soft)] px-3 py-2 text-[0.8rem] text-[var(--wf-red)]">
            <b>Sent back:</b> {editing.returnNote}
          </p>
        ) : null}

        {/* ------------------------------------------------- 1. crew */}
        {step === 0 ? (
          <>
            <Field label="Date" required hint={date ? fmtWeekday(date) : undefined}>
              <input
                type="date"
                className="wf-input"
                value={date}
                min={isoAddDays(todayISO(), -6)}
                max={todayISO()}
                onChange={(e) => {
                  setTouched(true);
                  setDate(e.target.value);
                }}
              />
            </Field>
            {clash ? (
              <p className="-mt-2 text-[0.76rem] text-[var(--wf-amber)]">
                You already have a sheet for this date — open it from your list.
              </p>
            ) : null}

            <div className="flex items-center justify-between gap-2">
              <p className="text-[0.72rem] font-bold uppercase tracking-[0.08em] text-[var(--wf-muted)]">
                Crew by category
              </p>
              {previous && !editing ? (
                <button
                  type="button"
                  className="wf-btn wf-btn-quiet wf-btn-sm"
                  onClick={() => edit(() => previous.labour.map((l) => ({ ...l, id: uid() })))}
                >
                  <IRefresh size={13} /> Same as {fmtWeekday(previous.date).slice(0, 3)}
                </button>
              ) : null}
            </div>

            {categories.length === 0 ? (
              <p className="wf-card2 px-3.5 py-3 text-[0.82rem] text-[var(--wf-muted)]">
                No crew categories on this tender yet. Ask the site office to add them.
              </p>
            ) : (
              <div className="wf-card2 overflow-hidden">
                {categories.map((c) => {
                  const n = countOf(c);
                  const lines = labour.filter((l) => l.category === c);
                  const isOpen = open === c;
                  return (
                    <div key={c} className="border-b border-[var(--wf-line)] last:border-0">
                      <div className="flex items-center gap-2.5 px-3 py-2.5">
                        <span
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[0.7rem] font-bold"
                          style={{ background: n ? "var(--wf-blue-soft)" : "var(--wf-fill-2)", color: n ? "var(--wf-blue)" : "var(--wf-muted)" }}
                        >
                          {CATEGORY_SHORT[c] ?? c.slice(0, 2).toUpperCase()}
                        </span>
                        <button
                          type="button"
                          className="min-w-0 flex-1 text-left"
                          onClick={() => setOpen(isOpen ? null : c)}
                          disabled={!n}
                          aria-expanded={isOpen}
                        >
                          <span className="block truncate text-[0.9rem] font-semibold">{c}</span>
                          <span className="flex items-center gap-1 truncate text-[0.7rem] text-[var(--wf-muted)]">
                            {n ? (
                              <>
                                {lines.length > 1
                                  ? `${lines.length} spells`
                                  : `${fmtHHMM(lines[0].start)}–${fmtHHMM(lines[0].end)} · ${lines[0].basis === "nmr" ? "NMR" : "Rate work"}`}
                                <IChevronD size={11} className={isOpen ? "rotate-180" : ""} />
                              </>
                            ) : (
                              "None today"
                            )}
                          </span>
                        </button>
                        <Stepper value={n} onChange={(v) => setCount(c, v)} onStep={(d) => setCount(c, (x) => x + d)} label={`${c} count`} />
                      </div>

                      {isOpen && n ? (
                        <div className="flex flex-col gap-2 bg-[var(--wf-fill-1,var(--wf-fill-2))] px-3 pb-3 pt-1">
                          {lines.map((l, i) => (
                            <div key={l.id} className="wf-card2 flex flex-col gap-2 p-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[0.74rem] font-semibold text-[var(--wf-muted)]">
                                  {lines.length > 1 ? `Spell ${i + 1}` : "Hours"}
                                </span>
                                {lines.length > 1 ? (
                                  <span className="flex items-center gap-1.5">
                                    <Stepper
                                      value={l.persons}
                                      onChange={(v) => edit((ls) => ls.map((x) => (x.id === l.id ? { ...x, persons: v } : x)).filter((x) => x.persons > 0 || x.id !== l.id))}
                                      label={`Persons in spell ${i + 1}`}
                                    />
                                    <button
                                      type="button"
                                      className="wf-btn wf-btn-quiet wf-btn-sm !px-1.5"
                                      aria-label={`Remove spell ${i + 1}`}
                                      onClick={() => edit((ls) => ls.filter((x) => x.id !== l.id))}
                                    >
                                      <ITrash size={14} />
                                    </button>
                                  </span>
                                ) : null}
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                <input
                                  type="time"
                                  className="wf-input w-full min-w-0"
                                  aria-label="From"
                                  value={l.start}
                                  onChange={(e) => edit((ls) => ls.map((x) => (x.id === l.id ? { ...x, start: e.target.value } : x)))}
                                />
                                <input
                                  type="time"
                                  className="wf-input w-full min-w-0"
                                  aria-label="To"
                                  value={l.end}
                                  onChange={(e) => edit((ls) => ls.map((x) => (x.id === l.id ? { ...x, end: e.target.value } : x)))}
                                />
                              </div>
                              <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5">
                                <Segmented
                                  ariaLabel="Paid as"
                                  size="sm"
                                  value={l.basis}
                                  onChange={(v) => edit((ls) => ls.map((x) => (x.id === l.id ? { ...x, basis: v } : x)))}
                                  options={[
                                    { value: "rate", label: "Rate work" },
                                    { value: "nmr", label: "NMR" },
                                  ]}
                                />
                                <select
                                  className="wf-input w-full min-w-0 !px-2.5 text-[0.82rem]"
                                  aria-label="Break"
                                  value={l.breakMinutes}
                                  onChange={(e) => edit((ls) => ls.map((x) => (x.id === l.id ? { ...x, breakMinutes: Number(e.target.value) } : x)))}
                                >
                                  {[0, 30, 45, 60, 90].map((m) => (
                                    <option key={m} value={m}>
                                      {m ? `${m}m break` : "No break"}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <p className="flex justify-between text-[0.72rem] text-[var(--wf-muted)]">
                                <span>{lineHours(l).toFixed(1).replace(/\.0$/, "")} h each</span>
                                {l.basis === "nmr" ? <b className="text-[var(--wf-fg)]">{fmtINR(labourCost(tender, l))} NMR</b> : null}
                              </p>
                            </div>
                          ))}
                          <button
                            type="button"
                            className="wf-btn wf-btn-ghost wf-btn-sm self-start"
                            onClick={() =>
                              edit((ls) => [
                                ...ls,
                                { ...newLine(c, 1), start: "09:00", end: "13:00", breakMinutes: 0 },
                              ])
                            }
                          >
                            <IPlus size={13} /> Some worked different hours
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
            <p className="text-[0.74rem] text-[var(--wf-muted)]">
              Tap a category to change its hours, mark it NMR, or split it when some of the crew worked a
              different spell.
            </p>
          </>
        ) : null}

        {/* --------------------------------------------------- 2. work */}
        {step === 1 ? (
          tender.rateItems.length === 0 ? (
            <p className="wf-card2 px-3.5 py-3 text-[0.82rem] text-[var(--wf-muted)]">
              This tender is paid by the day only — there is no rate work to measure. Go on to review.
            </p>
          ) : (
            <>
              <p className="text-[0.72rem] font-bold uppercase tracking-[0.08em] text-[var(--wf-muted)]">
                What the crew built today
              </p>
              <div className="flex flex-col gap-2">
                {tender.rateItems.map((r) => {
                  const w = work[r.id];
                  const amount = (Number(w?.qty) || 0) * r.rate;
                  return (
                    <div key={r.id} className="wf-card2 flex flex-col gap-2 p-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[0.9rem] font-semibold">{r.description}</span>
                        <span className="text-[0.72rem] text-[var(--wf-muted)]">
                          {fmtINR(r.rate)} / {r.unit}
                        </span>
                      </div>
                      <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-1.5">
                        <span className="relative block">
                          <input
                            className="wf-input !pr-9 tabular-nums"
                            inputMode="decimal"
                            placeholder="0"
                            aria-label={`${r.description} quantity in ${r.unit}`}
                            value={w?.qty ?? ""}
                            onChange={(e) => {
                              setTouched(true);
                              const qty = e.target.value.replace(/[^\d.]/g, "");
                              setWork((ws) => ({ ...ws, [r.id]: { ...ws[r.id], qty } }));
                            }}
                          />
                          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[0.7rem] text-[var(--wf-faint)]">
                            {r.unit}
                          </span>
                        </span>
                        <input
                          className="wf-input w-full min-w-0"
                          placeholder="Where — Block B, Level 2"
                          aria-label={`${r.description} location`}
                          value={w?.location ?? ""}
                          onChange={(e) => {
                            setTouched(true);
                            const location = e.target.value;
                            setWork((ws) => ({ ...ws, [r.id]: { ...ws[r.id], location } }));
                          }}
                        />
                      </div>
                      {amount > 0 ? (
                        <p className="text-right text-[0.76rem] font-semibold tabular-nums">{fmtINR(amount)}</p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </>
          )
        ) : null}

        {/* ------------------------------------------------- 3. review */}
        {step === 2 ? (
          <>
            <DaySheetSummary tender={tender} log={draft} />
            <Field label="Remarks" hint="Anything the engineer should know">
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
            <p className="text-[0.74rem] text-[var(--wf-muted)]">
              Submitting signs this sheet. It goes to{" "}
              {tender.siteEngineerId
                ? state.users.find((u) => u.id === tender.siteEngineerId)?.name ?? "the site engineer"
                : "the site office"}{" "}
              to check, then for approval. You can&apos;t change it after that unless it&apos;s sent back.
            </p>
            {editing ? (
              <button
                type="button"
                className="wf-btn wf-btn-danger-text"
                onClick={() =>
                  confirmDestructive(DELETE_DAY, () => {
                    const res = deleteDayLog(editing.id);
                    if (!res.ok) setError(res.reason ?? "Could not delete.");
                    else leave();
                  })
                }
              >
                <ITrash size={15} /> Delete this sheet
              </button>
            ) : null}
          </>
        ) : null}

        {error ? <FormError>{error}</FormError> : null}

      {/* running total and the next step */}
      <div className="wf-card px-3.5 pb-3 pt-2.5">
        <div className="mb-2 flex items-baseline justify-between text-[0.76rem]">
          <span className="text-[var(--wf-muted)]">
            <b className="text-[var(--wf-fg)] tabular-nums">{totals.persons}</b> persons
            {totals.outturn > 0 ? <> · out-turn <b className="text-[var(--wf-fg)] tabular-nums">{fmtINR(totals.outturn)}</b></> : null}
          </span>
          <span className="tabular-nums">
            Day <b>{fmtINR(totals.nmr + totals.outturn)}</b>
          </span>
        </div>
        {step < 2 ? (
          <button type="button" className="wf-btn wf-btn-primary w-full" onClick={() => setStep((step + 1) as Step)}>
            Next: {STEPS[step + 1]}
          </button>
        ) : (
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <button type="button" className="wf-btn wf-btn-ghost" onClick={() => save(false)}>
              Save draft
            </button>
            <button type="button" className="wf-btn wf-btn-primary" onClick={() => save(true)}>
              {returned ? "Resubmit" : "Submit"}
            </button>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}

function Stepper({
  value,
  onChange,
  onStep,
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  /** Taps as steps, so two quick taps are two, not one. */
  onStep?: (delta: 1 | -1) => void;
  label: string;
}) {
  return (
    <span className="flex shrink-0 items-center gap-1" role="group" aria-label={label}>
      <button
        type="button"
        className="wf-btn wf-btn-ghost wf-btn-sm !h-9 !w-9 !px-0"
        aria-label="One fewer"
        disabled={value <= 0}
        onClick={() => (onStep ? onStep(-1) : onChange(Math.max(0, value - 1)))}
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
        onClick={() => (onStep ? onStep(1) : onChange(Math.min(999, value + 1)))}
      >
        <IPlus size={14} />
      </button>
    </span>
  );
}

