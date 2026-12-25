"use client";

/**
 * Letting work to a mestry, or changing what was let.
 *
 * `project` says where a new tender belongs; `id` names one being changed.
 */

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ScreenHeader } from "@/components/shell";
import { TenderForm } from "@/components/tenders/TenderForm";
import { useWorkforce } from "@/lib/store";

export default function TenderEditPage() {
  return (
    <Suspense fallback={null}>
      <TenderEditScreen />
    </Suspense>
  );
}

function TenderEditScreen() {
  const params = useSearchParams();
  const { state } = useWorkforce();
  const id = params.get("id");
  const tender = id ? (state.workTenders.find((t) => t.id === id) ?? null) : null;
  const projectId =
    tender?.projectId ?? (params.get("project") || state.activeProjectId || state.projects[0]?.id || "");

  if (id && !tender) {
    return (
      <div>
        <ScreenHeader back="/manager/tenders" title="Tender not found" />
        <p className="px-4 pt-6 text-center text-sm text-[var(--wf-muted)]">It may have been removed.</p>
      </div>
    );
  }
  return (
    <TenderForm
      key={tender?.id ?? "new"}
      projectId={projectId}
      editing={tender}
      backTo={tender ? `/manager/tender?id=${tender.id}` : `/manager/tenders`}
    />
  );
}
