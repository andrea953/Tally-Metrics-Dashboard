import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CHART_COLORS } from "@/lib/constants";
import { TallySummary } from "@workspace/api-client-react";
import { formatPercent } from "@/lib/utils";

export function KpiCards({ data, loading }: { data?: TallySummary; loading: boolean }) {
  const exclusionTotals = data?.calendarDiagnostics?.excludedByTitle ?? [];
  const exclusionsByReason = new Map(exclusionTotals.map(({ reason, count }) => [reason, count]));
  const excludedConsultations = exclusionTotals.reduce((sum, item) => sum + item.count, 0);
  const calendarDetail = data?.calendarSourceStatus !== "live" || !data.calendarDiagnostics
    ? "Calendar coverage incomplete or unavailable; counts are not zero-filled"
    : `${excludedConsultations} confirmed consultation-like events excluded by title (${exclusionsByReason.get("discovery_title") ?? 0} discovery · ${exclusionsByReason.get("planning_consultation_title") ?? 0} planning · ${exclusionsByReason.get("other_consultation_title") ?? 0} other) · ${data.calendarDiagnostics.ambiguousAttributionBookings} recognized bookings unattributed`;
  const renderCard = (title: string, value: string | number | null, detail: string, isPercent = false) => (
    <Card>
      <CardContent className="p-6">
        {loading ? (
          <>
            <Skeleton className="h-4 w-24 mb-2" />
            <Skeleton className="h-8 w-32 mb-1.5" />
            <Skeleton className="h-3 w-20" />
          </>
        ) : data ? (
          <>
            <p className="text-sm text-muted-foreground font-medium">{title}</p>
            <p className="text-3xl font-bold mt-1.5" style={{ color: CHART_COLORS.blue }}>
              {value === null ? "—" : isPercent ? formatPercent(Number(value)) : value}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground font-medium">{title}</p>
            <p className="text-3xl font-bold text-muted-foreground mt-1.5">--</p>
          </>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
      {renderCard(data?.submissions == null ? "Completed Submissions" : "Total Submissions", data?.submissions ?? data?.completedSubmissions ?? null, data?.partialSubmissions == null ? "Completed records only · total and partial counts unavailable" : `${data.completedSubmissions} completed · ${data.partialSubmissions} partial · unique submission IDs`)}
      {renderCard(data?.matching ? "Completed Submission Match Rate" : "Lead-to-Booking Conversion", data?.conversionRate ?? null, data?.matching ? data.matching.matchedSubmissions === null ? "Insufficient verified client identity coverage" : `${data.matching.matchedSubmissions} matched / ${data.matching.eligibleSubmissions} eligible completed · ${data.matching.excludedSubmissions} excluded` : data?.unmatchedSubmissions == null ? "No verified conversion data for this window" : `${data.unmatchedSubmissions} not matched`, true)}
      {renderCard("Recognized Calendar Bookings", data?.assignedBookings ?? null, calendarDetail)}
      {renderCard("EA Follow-ups Sent", data?.eaFollowUpsSent ?? null, data?.eaFollowUpsSent == null ? "Sent follow-up count unavailable" : "Confirmed sends by Toronto send date · drafts and uncertain sends excluded")}
    </div>
  );
}
