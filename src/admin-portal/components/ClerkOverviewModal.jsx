import { useMemo, useState } from "react";
import {
  Activity,
  Briefcase,
  IndianRupee,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Save,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import {
  Button,
  Modal,
  Panel,
  StatusBadge,
} from "../../shared/components/ui/index.jsx";
import { audit, transaction } from "../../shared/database/database.js";
import { sessionFor } from "../../shared/services/authService.js";
import { displayDate } from "../../shared/utils/dates.js";
import { formatINR } from "../../shared/utils/moneyUtils.js";
import { useToast } from "../../shared/context/ToastContext.jsx";

const TABS = ["Overview", "Permissions", "Salary & Payroll", "Activity"];

function normalizeWaPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function moneyFromRecord(val) {
  if (val == null || val === "") return "—";
  const num = Number(val);
  if (Number.isNaN(num)) return String(val);
  return formatINR(Math.round(num * 100));
}

export function ClerkOverviewModal({ db, clerk: initialClerk, onClose }) {
  const clerk = useMemo(
    () =>
      (db?.clerks || []).find((c) => c.id === initialClerk?.id) || initialClerk,
    [db?.clerks, initialClerk],
  );
  const { notify } = useToast();
  const [tab, setTab] = useState("Overview");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({});

  const user = useMemo(
    () => (db?.users || []).find((u) => u.profileId === clerk?.id) || null,
    [db?.users, clerk?.id],
  );

  const permissions = useMemo(() => {
    const raw =
      clerk?.permissions || user?.permissions || [];
    if (Array.isArray(raw)) return raw;
    if (typeof raw === "object" && raw !== null) {
      return Object.entries(raw)
        .filter(([, v]) => Boolean(v))
        .map(([k]) => k);
    }
    return [];
  }, [clerk?.permissions, user?.permissions]);

  const salaryRows = useMemo(() => {
    const all = [
      ...(db?.salaryRecords || []),
      ...(db?.payrollEntries || []),
      ...(db?.clerkPayroll || []),
    ];
    return all
      .filter(
        (r) =>
          r.clerkId === clerk?.id ||
          r.staffId === clerk?.id ||
          r.teacherId === clerk?.id ||
          (clerk?.employeeId && r.employeeId === clerk.employeeId),
      )
      .sort((a, b) =>
        String(b.month || b.date || b.createdAt || "").localeCompare(
          String(a.month || a.date || a.createdAt || ""),
        ),
      );
  }, [db, clerk?.id, clerk?.employeeId]);

  const activityRows = useMemo(() => {
    return (db?.auditLogs || [])
      .filter(
        (log) =>
          (user?.id && log.actorId === user.id) ||
          (clerk?.id && log.actorId === clerk.id) ||
          (clerk?.name &&
            String(log.actorName || log.actor || "").toLowerCase() ===
              clerk.name.toLowerCase()),
      )
      .sort((a, b) =>
        String(b.at || b.timestamp || b.date || "").localeCompare(
          String(a.at || a.timestamp || a.date || ""),
        ),
      )
      .slice(0, 40);
  }, [db?.auditLogs, user?.id, clerk?.id, clerk?.name]);

  if (!clerk) return null;

  const initials = String(clerk.name || "Clerk")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  const waPhone = normalizeWaPhone(clerk.phone || clerk.contact);
  const telPhone = String(clerk.phone || clerk.contact || "").trim();

  function startEdit() {
    setForm({
      name: clerk.name || "",
      employeeId: clerk.employeeId || "",
      department: clerk.department || "",
      designation: clerk.designation || "Office Clerk",
      phone: clerk.phone || clerk.contact || "",
      email: clerk.email || "",
      salary: clerk.salary ?? clerk.monthlySalary ?? "",
      joiningDate: clerk.joiningDate || "",
      address: clerk.address || "",
      qualification: clerk.qualification || "",
    });
    setEditing(true);
  }

  async function saveEdit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await transaction((draft) => {
        const actor = sessionFor(draft);
        if (!actor || (actor.actingRole || actor.role) !== "admin") {
          throw Error("Only Admin can update clerk profiles.");
        }
        const idx = (draft.clerks || []).findIndex((c) => c.id === clerk.id);
        if (idx < 0) throw Error("Clerk record not found.");
        const prev = draft.clerks[idx];
        draft.clerks[idx] = {
          ...prev,
          name: form.name.trim() || prev.name,
          employeeId: form.employeeId.trim(),
          department: form.department.trim(),
          designation: form.designation.trim() || "Office Clerk",
          phone: form.phone.trim(),
          contact: form.phone.trim(),
          email: form.email.trim(),
          salary: form.salary === "" ? "" : Number(form.salary),
          joiningDate: form.joiningDate,
          address: form.address.trim(),
          qualification: form.qualification.trim(),
        };
        audit(
          draft,
          actor,
          "Clerk profile updated",
          `${draft.clerks[idx].name} (${draft.clerks[idx].employeeId || clerk.id})`,
        );
      });
      notify("Clerk profile updated");
      setEditing(false);
    } catch (err) {
      notify(err?.message || "Could not update clerk profile.", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Clerk Profile" variant="wide" allowFullScreen onClose={onClose}>
      <div style={{ display: "grid", gap: 16 }}>
        {/* Hero */}
        <div
          className="student-360-hero"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 14,
            padding: 16,
            borderRadius: 12,
            border: "1px solid var(--border)",
            background: "var(--page)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div
              aria-hidden="true"
              style={{
                width: 58,
                height: 58,
                borderRadius: "50%",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 700,
                fontSize: 20,
                background: "color-mix(in srgb, var(--accent) 16%, transparent)",
                color: "var(--accent)",
                flexShrink: 0,
              }}
            >
              {initials || "CL"}
            </div>
            <div style={{ display: "grid", gap: 4 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <strong style={{ fontSize: 18 }}>{clerk.name || "Office Clerk"}</strong>
                <StatusBadge status={clerk.status || "Active"} />
                <StatusBadge status={user?.status || "No account"} />
              </div>
              <div className="muted" style={{ fontSize: 13 }}>
                {clerk.designation || "Office Clerk"}
                {clerk.department ? ` · ${clerk.department}` : ""}
                {clerk.employeeId ? ` · ID: ${clerk.employeeId}` : ""}
              </div>
            </div>
          </div>

          <div className="actions" style={{ flexWrap: "wrap", gap: 8 }}>
            {telPhone && (
              <a
                href={`tel:${telPhone}`}
                className="btn"
                style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <Phone size={15} /> Call
              </a>
            )}
            {waPhone && (
              <a
                href={`https://wa.me/${waPhone}`}
                target="_blank"
                rel="noreferrer"
                className="btn"
                style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <MessageCircle size={15} /> WhatsApp
              </a>
            )}
            {clerk.email && (
              <a
                href={`mailto:${clerk.email}`}
                className="btn"
                style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <Mail size={15} /> Email
              </a>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="actions" style={{ flexWrap: "wrap", gap: 6 }}>
          {TABS.map((t) => (
            <Button
              key={t}
              kind={tab === t ? "primary" : undefined}
              onClick={() => setTab(t)}
            >
              {t}
            </Button>
          ))}
        </div>

        {tab === "Overview" && (
          <Panel
            title="Personal & Employment Information"
            action={
              !editing ? (
                <Button icon={Pencil} onClick={startEdit}>
                  Edit Profile
                </Button>
              ) : (
                <Button icon={X} onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              )
            }
          >
            <div className="padded">
              {editing ? (
                <form onSubmit={saveEdit} style={{ display: "grid", gap: 14 }}>
                  <div className="clerk-form-grid">
                    <label>
                      <span>Full Name</span>
                      <input
                        required
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>Employee ID</span>
                      <input
                        value={form.employeeId}
                        onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>Designation</span>
                      <input
                        value={form.designation}
                        onChange={(e) => setForm({ ...form, designation: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>Department</span>
                      <input
                        value={form.department}
                        onChange={(e) => setForm({ ...form, department: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>Contact Number</span>
                      <input
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>Email</span>
                      <input
                        type="email"
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>Monthly Salary (₹)</span>
                      <input
                        type="number"
                        min="0"
                        value={form.salary}
                        onChange={(e) => setForm({ ...form, salary: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>Joining Date</span>
                      <input
                        type="date"
                        value={form.joiningDate}
                        onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>Qualification</span>
                      <input
                        value={form.qualification}
                        onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                      />
                    </label>
                    <label className="span2">
                      <span>Address</span>
                      <input
                        value={form.address}
                        onChange={(e) => setForm({ ...form, address: e.target.value })}
                      />
                    </label>
                  </div>
                  <div className="actions">
                    <Button type="submit" kind="primary" icon={Save} disabled={busy}>
                      {busy ? "Saving..." : "Save Changes"}
                    </Button>
                  </div>
                </form>
              ) : (
                <div style={{ display: "grid", gap: 16 }}>
                  <div className="clerk-stats-grid">
                    <div className="clerk-stat-card">
                      <small style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <Briefcase size={13} /> Employee ID
                      </small>
                      <strong style={{ fontSize: 18 }}>{clerk.employeeId || "—"}</strong>
                      <small>{clerk.department || "Office Administration"}</small>
                    </div>
                    <div className="clerk-stat-card">
                      <small style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <IndianRupee size={13} /> Monthly Salary
                      </small>
                      <strong style={{ fontSize: 18 }}>
                        {moneyFromRecord(clerk.salary ?? clerk.monthlySalary)}
                      </strong>
                      <small>Joined: {clerk.joiningDate ? displayDate(clerk.joiningDate) : "—"}</small>
                    </div>
                    <div className="clerk-stat-card">
                      <small style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <ShieldCheck size={13} /> Portal Account
                      </small>
                      <strong style={{ fontSize: 18 }}>
                        {user?.username || "Not provisioned"}
                      </strong>
                      <small>
                        {user?.googleLinked || user?.recoveryEmailVerified
                          ? "Email Verified"
                          : "Email Not Verified"}
                      </small>
                    </div>
                    <div className="clerk-stat-card">
                      <small style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <UserRound size={13} /> Permissions
                      </small>
                      <strong style={{ fontSize: 18 }}>{permissions.length}</strong>
                      <small>Active module access grants</small>
                    </div>
                  </div>

                  <div className="clerk-two-col">
                    {[
                      ["Full Name", clerk.name || "—"],
                      ["Designation", clerk.designation || "Office Clerk"],
                      ["Department", clerk.department || "—"],
                      ["Contact Number", telPhone || "—"],
                      ["Email", clerk.email || "—"],
                      ["Recovery Email", user?.recoveryEmail || clerk.recoveryEmail || "—"],
                      ["Qualification", clerk.qualification || "—"],
                      ["Gender", clerk.gender || "—"],
                      ["Date of Birth", clerk.dob ? displayDate(clerk.dob) : "—"],
                      ["Address", clerk.address || "—"],
                    ].map(([label, val]) => (
                      <div
                        key={label}
                        style={{
                          borderBottom: "1px solid var(--border)",
                          paddingBottom: 8,
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 10,
                          fontSize: 13.5,
                        }}
                      >
                        <span className="muted">{label}</span>
                        <strong style={{ textAlign: "right" }}>{val}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Panel>
        )}

        {tab === "Permissions" && (
          <Panel title="Granted Module Permissions">
            <div className="padded">
              {permissions.length ? (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {permissions.map((perm) => (
                    <StatusBadge key={perm} tone="blue">
                      {perm}
                    </StatusBadge>
                  ))}
                </div>
              ) : (
                <p className="muted" style={{ fontSize: 13 }}>
                  No custom permissions recorded on this profile. Use Portal Access to manage permissions.
                </p>
              )}
            </div>
          </Panel>
        )}

        {tab === "Salary & Payroll" && (
          <Panel title="Salary & Payroll History">
            <div className="padded" style={{ display: "grid", gap: 10 }}>
              <div className="clerk-stat-card" style={{ maxWidth: 260 }}>
                <small>Base Monthly Salary</small>
                <strong>{moneyFromRecord(clerk.salary ?? clerk.monthlySalary)}</strong>
              </div>
              {salaryRows.length ? (
                <div style={{ display: "grid", gap: 8 }}>
                  {salaryRows.map((row, idx) => (
                    <div
                      key={row.id || idx}
                      style={{
                        border: "1px solid var(--border)",
                        borderRadius: 10,
                        padding: 12,
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 8,
                      }}
                    >
                      <div>
                        <strong>{row.month || displayDate(row.date || row.createdAt)}</strong>
                        <div className="muted" style={{ fontSize: 12 }}>
                          {row.notes || row.description || "Salary record"}
                        </div>
                      </div>
                      <div className="actions">
                        <strong>
                          {row.netPaise != null
                            ? formatINR(row.netPaise)
                            : moneyFromRecord(row.netSalary ?? row.amount ?? row.paidAmount)}
                        </strong>
                        <StatusBadge status={row.status || "Paid"} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted" style={{ fontSize: 13 }}>
                  No payroll entries recorded for this clerk yet.
                </p>
              )}
            </div>
          </Panel>
        )}

        {tab === "Activity" && (
          <Panel title="Recent Administrative Activity">
            <div className="padded">
              {activityRows.length ? (
                <div style={{ display: "grid", gap: 8 }}>
                  {activityRows.map((log, idx) => (
                    <div
                      key={log.id || idx}
                      style={{
                        border: "1px solid var(--border)",
                        borderRadius: 10,
                        padding: 10,
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 8,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <Activity size={14} className="muted" />
                        <div>
                          <strong style={{ fontSize: 13.5 }}>{log.action || log.title}</strong>
                          <div className="muted" style={{ fontSize: 12 }}>
                            {log.detail || log.description || "—"}
                          </div>
                        </div>
                      </div>
                      <small className="muted">
                        {log.at || log.timestamp || log.date
                          ? displayDate(log.at || log.timestamp || log.date)
                          : "—"}
                      </small>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted" style={{ fontSize: 13 }}>
                  No recent activity recorded for this clerk.
                </p>
              )}
            </div>
          </Panel>
        )}
      </div>
    </Modal>
  );
}
