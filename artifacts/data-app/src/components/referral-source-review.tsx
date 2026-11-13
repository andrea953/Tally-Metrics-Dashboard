import type { ReferralSourceReview } from "@workspace/api-client-react";
import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ReferralReviewItem } from "./referral-review-item";

export function ReferralSourceReviewCard({
  data,
  loading,
  periodLabel,
  plannerLabel = "all planners",
}: {
  data: ReferralSourceReview | null;
  loading: boolean;
  periodLabel?: string;
  plannerLabel?: string;
}) {
  const [savedMessage, setSavedMessage] = useState("");
  const statusRef = useRef<HTMLParagraphElement>(null);
  const handleSaved = (message: string) => {
    setSavedMessage(message);
    statusRef.current?.focus();
  };
  return (
    <section aria-labelledby="referral-source-review-heading">
      <h2 id="referral-source-review-heading" className="sr-only">Referral answers to review</h2>
      <Card className="overflow-hidden">
        <details className="group">
          <summary className="focus-ring flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0">
              <span className="block text-sm font-semibold">Referral answers to review</span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground" title={periodLabel}>
                {periodLabel ?? "Selected reporting window"} · {plannerLabel}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary" aria-live="polite">
                {loading ? "Loading" : data === null ? "Unavailable" : `${data.total} to review`}
              </span>
              <ChevronDown size={16} aria-hidden="true" className="text-muted-foreground transition-transform group-open:rotate-180" />
            </span>
          </summary>

          <div className="border-t border-border px-4 py-4">
            <p ref={statusRef} tabIndex={-1} role="status" aria-live="polite" className="focus-ring mb-3 rounded text-sm text-primary">{savedMessage}</p>
            {loading && !data ? (
              <div className="space-y-3" aria-label="Loading referral review list" aria-busy="true">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </div>
            ) : data === null ? (
              <p className="text-sm text-muted-foreground">
                Review data is unavailable because full Tally history was not verified for this period.
              </p>
            ) : (
              <>
                <p className="mb-3 text-xs text-muted-foreground">
                  {data.truncated
                    ? `Showing the ${data.records.length} newest of ${data.total} flagged answers.`
                    : `Showing all ${data.total} flagged answers.`}
                  {" "}Choose a category and save to update the charts. Contact details are redacted; original Tally answers are unchanged.
                </p>
                {data.total === 0 && <p className="text-sm text-muted-foreground">
                  No mixed or uncategorized referral answers in this reporting window.
                </p>}
                <ul className="max-h-[460px] space-y-2 overflow-y-auto" aria-label="Referral answers needing review">
                  {data.records.map(record => (
                    <ReferralReviewItem key={record.id} record={record} onSaved={handleSaved} />
                  ))}
                </ul>
                {data.reviewedTotal > 0 && (
                  <details className="mt-4 border-t border-border pt-3">
                    <summary className="focus-ring min-h-11 cursor-pointer py-2 text-sm font-semibold">
                      Reviewed answers · {data.reviewedTotal}
                    </summary>
                    <p className="mb-3 text-xs text-muted-foreground">
                      {data.reviewedTruncated ? `Showing the ${data.reviewedRecords.length} newest corrections. ` : ""}
                      You can change a saved category or choose “Use automatic category” to undo the correction.
                    </p>
                    <ul className="max-h-[460px] space-y-2 overflow-y-auto" aria-label="Reviewed referral answers">
                      {data.reviewedRecords.map(record => (
                        <ReferralReviewItem key={record.id} record={record} onSaved={handleSaved} />
                      ))}
                    </ul>
                  </details>
                )}
              </>
            )}
          </div>
        </details>
      </Card>
    </section>
  );
}
