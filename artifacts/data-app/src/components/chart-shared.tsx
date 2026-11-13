import type { ReferralSourceMetric } from "@workspace/api-client-react";

export const REFERRAL_SOURCE_ORDER = [
  "AOP.ca",
  "Reddit",
  "Facebook (forum)",
  "Referral",
  "Google search/internet search",
  "AI",
  "Media",
  "FPAC",
  "Other website redirect",
  "Multiple sources",
  "Needs review",
  "Other",
  "Not specified",
] as const;

export const REFERRAL_SOURCE_COLORS: Record<ReferralSourceMetric["category"], string> = {
  "AOP.ca": "#3B82F6",
  Reddit: "#F97316",
  "Facebook (forum)": "#0EA5E9",
  Referral: "#8B5CF6",
  "Google search/internet search": "#FACC15",
  AI: "#2DD4BF",
  Media: "#DB2777",
  FPAC: "#D946EF",
  "Other website redirect": "#22D3EE",
  "Multiple sources": "#F43F5E",
  "Needs review": "#A3E635",
  Other: "#FB7185",
  "Not specified": "#C084FC",
};

export function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div style={{ backgroundColor: "#fff", borderRadius: "6px", padding: "10px 14px", border: "1px solid #e0e0e0", color: "#1a1a1a", fontSize: "13px" }}>
      <div style={{ marginBottom: "6px", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px" }}>
        {label}
      </div>
      {payload.map((entry: any, index: number) => (
        <div key={index} style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "3px" }}>
          {entry.color && entry.color !== "#ffffff" && (
            <span style={{ display: "inline-block", width: "10px", height: "10px", borderRadius: "2px", backgroundColor: entry.color, flexShrink: 0 }} />
          )}
          <span style={{ color: "#444" }}>{entry.name}</span>
          <span style={{ marginLeft: "auto", fontWeight: 600 }}>
            {typeof entry.value === "number" ? entry.value.toLocaleString() : entry.value}
          </span>
        </div>
      ))}
    </div>
  );
}

export function CustomLegend({ payload }: any) {
  if (!payload || payload.length === 0) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "8px 16px", fontSize: "13px", marginTop: "8px" }}>
      {payload.map((entry: any, index: number) => (
        <div key={index} style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <span style={{ display: "inline-block", width: "10px", height: "10px", borderRadius: "2px", backgroundColor: entry.color, flexShrink: 0 }} />
          <span>{entry.value}</span>
        </div>
      ))}
    </div>
  );
}


/** Parse YYYY-MM-DD at noon UTC so Toronto never shows the previous day. */
export function parseDateOnly(value: string): Date {
  return new Date(`${value.slice(0, 10)}T12:00:00Z`);
}

export function formatDateOnly(value: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }): string {
  return parseDateOnly(value).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });
}

export function formatDateRange(start: string, end: string): string {
  return `${formatDateOnly(start)} – ${formatDateOnly(end)}`;
}

export type TrendInterval = "month" | "quarter" | "year";
export const TREND_INTERVALS: { value: TrendInterval; label: string }[] = [
  { value: "month", label: "Month" },
  { value: "quarter", label: "Quarter" },
  { value: "year", label: "Year" },
];
