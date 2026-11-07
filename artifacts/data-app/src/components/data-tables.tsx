import { useState } from "react";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { PlannerMetric, FollowUp } from "@workspace/api-client-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPercent, formatDate } from "@/lib/utils";

function BaseTable<T>({ data, columns, loading, title, description }: { data: T[]; columns: ColumnDef<T, any>[]; loading: boolean; title: string; description?: string }) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 5 } },
  });

  return (
    <Card className="flex flex-col border border-border shadow-sm">
      <CardHeader className="px-5 pt-5 pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </CardHeader>
      <CardContent className="flex-1 px-5 pb-5">
        {loading ? (
          <div className="space-y-3 mt-2">
            <Skeleton className="h-10 w-full rounded-md" />
            {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-8 w-full rounded-md" />)}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-lg border border-border overflow-hidden bg-card">
              <table className="w-full text-sm text-left text-muted-foreground">
                <thead className="text-[13px] text-foreground bg-muted/40 border-b border-border">
                  {table.getHeaderGroups().map(hg => (
                    <tr key={hg.id}>
                      {hg.headers.map(h => (
                        <th key={h.id} className="px-4 py-3 font-semibold cursor-pointer select-none hover:bg-muted/60 transition-colors" onClick={h.column.getToggleSortingHandler()}>
                          <div className="flex items-center gap-1.5">
                            {flexRender(h.column.columnDef.header, h.getContext())}
                            {{ asc: " 🔼", desc: " 🔽" }[h.column.getIsSorted() as string] ?? null}
                          </div>
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody>
                  {table.getRowModel().rows.length > 0 ? (
                    table.getRowModel().rows.map(row => (
                      <tr key={row.id} className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors">
                        {row.getVisibleCells().map(cell => (
                          <td key={cell.id} className="px-4 py-2.5 text-foreground whitespace-nowrap">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={columns.length} className="px-4 py-12 text-center text-muted-foreground">
                        No results found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between text-[13px] text-muted-foreground">
              <div>
                Showing {table.getState().pagination.pageIndex * table.getState().pagination.pageSize + 1} to{" "}
                {Math.min((table.getState().pagination.pageIndex + 1) * table.getState().pagination.pageSize, table.getCoreRowModel().rows.length)} of {table.getCoreRowModel().rows.length}
              </div>
              <div className="flex gap-1.5">
                <button 
                  className="px-2.5 py-1.5 rounded-md border border-border bg-background hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed" 
                  onClick={() => table.previousPage()} 
                  disabled={!table.getCanPreviousPage()}
                >
                  Prev
                </button>
                <button 
                  className="px-2.5 py-1.5 rounded-md border border-border bg-background hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed" 
                  onClick={() => table.nextPage()} 
                  disabled={!table.getCanNextPage()}
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function PlannersTable({ data, loading, fullIntakeCoverage = false }: { data: PlannerMetric[]; loading: boolean; fullIntakeCoverage?: boolean }) {
  const titleExclusion = (planner: PlannerMetric, reason: string) =>
    planner.calendarTitleExclusions?.find((item) => item.reason === reason)?.count ?? "—";
  const columns: ColumnDef<PlannerMetric>[] = [
    { accessorKey: "planner", header: "Planner", cell: ({ row }) => <span className="font-medium">{row.original.planner}</span> },
    { accessorKey: "preferred", header: "Client-selected" },
    { accessorKey: "assigned", header: "Target assigned" },
    { accessorKey: "bookings", header: "Calendar", cell: ({ row }) => row.original.bookings ?? "—" },
    { id: "discoveryExcluded", header: "Discovery excluded", cell: ({ row }) => titleExclusion(row.original, "discovery_title") },
    { id: "planningExcluded", header: "Planning excluded", cell: ({ row }) => titleExclusion(row.original, "planning_consultation_title") },
    { id: "otherConsultationExcluded", header: "Other consult title excluded", cell: ({ row }) => titleExclusion(row.original, "other_consultation_title") },
    { accessorKey: "shareOfBookings", header: "Booking share", cell: ({ row }) => row.original.shareOfBookings === null ? "—" : formatPercent(row.original.shareOfBookings) },
  ];
  return <BaseTable data={data} columns={columns} loading={loading} title="Planner intake & recognized bookings" description={`${fullIntakeCoverage ? "Client-selected and target-assigned counts include completed and partial forms." : "Client-selected and target-assigned counts cover completed notifications only; partials unavailable."} A zero client-selected count is not zero assigned leads or overall interest. Calendar counts include only confirmed events with the approved complimentary-consultation title, by appointment date—not booking-creation date. The excluded columns count confirmed discovery, planning-consultation, and other consultation-like titles; they are diagnostics, not bookings. Shared events count once, and excluded events without a clear planner are included in the dashboard-level unattributed totals.`} />;
}

export function FollowUpsTable({ data, loading, reportedTotal, reportedAssigned }: { data: FollowUp[]; loading: boolean; reportedTotal: number | null; reportedAssigned: number | null }) {
  const columns: ColumnDef<FollowUp>[] = [
    { accessorKey: "client", header: "Client", cell: ({ row }) => <span className="font-medium">{row.original.client}</span> },
    { accessorKey: "planner", header: "Planner" },
    { accessorKey: "status", header: "Status", cell: ({ row }) => {
      const status = row.original.status;
      let color = "bg-muted text-muted-foreground";
      if (status === "Due today") color = "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300";
      if (status === "Overdue") color = "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-300";
      if (status === "Scheduled") color = "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300";
      return <span className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider ${color}`}>{status}</span>;
    } },
    { accessorKey: "dueDate", header: "Due Date", cell: ({ row }) => formatDate(row.original.dueDate) },
    { accessorKey: "submitted", header: "Submitted", cell: ({ row }) => formatDate(row.original.submitted) },
  ];
  if (!loading && data.length === 0) {
    return (
      <Card className="border border-border shadow-sm">
        <CardHeader className="px-5 pt-5 pb-3">
          <CardTitle className="text-base">EA Follow-Up List</CardTitle>
        </CardHeader>
        <CardContent className="px-5 pb-5">
          <p className="text-3xl font-bold text-primary">{reportedTotal ?? "—"}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {reportedTotal === null
              ? "Follow-up counts are unavailable for this reporting window."
              : `Unique unbooked leads, including ${reportedAssigned} with Target_Planner assigned.`}
          </p>
          <p className="mt-5 rounded-lg border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
            {reportedTotal === null
              ? "Neither Tally intake nor calendar appointments establish EA follow-up status. Verified Superadvisor task records or a matching digest are needed."
              : "The Slack digest does not include lead-level names or due dates, so none are invented here."}
          </p>
        </CardContent>
      </Card>
    );
  }
  return <BaseTable data={data} columns={columns} loading={loading} title="EA Follow-Up List" />;
}
