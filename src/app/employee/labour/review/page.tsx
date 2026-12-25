"use client";

/**
 * A site engineer checking a mestry's sheet: the crew and quantities as the
 * mestry signed them, where the sheet is in its sign-off, and Verify or Send
 * back. He corrects nothing himself — a wrong sheet goes back with a note,
 * so the mestry's signature always stands under his own numbers.
 */

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ScreenHeader } from "@/components/shell";
import { DaySheetSummary, DayStatusChip, ReviewActions, SignOffTrail } from "@/components/tenders/DaySheet";
import { fmtDateShort, fmtWeekday } from "@/lib/format";
import { useWorkforce } from "@/lib/store";

export default function ReviewPage() {
  return (
    <Suspense fallback={null}>
      <ReviewScreen />
    </Suspense>
  );
}

function ReviewScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const { state, currentUser } = useWorkforce();
  const log = state.tenderDayLogs.find((l) => l.id === params.get("id"));
  const tender = log ? state.workTenders.find((t) => t.id === log.tenderId) : undefined;
  if (!log || !tender || (tender.siteEngineerId !== currentUser?.id && tender.mestryUserId !== currentUser?.id)) {
    return (
      <div>
        <ScreenHeader back="/employee/labour" title="Day sheet" sub="Not found" />
        <p className="wf-card2 mx-4 px-4 py-8 text-center text-sm text-[var(--wf-muted)]">
          This day sheet isn&apos;t one you can open.
        </p>
      </div>
    );
  }
  return (
    <div>
      <ScreenHeader
        back="/employee/labour"
        title={`${tender.mestryName} · ${fmtWeekday(log.date).slice(0, 3)}, ${fmtDateShort(log.date)}`}
        sub={`${tender.code} · ${tender.natureOfWork}`}
      />
      <div className="flex flex-col gap-3 px-4 pb-10">
        <div>
          <DayStatusChip log={log} />
        </div>
        <ReviewActions tender={tender} log={log} onDone={() => router.replace("/employee/labour")} />
        <DaySheetSummary tender={tender} log={log} />
        <SignOffTrail state={state} tender={tender} log={log} />
      </div>
    </div>
  );
}
