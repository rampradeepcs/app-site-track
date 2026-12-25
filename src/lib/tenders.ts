/**
 * Mestry work tenders — the reading half.
 *
 * The arithmetic of a site's labour book, kept pure so the day sheet, the
 * bill and the export can never disagree about a rupee:
 *
 *   NMR        persons × day wage × (hours worked ÷ hours in a day)
 *   Out-turn   quantity × rate, for every item of rate work measured
 *   Bill       out-turn + NMR − retention − advance − other − TDS
 *
 * Rate-work labour is still written down, because the Daily Out-turn sheet
 * compares what the gang built with what the same heads would have cost on
 * day wages — the number that tells a manager whether a rate is fair.
 */

import { isoAddDays, todayISO } from "./format";
import type {
  DayLogStatus,
  TenderBill,
  TenderDayLog,
  TenderLabourLine,
  TenderRateItem,
  TenderWageRate,
  WorkTender,
  WorkforceState,
} from "./types";

/* ------------------------------------------------------------- presets */

/** The price list most civil tenders start from. */
export const RATE_PRESETS: Array<Omit<TenderRateItem, "id">> = [
  { description: "Brick work", unit: "m³", rate: 1200 },
  { description: "RCC", unit: "m³", rate: 1500 },
  { description: "Shuttering", unit: "m²", rate: 300 },
  { description: "Steel (reinforcement)", unit: "kg", rate: 10 },
];

/** Further items offered as one-tap additions; rates are left to the tender. */
export const RATE_SUGGESTIONS: Array<Omit<TenderRateItem, "id">> = [
  { description: "Plastering", unit: "m²", rate: 0 },
  { description: "Flooring / tiles", unit: "m²", rate: 0 },
  { description: "Painting", unit: "m²", rate: 0 },
  { description: "Structural steel work", unit: "kg", rate: 0 },
  { description: "Column reinforcement", unit: "no", rate: 250 },
  { description: "Curing", unit: "day", rate: 0 },
];

/**
 * The mestry's crew sub-categories — the trades he supplies — with the wages
 * the site usually pays. These three start every tender; the rest are one
 * tap away, and a site can type any trade it calls something else.
 */
export const WAGE_PRESETS: Array<Omit<TenderWageRate, "id">> = [
  { category: "Mason", dayRate: 1500 },
  { category: "Man coolie", dayRate: 1000 },
  { category: "Female coolie", dayRate: 750 },
];

export const WAGE_SUGGESTIONS: Array<Omit<TenderWageRate, "id">> = [
  { category: "Carpenter", dayRate: 900 },
  { category: "Carpenter helper", dayRate: 700 },
  { category: "Fitter", dayRate: 1100 },
  { category: "Fitter helper", dayRate: 800 },
  { category: "Bar bender", dayRate: 1500 },
  { category: "Bar bender helper", dayRate: 800 },
  { category: "Painter", dayRate: 1200 },
  { category: "Painter helper", dayRate: 1000 },
  { category: "Tiles mason", dayRate: 1000 },
  { category: "Tiles helper", dayRate: 750 },
  { category: "Electrician", dayRate: 1200 },
  { category: "Electrician helper", dayRate: 800 },
  { category: "Plumber", dayRate: 1200 },
  { category: "Plumber helper", dayRate: 800 },
  { category: "Welder", dayRate: 1200 },
  { category: "Welder helper", dayRate: 800 },
];

/** Short codes the site books use for the common trades. */
export const CATEGORY_SHORT: Record<string, string> = {
  Mason: "M",
  "Man coolie": "MC",
  "Male coolie": "MC",
  "Female coolie": "FC",
  Carpenter: "C",
  "Carpenter helper": "CH",
  Fitter: "F",
  "Fitter helper": "FH",
  "Bar bender": "BB",
  "Bar bender helper": "BBH",
  Painter: "P",
  "Painter helper": "PH",
  Electrician: "E",
  "Electrician helper": "EH",
  Plumber: "PL",
  "Plumber helper": "PLH",
  Welder: "W",
  "Welder helper": "WH",
  "Tiles mason": "TM",
  "Tiles helper": "TH",
};

/** The site's normal day: 9 to 6 with an hour for lunch. */
export const DEFAULT_TIMINGS = { start: "09:00", end: "18:00", breakMinutes: 60 } as const;

export const DEFAULT_RETENTION_PCT = 5;
export const DEFAULT_TDS_PCT = 1;
export const DEFAULT_DAY_HOURS = 8;

/* ------------------------------------------------------------ sign-off */

/** Sheets from before the sign-off flow were recorded by the office: approved. */
export function dayStatus(log: Pick<TenderDayLog, "status">): DayLogStatus {
  return log.status ?? "approved";
}

export const DAY_STATUS_META: Record<
  DayLogStatus,
  { label: string; tone: "neutral" | "amber" | "violet" | "green" | "red" }
> = {
  draft: { label: "Draft", tone: "neutral" },
  submitted: { label: "Waiting for site engineer", tone: "amber" },
  verified: { label: "Waiting for approval", tone: "violet" },
  approved: { label: "Approved", tone: "green" },
  returned: { label: "Sent back", tone: "red" },
};

/** Waiting on somebody other than the mestry. */
export function isAwaiting(log: Pick<TenderDayLog, "status">): boolean {
  const st = dayStatus(log);
  return st === "submitted" || st === "verified";
}

/** Tenders this person keeps the book for as the mestry. */
export function tendersForMestry(s: WorkforceState, userId: string): WorkTender[] {
  return s.workTenders.filter((t) => t.mestryUserId === userId && t.status === "active");
}

/** Tenders whose day sheets this person checks as site engineer. */
export function tendersForEngineer(s: WorkforceState, userId: string): WorkTender[] {
  return s.workTenders.filter((t) => t.siteEngineerId === userId);
}

/** Submitted sheets waiting for this site engineer, oldest first. */
export function sheetsToVerify(s: WorkforceState, userId: string): TenderDayLog[] {
  const mine = new Set(tendersForEngineer(s, userId).map((t) => t.id));
  return s.tenderDayLogs
    .filter((l) => mine.has(l.tenderId) && dayStatus(l) === "submitted")
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Sheets a manager can approve: submitted (when nobody verifies) or verified. */
export function sheetsToApprove(s: WorkforceState, tenderId?: string): TenderDayLog[] {
  return s.tenderDayLogs
    .filter((l) => (!tenderId || l.tenderId === tenderId) && isAwaiting(l))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/* ------------------------------------------------------------- numbers */

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Minutes since midnight for "HH:MM"; NaN when it is not a time. */
export function minutesOf(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return NaN;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** "09:00" → "9:00 am". */
export function fmtHHMM(hhmm: string): string {
  const t = minutesOf(hhmm);
  if (Number.isNaN(t)) return hhmm;
  const h = Math.floor(t / 60) % 24;
  const m = t % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** Hours actually worked on a line: end − start − break, across midnight if need be. */
export function lineHours(l: Pick<TenderLabourLine, "start" | "end" | "breakMinutes">): number {
  const a = minutesOf(l.start);
  let b = minutesOf(l.end);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  if (b <= a) b += 24 * 60;
  return Math.max(0, (b - a - (l.breakMinutes || 0)) / 60);
}

/** The line as a fraction of a full NMR day — 0.5 for a half day. */
export function lineDays(tender: Pick<WorkTender, "dayHours">, l: TenderLabourLine): number {
  const per = tender.dayHours > 0 ? tender.dayHours : DEFAULT_DAY_HOURS;
  return lineHours(l) / per;
}

export function wageFor(tender: WorkTender, category: string): number {
  return tender.wageRates.find((w) => w.category === category)?.dayRate ?? 0;
}

/** What these heads cost at the tender's day wages. */
export function labourCost(tender: WorkTender, l: TenderLabourLine): number {
  return r2(l.persons * wageFor(tender, l.category) * lineDays(tender, l));
}

export function rateItemOf(tender: WorkTender, id: string): TenderRateItem | undefined {
  return tender.rateItems.find((r) => r.id === id);
}

export interface DayTotals {
  persons: number;
  /** Paid by the day: NMR lines at their wages. */
  nmr: number;
  /** Rate-work heads, priced as if they had been on day wages. */
  rateLabourAtWages: number;
  /** What was built, at the tender's rates. */
  outturn: number;
  /** Out-turn minus the rate-work labour's day-wage value. */
  difference: number;
}

export function dayTotals(tender: WorkTender, log: TenderDayLog): DayTotals {
  let persons = 0;
  let nmr = 0;
  let rateLabourAtWages = 0;
  for (const l of log.labour) {
    persons += l.persons;
    const cost = labourCost(tender, l);
    if (l.basis === "nmr") nmr += cost;
    else rateLabourAtWages += cost;
  }
  let outturn = 0;
  for (const w of log.work) {
    outturn += w.qty * (rateItemOf(tender, w.rateItemId)?.rate ?? 0);
  }
  return {
    persons,
    nmr: r2(nmr),
    rateLabourAtWages: r2(rateLabourAtWages),
    outturn: r2(outturn),
    difference: r2(outturn - rateLabourAtWages),
  };
}

/* --------------------------------------------------------------- bills */

export interface BillFigures {
  outturn: number;
  nmr: number;
  gross: number;
  retention: number;
  /** Gross less what is held back — the "Payment" column. */
  payment: number;
  advance: number;
  otherDeductions: number;
  /** Payment less advance and other deductions — the "Net Payment" column. */
  net: number;
  tds: number;
  payable: number;
}

/**
 * The weekly payment list for a set of days.
 *
 * Retention and TDS are both taken on the gross bill and rounded to the
 * rupee, as the RA bill does; TDS is on gross because that is the amount
 * credited to the contractor.
 */
export function billFigures(
  tender: Pick<WorkTender, "retentionPct" | "tdsPct">,
  totals: { outturn: number; nmr: number },
  deductions: { advance: number; otherDeductions: number },
): BillFigures {
  const gross = r2(totals.outturn + totals.nmr);
  const retention = Math.round((gross * tender.retentionPct) / 100);
  const payment = r2(gross - retention);
  const advance = r2(deductions.advance || 0);
  const otherDeductions = r2(deductions.otherDeductions || 0);
  const net = r2(payment - advance - otherDeductions);
  const tds = Math.round((gross * tender.tdsPct) / 100);
  return {
    outturn: r2(totals.outturn),
    nmr: r2(totals.nmr),
    gross,
    retention,
    payment,
    advance,
    otherDeductions,
    net,
    tds,
    payable: Math.round(net - tds),
  };
}

export function sumDays(tender: WorkTender, logs: TenderDayLog[]): { outturn: number; nmr: number } {
  let outturn = 0;
  let nmr = 0;
  for (const log of logs) {
    const t = dayTotals(tender, log);
    outturn += t.outturn;
    nmr += t.nmr;
  }
  return { outturn: r2(outturn), nmr: r2(nmr) };
}

/** Stored figures of a bill, read back in the same shape as a live one. */
export function storedFigures(b: TenderBill): BillFigures {
  const gross = r2(b.outturn + b.nmr);
  const payment = r2(gross - b.retention);
  const net = r2(payment - b.advance - b.otherDeductions);
  return {
    outturn: b.outturn,
    nmr: b.nmr,
    gross,
    retention: b.retention,
    payment,
    advance: b.advance,
    otherDeductions: b.otherDeductions,
    net,
    tds: b.tds,
    payable: b.payable,
  };
}

/* ------------------------------------------------------------- queries */

export function tendersForProject(
  s: WorkforceState,
  projectId?: string,
  includeClosed = true,
): WorkTender[] {
  return s.workTenders
    .filter(
      (t) =>
        (!projectId || t.projectId === projectId) &&
        (includeClosed || t.status === "active"),
    )
    .sort((a, b) =>
      a.status === b.status ? a.code.localeCompare(b.code) : a.status === "active" ? -1 : 1,
    );
}

/**
 * Newest day first. A mestry's draft is his own until he submits it, so the
 * office's lists leave drafts out unless asked.
 */
export function logsForTender(
  s: WorkforceState,
  tenderId: string,
  opts: { includeDrafts?: boolean } = {},
): TenderDayLog[] {
  return s.tenderDayLogs
    .filter((l) => l.tenderId === tenderId && (opts.includeDrafts || dayStatus(l) !== "draft"))
    .sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));
}

/** Newest bill first. */
export function billsForTender(s: WorkforceState, tenderId: string): TenderBill[] {
  return s.tenderBills
    .filter((b) => b.tenderId === tenderId)
    .sort((a, b) => b.number - a.number);
}

/** The bill a day was paid through, if any. */
export function billForLog(s: WorkforceState, logId: string): TenderBill | undefined {
  return s.tenderBills.find((b) => b.dayLogIds.includes(logId));
}

/** A day on an approved or paid bill is a closed record. */
export function isLogLocked(s: WorkforceState, logId: string): boolean {
  const b = billForLog(s, logId);
  return !!b && b.status !== "draft";
}

/**
 * Approved days in a period not yet on any bill — or on this one, when
 * re-opening a draft, so its own days stay selectable. A sheet still waiting
 * for its sign-off is not billable.
 */
export function billableLogs(
  s: WorkforceState,
  tenderId: string,
  from: string,
  to: string,
  exceptBillId?: string,
): TenderDayLog[] {
  return logsForTender(s, tenderId)
    .filter((l) => l.date >= from && l.date <= to && dayStatus(l) === "approved")
    .filter((l) => {
      const b = billForLog(s, l.id);
      return !b || b.id === exceptBillId;
    })
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Where a new bill's period starts: the day after the last bill, or the first unbilled day. */
export function nextBillPeriod(s: WorkforceState, tenderId: string, today = todayISO()): { from: string; to: string } {
  const last = billsForTender(s, tenderId)[0];
  if (last) return { from: isoAddDays(last.to, 1), to: today };
  const unbilled = logsForTender(s, tenderId)
    .filter((l) => !billForLog(s, l.id) && dayStatus(l) === "approved")
    .map((l) => l.date)
    .sort();
  return { from: unbilled[0] ?? isoAddDays(today, -6), to: today };
}

export function nextBillNumber(s: WorkforceState, tenderId: string): number {
  return billsForTender(s, tenderId).reduce((m, b) => Math.max(m, b.number), 0) + 1;
}

export function nextTenderCode(s: WorkforceState, projectId: string): string {
  const used = new Set(s.workTenders.filter((t) => t.projectId === projectId).map((t) => t.code));
  for (let n = 1; ; n++) {
    const code = `WT-${String(n).padStart(2, "0")}`;
    if (!used.has(code)) return code;
  }
}

export interface TenderSummary {
  days: number;
  lastDate?: string;
  outturn: number;
  nmr: number;
  /** Value of days recorded but not yet on any bill. */
  unbilled: number;
  /** Held back across approved and paid bills. */
  retentionHeld: number;
  paid: number;
  /** Approved, not yet paid. */
  due: number;
  drafts: number;
  /** Day sheets submitted or verified, not yet approved. */
  awaiting: number;
}

export function tenderSummary(s: WorkforceState, tender: WorkTender): TenderSummary {
  const logs = logsForTender(s, tender.id);
  const bills = billsForTender(s, tender.id);
  let outturn = 0;
  let nmr = 0;
  let unbilled = 0;
  let awaiting = 0;
  for (const l of logs) {
    const t = dayTotals(tender, l);
    outturn += t.outturn;
    nmr += t.nmr;
    if (isAwaiting(l)) awaiting++;
    else if (dayStatus(l) === "approved" && !billForLog(s, l.id)) unbilled += t.outturn + t.nmr;
  }
  let retentionHeld = 0;
  let paid = 0;
  let due = 0;
  let drafts = 0;
  for (const b of bills) {
    if (b.status === "draft") {
      drafts++;
      continue;
    }
    retentionHeld += b.retention;
    if (b.status === "paid") paid += b.payable;
    else due += b.payable;
  }
  return {
    days: new Set(logs.map((l) => l.date)).size,
    lastDate: logs[0]?.date,
    outturn: r2(outturn),
    nmr: r2(nmr),
    unbilled: r2(unbilled),
    retentionHeld: r2(retentionHeld),
    paid: r2(paid),
    due: r2(due),
    drafts,
    awaiting,
  };
}

/* -------------------------------------------------------------- export */

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function dayName(iso: string): string {
  return DAY_NAMES[new Date(`${iso}T00:00:00`).getDay()];
}

export const REGISTER_HEADERS = [
  "Date",
  "Day",
  "Mestry name",
  "Work category",
  "Category",
  "Workmen rate (₹/day)",
  "No. of persons",
  "Timings",
  "Man-days",
  "NMR amount (₹)",
  "Work description",
  "Quantity",
  "Unit",
  "Rate (₹)",
  "Out-turn (₹)",
];

/**
 * The master-list register: one row per labour line and per work line, in
 * the column order of the site's own sheet, so it pastes straight in.
 */
export function registerRows(tender: WorkTender, logs: TenderDayLog[]): Array<Array<string | number>> {
  const rows: Array<Array<string | number>> = [];
  const ordered = [...logs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const log of ordered) {
    const n = Math.max(log.labour.length, log.work.length, 1);
    for (let i = 0; i < n; i++) {
      const l = log.labour[i];
      const w = log.work[i];
      const item = w ? rateItemOf(tender, w.rateItemId) : undefined;
      rows.push([
        i === 0 ? log.date : "",
        i === 0 ? dayName(log.date) : "",
        i === 0 ? tender.mestryName : "",
        l ? (l.basis === "nmr" ? "NMR work" : "Rate work") : "",
        l?.category ?? "",
        l ? wageFor(tender, l.category) : "",
        l?.persons ?? "",
        l ? `${fmtHHMM(l.start)} – ${fmtHHMM(l.end)}${l.breakMinutes ? ` (break ${l.breakMinutes}m)` : ""}` : "",
        l ? r2(lineDays(tender, l) * l.persons) : "",
        l && l.basis === "nmr" ? labourCost(tender, l) : "",
        item ? `${item.description}${w?.location ? ` — ${w.location}` : ""}` : "",
        w?.qty ?? "",
        item?.unit ?? "",
        item?.rate ?? "",
        w && item ? r2(w.qty * item.rate) : "",
      ]);
    }
  }
  return rows;
}
