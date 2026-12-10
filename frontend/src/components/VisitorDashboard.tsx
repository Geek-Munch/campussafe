import { useEffect, useState, type FormEvent } from "react";
import { QRCodeSVG } from "qrcode.react";
import { History, PlusCircle, RefreshCw, User, Users } from "lucide-react";
import api from "../api/client";
import type { UserProfile } from "../types/auth";

interface VisitorDashboardProps {
  user: UserProfile;
}

interface PassDetails {
  token: string;
  pass_type: string;
  is_active: boolean;
  expires_at: string;
}

interface IndividualVisitRecord {
  id: number;
  purpose: string;
  host_name: string;
  host_department: string;
  expected_arrival: string;
  expected_departure: string;
  approval_status: string;
  visit_status: string;
  pass_details: PassDetails | null;
}

interface GroupVisitRecord {
  id: number;
  organization_name: string;
  group_type: string;
  expected_count: number;
  checked_in_count: number;
  checked_out_count: number;
  remaining_count: number;
  purpose: string;
  expected_arrival: string;
  expected_departure: string;
  approval_status: string;
  visit_status: string;
  pass_details: PassDetails | null;
}

function toIsoDatetime(localValue: string): string {
  return localValue ? new Date(localValue).toISOString() : "";
}

export default function VisitorDashboard({ user }: VisitorDashboardProps) {
  const [activeTab, setActiveTab] = useState<"individual" | "group" | "history">("individual");

  // Individual visit form
  const [purpose, setPurpose] = useState("");
  const [hostName, setHostName] = useState("");
  const [hostDepartment, setHostDepartment] = useState("");
  const [expectedArrival, setExpectedArrival] = useState("");
  const [expectedDeparture, setExpectedDeparture] = useState("");

  // Group visit form
  const [organizationName, setOrganizationName] = useState("");
  const [groupType, setGroupType] = useState("");
  const [expectedCount, setExpectedCount] = useState("10");
  const [groupPurpose, setGroupPurpose] = useState("");
  const [groupArrival, setGroupArrival] = useState("");
  const [groupDeparture, setGroupDeparture] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Visit history
  const [individualHistory, setIndividualHistory] = useState<IndividualVisitRecord[]>([]);
  const [groupHistory, setGroupHistory] = useState<GroupVisitRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  async function loadMyVisits() {
    setLoadingHistory(true);
    try {
      const res = await api.get<{
        individual_visits?: IndividualVisitRecord[];
        group_visits?: GroupVisitRecord[];
      }>("/visitors/my-visits/");
      setIndividualHistory(Array.isArray(res.data?.individual_visits) ? res.data.individual_visits : []);
      setGroupHistory(Array.isArray(res.data?.group_visits) ? res.data.group_visits : []);
    } catch {
      setIndividualHistory([]);
      setGroupHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  }

  useEffect(() => {
    if (activeTab === "history") {
      loadMyVisits();
    }
  }, [activeTab]);

  async function handleIndividualSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await api.post("/visitors/individual-visits/submit/", {
        purpose: purpose.trim(),
        host_name: hostName.trim(),
        host_department: hostDepartment.trim(),
        expected_arrival: toIsoDatetime(expectedArrival),
        expected_departure: toIsoDatetime(expectedDeparture),
      });
      setFeedback({
        ok: true,
        text: `${res.data?.message || "Individual visit request submitted."} (Status: ${res.data?.approval_status || "PENDING"})`,
      });
      setPurpose("");
      setHostName("");
      setHostDepartment("");
      setExpectedArrival("");
      setExpectedDeparture("");
    } catch (err: unknown) {
      const detail =
        err && typeof err === "object" && "response" in err
          ? JSON.stringify((err as { response?: { data?: unknown } }).response?.data)
          : "Could not submit individual visit request.";
      setFeedback({ ok: false, text: detail });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGroupSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await api.post("/visitors/group-visits/submit/", {
        organization_name: organizationName.trim(),
        group_type: groupType.trim(),
        expected_count: Number(expectedCount),
        purpose: groupPurpose.trim(),
        expected_arrival: toIsoDatetime(groupArrival),
        expected_departure: toIsoDatetime(groupDeparture),
      });
      setFeedback({
        ok: true,
        text: `${res.data?.message || "Group visit request submitted."} (Status: ${res.data?.approval_status || "PENDING"})`,
      });
      setOrganizationName("");
      setGroupType("");
      setExpectedCount("10");
      setGroupPurpose("");
      setGroupArrival("");
      setGroupDeparture("");
    } catch (err: unknown) {
      const detail =
        err && typeof err === "object" && "response" in err
          ? JSON.stringify((err as { response?: { data?: unknown } }).response?.data)
          : "Could not submit group visit request.";
      setFeedback({ ok: false, text: detail });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-gray-100 pb-4">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#008A4B]">
          Visitor Pass Portal
        </span>
        <h2 className="text-2xl font-bold text-[#1F2937] mt-0.5">
          Campus Visit Requests — {user.username}
        </h2>
        <p className="text-xs text-gray-500 mt-0.5">
          Submit individual or group visit requests and view approved gate passes.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        <button
          type="button"
          onClick={() => {
            setFeedback(null);
            setActiveTab("individual");
          }}
          className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
            activeTab === "individual"
              ? "bg-[#008A4B] text-white"
              : "bg-gray-100 text-gray-700 hover:bg-gray-200"
          }`}
        >
          <User className="w-4 h-4" />
          <span>Individual Visit</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setFeedback(null);
            setActiveTab("group");
          }}
          className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
            activeTab === "group"
              ? "bg-[#008A4B] text-white"
              : "bg-gray-100 text-gray-700 hover:bg-gray-200"
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Group Visit</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setFeedback(null);
            setActiveTab("history");
          }}
          className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
            activeTab === "history"
              ? "bg-[#008A4B] text-white"
              : "bg-gray-100 text-gray-700 hover:bg-gray-200"
          }`}
        >
          <History className="w-4 h-4" />
          <span>My Visits & Passes</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`text-xs rounded-xl p-3.5 border break-all ${
            feedback.ok
              ? "bg-[#E8F5E9] border-[#008A4B]/30 text-[#005C32]"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Individual Visit Request Form */}
      {activeTab === "individual" && (
        <form onSubmit={handleIndividualSubmit} className="space-y-4 max-w-2xl">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Host Name
              </label>
              <input
                type="text"
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                required
                className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-[#008A4B]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Host Department
              </label>
              <input
                type="text"
                value={hostDepartment}
                onChange={(e) => setHostDepartment(e.target.value)}
                required
                className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-[#008A4B]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Expected Arrival
              </label>
              <input
                type="datetime-local"
                value={expectedArrival}
                onChange={(e) => setExpectedArrival(e.target.value)}
                required
                className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-[#008A4B]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Expected Departure
              </label>
              <input
                type="datetime-local"
                value={expectedDeparture}
                onChange={(e) => setExpectedDeparture(e.target.value)}
                required
                className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-[#008A4B]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Purpose of Visit
            </label>
            <textarea
              rows={3}
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              required
              className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-[#008A4B]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="bg-[#008A4B] hover:bg-[#005C32] disabled:opacity-60 text-white text-xs font-semibold px-6 py-2.5 rounded-full inline-flex items-center gap-2 transition"
          >
            <PlusCircle className="w-4 h-4" />
            <span>{submitting ? "Submitting..." : "Submit Individual Request"}</span>
          </button>
        </form>
      )}

      {/* Group Visit Request Form */}
      {activeTab === "group" && (
        <form onSubmit={handleGroupSubmit} className="space-y-4 max-w-2xl">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Organization Name
              </label>
              <input
                type="text"
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                required
                className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-[#008A4B]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Group Type
              </label>
              <input
                type="text"
                placeholder="e.g., School Delegation, Workshop"
                value={groupType}
                onChange={(e) => setGroupType(e.target.value)}
                required
                className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-[#008A4B]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Expected Visitor Count
              </label>
              <input
                type="number"
                min={1}
                value={expectedCount}
                onChange={(e) => setExpectedCount(e.target.value)}
                required
                className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-[#008A4B]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Arrival
                </label>
                <input
                  type="datetime-local"
                  value={groupArrival}
                  onChange={(e) => setGroupArrival(e.target.value)}
                  required
                  className="w-full border border-gray-300 rounded-xl px-2.5 py-2 text-xs focus:outline-none focus:border-[#008A4B]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Departure
                </label>
                <input
                  type="datetime-local"
                  value={groupDeparture}
                  onChange={(e) => setGroupDeparture(e.target.value)}
                  required
                  className="w-full border border-gray-300 rounded-xl px-2.5 py-2 text-xs focus:outline-none focus:border-[#008A4B]"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Purpose of Group Visit
            </label>
            <textarea
              rows={3}
              value={groupPurpose}
              onChange={(e) => setGroupPurpose(e.target.value)}
              required
              className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-[#008A4B]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="bg-[#008A4B] hover:bg-[#005C32] disabled:opacity-60 text-white text-xs font-semibold px-6 py-2.5 rounded-full inline-flex items-center gap-2 transition"
          >
            <PlusCircle className="w-4 h-4" />
            <span>{submitting ? "Submitting..." : "Submit Group Request"}</span>
          </button>
        </form>
      )}

      {/* My Visits & Approved Passes */}
      {activeTab === "history" && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#1F2937]">My Visit Requests</h3>
            <button
              type="button"
              onClick={loadMyVisits}
              className="text-xs font-semibold text-[#008A4B] hover:underline inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          {loadingHistory ? (
            <p className="text-xs text-gray-500">Loading visit history...</p>
          ) : (
            <>
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600">
                  Individual Visits ({individualHistory.length})
                </h4>
                {individualHistory.length === 0 ? (
                  <p className="text-xs text-gray-500">No individual visits yet.</p>
                ) : (
                  individualHistory.map((v) => (
                    <div
                      key={v.id}
                      className="border border-gray-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#F9FAFB]"
                    >
                      <div className="space-y-1 text-xs">
                        <div className="font-bold text-[#1F2937]">
                          #{v.id} · Host: {v.host_name} ({v.host_department})
                        </div>
                        <p className="text-gray-600">{v.purpose}</p>
                        <div className="text-gray-500">
                          Approval: <strong>{v.approval_status}</strong> · Status:{" "}
                          <strong>{v.visit_status}</strong>
                        </div>
                        {v.pass_details && (
                          <div className="text-[11px] font-mono text-[#005C32] break-all pt-1">
                            Token: {v.pass_details.token} (Active:{" "}
                            {String(v.pass_details.is_active)})
                          </div>
                        )}
                      </div>
                      {v.pass_details?.token && (
                        <div className="bg-white p-2.5 rounded-xl border border-gray-200 shrink-0 self-center">
                          <QRCodeSVG value={v.pass_details.token} size={96} fgColor="#005C32" />
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600">
                  Group Visits ({groupHistory.length})
                </h4>
                {groupHistory.length === 0 ? (
                  <p className="text-xs text-gray-500">No group visits yet.</p>
                ) : (
                  groupHistory.map((g) => (
                    <div
                      key={g.id}
                      className="border border-gray-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#F9FAFB]"
                    >
                      <div className="space-y-1 text-xs">
                        <div className="font-bold text-[#1F2937]">
                          #{g.id} · {g.organization_name} ({g.group_type}) — Expected:{" "}
                          {g.expected_count}
                        </div>
                        <p className="text-gray-600">{g.purpose}</p>
                        <div className="text-gray-500">
                          Approval: <strong>{g.approval_status}</strong> · Status:{" "}
                          <strong>{g.visit_status}</strong> · Checked in:{" "}
                          {g.checked_in_count} / Out: {g.checked_out_count} / Remaining:{" "}
                          {g.remaining_count}
                        </div>
                        {g.pass_details && (
                          <div className="text-[11px] font-mono text-[#005C32] break-all pt-1">
                            Token: {g.pass_details.token} (Active:{" "}
                            {String(g.pass_details.is_active)})
                          </div>
                        )}
                      </div>
                      {g.pass_details?.token && (
                        <div className="bg-white p-2.5 rounded-xl border border-gray-200 shrink-0 self-center">
                          <QRCodeSVG value={g.pass_details.token} size={96} fgColor="#005C32" />
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}