import { useEffect, useRef, useState, type FormEvent } from "react";
import { Html5Qrcode } from "html5-qrcode";
import {
  AlertTriangle,
  ArrowUpDown,
  Camera,
  CameraOff,
  CheckCircle2,
  ClockAlert,
  MapPin,
  QrCode,
  RefreshCw,
  ScanLine,
  UserCheck,
  Users,
} from "lucide-react";
import api from "../api/client";
import type { UserProfile } from "../types/auth";

interface SecurityOfficerDashboardProps {
  user: UserProfile;
}

type OfficerTab = "scan" | "presence" | "alerts" | "visitors";
type MovementType = "ENTRY" | "EXIT";
type ScannerTarget = "student" | "visitor" | null;

interface CampusGateOption {
  id: number;
  name: string;
}

interface GenericRecord {
  id?: number | string;
  _kind?: string;
  [key: string]: unknown;
}

interface PendingVisitsResponse {
  individual_visits?: GenericRecord[];
  group_visits?: GenericRecord[];
}

interface NoShowVisitsResponse {
  individual_no_shows?: GenericRecord[];
  group_no_shows?: GenericRecord[];
}

function parseAlertMessage(rawMessage: unknown): {
  location: string | null;
  note: string;
} {
  const text = typeof rawMessage === "string" ? rawMessage.trim() : "";
  const match = text.match(/^\[([^\]]+)\]\s*(.*)$/);
  if (match) {
    return {
      location: match[1].trim() || null,
      note: match[2].trim() || "Emergency assistance requested",
    };
  }
  return {
    location: null,
    note: text || "Emergency assistance requested",
  };
}

function formatTimestamp(val: unknown): string {
  if (typeof val !== "string" || !val) return "—";
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? val : parsed.toLocaleString();
}

function isRecordOverdue(row: GenericRecord): boolean {
  const statusText = String(row.status ?? "").toUpperCase();
  if (statusText === "OVERDUE" || Boolean(row.is_overdue)) {
    return true;
  }
  const expectedDepartureRaw =
    typeof row.expected_departure === "string" ? row.expected_departure : null;
  if (expectedDepartureRaw) {
    const depTime = new Date(expectedDepartureRaw).getTime();
    if (!Number.isNaN(depTime) && depTime < Date.now()) {
      return true;
    }
  }
  return false;
}

function extractListData(data: unknown): GenericRecord[] {
  if (Array.isArray(data)) return data as GenericRecord[];
  if (
    data &&
    typeof data === "object" &&
    "results" in data &&
    Array.isArray((data as { results: unknown }).results)
  ) {
    return (data as { results: GenericRecord[] }).results;
  }
  return [];
}

export default function SecurityOfficerDashboard({
  user,
}: SecurityOfficerDashboardProps) {
  const [activeTab, setActiveTab] = useState<OfficerTab>("scan");

  // Campus gates & QR Movement / Physical ID Gate Scan state
  const [gates, setGates] = useState<CampusGateOption[]>([]);
  const [qrTokenInput, setQrTokenInput] = useState("");
  const [gateIdInput, setGateIdInput] = useState("1");
  const [movementType, setMovementType] = useState<MovementType>("ENTRY");
  const [scanIdInput, setScanIdInput] = useState("");
  const [scanBusy, setScanBusy] = useState(false);
  const [scanResult, setScanResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  // Shared camera scanner state (supports both student QR and visitor pass QR)
  const [scannerTarget, setScannerTarget] = useState<ScannerTarget>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const processingScanRef = useRef(false);

  // Active & Overdue presence state
  const [presenceMode, setPresenceMode] = useState<"active" | "overdue">("active");
  const [presenceList, setPresenceList] = useState<GenericRecord[]>([]);
  const [loadingPresence, setLoadingPresence] = useState(false);
  const [sortAsc, setSortAsc] = useState(false);

  // Emergency alerts state
  const [alerts, setAlerts] = useState<GenericRecord[]>([]);
  const [loadingAlerts, setLoadingAlerts] = useState(false);
  const [alertActionStatus, setAlertActionStatus] = useState<string | null>(null);
  const [showResolvedAlerts, setShowResolvedAlerts] = useState(false);

  // Visitors state (gate actions, read-only scheduled/pending arrivals, and no-shows)
  const [pendingVisits, setPendingVisits] = useState<GenericRecord[]>([]);
  const [noShowVisits, setNoShowVisits] = useState<GenericRecord[]>([]);
  const [passCode, setPassCode] = useState("");
  const [visitorIdInput, setVisitorIdInput] = useState("");
  const [groupVisitIdInput, setGroupVisitIdInput] = useState("");
  const [groupCheckoutCount, setGroupCheckoutCount] = useState("1");
  const [loadingVisitors, setLoadingVisitors] = useState(false);
  const [visitorFeedback, setVisitorFeedback] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<CampusGateOption[]>("/presence/gates/")
      .then((res) => {
        if (Array.isArray(res.data) && res.data.length > 0) {
          setGates(res.data);
          setGateIdInput(String(res.data[0].id));
        }
      })
      .catch(() => {
        // Fallback to default numeric input if gates endpoint is unavailable
      });
  }, []);

  const filteredPresenceList = presenceList.filter((row) =>
    presenceMode === "overdue" ? isRecordOverdue(row) : !isRecordOverdue(row)
  );

  const sortedPresenceList = [...filteredPresenceList].sort((a, b) => {
    const aNum = Number(a.id);
    const bNum = Number(b.id);
    if (!Number.isNaN(aNum) && !Number.isNaN(bNum)) {
      return sortAsc ? aNum - bNum : bNum - aNum;
    }
    return sortAsc
      ? String(a.id ?? "").localeCompare(String(b.id ?? ""))
      : String(b.id ?? "").localeCompare(String(a.id ?? ""));
  });

  const visibleAlerts = alerts.filter((alert) => {
    const st = String(alert.status ?? "").toUpperCase();
    return showResolvedAlerts ? true : st !== "RESOLVED";
  });

  function parseGateId(): number | null {
    const parsed = Number(gateIdInput);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      setScanResult({
        ok: false,
        message: "Gate ID must be a positive integer (e.g. 1).",
      });
      return null;
    }
    return parsed;
  }

  function formatApiError(err: unknown, fallback: string): string {
    if (err && typeof err === "object" && "response" in err) {
      const res = (
        err as { response?: { status?: number; data?: unknown } }
      ).response;
      if (res?.data) {
        return typeof res.data === "string"
          ? `HTTP ${res.status}: ${res.data.slice(0, 200)}`
          : `HTTP ${res.status}: ${JSON.stringify(res.data)}`;
      }
      if (res?.status) {
        return `HTTP ${res.status} error from server.`;
      }
    }
    return err instanceof Error ? err.message : fallback;
  }

  async function submitQrToken(rawToken: string) {
    const cleaned = rawToken.trim().replace(/^["']|["']$/g, "");
    if (!cleaned) return;
    const gateId = parseGateId();
    if (!gateId) return;

    setScanResult(null);
    setScanBusy(true);
    try {
      const res = await api.post("/presence/movement/", {
        token: cleaned,
        gate_id: gateId,
        movement_type: movementType,
      });
      setScanResult({
        ok: true,
        message: `Movement processed: ${JSON.stringify(res.data)}`,
      });
      setQrTokenInput("");
    } catch (err: unknown) {
      setScanResult({
        ok: false,
        message: formatApiError(
          err,
          "QR movement failed. Verify token, gate ID, and movement type."
        ),
      });
    } finally {
      setScanBusy(false);
    }
  }

  async function stopCameraScanner() {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        scannerRef.current.clear();
      } catch {
        // Ignore cleanup errors if stream already stopped
      } finally {
        scannerRef.current = null;
      }
    }
    setScannerTarget(null);
  }

  function startCameraScanner(target: "student" | "visitor") {
    setCameraError(null);
    if (target === "student") setScanResult(null);
    if (target === "visitor") setVisitorFeedback(null);
    processingScanRef.current = false;
    setScannerTarget(target);
  }

  useEffect(() => {
    if (!scannerTarget) return;
    if (scannerTarget === "student" && activeTab !== "scan") return;
    if (scannerTarget === "visitor" && activeTab !== "visitors") return;

    const elementId =
      scannerTarget === "student" ? "officer-qr-reader" : "visitor-qr-reader";
    let cancelled = false;
    const html5QrCode = new Html5Qrcode(elementId);
    scannerRef.current = html5QrCode;

    html5QrCode
      .start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        async (decodedText) => {
          if (processingScanRef.current || cancelled) return;
          processingScanRef.current = true;
          const cleaned = decodedText.trim().replace(/^["']|["']$/g, "");
          const currentTarget = scannerTarget;

          await stopCameraScanner();

          if (currentTarget === "student") {
            setQrTokenInput(cleaned);
            await submitQrToken(cleaned);
          } else {
            setPassCode(cleaned);
            await handleVisitorGateAction("verify-pass", cleaned);
          }
        },
        () => {
          // Ignore per-frame decode misses while scanning
        }
      )
      .catch(() => {
        if (!cancelled) {
          setCameraError(
            "Could not access camera. Ensure camera permissions are allowed (and HTTPS or localhost is used)."
          );
          setScannerTarget(null);
          scannerRef.current = null;
        }
      });

    return () => {
      cancelled = true;
      if (scannerRef.current) {
        scannerRef.current
          .stop()
          .then(() => scannerRef.current?.clear())
          .catch(() => {});
        scannerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scannerTarget, activeTab]);

  async function handleQrMovement(e: FormEvent) {
    e.preventDefault();
    await submitQrToken(qrTokenInput);
  }

  async function handleGateIdScan(e: FormEvent) {
    e.preventDefault();
    const gateId = parseGateId();
    if (!gateId) return;

    setScanResult(null);
    setScanBusy(true);
    try {
      const res = await api.post("/presence/gate-scan/", {
        student_id_number: scanIdInput.trim(),
        gate_id: gateId,
      });
      setScanResult({
        ok: true,
        message: `Gate scan recorded: ${JSON.stringify(res.data)}`,
      });
      setScanIdInput("");
    } catch (err: unknown) {
      setScanResult({
        ok: false,
        message: formatApiError(
          err,
          "Gate scan failed. Check student ID number and gate ID."
        ),
      });
    } finally {
      setScanBusy(false);
    }
  }

  async function loadPresence(mode: "active" | "overdue") {
    setLoadingPresence(true);
    try {
      const endpoint = mode === "active" ? "/presence/active/" : "/presence/overdue/";
      const res = await api.get<unknown>(endpoint);
      const primaryList = extractListData(res.data);

      if (mode === "overdue" && primaryList.length === 0) {
        const activeFallback = await api.get<unknown>("/presence/active/");
        setPresenceList(extractListData(activeFallback.data));
      } else {
        setPresenceList(primaryList);
      }
    } catch {
      setPresenceList([]);
    } finally {
      setLoadingPresence(false);
    }
  }

  async function loadAlerts(preserveBanner = false) {
    setLoadingAlerts(true);
    if (!preserveBanner) {
      setAlertActionStatus(null);
    }
    try {
      const res = await api.get<unknown>("/presence/emergency/alerts/");
      setAlerts(extractListData(res.data));
    } catch {
      setAlerts([]);
    } finally {
      setLoadingAlerts(false);
    }
  }

  async function updateAlertStatus(
    alertId: number | string,
    statusValue: "ACKNOWLEDGED" | "RESOLVED"
  ) {
    setAlertActionStatus(null);
    try {
      const res = await api.patch<{ message?: string; alert?: GenericRecord }>(
        `/presence/emergency/alerts/${alertId}/update/`,
        { status: statusValue }
      );
      if (res.data?.alert) {
        setAlerts((prev) =>
          prev.map((item) =>
            String(item.id) === String(alertId) ? res.data.alert! : item
          )
        );
      }
      setAlertActionStatus(
        res.data?.message || `Alert #${alertId} updated to ${statusValue}.`
      );
      await loadAlerts(true);
    } catch (err: unknown) {
      setAlertActionStatus(
        formatApiError(err, `Could not update alert #${alertId}.`)
      );
    }
  }

  async function loadVisitors() {
    setLoadingVisitors(true);
    try {
      const [pendingRes, noShowRes] = await Promise.all([
        api.get<PendingVisitsResponse>("/visitors/pending-visits/"),
        api.get<NoShowVisitsResponse>("/visitors/no-show-visits/"),
      ]);

      const combinedPending: GenericRecord[] = [
        ...(Array.isArray(pendingRes.data?.individual_visits)
          ? pendingRes.data.individual_visits.map((item: GenericRecord) => ({
              ...item,
              _kind: "individual",
            }))
          : []),
        ...(Array.isArray(pendingRes.data?.group_visits)
          ? pendingRes.data.group_visits.map((item: GenericRecord) => ({
              ...item,
              _kind: "group",
            }))
          : []),
      ];

      const combinedNoShow: GenericRecord[] = [
        ...(Array.isArray(noShowRes.data?.individual_no_shows)
          ? noShowRes.data.individual_no_shows
          : []),
        ...(Array.isArray(noShowRes.data?.group_no_shows)
          ? noShowRes.data.group_no_shows
          : []),
      ];

      setPendingVisits(combinedPending);
      setNoShowVisits(combinedNoShow);
    } catch {
      setVisitorFeedback("Unable to load visitor lists.");
    } finally {
      setLoadingVisitors(false);
    }
  }

  async function handleVisitorGateAction(
    action:
      | "verify-pass"
      | "check-in"
      | "visitor-checkout"
      | "group-checkout"
      | "mark-overdue",
    overrideToken?: string
  ) {
    setVisitorFeedback(null);
    try {
      const payload: Record<string, unknown> = {};
      const tokenToUse = (overrideToken ?? passCode).trim();
      if (tokenToUse) payload.token = tokenToUse;
      if (action === "group-checkout") {
        payload.count = Number(groupCheckoutCount);
      }
      if (visitorIdInput.trim()) payload.visitor_id = visitorIdInput.trim();
      if (groupVisitIdInput.trim()) payload.group_visit_id = groupVisitIdInput.trim();

      const res = await api.post(`/visitors/${action}/`, payload);
      setVisitorFeedback(`${action}: ${JSON.stringify(res.data)}`);
      loadVisitors();
    } catch (err: unknown) {
      setVisitorFeedback(
        formatApiError(
          err,
          `${action} failed. Check required fields in /api/docs/.`
        )
      );
    }
  }

  useEffect(() => {
    if (scannerTarget) {
      stopCameraScanner();
    }
    if (activeTab === "presence") loadPresence(presenceMode);
    if (activeTab === "alerts") loadAlerts();
    if (activeTab === "visitors") loadVisitors();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, presenceMode]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#008A4B]">
            Security Command & Gate Operations
          </span>
          <h2 className="text-2xl font-bold text-[#1F2937] mt-0.5">
            Officer Desk — {user.username}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-medium text-gray-600">Gate:</label>
          {gates.length > 0 ? (
            <select
              value={gateIdInput}
              onChange={(e) => setGateIdInput(e.target.value)}
              className="border border-gray-300 rounded-full px-3 py-1.5 text-xs font-semibold bg-white focus:outline-none focus:border-[#008A4B]"
            >
              {gates.map((g) => (
                <option key={g.id} value={String(g.id)}>
                  {g.name} (#{g.id})
                </option>
              ))}
            </select>
          ) : (
            <input
              type="number"
              min={1}
              value={gateIdInput}
              onChange={(e) => setGateIdInput(e.target.value)}
              className="w-20 border border-gray-300 rounded-full px-3 py-1.5 text-xs focus:outline-none focus:border-[#008A4B]"
            />
          )}

          <label className="text-xs font-medium text-gray-600 ml-1">
            Direction:
          </label>
          <select
            value={movementType}
            onChange={(e) => setMovementType(e.target.value as MovementType)}
            className="border border-gray-300 rounded-full px-3 py-1.5 text-xs font-semibold bg-white focus:outline-none focus:border-[#008A4B]"
          >
            <option value="ENTRY">ENTRY</option>
            <option value="EXIT">EXIT</option>
          </select>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("scan")}
          className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
            activeTab === "scan"
              ? "bg-[#008A4B] text-white"
              : "bg-gray-100 text-gray-700 hover:bg-gray-200"
          }`}
        >
          <ScanLine className="w-4 h-4" />
          <span>Gate Scan & Movement</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("presence")}
          className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
            activeTab === "presence"
              ? "bg-[#008A4B] text-white"
              : "bg-gray-100 text-gray-700 hover:bg-gray-200"
          }`}
        >
          <UserCheck className="w-4 h-4" />
          <span>Active & Overdue</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("alerts")}
          className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
            activeTab === "alerts"
              ? "bg-red-600 text-white"
              : "bg-red-50 text-red-700 hover:bg-red-100"
          }`}
        >
          <AlertTriangle className="w-4 h-4" />
          <span>Emergency SOS</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("visitors")}
          className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition ${
            activeTab === "visitors"
              ? "bg-[#008A4B] text-white"
              : "bg-gray-100 text-gray-700 hover:bg-gray-200"
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Visitors</span>
        </button>
      </div>

      {/* Tab 1: QR Movement & Gate ID Scan */}
      {activeTab === "scan" && (
        <div className="grid md:grid-cols-2 gap-6">
          <div className="border border-gray-200 rounded-2xl p-5 bg-[#F9FAFB] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#005C32] font-bold text-sm">
                <QrCode className="w-4 h-4" />
                <span>Process Student QR Pass ({movementType})</span>
              </div>

              {scannerTarget !== "student" ? (
                <button
                  type="button"
                  onClick={() => startCameraScanner("student")}
                  className="px-3 py-1.5 rounded-full bg-[#E8F5E9] hover:bg-[#d5ecd7] text-[#005C32] text-xs font-semibold inline-flex items-center gap-1.5 transition"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Scan with Camera</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopCameraScanner}
                  className="px-3 py-1.5 rounded-full bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  <span>Stop Camera</span>
                </button>
              )}
            </div>

            <p className="text-xs text-gray-600">
              Scan a student&apos;s QR pass with your camera or enter a token below (
              <code className="text-[11px]">/presence/movement/</code>).
            </p>

            {cameraError && scannerTarget === null && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2.5">
                {cameraError}
              </div>
            )}

            {scannerTarget === "student" && (
              <div className="rounded-xl overflow-hidden border border-[#008A4B]/40 bg-black">
                <div id="officer-qr-reader" className="w-full" />
              </div>
            )}

            <form onSubmit={handleQrMovement} className="space-y-3">
              <input
                type="text"
                placeholder="QR token payload (auto-filled by scanner or paste)"
                value={qrTokenInput}
                onChange={(e) => setQrTokenInput(e.target.value)}
                required
                className="w-full bg-white border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#008A4B]"
              />
              <button
                type="submit"
                disabled={scanBusy}
                className="w-full bg-[#008A4B] hover:bg-[#005C32] disabled:opacity-60 text-white text-xs font-semibold py-2.5 rounded-full transition"
              >
                {scanBusy ? "Processing..." : `Submit ${movementType} Movement`}
              </button>
            </form>
          </div>

          <form
            onSubmit={handleGateIdScan}
            className="border border-gray-200 rounded-2xl p-5 bg-[#F9FAFB] space-y-4 self-start"
          >
            <div className="flex items-center gap-2 text-[#005C32] font-bold text-sm">
              <ScanLine className="w-4 h-4" />
              <span>Physical ID Gate Scan</span>
            </div>
            <p className="text-xs text-gray-600">
              Record movement by student ID number and selected gate (
              <code className="text-[11px]">/presence/gate-scan/</code>).
            </p>
            <input
              type="text"
              placeholder="Student ID Number (e.g. S13/03005/23)"
              value={scanIdInput}
              onChange={(e) => setScanIdInput(e.target.value)}
              required
              className="w-full bg-white border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#008A4B]"
            />
            <button
              type="submit"
              disabled={scanBusy}
              className="w-full bg-[#005C32] hover:bg-[#004224] disabled:opacity-60 text-white text-xs font-semibold py-2.5 rounded-full transition"
            >
              {scanBusy ? "Recording..." : "Record Physical ID Scan"}
            </button>
          </form>

          {scanResult && (
            <div
              className={`md:col-span-2 text-xs rounded-xl p-3.5 border break-all ${
                scanResult.ok
                  ? "bg-[#E8F5E9] border-[#008A4B]/30 text-[#005C32]"
                  : "bg-red-50 border-red-200 text-red-700"
              }`}
            >
              {scanResult.message}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Active & Overdue Presence */}
      {activeTab === "presence" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPresenceMode("active")}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${
                  presenceMode === "active"
                    ? "bg-[#008A4B] text-white"
                    : "bg-gray-100 text-gray-700"
                }`}
              >
                Active Presence
              </button>
              <button
                type="button"
                onClick={() => setPresenceMode("overdue")}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 ${
                  presenceMode === "overdue"
                    ? "bg-amber-600 text-white"
                    : "bg-amber-50 text-amber-800"
                }`}
              >
                <ClockAlert className="w-3.5 h-3.5" />
                <span>Overdue / Curfew</span>
              </button>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSortAsc((prev) => !prev)}
                className="text-xs font-semibold text-gray-700 hover:text-[#008A4B] inline-flex items-center gap-1"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>ID: {sortAsc ? "Asc" : "Desc"}</span>
              </button>

              <button
                type="button"
                onClick={() => loadPresence(presenceMode)}
                className="text-xs font-semibold text-[#008A4B] hover:underline inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {loadingPresence ? (
            <p className="text-sm text-gray-500">Loading presence records...</p>
          ) : sortedPresenceList.length === 0 ? (
            <p className="text-sm text-gray-500">
              {presenceMode === "overdue"
                ? "No overdue or curfew records right now."
                : "No active presence records right now."}
            </p>
          ) : (
            <div className="border border-gray-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#E8F5E9] text-[#005C32] font-semibold">
                  <tr>
                    <th className="py-2.5 px-3.5">ID</th>
                    <th className="py-2.5 px-3.5">Person / Group</th>
                    <th className="py-2.5 px-3.5">Type</th>
                    <th className="py-2.5 px-3.5">Gate / Host & Purpose</th>
                    <th className="py-2.5 px-3.5">Checked In</th>
                    <th className="py-2.5 px-3.5">Expected Departure</th>
                    <th className="py-2.5 px-3.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {sortedPresenceList.map((row, idx) => {
                    const recType = String(row.record_type ?? "");
                    const isGroup = recType === "GROUP_VISITOR";
                    const isVisitor =
                      recType === "INDIVIDUAL_VISITOR" || isGroup;

                    const displayName = String(
                      row.full_name ??
                        row.student_username ??
                        row.username ??
                        `Record ${idx + 1}`
                    );
                    const subHandle =
                      !isVisitor && typeof row.student_email === "string"
                        ? row.student_email
                        : typeof row.username === "string" &&
                          row.username !== displayName
                        ? `@${row.username}`
                        : null;

                    const typeLabel = isGroup
                      ? `GROUP VISITOR${
                          row.headcount !== undefined ? ` (${String(row.headcount)})` : ""
                        }`
                      : isVisitor
                      ? "VISITOR"
                      : "STUDENT";

                    const gateOrHost = isVisitor
                      ? [
                          row.host_name ? `Host: ${String(row.host_name)}` : null,
                          row.host_department
                            ? String(row.host_department)
                            : null,
                          row.purpose ? `Purpose: ${String(row.purpose)}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"
                      : [
                          row.entry_gate_name
                            ? `Gate: ${String(row.entry_gate_name)}`
                            : null,
                          row.method ? `Via ${String(row.method)}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Campus Gate";

                    const statusText = String(row.status ?? "CHECKED_IN").toUpperCase();
                    const expectedDepartureRaw =
                      typeof row.expected_departure === "string"
                        ? row.expected_departure
                        : null;
                    const isPastDeparture = expectedDepartureRaw
                      ? new Date(expectedDepartureRaw).getTime() < Date.now()
                      : false;
                    const isOverdueRow =
                      presenceMode === "overdue" || isRecordOverdue(row);

                    return (
                      <tr
                        key={String(row.id ?? idx)}
                        className={
                          isOverdueRow
                            ? "bg-amber-50/50 hover:bg-amber-50"
                            : "hover:bg-gray-50"
                        }
                      >
                        <td className="py-2.5 px-3.5 font-mono font-medium text-gray-700 whitespace-nowrap">
                          #{String(row.id ?? idx + 1)}
                        </td>
                        <td className="py-2.5 px-3.5">
                          <div className="font-semibold text-[#1F2937]">
                            {displayName}
                          </div>
                          {subHandle && (
                            <div className="text-[11px] text-gray-500">
                              {subHandle}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3.5 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              isVisitor
                                ? "bg-emerald-100 text-[#005C32]"
                                : "bg-gray-100 text-gray-800"
                            }`}
                          >
                            {typeLabel}
                          </span>
                        </td>
                        <td className="py-2.5 px-3.5 text-gray-700">
                          {gateOrHost}
                        </td>
                        <td className="py-2.5 px-3.5 whitespace-nowrap text-gray-600">
                          {formatTimestamp(row.check_in_time)}
                        </td>
                        <td className="py-2.5 px-3.5 whitespace-nowrap">
                          {expectedDepartureRaw ? (
                            <span
                              className={
                                isPastDeparture
                                  ? "font-semibold text-amber-800"
                                  : "text-gray-600"
                              }
                            >
                              {formatTimestamp(expectedDepartureRaw)}
                            </span>
                          ) : (
                            <span className="text-gray-400">N/A (Student)</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3.5 whitespace-nowrap">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              isOverdueRow
                                ? "bg-amber-100 text-amber-900"
                                : "bg-[#E8F5E9] text-[#005C32]"
                            }`}
                          >
                            {isOverdueRow && statusText === "ACTIVE"
                              ? "OVERDUE"
                              : statusText}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Emergency Alerts */}
      {activeTab === "alerts" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-red-900">
              {showResolvedAlerts
                ? "All Emergency Alerts (Including Resolved)"
                : "Active & Acknowledged Emergency Alerts"}
            </h3>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowResolvedAlerts((prev) => !prev)}
                className="text-xs font-semibold text-gray-700 hover:text-[#008A4B] border border-gray-200 rounded-full px-3 py-1 bg-white"
              >
                {showResolvedAlerts ? "Hide Resolved" : "Show Resolved"}
              </button>

              <button
                type="button"
                onClick={() => loadAlerts(false)}
                className="text-xs font-semibold text-red-700 hover:underline inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh Alerts</span>
              </button>
            </div>
          </div>

          {alertActionStatus && (
            <div className="text-xs bg-[#E8F5E9] border border-[#008A4B]/30 rounded-xl p-3 text-[#005C32] font-medium">
              {alertActionStatus}
            </div>
          )}

          {loadingAlerts ? (
            <p className="text-sm text-gray-500">Loading alerts...</p>
          ) : visibleAlerts.length === 0 ? (
            <p className="text-sm text-gray-500">
              {showResolvedAlerts
                ? "No emergency alerts found."
                : "No open emergency alerts right now. Toggle 'Show Resolved' to view past alerts."}
            </p>
          ) : (
            <div className="space-y-3">
              {visibleAlerts.map((alert, idx) => {
                const alertId = alert.id ?? idx + 1;
                const alertStatus = String(alert.status ?? "").toUpperCase();
                const isResolved = alertStatus === "RESOLVED";
                const isAcknowledged = alertStatus === "ACKNOWLEDGED";
                const parsed = parseAlertMessage(alert.message);
                const studentLabel = String(
                  alert.student_username ?? alert.student_email ?? "Student"
                );
                const studentEmail =
                  typeof alert.student_email === "string"
                    ? alert.student_email
                    : null;

                return (
                  <div
                    key={String(alertId)}
                    className={`rounded-2xl p-4 border flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                      isResolved
                        ? "border-gray-200 bg-gray-50/80"
                        : isAcknowledged
                        ? "border-amber-300 bg-amber-50/50"
                        : "border-red-200 bg-red-50/50"
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                            isResolved
                              ? "bg-[#E8F5E9] text-[#005C32]"
                              : isAcknowledged
                              ? "bg-amber-100 text-amber-900"
                              : "bg-red-100 text-red-800"
                          }`}
                        >
                          {alertStatus || "ACTIVE"}
                        </span>
                        <span className="text-sm font-bold text-[#1F2937]">
                          {studentLabel}
                        </span>
                        {studentEmail && (
                          <span className="text-xs text-gray-500">
                            ({studentEmail})
                          </span>
                        )}
                      </div>

                      <p className="text-sm font-medium text-gray-800">
                        {parsed.note}
                      </p>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600">
                        {parsed.location && (
                          <span className="inline-flex items-center gap-1 font-medium text-[#005C32]">
                            <MapPin className="w-3.5 h-3.5" />
                            <span>{parsed.location}</span>
                          </span>
                        )}
                        <span>
                          <strong>Sent:</strong> {formatTimestamp(alert.created_at)}
                        </span>
                        {Boolean(alert.acknowledged_by_username) && (
                          <span>
                            <strong>Ack by:</strong>{" "}
                            {String(alert.acknowledged_by_username)} (
                            {formatTimestamp(alert.acknowledged_at)})
                          </span>
                        )}
                        {Boolean(alert.resolved_by_username) && (
                          <span>
                            <strong>Resolved by:</strong>{" "}
                            {String(alert.resolved_by_username)} (
                            {formatTimestamp(alert.resolved_at)})
                          </span>
                        )}
                      </div>
                    </div>

                    {!isResolved && (
                      <div className="flex items-center gap-2 shrink-0">
                        {!isAcknowledged && (
                          <button
                            type="button"
                            onClick={() => updateAlertStatus(alertId, "ACKNOWLEDGED")}
                            className="px-3.5 py-1.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition"
                          >
                            Acknowledge
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => updateAlertStatus(alertId, "RESOLVED")}
                          className="px-3.5 py-1.5 rounded-full bg-[#008A4B] hover:bg-[#005C32] text-white text-xs font-semibold inline-flex items-center gap-1 transition"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Resolve</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Visitor Pass Verification & Gate Actions */}
      {activeTab === "visitors" && (
        <div className="space-y-6">
          {visitorFeedback && (
            <div className="text-xs bg-[#E8F5E9] text-[#005C32] border border-[#008A4B]/30 rounded-xl p-3 break-all">
              {visitorFeedback}
            </div>
          )}

          {/* Quick Gate Pass & Check-In/Out Bar with Camera QR Scanner */}
          <div className="border border-gray-200 rounded-2xl p-4 bg-[#F9FAFB] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                Visitor Pass Verification & Gate Actions
              </h4>

              {scannerTarget !== "visitor" ? (
                <button
                  type="button"
                  onClick={() => startCameraScanner("visitor")}
                  className="px-3 py-1.5 rounded-full bg-[#E8F5E9] hover:bg-[#d5ecd7] text-[#005C32] text-xs font-semibold inline-flex items-center gap-1.5 transition"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Scan Visitor QR</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopCameraScanner}
                  className="px-3 py-1.5 rounded-full bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  <span>Stop Camera</span>
                </button>
              )}
            </div>

            {cameraError && scannerTarget === null && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2.5">
                {cameraError}
              </div>
            )}

            {scannerTarget === "visitor" && (
              <div className="max-w-sm rounded-xl overflow-hidden border border-[#008A4B]/40 bg-black">
                <div id="visitor-qr-reader" className="w-full" />
              </div>
            )}

            <div className="grid sm:grid-cols-4 gap-2.5">
              <input
                type="text"
                placeholder="Pass token (scan QR or paste)"
                value={passCode}
                onChange={(e) => setPassCode(e.target.value)}
                className="bg-white border border-gray-300 rounded-xl px-3 py-2 text-xs"
              />
              <input
                type="number"
                min={1}
                placeholder="Group checkout count"
                value={groupCheckoutCount}
                onChange={(e) => setGroupCheckoutCount(e.target.value)}
                className="bg-white border border-gray-300 rounded-xl px-3 py-2 text-xs"
              />
              <input
                type="text"
                placeholder="Visitor ID (optional)"
                value={visitorIdInput}
                onChange={(e) => setVisitorIdInput(e.target.value)}
                className="bg-white border border-gray-300 rounded-xl px-3 py-2 text-xs"
              />
              <input
                type="text"
                placeholder="Group Visit ID (optional)"
                value={groupVisitIdInput}
                onChange={(e) => setGroupVisitIdInput(e.target.value)}
                className="bg-white border border-gray-300 rounded-xl px-3 py-2 text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleVisitorGateAction("verify-pass")}
                className="px-3.5 py-1.5 rounded-full bg-white border border-gray-300 hover:bg-gray-50 text-xs font-semibold"
              >
                Verify Pass
              </button>
              <button
                type="button"
                onClick={() => handleVisitorGateAction("check-in")}
                className="px-3.5 py-1.5 rounded-full bg-[#008A4B] hover:bg-[#005C32] text-white text-xs font-semibold"
              >
                Check In Visitor
              </button>
              <button
                type="button"
                onClick={() => handleVisitorGateAction("visitor-checkout")}
                className="px-3.5 py-1.5 rounded-full bg-gray-800 hover:bg-gray-900 text-white text-xs font-semibold"
              >
                Check Out Visitor
              </button>
              <button
                type="button"
                onClick={() => handleVisitorGateAction("group-checkout")}
                className="px-3.5 py-1.5 rounded-full bg-gray-700 hover:bg-gray-800 text-white text-xs font-semibold"
              >
                Group Check-Out
              </button>
              <button
                type="button"
                onClick={() => handleVisitorGateAction("mark-overdue")}
                className="px-3.5 py-1.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
              >
                Mark Overdue Visits
              </button>
            </div>
          </div>

          {/* Scheduled / Pending Arrivals (Read-Only) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1F2937]">
                Scheduled / Pending Arrivals ({pendingVisits.length})
              </h3>
              <button
                type="button"
                onClick={loadVisitors}
                className="text-xs font-semibold text-[#008A4B] hover:underline inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            </div>

            {loadingVisitors ? (
              <p className="text-xs text-gray-500">Loading arrivals...</p>
            ) : pendingVisits.length === 0 ? (
              <p className="text-xs text-gray-500">
                No scheduled or pending arrivals right now.
              </p>
            ) : (
              <div className="border border-gray-200 rounded-xl p-3 bg-white text-xs font-mono text-gray-700 space-y-2">
                {pendingVisits.map((visit, idx) => (
                  <div
                    key={String(visit.id ?? idx)}
                    className="border-b last:border-b-0 border-gray-100 pb-2 last:pb-0 break-all"
                  >
                    {JSON.stringify(visit)}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* No-Show Visits Summary */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600">
              No-Show Visits ({noShowVisits.length})
            </h4>
            {noShowVisits.length === 0 ? (
              <p className="text-xs text-gray-500">No no-show visits recorded.</p>
            ) : (
              <div className="border border-gray-200 rounded-xl p-3 text-xs font-mono text-gray-600 space-y-1">
                {noShowVisits.map((ns, idx) => (
                  <div key={String(ns.id ?? idx)}>{JSON.stringify(ns)}</div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}