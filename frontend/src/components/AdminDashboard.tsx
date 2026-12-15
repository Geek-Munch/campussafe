import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ClockAlert,
  RefreshCw,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";
import api from "../api/client";
import type { UserProfile } from "../types/auth";

interface AdminDashboardProps {
  user: UserProfile;
}

type StatsPayload = Record<string, unknown>;

interface PendingVisitRecord {
  id?: number | string;
  _kind?: "individual" | "group";
  [key: string]: unknown;
}

interface PendingVisitsResponse {
  individual_visits?: PendingVisitRecord[];
  group_visits?: PendingVisitRecord[];
}

function asRecord(val: unknown): StatsPayload {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as StatsPayload)
    : {};
}

function pickNumber(obj: StatsPayload, keys: string[], fallback = 0): number {
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === "number" && !Number.isNaN(val)) return val;
    if (typeof val === "string" && val.trim() !== "" && !Number.isNaN(Number(val))) {
      return Number(val);
    }
  }
  return fallback;
}

export default function AdminDashboard({ user }: AdminDashboardProps) {
  const [stats, setStats] = useState<StatsPayload>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rangeLabel, setRangeLabel] = useState<"today" | "7d" | "30d">("today");

  // Pending visit approvals state
  const [pendingVisits, setPendingVisits] = useState<PendingVisitRecord[]>([]);
  const [loadingVisits, setLoadingVisits] = useState(true);
  const [visitFeedback, setVisitFeedback] = useState<string | null>(null);

  async function loadDashboardStats(period: "today" | "7d" | "30d" = rangeLabel) {
    setError(null);
    setLoading(true);
    try {
      const res = await api.get<StatsPayload>("/analytics/dashboard-stats/", {
        params: { period },
      });
      setStats(res.data && typeof res.data === "object" ? res.data : {});
    } catch {
      setError(
        "Unable to load /api/analytics/dashboard-stats/. Check admin permissions or backend status."
      );
    } finally {
      setLoading(false);
    }
  }

  async function loadPendingVisits() {
    setLoadingVisits(true);
    try {
      const res = await api.get<PendingVisitsResponse>("/visitors/pending-visits/");

      const combined: PendingVisitRecord[] = [
        ...(Array.isArray(res.data?.individual_visits)
          ? res.data.individual_visits.map((item: PendingVisitRecord) => ({
              ...item,
              _kind: "individual" as const,
            }))
          : []),
        ...(Array.isArray(res.data?.group_visits)
          ? res.data.group_visits.map((item: PendingVisitRecord) => ({
              ...item,
              _kind: "group" as const,
            }))
          : []),
      ];
      setPendingVisits(combined);
    } catch {
      setVisitFeedback("Unable to load pending visitor requests.");
    } finally {
      setLoadingVisits(false);
    }
  }

  async function handleVisitDecision(
    visitId: number | string,
    kind: "individual" | "group",
    decision: "approve" | "reject"
  ) {
    setVisitFeedback(null);
    const path =
      kind === "individual"
        ? `/visitors/individual-visits/${visitId}/${decision}/`
        : `/visitors/group-visits/${visitId}/${decision}/`;

    try {
      await api.post(path, {});
      setVisitFeedback(
        `${kind === "individual" ? "Individual" : "Group"} visit #${visitId} ${decision}d.`
      );
      loadPendingVisits();
      loadDashboardStats(rangeLabel);
    } catch (err: unknown) {
      const detail =
        err && typeof err === "object" && "response" in err
          ? JSON.stringify((err as { response?: { data?: unknown } }).response?.data)
          : `Failed to ${decision} visit #${visitId}.`;
      setVisitFeedback(detail);
    }
  }

useEffect(() => {
    loadDashboardStats(rangeLabel);
    const interval = window.setInterval(() => {
      loadDashboardStats(rangeLabel);
    }, 15000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeLabel]);
  
  useEffect(() => {
    loadPendingVisits();
  }, []);

  const studentsStats = asRecord(stats.students);
  const visitorsStats = asRecord(stats.visitors);
  const emergenciesStats = asRecord(stats.emergencies);

  const activeStudentsCount = pickNumber(
    studentsStats,
    ["currently_checked_in"],
    pickNumber(stats, ["active_presence", "active_students", "on_campus_count", "active_count"])
  );

  const visitorsCount = pickNumber(
    visitorsStats,
    ["currently_checked_in"],
    pickNumber(stats, ["active_visitors", "pending_visits", "total_visits", "visitors_count"])
  );

  const activeCount = activeStudentsCount + visitorsCount;

  const overdueCount =
    pickNumber(
      studentsStats,
      ["overdue_count"],
      pickNumber(stats, ["overdue_presence", "overdue_count", "overdue_students"])
    ) + pickNumber(visitorsStats, ["overdue_count"]);

const openAlertsCount =
    pickNumber(
      emergenciesStats,
      ["active_alerts"],
      pickNumber(stats, ["open_emergency_alerts", "active_alerts", "emergency_alerts_count", "alerts_count"])
    ) + pickNumber(emergenciesStats, ["acknowledged_alerts"]);

  const breakdownRows = [
    {
      label: "Active On-Campus Presence",
      value: activeCount,
      barColor: "bg-[#008A4B]",
    },
    {
      label: "Overdue Movement / Curfew",
      value: overdueCount,
      barColor: "bg-amber-500",
    },
    {
      label: "Emergency SOS Alerts",
      value: openAlertsCount,
      barColor: "bg-red-600",
    },
    {
      label: "Visitor Activity",
      value: visitorsCount,
      barColor: "bg-[#005C32]",
    },
  ];

  const maxBarValue = Math.max(1, ...breakdownRows.map((r) => r.value));

  return (
    <div className="space-y-6">
      {/* Header + Period Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-100 pb-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#008A4B]">
            Executive & Security Analytics
          </span>
          <h2 className="text-2xl font-bold text-[#1F2937] mt-0.5">
            CampusSafe Admin Overview
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Signed in as <strong>{user.username}</strong> · Egerton University
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-full bg-gray-100 p-1 text-xs font-semibold">
            {(["today", "7d", "30d"] as const).map((period) => (
              <button
                key={period}
                type="button"
                onClick={() => setRangeLabel(period)}
                className={`px-3 py-1 rounded-full transition ${
                  rangeLabel === period
                    ? "bg-[#008A4B] text-white"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                {period === "today" ? "Today" : period === "7d" ? "7 Days" : "30 Days"}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              loadDashboardStats(rangeLabel);
              loadPendingVisits();
            }}
            className="p-2 rounded-full border border-gray-200 text-gray-600 hover:bg-gray-50 transition"
            aria-label="Refresh analytics and visits"
          >
            <RefreshCw
              className={`w-4 h-4 ${loading || loadingVisits ? "animate-spin" : ""}`}
            />
          </button>
        </div>
      </div>

      {error && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3.5">
          {error}
        </div>
      )}

      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="border border-gray-200 rounded-2xl p-4 bg-white">
          <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
            <span>Active Presence</span>
            <Activity className="w-4 h-4 text-[#008A4B]" />
          </div>
          <div className="text-2xl font-extrabold text-[#1F2937] mt-2">
            {loading ? "—" : activeCount}
          </div>
          <span className="inline-block mt-2 text-[11px] px-2 py-0.5 rounded-full bg-[#E8F5E9] text-[#005C32] font-medium">
            Live campus check-ins
          </span>
        </div>

        <div className="border border-gray-200 rounded-2xl p-4 bg-white">
          <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
            <span>Overdue Movement</span>
            <ClockAlert className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-extrabold text-[#1F2937] mt-2">
            {loading ? "—" : overdueCount}
          </div>
          <span className="inline-block mt-2 text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-medium">
            Requires follow-up
          </span>
        </div>

        <div className="border border-gray-200 rounded-2xl p-4 bg-white">
          <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
            <span>SOS Alerts</span>
            <AlertTriangle className="w-4 h-4 text-red-600" />
          </div>
          <div className="text-2xl font-extrabold text-[#1F2937] mt-2">
            {loading ? "—" : openAlertsCount}
          </div>
          <span className="inline-block mt-2 text-[11px] px-2 py-0.5 rounded-full bg-red-50 text-red-700 font-medium">
            Security dispatch queue
          </span>
        </div>

        <div className="border border-gray-200 rounded-2xl p-4 bg-white">
          <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
            <span>Visitors</span>
            <Users className="w-4 h-4 text-[#005C32]" />
          </div>
          <div className="text-2xl font-extrabold text-[#1F2937] mt-2">
            {loading ? "—" : visitorsCount}
          </div>
          <span className="inline-block mt-2 text-[11px] px-2 py-0.5 rounded-full bg-[#E8F5E9] text-[#005C32] font-medium">
            Gate & pass activity
          </span>
        </div>
      </div>

      {/* Pending Visit Approvals (Admin Only) */}
      <div className="border border-gray-200 rounded-2xl p-5 bg-white space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#1F2937]">
              Pending Visitor Approvals ({pendingVisits.length})
            </h3>
            <p className="text-xs text-gray-500">
              Review and approve or reject individual and group visit requests before gate entry.
            </p>
          </div>
          <button
            type="button"
            onClick={loadPendingVisits}
            className="text-xs font-semibold text-[#008A4B] hover:underline inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>

        {visitFeedback && (
          <div className="text-xs bg-[#E8F5E9] text-[#005C32] border border-[#008A4B]/30 rounded-xl p-3 break-all">
            {visitFeedback}
          </div>
        )}

        {loadingVisits ? (
          <p className="text-xs text-gray-500">Loading pending visits...</p>
        ) : pendingVisits.length === 0 ? (
          <p className="text-xs text-gray-500">No pending visitor requests right now.</p>
        ) : (
          <div className="space-y-2.5">
            {pendingVisits.map((visit, idx) => {
              const vid = visit.id ?? idx + 1;
              const isGroup =
                visit._kind === "group" ||
                "organization_name" in visit ||
                "expected_count" in visit;

              return (
                <div
                  key={`${isGroup ? "grp" : "ind"}-${String(vid)}`}
                  className="border border-gray-200 rounded-xl p-3.5 bg-[#F9FAFB] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white border border-gray-200 text-[#005C32]">
                      {isGroup ? "Group Visit" : "Individual Visit"} #{String(vid)}
                    </span>
                    <div className="text-xs font-mono text-gray-700 break-all">
                      {JSON.stringify(visit)}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        handleVisitDecision(
                          vid,
                          isGroup ? "group" : "individual",
                          "approve"
                        )
                      }
                      className="px-3.5 py-1.5 rounded-full bg-[#008A4B] hover:bg-[#005C32] text-white text-xs font-semibold inline-flex items-center gap-1 transition"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleVisitDecision(
                          vid,
                          isGroup ? "group" : "individual",
                          "reject"
                        )
                      }
                      className="px-3.5 py-1.5 rounded-full bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold inline-flex items-center gap-1 transition"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Breakdown Bars + Raw API Inspector */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 border border-gray-200 rounded-2xl p-5 bg-[#F9FAFB] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#1F2937] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#008A4B]" />
              <span>Operational Breakdown</span>
            </h3>
            <span className="text-[11px] text-gray-500 uppercase font-semibold">
              {rangeLabel}
            </span>
          </div>

          <div className="space-y-3.5">
            {breakdownRows.map((row) => {
              const pct = Math.min(100, Math.round((row.value / maxBarValue) * 100));
              return (
                <div key={row.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-gray-700">{row.label}</span>
                    <span className="font-bold text-[#1F2937]">{row.value}</span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-gray-200 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${row.barColor} transition-all duration-300`}
                      style={{ width: `${row.value > 0 ? Math.max(pct, 8) : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-6 border border-gray-200 rounded-2xl p-5 bg-white space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#1F2937] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#008A4B]" />
              <span>Backend Analytics Response</span>
            </h3>
            <code className="text-[11px] text-gray-500">/api/analytics/dashboard-stats/</code>
          </div>
          <pre className="text-xs font-mono bg-[#F9FAFB] border border-gray-200 rounded-xl p-3.5 overflow-x-auto max-h-60 text-gray-700">
            {loading ? "Loading..." : JSON.stringify(stats, null, 2)}
          </pre>
        </div>
      </div>
    </div>
  );
}