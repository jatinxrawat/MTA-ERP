import { useMemo, useState } from "react";
import { Check, Edit3, Save, X } from "lucide-react";
import {
  Button,
  EmptyState,
  Field,
  FilesList,
  Modal,
  PageHeader,
  Panel,
  SearchBar,
  StatusBadge,
  Tabs,
} from "../../shared/components/ui/index.jsx";
import {
  reviewLeaveApplicationViaClerk,
  submitAttendanceCorrectionViaClerk,
  updateLeaveTypesViaClerk,
} from "../../shared/services/clerkOperationsService.js";
import { DEFAULT_LEAVE_TYPES } from "../../shared/database/defaults.js";
import StaffGeofencePanel from "../../shared/components/StaffGeofencePanel.jsx";
import StaffAttendanceSummaryPanel from "../../shared/components/StaffAttendanceSummaryPanel.jsx";
import { displayDate, today } from "../../shared/utils/dates.js";
import { useToast } from "../../shared/context/ToastContext.jsx";
import { classLabel } from "../hooks/useClerkWorkspace.js";

export function StudentAttendanceViewPage({ workspace }) {
  const { db, can, isPreview } = workspace;
  const { notify } = useToast();
  const [classId, setClassId] = useState(db.classes?.[0]?.id || "");
  const [dateFilter, setDateFilter] = useState("");
  const [search, setSearch] = useState("");
  const [editTarget, setEditTarget] = useState(null);
  const [correctedStatus, setCorrectedStatus] = useState("Present");
  const [reason, setReason] = useState("");

  const registers = useMemo(
    () =>
      (db.attendance || [])
        .filter(
          (a) =>
            (!classId || a.classId === classId) &&
            (!dateFilter || a.date === dateFilter),
        )
        .sort((a, b) => String(b.date).localeCompare(String(a.date))),
    [db.attendance, classId, dateFilter],
  );

  const selectedReg = registers[0] || null;
  const markEntries = useMemo(() => {
    if (!selectedReg) return [];
    const q = search.trim().toLowerCase();
    return Object.entries(selectedReg.marks || {})
      .map(([studentId, status]) => ({
        studentId,
        status,
        student: db.students.find((s) => s.id === studentId),
      }))
      .filter(
        ({ student, studentId, status }) =>
          !q ||
          [student?.name, student?.admission, student?.studentId, studentId, status]
            .join(" ")
            .toLowerCase()
            .includes(q),
      );
  }, [selectedReg, db.students, search]);

  return (
    <>
      <PageHeader
        title="Student Attendance Register"
        subtitle="Inspect daily attendance submitted by class teachers."
      />
      <Panel title="Class Register">
        <div className="padded" style={{ display: "grid", gap: 12 }}>
          <div className="clerk-form-grid">
            <Field label="Class & Section">
              <select value={classId} onChange={(e) => setClassId(e.target.value)}>
                {(db.classes || []).map((c) => (
                  <option key={c.id} value={c.id}>{classLabel(db, c.id)}</option>
                ))}
              </select>
            </Field>
            <Field label="Register Date">
              <select value={dateFilter} onChange={(e) => setDateFilter(e.target.value)}>
                <option value="">Latest recorded date</option>
                {(db.attendance || [])
                  .filter((a) => !classId || a.classId === classId)
                  .map((a) => (
                    <option key={a.id} value={a.date}>{displayDate(a.date)}</option>
                  ))}
              </select>
            </Field>
            <Field label="Search Student">
              <SearchBar
                value={search}
                onChange={setSearch}
                placeholder="Search student name, admission no. or status"
              />
            </Field>
          </div>

          {selectedReg ? (
            <>
              <div className="muted" style={{ fontSize: 13 }}>
                Showing register for <strong>{classLabel(db, selectedReg.classId)}</strong>{" "}
                on <strong>{displayDate(selectedReg.date)}</strong> ({markEntries.length} student(s))
              </div>
              {markEntries.map(({ studentId, status, student }) => (
                <div
                  key={studentId}
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    padding: 10,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <div>
                    <strong>{student?.name || studentId}</strong> ({student?.admission || "—"})
                  </div>
                  <div className="actions">
                    <StatusBadge status={status} />
                    {can("attendance.correct") && !isPreview && (
                      <Button
                        icon={Edit3}
                        onClick={() => {
                          setEditTarget({ attendanceId: selectedReg.id, studentId, student });
                          setCorrectedStatus(status);
                          setReason("");
                        }}
                      >
                        Correct
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </>
          ) : (
            <EmptyState title="No attendance registers found" body="Choose another class or date." />
          )}
        </div>
      </Panel>

      {editTarget && (
        <Modal
          title={`Correct Attendance · ${editTarget.student?.name || ""}`}
          onClose={() => setEditTarget(null)}
        >
          <form
            style={{ display: "grid", gap: 10 }}
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await submitAttendanceCorrectionViaClerk(
                  editTarget.attendanceId,
                  editTarget.studentId,
                  correctedStatus,
                  reason,
                );
                notify("Attendance updated & logged");
                setEditTarget(null);
              } catch (err) {
                notify(err.message, true);
              }
            }}
          >
            <Field label="Corrected Status">
              <select
                value={correctedStatus}
                onChange={(e) => setCorrectedStatus(e.target.value)}
              >
                <option value="Present">Present</option>
                <option value="Absent">Absent</option>
                <option value="Late">Late</option>
              </select>
            </Field>
            <Field label="Reason for Correction *">
              <input
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Medical note verified at office"
              />
            </Field>
            <Button type="submit" kind="primary">Save Correction</Button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function StaffAttendanceViewPage({ workspace }) {
  const { db } = workspace;
  const [date, setDate] = useState(today());

  const records = useMemo(
    () => (db.staffAttendance || []).filter((a) => !date || a.date === date),
    [db.staffAttendance, date],
  );

  return (
    <>
      <PageHeader
        title="Staff Attendance Overview"
        subtitle="Inspect daily teacher and clerk office attendance records and configure GPS radius."
      />
      <div style={{ display: "grid", gap: 16, marginBottom: 16 }}>
        <StaffGeofencePanel db={db} roleLabel="Office Clerk" />
        <StaffAttendanceSummaryPanel db={db} />
      </div>
      <Panel title="Daily Staff Log">
        <div className="padded" style={{ display: "grid", gap: 12 }}>
          <Field label="Filter Date">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          {records.map((rec) => {
            const staff =
              db.teachers.find((t) => t.id === rec.teacherId) ||
              db.clerks.find((c) => c.id === rec.clerkId);
            return (
              <div
                key={rec.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  padding: 10,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div>
                  <strong>{staff?.name || rec.teacherId || rec.clerkId}</strong>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {displayDate(rec.date)} · In: {rec.checkInTime || "—"} · Out:{" "}
                    {rec.checkOutTime || "—"}
                  </div>
                </div>
                <StatusBadge status={rec.status} />
              </div>
            );
          })}
          {!records.length && (
            <EmptyState
              title="No staff attendance entries for this date"
              body="Select another working day."
            />
          )}
        </div>
      </Panel>
    </>
  );
}

const PENDING_LEAVE_STATUSES = [
  "Submitted",
  "Under Review",
  "Cancellation Requested",
];

export function ClerkLeaveApplicationsPage({ workspace }) {
  const { db, isPreview } = workspace;
  const { notify } = useToast();
  const [filter, setFilter] = useState("pending");
  const [search, setSearch] = useState("");
  const [reviewTarget, setReviewTarget] = useState(null);
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState(false);

  const resolvedLeaveTypes = useMemo(
    () =>
      (db.leaveTypes || []).length
        ? db.leaveTypes
        : DEFAULT_LEAVE_TYPES.map((t) => ({ ...t })),
    [db.leaveTypes],
  );
  const [policyDraft, setPolicyDraft] = useState(null);
  const [policySaving, setPolicySaving] = useState(false);
  const activePolicyRows = policyDraft || resolvedLeaveTypes;

  function updatePolicyRow(id, patch) {
    setPolicyDraft((prev) =>
      (prev || resolvedLeaveTypes.map((lt) => ({ ...lt }))).map((lt) =>
        lt.id === id ? { ...lt, ...patch } : lt,
      ),
    );
  }

  async function saveLeavePolicy() {
    if (policySaving || isPreview) return;
    setPolicySaving(true);
    try {
      await updateLeaveTypesViaClerk(activePolicyRows);
      setPolicyDraft(null);
      notify(
        "Leave policy updated. All teachers will see the new annual allowances.",
        "success",
      );
    } catch (error) {
      notify(error.message || "Could not save leave policy.", "error");
    } finally {
      setPolicySaving(false);
    }
  }

  const allApps = useMemo(
    () =>
      (db.leaveApplications || [])
        .filter((a) => a.status !== "Draft")
        .sort((a, b) =>
          String(b.submittedAt || b.lastUpdatedAt || b.startDate || "").localeCompare(
            String(a.submittedAt || a.lastUpdatedAt || a.startDate || ""),
          ),
        ),
    [db.leaveApplications],
  );

  const counts = useMemo(
    () => ({
      pending: allApps.filter((a) => PENDING_LEAVE_STATUSES.includes(a.status)).length,
      approved: allApps.filter((a) => a.status === "Approved").length,
      rejected: allApps.filter((a) => a.status === "Rejected").length,
      all: allApps.length,
    }),
    [allApps],
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allApps.filter((a) => {
      if (filter === "pending" && !PENDING_LEAVE_STATUSES.includes(a.status)) return false;
      if (filter === "approved" && a.status !== "Approved") return false;
      if (filter === "rejected" && a.status !== "Rejected") return false;
      if (!q) return true;
      const teacher = (db.teachers || []).find((t) => t.id === a.teacherId);
      const leaveType = (db.leaveTypes || []).find((lt) => lt.id === a.leaveTypeId);
      return [
        teacher?.name,
        teacher?.employeeId,
        leaveType?.name,
        a.reason,
        a.specialLeaveReason,
        a.status,
        a.startDate,
        a.endDate,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [allApps, filter, search, db.teachers, db.leaveTypes]);

  async function submitReview() {
    if (!reviewTarget || busy) return;
    setBusy(true);
    try {
      const updated = await reviewLeaveApplicationViaClerk({
        applicationId: reviewTarget.app.id,
        decision: reviewTarget.decision,
        remarks,
      });
      notify(`Leave application marked as ${updated.status}.`, "success");
      setReviewTarget(null);
      setRemarks("");
    } catch (error) {
      notify(error.message || "Could not update leave application.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Leave Management"
        subtitle="Review, approve, or reject teacher leave applications with full audit tracking."
      />

      <section className="clerk-stats-grid" aria-label="Leave summary">
        <div className="clerk-stat-card">
          <span className="muted" style={{ fontSize: 12 }}>Pending Review</span>
          <strong style={{ color: "#d97706" }}>{counts.pending}</strong>
          <small>Awaiting clerk or admin decision</small>
        </div>
        <div className="clerk-stat-card">
          <span className="muted" style={{ fontSize: 12 }}>Approved</span>
          <strong style={{ color: "#15803d" }}>{counts.approved}</strong>
          <small>Approved teacher leave requests</small>
        </div>
        <div className="clerk-stat-card">
          <span className="muted" style={{ fontSize: 12 }}>Rejected</span>
          <strong style={{ color: "#dc2626" }}>{counts.rejected}</strong>
          <small>Declined leave applications</small>
        </div>
        <div className="clerk-stat-card">
          <span className="muted" style={{ fontSize: 12 }}>Total Submitted</span>
          <strong>{counts.all}</strong>
          <small>All non-draft teacher applications</small>
        </div>
      </section>

      <div className="actions between" style={{ flexWrap: "wrap", gap: 10 }}>
        <Tabs
          items={[
            ["pending", `Pending (${counts.pending})`],
            ["approved", `Approved (${counts.approved})`],
            ["rejected", `Rejected (${counts.rejected})`],
            ["all", `All (${counts.all})`],
            ["policy", "Leave Policy"],
          ]}
          value={filter}
          onChange={setFilter}
        />
        {filter !== "policy" && (
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search teacher, type, reason, date..."
          style={{
            maxWidth: 280,
            width: "100%",
            padding: "8px 12px",
            borderRadius: 8,
            border: "1px solid var(--border)",
            background: "var(--card)",
            color: "var(--text)",
            fontSize: 13,
          }}
        />
        )}
      </div>

      {filter === "policy" ? (
        <Panel title="Annual Leave Type Allowances (Per Academic Session)">
          <div className="padded" style={{ display: "grid", gap: 14 }}>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Set how many days of each leave type are available to all teachers
              in an academic session. Changes sync live to every teacher&apos;s
              portal. Individual teachers&apos; monthly paid leave allowance set
              during onboarding is managed separately and is not affected.
            </p>
            <div style={{ display: "grid", gap: 12 }}>
              {activePolicyRows.map((lt) => (
                <div
                  key={lt.id}
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    padding: 14,
                    display: "grid",
                    gap: 10,
                    background: "var(--card)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 10,
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: 14.5 }}>{lt.name}</strong>
                      {lt.code && (
                        <span className="muted" style={{ fontSize: 12, marginLeft: 8 }}>
                          ({lt.code})
                        </span>
                      )}
                    </div>
                    <StatusBadge
                      status={lt.balanceTracked ? "Balance tracked" : "Unpaid / Untracked"}
                    />
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                      gap: 10,
                    }}
                  >
                    <Field label="Days per academic session">
                      <input
                        type="number"
                        min={0}
                        max={365}
                        step={0.5}
                        value={lt.annualEntitlement ?? 0}
                        disabled={isPreview || policySaving}
                        onChange={(e) =>
                          updatePolicyRow(lt.id, {
                            annualEntitlement:
                              e.target.value === "" ? "" : Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                    <Field label="Policy note">
                      <input
                        type="text"
                        value={lt.policyNote || ""}
                        disabled={isPreview || policySaving}
                        onChange={(e) =>
                          updatePolicyRow(lt.id, { policyNote: e.target.value })
                        }
                        placeholder="Short guidance shown to teachers"
                      />
                    </Field>
                  </div>
                </div>
              ))}
            </div>
            {!isPreview && (
              <div className="actions" style={{ justifyContent: "flex-end" }}>
                {policyDraft && (
                  <Button
                    disabled={policySaving}
                    onClick={() => setPolicyDraft(null)}
                  >
                    Reset changes
                  </Button>
                )}
                <Button
                  kind="primary"
                  icon={Save}
                  disabled={policySaving}
                  onClick={saveLeavePolicy}
                >
                  {policySaving ? "Saving…" : "Save leave policy"}
                </Button>
              </div>
            )}
          </div>
        </Panel>
      ) : (
      <Panel title="Leave Requests">
        <div className="padded" style={{ display: "grid", gap: 12 }}>
          {visible.map((app) => {
            const teacher = (db.teachers || []).find((t) => t.id === app.teacherId);
            const leaveType = resolvedLeaveTypes.find(
              (lt) => lt.id === app.leaveTypeId,
            );
            const isPending = PENDING_LEAVE_STATUSES.includes(app.status);
            const days =
              app.days ?? app.requestedDays ?? (app.halfDay ? 0.5 : "—");
            return (
              <div
                key={app.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: 14,
                  display: "grid",
                  gap: 8,
                  background: "var(--card)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <strong style={{ fontSize: 15 }}>
                      {teacher?.name || app.teacherId || "Teacher"}
                    </strong>
                    {app.isSpecialLeave && (
                      <div style={{ marginTop: 4 }}>
                        <StatusBadge
                          status={`Special Leave${app.specialLeaveReason ? ` · ${app.specialLeaveReason}` : ""}`}
                        />
                      </div>
                    )}
                    <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                      {leaveType?.name || "Leave"} · {displayDate(app.startDate)}
                      {app.endDate && app.endDate !== app.startDate
                        ? ` – ${displayDate(app.endDate)}`
                        : ""}
                      {" · "}
                      {days} {Number(days) === 1 ? "day" : "days"}
                      {app.halfDay ? ` (${app.halfDaySlot || "Half day"})` : ""}
                      {app.attachments?.length
                        ? ` · ${app.attachments.length} attachment(s)`
                        : ""}
                    </div>
                  </div>
                  <StatusBadge status={app.status} />
                </div>

                {app.reason && (
                  <p style={{ margin: 0, fontSize: 13.5 }}>{app.reason}</p>
                )}

                {app.attachments?.length > 0 && (
                  <FilesList files={app.attachments} />
                )}

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div className="muted" style={{ fontSize: 12 }}>
                    {app.contactDuringLeave
                      ? `Contact: ${app.contactDuringLeave}`
                      : "No contact provided"}
                    {app.reviewedBy ? ` · Reviewed by ${app.reviewedBy}` : ""}
                    {app.reviewRemarks ? ` · "${app.reviewRemarks}"` : ""}
                  </div>
                  {isPending && !isPreview && (
                    <div className="actions">
                      <Button
                        icon={Check}
                        kind="primary"
                        onClick={() => {
                          setReviewTarget({ app, decision: "approve", teacher });
                          setRemarks("");
                        }}
                      >
                        {app.status === "Cancellation Requested"
                          ? "Approve cancellation"
                          : "Approve"}
                      </Button>
                      <Button
                        icon={X}
                        onClick={() => {
                          setReviewTarget({ app, decision: "reject", teacher });
                          setRemarks("");
                        }}
                      >
                        {app.status === "Cancellation Requested"
                          ? "Reject cancellation"
                          : "Reject"}
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {!visible.length && (
            <EmptyState
              title="No leave applications here"
              body={
                filter === "pending"
                  ? "All submitted teacher leave requests have been reviewed."
                  : "Switch tabs to inspect other leave requests."
              }
            />
          )}
        </div>
      </Panel>
      )}

      {reviewTarget && (
        <Modal
          title={
            reviewTarget.decision === "approve"
              ? "Approve leave request"
              : "Reject leave request"
          }
          onClose={() => {
            if (!busy) setReviewTarget(null);
          }}
        >
          <div style={{ display: "grid", gap: 12 }}>
            <p style={{ margin: 0, fontSize: 14 }}>
              <strong>{reviewTarget.teacher?.name || "Teacher"}</strong> ·{" "}
              {displayDate(reviewTarget.app.startDate)}
              {reviewTarget.app.endDate &&
              reviewTarget.app.endDate !== reviewTarget.app.startDate
                ? ` – ${displayDate(reviewTarget.app.endDate)}`
                : ""}
            </p>
            <Field label="Remarks (optional)">
              <textarea
                rows={3}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Add a note for the teacher or administration…"
              />
            </Field>
            <div className="actions" style={{ justifyContent: "flex-end" }}>
              <Button disabled={busy} onClick={() => setReviewTarget(null)}>
                Cancel
              </Button>
              <Button
                kind="primary"
                disabled={busy}
                onClick={submitReview}
              >
                {busy
                  ? "Saving…"
                  : reviewTarget.decision === "approve"
                    ? "Confirm approval"
                    : "Confirm rejection"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
