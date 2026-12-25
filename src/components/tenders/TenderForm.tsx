"use client";

/**
 * Let work to a mestry, or change what was let.
 *
 * Two price lists sit side by side because a site pays labour both ways at
 * once: rate work by what was built, NMR by the head per day. A new tender
 * opens with the list the notebook starts from — brick work, RCC,
 * shuttering, steel; mason, male and female coolie — so the common case is
 * a name and a save, and every line stays editable.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ScreenHeader } from "../shell";
import { Field, FormError, SectionTitle } from "../ui";
import { IPlus, ITrash } from "../WfIcons";
import { DISCARD_EDITS, DISCARD_TENDER } from "@/lib/confirm";
import { uid } from "@/lib/supabase/sync";
import { useWorkforce } from "@/lib/store";
import {
  DEFAULT_DAY_HOURS,
  DEFAULT_RETENTION_PCT,
  DEFAULT_TDS_PCT,
  RATE_PRESETS,
  RATE_SUGGESTIONS,
  WAGE_PRESETS,
  WAGE_SUGGESTIONS,
  nextTenderCode,
} from "@/lib/tenders";
import type { WorkTender } from "@/lib/types";
import { useUnsavedGuard } from "@/lib/unsaved";

interface RateRow {
  id: string;
  description: string;
  unit: string;
  rate: string;
}
interface WageRow {
  id: string;
  category: string;
  dayRate: string;
}

const numOrEmpty = (n: number) => (n ? String(n) : "");

export function TenderForm({
  projectId,
  editing,
  backTo,
}: {
  projectId: string;
  editing?: WorkTender | null;
  backTo: string;
}) {
  const router = useRouter();
  const { state, saveTender } = useWorkforce();
  const project = state.projects.find((p) => p.id === projectId);

  const [code, setCode] = useState(editing?.code ?? nextTenderCode(state, projectId));
  const [mestryName, setMestryName] = useState(editing?.mestryName ?? "");
  const [mestryPhone, setMestryPhone] = useState(editing?.mestryPhone ?? "");
  const [mestryAddress, setMestryAddress] = useState(editing?.mestryAddress ?? "");
  const [natureOfWork, setNatureOfWork] = useState(editing?.natureOfWork ?? "");
  const [mestryUserId, setMestryUserId] = useState(editing?.mestryUserId ?? "");
  const [siteEngineerId, setSiteEngineerId] = useState(editing?.siteEngineerId ?? "");
  const people = state.users
    .filter((u) => u.status === "active" && u.role !== "superadmin" && (!projectId || u.projectIds.includes(projectId)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const [startDate, setStartDate] = useState(editing?.startDate ?? "");
  const [endDate, setEndDate] = useState(editing?.endDate ?? "");
  const [retention, setRetention] = useState(String(editing?.retentionPct ?? DEFAULT_RETENTION_PCT));
  const [tds, setTds] = useState(String(editing?.tdsPct ?? DEFAULT_TDS_PCT));
  const [dayHours, setDayHours] = useState(String(editing?.dayHours ?? DEFAULT_DAY_HOURS));
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [rates, setRates] = useState<RateRow[]>(() =>
    (editing?.rateItems ?? RATE_PRESETS.map((r) => ({ ...r, id: uid() }))).map((r) => ({
      id: r.id,
      description: r.description,
      unit: r.unit,
      rate: numOrEmpty(r.rate),
    })),
  );
  const [wages, setWages] = useState<WageRow[]>(() =>
    (editing?.wageRates ?? WAGE_PRESETS.map((w) => ({ ...w, id: uid() }))).map((w) => ({
      id: w.id,
      category: w.category,
      dayRate: numOrEmpty(w.dayRate),
    })),
  );
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const dirty = touched;
  const touch = <T,>(set: (v: T) => void) => (v: T) => {
    setTouched(true);
    set(v);
  };

  const rateUsed = new Set(rates.map((r) => r.description.trim().toLowerCase()));
  const wageUsed = new Set(wages.map((w) => w.category.trim().toLowerCase()));

  const submit = () => {
    const name = mestryName.trim();
    if (!name) return setError("Name the mestry the work is let to.");
    const cleanRates = rates
      .filter((r) => r.description.trim())
      .map((r) => ({ id: r.id, description: r.description.trim(), unit: r.unit.trim() || "no", rate: Number(r.rate) || 0 }));
    const cleanWages = wages
      .filter((w) => w.category.trim())
      .map((w) => ({ id: w.id, category: w.category.trim(), dayRate: Number(w.dayRate) || 0 }));
    if (!cleanRates.length && !cleanWages.length) {
      return setError("Add at least one rate item or one NMR category.");
    }
    const unpriced = [
      ...cleanRates.filter((r) => r.rate <= 0).map((r) => r.description),
      ...cleanWages.filter((w) => w.dayRate <= 0).map((w) => w.category),
    ];
    if (unpriced.length) {
      return setError(`Give a rate for ${unpriced.slice(0, 3).join(", ")}${unpriced.length > 3 ? "…" : ""}, or remove it.`);
    }
    const dup = state.workTenders.find(
      (t) => t.projectId === projectId && t.code === code.trim() && t.id !== editing?.id,
    );
    if (dup) return setError(`${code.trim()} is already used on this project (${dup.mestryName}).`);
    const ret = Number(retention);
    const tdsN = Number(tds);
    const hours = Number(dayHours);
    if (!(ret >= 0 && ret <= 100) || !(tdsN >= 0 && tdsN <= 100)) {
      return setError("Retention and TDS are percentages between 0 and 100.");
    }
    if (!(hours > 0 && hours <= 24)) return setError("A day is between 1 and 24 hours.");
    const saved = saveTender(
      {
        projectId,
        code: code.trim() || nextTenderCode(state, projectId),
        mestryName: name,
        mestryPhone,
        mestryAddress,
        mestryUserId: mestryUserId || undefined,
        siteEngineerId: siteEngineerId || undefined,
        natureOfWork,
        startDate,
        endDate,
        retentionPct: ret,
        tdsPct: tdsN,
        dayHours: hours,
        notes,
        rateItems: cleanRates,
        wageRates: cleanWages,
      },
      editing?.id,
    );
    router.replace(editing ? backTo : `/manager/tender?id=${saved.id}`);
  };

  const confirmBack = useUnsavedGuard({
    dirty,
    message: editing ? DISCARD_EDITS : DISCARD_TENDER,
    onLeave: () => router.replace(backTo),
  });

  return (
    <div>
      <ScreenHeader
        back={backTo}
        confirmBack={confirmBack}
        title={editing ? "Edit tender" : "New tender"}
        sub={project?.name ?? ""}
        action={
          <button className="wf-btn wf-btn-primary" onClick={submit}>
            {editing ? "Save" : "Add tender"}
          </button>
        }
      />
      <div className="flex flex-col gap-3.5 px-4 pb-10">
        <div className="grid grid-cols-[1fr_2fr] gap-2.5">
          <Field label="Code">
            <input className="wf-input" value={code} onChange={(e) => touch(setCode)(e.target.value)} />
          </Field>
          <Field label="Mestry name" required>
            <input
              className="wf-input"
              value={mestryName}
              onChange={(e) => touch(setMestryName)(e.target.value)}
              placeholder="Madhavan"
              autoFocus={!editing}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <Field label="Phone">
            <input
              className="wf-input"
              inputMode="tel"
              value={mestryPhone}
              onChange={(e) => touch(setMestryPhone)(e.target.value)}
              placeholder="98420 11223"
            />
          </Field>
          <Field label="Address">
            <input
              className="wf-input"
              value={mestryAddress}
              onChange={(e) => touch(setMestryAddress)(e.target.value)}
              placeholder="Town"
            />
          </Field>
        </div>
        <Field label="Nature of work">
          <input
            className="wf-input"
            value={natureOfWork}
            onChange={(e) => touch(setNatureOfWork)(e.target.value)}
            placeholder="Civil — brick work & RCC"
          />
        </Field>
        <div className="grid grid-cols-2 gap-2.5">
          <Field label="Start">
            <input type="date" className="wf-input" value={startDate} onChange={(e) => touch(setStartDate)(e.target.value)} />
          </Field>
          <Field label="Finish">
            <input type="date" className="wf-input" value={endDate} onChange={(e) => touch(setEndDate)(e.target.value)} />
          </Field>
        </div>

        {/* ------------------------------------------------ sign-off */}
        <section className="mt-2">
          <SectionTitle>Daily entry &amp; sign-off</SectionTitle>
          <p className="-mt-2 mb-2.5 text-[0.74rem] text-[var(--wf-muted)]">
            Link the mestry&apos;s login and he enters his own crew each day. The site engineer verifies it, then a
            manager approves — only approved days go on a bill.
          </p>
          <div className="flex flex-col gap-2.5">
            <Field label="Mestry's app login" hint="He needs app access as an employee on this project">
              <select className="wf-input" value={mestryUserId} onChange={(e) => touch(setMestryUserId)(e.target.value)}>
                <option value="">None — the office enters his days</option>
                {people
                  .filter((u) => u.role === "employee")
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} · {u.designation}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Site engineer (verifies)">
              <select className="wf-input" value={siteEngineerId} onChange={(e) => touch(setSiteEngineerId)(e.target.value)}>
                <option value="">None — a manager approves directly</option>
                {people
                  .filter((u) => u.id !== mestryUserId)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} · {u.designation}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
        </section>

        {/* ------------------------------------------------ rate work */}
        <section className="mt-2">
          <SectionTitle>Rate work</SectionTitle>
          <p className="-mt-2 mb-2.5 text-[0.74rem] text-[var(--wf-muted)]">
            Paid by what is built — the out-turn.
          </p>
          <div className="flex flex-col gap-2">
            {rates.map((r, i) => (
              <div key={r.id} className="wf-card2 grid grid-cols-[5rem_minmax(0,1fr)_2.25rem] items-center gap-1.5 p-2">
                <input
                  className="wf-input col-span-3"
                  aria-label={`Rate item ${i + 1}`}
                  value={r.description}
                  placeholder="Work item"
                  onChange={(e) => {
                    setTouched(true);
                    setRates((rs) => rs.map((x) => (x.id === r.id ? { ...x, description: e.target.value } : x)));
                  }}
                />
                <input
                  className="wf-input text-center"
                  aria-label="Unit"
                  value={r.unit}
                  placeholder="m³"
                  onChange={(e) => {
                    setTouched(true);
                    setRates((rs) => rs.map((x) => (x.id === r.id ? { ...x, unit: e.target.value } : x)));
                  }}
                />
                <MoneyInput
                  label={`Rate for ${r.description || "item"}`}
                  value={r.rate}
                  onChange={(v) => {
                    setTouched(true);
                    setRates((rs) => rs.map((x) => (x.id === r.id ? { ...x, rate: v } : x)));
                  }}
                />
                <button
                  type="button"
                  className="wf-btn wf-btn-quiet wf-btn-sm !px-0"
                  aria-label={`Remove ${r.description || "item"}`}
                  onClick={() => {
                    setTouched(true);
                    setRates((rs) => rs.filter((x) => x.id !== r.id));
                  }}
                >
                  <ITrash size={15} />
                </button>
              </div>
            ))}
          </div>
          <Suggestions
            items={RATE_SUGGESTIONS.filter((s) => !rateUsed.has(s.description.toLowerCase())).map((s) => ({
              key: s.description,
              label: `${s.description} · ${s.unit}`,
              add: () => {
                setTouched(true);
                setRates((rs) => [...rs, { id: uid(), description: s.description, unit: s.unit, rate: numOrEmpty(s.rate) }]);
              },
            }))}
            onBlank={() => {
              setTouched(true);
              setRates((rs) => [...rs, { id: uid(), description: "", unit: "", rate: "" }]);
            }}
            blankLabel="Item"
          />
        </section>

        {/* ------------------------------------------------------ NMR */}
        <section className="mt-2">
          <SectionTitle>NMR day wages</SectionTitle>
          <p className="-mt-2 mb-2.5 text-[0.74rem] text-[var(--wf-muted)]">
            Paid by the head per day; shorter timings pay pro rata.
          </p>
          <div className="flex flex-col gap-2">
            {wages.map((w, i) => (
              <div key={w.id} className="wf-card2 grid grid-cols-[1fr_6.5rem_2.25rem] items-center gap-1.5 p-2">
                <input
                  className="wf-input"
                  aria-label={`Category ${i + 1}`}
                  value={w.category}
                  placeholder="Category"
                  onChange={(e) => {
                    setTouched(true);
                    setWages((ws) => ws.map((x) => (x.id === w.id ? { ...x, category: e.target.value } : x)));
                  }}
                />
                <MoneyInput
                  label={`Day wage for ${w.category || "category"}`}
                  value={w.dayRate}
                  suffix="/day"
                  onChange={(v) => {
                    setTouched(true);
                    setWages((ws) => ws.map((x) => (x.id === w.id ? { ...x, dayRate: v } : x)));
                  }}
                />
                <button
                  type="button"
                  className="wf-btn wf-btn-quiet wf-btn-sm !px-0"
                  aria-label={`Remove ${w.category || "category"}`}
                  onClick={() => {
                    setTouched(true);
                    setWages((ws) => ws.filter((x) => x.id !== w.id));
                  }}
                >
                  <ITrash size={15} />
                </button>
              </div>
            ))}
          </div>
          <Suggestions
            items={WAGE_SUGGESTIONS.filter((s) => !wageUsed.has(s.category.toLowerCase())).map((s) => ({
              key: s.category,
              label: s.category,
              add: () => {
                setTouched(true);
                setWages((ws) => [...ws, { id: uid(), category: s.category, dayRate: numOrEmpty(s.dayRate) }]);
              },
            }))}
            onBlank={() => {
              setTouched(true);
              setWages((ws) => [...ws, { id: uid(), category: "", dayRate: "" }]);
            }}
            blankLabel="Category"
          />
        </section>

        {/* -------------------------------------------------- payment */}
        <section className="mt-2">
          <SectionTitle>Terms</SectionTitle>
          <div className="grid grid-cols-3 gap-2.5">
            <Field label="Retention %">
              <input className="wf-input" inputMode="decimal" value={retention} onChange={(e) => touch(setRetention)(e.target.value)} />
            </Field>
            <Field label="TDS %">
              <input className="wf-input" inputMode="decimal" value={tds} onChange={(e) => touch(setTds)(e.target.value)} />
            </Field>
            <Field label="Day hours">
              <input className="wf-input" inputMode="decimal" value={dayHours} onChange={(e) => touch(setDayHours)(e.target.value)} />
            </Field>
          </div>
          <p className="mt-1.5 text-[0.72rem] text-[var(--wf-faint)]">
            Retention is withheld from each bill until the work is accepted; TDS is on the gross bill; an NMR day is this many working hours.
          </p>
        </section>

        <Field label="Notes">
          <textarea
            className="wf-input"
            rows={3}
            value={notes}
            onChange={(e) => touch(setNotes)(e.target.value)}
            placeholder="Materials by the company; mestry brings tools."
          />
        </Field>

        {error ? <FormError>{error}</FormError> : null}

        <button className="wf-btn wf-btn-primary" onClick={submit}>
          {editing ? "Save tender" : "Add tender"}
        </button>
      </div>
    </div>
  );
}

function MoneyInput({
  value,
  onChange,
  label,
  suffix,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  suffix?: string;
}) {
  return (
    <span className="relative block">
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[0.8rem] text-[var(--wf-faint)]">
        ₹
      </span>
      <input
        className={`wf-input !pl-6 tabular-nums ${suffix ? "!pr-10" : ""}`}
        inputMode="decimal"
        aria-label={label}
        value={value}
        placeholder="0"
        onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""))}
      />
      {suffix ? (
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[0.68rem] text-[var(--wf-faint)]">
          {suffix}
        </span>
      ) : null}
    </span>
  );
}

function Suggestions({
  items,
  onBlank,
  blankLabel,
}: {
  items: Array<{ key: string; label: string; add: () => void }>;
  onBlank: () => void;
  blankLabel: string;
}) {
  return (
    <div className="mt-2.5 flex flex-wrap gap-1.5">
      <button type="button" className="wf-btn wf-btn-ghost wf-btn-sm" onClick={onBlank}>
        <IPlus size={13} /> {blankLabel}
      </button>
      {items.slice(0, 8).map((s) => (
        <button
          key={s.key}
          type="button"
          className="wf-btn wf-btn-quiet wf-btn-sm !text-[0.74rem]"
          onClick={s.add}
        >
          <IPlus size={12} /> {s.label}
        </button>
      ))}
    </div>
  );
}
