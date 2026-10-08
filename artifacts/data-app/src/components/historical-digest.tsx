import type { TallySummary } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type HistoricalDigest = NonNullable<TallySummary["historicalDigest"]>;

function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: string | number;
  detail?: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-muted/20 p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold text-primary">{value}</p>
      {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}

export function HistoricalDigestCard({
  data,
  currentPeriod,
}: {
  data: HistoricalDigest | null | undefined;
  currentPeriod: string;
}) {
  if (!data) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Verified historical snapshot · {data.periodLabel}</CardTitle>
        <p className="text-sm text-muted-foreground">
          Archived reference only: these figures cover this dated digest and are never substituted for live totals.
          {currentPeriod && <> They are not totals for the selected window ({currentPeriod}).</>}
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Metric
            label="Total submissions"
            value={data.submissions}
            detail={`${data.completedSubmissions} complete · ${data.partialSubmissions} partial`}
          />
          <Metric
            label="Calendar bookings"
            value={data.calendarBookings}
            detail={`${data.conversionRate.toFixed(1)}% conversion · ${data.unmatchedSubmissions} unmatched`}
          />
          <Metric
            label="EA follow-ups"
            value={data.pendingFollowUps}
            detail={`${data.followUpsAssigned} with Target_Planner assigned`}
          />
          <Metric
            label="Assignment/calendar mismatches"
            value={data.assignmentCalendarMismatches}
          />
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <div>
            <h3 className="mb-2 text-sm font-semibold">Client-selected planner preference</h3>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[460px] text-sm">
                <thead className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Preference</th>
                    <th className="px-3 py-2 text-right font-semibold">Leads</th>
                    <th className="px-3 py-2 text-right font-semibold">Complete</th>
                    <th className="px-3 py-2 text-right font-semibold">Partial</th>
                    <th className="px-3 py-2 text-right font-semibold">Booked</th>
                  </tr>
                </thead>
                <tbody>
                  {data.preferences.map((item) => (
                    <tr key={item.preference} className="border-b border-border last:border-0">
                      <td className="px-3 py-2 font-medium">{item.preference}</td>
                      <td className="px-3 py-2 text-right">{item.leads}</td>
                      <td className="px-3 py-2 text-right">{item.completed}</td>
                      <td className="px-3 py-2 text-right">{item.partial}</td>
                      <td className="px-3 py-2 text-right">{item.booked}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-5">
            <div>
              <h3 className="mb-2 text-sm font-semibold">Planner assignments and bookings</h3>
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full min-w-[350px] text-sm">
                  <thead className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Planner</th>
                      <th className="px-3 py-2 text-right font-semibold">Assigned</th>
                      <th className="px-3 py-2 text-right font-semibold">Calendar bookings</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.assignments.map((item) => (
                      <tr key={item.planner} className="border-b border-border last:border-0">
                        <td className="px-3 py-2 font-medium">{item.planner}</td>
                        <td className="px-3 py-2 text-right">{item.assigned}</td>
                        <td className="px-3 py-2 text-right">{item.bookings ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-sm font-semibold">Consultation themes</h3>
              <ul className="grid grid-cols-1 gap-1.5 text-sm text-muted-foreground sm:grid-cols-2">
                {data.themes.map((theme) => <li key={theme}>• {theme}</li>)}
              </ul>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
