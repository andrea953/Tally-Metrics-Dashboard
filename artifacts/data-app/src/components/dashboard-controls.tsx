import { useState, useEffect, useRef } from "react";
import { RefreshCw, ChevronDown, Check, Sun, Moon, Printer, Download } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { getGetTallySummaryQueryKey, getGetTallyTrendsQueryKey, getGetTallyPlannersQueryKey, getGetTallyFollowUpsQueryKey } from "@workspace/api-client-react";

const INTERVAL_OPTIONS = [
  { label: "Every 5 min", ms: 5 * 60 * 1000 },
  { label: "Every 15 min", ms: 15 * 60 * 1000 },
  { label: "Every 1 hour", ms: 60 * 60 * 1000 },
  { label: "Every 24 hours", ms: 24 * 60 * 60 * 1000 },
];

export function DarkModeToggle({ isDark, setIsDark }: { isDark: boolean; setIsDark: (d: boolean | ((prev: boolean) => boolean)) => void }) {
  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
  }, [isDark]);

  return (
    <button
      onClick={() => setIsDark((d) => !d)}
      className="flex items-center justify-center w-[26px] h-[26px] rounded-[6px] transition-colors"
      style={{ backgroundColor: isDark ? "rgba(255,255,255,0.1)" : "#F0F1F2", color: isDark ? "#c8c9cc" : "#4b5563" }}
      aria-label="Toggle dark mode"
    >
      {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
    </button>
  );
}

export function PdfExportButton({ isDark, disabled }: { isDark: boolean; disabled: boolean }) {
  return (
    <button
      onClick={() => window.print()}
      disabled={disabled}
      className="flex items-center justify-center w-[26px] h-[26px] rounded-[6px] transition-colors disabled:opacity-50"
      style={{ backgroundColor: isDark ? "rgba(255,255,255,0.1)" : "#F0F1F2", color: isDark ? "#c8c9cc" : "#4b5563" }}
      aria-label="Export as PDF"
    >
      <Printer className="w-3.5 h-3.5" />
    </button>
  );
}

export function SplitRefreshButton({ loading, isDark, onRefresh }: { loading: boolean; isDark: boolean; onRefresh?: () => void }) {
  const queryClient = useQueryClient();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [selectedIntervalMs, setSelectedIntervalMs] = useState(5 * 60 * 1000);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (loading) {
      setIsSpinning(true);
      return;
    }

    const timeoutId = window.setTimeout(() => setIsSpinning(false), 600);
    return () => window.clearTimeout(timeoutId);
  }, [loading]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleRefresh = () => {
    if (onRefresh) {
      onRefresh();
      return;
    }
    queryClient.invalidateQueries({ queryKey: getGetTallySummaryQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetTallyTrendsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetTallyPlannersQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetTallyFollowUpsQueryKey() });
  };

  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(handleRefresh, selectedIntervalMs);
    return () => clearInterval(id);
  }, [autoRefresh, selectedIntervalMs, onRefresh]);

  return (
    <div className="relative" ref={dropdownRef}>
      <div
        className="flex items-center rounded-[6px] overflow-hidden h-[26px] text-[12px]"
        style={{ backgroundColor: isDark ? "rgba(255,255,255,0.1)" : "#F0F1F2", color: isDark ? "#c8c9cc" : "#4b5563" }}
      >
        <button onClick={handleRefresh} disabled={loading} className="flex items-center gap-1 px-2 h-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors disabled:opacity-50 font-medium">
          <RefreshCw className={`w-3.5 h-3.5 ${isSpinning ? "animate-spin" : ""}`} />
          Refresh
        </button>
        <div className="w-px h-4 shrink-0" style={{ backgroundColor: isDark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.15)" }} />
        <button onClick={() => setDropdownOpen((o) => !o)} className="flex items-center justify-center px-1.5 h-full hover:bg-black/5 dark:hover:bg-white/10 transition-colors">
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>
      {dropdownOpen && (
        <div className="absolute right-0 top-[30px] w-[200px] bg-popover border border-border rounded-lg shadow-lg p-2 z-50 animate-in fade-in zoom-in-95 duration-100">
          <div className="flex items-center justify-between mb-2 px-2 pt-1">
            <span className="text-sm font-medium text-foreground">Auto-refresh</span>
            <button
              onClick={() => setAutoRefresh(!autoRefresh)}
              className={`w-8 h-4 rounded-full relative transition-colors ${autoRefresh ? 'bg-primary' : 'bg-muted'}`}
            >
              <span className={`absolute top-0.5 left-0.5 w-3 h-3 rounded-full bg-background transition-transform ${autoRefresh ? 'translate-x-4' : 'translate-x-0'}`} />
            </button>
          </div>
          <div className="space-y-1">
            {INTERVAL_OPTIONS.map((opt) => (
              <button
                key={opt.label}
                onClick={() => { setSelectedIntervalMs(opt.ms); setAutoRefresh(true); setDropdownOpen(false); }}
                className="flex items-center justify-between w-full px-2 py-1.5 text-sm rounded-md hover:bg-muted transition-colors text-foreground"
              >
                <span>{opt.label}</span>
                {selectedIntervalMs === opt.ms && <Check className="w-4 h-4 text-primary" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function CsvExportButton({ data, filename, isDark, loading }: { data: any[]; filename: string; isDark: boolean; loading: boolean }) {
  if (loading || !data || data.length === 0) return null;
  
  const handleExport = () => {
    import("@/lib/utils").then(({ exportChartToCSV }) => {
      exportChartToCSV(data, filename);
    });
  };

  return (
    <button
      onClick={handleExport}
      className="print:hidden flex items-center justify-center w-[26px] h-[26px] rounded-[6px] transition-colors hover:opacity-80"
      style={{ backgroundColor: isDark ? "rgba(255,255,255,0.1)" : "#F0F1F2", color: isDark ? "#c8c9cc" : "#4b5563" }}
      aria-label="Export chart data as CSV"
    >
      <Download className="w-3.5 h-3.5" />
    </button>
  );
}
