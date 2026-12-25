"use client";

/**
 * Work tenders are a plan feature the platform switches on per company, so a
 * deep link into any of these screens meets the same gate as the menu does.
 */

import { FeatureGate } from "@/components/FeatureGate";

export default function WorkTendersLayout({ children }: { children: React.ReactNode }) {
  return <FeatureGate feature="workTenders">{children}</FeatureGate>;
}
