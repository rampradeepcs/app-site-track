"use client";

/**
 * Work tenders on a project — one row per mestry.
 *
 * Each row answers the questions asked before a payment day: how much has
 * this gang built, how much is on day wages, what is recorded but not yet
 * billed, and what has been approved and is still to be paid.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ScreenHeader } from "@/components/shell";
import { Chip, EmptyState, SearchField, Segmented } from "@/components/ui";
import { IArrowR, IClipboard, IPlus } from "@/components/WfIcons";
import { canManageTenders } from "@/lib/access";
import { fmtDateShort } from "@/lib/format";
import { fmtINR } from "@/lib/payroll";
import { matches } from "@/lib/search";
import { useWorkforce } from "@/lib/store";
import { tenderSummary, tendersForProject } from "@/lib/tenders";

export default function TendersPage() {
  const router = useRouter();
  const { state } = useWorkforce();
  const [projectId, setProjectId] = useState(state.activeProjectId ?? state.projects[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<"active" | "closed">("active");
  const mayManage = canManageTenders(state, state.session?.userId);

  const all = useMemo(() => tendersForProject(state, projectId), [state, projectId]);
  const rows = useMemo(
    () =>
      all
        .filter((t) => t.status === show)
        .filter((t) => matches(query, t.mestryName, t.code, t.natureOfWork))
        .map((t) => ({ t, sum: tenderSummary(state, t) })),
    [all, show, query, state],
  );
  const totals = useMemo(() => {
    let unbilled = 0;
    let due = 0;
    for (const t of all.filter((x) => x.status === "active")) {
      const s = tenderSummary(state, t);
      unbilled += s.unbilled;
      due += s.due;
    }
    return { unbilled, due };
  }, [all, state]);
  const closedCount = all.filter((t) => t.status === "closed").length;
  const newHref = `/manager/tenders/edit?project=${projectId}`;

  return (
    <div>
      <ScreenHeader
        back
        title="Work tenders"
        sub={`${all.filter((t) => t.status === "active").length} mestries · ${fmtINR(Math.round(totals.unbilled))} unbilled · ${fmtINR(Math.round(totals.due))} due`}
        action={
          mayManage ? (
            <button className="wf-btn wf-btn-primary wf-btn-sm" onClick={() => router.push(newHref)} disabled={!projectId}>
              <IPlus size={15} /> Tender
            </button>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-3 px-4 pb-8">
        {state.projects.length > 1 && (
          <select className="wf-input" aria-label="Project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            {state.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}

        <SearchField value={query} onChange={setQuery} placeholder="Search mestry, code or work…" label="Search tenders" />

        {closedCount > 0 ? (
          <Segmented
            ariaLabel="Tender status"
            size="sm"
            value={show}
            onChange={setShow}
            options={[
              { value: "active", label: "Active" },
              { value: "closed", label: `Closed (${closedCount})` },
            ]}
          />
        ) : null}

        {rows.length === 0 ? (
          <EmptyState
            surface="inset"
            icon={<IClipboard size={22} />}
            title={all.length === 0 ? "No work let on this project yet." : "No tenders match."}
            body={
              all.length === 0
                ? "Add a mestry with their rate work and NMR wages, then record each day's labour and out-turn."
                : undefined
            }
            action={
              mayManage && all.length === 0 ? (
                <button className="wf-btn wf-btn-ghost wf-btn-sm" onClick={() => router.push(newHref)}>
                  <IPlus size={14} /> Let the first tender
                </button>
              ) : null
            }
          />
        ) : null}

        {rows.map(({ t, sum }) => (
          <Link
            key={t.id}
            href={`/manager/tender?id=${t.id}`}
            className="wf-card2 flex flex-col gap-2.5 px-3.5 py-3 transition hover:border-[var(--wf-line-strong)]"
          >
            <div className="flex items-center gap-2.5">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate font-semibold">{t.mestryName}</span>
                  <Chip tone={t.status === "active" ? "green" : "neutral"}>{t.code}</Chip>
                </span>
                <span className="mt-0.5 block truncate text-[0.72rem] text-[var(--wf-muted)]">
                  {t.natureOfWork || "Work tender"}
                  {sum.lastDate ? ` · last day ${fmtDateShort(sum.lastDate)}` : " · no days yet"}
                </span>
              </span>
              <IArrowR size={15} className="shrink-0 text-[var(--wf-faint)]" />
            </div>
            <div className="grid grid-cols-3 gap-2 text-[0.72rem]">
              <Money label="Out-turn" value={sum.outturn} />
              <Money label="NMR" value={sum.nmr} />
              <Money label="Unbilled" value={sum.unbilled} tone={sum.unbilled > 0 ? "amber" : undefined} />
            </div>
            {sum.due > 0 || sum.drafts > 0 || sum.awaiting > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {sum.awaiting > 0 ? (
                  <Chip tone="violet">
                    {sum.awaiting} day sheet{sum.awaiting > 1 ? "s" : ""} to approve
                  </Chip>
                ) : null}
                {sum.due > 0 ? <Chip tone="red">{fmtINR(sum.due)} approved, unpaid</Chip> : null}
                {sum.drafts > 0 ? <Chip tone="blue">{sum.drafts} draft bill{sum.drafts > 1 ? "s" : ""}</Chip> : null}
              </div>
            ) : null}
          </Link>
        ))}
      </div>
    </div>
  );
}

function Money({ label, value, tone }: { label: string; value: number; tone?: "amber" }) {
  return (
    <span className="min-w-0">
      <span className="block text-[0.64rem] uppercase tracking-[0.08em] text-[var(--wf-faint)]">{label}</span>
      <span
        className="block truncate font-semibold tabular-nums"
        style={tone === "amber" ? { color: "var(--wf-amber)" } : undefined}
      >
        {fmtINR(Math.round(value))}
      </span>
    </span>
  );
}
