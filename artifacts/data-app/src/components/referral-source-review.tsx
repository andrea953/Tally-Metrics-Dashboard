import type { ReferralSourceReview } from "@workspace/api-client-react";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { Link } from "wouter";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

function formatSubmittedDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "America/Toronto",
  }).format(date);
}

export function ReferralSourceReviewCard({
  data,
  loading,
  periodLabel,
}: {
  data: ReferralSourceReview | null;
  loading: boolean;
  periodLabel?: string;
}) {
  return (
    <section aria-labelledby="referral-source-review-heading">
      <h2 id="referral-source-review-heading" className="sr-only">Referral answers to review</h2>
      <Card className="overflow-hidden">
        <details className="group">
          <summary className="focus-ring flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0">
              <span className="block text-sm font-semibold">Referral answers to review</span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground" title={periodLabel}>
                {periodLabel ?? "Selected reporting window"} · all planners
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
            {loading ? (
              <div className="space-y-3" aria-label="Loading referral review list" aria-busy="true">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </div>
            ) : data === null ? (
              <p className="text-sm text-muted-foreground">
                Review data is unavailable because full Tally history was not verified for this period.
              </p>
            ) : data.total === 0 ? (
              <p className="text-sm text-muted-foreground">
                No mixed or uncategorized referral answers in this reporting window.
              </p>
            ) : (
              <>
                <p className="mb-3 text-xs text-muted-foreground">
                  {data.truncated
                    ? `Showing the ${data.records.length} newest of ${data.total} flagged answers.`
                    : `Showing all ${data.total} flagged answers.`}
                  {" "}Contact details are redacted. Open a submission to review its full answers.
                </p>
                <ul className="max-h-[460px] space-y-2 overflow-y-auto" aria-label="Referral answers needing review">
                  {data.records.map((record) => {
                    const dateLabel = formatSubmittedDate(record.submittedAt);
                    return (
                      <li key={record.id} className="rounded-lg border border-border bg-background p-3 sm:p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold tabular-nums text-muted-foreground">{dateLabel}</span>
                          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                            record.category === "Multiple sources"
                              ? "bg-fuchsia-500/10 text-fuchsia-800 dark:text-fuchsia-300"
                              : "bg-lime-500/15 text-lime-900 dark:text-lime-300"
                          }`}>
                            {record.category}
                          </span>
                        </div>
                        <p className="mt-2 break-words text-sm leading-6 text-foreground" data-testid={`text-referral-review-${record.id}`}>
                          {record.answer}
                        </p>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                          <p className="text-xs leading-5 text-muted-foreground">
                            {record.completed ? "Completed" : "Partial"}
                            {" · Preference: "}{record.preference || "Not specified"}
                            {" · Assigned: "}{record.assignment || "Unassigned"}
                          </p>
                          <Link
                            href={`/submissions?submission=${encodeURIComponent(record.id)}`}
                            aria-label={`Open ${dateLabel} submission details`}
                            className="focus-ring inline-flex min-h-10 items-center gap-1.5 rounded-md px-2 text-sm font-semibold text-primary hover:bg-primary/5"
                          >
                            Open submission <ArrowUpRight size={14} aria-hidden="true" />
                          </Link>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        </details>
      </Card>
    </section>
  );
}
