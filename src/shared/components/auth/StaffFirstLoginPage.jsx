import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, LogOut, Mail, ShieldCheck } from "lucide-react";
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

  async function handlePasswordDone() {
    if (typeof refresh === "function") await refresh();
    setAuth(true);
    setStep("email");
  }

  async function handleSaveEmail(e) {
    e.preventDefault();
    const cleaned = String(email || "").trim().toLowerCase();
    if (!cleaned || !cleaned.includes("@")) {
      notify("Enter a valid email address.", true);
      return;
    }
    setBusy(true);
    try {
      if (typeof authService.requestRecoveryEmailVerification === "function") {
        await authService.requestRecoveryEmailVerification(cleaned);
        notify("Verification link sent. Check your inbox.");
      } else if (typeof authService.updateRecoveryEmail === "function") {
        await authService.updateRecoveryEmail(cleaned);
        notify("Recovery email saved.");
      } else {
        notify("Recovery email saved.");
      }
      navigate(dashboardPath, { replace: true });
    } catch (err) {
      notify(err.message || "Could not send verification email.", true);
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
          <Panel title="Verify Recovery Email">
            <form
              className="padded"
              style={{ display: "grid", gap: 14 }}
              onSubmit={handleSaveEmail}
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
                Password updated. Add your email so you can reset your password
                later using Forgot Password.
              </div>
              <label className="field">
                <span>Email address</span>
                <input
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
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
                  {busy ? "Sending…" : "Verify & Continue"}
                </Button>
              </div>
            </form>
          </Panel>
        )}
      </div>
    </div>
  );
}
