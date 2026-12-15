import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  BellRing,
  ClockAlert,
  QrCode,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import api from "./api/client";
import { fetchCurrentUser, loginWithCredentials, logoutUser } from "./api/auth";
import RoleDashboard from "./components/RoleDashboard";
import gateImage from "./assets/Egerton main gate.jpg";
import egertonLogo from "./assets/egerton logo.png";
import type { UserProfile } from "./types/auth";

type AuthMode = "login" | "signup";

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: "outline" | "filled_blue" | "filled_black";
      size?: "large" | "medium" | "small";
      text?: "signin_with" | "signup_with" | "continue_with" | "signin";
      width?: number;
    }
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  // Auth modal state
  const [loginOpen, setLoginOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [roleHint, setRoleHint] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetchCurrentUser().then((profile) => {
      setUser(profile);
      setCheckingSession(false);
    });
  }, []);

  async function handleGoogleCredential(credential: string) {
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.post<{
        access: string;
        refresh: string;
        user: UserProfile;
      }>("/accounts/google-visitor/", { credential });
      localStorage.setItem("access_token", res.data.access);
      localStorage.setItem("refresh_token", res.data.refresh);
      setUser(res.data.user);
      closeAuthModal();
    } catch (err: unknown) {
      const backendDetail =
        err && typeof err === "object" && "response" in err
          ? JSON.stringify(
              (err as { response?: { data?: unknown } }).response?.data
            )
          : null;
      setError(backendDetail || "Google Sign-In failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  useEffect(() => {
    if (!loginOpen || roleHint !== "Visitor" || !GOOGLE_CLIENT_ID) return;

    function mountGoogleButton() {
      const googleId = window.google?.accounts?.id;
      if (!googleId || !googleBtnRef.current) return;
      googleBtnRef.current.innerHTML = "";
      googleId.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response) => {
          if (response.credential) {
            void handleGoogleCredential(response.credential);
          }
        },
      });
      googleId.renderButton(googleBtnRef.current, {
        theme: "outline",
        size: "large",
        text: "continue_with",
        width: 340,
      });
    }

    if (window.google?.accounts?.id) {
      mountGoogleButton();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener("load", mountGoogleButton);
      return () => existing.removeEventListener("load", mountGoogleButton);
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = mountGoogleButton;
    document.body.appendChild(script);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loginOpen, roleHint, authMode]);

  function openAuthModal(hint?: string, mode: AuthMode = "login") {
    const resolvedHint = hint ?? null;
    const resolvedMode: AuthMode = resolvedHint === "Visitor" ? mode : "login";
    setError(null);
    setRoleHint(resolvedHint);
    setAuthMode(resolvedMode);
    setLoginOpen(true);
  }

  function closeAuthModal() {
    setLoginOpen(false);
    setAuthMode("login");
    setError(null);
  }

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const cleanUsername = username.trim();
      const isVisitorSignup = roleHint === "Visitor" && authMode === "signup";

      if (isVisitorSignup) {
        const cleanEmail = email.trim().toLowerCase();
        const cleanFirst = firstName.trim();
        const cleanLast = lastName.trim();

        if (!cleanFirst || !cleanLast) {
          setError("First name and last name are required.");
          setSubmitting(false);
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          setError("Please enter a valid email address.");
          setSubmitting(false);
          return;
        }

        await api.post("/accounts/register-visitor/", {
          username: cleanUsername,
          email: cleanEmail,
          password,
          first_name: cleanFirst,
          last_name: cleanLast,
        });
      }

      const profile = await loginWithCredentials(cleanUsername, password);
      setUser(profile);
      setPassword("");
      setEmail("");
      setFirstName("");
      setLastName("");
      closeAuthModal();
    } catch (err: unknown) {
      const backendDetail =
        err && typeof err === "object" && "response" in err
          ? JSON.stringify(
              (err as { response?: { data?: unknown } }).response?.data
            )
          : null;

      setError(
        backendDetail ||
          (roleHint === "Visitor" && authMode === "signup"
            ? "Could not create visitor account. Check username, email, or backend status."
            : "Invalid registration number / username or password, or backend server is unreachable.")
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleLogout() {
    logoutUser();
    setUser(null);
  }

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-white text-[#1F2937] flex items-center justify-center text-sm">
        Loading CampusSafe...
      </div>
    );
  }

  // Authenticated workspace view
  if (user) {
    return (
      <div className="min-h-screen bg-[#F9FAFB] text-[#1F2937] flex flex-col">
        <header className="bg-white border-b border-gray-200 px-3 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <img
              src={egertonLogo}
              alt="Egerton University logo"
              className="h-9 w-9 sm:h-11 sm:w-11 object-contain shrink-0 select-none"
            />
            <div className="min-w-0">
              <span className="font-bold text-[#008A4B] tracking-tight text-sm sm:text-base whitespace-nowrap">
                CampusSafe
              </span>
              <span className="hidden sm:inline text-xs text-gray-500 ml-2">
                Egerton University
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 text-sm min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <strong className="text-xs sm:text-sm text-gray-800 truncate max-w-[85px] sm:max-w-none">
                {user.student_id_number || user.username}
              </strong>
              <span className="shrink-0 whitespace-nowrap text-[10px] sm:text-xs px-2 py-0.5 rounded-full bg-[#E8F5E9] text-[#005C32] font-semibold">
                {user.role === "SECURITY_OFFICER" ? (
                  <>
                    <span className="sm:hidden">OFFICER</span>
                    <span className="hidden sm:inline">SECURITY_OFFICER</span>
                  </>
                ) : (
                  user.role
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="shrink-0 whitespace-nowrap px-3 sm:px-3.5 py-1.5 rounded-full border border-gray-300 text-gray-700 hover:bg-gray-50 transition text-xs font-semibold"
            >
              Sign Out
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8">
          <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm">
            <RoleDashboard
              user={user}
              onUserUpdated={(updated) => setUser(updated)}
            />
          </div>
        </main>
      </div>
    );
  }

  const showVisitorSignup = roleHint === "Visitor" && authMode === "signup";
  const identifierLabel = showVisitorSignup
    ? "Username"
    : roleHint === "Student"
    ? "Registration Number (e.g., S13/03005/23)"
    : "Registration Number or Username";

  // Landing Page
  return (
    <div id="home" className="min-h-screen bg-white text-[#1F2937]">
      {/* Hero Section with Egerton Main Gate Background */}
      <section className="relative min-h-[560px] lg:min-h-[600px] bg-[#062B1B] text-white overflow-hidden flex flex-col justify-between">
        {/* Background Gate Photo */}
        <img
          src={gateImage}
          alt="Egerton University Njoro Main Gate"
          className="absolute inset-0 h-full w-full object-cover object-right opacity-80"
        />
        {/* Gradient Overlay for Crisp Left Typography */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, rgba(4,28,17,0.92) 0%, rgba(4,28,17,0.76) 48%, rgba(4,28,17,0.25) 100%)",
          }}
        />

        {/* Floating Pill Navbar */}
        <div className="relative z-10 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5">
          <nav className="bg-white text-[#1F2937] rounded-full px-4 sm:px-6 py-2 shadow-md flex items-center justify-between gap-4">
            <a
              href="#home"
              className="flex items-center gap-3 shrink-0 rounded-full pr-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#008A4B]/40"
            >
              <img
                src={egertonLogo}
                alt="Egerton University logo"
                className="h-11 w-11 object-contain shrink-0 select-none"
              />
              <div className="leading-tight">
                <div className="font-bold text-sm sm:text-base text-[#008A4B]">
                  CampusSafe
                </div>
                <div className="text-[11px] text-gray-500 font-medium">
                  Egerton University
                </div>
              </div>
            </a>

            <div className="hidden md:flex items-center gap-6 text-sm font-medium text-gray-700">
              <a
                href="#home"
                className="text-[#008A4B] border-b-2 border-[#008A4B] pb-0.5"
              >
                Home
              </a>
              <a href="#features" className="hover:text-[#008A4B] transition">
                How It Works
              </a>
              <a href="#roles" className="hover:text-[#008A4B] transition">
                Portals
              </a>
              <a href="#safety" className="hover:text-[#008A4B] transition">
                Campus Safety
              </a>
            </div>

            <button
              type="button"
              onClick={() => openAuthModal(undefined, "login")}
              className="bg-[#008A4B] hover:bg-[#005C32] text-white text-xs sm:text-sm font-semibold px-4 sm:px-5 py-2 rounded-full inline-flex items-center gap-1.5 transition shrink-0"
            >
              <span>Portal Login</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </nav>
        </div>

        {/* Hero Copy */}
        <div className="relative z-10 max-w-6xl w-full mx-auto px-6 pt-12 pb-28 lg:pb-32">
          <div className="max-w-xl space-y-5">
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.1] uppercase">
              <span className="block text-white">CampusSafe —</span>
              <span className="block text-white">Smart Presence</span>
              <span className="block text-[#4ADE80]">For A Safer</span>
              <span className="block text-[#FBBF24]">Egerton Campus.</span>
            </h1>

            <p className="text-sm sm:text-base text-gray-200 max-w-md leading-relaxed">
              Automated QR gate and hostel check-ins, real-time overdue
              monitoring, digital visitor passes, and instant emergency SOS
              alerts across Njoro campus.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => openAuthModal(undefined, "login")}
                className="bg-[#008A4B] hover:bg-[#005C32] text-white font-semibold text-sm px-6 py-3 rounded-full inline-flex items-center gap-2 transition shadow-sm"
              >
                <span>Sign In to Portal</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => openAuthModal("Visitor", "signup")}
                className="border border-white/40 bg-white/10 hover:bg-white/20 text-white font-medium text-sm px-5 py-3 rounded-full transition"
              >
                Visitor Sign Up
              </button>

              <a
                href="#roles"
                className="border border-white/25 hover:border-white/50 text-gray-100 font-medium text-sm px-5 py-3 rounded-full transition"
              >
                Explore Roles
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Overlapping 4-Pillar Feature Strip */}
      <section
        id="features"
        className="relative z-20 max-w-6xl mx-auto px-6 -mt-16"
      >
        <div className="bg-white border border-gray-100 rounded-2xl shadow-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-gray-100">
          <div className="p-5 flex items-start gap-3.5">
            <div className="h-10 w-10 rounded-xl bg-[#E8F5E9] text-[#008A4B] flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-sm text-[#1F2937]">
                Short-Lived QR Passes
              </h2>
              <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                Fast, single-use gate and hostel entry/exit verification.
              </p>
            </div>
          </div>

          <div className="p-5 flex items-start gap-3.5">
            <div className="h-10 w-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-sm text-[#1F2937]">
                Instant SOS Alerts
              </h2>
              <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                Direct distress signals to security officers with live status
                tracking.
              </p>
            </div>
          </div>

          <div className="p-5 flex items-start gap-3.5">
            <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <ClockAlert className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-sm text-[#1F2937]">
                Overdue Monitoring
              </h2>
              <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                Distinguishes residential vs. commuter movement after hours.
              </p>
            </div>
          </div>

          <div className="p-5 flex items-start gap-3.5">
            <div className="h-10 w-10 rounded-xl bg-[#E8F5E9] text-[#005C32] flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-sm text-[#1F2937]">
                Visitor & Gate Logs
              </h2>
              <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                Streamlined visitor approvals, check-ins, and check-outs.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Role-Based Portals Section */}
      <section
        id="roles"
        className="max-w-6xl mx-auto px-6 py-16 grid lg:grid-cols-12 gap-8 items-center"
      >
        <div className="lg:col-span-4 space-y-4">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#1F2937] leading-snug">
            Built for every role on campus
          </h2>
          <p className="text-sm text-gray-600 leading-relaxed">
            Whether you are a student generating a gate QR code, an officer at
            the main gate, an administrator reviewing campus statistics, or a
            visitor requesting a pass, each workflow stays focused and fast.
          </p>
          <button
            type="button"
            onClick={() => openAuthModal(undefined, "login")}
            className="border border-[#008A4B] text-[#008A4B] hover:bg-[#E8F5E9] font-semibold text-sm px-5 py-2.5 rounded-full inline-flex items-center gap-2 transition"
          >
            <span>Sign In Now</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="lg:col-span-8 grid sm:grid-cols-2 gap-4">
          <div className="bg-[#E8F5E9] rounded-2xl p-5 flex flex-col justify-between min-h-[195px]">
            <div>
              <h3 className="font-bold text-base text-[#005C32]">Students</h3>
              <p className="text-xs text-gray-700 mt-2 leading-relaxed">
                Sign in with your registration number, request rotating QR tokens,
                and trigger emergency SOS alerts.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openAuthModal("Student", "login")}
              className="mt-5 h-9 w-9 rounded-full bg-white text-[#008A4B] flex items-center justify-center shadow-sm hover:scale-105 transition self-start"
              aria-label="Student login"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-sky-50 rounded-2xl p-5 flex flex-col justify-between min-h-[195px]">
            <div>
              <h3 className="font-bold text-base text-sky-950">
                Security Officers
              </h3>
              <p className="text-xs text-gray-700 mt-2 leading-relaxed">
                Process gate check-ins and check-outs, verify visitor passes,
                inspect overdue lists, and triage SOS alerts.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openAuthModal("Security Officer", "login")}
              className="mt-5 h-9 w-9 rounded-full bg-white text-sky-800 flex items-center justify-center shadow-sm hover:scale-105 transition self-start"
              aria-label="Security officer login"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-amber-50 rounded-2xl p-5 flex flex-col justify-between min-h-[195px]">
            <div>
              <h3 className="font-bold text-base text-amber-950">
                Administration
              </h3>
              <p className="text-xs text-gray-700 mt-2 leading-relaxed">
                Track real-time campus presence metrics, approve visits, and
                review safety response analytics.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openAuthModal("Administrator", "login")}
              className="mt-5 h-9 w-9 rounded-full bg-white text-amber-800 flex items-center justify-center shadow-sm hover:scale-105 transition self-start"
              aria-label="Administrator login"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="bg-emerald-50 rounded-2xl p-5 flex flex-col justify-between min-h-[195px]">
            <div>
              <h3 className="font-bold text-base text-[#005C32]">Visitors</h3>
              <p className="text-xs text-gray-700 mt-2 leading-relaxed">
                Create a visitor account or continue with Google, submit visit
                requests, and view approved QR gate passes.
              </p>
            </div>
            <div className="mt-5 flex items-center gap-3">
              <button
                type="button"
                onClick={() => openAuthModal("Visitor", "login")}
                className="px-3.5 py-1.5 rounded-full bg-white text-[#005C32] text-xs font-semibold shadow-sm hover:bg-gray-50 transition"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => openAuthModal("Visitor", "signup")}
                className="px-3.5 py-1.5 rounded-full bg-[#008A4B] text-white text-xs font-semibold shadow-sm hover:bg-[#005C32] transition"
              >
                Sign Up
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Minimal Safety Footer */}
      <footer
        id="safety"
        className="border-t border-gray-200 bg-[#F9FAFB] px-6 py-6 text-xs text-gray-500"
      >
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-gray-700 font-medium">
            <ShieldCheck className="w-4 h-4 text-[#008A4B]" />
            <span>CampusSafe · Egerton University (Njoro)</span>
          </div>
          <span>Automated QR Presence & Emergency Response System</span>
        </div>
      </footer>

      {/* Sign-In / Visitor Sign-Up Modal */}
      {loginOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white border border-gray-200 rounded-2xl max-w-md w-full p-6 shadow-xl relative">
            <button
              type="button"
              onClick={closeAuthModal}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-700 p-1"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <span className="text-xs font-semibold uppercase tracking-wider text-[#008A4B]">
              {roleHint
                ? `${roleHint} ${showVisitorSignup ? "Registration" : "Sign In"}`
                : "CampusSafe Portal"}
            </span>
            <h2 className="text-xl font-bold text-[#1F2937] mt-1">
              {showVisitorSignup
                ? "Create a Visitor Account"
                : "Sign in to your account"}
            </h2>

            {roleHint === "Visitor" && (
              <div className="flex gap-2 mt-3 bg-gray-100 p-1 rounded-full text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setAuthMode("login");
                  }}
                  className={`flex-1 py-1.5 rounded-full transition ${
                    authMode === "login"
                      ? "bg-[#008A4B] text-white"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setAuthMode("signup");
                  }}
                  className={`flex-1 py-1.5 rounded-full transition ${
                    authMode === "signup"
                      ? "bg-[#008A4B] text-white"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  Visitor Sign Up
                </button>
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="mt-4 space-y-3.5">
              {error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3 break-all">
                  {error}
                </div>
              )}

              {showVisitorSignup && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">
                        First Name
                      </label>
                      <input
                        type="text"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        required
                        className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-[#008A4B]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">
                        Last Name
                      </label>
                      <input
                        type="text"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        required
                        className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-[#008A4B]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-[#008A4B]"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  {identifierLabel}
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={
                    roleHint === "Student" && !showVisitorSignup
                      ? "e.g., S13/03005/23"
                      : undefined
                  }
                  required
                  autoFocus
                  className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-[#008A4B]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-[#008A4B]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-[#008A4B] hover:bg-[#005C32] disabled:opacity-60 text-white font-semibold py-2.5 rounded-xl text-sm transition"
              >
                {submitting
                  ? showVisitorSignup
                    ? "Creating account..."
                    : "Signing in..."
                  : showVisitorSignup
                  ? "Create Account & Continue"
                  : "Sign In"}
              </button>

              {roleHint === "Visitor" && GOOGLE_CLIENT_ID && (
                <div className="pt-2 border-t border-gray-100 flex flex-col items-center gap-2">
                  <span className="text-[11px] text-gray-500">
                    Or continue with Google
                  </span>
                  <div ref={googleBtnRef} />
                </div>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}