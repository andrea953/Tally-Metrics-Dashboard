import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CsvExportButton } from "@/components/dashboard-controls";
import { REFERRAL_SOURCE_COLORS } from "@/components/chart-shared";
import type { ReferralSourceMatchMetric } from "@workspace/api-client-react";

const SMALL_SAMPLE = 10;

export function ReferralSourceMatchTable({
  data, loading, isDark, periodLabel, plannerLabel, matchingDetail,
}: {
  data: ReferralSourceMatchMetric[] | null; loading: boolean; isDark: boolean;
  periodLabel?: string; plannerLabel: string; matchingDetail?: string | null;
}) {
  const rows = [...(data ?? [])].sort((a, b) => b.eligibleSubmissions - a.eligibleSubmissions);
  const totals = rows.reduce((t, r) => ({ e: t.e + r.eligibleSubmissions, m: t.m + r.matchedSubmissions }), { e: 0, m: 0 });
  const rate = (m: number, e: number) => (e > 0 ? `${((m / e) * 100).toFixed(1)}%` : "—");
  const csv = rows.map((r) => ({
    period: periodLabel ?? "", planner: plannerLabel, category: r.category,
    eligibleCompletedSubmissions: r.eligibleSubmissions, verifiedMatchedSubmissions: r.matchedSubmissions,
    observedMatchRate: r.eligibleSubmissions > 0 ? (r.matchedSubmissions / r.eligibleSubmissions).toFixed(4) : "",
  }));

  return (
    <Card className="min-w-0" data-testid="card-referral-matches">
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 px-4 pb-2 pt-4">
        <div className="min-w-0">
          <CardTitle className="text-base">Verified meetings by referral source</CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            Submission cohort · forms submitted in {periodLabel ?? "the selected reporting window"} · {plannerLabel} · not counted by appointment date
          </p>
        </div>
        <CsvExportButton data={csv} filename="tally-referral-source-meetings.csv" isDark={isDark} loading={loading} />
      </CardHeader>
      <CardContent className="pt-2">
        {loading ? <Skeleton className="h-[240px] w-full" /> : data === null ? (
          <div className="flex min-h-[160px] items-center justify-center rounded-lg border border-dashed border-border px-5 text-center text-sm text-muted-foreground">
            Unavailable — complete Tally and calendar history could not be verified for this window. This is not a zero.
          </div>
        ) : rows.length === 0 ? (
          <div className="flex min-h-[160px] items-center justify-center rounded-lg border border-dashed border-border px-5 text-center text-sm text-muted-foreground">
            No eligible completed submissions in this reporting window.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[520px] text-sm">
              <caption className="sr-only">Eligible completed submissions, verified matched submissions and observed match rate per referral source</caption>
              <thead className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2.5 font-semibold">Referral source</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">Eligible completed</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">Verified matched</th>
                  <th scope="col" className="w-[34%] px-3 py-2.5 font-semibold">Observed match rate</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const pct = r.eligibleSubmissions > 0 ? (r.matchedSubmissions / r.eligibleSubmissions) * 100 : 0;
                  return (
                    <tr key={r.category} className="border-b border-border last:border-0" data-testid={`row-referral-match-${r.category}`}>
                      <th scope="row" className="px-3 py-2 text-left font-medium">
                        <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ backgroundColor: REFERRAL_SOURCE_COLORS[r.category] }} aria-hidden="true" />
                        {r.category}
                      </th>
                      <td className="px-3 py-2 text-right tabular-nums">{r.eligibleSubmissions}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.matchedSubmissions}</td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                            <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: REFERRAL_SOURCE_COLORS[r.category] }} />
                          </div>
                          <span className="w-12 text-right text-xs tabular-nums">{rate(r.matchedSubmissions, r.eligibleSubmissions)}</span>
                          {r.eligibleSubmissions > 0 && r.eligibleSubmissions < SMALL_SAMPLE && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 dark:bg-amber-900/50 dark:text-amber-100" title="Fewer than 10 eligible submissions">Small n</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t border-border bg-muted/30 text-xs font-semibold">
                <tr>
                  <th scope="row" className="px-3 py-2 text-left">All sources</th>
                  <td className="px-3 py-2 text-right tabular-nums">{totals.e}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{totals.m}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{rate(totals.m, totals.e)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
          Eligible is not all leads: only completed submissions with one valid client email appearing once in verified history. Rates on fewer than {SMALL_SAMPLE} eligible submissions are unreliable. No verified match is not proof that no meeting was booked.
          {matchingDetail ? ` ${matchingDetail}` : ""}
        </p>
      </CardContent>
    </Card>
  );
}
