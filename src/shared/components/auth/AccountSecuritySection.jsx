import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  KeyRound,
  Mail,
  Phone,
  ShieldCheck,
  UserCog,
  X,
} from "lucide-react";
import { uploadImage } from "@/shared/services/fileService.js";
import { ImageCropModal } from "@/shared/components/ImageCropModal.jsx";
import { PasswordInput } from "@/shared/components/PasswordInput.jsx";
import { useAuth } from "@/shared/context/AuthContext.jsx";
import { useToast } from "@/shared/context/ToastContext.jsx";
import {
  authService,
  humanizeAuthError,
  isValidUsername,
  normalizeUsername,
} from "@/shared/services/authService.js";
import { isFirebaseConfigured } from "@/config/firebase/index.js";
import { evaluatePasswordStrength } from "@/shared/utils/passwordPolicy.js";

function formatDate(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

function getInitials(name, fallback) {
  const src = String(name || fallback || "A").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export default function AccountSecuritySection() {
  const { session, refresh } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const passwordInputRef = useRef(null);

  const currentUsername = normalizeUsername(
    session?.loginId || session?.studentId || "",
  );

  // Collapsible card state — both start collapsed until user clicks
  const [openSection, setOpenSection] = useState(null); // "username" | "password" | null

  // Username change state
  const [newUsername, setNewUsername] = useState(currentUsername);
  const [usernamePassword, setUsernamePassword] = useState("");
  const [usernameBusy, setUsernameBusy] = useState(false);
  const [usernameError, setUsernameError] = useState("");
  const [usernameSuccess, setUsernameSuccess] = useState("");

  // Password change state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState("");

  // Google recovery state
  const [demoGoogleEmail, setDemoGoogleEmail] = useState(
    session?.googleEmail || "",
  );
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState("");
  const [googleSuccess, setGoogleSuccess] = useState("");
  const [confirmReplaceGoogle, setConfirmReplaceGoogle] = useState(false);

  // Profile photo state
  const photoInputRef = useRef(null);
  const [cropFile, setCropFile] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);

  async function handleCroppedPhoto(blob) {
    setCropFile(null);
    if (!blob) return;
    setPhotoBusy(true);
    try {
      const file = new File([blob], `profile-${session.userId}.jpg`, {
        type: blob.type || "image/jpeg",
      });
      const uploaded = await uploadImage(file, {
        category: "avatars",
        ownerId: session.userId,
      });
      const url = uploaded?.url || uploaded?.dataUrl || "";
      if (!url) throw new Error("Upload did not return a valid image URL.");
      await authService.updateProfilePhoto(url);
      await refresh();
      notify("Profile photo updated.", "success");
    } catch (err) {
      notify(err?.message || "Could not update profile photo.", "error");
    } finally {
      setPhotoBusy(false);
    }
  }

  useEffect(() => {
    setNewUsername(currentUsername);
  }, [currentUsername]);

  useEffect(() => {
    if (!isFirebaseConfigured()) return;
    let active = true;
    authService
      .consumeGoogleRedirectResult("link")
      .then(async (res) => {
        if (!active || !res?.ok) return;
        await refresh();
        setGoogleSuccess(
          res.googleEmail
            ? `Google account ${res.googleEmail} linked successfully.`
            : "Google recovery account linked successfully.",
        );
        notify("Google recovery account linked.", "success");
      })
      .catch((err) => {
        if (active) setGoogleError(humanizeAuthError(err));
      });
    return () => {
      active = false;
    };
  }, [notify, refresh]);

  const normalizedDraft = normalizeUsername(newUsername);
  const usernameChanged = normalizedDraft !== currentUsername;
  const usernameValid = isValidUsername(normalizedDraft);
  const canSubmitUsername =
    usernameChanged &&
    usernameValid &&
    usernamePassword.length > 0 &&
    !usernameBusy;

  const strength = useMemo(
    () =>
      evaluatePasswordStrength(newPassword, {
        minLength: session?.role === "student" ? 12 : 8,
        currentPassword,
        forbidValues: [session?.name, session?.loginId],
      }),
    [newPassword, currentPassword, session?.role, session?.name, session?.loginId],
  );

  const minPwLength = session?.role === "student" ? 12 : 8;
  const pwRules = [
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

  const canSubmitPassword =
    currentPassword.length > 0 &&
    newPassword.length >= minPwLength &&
    newPassword !== currentPassword &&
    confirmMatches &&
    !pwBusy;

  if (!session) return null;

  const handleJumpToPassword = () => {
    setOpenSection("password");
    setTimeout(() => {
      const el = document.getElementById("acct-password-card");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
      passwordInputRef.current?.focus();
    }, 60);
  };

  const handleChangeUsername = async (e) => {
    e.preventDefault();
    setUsernameError("");
    setUsernameSuccess("");
    if (!usernameChanged) {
      setUsernameError("Enter a different username than your current one.");
      return;
    }
    if (!usernameValid) {
      setUsernameError(
        "Use 3–30 characters: lowercase letters, numbers, dots, hyphens, or underscores.",
      );
      return;
    }
    setUsernameBusy(true);
    try {
      const res = await authService.changeUsername(
        normalizedDraft,
        usernamePassword,
      );
      setUsernamePassword("");
      setNewUsername(res.loginId);
      await refresh();
      setUsernameSuccess(
        `Username updated to "${res.loginId}". Use it next time you sign in.`,
      );
      notify("Username updated successfully.", "success");
    } catch (err) {
      setUsernameError(humanizeAuthError(err, "Failed to update username."));
    } finally {
      setUsernameBusy(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwError("");
    setPwSuccess("");
    if (newPassword === currentPassword) {
      setPwError("Choose a new password that differs from your current one.");
      return;
    }
    if (newPassword.length < minPwLength) {
      setPwError(`New password must be at least ${minPwLength} characters.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError("New passwords do not match.");
      return;
    }
    setPwBusy(true);
    try {
      await authService.changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await refresh();
      setPwSuccess("Password updated successfully.");
      notify("Password updated successfully.", "success");
    } catch (err) {
      setPwError(humanizeAuthError(err, "Failed to update password."));
    } finally {
      setPwBusy(false);
    }
  };

  const handleLinkGoogle = async (replace = false) => {
    setGoogleError("");
    setGoogleSuccess("");
    setConfirmReplaceGoogle(false);
    setGoogleBusy(true);
    try {
      const res = await authService.linkGoogleAccount(
        isFirebaseConfigured()
          ? { replace }
          : { googleEmail: demoGoogleEmail, replace },
      );
      if (res?.redirected) {
        setGoogleSuccess("Redirecting to Google to complete linking…");
        return;
      }
      await refresh();
      setGoogleSuccess(
        res?.googleEmail
          ? `Google recovery account updated to ${res.googleEmail}.`
          : "Google recovery account updated.",
      );
      notify("Google recovery account updated.", "success");
    } catch (err) {
      setGoogleError(humanizeAuthError(err, "Failed to link Google account."));
    } finally {
      setGoogleBusy(false);
    }
  };

  const strengthPercent = Math.min(100, Math.round((strength.score / 6) * 100));
  const strengthTone =
    strength.score >= 5
      ? "strong"
      : strength.score >= 3
        ? "good"
        : strength.score >= 2
          ? "fair"
          : "weak";

  const roleLabel =
    session.role === "admin"
      ? "Super Admin"
      : session.role
        ? session.role[0].toUpperCase() + session.role.slice(1)
        : "User";

  return (
    <div className="acct-page">
      {/* Profile Summary Card */}
      <section className="acct-card acct-summary" aria-label="Account overview">
        <div className="acct-identity">
          <div style={{ position: "relative", flexShrink: 0 }}>
            <div
              className="acct-avatar"
              aria-hidden="true"
              style={
                session.photo
                  ? { padding: 0, overflow: "hidden" }
                  : undefined
              }
            >
              {session.photo ? (
                <img
                  src={session.photo}
                  alt=""
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              ) : (
                getInitials(session.name, session.loginId)
              )}
            </div>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) setCropFile(file);
              }}
            />
            <button
              type="button"
              disabled={photoBusy}
              onClick={() => photoInputRef.current?.click()}
              title="Change profile photo"
              aria-label="Change profile photo"
              style={{
                position: "absolute",
                right: -4,
                bottom: -4,
                width: 26,
                height: 26,
                borderRadius: "50%",
                border: "2px solid var(--card)",
                background: "var(--brand, #1d4ed8)",
                color: "#fff",
                display: "grid",
                placeItems: "center",
                cursor: "pointer",
                padding: 0,
              }}
            >
              <Camera size={13} />
            </button>
          </div>
          {cropFile && (
            <ImageCropModal
              file={cropFile}
              aspect={1}
              title="Crop profile photo"
              onCancel={() => setCropFile(null)}
              onConfirm={handleCroppedPhoto}
            />
          )}
          <div className="acct-identity-text">
            <div className="acct-title-row">
              <h1 className="acct-name">{session.name || roleLabel}</h1>
              <span className="acct-role-badge">
                <ShieldCheck size={13} aria-hidden="true" />
                {roleLabel}
              </span>
            </div>
            <p className="acct-subtitle">
              Manage your sign-in username, password, and Google account recovery
              for Mother Teresa Academy.
            </p>
          </div>
        </div>

        <dl className="acct-meta-grid">
          <div className="acct-meta-item">
            <dt>Username</dt>
            <dd title={session.loginId || ""}>
              {session.loginId || session.studentId || "—"}
            </dd>
          </div>
          <div className="acct-meta-item">
            <dt>Registered mobile</dt>
            <dd className={!session.loginMobile ? "is-muted" : ""}>
              {session.loginMobile || "Not added"}
            </dd>
          </div>
          <div className="acct-meta-item">
            <dt>Google recovery</dt>
            <dd title={session.googleEmail || ""}>
              {session.googleLinked ? (
                <span className="acct-status-ok">
                  <CheckCircle2 size={14} aria-hidden="true" />
                  <span className="acct-truncate">
                    {session.googleEmail || "Linked"}
                  </span>
                </span>
              ) : (
                <span className="acct-status-warn">
                  <AlertTriangle size={14} aria-hidden="true" />
                  Not linked
                </span>
              )}
            </dd>
          </div>
          <div className="acct-meta-item">
            <dt>Last password change</dt>
            <dd>
              {session.passwordChangedAt ? (
                formatDate(session.passwordChangedAt)
              ) : (
                <span className="acct-status-warn-wrap">
                  <span className="acct-status-warn">
                    <AlertTriangle size={14} aria-hidden="true" />
                    Initial password active
                  </span>
                  <button
                    type="button"
                    className="acct-inline-link"
                    onClick={handleJumpToPassword}
                  >
                    Change now
                  </button>
                </span>
              )}
            </dd>
          </div>
        </dl>
      </section>

      {/* Two-column Settings Grid */}
      <div className="acct-grid">
        <div className="acct-stack">
          {/* Change Username Card */}
          <section className="acct-card" aria-labelledby="acct-username-title">
            <div className="acct-card-head">
              <div className="acct-card-icon">
                <UserCog size={18} aria-hidden="true" />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h2 id="acct-username-title">Change username</h2>
                <p>
                  Current username: <strong>{currentUsername || "—"}</strong>
                </p>
              </div>
              <button
                type="button"
                className="acct-btn acct-btn-secondary acct-toggle-btn"
                aria-expanded={openSection === "username"}
                aria-controls="acct-username-form"
                onClick={() => {
                  setUsernameError("");
                  setUsernameSuccess("");
                  setOpenSection((prev) =>
                    prev === "username" ? null : "username",
                  );
                }}
              >
                {openSection === "username" ? "Close" : "Change username"}
              </button>
            </div>

            {openSection !== "username" && usernameSuccess && (
              <div className="acct-alert is-success" role="status">
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>{usernameSuccess}</span>
              </div>
            )}

            {openSection === "username" && (
              <form
                id="acct-username-form"
                className="acct-form acct-expanded-body"
                onSubmit={handleChangeUsername}
                autoComplete="off"
                noValidate
              >
                <p className="acct-hint" style={{ margin: 0 }}>
                  Choose a unique sign-in name. Your underlying account email
                  stays permanent so login never breaks.
                </p>
                <div className="acct-field">
                  <label htmlFor="acct-new-username">New username</label>
                  <input
                    id="acct-new-username"
                    name="new-username"
                    type="text"
                    autoComplete="username"
                    spellCheck="false"
                    autoCapitalize="none"
                    minLength={3}
                    maxLength={30}
                    placeholder="e.g. principal.mta"
                    value={newUsername}
                    onChange={(e) => {
                      setNewUsername(e.target.value);
                      setUsernameError("");
                      setUsernameSuccess("");
                    }}
                    disabled={usernameBusy}
                  />
                  <small className="acct-hint">
                    3–30 characters: lowercase letters, numbers, dots, hyphens,
                    or underscores.
                  </small>
                  {usernameChanged && normalizedDraft && !usernameValid && (
                    <small className="acct-field-err">
                      Invalid characters or length (use 3–30 characters).
                    </small>
                  )}
                </div>

                <div className="acct-field">
                  <label htmlFor="acct-username-password">
                    Current password to confirm
                  </label>
                  <PasswordInput
                    id="acct-username-password"
                    name="username-confirm-password"
                    autoComplete="current-password"
                    placeholder="Enter your current password"
                    value={usernamePassword}
                    onChange={(e) => {
                      setUsernamePassword(e.target.value);
                      setUsernameError("");
                    }}
                    disabled={usernameBusy}
                  />
                </div>

                {usernameError && (
                  <div className="acct-alert is-error" role="alert">
                    <AlertCircle size={16} aria-hidden="true" />
                    <span>{usernameError}</span>
                  </div>
                )}
                {usernameSuccess && (
                  <div className="acct-alert is-success" role="status">
                    <CheckCircle2 size={16} aria-hidden="true" />
                    <span>{usernameSuccess}</span>
                  </div>
                )}

                <div className="acct-actions">
                  <button
                    type="submit"
                    className="acct-btn acct-btn-primary"
                    disabled={!canSubmitUsername}
                  >
                    {usernameBusy ? "Updating username…" : "Update username"}
                  </button>
                  <button
                    type="button"
                    className="acct-btn acct-btn-secondary"
                    onClick={() => {
                      setNewUsername(currentUsername);
                      setUsernamePassword("");
                      setUsernameError("");
                      setOpenSection(null);
                    }}
                    disabled={usernameBusy}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Google Recovery Card */}
          <section className="acct-card" aria-labelledby="acct-google-title">
            <div className="acct-card-head">
              <div className="acct-card-icon acct-icon-sage">
                <Mail size={18} aria-hidden="true" />
              </div>
              <div>
                <h2 id="acct-google-title">Google recovery account</h2>
                <p>
                  Used solely to verify your identity if you forget your
                  password — no OTP or SMS required.
                </p>
              </div>
            </div>

            <div className="acct-google-status">
              <div className="acct-google-row">
                <span className="acct-google-label">Status</span>
                {session.googleLinked ? (
                  <span className="acct-pill is-linked">
                    <CheckCircle2 size={13} aria-hidden="true" />
                    Linked
                  </span>
                ) : (
                  <span className="acct-pill is-pending">
                    <AlertTriangle size={13} aria-hidden="true" />
                    Not linked
                  </span>
                )}
              </div>

              {session.googleLinked && (
                <>
                  <div className="acct-google-row">
                    <span className="acct-google-label">Verified email</span>
                    <strong
                      className="acct-google-email"
                      title={session.googleEmail || ""}
                    >
                      {session.googleEmail || "Google account linked"}
                    </strong>
                  </div>
                  {session.googleLinkedAt && (
                    <div className="acct-google-row">
                      <span className="acct-google-label">Linked on</span>
                      <span>{formatDate(session.googleLinkedAt)}</span>
                    </div>
                  )}
                </>
              )}

              {!session.loginMobile && (
                <div className="acct-google-note">
                  <Phone size={14} aria-hidden="true" />
                  <span>
                    Registered mobile is not added yet. Add it with an admin if
                    needed for mobile-based recovery.
                  </span>
                </div>
              )}
            </div>

            {!isFirebaseConfigured() && (
              <div className="acct-field" style={{ marginTop: 12 }}>
                <label htmlFor="acct-demo-google">
                  Google email (Local / Test mode)
                </label>
                <input
                  id="acct-demo-google"
                  type="email"
                  placeholder="recovery@gmail.com"
                  value={demoGoogleEmail}
                  onChange={(e) => setDemoGoogleEmail(e.target.value)}
                  disabled={googleBusy}
                />
              </div>
            )}

            {googleError && (
              <div className="acct-alert is-error" role="alert">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{googleError}</span>
              </div>
            )}
            {googleSuccess && (
              <div className="acct-alert is-success" role="status">
                <CheckCircle2 size={16} aria-hidden="true" />
                <span>{googleSuccess}</span>
              </div>
            )}

            {confirmReplaceGoogle ? (
              <div className="acct-confirm-box">
                <p>
                  This will unlink{" "}
                  <strong>{session.googleEmail || "your current Google account"}</strong>{" "}
                  and open Google to choose a new one. Continue?
                </p>
                <div className="acct-actions">
                  <button
                    type="button"
                    className="acct-btn acct-btn-primary"
                    onClick={() => handleLinkGoogle(true)}
                    disabled={googleBusy}
                  >
                    {googleBusy ? "Opening Google…" : "Yes, change account"}
                  </button>
                  <button
                    type="button"
                    className="acct-btn acct-btn-secondary"
                    onClick={() => setConfirmReplaceGoogle(false)}
                    disabled={googleBusy}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="acct-actions">
                <button
                  type="button"
                  className="acct-btn acct-btn-secondary"
                  onClick={() =>
                    session.googleLinked
                      ? setConfirmReplaceGoogle(true)
                      : handleLinkGoogle(false)
                  }
                  disabled={googleBusy}
                >
                  {googleBusy
                    ? "Connecting to Google…"
                    : session.googleLinked
                      ? "Change account"
                      : "Link Google account"}
                </button>
              </div>
            )}
          </section>
        </div>

        {/* Change Password Card */}
        <section
          id="acct-password-card"
          className="acct-card"
          aria-labelledby="acct-password-title"
        >
          <div className="acct-card-head">
            <div className="acct-card-icon">
              <KeyRound size={18} aria-hidden="true" />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 id="acct-password-title">Change password</h2>
              <p>
                {session.passwordChangedAt
                  ? `Last changed ${formatDate(session.passwordChangedAt)}.`
                  : "Initial password active — update it anytime."}
              </p>
            </div>
            <button
              type="button"
              className="acct-btn acct-btn-secondary acct-toggle-btn"
              aria-expanded={openSection === "password"}
              aria-controls="acct-password-form"
              onClick={() => {
                setPwError("");
                setPwSuccess("");
                setOpenSection((prev) =>
                  prev === "password" ? null : "password",
                );
              }}
            >
              {openSection === "password" ? "Close" : "Change password"}
            </button>
          </div>

          {openSection !== "password" && pwSuccess && (
            <div className="acct-alert is-success" role="status">
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>{pwSuccess}</span>
            </div>
          )}

          {openSection === "password" && (
            <form
              id="acct-password-form"
              className="acct-form acct-expanded-body"
              onSubmit={handleChangePassword}
              noValidate
            >
              <p className="acct-hint" style={{ margin: 0 }}>
                You will remain signed in on this device after saving.
              </p>
              <div className="acct-field">
                <label htmlFor="acct-current-password">Current password</label>
                <PasswordInput
                  ref={passwordInputRef}
                  id="acct-current-password"
                  name="current-password"
                  autoComplete="current-password"
                  placeholder="Enter your current password"
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    setPwError("");
                    setPwSuccess("");
                  }}
                  disabled={pwBusy}
                />
              </div>

              <div className="acct-field">
                <label htmlFor="acct-new-password">New password</label>
                <PasswordInput
                  id="acct-new-password"
                  name="new-password"
                  autoComplete="new-password"
                  placeholder={`At least ${minPwLength} characters`}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setPwError("");
                    setPwSuccess("");
                  }}
                  disabled={pwBusy}
                />
                {newPassword && (
                  <div className="acct-strength">
                    <div className="acct-strength-bar" aria-hidden="true">
                      <span
                        className={`is-${strengthTone}`}
                        style={{ width: `${strengthPercent}%` }}
                      />
                    </div>
                    <small className={`acct-strength-label is-${strengthTone}`}>
                      Strength: {strength.label}
                    </small>
                  </div>
                )}
              </div>

              {newPassword.length > 0 && !pwRules.every((r) => r.met) && (
                <ul className="acct-rules" aria-label="Password requirements">
                  {pwRules.map((rule) => (
                    <li key={rule.label} className={rule.met ? "is-met" : ""}>
                      {rule.met ? (
                        <Check size={14} aria-hidden="true" />
                      ) : (
                        <span className="acct-rule-dot" aria-hidden="true" />
                      )}
                      <span>{rule.label}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="acct-field">
                <label htmlFor="acct-confirm-password">
                  Confirm new password
                </label>
                <PasswordInput
                  id="acct-confirm-password"
                  name="confirm-new-password"
                  autoComplete="new-password"
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setPwError("");
                  }}
                  disabled={pwBusy}
                />
                {confirmMatches && (
                  <small className="acct-match-ok">
                    <CheckCircle2 size={13} aria-hidden="true" /> Passwords
                    match
                  </small>
                )}
                {confirmMismatch && (
                  <small className="acct-field-err">
                    <X size={13} aria-hidden="true" /> Passwords do not match
                  </small>
                )}
              </div>

              {pwError && (
                <div className="acct-alert is-error" role="alert">
                  <AlertCircle size={16} aria-hidden="true" />
                  <span>{pwError}</span>
                </div>
              )}
              {pwSuccess && (
                <div className="acct-alert is-success" role="status">
                  <CheckCircle2 size={16} aria-hidden="true" />
                  <span>{pwSuccess}</span>
                </div>
              )}

              <div className="acct-actions">
                <button
                  type="submit"
                  className="acct-btn acct-btn-primary"
                  disabled={!canSubmitPassword}
                >
                  {pwBusy ? "Updating password…" : "Update password"}
                </button>
                <button
                  type="button"
                  className="acct-btn acct-btn-secondary"
                  onClick={() => {
                    setCurrentPassword("");
                    setNewPassword("");
                    setConfirmPassword("");
                    setPwError("");
                    setOpenSection(null);
                  }}
                  disabled={pwBusy}
                >
                  Cancel
                </button>
              </div>
              {session.googleLinked && (
                <div style={{ marginTop: 2 }}>
                  <button
                    type="button"
                    className="acct-text-link"
                    onClick={() => navigate("/forgot-password")}
                  >
                    Forgot password?
                  </button>
                </div>
              )}
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
