"use client";
import { FeatureGate } from "@/components/FeatureGate";

export default function DailyLabourLayout({ children }: { children: React.ReactNode }) {
  return <FeatureGate feature="workTenders">{children}</FeatureGate>;
}
