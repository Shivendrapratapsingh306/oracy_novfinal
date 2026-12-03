import type { Metadata } from "next";
import { Suspense } from "react";
import { SavedReport } from "@/features/interview/SavedReport";

export const metadata: Metadata = { title: "Interview report" };

export default function ReportPage() {
  return (
    <Suspense fallback={<div className="min-h-screen pt-32 text-center text-sm text-mute">Loading report…</div>}>
      <SavedReport />
    </Suspense>
  );
}
