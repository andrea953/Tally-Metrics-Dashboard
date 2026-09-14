import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CHART_COLORS } from "@/lib/constants";
import { TallySummary } from "@workspace/api-client-react";
import { formatPercent } from "@/lib/utils";

export function KpiCards({ data, loading }: { data?: TallySummary; loading: boolean }) {
  const renderCard = (title: string, value: string | number, detail: string, isPercent = false) => (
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
              {isPercent ? formatPercent(Number(value)) : value}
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
      {renderCard("Total Submissions", data?.submissions ?? 0, `${data?.completedSubmissions ?? 0} completed · ${data?.partialSubmissions ?? 0} partial`)}
      {renderCard("Calendar Conversion", data?.conversionRate ?? 0, `${data?.unmatchedSubmissions ?? 0} not matched`, true)}
      {renderCard("Calendar Bookings", data?.assignedBookings ?? 0, `${data?.assignmentCalendarMismatches ?? 0} assignment/calendar mismatch`)}
      {renderCard("EA Follow-ups", data?.pendingFollowUps ?? 0, `${data?.followUpsAssigned ?? 0} with Target_Planner assigned`)}
    </div>
  );
}
