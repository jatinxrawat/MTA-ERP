import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, Check, CheckCircle2, X } from "lucide-react";
import { authService, humanizeAuthError } from "../services/authService.js";
import { evaluatePasswordStrength } from "../utils/passwordPolicy.js";
import { PasswordInput } from "./PasswordInput.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";

export function PasswordForm({ onDone }) {
  const { session, refresh } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const minPwLength = session?.role === "student" ? 12 : 8;
  const strength = useMemo(
    () =>
      evaluatePasswordStrength(newPassword, {
        minLength: minPwLength,
        currentPassword,
        forbidValues: [session?.name, session?.loginId],
      }),
    [newPassword, minPwLength, currentPassword, session?.name, session?.loginId],
  );

  const rules = [
    {
      label: `At least ${minPwLength} characters`,
      met: newPassword.length >= minPwLength,
    },
    {
      label: "Uppercase and lowercase letters",
      met: /[A-Z]/.test(newPassword) && /[a-z]/.test(newPassword),
    },
    {
      label: "At least one number or symbol",
      met: /[\d\W]/.test(newPassword),
    },
    {
      label: "Different from current password",
      met: Boolean(newPassword) && newPassword !== currentPassword,
    },
  ];
  const confirmMatches =
    confirmPassword.length > 0 && newPassword === confirmPassword;
  const confirmMismatch =
    confirmPassword.length > 0 && newPassword !== confirmPassword;

  const canSubmit =
    currentPassword.length > 0 &&
    newPassword.length >= minPwLength &&
    newPassword !== currentPassword &&
    confirmMatches &&
    !busy;

  const strengthPercent = Math.min(100, Math.round((strength.score / 6) * 100));
  const strengthColor =
    strength.score >= 5
      ? "#16a34a"
      : strength.score >= 3
        ? "#2e7d65"
        : strength.score >= 2
          ? "#d97706"
          : "#dc2626";

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (newPassword === currentPassword) {
      setError("Choose a new password that differs from your current one.");
      return;
    }
    if (newPassword.length < minPwLength) {
      setError(`New password must be at least ${minPwLength} characters.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await authService.changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await refresh?.();
      notify("Password updated successfully.", "success");
      onDone?.();
    } catch (ex) {
      setError(humanizeAuthError(ex, "Could not update password."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      style={{ display: "grid", gap: 14 }}
    >
      <div style={{ display: "grid", gap: 6 }}>
        <label
          htmlFor="pf-current"
          style={{ fontSize: "0.86rem", fontWeight: 600 }}
        >
          Current password
        </label>
        <PasswordInput
          id="pf-current"
          name="current"
          autoComplete="current-password"
          placeholder="Enter your current password"
          value={currentPassword}
          onChange={(e) => {
            setCurrentPassword(e.target.value);
            setError("");
          }}
          disabled={busy}
        />
      </div>

      <div style={{ display: "grid", gap: 6 }}>
        <label
          htmlFor="pf-next"
          style={{ fontSize: "0.86rem", fontWeight: 600 }}
        >
          New password
        </label>
        <PasswordInput
          id="pf-next"
          name="next"
          autoComplete="new-password"
          placeholder={`At least ${minPwLength} characters`}
          value={newPassword}
          onChange={(e) => {
            setNewPassword(e.target.value);
            setError("");
          }}
          disabled={busy}
        />
        {newPassword && (
          <div style={{ display: "grid", gap: 4 }}>
            <div
              style={{
                height: 6,
                width: "100%",
                borderRadius: 999,
                background: "var(--border)",
                overflow: "hidden",
              }}
              aria-hidden="true"
            >
              <span
                style={{
                  display: "block",
                  height: "100%",
                  width: `${strengthPercent}%`,
                  borderRadius: 999,
                  background: strengthColor,
                  transition: "width 180ms ease",
                }}
              />
            </div>
            <small
              style={{
                fontSize: "0.78rem",
                fontWeight: 600,
                color: strengthColor,
              }}
            >
              Strength: {strength.label}
            </small>
          </div>
        )}
      </div>

      {newPassword.length > 0 && !rules.every((r) => r.met) && (
        <ul
          aria-label="Password requirements"
          style={{
            listStyle: "none",
            margin: 0,
            padding: "10px 12px",
            borderRadius: 10,
            background: "var(--page)",
            border: "1px solid var(--border)",
            display: "grid",
            gap: 6,
            fontSize: "0.8rem",
            color: "var(--muted)",
          }}
        >
          {rules.map((rule) => (
            <li
              key={rule.label}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                color: rule.met ? "#2e7d65" : undefined,
                fontWeight: rule.met ? 500 : undefined,
              }}
            >
              {rule.met ? (
                <Check size={14} aria-hidden="true" />
              ) : (
                <span
                  aria-hidden="true"
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    margin: "0 4px",
                    background: "var(--border)",
                    flex: "none",
                  }}
                />
              )}
              <span>{rule.label}</span>
            </li>
          ))}
        </ul>
      )}

      <div style={{ display: "grid", gap: 6 }}>
        <label
          htmlFor="pf-confirm"
          style={{ fontSize: "0.86rem", fontWeight: 600 }}
        >
          Confirm new password
        </label>
        <PasswordInput
          id="pf-confirm"
          name="confirm"
          autoComplete="new-password"
          placeholder="Re-enter new password"
          value={confirmPassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value);
            setError("");
          }}
          disabled={busy}
        />
        {confirmMatches && (
          <small
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontSize: "0.8rem",
              fontWeight: 500,
              color: "#2e7d65",
            }}
          >
            <CheckCircle2 size={13} aria-hidden="true" /> Passwords match
          </small>
        )}
        {confirmMismatch && (
          <small
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontSize: "0.8rem",
              fontWeight: 500,
              color: "var(--error)",
            }}
          >
            <X size={13} aria-hidden="true" /> Passwords do not match
          </small>
        )}
      </div>

      {error && (
        <div
          role="alert"
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 8,
            padding: "10px 12px",
            borderRadius: 9,
            fontSize: "0.86rem",
            background: "#fef2f2",
            color: "#b91c1c",
            border: "1px solid #fecaca",
          }}
        >
          <AlertCircle size={16} aria-hidden="true" style={{ flex: "none", marginTop: 2 }} />
          <span>{error}</span>
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 2 }}>
        <button
          type="submit"
          className="btn primary"
          disabled={!canSubmit}
          style={{ minHeight: 44, padding: "10px 18px", fontWeight: 600 }}
        >
          {busy ? "Updating password…" : "Update password"}
        </button>
        {onDone && (
          <button
            type="button"
            className="btn secondary"
            onClick={onDone}
            disabled={busy}
            style={{ minHeight: 44, padding: "10px 18px", fontWeight: 600 }}
          >
            Cancel
          </button>
        )}
      </div>

      <div>
        <button
          type="button"
          onClick={() => navigate("/forgot-password")}
          style={{
            background: "transparent",
            border: 0,
            padding: "4px 0",
            fontSize: "0.86rem",
            fontWeight: 600,
            color: "#2e7d65",
            cursor: "pointer",
          }}
        >
          Forgot password?
        </button>
      </div>
    </form>
  );
}
