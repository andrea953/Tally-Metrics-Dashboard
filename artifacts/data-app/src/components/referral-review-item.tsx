import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ReferralCategoryUpdateCategory,
  getGetTallySummaryQueryKey,
  useUpdateReferralCategory,
  type ReferralSourceReviewItem,
} from "@workspace/api-client-react";
import { ArrowUpRight } from "lucide-react";
import { Link } from "wouter";

const categories = Object.values(ReferralCategoryUpdateCategory);

export function ReferralReviewItem({
  record, onSaved,
}: {
  record: ReferralSourceReviewItem;
  onSaved: (message: string) => void;
}) {
  const [selection, setSelection] = useState(record.reviewed ? record.category : "");
  const queryClient = useQueryClient();
  const mutation = useUpdateReferralCategory();
  useEffect(() => {
    setSelection(record.reviewed ? record.category : "");
  }, [record.category, record.reviewed]);

  const dateLabel = new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "short", day: "numeric", timeZone: "America/Toronto",
  }).format(new Date(record.submittedAt));
  const changed = selection !== "" && (!record.reviewed || selection !== record.category);

  const save = () => {
    if (!changed || mutation.isPending) return;
    const category = selection === "__automatic" ? null
      : categories.find(category => category === selection);
    if (category === undefined) return;
    mutation.mutate({ id: record.id, data: { category } }, {
      onSuccess: async () => {
        try {
          await queryClient.invalidateQueries(
            { queryKey: getGetTallySummaryQueryKey() },
            { throwOnError: true },
          );
          onSaved(category === null
            ? "Automatic categorization restored. Referral charts updated."
            : `Saved as ${category}. Referral charts updated. The original Tally answer is unchanged.`);
        } catch {
          onSaved("Category saved, but the charts could not be refreshed. Use Refresh to try again.");
        }
      },
    });
  };

  return (
    <li className="rounded-lg border border-border bg-background p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold tabular-nums text-muted-foreground">{dateLabel}</span>
        <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
          {record.reviewed ? `Reviewed · ${record.category}` : record.category}
        </span>
      </div>
      <p className="mt-2 break-words text-sm leading-6 text-foreground" data-testid={`text-referral-review-${record.id}`}>
        {record.answer}
      </p>
      <div className="mt-3">
        <label htmlFor={`referral-category-${record.id}`} className="mb-1.5 block text-xs font-semibold">
          Referral category
          <span className="sr-only"> for submission on {dateLabel}</span>
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <select
            id={`referral-category-${record.id}`}
            data-testid={`select-referral-category-${record.id}`}
            value={selection}
            onChange={event => { setSelection(event.target.value); mutation.reset(); }}
            disabled={mutation.isPending}
            aria-describedby={mutation.isError ? `referral-error-${record.id}` : undefined}
            className="focus-ring min-h-11 w-full min-w-0 flex-1 rounded-lg border border-border bg-card px-3 py-2 text-sm"
          >
            <option value="" disabled>Choose a category…</option>
            {categories.map(category => <option key={category} value={category}>{category}</option>)}
            {record.reviewed && <option value="__automatic">Use automatic category</option>}
          </select>
          <button
            type="button"
            onClick={save}
            disabled={!changed || mutation.isPending}
            data-testid={`button-save-referral-${record.id}`}
            className="focus-ring min-h-11 shrink-0 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            {mutation.isPending ? "Saving…" : "Save category"}
          </button>
        </div>
        {mutation.isError && (
          <p id={`referral-error-${record.id}`} role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
            Could not confirm the correction. Refresh and try again.
          </p>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <p className="text-xs leading-5 text-muted-foreground">
          {record.completed ? "Completed" : "Partial"}
          {" · Preference: "}{record.preference || "Not specified"}
          {" · Assigned: "}{record.assignment || "Unassigned"}
        </p>
        <Link
          href={`/submissions?submission=${encodeURIComponent(record.id)}`}
          aria-label={`Open ${dateLabel} submission details`}
          className="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm font-semibold text-primary hover:bg-primary/5"
        >
          Open submission <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      </div>
    </li>
  );
}
