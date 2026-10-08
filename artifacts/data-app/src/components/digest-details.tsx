import type { TallySummary } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function DigestDetails({
  data,
  loading,
}: {
  data?: TallySummary;
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Skeleton className="h-[260px] rounded-lg" />
        <Skeleton className="h-[260px] rounded-lg" />
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Recorded client-selected planner preference</CardTitle>
          <p className="text-xs text-muted-foreground">
            Recorded Tally form preferences—not planner assignments or total calendar bookings.
            {" "}Window: {data.periodLabel}.
          </p>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[460px] text-sm">
              <thead className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Preference</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Leads</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Complete</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Partial</th>
                  {data.matching && <th className="px-3 py-2.5 text-right font-semibold">Eligible</th>}
                  <th className="px-3 py-2.5 text-right font-semibold">{data.matching ? "Matched" : "Booked"}</th>
                </tr>
              </thead>
              <tbody>
                {data.preferenceBreakdown.map((item) => (
                  <tr key={item.preference} className="border-b border-border last:border-0">
                    <td className="px-3 py-2.5 font-medium">{item.preference}</td>
                    <td className="px-3 py-2.5 text-right">{item.leads ?? "—"}</td>
                    <td className="px-3 py-2.5 text-right">{item.completed}</td>
                    <td className="px-3 py-2.5 text-right">{item.partial ?? "—"}</td>
                    {data.matching && <td className="px-3 py-2.5 text-right">{item.matchEligible ?? "—"}</td>}
                    <td className="px-3 py-2.5 text-right">{item.booked ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(data.preferenceBreakdown.find((item) => item.preference === "Missing preference")?.completed ?? 0) > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              {data.preferenceBreakdown.find((item) => item.preference === "Missing preference")?.completed} completed forms have no recorded planner preference.
              {" "}A zero in Complete means no selection for that planner was recorded on the completed forms available in this window—not zero clients or bookings.
            </p>
          )}
          {data.matching && (
            <div className="mt-4 space-y-2 text-xs text-muted-foreground">
              <p className="font-medium text-foreground">
                {data.matching.matchedSubmissions ?? "Unavailable"} verified matches · {data.matching.eligibleSubmissions} eligible completed submissions · {data.matching.excludedSubmissions} excluded
              </p>
              <p>Appointment observation end: {data.matching.observationEnd} (exclusive). Counts are by the client’s selected preference, not the appointment’s planner.</p>
              <p>{data.matching.detail}</p>
              <p>{data.matching.missingIdentityEvents} consultations missing usable client identity · {data.matching.ambiguousIdentityEvents} with ambiguous client identity across the calendar observation window.</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Consultation themes</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2 text-sm">
            {data.themes.length === 0 && (
              <li className="text-muted-foreground">No verified consultation-theme digest is available for this reporting window.</li>
            )}
            {data.themes.map((theme) => (
              <li key={theme} className="flex gap-2">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                <span>{theme}</span>
              </li>
            ))}
          </ul>
          <div className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            <span className="font-semibold">Coverage:</span> {data.coverage}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}