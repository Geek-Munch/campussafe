import { useEffect, useState, type FormEvent } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertTriangle,
  CheckCircle2,
  History,
  Home,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Users,
} from "lucide-react";
import api from "../api/client";
import type { UserProfile } from "../types/auth";

interface StudentDashboardProps {
  user: UserProfile;
  onUserUpdated?: (updatedUser: UserProfile) => void;
}

interface QRTokenResponse {
  token?: string;
  qr_token?: string;
  code?: string;
  expires_at?: string;
}

interface EmergencyAlertRecord {
  id: number | string;
  status: "ACTIVE" | "ACKNOWLEDGED" | "RESOLVED" | string;
  message?: string | null;
  created_at: string;
  acknowledged_by_username?: string | null;
  acknowledged_at?: string | null;
  resolved_by_username?: string | null;
  resolved_at?: string | null;
}

interface GenericRecord {
  id?: number | string;
  [key: string]: unknown;
}

function extractList<T = GenericRecord>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  if (
    data &&
    typeof data === "object" &&
    "results" in data &&
    Array.isArray((data as { results: unknown }).results)
  ) {
    return (data as { results: unknown }).results as T[];
  }
  return [];
}

function extractQrPayload(data: QRTokenResponse): string {
  return data.token || data.qr_token || data.code || "";
}

export default function StudentDashboard({
  user,
  onUserUpdated,
}: StudentDashboardProps) {
  const [activeTab, setActiveTab] = useState<"qr" | "history" | "visits">("qr");

  // Student Reg No & Residence profile setup state
  const [profileOpen, setProfileOpen] = useState(!user.student_id_number);
  const [regNoInput, setRegNoInput] = useState(user.student_id_number || "");
  const [isResidentialInput, setIsResidentialInput] = useState<boolean>(
    Boolean(user.is_residential)
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // QR pass state
  const [qrPayload, setQrPayload] = useState<string>("");
  const [qrExpiresAt, setQrExpiresAt] = useState<string | null>(null);
  const [loadingQr, setLoadingQr] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);

  // SOS state
  const [sosOpen, setSosOpen] = useState(false);
  const [sosMessage, setSosMessage] = useState("");
  const [sosLocation, setSosLocation] = useState("");
  const [sendingSos, setSendingSos] = useState(false);
  const [sosFeedback, setSosFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [myAlerts, setMyAlerts] = useState<EmergencyAlertRecord[]>([]);
  const [loadingAlerts, setLoadingAlerts] = useState(false);

  // History & visits state
  const [historyItems, setHistoryItems] = useState<GenericRecord[]>([]);
  const [visitItems, setVisitItems] = useState<GenericRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  async function handleSaveStudentProfile(e: FormEvent) {
    e.preventDefault();
    setProfileFeedback(null);
    setSavingProfile(true);
    try {
      const res = await api.patch<UserProfile>("/accounts/me/", {
        student_id_number: regNoInput.trim().toUpperCase(),
        is_residential: isResidentialInput,
      });
      onUserUpdated?.(res.data);
      setProfileFeedback({
        type: "ok",
        text: "Registration number and residence status saved.",
      });
      setProfileOpen(false);
    } catch (err: unknown) {
      const detail =
        err && typeof err === "object" && "response" in err
          ? JSON.stringify(
              (err as { response?: { data?: unknown } }).response?.data
            )
          : null;
      setProfileFeedback({
        type: "err",
        text:
          detail ||
          "Could not save profile. Use format S13/03005/23 and ensure the Reg No is unique.",
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function generateQrPass() {
    setQrError(null);
    setLoadingQr(true);
    try {
      const res = await api.post<QRTokenResponse>("/presence/student-qr/", {});
      const payload = extractQrPayload(res.data);
      if (!payload) {
        setQrError(
          "Token created, but response field name needs checking in /api/docs/."
        );
        setQrPayload(JSON.stringify(res.data));
      } else {
        setQrPayload(payload);
      }
      setQrExpiresAt(res.data.expires_at ?? null);
    } catch {
      setQrError(
        "Could not generate QR token. Check /presence/student-qr/ and student role permissions."
      );
    } finally {
      setLoadingQr(false);
    }
  }

  async function loadMyAlerts(silent = false) {
    if (!silent) setLoadingAlerts(true);
    try {
      const res = await api.get("/presence/emergency/my-alerts/");
      setMyAlerts(extractList<EmergencyAlertRecord>(res.data));
    } catch {
      // Keep existing alert state if background refresh fails
    } finally {
      if (!silent) setLoadingAlerts(false);
    }
  }

  async function loadHistory() {
    setListError(null);
    setLoadingList(true);
    try {
      const res = await api.get("/presence/my-history/");
      setHistoryItems(extractList(res.data));
    } catch {
      setListError("Failed to load movement history from /presence/my-history/.");
    } finally {
      setLoadingList(false);
    }
  }

  async function loadVisits() {
    setListError(null);
    setLoadingList(true);
    try {
      const res = await api.get("/visitors/my-visits/");
      setVisitItems(extractList(res.data));
    } catch {
      setListError("Failed to load visit history from /visitors/my-visits/.");
    } finally {
      setLoadingList(false);
    }
  }

  useEffect(() => {
    generateQrPass();
    loadMyAlerts();
    const interval = window.setInterval(() => {
      loadMyAlerts(true);
    }, 15000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeTab === "history") loadHistory();
    if (activeTab === "visits") loadVisits();
  }, [activeTab]);

  async function handleTriggerSos(e: FormEvent) {
    e.preventDefault();
    setSosFeedback(null);
    setSendingSos(true);
    const combinedMessage = sosLocation.trim()
      ? `[${sosLocation.trim()}] ${
          sosMessage.trim() || "Emergency assistance requested"
        }`
      : sosMessage.trim() || "Emergency assistance requested";

    try {
      await api.post("/presence/emergency/trigger/", {
        message: combinedMessage,
      });
      setSosFeedback({
        type: "ok",
        text: "Emergency SOS alert sent to Campus Security. Waiting for acknowledgment...",
      });
      setSosMessage("");
      setSosLocation("");
      await loadMyAlerts();
    } catch {
      setSosFeedback({
        type: "err",
        text: "Could not send SOS alert. Check /presence/emergency/trigger/ payload fields.",
      });
    } finally {
      setSendingSos(false);
    }
  }

  const latestAlert = myAlerts[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Top Student Summary + SOS Trigger */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-100 pb-5">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#008A4B]">
            Student Workspace
          </span>
          <h2 className="text-2xl font-bold text-[#1F2937] mt-0.5">
            {user.first_name || user.last_name
              ? `${user.first_name} ${user.last_name}`.trim()
              : user.username}
          </h2>
          <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-gray-600">
            <span>
              <strong>Reg / ID:</strong>{" "}
              {user.student_id_number || "Not assigned"}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E8F5E9] text-[#005C32] font-medium">
              <Home className="w-3 h-3" />
              {user.is_residential
                ? "Residential Student"
                : "Commuter Student"}
            </span>
            <button
              type="button"
              onClick={() => {
                setProfileFeedback(null);
                setRegNoInput(user.student_id_number || "");
                setIsResidentialInput(Boolean(user.is_residential));
                setProfileOpen((prev) => !prev);
              }}
              className="text-[#008A4B] font-semibold hover:underline"
            >
              {profileOpen ? "Hide Profile Form" : "Update Reg No / Residence"}
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setSosFeedback(null);
            setSosOpen((prev) => !prev);
          }}
          className="bg-red-600 hover:bg-red-700 text-white font-semibold text-sm px-4 py-2.5 rounded-full inline-flex items-center gap-2 shadow-sm transition self-start md:self-auto"
        >
          <ShieldAlert className="w-4 h-4" />
          <span>Emergency SOS</span>
        </button>
      </div>

      {/* Inline Student Reg No & Residence Setup Card */}
      {profileOpen && (
        <form
          onSubmit={handleSaveStudentProfile}
          className="border border-[#008A4B]/30 bg-[#F9FAFB] rounded-2xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#005C32]">
              Student Registration & Residence Details
            </h3>
            {user.student_id_number && (
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                className="text-xs text-gray-500 hover:underline"
              >
                Close
              </button>
            )}
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Registration Number
              </label>
              <input
                type="text"
                placeholder="e.g., S13/03005/23"
                value={regNoInput}
                onChange={(e) => setRegNoInput(e.target.value)}
                required
                className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-[#008A4B]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Residence Category
              </label>
              <select
                value={isResidentialInput ? "RESIDENTIAL" : "COMMUTER"}
                onChange={(e) =>
                  setIsResidentialInput(e.target.value === "RESIDENTIAL")
                }
                className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#008A4B]"
              >
                <option value="RESIDENTIAL">Residential (On-Campus Hostel)</option>
                <option value="COMMUTER">Non-Residential / Commuter</option>
              </select>
            </div>
          </div>
          {profileFeedback && (
            <p
              className={`text-xs font-medium break-all ${
                profileFeedback.type === "ok"
                  ? "text-[#005C32]"
                  : "text-red-700"
              }`}
            >
              {profileFeedback.text}
            </p>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="bg-[#008A4B] hover:bg-[#005C32] disabled:opacity-60 text-white text-xs font-semibold px-4 py-2 rounded-full transition"
            >
              {savingProfile ? "Saving..." : "Save Student Details"}
            </button>
          </div>
        </form>
      )}

      {/* Live SOS Acknowledgment / Resolution Notification Banner */}
      {latestAlert && (
        <div
          className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            latestAlert.status === "ACKNOWLEDGED"
              ? "bg-amber-50 border-amber-300 text-amber-950"
              : latestAlert.status === "RESOLVED"
              ? "bg-[#E8F5E9] border-[#008A4B]/40 text-[#005C32]"
              : "bg-red-50 border-red-300 text-red-900"
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
              {latestAlert.status === "ACKNOWLEDGED" ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-amber-700" />
                  <span>SOS Acknowledged by Campus Security</span>
                </>
              ) : latestAlert.status === "RESOLVED" ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-[#008A4B]" />
                  <span>SOS Resolved</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 text-red-600" />
                  <span>Active SOS Alert — Awaiting Security Response</span>
                </>
              )}
            </div>

            <p className="text-xs">
              {latestAlert.status === "ACKNOWLEDGED" ? (
                <>
                  Security officer{" "}
                  <strong>
                    {latestAlert.acknowledged_by_username || "on duty"}
                  </strong>{" "}
                  acknowledged your alert
                  {latestAlert.acknowledged_at
                    ? ` at ${new Date(
                        latestAlert.acknowledged_at
                      ).toLocaleString()}`
                    : ""}
                  . Help is being coordinated.
                </>
              ) : latestAlert.status === "RESOLVED" ? (
                <>
                  Your alert was marked resolved
                  {latestAlert.resolved_by_username
                    ? ` by ${latestAlert.resolved_by_username}`
                    : ""}
                  {latestAlert.resolved_at
                    ? ` at ${new Date(latestAlert.resolved_at).toLocaleString()}`
                    : ""}
                  .
                </>
              ) : (
                <>
                  Sent at {new Date(latestAlert.created_at).toLocaleString()}
                  {latestAlert.message ? ` — "${latestAlert.message}"` : ""}.
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={() => loadMyAlerts()}
            className="text-xs font-semibold underline inline-flex items-center gap-1 self-start sm:self-center shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loadingAlerts ? "animate-spin" : ""}`}
            />
            <span>Refresh Status</span>
          </button>
        </div>
      )}

      {/* Expandable SOS Alert Panel */}
      {sosOpen && (
        <div className="border border-red-200 bg-red-50/60 rounded-2xl p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="font-bold text-red-900 text-sm flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-red-600" />
                <span>Trigger Campus Emergency Alert</span>
              </h3>
              <p className="text-xs text-red-700 mt-0.5">
                Use only when you need urgent assistance from campus security.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSosOpen(false)}
              className="text-xs text-red-700 hover:underline"
            >
              Close
            </button>
          </div>

          <form
            onSubmit={handleTriggerSos}
            className="mt-4 grid sm:grid-cols-2 gap-3"
          >
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Location / Zone (optional)
              </label>
              <input
                type="text"
                placeholder="e.g., Main Gate, Mara Hostel"
                value={sosLocation}
                onChange={(e) => setSosLocation(e.target.value)}
                className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-red-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Situation / Note
              </label>
              <input
                type="text"
                placeholder="Briefly describe what help is needed"
                value={sosMessage}
                onChange={(e) => setSosMessage(e.target.value)}
                className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-red-500"
              />
            </div>
            <div className="sm:col-span-2 flex items-center justify-between gap-3 pt-1">
              {sosFeedback ? (
                <span
                  className={`text-xs font-medium ${
                    sosFeedback.type === "ok" ? "text-[#005C32]" : "text-red-700"
                  }`}
                >
                  {sosFeedback.text}
                </span>
              ) : (
                <span />
              )}
              <button
                type="submit"
                disabled={sendingSos}
                className="bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold px-5 py-2.5 rounded-full transition"
              >
                {sendingSos ? "Sending SOS..." : "Send SOS Alert"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("qr")}
          className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
            activeTab === "qr"
              ? "bg-[#008A4B] text-white"
              : "bg-gray-100 text-gray-700 hover:bg-gray-200"
          }`}
        >
          <QrCode className="w-4 h-4" />
          <span>Gate QR Pass</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("history")}
          className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
            activeTab === "history"
              ? "bg-[#008A4B] text-white"
              : "bg-gray-100 text-gray-700 hover:bg-gray-200"
          }`}
        >
          <History className="w-4 h-4" />
          <span>Movement History</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("visits")}
          className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
            activeTab === "visits"
              ? "bg-[#008A4B] text-white"
              : "bg-gray-100 text-gray-700 hover:bg-gray-200"
          }`}
        >
          <Users className="w-4 h-4" />
          <span>My Visits</span>
        </button>
      </div>

      {/* Tab 1: Short-Lived QR Code */}
      {activeTab === "qr" && (
        <div className="grid md:grid-cols-2 gap-6 items-center">
          <div className="border border-gray-200 rounded-2xl p-6 bg-[#F9FAFB] flex flex-col items-center justify-center min-h-[260px]">
            {loadingQr ? (
              <p className="text-sm text-gray-500">Generating QR pass...</p>
            ) : qrError ? (
              <p className="text-xs text-red-700 text-center">{qrError}</p>
            ) : qrPayload ? (
              <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs">
                <QRCodeSVG value={qrPayload} size={180} fgColor="#005C32" />
              </div>
            ) : (
              <p className="text-sm text-gray-500">No active QR token yet.</p>
            )}
          </div>

          <div className="space-y-4">
            <div>
              <h3 className="text-lg font-bold text-[#1F2937]">
                Active Gate & Zone Pass
              </h3>
              <p className="text-sm text-gray-600 mt-1 leading-relaxed">
                Present this QR code at campus entry/exit points. Generating a
                new pass automatically invalidates any previous unused token.
              </p>
            </div>

            {qrExpiresAt && (
              <p className="text-xs text-gray-500">
                <strong>Expires:</strong>{" "}
                {new Date(qrExpiresAt).toLocaleString()}
              </p>
            )}

            {qrPayload && (
              <div className="text-xs bg-gray-50 border border-gray-200 rounded-xl p-3 break-all text-gray-600">
                <strong>Token payload:</strong> {qrPayload}
              </div>
            )}

            <button
              type="button"
              onClick={generateQrPass}
              disabled={loadingQr}
              className="bg-[#008A4B] hover:bg-[#005C32] disabled:opacity-60 text-white text-sm font-semibold px-5 py-2.5 rounded-full inline-flex items-center gap-2 transition"
            >
              <RefreshCw
                className={`w-4 h-4 ${loadingQr ? "animate-spin" : ""}`}
              />
              <span>Generate New QR Pass</span>
            </button>
          </div>
        </div>
      )}

      {/* Tab 2: Movement History */}
      {activeTab === "history" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#1F2937]">
              My Check-In / Check-Out Log
            </h3>
            <button
              type="button"
              onClick={loadHistory}
              className="text-xs font-semibold text-[#008A4B] hover:underline inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          {loadingList ? (
            <p className="text-sm text-gray-500 py-4">Loading history...</p>
          ) : listError ? (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
              {listError}
            </p>
          ) : historyItems.length === 0 ? (
            <p className="text-sm text-gray-500 py-4">
              No movement records found.
            </p>
          ) : (
            <div className="border border-gray-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#E8F5E9] text-[#005C32] font-semibold">
                  <tr>
                    <th className="py-2.5 px-4">Record</th>
                    <th className="py-2.5 px-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {historyItems.map((item, idx) => (
                    <tr
                      key={String(item.id ?? idx)}
                      className="hover:bg-gray-50"
                    >
                      <td className="py-2.5 px-4 font-medium text-gray-800">
                        #{String(item.id ?? idx + 1)}
                      </td>
                      <td className="py-2.5 px-4 text-gray-600 font-mono break-all">
                        {JSON.stringify(item)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: My Visits */}
      {activeTab === "visits" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#1F2937]">My Visits</h3>
            <button
              type="button"
              onClick={loadVisits}
              className="text-xs font-semibold text-[#008A4B] hover:underline inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          {loadingList ? (
            <p className="text-sm text-gray-500 py-4">Loading visits...</p>
          ) : listError ? (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
              {listError}
            </p>
          ) : visitItems.length === 0 ? (
            <p className="text-sm text-gray-500 py-4">No visit records found.</p>
          ) : (
            <div className="border border-gray-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#E8F5E9] text-[#005C32] font-semibold">
                  <tr>
                    <th className="py-2.5 px-4">Visit</th>
                    <th className="py-2.5 px-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {visitItems.map((item, idx) => (
                    <tr
                      key={String(item.id ?? idx)}
                      className="hover:bg-gray-50"
                    >
                      <td className="py-2.5 px-4 font-medium text-gray-800">
                        #{String(item.id ?? idx + 1)}
                      </td>
                      <td className="py-2.5 px-4 text-gray-600 font-mono break-all">
                        {JSON.stringify(item)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}