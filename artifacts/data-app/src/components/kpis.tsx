import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowUp, ArrowDown } from "lucide-react";
import { CHART_COLORS } from "@/lib/constants";
import { TallySummary } from "@workspace/api-client-react";
import { formatPercent } from "@/lib/utils";

function WoWChange({ value, inverseTrend }: { value: number; inverseTrend?: boolean }) {
  if (value === 0) return <span className="text-muted-foreground text-sm">No change</span>;
  const isPositive = inverseTrend ? value < 0 : value > 0;
  const isUp = value > 0;
  const accentColor = isPositive ? CHART_COLORS.green : CHART_COLORS.red;
  return (
    <div className="flex items-center gap-1 mt-1" style={{ fontSize: "12px", color: "#6b7280" }}>
      {isUp ? <ArrowUp className="w-3 h-3" style={{ color: accentColor }} /> : <ArrowDown className="w-3 h-3" style={{ color: accentColor }} />}
      <span style={{ color: accentColor }}>{Math.abs(value).toFixed(1)}%</span>
      <span>vs last period</span>
    </div>
  );
}

export function KpiCards({ data, loading }: { data?: TallySummary; loading: boolean }) {
  const renderCard = (title: string, value: string | number, change: number, isPercent = false, inverseTrend = false) => (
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
            <WoWChange value={change} inverseTrend={inverseTrend} />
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
      {renderCard("Total Submissions", data?.submissions ?? 0, data?.comparisons?.submissions ?? 0)}
      {renderCard("Conversion Rate", data?.conversionRate ?? 0, data?.comparisons?.conversionRate ?? 0, true)}
      {renderCard("Assigned Bookings", data?.assignedBookings ?? 0, data?.comparisons?.assignedBookings ?? 0)}
      {renderCard("Pending Follow-ups", data?.pendingFollowUps ?? 0, data?.comparisons?.pendingFollowUps ?? 0, false, true)}
    </div>
  );
}
