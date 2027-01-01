import {frozenPayroll} from "../../shared/services/teacherPayroll.js";
import { Results } from "./AcademicViews.jsx";
import { useEffect, useState } from "react";
import { readEnv } from "../../shared/utils/env.js";
import { callBackend, getFirebaseAuth, isFirebaseConfigured } from "../../config/firebase/index.js";
import { recordIdCardGeneration } from "../../shared/services/clerkOperationsService.js";
import { Link } from "react-router-dom";
import {
  Button,
  Modal,
  Field,
  StatusBadge,
} from "../../shared/components/ui/index.jsx";
import { PasswordInput } from "../../shared/components/PasswordInput.jsx";
import { useToast } from "../../shared/context/ToastContext.jsx";
import {
  saveRecord,
  archiveRecord,
  deleteStudent,
  deleteClerk,
  deleteTeacher,
  deleteClass,
  manageAccount,
  review,
  correctAttendance,
  approvals,
  approvalTypes,
  recordExport,
  assignMany,
  updateAccount,
  provisionAccount,
  publishResults,
  correctMark,
} from "../../shared/services/adminService.js";
import { resetStudentPassword } from "../../shared/services/studentAccountService.js";
import {
  CLERK_PERMISSION_LABELS,
  DEFAULT_CLERK_PERMISSIONS,
} from "../../shared/constants/permissions.js";
import {
  recordLabel,
  collections,
  createLabels,
  roleFor,
  classLabel,
  permissionOptions,
  teachingPermissions,
} from "../catalog.js";
import { formatValue } from "./Forms.jsx";
import { StudentPhotoManager } from "../../shared/components/StudentPhotoManager.jsx";
import { StudentAccountManagementPanel } from "../../shared/components/StudentAccountManagementPanel.jsx";
import { downloadPdfDocument } from "../../shared/utils/exportUtils.js";
import { audit, transaction, uid } from "../../shared/database/database.js";
import { requireAdmin } from "../../shared/services/authService.js";

const friendly = (s) =>
  s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (v) => v.toUpperCase());
const hidden = new Set([
  "id",
  "photo",
  "photoId",
  "photoProvider",
  "photoUpdatedAt",
  "photoUpdatedBy",
  "requireMobile",
  "verifier",
  "salt",
  "readBy",
  "revision",
  "academicSessionId",
  "isSimulated",
  "recoveryEmailVerified",
]);
export function Details({ db, row, extraHidden = [] }) {
  const skip = new Set(extraHidden);
  return (
    <dl className="admin-details">
      {Object.entries(row)
        .filter(([k, v]) => !hidden.has(k) && !skip.has(k) && v !== "" && v != null)
        .map(([k, v]) => (
          <div key={k}>
            <dt>{friendly(k)}</dt>
            <dd>{formatValue(db, k, v)}</dd>
          </div>
        ))}
    </dl>
  );
}
const teacherTabs = {
  Overview: null,
  "Personal information": "profile",
  "Assigned classes": "teacherAssignments",
  "Assigned subjects": "subjects",
  Timetable: "timetables",
  Attendance: "staffAttendance",
  "Syllabus progress": "syllabusTopics",
  Homework: "homework",
  Examinations: "examinations",
  "Lesson plans": "lessonPlans",
  "Assigned tasks": "tasks",
  "Leave history": "leaveApplications",
  "Salary records": "payrollRecords",
  "Professional reviews": "teacherReviews",
  "Account settings": "users",
  "Activity history": "auditLogs",
};
const studentTabs = {
  Overview: null,
  "Enrolment history": "studentEnrollments",
  Attendance: "attendance",
  Homework: "homeworkSubmissions",
  "Exam results": "studentMarks",
  "Account settings": "users",
  "Activity history": "auditLogs",
};
function useStudentAccount(db, row, clerkStudent) {
  const local = clerkStudent && db.users.find((u) => u.profileId === row.id && u.role === "student");
  const remote = clerkStudent && !local && isFirebaseConfigured() && db.actor?.role === "clerk";
  const [summary, setSummary] = useState(null);
  const [revision, refresh] = useState(0);
  const profileId = row.id;
  useEffect(() => {
    if (!remote) return;
    const controller = new AbortController();
    async function load() {
      if (readEnv("VITE_FIREBASE_USE_FUNCTIONS") === "true") {
        const { account } = await callBackend("clerkStudentAccountSummary", { profileId });
        if (!controller.signal.aborted) setSummary({ profileId, account });
        return;
      }
      const token = await getFirebaseAuth().currentUser.getIdToken();
      const response = await fetch("/api/student-account-summary", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ profileId }),
        signal: controller.signal,
      });
      if (!response.ok) throw Error("Account lookup failed.");
      const { account } = await response.json();
      if (!controller.signal.aborted) setSummary({ profileId, account });
    }
    load().catch(() => {
      if (!controller.signal.aborted) setSummary({ profileId, failed: true });
    });
    return () => controller.abort();
  }, [remote, profileId, revision, row.accountStatus, row.authUid]);
  const current = summary?.profileId === profileId ? summary : null;
  const fallback =
    current?.failed && (row.authUid || row.studentId)
      ? {
          linked: Boolean(row.authUid),
          summaryOnly: true,
          partial: true,
          status: row.status === "Archived" ? "Disabled" : "Active",
          accountStatus: row.accountStatus || (row.authUid ? "Active" : "Account Not Created"),
          loginId: row.loginId || row.studentId || "",
          studentId: row.studentId || "",
        }
      : undefined;
  return {
    account: remote ? current?.account ?? fallback : local,
    loading: remote && !current,
    failed: remote && current?.failed && !fallback,
    reload: () => refresh((v) => v + 1),
  };
}

export function RecordDetail({ db, page, row, onClose, onEdit, onAction }) {
  const clerkStudent = page === "students" && Array.isArray(db.clerkPermissions);
  const clerkPreview = clerkStudent && db.actor?.mode === "Preview";
  const allowed = (permission) =>
    !clerkStudent ||
    (!clerkPreview && (permission === "students.edit" || permission === "students.resetPassword" || permission === "students.manageAccounts" || permission === "students.create" || db.clerkPermissions.includes(permission)));
  const summary = useStudentAccount(db, row, clerkStudent);
  const key = row.source || collections[page],
    person = roleFor[page],
    account = clerkStudent ? summary.account : db.users.find((u) => u.profileId === row.id),
    [tab, setTab] = useState("Overview"),
    [ctClassId, setCtClassId] = useState(""),
    [ctBusy, setCtBusy] = useState(false),
    { notify: notifyCt } = useToast(),
    tabs =
      page === "teachers"
        ? teacherTabs
        : page === "students"
          ? studentTabs
          : null;
  const pending =
    approvalTypes[key] &&
    approvals(db).some((r) => r.id === row.id && r.source === key);
  const sub = tabs?.[tab];
  let linked = [];
  if (sub === "subjects")
    linked = db.subjects.filter((s) =>
      db.teacherAssignments.some(
        (a) => a.teacherId === row.id && a.subjectId === s.id,
      ),
    );
  else if (sub === "auditLogs")
    linked = db.auditLogs.filter(
      (a) =>
        a.entityId === row.id ||
        a.actingTeacherId === row.id ||
        a.updated?.teacherId === row.id ||
        a.updated?.studentId === row.id,
    );
  else if (sub === "attendance" && person === "student")
    linked = db.attendance
      .filter((r) => r.marks[row.id])
      .map((r) => ({ ...r, marks: { [row.id]: r.marks[row.id] } }));
  else if (sub && sub !== "profile")
    linked = db[sub].filter((r) =>
      [r.teacherId, r.studentId, r.profileId].includes(row.id),
    );
  const { notify: payrollNotice } = useToast();
  const frozen = key === "payrollRecords" && frozenPayroll(row);
  const canEdit = !frozen && createLabels[page] && row.status !== "Archived";
  return (
    <Modal
      title={recordLabel(db, key, row)}
      onClose={onClose}
      variant="admin-detail"
    >
      <div className="actions">
        {row.status && <StatusBadge>{row.status}</StatusBadge>}
        {frozen && row.status !== "Published" && (
          <Button
            onClick={async () => {
              try {
                await saveRecord(
                  key,
                  { status: "Published" },
                  row.id,
                  "Publish approved payslip",
                );
                onClose();
                payrollNotice("Payslip published");
              } catch (error) {
                payrollNotice(error.message, "error");
              }
            }}
          >
            Publish frozen payslip
          </Button>
        )}
        {canEdit && <Button disabled={!allowed("students.edit")} title={allowed("students.edit") ? undefined : "Requires student editing permission"} onClick={onEdit}>Edit record</Button>}
        {page === "teachers" && (
          <Link className="btn" to={"/admin/portal-access?teacher=" + row.id}>
            Open Teacher Portal
          </Link>
        )}
        {page === "teachers" && (
          <div
            style={{
              width: "100%",
              marginTop: 8,
              padding: "12px 14px",
              borderRadius: 10,
              border: "1px solid var(--border)",
              background: "var(--soft)",
              display: "grid",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
              <strong style={{ fontSize: 13 }}>Class Teacher Assignment</strong>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {(db.teacherAssignments || [])
                  .filter(
                    (a) =>
                      a.teacherId === row.id &&
                      a.classTeacher &&
                      a.status !== "Archived",
                  )
                  .map((a) => (
                    <span
                      key={a.id}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        fontSize: 12,
                        fontWeight: 600,
                        padding: "3px 9px",
                        borderRadius: 99,
                        background: "#fef3c7",
                        color: "#92400e",
                        border: "1px solid #fcd34d",
                      }}
                    >
                      {classLabel(db, a.classId)}
                      <button
                        type="button"
                        disabled={ctBusy}
                        title="Remove Class Teacher"
                        style={{
                          border: 0,
                          background: "transparent",
                          color: "#b91c1c",
                          fontWeight: 700,
                          cursor: "pointer",
                          padding: 0,
                          lineHeight: 1,
                        }}
                        onClick={async () => {
                          setCtBusy(true);
                          try {
                            await transaction((draftDb) => {
                              const actor = requireAdmin(draftDb);
                              for (const rec of draftDb.teacherAssignments || []) {
                                if (
                                  rec.teacherId === row.id &&
                                  rec.classId === a.classId &&
                                  rec.classTeacher
                                ) {
                                  rec.classTeacher = false;
                                  rec.assignmentType = "Subject Teacher";
                                  rec.updatedAt = new Date().toISOString();
                                }
                              }
                              audit(
                                draftDb,
                                actor,
                                "Removed Class Teacher",
                                "teacherAssignments",
                                a.id,
                                a,
                                { ...a, classTeacher: false },
                                `Removed ${row.name} as Class Teacher of ${classLabel(draftDb, a.classId)}`,
                              );
                            });
                            notifyCt("Removed as Class Teacher");
                          } catch (err) {
                            notifyCt(err.message || "Could not remove Class Teacher", true);
                          } finally {
                            setCtBusy(false);
                          }
                        }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                {!(db.teacherAssignments || []).some(
                  (a) =>
                    a.teacherId === row.id &&
                    a.classTeacher &&
                    a.status !== "Archived",
                ) && (
                  <small className="muted">Not assigned as Class Teacher</small>
                )}
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <select
                value={ctClassId}
                onChange={(e) => setCtClassId(e.target.value)}
                style={{ minHeight: 36, padding: "5px 10px", fontSize: 13, flex: 1, minWidth: 180 }}
              >
                <option value="">Select class to make Class Teacher...</option>
                {(db.classes || [])
                  .filter((c) => c.status !== "Archived")
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {classLabel(db, c.id)}
                    </option>
                  ))}
              </select>
              <Button
                kind="primary"
                disabled={!ctClassId || ctBusy}
                onClick={async () => {
                  if (!ctClassId) return;
                  setCtBusy(true);
                  try {
                    await transaction((draftDb) => {
                      const actor = requireAdmin(draftDb);
                      const now = new Date().toISOString();
                      const list = (draftDb.teacherAssignments ||= []);
                      // Clear previous class teacher for this class
                      for (const rec of list) {
                        if (
                          rec.classId === ctClassId &&
                          rec.classTeacher &&
                          rec.teacherId !== row.id
                        ) {
                          rec.classTeacher = false;
                          rec.assignmentType = "Subject Teacher";
                          rec.updatedAt = now;
                        }
                      }
                      const existing = list.find(
                        (a) =>
                          a.teacherId === row.id &&
                          a.classId === ctClassId &&
                          a.status !== "Archived",
                      );
                      if (existing) {
                        existing.classTeacher = true;
                        existing.assignmentType = "Class Teacher";
                        existing.updatedAt = now;
                      } else {
                        const cls = (draftDb.classes || []).find((c) => c.id === ctClassId);
                        const defaultSubj = (draftDb.subjects || []).find(
                          (s) => s.status !== "Archived",
                        );
                        list.unshift({
                          id: uid(),
                          sessionId: cls?.sessionId || draftDb.sessionId,
                          teacherId: row.id,
                          classId: ctClassId,
                          sectionId: cls?.sectionId || "",
                          subjectId: defaultSubj?.id || "",
                          classTeacher: true,
                          assignmentType: "Class Teacher",
                          status: "Active",
                          createdAt: now,
                          updatedAt: now,
                        });
                      }
                      audit(
                        draftDb,
                        actor,
                        "Assigned Class Teacher",
                        "teachers",
                        row.id,
                        null,
                        { teacherId: row.id, classId: ctClassId, classTeacher: true },
                        `Made ${row.name} Class Teacher of ${classLabel(draftDb, ctClassId)}`,
                      );
                    });
                    notifyCt(`Made Class Teacher of ${classLabel(db, ctClassId)}`);
                    setCtClassId("");
                  } catch (err) {
                    notifyCt(err.message || "Could not assign Class Teacher", true);
                  } finally {
                    setCtBusy(false);
                  }
                }}
              >
                {ctBusy ? "Saving..." : "Make Class Teacher"}
              </Button>
            </div>
          </div>
        )}
        {pending && (
          <Button kind="primary" onClick={() => onAction("review")}>
            Review submission
          </Button>
        )}
        {["attendance", "staffAttendance"].includes(key) && (
          <Button onClick={() => onAction("correct")}>
            Correct attendance
          </Button>
        )}
        {person && !account && !summary.loading && !summary.failed && (
          <Button disabled={clerkPreview} title={clerkPreview ? "Preview mode is read-only" : undefined} onClick={() => onAction("provision")}>
            Create login account
          </Button>
        )}
        {key === "studentMarks" && (
          <Button onClick={() => onAction("marks")}>Correct marks</Button>
        )}
        {key === "examinations" &&
          db.marksSubmissions.some(
            (s) => s.examId === row.id && s.status === "Approved",
          ) &&
          !row.publishedAt && (
            <Button onClick={() => onAction("publish")}>Publish results</Button>
          )}
        {(key === "users" || account) && (
          <>
            {row.role !== "admin" && page !== "students" && (
              <Button onClick={() => onAction("account")}>
                Manage account
              </Button>
            )}
            {row.role !== "admin" && (
              <Button disabled={!allowed("students.resetPassword")} title={allowed("students.resetPassword") ? undefined : "Requires password reset permission"} onClick={() => onAction("reset")}>
                Reset credentials
              </Button>
            )}
          </>
        )}
        {canEdit && page !== "students" && (
          <Button onClick={() => onAction("archive")}>Archive</Button>
        )}
        {page === "teachers" && (
          <Button
            onClick={() => onAction("delete")}
            style={{
              borderColor: "#dc2626",
              color: "#dc2626",
              background: "transparent",
            }}
          >
            Delete teacher
          </Button>
        )}
        {page === "clerks" && (
          <Button
            onClick={() => onAction("deleteClerk")}
            style={{
              borderColor: "#dc2626",
              color: "#dc2626",
              background: "transparent",
            }}
          >
            Delete clerk
          </Button>
        )}
        {page === "students" && (
          <Button
            disabled={clerkPreview}
            title={clerkPreview ? "Preview mode is read-only" : undefined}
            onClick={() => onAction("deleteStudent")}
            style={{
              borderColor: "#dc2626",
              color: "#dc2626",
              background: "transparent",
            }}
          >
            Delete student
          </Button>
        )}
        {page === "classes" && (
          <Button
            onClick={() => onAction("deleteClass")}
            style={{
              borderColor: "#dc2626",
              color: "#dc2626",
              background: "transparent",
            }}
          >
            Delete class
          </Button>
        )}
        {page === "students" && (
          <Button
            onClick={async () => {
              if (clerkStudent) {
                if (db.actor?.mode !== "Preview") {
                  recordIdCardGeneration({ classId: row.classId, count: 1 }).catch(() =>
                    notifyCt("ID card generated, but the history could not be saved.", true));
                }
              } else {
                await recordExport("students", 1, "ID card");
              }
              downloadPdfDocument("student-id.pdf", {
                title: "Mother Teresa Academy",
                subtitle: "Student identification",
                watermark: "MOTHER TERESA ACADEMY",
                lines: [
                  row.name,
                  row.studentId ? `Student ID: ${row.studentId}` : "",
                  row.admission,
                  classLabel(db, row.classId),
                  "Roll " + row.roll,
                ].filter(Boolean),
              });
            }}
          >
            Student ID card
          </Button>
        )}
      </div>
      {tabs && key !== "students" && (
        <label className="field">
          <span>Detail section</span>
          <select value={tab} onChange={(e) => setTab(e.target.value)}>
            {Object.keys(tabs).map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
      )}
      {key === "students" && (!sub || sub === "profile") && (
        <div style={{ margin: "12px 0", display: "grid", gap: 12 }}>
          <StudentPhotoManager student={row} readOnly={!allowed("students.edit")} />
        </div>
      )}
      {!sub || sub === "profile" ? (
        <>
          <Details
            db={db}
            row={row}
            extraHidden={
              key === "students"
                ? ["roll", "role", "status", "createdAt", "admission"]
                : []
            }
          />
          {key === "students" && (
            <div style={{ marginTop: 14 }}>
              {summary.failed && (
                <div role="alert">
                  Live account details unavailable. <Button onClick={summary.reload}>Retry</Button>
                </div>
              )}
              {summary.loading ? <p>Loading student account…</p> : (
                <StudentAccountManagementPanel
                  db={db}
                  student={row}
                  account={account}
                  showRestrictedActions
                  unavailable={summary.failed && !account}
                  isAdmin={!clerkStudent || !clerkPreview}
                  canManageAccounts={!clerkPreview}
                  canResetPassword={!clerkPreview}
                  canCreate={!clerkPreview}
                  onUpdated={summary.reload}
                />
              )}
            </div>
          )}
        </>
      ) : linked.length ? (
        linked.map((r) => (
          <details className="record-fold" key={r.id}>
            <summary>{recordLabel(db, sub, r)}</summary>
            <Details db={db} row={r} />
          </details>
        ))
      ) : (
        <p className="muted">No records in this section.</p>
      )}
      {key === "examinations" && (
        <>
          <Results db={db} exam={row} />
          <h3>Assessment components</h3>
          {db.assessmentComponents
            .filter((c) => c.examId === row.id)
            .map((c) => (
              <p key={c.id}>
                {c.name} · {c.maxMarks} marks
              </p>
            ))}
        </>
      )}
      {key === "notices" && (
        <p>
          {
            db.noticeAcknowledgements.filter((a) => a.noticeId === row.id)
              .length
          }{" "}
          acknowledgements
        </p>
      )}
      {key === "tasks" &&
        db.taskSubmissions
          .filter((s) => s.taskId === row.id)
          .map((s) => (
            <div className="callout" key={s.id}>
              {s.completionNotes}
            </div>
          ))}
      {key === "marksSubmissions" && (
        <details className="record-fold">
          <summary>Submitted student marks</summary>
          {db.studentMarks
            .filter((m) => m.examId === row.examId)
            .map((m) => (
              <div className="admin-line" key={m.id}>
                {formatValue(db, "studentId", m.studentId)}
                <strong>
                  {m.examStatus === "Present"
                    ? Object.values(m.scores).join(" / ")
                    : m.examStatus}
                </strong>
              </div>
            ))}
        </details>
      )}
      {key !== "auditLogs" && key !== "students" && (
        <details className="record-fold">
          <summary>Record history</summary>
          {db.auditLogs
            .filter((a) => a.entityId === row.id)
            .map((a) => (
              <p key={a.id}>
                {new Date(a.timestamp).toLocaleString()} · {a.action} ·{" "}
                {a.reason}
              </p>
            ))}
          {!db.auditLogs.some((a) => a.entityId === row.id) && (
            <p>No recorded changes.</p>
          )}
        </details>
      )}
    </Modal>
  );
}
export function ActionDialog({ db, page, row, action, onClose, onSaved }) {
  const type = row.source || collections[page],
    u = type === "users" ? row : db.users.find((u) => u.profileId === row.id);
  const [reason, setReason] = useState(""),
    [identityVerified, setIdentityVerified] = useState(false),
    [deleteStep, setDeleteStep] = useState(1),
    [deleteConfirmText, setDeleteConfirmText] = useState(""),
    [decision, setDecision] = useState("Approve"),
    [status, setStatus] = useState(action === "account" ? u.status : "Present"),
    [student, setStudent] = useState(Object.keys(row.marks || {})[0] || ""),
    [password, setPassword] = useState(""),
    [newLoginId, setNewLoginId] = useState(u?.loginId || ""),
    [monthlySalary,setMonthlySalary]=useState(""),
    [role, setRole] = useState(u?.role),
    [scores, setScores] = useState(row.scores || {}),
    [permissions, setPermissions] = useState(u?.permissions || []),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [times, setTimes] = useState({}),
    { notify } = useToast();
  const staff =
    type === "staffAttendance" || type === "staffAttendanceCorrectionRequests";
  const titles = {
    review: "Review submission",
    archive: "Archive record",
    delete: "Delete teacher",
    deleteClerk: "Delete clerk",
    deleteStudent: "Delete student",
    deleteClass: "Delete class",
    correct: "Correct attendance",
    account: "Manage account",
    reset: "Reset account credentials",
    provision: "Create login account",
    publish: "Publish approved results",
    marks: "Correct examination marks",
  };
  const expectedDeleteText =
    action === "delete" ? `DELETE ${String(row.name || "").trim()}` : "";
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    if (action === "delete" && deleteStep === 1) {
      if (!reason.trim()) {
        setError("Enter a reason for deletion.");
        return;
      }
      setError("");
      setDeleteStep(2);
      return;
    }
    if (
      action === "delete" &&
      deleteConfirmText.trim() !== expectedDeleteText
    ) {
      setError(`Type "${expectedDeleteText}" exactly to confirm deletion.`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      let result;
      if (action === "archive") await archiveRecord(type, row.id, reason);
      if (action === "delete") await deleteTeacher(row.id, reason);
      if (action === "deleteClerk") await deleteClerk(row.id, reason);
      if (action === "deleteStudent") await deleteStudent(row.id, reason);
      if (action === "deleteClass") await deleteClass(row.id, reason);
      if (action === "review")
        await review(type, row.id, decision, reason, { status, ...times });
      if (action === "correct")
        await correctAttendance(
          type,
          row.id,
          { status, studentId: student, ...times },
          reason,
        );
      if (action === "reset") {
        if (page === "students" || u.role === "student") {
          result = await resetStudentPassword(
            page === "students" ? row.id : u.profileId,
            {
              reason,
              identityVerified,
              newPassword: password || "",
            },
          );
        } else {
          result = await manageAccount(u.id, "reset", password, reason, {
            loginId: newLoginId,
          });
        }
      }
      if (action === "account")
        await updateAccount(u.id, { permissions, status, role, monthlySalary }, reason);
      if (action === "provision")
        result = await provisionAccount(
          roleFor[page],
          row.id,
          { temporaryPassword: password },
          reason,
        );
      if (action === "publish") await publishResults(row.id, reason);
      if (action === "marks") await correctMark(row.id, scores, reason);
      notify("Changes saved");
      onSaved(result);
    } catch (e) {
      if (
        (action === "delete" ||
          action === "deleteClerk" ||
          action === "deleteStudent" ||
          action === "deleteClass") &&
        /Select an existing (teachers|clerks|students|classes) record/i.test(
          e?.message || "",
        )
      ) {
        notify(
          action === "delete"
            ? "Teacher already removed."
            : action === "deleteClerk"
              ? "Clerk already removed."
              : action === "deleteClass"
                ? "Class already removed."
                : "Student already removed.",
        );
        onSaved();
        return;
      }
      setError(e.message);
      notify(e.message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={titles[action]} onClose={onClose}>
      <p>{recordLabel(db, type, row)}</p>
      <form onSubmit={submit}>
        {action === "review" &&
          type === "leaveApplications" &&
          row.teacherId &&
          decision === "Approve" &&
          row.status !== "Cancellation Requested" && (
            <Field label="Substitute teacher (optional)">
              <select
                value={times.substituteId || ""}
                onChange={(e) =>
                  setTimes({ ...times, substituteId: e.target.value })
                }
              >
                <option value="">No substitute assigned</option>
                {db.teachers
                  .filter(
                    (t) => t.id !== row.teacherId && t.status !== "Archived",
                  )
                  .map((t) => (
                    <option value={t.id} key={t.id}>
                      {t.name}
                    </option>
                  ))}
              </select>
            </Field>
          )}
        {action === "review" && (
          <>
            <p className="muted">
              {row.completionNotes ||
                row.content ||
                row.reason ||
                row.proposedCorrection ||
                row.description}
            </p>
            <Field label="Decision">
              <select
                value={decision}
                onChange={(e) => setDecision(e.target.value)}
              >
                {["Approve", "Reject", "Request changes"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
          </>
        )}
        {action === "correct" && type === "attendance" && (
          <Field label="Student">
            <select
              value={student}
              onChange={(e) => setStudent(e.target.value)}
            >
              {Object.keys(row.marks).map((id) => (
                <option key={id} value={id}>
                  {formatValue(db, "studentId", id)} · {row.marks[id]}
                </option>
              ))}
            </select>
          </Field>
        )}
        {(action === "correct" ||
          (staff && decision === "Approve" && action === "review")) && (
          <>
            <Field label="Corrected status">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                {(staff
                  ? [
                      "Present",
                      "Late",
                      "Absent",
                      "Half Day",
                      "On Leave",
                      "Holiday",
                    ]
                  : ["Present", "Absent", "Late"]
                ).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
            {staff &&
              ["checkInTime", "checkOutTime"].map((k) => (
                <Field key={k} label={friendly(k)}>
                  <input
                    type="time"
                    value={times[k] || ""}
                    onChange={(e) =>
                      setTimes({ ...times, [k]: e.target.value })
                    }
                  />
                </Field>
              ))}
          </>
        )}
        {action === "marks" &&
          db.assessmentComponents
            .filter((c) => c.examId === row.examId)
            .map((c) => (
              <Field key={c.id} label={c.name + " (max " + c.maxMarks + ")"}>
                <input
                  type="number"
                  min="0"
                  max={c.maxMarks}
                  required
                  value={scores[c.id] ?? ""}
                  onChange={(e) =>
                    setScores({ ...scores, [c.id]: e.target.value })
                  }
                />
              </Field>
            ))}
        {["reset", "provision"].includes(action) && (
          <>
            {action === "reset" && (page === "students" || u?.role === "student") && (
              <label className="check-label">
                <input type="checkbox" required checked={identityVerified}
                  onChange={(e) => setIdentityVerified(e.target.checked)} />
                I verified the student’s or authorised guardian’s identity
              </label>
            )}
            {action === "reset" && u && u.role !== "student" && (
              <Field label="Login ID / Username">
                <input
                  type="text"
                  value={newLoginId}
                  onChange={(e) => setNewLoginId(e.target.value)}
                  placeholder={u.loginId || "Enter new login ID"}
                />
              </Field>
            )}
            <Field label="New temporary password (auto-generated if blank)">
              <PasswordInput
                minLength="6"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
          </>
        )}
        {action === "account" && (
          <>
            <Field label="Account status">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option>Active</option>
                <option>Inactive</option>
              </select>
            </Field>
            {["teacher", "clerk"].includes(u.role) && (
              <Field label="Staff role">
                <select
                  value={role}
                  onChange={(e) => {
                    setRole(e.target.value);
                    setPermissions(
                      e.target.value === "teacher" ? teachingPermissions : [],
                    );
                  }}
                >
                  <option>teacher</option>
                  <option>clerk</option>
                </select>
              </Field>
            )}
            <h3>Module permissions</h3>
            {role==="teacher" && u.role==="clerk" && <Field label="Monthly salary"><input type="number" required min="0.01" step="0.01" value={monthlySalary} onChange={e=>setMonthlySalary(e.target.value)}/></Field>}
            {role === "clerk" && (
              <div className="actions" style={{ marginBottom: 8 }}>
                <Button
                  type="button"
                  onClick={() => setPermissions([...DEFAULT_CLERK_PERMISSIONS])}
                >
                  Default clerk set
                </Button>
                <Button
                  type="button"
                  onClick={() => setPermissions([...permissionOptions])}
                >
                  Select all
                </Button>
                <Button type="button" onClick={() => setPermissions([])}>
                  Clear
                </Button>
              </div>
            )}
            <div className="permission-grid">
              {(role === "teacher"
                ? teachingPermissions
                : permissionOptions
              ).map((p) => (
                <label className="check-label" key={p} title={p}>
                  <input
                    type="checkbox"
                    checked={permissions.includes(p)}
                    onChange={(e) =>
                      setPermissions(
                        e.target.checked
                          ? [...permissions, p]
                          : permissions.filter((x) => x !== p),
                      )
                    }
                  />
                  {role === "teacher" ? p : CLERK_PERMISSION_LABELS[p] || p}
                </label>
              ))}
            </div>
          </>
        )}
        {action === "delete" && (
          <div style={{ display: "grid", gap: 10 }}>
            <p className="error" style={{ margin: 0 }}>
              {deleteStep === 1
                ? (
                  <>
                    Are you sure you want to permanently delete{" "}
                    <strong>{row.name}</strong>? Their login account record,
                    username mapping, and class assignments will be removed, and
                    they will immediately lose portal access.
                  </>
                )
                : (
                  <>
                    Final confirmation required. Type{" "}
                    <strong>{expectedDeleteText}</strong> below to permanently
                    delete <strong>{row.name}</strong>. A CBSE/UDISE+ update
                    notice will also be sent to the Clerk portal.
                  </>
                )}
            </p>
            {deleteStep === 2 && (
              <Field label={`Type "${expectedDeleteText}" to confirm`} required>
                <input
                  type="text"
                  autoFocus
                  autoComplete="off"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder={expectedDeleteText}
                />
              </Field>
            )}
          </div>
        )}
        {action === "deleteClerk" && (
          <p className="error" style={{ margin: 0 }}>
            This permanently removes <strong>{row.name}</strong>, their login
            account record, and username mapping from the ERP. They will
            immediately lose portal access.
          </p>
        )}
        {action === "deleteStudent" && (
          <p className="error" style={{ margin: 0 }}>
            This permanently removes <strong>{row.name}</strong>, their login
            account record, username mapping, enrollment, and guardian links
            from the ERP. They will immediately lose portal access.
          </p>
        )}
        {action === "deleteClass" && (
          <p className="error" style={{ margin: 0 }}>
            This permanently deletes <strong>{recordLabel(db, "classes", row)}</strong> from
            the ERP. This action cannot be undone.
            {(db.studentEnrollments || []).filter(
              (e) => e.classId === row.id && e.status === "Active",
            ).length > 0 && (
              <>
                {" "}
                Note:{" "}
                <strong>
                  {
                    (db.studentEnrollments || []).filter(
                      (e) => e.classId === row.id && e.status === "Active",
                    ).length
                  }{" "}
                  active student(s)
                </strong>{" "}
                are currently enrolled in this class.
              </>
            )}
          </p>
        )}
        {!(action === "delete" && deleteStep === 2) && (
          <Field
            label={
              action === "review"
                ? "Review remarks"
                : action === "delete" ||
                    action === "deleteClerk" ||
                    action === "deleteStudent" ||
                    action === "deleteClass"
                  ? "Reason for deletion"
                  : "Reason for change"
            }
          >
            <textarea
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <footer className="form-actions">
          {action === "delete" && deleteStep === 2 ? (
            <Button
              type="button"
              disabled={busy}
              onClick={() => {
                setDeleteStep(1);
                setError("");
              }}
            >
              Back
            </Button>
          ) : (
            <Button type="button" onClick={onClose}>
              Cancel
            </Button>
          )}
          <Button
            kind="primary"
            type="submit"
            disabled={
              busy ||
              (action === "delete" &&
                deleteStep === 2 &&
                deleteConfirmText.trim() !== expectedDeleteText)
            }
          >
            {busy
              ? "Saving…"
              : action === "delete"
                ? deleteStep === 1
                  ? "Continue to confirm"
                  : "Permanently delete"
                : "Confirm"}
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
export function AllocationBatch({ db, onClose }) {
  const [teacher, setTeacher] = useState(""),
    [subject, setSubject] = useState(""),
    [ids, setIds] = useState([]),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false),
    { notify } = useToast();
  return (
    <Modal title="Assign multiple classes" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await assignMany({
              type: "teacherAssignments",
              items: ids.map((classId) => ({
                teacherId: teacher,
                classId,
                subjectId: subject,
                assignmentType: "Subject Teacher",
              })),
            });
            notify("Class allocations saved");
            onClose();
          } catch (ex) {
            setErr(ex.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Teacher">
          <select
            required
            value={teacher}
            onChange={(e) => setTeacher(e.target.value)}
          >
            <option value="">Select teacher</option>
            {db.teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Subject">
          <select
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          >
            <option value="">Select subject</option>
            {db.subjects.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        {db.classes
          .filter(
            (c) => c.sessionId === db.sessionId && c.status !== "Archived",
          )
          .map((c) => (
            <label key={c.id} className="check-label">
              <input
                type="checkbox"
                checked={ids.includes(c.id)}
                onChange={(e) =>
                  setIds(
                    e.target.checked
                      ? [...ids, c.id]
                      : ids.filter((i) => i !== c.id),
                  )
                }
              />
              {classLabel(db, c.id)}
            </label>
          ))}
        {err && <p className="error">{err}</p>}
        <Button kind="primary" type="submit" disabled={busy || !ids.length}>
          Confirm allocations
        </Button>
      </form>
    </Modal>
  );
}
