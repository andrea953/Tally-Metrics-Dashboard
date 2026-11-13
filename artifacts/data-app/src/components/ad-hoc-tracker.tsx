import type { AdHocTracker } from "@workspace/api-client-react";
import { Info, MessageCircleQuestion } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

function fmt(value: number | null | undefined) {
  return value === null || value === undefined ? "Unavailable" : value.toLocaleString("en-CA");
}

function Metric({ label, value, hint, testId, emphasis, tooltip }: { label: string; value: number | null; hint: string; testId: string; emphasis?: boolean; tooltip?: string }) {
  const unavailable = value === null;
  return (
    <div className={`min-w-0 rounded-xl border p-3.5 ${emphasis ? "border-primary/40 bg-primary/[0.05]" : "border-border bg-background/60"}`}>
      <dt className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
        {label}
        {tooltip && (
          <TooltipProvider delayDuration={200}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button type="button" aria-label={`What ${label.toLowerCase()} means`} className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Info size={14} aria-hidden="true" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="top" align="start" className="max-w-80 whitespace-normal text-left text-xs font-normal normal-case leading-5 tracking-normal">
                {tooltip}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </dt>
      <dd className={`mt-1.5 tabular-nums ${unavailable ? "text-sm font-semibold text-muted-foreground" : "text-2xl font-bold tracking-tight"}`} data-testid={testId}>
        {fmt(value)}
      </dd>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">{hint}</p>
    </div>
  );
}

export function AdHocTrackerCard({ data, loading, periodLabel, plannerLabel }: {
  data: AdHocTracker | null | undefined;
  loading: boolean;
  periodLabel?: string;
  plannerLabel: string;
}) {
  return (
    <section aria-labelledby="adhoc-heading" className="rounded-2xl border border-border bg-card p-4 sm:p-5" data-testid="section-adhoc-tracker">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-3xl">
          <div className="flex items-center gap-2 text-primary">
            <MessageCircleQuestion size={16} aria-hidden="true" />
            <p className="text-[11px] font-bold uppercase tracking-[0.14em]">Ad hoc tracker</p>
          </div>
          <h2 id="adhoc-heading" className="mt-1.5 text-lg font-bold tracking-tight">Ad hoc advice requests</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            Ad hoc intent means the structured Relationship answer “I just have a couple of questions that I’m seeking advice on.”
            {periodLabel ? ` ${periodLabel}` : ""} · Meetings: {plannerLabel}
          </p>
        </div>
      </div>

      {loading && !data ? (
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true" aria-label="Loading ad hoc tracker">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-muted" />)}
        </div>
      ) : !data ? (
        <p className="mt-4 rounded-xl border border-dashed border-border bg-muted/40 p-4 text-sm text-muted-foreground" data-testid="status-adhoc-unavailable">
          Ad hoc tracking is unavailable because the full Tally source (including partial submissions) could not be checked. No counts have been estimated.
        </p>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
            <Metric label="Requests" value={data.intakeSubmissions} testId="text-adhoc-requests"
              hint={`All planners · includes partials · ${data.completedSubmissions.toLocaleString("en-CA")} completed`} />
            <Metric label="Verified matches" value={data.matchedSubmissions} testId="text-adhoc-matched" emphasis
              tooltip="Counts completed ad hoc submissions with a valid client email that appears only once in verified Tally history, matched to exactly one non-staff attendee on a confirmed ad hoc calendar event dated on or after submission. Missing or repeated emails and ambiguous attendees are not verified. A match confirms the calendar association, not that the meeting took place or that the request caused it."
              hint={data.eligibleSubmissions === null ? "Match-eligible count unavailable" : `Meeting host: ${plannerLabel} · ${data.eligibleSubmissions.toLocaleString("en-CA")} eligible submissions across all planners`} />
            <Metric label="No verified match" value={data.withoutVerifiedMatch} testId="text-adhoc-unmatched"
              hint={data.notVerifiableSubmissions === null ? "All planners · not proof that no meeting was booked" : `All planners · not proof of no booking · ${data.notVerifiableSubmissions.toLocaleString("en-CA")} not verifiable`} />
            <Metric label="Ad hoc calendar bookings" value={data.calendarBookings} testId="text-adhoc-bookings"
              hint="Confirmed ad hoc meetings by appointment date and actual host" />
          </dl>

          <p className="mt-3 text-xs leading-5 text-muted-foreground">
            Matches are unique-email completed submissions with a confirmed later ad hoc meeting, which may fall after this window. This is not a conversion rate for all leads.
          </p>

          <div className="mt-4 overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[440px] text-sm">
              <caption className="sr-only">Ad hoc verified matches and calendar bookings by meeting planner</caption>
              <thead className="bg-muted/50 text-left text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2">Meeting planner</th>
                  <th scope="col" className="px-3 py-2 text-right">Verified matches</th>
                  <th scope="col" className="px-3 py-2 text-right">Calendar bookings</th>
                </tr>
              </thead>
              <tbody>
                {data.byPlanner.length === 0 ? (
                  <tr><td colSpan={3} className="px-3 py-4 text-center text-muted-foreground">No ad hoc meetings in this window.</td></tr>
                ) : data.byPlanner.map((row) => (
                  <tr key={row.planner} className="border-t border-border" data-testid={`row-adhoc-planner-${row.planner}`}>
                    <th scope="row" className="px-3 py-2 text-left font-semibold">{row.planner}</th>
                    <td className={`px-3 py-2 text-right tabular-nums ${row.matchedSubmissions === null ? "text-muted-foreground" : ""}`}>{fmt(row.matchedSubmissions)}</td>
                    <td className={`px-3 py-2 text-right tabular-nums ${row.calendarBookings === null ? "text-muted-foreground" : ""}`}>{fmt(row.calendarBookings)}</td>
                  </tr>
                ))}
                {(() => {
                  const extra = data.unattributedCalendarBookings;
                  const unmatchedHost = data.matchedSubmissions === null ? null
                    : data.matchedSubmissions - data.byPlanner.reduce((sum, row) => sum + (row.matchedSubmissions ?? 0), 0);
                  return (typeof extra === "number" && extra > 0) || (unmatchedHost !== null && unmatchedHost > 0) ? (
                    <tr className="border-t border-border bg-muted/30" data-testid="row-adhoc-unattributed">
                      <th scope="row" className="px-3 py-2 text-left font-semibold">No verified planner attribution</th>
                      <td className="px-3 py-2 text-right tabular-nums">{fmt(unmatchedHost)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmt(extra)}</td>
                    </tr>
                  ) : null;
                })()}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            Ad hoc requests do not require an intake planner. Request, eligible and unmatched totals cover all planners in the selected submission window. The planner filter applies only to verified meeting hosts. Calendar bookings use appointment dates and can include appointments with no Tally submission or an earlier intake, so bookings and matches need not agree. “Unavailable” means the source could not be checked, not zero.
          </p>
        </>
      )}
    </section>
  );
}
