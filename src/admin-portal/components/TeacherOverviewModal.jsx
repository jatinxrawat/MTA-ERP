import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  BookOpen,
  CalendarClock,
  Camera,
  Download,
  ExternalLink,
  FileText,
  IndianRupee,
  NotebookPen,
  Pencil,
  Plus,
  Save,
  School,
  Trash2,
  Upload,
  UserRound,
  X,
} from "lucide-react";
import {
  Button,
  Modal,
  Panel,
  StatusBadge,
  StudentAvatar,
} from "../../shared/components/ui/index.jsx";
import { classLabel } from "../catalog.js";
import { audit, transaction, uid } from "../../shared/database/database.js";
import { sessionFor } from "../../shared/services/authService.js";

function requireStaffManager(db) {
  const actor = sessionFor(db);
  if (!actor) throw Error("Sign in to manage teacher records.");
  const role = actor.actingRole || actor.role;
  if (role !== "admin" && role !== "clerk") {
    throw Error("Only Admin or Office Clerk can edit teacher records.");
  }
  return actor;
}
import { formatINR } from "../../shared/utils/moneyUtils.js";
import { displayDate } from "../../shared/utils/dates.js";
import { useToast } from "../../shared/context/ToastContext.jsx";
import { ImageCropModal } from "../../shared/components/ImageCropModal.jsx";
import { downloadLessonPlanPdf } from "../../shared/utils/lessonPlanPdfExport.js";
import { downloadPdfDocument } from "../../shared/utils/exportUtils.js";

const TABS = [
  "Overview",
  "Classes & Subjects",
  "Salary & Payroll",
  "Attendance & Leave",
  "Lesson Plans",
  "Documents & History",
];

function moneyFromRecord(val) {
  if (val == null || val === "") return "—";
  const num = Number(val);
  if (Number.isNaN(num)) return String(val);
  // If stored as rupees (< 1000000), format in rupees
  return formatINR(Math.round(num * 100));
}

export function TeacherOverviewModal({
  db,
  teacher: initialTeacher,
  onClose,
  isClerk = false,
}) {
  const teacher = useMemo(
    () =>
      (db?.teachers || []).find((t) => t.id === initialTeacher?.id) ||
      initialTeacher,
    [db?.teachers, initialTeacher],
  );
  const { notify } = useToast();
  const [tab, setTab] = useState("Overview");
  const [editingInfo, setEditingInfo] = useState(false);
  const [infoForm, setInfoForm] = useState({});
  const [infoBusy, setInfoBusy] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [ctClassId, setCtClassId] = useState("");
  const [ctBusy, setCtBusy] = useState(false);
  const [docTitle, setDocTitle] = useState("");
  const [docFile, setDocFile] = useState(null);
  const [docBusy, setDocBusy] = useState(false);
  const [editingDocId, setEditingDocId] = useState(null);
  const [editingDocTitle, setEditingDocTitle] = useState("");

  const assignments = useMemo(
    () =>
      (db?.teacherAssignments || []).filter(
        (a) => a.teacherId === teacher.id && a.status !== "Archived",
      ),
    [db?.teacherAssignments, teacher.id],
  );

  const classTeacherAssignments = useMemo(
    () => assignments.filter((a) => a.classTeacher),
    [assignments],
  );

  const staffAttendance = useMemo(
    () =>
      (db?.staffAttendance || [])
        .filter((r) => r.teacherId === teacher.id)
        .sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))),
    [db?.staffAttendance, teacher.id],
  );

  const attStats = useMemo(() => {
    const total = staffAttendance.length;
    const present = staffAttendance.filter((r) =>
      ["Present", "Late"].includes(r.status),
    ).length;
    const pct = total ? Math.round((present * 100) / total) : 100;
    return { total, present, pct };
  }, [staffAttendance]);

  const leaveApplications = useMemo(
    () =>
      (db?.leaveApplications || [])
        .filter((l) => l.teacherId === teacher.id)
        .sort((a, b) =>
          String(b.startDate || "").localeCompare(String(a.startDate || "")),
        ),
    [db?.leaveApplications, teacher.id],
  );

  const payrollRecords = useMemo(
    () =>
      (db?.payrollRecords || [])
        .filter((p) => p.teacherId === teacher.id)
        .sort((a, b) =>
          String(b.monthKey || "").localeCompare(String(a.monthKey || "")),
        ),
    [db?.payrollRecords, teacher.id],
  );

  const salarySetting = useMemo(
    () =>
      (db?.teacherSalarySettings || []).find(
        (s) => s.teacherId === teacher.id,
      ) || null,
    [db?.teacherSalarySettings, teacher.id],
  );

  const lessonPlans = useMemo(
    () =>
      (db?.lessonPlans || [])
        .filter((lp) => lp.teacherId === teacher.id && lp.status !== "Archived")
        .sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))),
    [db?.lessonPlans, teacher.id],
  );

  const historyLogs = useMemo(
    () =>
      (db?.auditLogs || []).filter(
        (a) => a.entityId === teacher.id || a.actingTeacherId === teacher.id,
      ),
    [db?.auditLogs, teacher.id],
  );

  const subjectName = (id) =>
    (db?.subjects || []).find((s) => s.id === id)?.name || "—";

  const studentCountInClass = (classId) =>
    (db?.students || []).filter(
      (s) => s.classId === classId && s.status !== "Archived",
    ).length;

  const monthlySalaryDisplay = useMemo(() => {
    if (payrollRecords[0]?.netSalary != null) {
      return moneyFromRecord(payrollRecords[0].netSalary);
    }
    if (salarySetting?.baseSalary != null) {
      return moneyFromRecord(salarySetting.baseSalary);
    }
    if (teacher.salary != null && teacher.salary !== "") {
      return moneyFromRecord(teacher.salary);
    }
    return "—";
  }, [payrollRecords, salarySetting, teacher.salary]);

  function startEditInfo() {
    setInfoForm({
      name: teacher.name || "",
      employeeId: teacher.employeeId || "",
      department: teacher.department || "",
      designation: teacher.designation || "",
      phone: teacher.phone || "",
      email: teacher.email || "",
      qualification: teacher.qualification || "",
      joiningDate: teacher.joiningDate || "",
      address: teacher.address || "",
      aadhaarNumber: teacher.aadhaarNumber || "",
      bankAccount: teacher.bankAccount || "",
      bankIfsc: teacher.bankIfsc || "",
      panNumber: teacher.panNumber || "",
    });
    setEditingInfo(true);
  }

  async function saveInfoEdits() {
    const reqName = String(infoForm.name || "").trim();
    if (!reqName) {
      notify("Teacher name is required.", true);
      return;
    }
    setInfoBusy(true);
    try {
      await transaction((draftDb) => {
        const actor = requireStaffManager(draftDb);
        const rec = (draftDb.teachers || []).find((t) => t.id === teacher.id);
        if (!rec) throw Error("Teacher record not found.");
        const before = structuredClone(rec);

        rec.name = reqName;
        rec.employeeId = String(infoForm.employeeId || "").trim();
        rec.department = String(infoForm.department || "").trim();
        rec.designation = String(infoForm.designation || "").trim();
        rec.phone = String(infoForm.phone || "").trim();
        rec.email = String(infoForm.email || "").trim();
        rec.qualification = String(infoForm.qualification || "").trim();
        rec.joiningDate = String(infoForm.joiningDate || "").trim();
        rec.address = String(infoForm.address || "").trim();
        rec.aadhaarNumber = String(infoForm.aadhaarNumber || "").trim();
        rec.bankAccount = String(infoForm.bankAccount || "").trim();
        rec.bankIfsc = String(infoForm.bankIfsc || "").trim();
        rec.panNumber = String(infoForm.panNumber || "").trim();
        rec.updatedAt = new Date().toISOString();

        audit(
          draftDb,
          actor,
          "Updated teacher profile",
          "teachers",
          rec.id,
          before,
          rec,
          "Updated from Teacher Profile modal",
        );
      });
      setEditingInfo(false);
      notify("Teacher profile updated");
    } catch (err) {
      notify(err.message || "Could not save teacher profile", true);
    } finally {
      setInfoBusy(false);
    }
  }

  async function assignClassTeacher(classId) {
    if (!classId) return;
    setCtBusy(true);
    try {
      await transaction((draftDb) => {
        const actor = requireStaffManager(draftDb);
        const now = new Date().toISOString();
        const list = (draftDb.teacherAssignments ||= []);
        for (const rec of list) {
          if (
            rec.classId === classId &&
            rec.classTeacher &&
            rec.teacherId !== teacher.id
          ) {
            rec.classTeacher = false;
            rec.assignmentType = "Subject Teacher";
            rec.updatedAt = now;
          }
        }
        const existing = list.find(
          (a) =>
            a.teacherId === teacher.id &&
            a.classId === classId &&
            a.status !== "Archived",
        );
        if (existing) {
          existing.classTeacher = true;
          existing.assignmentType = "Class Teacher";
          existing.updatedAt = now;
        } else {
          const cls = (draftDb.classes || []).find((c) => c.id === classId);
          const defaultSubj = (draftDb.subjects || []).find(
            (s) => s.status !== "Archived",
          );
          list.unshift({
            id: uid(),
            sessionId: cls?.sessionId || draftDb.sessionId,
            teacherId: teacher.id,
            classId,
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
          teacher.id,
          null,
          { teacherId: teacher.id, classId, classTeacher: true },
          `Made ${teacher.name} Class Teacher of ${classLabel(draftDb, classId)}`,
        );
      });
      notify(`Made Class Teacher of ${classLabel(db, classId)}`);
      setCtClassId("");
    } catch (err) {
      notify(err.message || "Could not assign Class Teacher", true);
    } finally {
      setCtBusy(false);
    }
  }

  async function removeClassTeacher(assignment) {
    setCtBusy(true);
    try {
      await transaction((draftDb) => {
        const actor = requireStaffManager(draftDb);
        for (const rec of draftDb.teacherAssignments || []) {
          if (
            rec.teacherId === teacher.id &&
            rec.classId === assignment.classId &&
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
          assignment.id,
          assignment,
          { ...assignment, classTeacher: false },
          `Removed ${teacher.name} as Class Teacher of ${classLabel(draftDb, assignment.classId)}`,
        );
      });
      notify("Removed as Class Teacher");
    } catch (err) {
      notify(err.message || "Could not remove Class Teacher", true);
    } finally {
      setCtBusy(false);
    }
  }

  async function handleUploadDocument(e) {
    e.preventDefault();
    const cleanTitle = docTitle.trim();
    if (!cleanTitle) {
      notify("Enter a document title.", true);
      return;
    }
    if (!docFile) {
      notify("Select a file to upload.", true);
      return;
    }
    if (docFile.size > 600 * 1024) {
      notify("File must be under 600 KB for cloud storage.", true);
      return;
    }
    setDocBusy(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(Error("Could not read file."));
        reader.readAsDataURL(docFile);
      });
      await transaction((draftDb) => {
        const actor = requireStaffManager(draftDb);
        const rec = (draftDb.teachers || []).find((t) => t.id === teacher.id);
        if (!rec) throw Error("Teacher record not found.");
        const before = structuredClone(rec);
        const docs = Array.isArray(rec.documents) ? [...rec.documents] : [];
        const entry = {
          id: uid(),
          title: cleanTitle,
          fileName: docFile.name,
          mimeType: docFile.type || "application/octet-stream",
          size: docFile.size,
          dataUrl,
          uploadedAt: new Date().toISOString(),
          uploadedBy: actor.name || "Super Admin",
        };
        docs.unshift(entry);
        rec.documents = docs;
        rec.updatedAt = new Date().toISOString();
        audit(
          draftDb,
          actor,
          "Uploaded teacher document",
          "teachers",
          rec.id,
          before,
          rec,
          `Uploaded "${cleanTitle}" (${docFile.name})`,
        );
      });
      setDocTitle("");
      setDocFile(null);
      notify("Document uploaded successfully");
    } catch (err) {
      notify(err.message || "Could not upload document", true);
    } finally {
      setDocBusy(false);
    }
  }

  async function handleSaveDocTitle(docId) {
    const cleanTitle = editingDocTitle.trim();
    if (!cleanTitle) {
      notify("Document title cannot be empty.", true);
      return;
    }
    setDocBusy(true);
    try {
      await transaction((draftDb) => {
        const actor = requireStaffManager(draftDb);
        const rec = (draftDb.teachers || []).find((t) => t.id === teacher.id);
        if (!rec) throw Error("Teacher record not found.");
        const before = structuredClone(rec);
        const docs = Array.isArray(rec.documents) ? [...rec.documents] : [];
        const target = docs.find((d) => d.id === docId);
        if (!target) throw Error("Document not found.");
        target.title = cleanTitle;
        rec.documents = docs;
        rec.updatedAt = new Date().toISOString();
        audit(
          draftDb,
          actor,
          "Renamed teacher document",
          "teachers",
          rec.id,
          before,
          rec,
          `Renamed document to "${cleanTitle}"`,
        );
      });
      setEditingDocId(null);
      setEditingDocTitle("");
      notify("Document title updated");
    } catch (err) {
      notify(err.message || "Could not update title", true);
    } finally {
      setDocBusy(false);
    }
  }

  async function handleDeleteDocument(docItem) {
    if (!window.confirm(`Delete document "${docItem.title}"?`)) return;
    setDocBusy(true);
    try {
      await transaction((draftDb) => {
        const actor = requireStaffManager(draftDb);
        const rec = (draftDb.teachers || []).find((t) => t.id === teacher.id);
        if (!rec) throw Error("Teacher record not found.");
        const before = structuredClone(rec);
        rec.documents = (rec.documents || []).filter((d) => d.id !== docItem.id);
        rec.updatedAt = new Date().toISOString();
        audit(
          draftDb,
          actor,
          "Deleted teacher document",
          "teachers",
          rec.id,
          before,
          rec,
          `Deleted "${docItem.title}"`,
        );
      });
      notify("Document deleted");
    } catch (err) {
      notify(err.message || "Could not delete document", true);
    } finally {
      setDocBusy(false);
    }
  }

  function downloadTeacherSummaryPdf() {
    downloadPdfDocument(
      `teacher-profile-${String(teacher.employeeId || teacher.name || teacher.id).replace(/[^a-zA-Z0-9_-]+/g, "-")}.pdf`,
      {
        title: "Mother Teresa Academy · Staff Profile",
        subtitle: `${teacher.name} (${teacher.employeeId || "—"})`,
        watermark: "MOTHER TERESA ACADEMY",
        lines: [
          `Name: ${teacher.name || "—"}`,
          `Employee ID: ${teacher.employeeId || "—"}`,
          `Department: ${teacher.department || "—"}`,
          `Designation: ${teacher.designation || "—"}`,
          `Phone: ${teacher.phone || "—"}`,
          `Email: ${teacher.email || "—"}`,
          `Qualification: ${teacher.qualification || "—"}`,
          `Joining Date: ${teacher.joiningDate ? displayDate(teacher.joiningDate) : "—"}`,
          `Class Teacher Of: ${classTeacherAssignments.map((a) => classLabel(db, a.classId)).join(", ") || "None"}`,
          `Monthly Salary: ${monthlySalaryDisplay}`,
          `Aadhaar Number: ${teacher.aadhaarNumber || "—"}`,
          `PAN Number: ${teacher.panNumber || "—"}`,
          `Bank Account: ${teacher.bankAccount || "—"} ${teacher.bankIfsc ? `(${teacher.bankIfsc})` : ""}`,
        ],
      },
    );
    notify("Teacher Profile PDF downloaded");
  }

  return (
    <Modal
      title={`Teacher Profile · ${teacher.name}`}
      variant="wide"
      allowFullScreen
      onClose={onClose}
    >
      <div className="student-360" style={{ display: "grid", gap: 16 }}>
        {/* Hero Header */}
        <div className="student-360-hero">
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div className="student-360-avatar" style={{ position: "relative" }}>
              <StudentAvatar
                name={teacher.name}
                index={0}
                photo={teacher.photo}
              />
              <label
                title="Update profile picture"
                aria-label="Update profile picture"
                style={{
                  position: "absolute",
                  right: 0,
                  bottom: 0,
                  width: 28,
                  height: 28,
                  borderRadius: "50%",
                  background: "#2563eb",
                  color: "#ffffff",
                  border: "2px solid var(--card)",
                  boxShadow: "0 2px 6px rgba(15, 23, 42, 0.25)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: photoBusy ? "wait" : "pointer",
                  opacity: photoBusy ? 0.6 : 1,
                }}
              >
                <Camera size={14} />
                <input
                  type="file"
                  accept="image/*"
                  disabled={photoBusy}
                  style={{ display: "none" }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    if (!file.type.startsWith("image/")) {
                      notify("Select a valid image photograph.", true);
                      return;
                    }
                    setPhotoError("");
                    setPhotoFile(file);
                  }}
                />
              </label>
            </div>
            <div style={{ display: "grid", gap: 4 }}>
              <strong style={{ fontSize: 22 }}>{teacher.name}</strong>
              <small className="muted" style={{ fontSize: 13.5 }}>
                {teacher.designation || "Teacher"} · ID:{" "}
                <strong>{teacher.employeeId || "—"}</strong> ·{" "}
                {teacher.department || "Academics"}
              </small>
              <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                <StatusBadge status={teacher.status || "Active"} />
                {classTeacherAssignments.map((a) => (
                  <span
                    key={a.id}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 12,
                      fontWeight: 600,
                      padding: "2px 8px",
                      borderRadius: 99,
                      background: "#fef3c7",
                      color: "#92400e",
                      border: "1px solid #fcd34d",
                    }}
                  >
                    <School size={12} /> Class Teacher: {classLabel(db, a.classId)}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div className="actions" style={{ gap: 8, flexWrap: "nowrap" }}>
            <Button icon={Download} onClick={downloadTeacherSummaryPdf}>
              Profile PDF
            </Button>
            {!isClerk && (
              <Link
                className="btn primary"
                to={"/admin/portal-access?teacher=" + teacher.id}
                onClick={onClose}
              >
                <ExternalLink size={15} /> Open Teacher Portal
              </Link>
            )}
          </div>
        </div>

        {/* KPI Cards */}
        <div className="student-360-stats">
          <div className="student-360-stat">
            <small>Assigned Classes</small>
            <strong style={{ color: "#2563eb" }}>{assignments.length}</strong>
            <small>
              {classTeacherAssignments.length
                ? `Class Teacher (${classTeacherAssignments.length})`
                : "Subject teacher"}
            </small>
          </div>
          <div className="student-360-stat">
            <small>Attendance</small>
            <strong style={{ color: "#15803d" }}>{attStats.pct}%</strong>
            <small>
              {attStats.present}/{attStats.total} days present
            </small>
          </div>
          {!isClerk && (
            <div className="student-360-stat">
              <small>Monthly Salary</small>
              <strong style={{ color: "#2563eb" }}>{monthlySalaryDisplay}</strong>
              <small>{payrollRecords.length} payslip(s)</small>
            </div>
          )}
          <div className="student-360-stat">
            <small>Lesson Plans</small>
            <strong style={{ color: "#2563eb" }}>{lessonPlans.length}</strong>
            <small>
              {lessonPlans.filter((l) => l.status === "Conducted").length} conducted
            </small>
          </div>
        </div>

        {/* Tabs */}
        <div className="student-360-tabs" role="tablist">
          {TABS.filter((t) => !(isClerk && t === "Salary & Payroll")).map((t) => (
            <Button
              key={t}
              kind={tab === t ? "primary" : undefined}
              onClick={() => setTab(t)}
            >
              {t}
            </Button>
          ))}
        </div>

        {/* Overview Tab */}
        {tab === "Overview" && (
          <div style={{ display: "grid", gap: 12 }}>
            <Panel
              title={
                isClerk
                  ? "Personal & Employment Information"
                  : "Personal, Employment & Bank Information"
              }
              icon={UserRound}
              action={
                !editingInfo ? (
                  <button
                    type="button"
                    onClick={startEditInfo}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "4px 10px",
                      fontSize: 12,
                      fontWeight: 600,
                      borderRadius: 6,
                      border: "1px solid var(--border)",
                      background: "var(--soft)",
                      color: "var(--link)",
                      cursor: "pointer",
                    }}
                  >
                    <Pencil size={13} /> Edit
                  </button>
                ) : (
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      disabled={infoBusy}
                      onClick={() => setEditingInfo(false)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "4px 10px",
                        fontSize: 12,
                        fontWeight: 600,
                        borderRadius: 6,
                        border: "1px solid var(--border)",
                        background: "var(--card)",
                        color: "var(--text)",
                        cursor: "pointer",
                      }}
                    >
                      <X size={13} /> Cancel
                    </button>
                    <button
                      type="button"
                      disabled={infoBusy}
                      onClick={saveInfoEdits}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "4px 10px",
                        fontSize: 12,
                        fontWeight: 600,
                        borderRadius: 6,
                        border: "1px solid #34d399",
                        background: "#059669",
                        color: "#ffffff",
                        cursor: infoBusy ? "wait" : "pointer",
                      }}
                    >
                      <Save size={13} /> {infoBusy ? "Saving..." : "Save"}
                    </button>
                  </div>
                )
              }
            >
              {!editingInfo ? (
                <dl className="admin-details padded">
                  <div><dt>Full Name <span style={{ color: "#dc2626" }}>*</span></dt><dd>{teacher.name || "—"}</dd></div>
                  <div><dt>Employee ID</dt><dd>{teacher.employeeId || "—"}</dd></div>
                  <div><dt>Department</dt><dd>{teacher.department || "—"}</dd></div>
                  <div><dt>Designation</dt><dd>{teacher.designation || "—"}</dd></div>
                  <div><dt>Phone</dt><dd>{teacher.phone || "—"}</dd></div>
                  <div><dt>Email</dt><dd>{teacher.email || "—"}</dd></div>
                  <div><dt>Qualification</dt><dd>{teacher.qualification || "—"}</dd></div>
                  <div><dt>Joining Date</dt><dd>{teacher.joiningDate ? displayDate(teacher.joiningDate) : "—"}</dd></div>
                  <div><dt>Address</dt><dd>{teacher.address || "—"}</dd></div>
                  {!isClerk && (
                    <>
                      <div><dt>Aadhaar Number</dt><dd>{teacher.aadhaarNumber || "—"}</dd></div>
                      <div><dt>PAN Number</dt><dd>{teacher.panNumber || "—"}</dd></div>
                      <div><dt>Bank Account</dt><dd>{teacher.bankAccount || "—"}</dd></div>
                      <div><dt>IFSC Code</dt><dd>{teacher.bankIfsc || "—"}</dd></div>
                    </>
                  )}
                </dl>
              ) : (
                <div className="admin-details padded" style={{ gap: 12 }}>
                  {[
                    ["Full Name", "name", "text", true],
                    ["Employee ID", "employeeId", "text"],
                    ["Department", "department", "text"],
                    ["Designation", "designation", "text"],
                    ["Phone", "phone", "text"],
                    ["Email", "email", "email"],
                    ["Qualification", "qualification", "text"],
                    ["Joining Date", "joiningDate", "date"],
                    ["Address", "address", "text"],
                    ["Aadhaar Number", "aadhaarNumber", "text"],
                    ["PAN Number", "panNumber", "text"],
                    ["Bank Account", "bankAccount", "text"],
                    ["IFSC Code", "bankIfsc", "text"],
                  ].map(([label, key, type, isReq]) => (
                    <label key={key} style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 600 }}>
                      <span className="muted">
                        {label}
                        {isReq && <span style={{ color: "#dc2626", marginLeft: 3 }}>*</span>}
                      </span>
                      <input
                        type={type}
                        required={Boolean(isReq)}
                        value={infoForm[key] ?? ""}
                        onChange={(e) =>
                          setInfoForm((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        style={{ minHeight: 36, padding: "6px 10px", fontSize: 13 }}
                      />
                    </label>
                  ))}
                </div>
              )}
            </Panel>

            {/* Quick Class Teacher Assignment */}
            <Panel title="Class Teacher Assignment" icon={School}>
              <div className="padded" style={{ display: "grid", gap: 10 }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  {classTeacherAssignments.length ? (
                    classTeacherAssignments.map((a) => (
                      <span
                        key={a.id}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 12.5,
                          fontWeight: 600,
                          padding: "4px 10px",
                          borderRadius: 99,
                          background: "#fef3c7",
                          color: "#92400e",
                          border: "1px solid #fcd34d",
                        }}
                      >
                        {classLabel(db, a.classId)} ({studentCountInClass(a.classId)} students)
                        <button
                          type="button"
                          disabled={ctBusy}
                          onClick={() => removeClassTeacher(a)}
                          style={{
                            border: 0,
                            background: "transparent",
                            color: "#b91c1c",
                            fontWeight: 700,
                            cursor: "pointer",
                            padding: 0,
                          }}
                        >
                          ×
                        </button>
                      </span>
                    ))
                  ) : (
                    <small className="muted">Not currently assigned as Class Teacher.</small>
                  )}
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <select
                    value={ctClassId}
                    onChange={(e) => setCtClassId(e.target.value)}
                    style={{ minHeight: 36, padding: "6px 10px", fontSize: 13, flex: 1, minWidth: 200 }}
                  >
                    <option value="">Select class to assign as Class Teacher...</option>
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
                    onClick={() => assignClassTeacher(ctClassId)}
                  >
                    {ctBusy ? "Saving..." : "Make Class Teacher"}
                  </Button>
                </div>
              </div>
            </Panel>
          </div>
        )}

        {/* Classes & Subjects Tab */}
        {tab === "Classes & Subjects" && (
          <Panel title="Assigned Classes & Subjects" icon={BookOpen}>
            <div className="padded">
              {assignments.length ? (
                <div className="table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Class & Section</th>
                        <th>Subject</th>
                        <th>Role</th>
                        <th>Students</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {assignments.map((a) => (
                        <tr key={a.id}>
                          <td><strong>{classLabel(db, a.classId)}</strong></td>
                          <td>{subjectName(a.subjectId)}</td>
                          <td>{a.classTeacher ? "Class Teacher" : "Subject Teacher"}</td>
                          <td>{studentCountInClass(a.classId)}</td>
                          <td><StatusBadge status={a.status || "Active"} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted" style={{ margin: 0 }}>No classes assigned yet.</p>
              )}
            </div>
          </Panel>
        )}

        {/* Salary & Payroll Tab */}
        {!isClerk && tab === "Salary & Payroll" && (
          <Panel title="Salary & Payroll History" icon={IndianRupee}>
            <div className="padded" style={{ display: "grid", gap: 14 }}>
              <dl className="admin-details">
                <div><dt>Base / Monthly Salary</dt><dd><strong>{monthlySalaryDisplay}</strong></dd></div>
                <div><dt>Bank Account</dt><dd>{teacher.bankAccount || "—"}</dd></div>
                <div><dt>IFSC Code</dt><dd>{teacher.bankIfsc || "—"}</dd></div>
                <div><dt>PAN Number</dt><dd>{teacher.panNumber || "—"}</dd></div>
              </dl>
              {payrollRecords.length ? (
                <div className="table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Month</th>
                        <th>Net Salary</th>
                        <th>Payment Status</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payrollRecords.map((p) => (
                        <tr key={p.id}>
                          <td>{p.monthKey || "—"}</td>
                          <td><strong>{moneyFromRecord(p.netSalary)}</strong></td>
                          <td>{p.paymentStatus || "—"}</td>
                          <td><StatusBadge status={p.status || "Draft"} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted" style={{ margin: 0 }}>No payroll records generated yet.</p>
              )}
            </div>
          </Panel>
        )}

        {/* Attendance & Leave Tab */}
        {tab === "Attendance & Leave" && (
          <div style={{ display: "grid", gap: 12 }}>
            <Panel title="Staff Attendance" icon={CalendarClock}>
              <div className="padded">
                {staffAttendance.length ? (
                  <div className="table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Check In</th>
                          <th>Check Out</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {staffAttendance.slice(0, 20).map((r) => (
                          <tr key={r.id}>
                            <td>{displayDate(r.date)}</td>
                            <td>{r.checkInTime || "—"}</td>
                            <td>{r.checkOutTime || "—"}</td>
                            <td><StatusBadge status={r.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="muted" style={{ margin: 0 }}>No attendance records yet.</p>
                )}
              </div>
            </Panel>
            <Panel title="Leave Applications">
              <div className="padded">
                {leaveApplications.length ? (
                  <div className="table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>From</th>
                          <th>To</th>
                          <th>Reason</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {leaveApplications.map((l) => (
                          <tr key={l.id}>
                            <td>{displayDate(l.startDate)}</td>
                            <td>{displayDate(l.endDate)}</td>
                            <td>{l.reason || "—"}</td>
                            <td><StatusBadge status={l.status || "Pending"} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="muted" style={{ margin: 0 }}>No leave applications submitted.</p>
                )}
              </div>
            </Panel>
          </div>
        )}

        {/* Lesson Plans Tab */}
        {tab === "Lesson Plans" && (
          <Panel
            title="Assigned Lesson Plans"
            icon={NotebookPen}
            action={
              lessonPlans.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    downloadLessonPlanPdf({
                      db,
                      plans: lessonPlans,
                      teacherId: teacher.id,
                      title: `Lesson Plan · ${teacher.name}`,
                    })
                  }
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "4px 10px",
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: 6,
                    border: "1px solid var(--border)",
                    background: "var(--soft)",
                    color: "var(--link)",
                    cursor: "pointer",
                  }}
                >
                  <Download size={13} /> PDF
                </button>
              )
            }
          >
            <div className="padded">
              {lessonPlans.length ? (
                <div className="table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Period</th>
                        <th>Class</th>
                        <th>Subject</th>
                        <th>Topic</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lessonPlans.map((lp) => (
                        <tr key={lp.id}>
                          <td>{displayDate(lp.date)}</td>
                          <td>P{lp.period || "1"}</td>
                          <td>{classLabel(db, lp.classId)}</td>
                          <td>{subjectName(lp.subjectId)}</td>
                          <td>{lp.title}</td>
                          <td><StatusBadge status={lp.status || "Assigned"} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted" style={{ margin: 0 }}>No lesson plans assigned to this teacher yet.</p>
              )}
            </div>
          </Panel>
        )}

        {/* Documents & History Tab */}
        {tab === "Documents & History" && (
          <div style={{ display: "grid", gap: 12 }}>
            <Panel
              title="Teacher Documents"
              icon={FileText}
              action={
                <button
                  type="button"
                  onClick={downloadTeacherSummaryPdf}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "4px 10px",
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: 6,
                    border: "1px solid var(--border)",
                    background: "var(--soft)",
                    color: "var(--link)",
                    cursor: "pointer",
                  }}
                >
                  <Download size={13} /> Profile PDF
                </button>
              }
            >
              <div className="padded" style={{ display: "grid", gap: 14 }}>
                <form
                  onSubmit={handleUploadDocument}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                    gap: 10,
                    padding: 12,
                    borderRadius: 10,
                    border: "1px dashed var(--border)",
                    background: "var(--soft)",
                    alignItems: "end",
                  }}
                >
                  <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span className="muted">Document Title *</span>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Aadhaar Card, B.Ed Degree"
                      value={docTitle}
                      onChange={(e) => setDocTitle(e.target.value)}
                      style={{ minHeight: 36, padding: "6px 10px", fontSize: 13 }}
                    />
                  </label>
                  <label style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 600 }}>
                    <span className="muted">Select File (PDF / Image, max 600 KB) *</span>
                    <input
                      type="file"
                      accept=".pdf,image/*,.doc,.docx"
                      onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                      style={{ minHeight: 36, padding: "4px 8px", fontSize: 12.5 }}
                    />
                  </label>
                  <Button
                    type="submit"
                    kind="primary"
                    icon={Upload}
                    disabled={docBusy}
                  >
                    {docBusy ? "Uploading..." : "Upload Document"}
                  </Button>
                </form>

                {(teacher.documents || []).length > 0 ? (
                  <div className="table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Title</th>
                          <th>File</th>
                          <th>Uploaded</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(teacher.documents || []).map((d) => (
                          <tr key={d.id}>
                            <td>
                              {editingDocId === d.id ? (
                                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                                  <input
                                    type="text"
                                    value={editingDocTitle}
                                    onChange={(e) => setEditingDocTitle(e.target.value)}
                                    style={{ minHeight: 30, padding: "4px 8px", fontSize: 12.5 }}
                                  />
                                  <Button
                                    kind="primary"
                                    icon={Save}
                                    disabled={docBusy}
                                    onClick={() => handleSaveDocTitle(d.id)}
                                    style={{ minHeight: 30, padding: "4px 8px", fontSize: 12 }}
                                  >
                                    Save
                                  </Button>
                                  <Button
                                    icon={X}
                                    onClick={() => setEditingDocId(null)}
                                    style={{ minHeight: 30, padding: "4px 8px", fontSize: 12 }}
                                  />
                                </div>
                              ) : (
                                <strong>{d.title}</strong>
                              )}
                            </td>
                            <td>
                              <small className="muted">
                                {d.fileName} ({Math.max(1, Math.round((d.size || 0) / 1024))} KB)
                              </small>
                            </td>
                            <td>
                              <small className="muted">
                                {d.uploadedAt ? displayDate(d.uploadedAt) : "—"}
                              </small>
                            </td>
                            <td>
                              <div className="actions" style={{ gap: 6, flexWrap: "nowrap" }}>
                                {d.dataUrl && (
                                  <a
                                    href={d.dataUrl}
                                    download={d.fileName || d.title}
                                    className="btn"
                                    style={{ minHeight: 30, padding: "4px 8px", fontSize: 12 }}
                                  >
                                    <Download size={13} /> Download
                                  </a>
                                )}
                                <Button
                                  icon={Pencil}
                                  onClick={() => {
                                    setEditingDocId(d.id);
                                    setEditingDocTitle(d.title || "");
                                  }}
                                  style={{ minHeight: 30, padding: "4px 8px", fontSize: 12 }}
                                >
                                  Edit
                                </Button>
                                <Button
                                  icon={Trash2}
                                  disabled={docBusy}
                                  onClick={() => handleDeleteDocument(d)}
                                  style={{ minHeight: 30, padding: "4px 8px", fontSize: 12, color: "#dc2626" }}
                                >
                                  Delete
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="muted" style={{ margin: 0 }}>
                    No documents uploaded yet. Add Aadhaar, PAN, degree certificates, or resume with a title above.
                  </p>
                )}
              </div>
            </Panel>
            <Panel title="Activity History">
              <div className="padded">
                {historyLogs.length ? (
                  <div className="table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Action</th>
                          <th>Details</th>
                          <th>Time</th>
                        </tr>
                      </thead>
                      <tbody>
                        {historyLogs.slice(0, 15).map((log) => (
                          <tr key={log.id}>
                            <td><strong>{log.action}</strong></td>
                            <td>{log.reason || "—"}</td>
                            <td>{log.timestamp ? new Date(log.timestamp).toLocaleString("en-IN") : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="muted" style={{ margin: 0 }}>No activity history recorded yet.</p>
                )}
              </div>
            </Panel>
          </div>
        )}
      </div>

      {photoFile && (
        <ImageCropModal
          file={photoFile}
          title={`Update photo · ${teacher.name}`}
          busy={photoBusy}
          error={photoError}
          onCancel={() => {
            if (!photoBusy) {
              setPhotoFile(null);
              setPhotoError("");
            }
          }}
          onConfirm={async ({ dataUrl }) => {
            setPhotoBusy(true);
            setPhotoError("");
            try {
              await transaction((draftDb) => {
                const actor = requireStaffManager(draftDb);
                const rec = (draftDb.teachers || []).find(
                  (t) => t.id === teacher.id,
                );
                if (!rec) throw Error("Teacher record not found.");
                const before = { photo: rec.photo || "" };
                rec.photo = dataUrl;
                rec.updatedAt = new Date().toISOString();
                audit(
                  draftDb,
                  actor,
                  "Updated teacher photo",
                  "teachers",
                  rec.id,
                  before,
                  { photo: rec.photo },
                  "Updated from Teacher Profile modal",
                );
              });
              notify("Teacher profile photo updated");
              setPhotoFile(null);
            } catch (err) {
              setPhotoError(err.message || "Could not update photo");
            } finally {
              setPhotoBusy(false);
            }
          }}
        />
      )}
    </Modal>
  );
}
