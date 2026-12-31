import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ExternalLink,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Save,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  Button,
  Modal,
  Panel,
  StatusBadge,
  StudentAvatar,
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
    const raw = clerk?.permissions || user?.permissions || [];
    if (Array.isArray(raw)) return raw;
    if (typeof raw === "object" && raw !== null) {
      return Object.entries(raw)
        .filter(([, v]) => Boolean(v))
        .map(([k]) => k);
    }
    return [];
  }, [clerk?.permissions, user?.permissions]);

  const groupedPermissions = useMemo(() => {
    const map = new Map();
    for (const perm of permissions) {
      const [group = "General"] = String(perm).split(".");
      const key = group.charAt(0).toUpperCase() + group.slice(1);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(perm);
    }
    return [...map.entries()];
  }, [permissions]);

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

  const waPhone = normalizeWaPhone(clerk.phone || clerk.contact);
  const telPhone = String(clerk.phone || clerk.contact || "").trim();
  const monthlySalary = moneyFromRecord(clerk.salary ?? clerk.monthlySalary);
  const isVerified = Boolean(user?.googleLinked || user?.recoveryEmailVerified);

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
    <Modal
      title={`Clerk Profile · ${clerk.name || "Office Clerk"}`}
      variant="wide"
      allowFullScreen
      onClose={onClose}
    >
      <div className="student-360" style={{ display: "grid", gap: 16 }}>
        {/* Hero Header — matches Teacher & Student Profile */}
        <div className="student-360-hero">
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div className="student-360-avatar">
              <StudentAvatar
                name={clerk.name || "Clerk"}
                index={2}
                photo={clerk.photo}
              />
            </div>
            <div style={{ display: "grid", gap: 4 }}>
              <strong style={{ fontSize: 22 }}>
                {clerk.name || "Office Clerk"}
              </strong>
              <small className="muted" style={{ fontSize: 13.5 }}>
                {clerk.designation || "Office Clerk"} · ID:{" "}
                <strong>{clerk.employeeId || "—"}</strong> ·{" "}
                {clerk.department || "Administration"}
              </small>
              <div
                style={{
                  display: "flex",
                  gap: 6,
                  marginTop: 4,
                  flexWrap: "wrap",
                  alignItems: "center",
                }}
              >
                <StatusBadge status={clerk.status || "Active"} />
                <StatusBadge status={user?.status || "No account"} />
                {isVerified && (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 12,
                      fontWeight: 600,
                      padding: "2px 8px",
                      borderRadius: 99,
                      background: "#dcfce7",
                      color: "#166534",
                      border: "1px solid #86efac",
                    }}
                  >
                    <ShieldCheck size={12} /> Email Verified
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="actions" style={{ gap: 8, flexWrap: "wrap" }}>
            {telPhone && (
              <a className="btn" href={`tel:${telPhone}`}>
                <Phone size={15} /> Call
              </a>
            )}
            {waPhone && (
              <a
                className="btn"
                href={`https://wa.me/${waPhone}`}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle size={15} /> WhatsApp
              </a>
            )}
            {clerk.email && (
              <a className="btn" href={`mailto:${clerk.email}`}>
                <Mail size={15} /> Email
              </a>
            )}
            <Link
              className="btn primary"
              to="/admin/portal-access"
              onClick={onClose}
            >
              <ExternalLink size={15} /> Portal Access
            </Link>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="student-360-stats">
          <div className="student-360-stat">
            <small>Employee ID</small>
            <strong style={{ color: "#2563eb" }}>
              {clerk.employeeId || "—"}
            </strong>
            <small>{clerk.department || "Office Administration"}</small>
          </div>
          <div className="student-360-stat">
            <small>Monthly Salary</small>
            <strong style={{ color: "#2563eb" }}>{monthlySalary}</strong>
            <small>{salaryRows.length} payslip(s)</small>
          </div>
          <div className="student-360-stat">
            <small>Portal Login ID</small>
            <strong style={{ color: "#15803d", fontSize: 18 }}>
              {user?.username || "Not created"}
            </strong>
            <small>{isVerified ? "Google verified" : "Pending verification"}</small>
          </div>
          <div className="student-360-stat">
            <small>Permissions</small>
            <strong style={{ color: "#2563eb" }}>{permissions.length}</strong>
            <small>{activityRows.length} recent action(s)</small>
          </div>
        </div>

        {/* Tabs */}
        <div className="student-360-tabs" role="tablist">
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
            title="Personal & Employment Details"
            action={
              !editing ? (
                <Button icon={Pencil} onClick={startEdit}>
                  Edit Details
                </Button>
              ) : (
                <Button icon={X} onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              )
            }
          >
            {editing ? (
              <form
                onSubmit={saveEdit}
                className="padded"
                style={{ display: "grid", gap: 14 }}
              >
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
                      onChange={(e) =>
                        setForm({ ...form, employeeId: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    <span>Designation</span>
                    <input
                      value={form.designation}
                      onChange={(e) =>
                        setForm({ ...form, designation: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    <span>Department</span>
                    <input
                      value={form.department}
                      onChange={(e) =>
                        setForm({ ...form, department: e.target.value })
                      }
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
                      onChange={(e) =>
                        setForm({ ...form, joiningDate: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    <span>Qualification</span>
                    <input
                      value={form.qualification}
                      onChange={(e) =>
                        setForm({ ...form, qualification: e.target.value })
                      }
                    />
                  </label>
                  <label className="span2">
                    <span>Address</span>
                    <input
                      value={form.address}
                      onChange={(e) =>
                        setForm({ ...form, address: e.target.value })
                      }
                    />
                  </label>
                </div>
                <div className="actions">
                  <Button
                    type="submit"
                    kind="primary"
                    icon={Save}
                    disabled={busy}
                  >
                    {busy ? "Saving..." : "Save Changes"}
                  </Button>
                </div>
              </form>
            ) : (
              <dl className="admin-details padded">
                <div>
                  <dt>Full Name</dt>
                  <dd>{clerk.name || "—"}</dd>
                </div>
                <div>
                  <dt>Designation</dt>
                  <dd>{clerk.designation || "Office Clerk"}</dd>
                </div>
                <div>
                  <dt>Department</dt>
                  <dd>{clerk.department || "—"}</dd>
                </div>
                <div>
                  <dt>Employee ID</dt>
                  <dd>{clerk.employeeId || "—"}</dd>
                </div>
                <div>
                  <dt>Contact Number</dt>
                  <dd>{telPhone || "—"}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd>{clerk.email || "—"}</dd>
                </div>
                <div>
                  <dt>Recovery Email</dt>
                  <dd>{user?.recoveryEmail || clerk.recoveryEmail || "—"}</dd>
                </div>
                <div>
                  <dt>Joining Date</dt>
                  <dd>
                    {clerk.joiningDate ? displayDate(clerk.joiningDate) : "—"}
                  </dd>
                </div>
                <div>
                  <dt>Qualification</dt>
                  <dd>{clerk.qualification || "—"}</dd>
                </div>
                <div>
                  <dt>Gender</dt>
                  <dd>{clerk.gender || "—"}</dd>
                </div>
                <div>
                  <dt>Date of Birth</dt>
                  <dd>{clerk.dob ? displayDate(clerk.dob) : "—"}</dd>
                </div>
                <div>
                  <dt>Address</dt>
                  <dd>{clerk.address || "—"}</dd>
                </div>
              </dl>
            )}
          </Panel>
        )}

        {tab === "Permissions" && (
          <Panel
            title="Granted Module Permissions"
            action={
              <Link className="btn" to="/admin/portal-access" onClick={onClose}>
                Manage Permissions
              </Link>
            }
          >
            <div className="padded" style={{ display: "grid", gap: 12 }}>
              {groupedPermissions.length ? (
                groupedPermissions.map(([group, perms]) => (
                  <div
                    key={group}
                    style={{
                      border: "1px solid var(--border)",
                      borderRadius: 10,
                      padding: 12,
                      display: "grid",
                      gap: 8,
                    }}
                  >
                    <strong style={{ fontSize: 13 }}>{group}</strong>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {perms.map((perm) => (
                        <StatusBadge key={perm} tone="blue">
                          {perm}
                        </StatusBadge>
                      ))}
                    </div>
                  </div>
                ))
              ) : (
                <p className="muted" style={{ margin: 0 }}>
                  No custom permissions assigned yet. Use Portal Access to grant
                  permissions.
                </p>
              )}
            </div>
          </Panel>
        )}

        {tab === "Salary & Payroll" && (
          <Panel title="Salary & Payroll History">
            <div className="padded" style={{ display: "grid", gap: 14 }}>
              <dl className="admin-details">
                <div>
                  <dt>Base Monthly Salary</dt>
                  <dd>{monthlySalary}</dd>
                </div>
                <div>
                  <dt>Joining Date</dt>
                  <dd>
                    {clerk.joiningDate ? displayDate(clerk.joiningDate) : "—"}
                  </dd>
                </div>
              </dl>
              {salaryRows.length ? (
                <div className="table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Month / Date</th>
                        <th>Description</th>
                        <th>Amount</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {salaryRows.map((row, idx) => (
                        <tr key={row.id || idx}>
                          <td>
                            {row.month ||
                              displayDate(row.date || row.createdAt)}
                          </td>
                          <td>
                            {row.notes || row.description || "Salary record"}
                          </td>
                          <td>
                            <strong>
                              {row.netPaise != null
                                ? formatINR(row.netPaise)
                                : moneyFromRecord(
                                    row.netSalary ??
                                      row.amount ??
                                      row.paidAmount,
                                  )}
                            </strong>
                          </td>
                          <td>
                            <StatusBadge status={row.status || "Paid"} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted" style={{ margin: 0 }}>
                  No payroll records generated yet.
                </p>
              )}
            </div>
          </Panel>
        )}

        {tab === "Activity" && (
          <Panel title="Recent Administrative Activity">
            <div className="padded">
              {activityRows.length ? (
                <div className="table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Action</th>
                        <th>Details</th>
                        <th>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activityRows.map((log, idx) => (
                        <tr key={log.id || idx}>
                          <td>
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                              }}
                            >
                              <Activity size={14} className="muted" />
                              <strong>{log.action || log.title}</strong>
                            </span>
                          </td>
                          <td>{log.detail || log.description || "—"}</td>
                          <td>
                            {log.at || log.timestamp || log.date
                              ? displayDate(log.at || log.timestamp || log.date)
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted" style={{ margin: 0 }}>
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
