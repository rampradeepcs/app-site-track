"use client";

/**
 * The mestry's way in, on his home screen: today's sheet for each tender he
 * keeps — start it, finish the draft, or see where it is in its sign-off —
 * and, for a site engineer, how many sheets wait for his check.
 *
 * Renders nothing for anyone who is neither, or when the company does not
 * have work tenders switched on.
 */

import Link from "next/link";
import { useFeature } from "@/components/FeatureGate";
import { IArrowR, IHardHat } from "@/components/WfIcons";
import { DayStatusChip } from "@/components/tenders/DaySheet";
import { todayISO } from "@/lib/format";
import { useWorkforce } from "@/lib/store";
import { dayStatus, dayTotals, logsForTender, sheetsToVerify, tendersForMestry } from "@/lib/tenders";

export function DailyLabourCard() {
  const on = useFeature("workTenders");
  const { state, currentUser } = useWorkforce();
  if (!on || !currentUser) return null;
  const mine = tendersForMestry(state, currentUser.id);
  const toVerify = sheetsToVerify(state, currentUser.id);
  if (!mine.length && !toVerify.length) return null;
  const today = todayISO();

  return (
    <div className="wf-card overflow-hidden">
      <Link href="/employee/labour" className="flex items-center gap-3 p-4 pb-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--wf-blue-soft)] text-[var(--wf-blue)]">
          <IHardHat size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[0.68rem] font-bold uppercase tracking-[0.09em] text-[var(--wf-muted)]">
            Daily labour
          </span>
          <span className="block truncate font-semibold">
            {mine.length ? "Your crew today" : `${toVerify.length} sheet${toVerify.length > 1 ? "s" : ""} to verify`}
          </span>
        </span>
        <IArrowR size={16} className="shrink-0 text-[var(--wf-faint)]" />
      </Link>
      {mine.map((t) => {
        const todays = logsForTender(state, t.id, { includeDrafts: true }).find((l) => l.date === today);
        const open = !todays || ["draft", "returned"].includes(dayStatus(todays));
        return (
          <div key={t.id} className="flex items-center gap-2 border-t border-[var(--wf-line)] px-4 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[0.82rem] font-semibold">
                {t.code} · {t.natureOfWork || t.mestryName}
              </span>
              <span className="mt-0.5 block text-[0.72rem] text-[var(--wf-muted)]">
                {todays ? (
                  <span className="flex items-center gap-1.5">
                    {dayTotals(t, todays).persons} persons <DayStatusChip log={todays} />
                  </span>
                ) : (
                  "Not entered yet"
                )}
              </span>
            </span>
            {open ? (
              <Link
                href={`/employee/labour/day?tender=${t.id}${todays ? `&id=${todays.id}` : ""}`}
                className="wf-btn wf-btn-primary wf-btn-sm"
              >
                {todays ? "Continue" : "Enter crew"}
              </Link>
            ) : null}
          </div>
        );
      })}
      {mine.length && toVerify.length ? (
        <Link href="/employee/labour" className="block border-t border-[var(--wf-line)] px-4 py-2.5 text-[0.8rem] font-semibold text-[var(--wf-blue)]">
          {toVerify.length} sheet{toVerify.length > 1 ? "s" : ""} to verify
        </Link>
      ) : null}
    </div>
  );
}
