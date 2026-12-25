"use client";

/**
 * Daily labour — where a mestry starts his day's entry, and where a site
 * engineer finds the sheets waiting for his check.
 *
 * A mestry sees each tender he works on with today's sheet up front (start
 * it, carry on with the draft, or see where it is in its sign-off), then his
 * recent sheets. A site engineer sees what has been submitted to him.
 */

import Link from "next/link";
import { useMemo } from "react";
import { ScreenHeader } from "@/components/shell";
import { EmptyState } from "@/components/ui";
import { IArrowR, IClipboard, IHardHat, IPlus } from "@/components/WfIcons";
import { DayStatusChip } from "@/components/tenders/DaySheet";
import { fmtDateShort, fmtWeekday, todayISO } from "@/lib/format";
import { fmtINR } from "@/lib/payroll";
import { useWorkforce } from "@/lib/store";
import {
  dayStatus,
  dayTotals,
  logsForTender,
  sheetsToVerify,
  tendersForMestry,
} from "@/lib/tenders";
import type { TenderDayLog, WorkTender } from "@/lib/types";

export default function DailyLabourPage() {
  const { state, currentUser } = useWorkforce();
  const me = currentUser?.id ?? "";
  const mine = useMemo(() => tendersForMestry(state, me), [state, me]);
  const toVerify = useMemo(() => sheetsToVerify(state, me), [state, me]);
  const today = todayISO();

  return (
    <div>
      <ScreenHeader back="/employee/more" title="Daily labour" sub="Crew, work done, sign-off" />
      <div className="flex flex-col gap-4 px-4 pb-10">
        {mine.length === 0 && toVerify.length === 0 ? (
          <EmptyState
            surface="inset"
            icon={<IHardHat size={22} />}
            title="Nothing here for you yet."
            body="When the site office links you to a mestry's tender — as the mestry, or as the engineer who checks it — it appears here."
          />
        ) : null}

        {toVerify.length ? (
          <section className="flex flex-col gap-2">
            <p className="text-[0.72rem] font-bold uppercase tracking-[0.08em] text-[var(--wf-muted)]">
              To verify ({toVerify.length})
            </p>
            {toVerify.map((l) => {
              const t = state.workTenders.find((x) => x.id === l.tenderId)!;
              return <SheetRow key={l.id} tender={t} log={l} href={`/employee/labour/review?id=${l.id}`} who={t.mestryName} />;
            })}
          </section>
        ) : null}

        {mine.map((t) => {
          const logs = logsForTender(state, t.id, { includeDrafts: true });
          const todays = logs.find((l) => l.date === today);
          const returned = logs.filter((l) => dayStatus(l) === "returned");
          const project = state.projects.find((p) => p.id === t.projectId);
          return (
            <section key={t.id} className="flex flex-col gap-2">
              <div className="wf-card flex flex-col gap-3 p-4">
                <div>
                  <p className="text-[0.68rem] font-bold uppercase tracking-[0.09em] text-[var(--wf-muted)]">
                    {t.code} · {project?.name}
                  </p>
                  <p className="wf-display mt-0.5 text-[1.1rem]">{t.natureOfWork || "Work tender"}</p>
                  <p className="mt-0.5 text-[0.74rem] text-[var(--wf-muted)]">
                    {t.wageRates.map((w) => w.category).join(" · ")}
                  </p>
                </div>
                {todays ? (
                  <Link
                    href={`/employee/labour/day?tender=${t.id}&id=${todays.id}`}
                    className="wf-card2 flex items-center gap-2 px-3 py-2.5"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[0.84rem] font-semibold">Today · {dayTotals(t, todays).persons} persons</span>
                      <span className="mt-0.5 block">
                        <DayStatusChip log={todays} />
                      </span>
                    </span>
                    <span className="text-[0.78rem] font-semibold text-[var(--wf-blue)]">
                      {["draft", "returned"].includes(dayStatus(todays)) ? "Continue" : "View"}
                    </span>
                    <IArrowR size={15} className="text-[var(--wf-faint)]" />
                  </Link>
                ) : (
                  <Link href={`/employee/labour/day?tender=${t.id}`} className="wf-btn wf-btn-primary">
                    <IPlus size={16} /> Enter today&apos;s crew
                  </Link>
                )}
              </div>

              {returned.length ? (
                <p className="rounded-xl bg-[var(--wf-red-soft)] px-3 py-2 text-[0.78rem] text-[var(--wf-red)]">
                  {returned.length === 1 ? "1 sheet was" : `${returned.length} sheets were`} sent back — fix and resubmit.
                </p>
              ) : null}

              {logs.filter((l) => l.date !== today).length ? (
                <>
                  <p className="mt-1 text-[0.72rem] font-bold uppercase tracking-[0.08em] text-[var(--wf-muted)]">
                    Recent sheets
                  </p>
                  {logs
                    .filter((l) => l.date !== today)
                    .slice(0, 10)
                    .map((l) => (
                      <SheetRow key={l.id} tender={t} log={l} href={`/employee/labour/day?tender=${t.id}&id=${l.id}`} />
                    ))}
                </>
              ) : (
                <EmptyState
                  surface="inset"
                  icon={<IClipboard size={20} />}
                  title="No sheets yet."
                  body="Each day: your crew by category, their hours, and the work measured."
                />
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function SheetRow({ tender, log, href, who }: { tender: WorkTender; log: TenderDayLog; href: string; who?: string }) {
  const t = dayTotals(tender, log);
  return (
    <Link href={href} className="wf-card2 flex items-center gap-3 px-3.5 py-2.5 transition hover:border-[var(--wf-line-strong)]">
      <span className="min-w-0 flex-1">
        <span className="block text-[0.86rem] font-semibold">
          {who ? `${who} · ` : ""}
          {fmtWeekday(log.date).slice(0, 3)}, {fmtDateShort(log.date)}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.72rem] text-[var(--wf-muted)]">
          <span className="tabular-nums">{t.persons} persons</span>
          {t.outturn > 0 ? <span className="tabular-nums">out-turn {fmtINR(t.outturn)}</span> : null}
          <DayStatusChip log={log} />
        </span>
      </span>
      <IArrowR size={15} className="shrink-0 text-[var(--wf-faint)]" />
    </Link>
  );
}
