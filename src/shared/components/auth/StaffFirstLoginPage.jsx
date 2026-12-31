import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, CheckCircle2, LogOut, Mail, ShieldCheck } from "lucide-react";
import {
  Brand,
  Button,
  PageHeader,
  Panel,
  StatusBadge,
  ThemeToggle,
} from "../ui/index.jsx";
import { PasswordForm } from "../PasswordForm.jsx";
import { authService } from "../../services/authService.js";
import { useAuth } from "../../context/AuthContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { isFirebaseConfigured } from "../../../config/firebase/index.js";

/**
 * Mandatory first-login security setup for newly created or reset Teacher & Clerk accounts.
 * Mirrors the Student first-login flow:
 *   1. Set a private password (clears `mustChangePassword`).
 *   2. Optionally link / verify recovery email for future Forgot Password recovery.
 */
export default function StaffFirstLoginPage({
  role = "teacher",
  emailOnly = false,
  onSkip = null,
}) {
  const { session, refresh, setAuth } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const isTeacher = role === "teacher";
  const isAdmin = role === "admin";
  const isStudent = role === "student";
  const dashboardPath = isStudent
    ? "/student/dashboard"
    : isAdmin
      ? "/admin/dashboard"
      : isTeacher
        ? "/teacher/dashboard"
        : "/clerk/dashboard";
  const loginPath = isStudent
    ? "/student/login"
    : isAdmin
      ? "/admin/login"
      : isTeacher
        ? "/teacher/login"
        : "/clerk/login";
  const roleTitle = isStudent
    ? "Student"
    : isAdmin
      ? "Admin"
      : isTeacher
        ? "Teacher"
        : "Clerk";

  const [step, setStep] = useState(() =>
    emailOnly || !session?.mustChangePassword ? "email" : "password",
  );
  const [email, setEmail] = useState(
    session?.recoveryEmail || session?.email || "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    authService
      .consumeGoogleRedirectResult("link")
      .then(async (res) => {
        if (!active || !res?.ok) return;
        if (typeof refresh === "function") await refresh();
        notify("Email verified successfully.");
        navigate(dashboardPath, { replace: true });
      })
      .catch((err) => {
        if (active) setError(err?.message || "Could not complete email verification.");
      });
    return () => {
      active = false;
    };
  }, [dashboardPath, navigate, notify, refresh]);

  async function handlePasswordDone() {
    if (typeof refresh === "function") await refresh();
    setAuth(true);
    setStep("email");
  }

  async function handleVerifyGoogle(e) {
    if (e) e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await authService.linkGoogleAccount(
        isFirebaseConfigured() ? {} : { googleEmail: email },
      );
      if (res?.redirected) return;
      if (typeof refresh === "function") await refresh();
      notify("Email verified successfully.");
      navigate(dashboardPath, { replace: true });
    } catch (err) {
      const msg = err?.message || "Could not verify email. Please try again.";
      setError(msg);
      notify(msg, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--page)",
        padding: "24px 16px",
        display: "grid",
        alignContent: "start",
        gap: 20,
      }}
    >
      <div
        style={{
          maxWidth: 560,
          width: "100%",
          margin: "0 auto",
          display: "grid",
          gap: 16,
        }}
      >
        <div className="actions between">
          <Brand />
          <div className="actions">
            <ThemeToggle />
            <Button
              icon={LogOut}
              onClick={() => {
                authService.logout();
                window.location.replace(loginPath);
              }}
            >
              Sign out
            </Button>
          </div>
        </div>

        <PageHeader
          title={`${roleTitle} ${emailOnly ? "Email Verification" : "First-Login Setup"}`}
          subtitle={
            emailOnly
              ? "Verify your email address so you can recover your password later if needed."
              : step === "password"
                ? "Step 1 of 2: Set a private password for your account."
                : "Step 2 of 2: Verify your email for future password recovery."
          }
          action={
            <StatusBadge tone={step === "password" ? "amber" : "blue"}>
              <ShieldCheck size={13} />{" "}
              {step === "password" ? "Password Setup" : "Email Verification"}
            </StatusBadge>
          }
        />

        {step === "password" ? (
          <Panel title="Update Password">
            <div className="padded">
              <PasswordForm onDone={handlePasswordDone} />
            </div>
          </Panel>
        ) : (
          <Panel title="Verify Your Email">
            <form
              className="padded"
              style={{ display: "grid", gap: 14 }}
              onSubmit={handleVerifyGoogle}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 13,
                  color: "var(--muted)",
                }}
              >
                <CheckCircle2 size={16} color="#16a34a" />
                Click below to pick your Google account and verify your email
                for future password recovery.
              </div>
              {!isFirebaseConfigured() && (
                <label className="field">
                  <span>Google Account Email (Local / Test Mode)</span>
                  <input
                    type="email"
                    required
                    placeholder="you@gmail.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={busy}
                  />
                </label>
              )}
              {error && (
                <div
                  className="alert error"
                  role="alert"
                  style={{ display: "flex", alignItems: "center", gap: 8 }}
                >
                  <AlertCircle size={16} />
                  <span>{error}</span>
                </div>
              )}
              <div className="actions between">
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (typeof onSkip === "function") onSkip();
                    navigate(dashboardPath, { replace: true });
                  }}
                >
                  Skip for now
                </Button>
                <Button
                  type="submit"
                  kind="primary"
                  icon={Mail}
                  disabled={busy}
                >
                  {busy ? "Opening Google…" : "Verify your email"}
                </Button>
              </div>
            </form>
          </Panel>
        )}
      </div>
    </div>
  );
}
