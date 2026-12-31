import { schoolConfiguration } from "../../shared/database/defaults.js";
import { useState } from "react";
import AccountSecuritySection from "@/shared/components/auth/AccountSecuritySection.jsx";
import { WhatsAppLinksManager } from "../../shared/components/WhatsAppLinksManager.jsx";
import { WhatsAppAutomationPanel } from "../../shared/components/WhatsAppAutomationPanel.jsx";
import { PasswordInput } from "../../shared/components/PasswordInput.jsx";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Building2, Eye, ShieldCheck, GraduationCap, FileSpreadsheet } from "lucide-react";
import { authService } from "../../shared/services/authService.js";
import {
  createSchoolBranchAdmin,
  schoolSettings,
} from "../../shared/services/adminService.js";
import {
  Button,
  Field,
  PageHeader,
  Panel,
} from "../../shared/components/ui/index.jsx";
import { useToast } from "../../shared/context/ToastContext.jsx";
export function PortalAccess({ db }) {
  const [params] = useSearchParams(),
    [id, setId] = useState(params.get("teacher") || db.teachers[0]?.id || ""),
    [mode, setMode] = useState("Preview"),
    [clerkId, setClerkId] = useState(
      params.get("clerk") || db.clerks?.[0]?.id || "",
    ),
    [clerkMode, setClerkMode] = useState("Preview"),
    [error, setError] = useState(""),
    [branchName, setBranchName] = useState(""),
    [branchAdminName, setBranchAdminName] = useState(""),
    [branchLoginId, setBranchLoginId] = useState(""),
    [branchPassword, setBranchPassword] = useState(""),
    [branchBusy, setBranchBusy] = useState(false),
    [branchCreds, setBranchCreds] = useState(null),
    { notify } = useToast(),
    go = useNavigate();
  return (
    <>
      <PageHeader
        title="Portal access"
        subtitle="Open teacher or clerk workspaces using your administrator account."
      />
      <Panel title="Teacher workspace" icon={GraduationCap}>
        <form
          className="padded"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await authService.openTeacher(id, mode);
              go("/teacher/dashboard");
            } catch (err) {
              setError(err.message);
            }
          }}
        >
          <Field label="Select teacher">
            <select value={id} onChange={(e) => setId(e.target.value)} required>
              {db.teachers.map((t) => (
                <option value={t.id} key={t.id}>
                  {t.name} · {t.employeeId}
                </option>
              ))}
            </select>
          </Field>
          <div className="access-modes">
            {[
              [
                "Preview",
                Eye,
                "View assigned classes, submissions and records in read-only mode.",
              ],
              [
                "Administrative",
                ShieldCheck,
                "Make authorised changes with your identity recorded in the audit log.",
              ],
            ].map(([m, Icon, desc]) => (
              <label key={m} className={mode === m ? "selected" : ""}>
                <Icon size={22} />
                <input
                  type="radio"
                  name="mode"
                  checked={mode === m}
                  onChange={() => setMode(m)}
                />
                <strong>{m} Mode</strong>
                <small>{desc}</small>
              </label>
            ))}
          </div>
          {error && <p className="error">{error}</p>}
          <Button kind="primary" type="submit">
            Open Teacher Portal
          </Button>
        </form>
      </Panel>
      <Panel title="Clerk workspace" icon={FileSpreadsheet}>
        <form
          className="padded"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await authService.openClerk(clerkId, clerkMode);
              go("/clerk/dashboard");
            } catch (err) {
              setError(err.message);
            }
          }}
        >
          <Field label="Select clerk">
            <select
              value={clerkId}
              onChange={(e) => setClerkId(e.target.value)}
              required
            >
              {(db.clerks || [])
                .filter((c) => c.status !== "Archived")
                .map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.name} · {c.employeeId}
                  </option>
                ))}
            </select>
          </Field>
          <div className="access-modes">
            {[
              [
                "Preview",
                Eye,
                "Inspect student records, fee ledgers, timetables and notices in read-only mode.",
              ],
              [
                "Administrative",
                ShieldCheck,
                "Operate Clerk modules within configured clerk permissions and record actions in the audit log.",
              ],
            ].map(([m, Icon, desc]) => (
              <label key={m} className={clerkMode === m ? "selected" : ""}>
                <Icon size={22} />
                <input
                  type="radio"
                  name="clerkMode"
                  checked={clerkMode === m}
                  onChange={() => setClerkMode(m)}
                />
                <strong>{m} Mode</strong>
                <small>{desc}</small>
              </label>
            ))}
          </div>
          {error && <p className="error">{error}</p>}
          <Button kind="primary" type="submit" disabled={!clerkId}>
            Open Clerk Portal
          </Button>
        </form>
      </Panel>
      <Panel title="School branches & branch admins" icon={Building2}>
        <div className="padded" style={{ display: "grid", gap: 14 }}>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Create separate Admin accounts for additional school branches. Each
            branch admin is assigned an isolated branch ID and must set a new
            password on first login.
          </p>
          <form
            className="form-grid"
            onSubmit={async (e) => {
              e.preventDefault();
              setBranchBusy(true);
              setError("");
              try {
                const res = await createSchoolBranchAdmin({
                  branchName,
                  adminName: branchAdminName,
                  loginId: branchLoginId,
                  temporaryPassword: branchPassword,
                });
                setBranchCreds(res.credentials);
                setBranchName("");
                setBranchAdminName("");
                setBranchLoginId("");
                setBranchPassword("");
                notify(`Created branch "${res.branch.name}"`);
              } catch (err) {
                setError(err.message);
                notify(err.message, true);
              } finally {
                setBranchBusy(false);
              }
            }}
          >
            <Field label="Branch / school name" required>
              <input
                required
                placeholder="e.g. MTA Campus 2"
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
              />
            </Field>
            <Field label="Branch admin name">
              <input
                placeholder="e.g. Rajesh Kumar"
                value={branchAdminName}
                onChange={(e) => setBranchAdminName(e.target.value)}
              />
            </Field>
            <Field label="Admin login ID / username" required>
              <input
                required
                placeholder="e.g. campus2admin"
                value={branchLoginId}
                onChange={(e) => setBranchLoginId(e.target.value)}
              />
            </Field>
            <Field label="Temporary password (auto if blank)">
              <PasswordInput
                autoComplete="new-password"
                placeholder="Auto: firstname@2026"
                value={branchPassword}
                onChange={(e) => setBranchPassword(e.target.value)}
              />
            </Field>
            <div className="span2">
              <Button kind="primary" type="submit" disabled={branchBusy}>
                {branchBusy ? "Creating…" : "Create branch admin"}
              </Button>
            </div>
          </form>

          {branchCreds && (
            <div
              className="callout"
              style={{ display: "grid", gap: 4, fontSize: 13 }}
            >
              <strong>
                Branch Admin Created — {branchCreds.branchName}
              </strong>
              <span>Login ID: <code>{branchCreds.loginId}</code></span>
              <span>Temporary Password: <code>{branchCreds.temporaryPassword}</code></span>
              <small className="muted">
                Share these credentials safely. The admin must set a private password on first login.
              </small>
            </div>
          )}

          {(db.schoolBranches || []).length > 0 && (
            <div style={{ display: "grid", gap: 8 }}>
              <strong style={{ fontSize: 13 }}>Existing Branches</strong>
              {(db.schoolBranches || []).map((b) => (
                <div
                  key={b.id}
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    padding: "10px 12px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <strong>{b.name}</strong>{" "}
                    <small className="muted">({b.code})</small>
                    <div className="muted" style={{ fontSize: 12 }}>
                      Admin Login ID: {b.adminLoginId || "—"}
                    </div>
                  </div>
                  <small className="muted">{b.status || "Active"}</small>
                </div>
              ))}
            </div>
          )}
        </div>
      </Panel>
      <Panel title="Student and clerk previews">
        <form
          className="form-grid padded"
          onSubmit={async (e) => {
            e.preventDefault();
            const choice = new FormData(e.currentTarget).get("profile");
            const [role, id] = choice.split("/");
            try {
              await authService.openPlaceholder(role, id);
              go("/" + role);
            } catch (err) {
              setError(err.message);
            }
          }}
        >
          <Field label="Student or clerk">
            <select name="profile" required>
              <option value="">Select a profile</option>
              {["clerk", "student"].map((role) => (
                <optgroup
                  key={role}
                  label={role === "student" ? "Students" : "Clerks"}
                >
                  {db[role === "student" ? "students" : "clerks"].map((r) => (
                    <option key={r.id} value={role + "/" + r.id}>
                      {r.name} · {r.employeeId || r.admission}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>
          <Button type="submit">Preview portal</Button>
        </form>
      </Panel>
    </>
  );
}
export function Settings({ db, account }) {
  const { settings, staffAttendancePolicy } = schoolConfiguration(db);
  const { notify } = useToast(),
    [error, setError] = useState("");
  if (account) {
    return <AccountSecuritySection />;
  }
  return (
    <>
      <PageHeader title="School settings" />
      <Panel title="School configuration">
        <div className="padded">
          <form
            className="form-grid"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = Object.fromEntries(new FormData(e.currentTarget)),
                reason = f.reason;
              delete f.reason;
              try {
                await schoolSettings(f, reason);
                notify("School settings updated");
                setError("");
              } catch (ex) {
                setError(ex.message);
              }
            }}
          >
            {[
              ["schoolName", "School name", "text"],
              ["workingDays", "Working week", "text"],
              ["scheduledStart", "Staff start time", "time"],
              ["scheduledEnd", "Staff end time", "time"],
            ].map(([k, l, t]) => (
              <Field label={l} key={k}>
                <input
                  name={k}
                  type={t}
                  defaultValue={
                    db.settings?.[k] ??
                    db.staffAttendancePolicy?.[k] ??
                    settings[k] ??
                    staffAttendancePolicy[k] ??
                    ""
                  }
                  required
                />
              </Field>
            ))}
            <Field label="School timezone">
              <input readOnly value={settings.timeZone} />
            </Field>
            <Field label="Reason for change">
              <input name="reason" required />
            </Field>
            {error && <p className="error">{error}</p>}
            <Button type="submit" kind="primary">
              Confirm settings
            </Button>
          </form>
        </div>
      </Panel>
      <WhatsAppAutomationPanel db={db} sessionId={db.sessionId} />
      <WhatsAppLinksManager db={db} />
    </>
  );
}
