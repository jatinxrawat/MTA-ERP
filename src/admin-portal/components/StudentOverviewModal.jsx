import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Archive,
  Award,
  Camera,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  IdCard,
  IndianRupee,
  MessageSquare,
  Pencil,
  Phone,
  Save,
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
import { authService } from "../../shared/services/authService.js";
import { recordExport } from "../../shared/services/adminService.js";
import { recordIdCardGeneration } from "../../shared/services/clerkOperationsService.js";
import { audit, transaction } from "../../shared/database/database.js";
import { requireAdmin, sessionFor } from "../../shared/services/authService.js";
import { computeStudentFeeAccount } from "../../shared/services/clerkFeeService.js";
import { normalizeParentPhone } from "../../shared/utils/phoneUtils.js";
import {
  generateOfficialSingleIdCardPdf,
  generateOfficialCharacterCertificatePdf,
  generateOfficialTransferCertificatePdf,
} from "../../shared/utils/academyDocumentsPdf.js";
import { formatINR } from "../../shared/utils/moneyUtils.js";
import { displayDate, today } from "../../shared/utils/dates.js";
import { useToast } from "../../shared/context/ToastContext.jsx";
import { ImageCropModal } from "../../shared/components/ImageCropModal.jsx";
import { PendingFeeCertModal } from "../../shared/components/PendingFeeCertModal.jsx";
import { StudentFeeTrackerCard } from "../../shared/components/StudentFeeTrackerCard.jsx";
import { updateOfficialStudentPhoto } from "../../shared/services/studentPhotoService.js";
import { isFirebaseConfigured, getFirestoreDb } from "../../config/firebase/index.js";
import { deleteDoc, doc, serverTimestamp, setDoc } from "firebase/firestore";
import { normalizeStudentMobile } from "../../shared/utils/studentId.js";

const TABS = [
  "Overview",
  "Marks & Results",
  "Fees",
  "Attendance",
  "Certificates & TC",
  "History",
];

export function StudentOverviewModal({ db, student: initialStudent, readOnly = false, onClose }) {
  const student = useMemo(
    () => (db?.students || []).find((s) => s.id === initialStudent?.id) || initialStudent,
    [db?.students, initialStudent],
  );
  const [tab, setTab] = useState("Overview");
  const [pendingDocConfirm, setPendingDocConfirm] = useState(null);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [editingInfo, setEditingInfo] = useState(false);
  const [infoForm, setInfoForm] = useState({});
  const [infoBusy, setInfoBusy] = useState(false);
  const [leftModalOpen, setLeftModalOpen] = useState(false);
  const [leftReason, setLeftReason] = useState("");
  const [leftDate, setLeftDate] = useState(today());
  const [leftBusy, setLeftBusy] = useState(false);

  const isLeftOrArchived = ["Left School", "Archived", "Withdrawn", "Inactive", "TC Issued"].includes(
    student.status,
  );

  async function handleUpdateStudentExitStatus(nextStatus) {
    setLeftBusy(true);
    try {
      await transaction((draftDb) => {
        const actor = sessionFor(draftDb);
        if (!actor || !["admin", "clerk"].includes(actor.role)) {
          throw new Error("Admin or clerk sign-in required.");
        }
        const rec = (draftDb.students || []).find((s) => s.id === student.id);
        if (!rec) throw new Error("Student record not found.");
        const before = structuredClone(rec);
        rec.status = nextStatus;
        if (nextStatus === "Left School") {
          rec.leftDate = leftDate || today();
          rec.leftReason = leftReason.trim() || "Left school";
        } else {
          rec.leftDate = "";
          rec.leftReason = "";
        }
        rec.updatedAt = new Date().toISOString();
        const user = (draftDb.users || []).find(
          (u) => u.profileId === student.id && u.role === "student",
        );
        if (user) {
          user.status = nextStatus === "Active" ? "Active" : "Inactive";
          user.accountStatus = nextStatus === "Active" ? "Active" : "Disabled";
        }
        audit(
          draftDb,
          actor,
          nextStatus === "Active" ? "Reactivated student" : "Marked student as left school",
          "students",
          rec.id,
          before,
          rec,
        );
      });
      notify(
        nextStatus === "Active"
          ? `${student.name} reactivated`
          : `${student.name} moved to Archived / Left Students`,
      );
      setLeftModalOpen(false);
      setLeftReason("");
    } catch (err) {
      notify(err?.message || "Could not update student status.", true);
    } finally {
      setLeftBusy(false);
    }
  }
  const [editingResults, setEditingResults] = useState(false);
  const [resultDrafts, setResultDrafts] = useState({});
  const [resultsBusy, setResultsBusy] = useState(false);
  const { notify } = useToast();
  const navigate = useNavigate();

  const clsText = classLabel(db, student.classId);

  const guardians = useMemo(
    () => (db.guardianRelationships || []).filter((g) => g.studentId === student.id),
    [db.guardianRelationships, student.id],
  );

  const feeAccount = useMemo(() => {
    try {
      return computeStudentFeeAccount(db, student.id);
    } catch {
      return { totalPaise: 0, paidPaise: 0, balancePaise: 0, overduePaise: 0, instalments: [], payments: [] };
    }
  }, [db, student.id]);

  const hasPendingFees = (feeAccount?.balancePaise || 0) > 0;

  const marks = useMemo(
    () => (db.studentMarks || []).filter((m) => m.studentId === student.id),
    [db.studentMarks, student.id],
  );

  const results = useMemo(
    () => (db.examinationResults || []).filter((r) => r.studentId === student.id),
    [db.examinationResults, student.id],
  );

  const attendanceStats = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let total = 0;
    for (const reg of db.attendance || []) {
      if (reg.marks && Object.hasOwn(reg.marks, student.id)) {
        total += 1;
        const st = reg.marks[student.id];
        if (st === "Present") present += 1;
        else if (st === "Absent") absent += 1;
        else if (st === "Late") late += 1;
      }
    }
    const pct = total ? Math.round(((present + late) * 100) / total) : 100;
    return { present, absent, late, total, pct };
  }, [db.attendance, student.id]);

  const enrollments = useMemo(
    () => (db.studentEnrollments || []).filter((e) => e.studentId === student.id),
    [db.studentEnrollments, student.id],
  );

  const historyLogs = useMemo(
    () => (db.auditLogs || []).filter((a) => a.entityId === student.id),
    [db.auditLogs, student.id],
  );

  async function downloadIdCard() {
    try {
      await generateOfficialSingleIdCardPdf({
        db,
        student,
        classLabelText: clsText.replace(/^class\s+/i, ""),
      });
      if (sessionFor(db)?.role === "clerk") {
        recordIdCardGeneration({ kind: "Student", classId: student.classId, count: 1 }).catch(() => {});
      } else {
        recordExport("students", 1, "ID card").catch(() => {});
      }
      notify("ID Card PDF downloaded");
    } catch (error) {
      notify(error?.message || "Could not download ID card.", true);
    }
  }

  async function downloadCharacterCertificate() {
    if (sessionFor(db)?.role === "admin") {
      await recordExport("students", 1, "Character Certificate");
    }
    await generateOfficialCharacterCertificatePdf({
      student,
    });
    setPendingDocConfirm(null);
    notify("Character Certificate PDF downloaded");
  }

  function handleCharacterClick() {
    if (hasPendingFees) {
      setPendingDocConfirm("character");
    } else {
      downloadCharacterCertificate();
    }
  }

  async function downloadTransferCertificate() {
    if (sessionFor(db)?.role === "admin") {
      await recordExport("students", 1, "Transfer Certificate");
    }
    await generateOfficialTransferCertificatePdf({
      db,
      student,
      classLabelText: clsText.replace(/^class\s+/i, ""),
      hasPendingFees,
      attendanceStats,
    });
    setPendingDocConfirm(null);
    notify("Transfer Certificate PDF downloaded");
  }

  function handleTcClick() {
    if (hasPendingFees) {
      setPendingDocConfirm("tc");
    } else {
      downloadTransferCertificate();
    }
  }

  function startEditInfo() {
    setInfoForm({
      name: student.name || "",
      phone: student.phone || student.studentId || "",
      motherPhone: student.motherPhone || "",
      studentPhone: student.studentPhone || "",
      emergencyPhone: student.emergencyPhone || "",
      admission: student.admission || "",
      classId: student.classId || "",
      dob: student.dob || "",
      gender: student.gender || "",
      bloodGroup: student.bloodGroup || "",
      fatherName: student.fatherName || "",
      motherName: student.motherName || "",
      guardianName: student.guardianName || guardians[0]?.guardianName || "",
      email: student.email || "",
      address: student.address || "",
      transport: student.transport || "No",
      feeCategory: student.feeCategory || "Regular",
      category: student.category || "",
      aadhaarNumber: student.aadhaarNumber || "",
    });
    setEditingInfo(true);
  }

  async function saveInfoEdits() {
    const reqName = String(infoForm.name || "").trim();
    const reqPhone = String(infoForm.phone || "").trim();
    const reqClassId = String(infoForm.classId || "").trim();
    const reqGender = String(infoForm.gender || "").trim();
    const reqFather = String(infoForm.fatherName || "").trim();
    const reqMother = String(infoForm.motherName || "").trim();
    const missing = [];
    if (!reqName) missing.push("Full Name");
    if (!reqPhone) missing.push("Father's Mobile Number (Student ID)");
    if (!reqClassId) missing.push("Class");
    if (!reqGender) missing.push("Gender");
    if (!reqFather) missing.push("Father's Name");
    if (!reqMother) missing.push("Mother's Name");
    if (missing.length) {
      notify(`Please fill mandatory fields: ${missing.join(", ")}`, true);
      return;
    }
    setInfoBusy(true);
    let mobileSync = null;
    try {
      await transaction((draftDb) => {
        const actor = requireAdmin(draftDb);
        const rec = (draftDb.students || []).find((s) => s.id === student.id);
        if (!rec) throw Error("Student record not found.");
        const before = structuredClone(rec);
        const cleanName = reqName;
        const cleanPhone = reqPhone;
        const prevMobile = normalizeStudentMobile(rec.studentId || rec.phone);
        const nextMobile = normalizeStudentMobile(cleanPhone);

        rec.name = cleanName;
        rec.phone = cleanPhone;
        rec.motherPhone = String(infoForm.motherPhone || "").trim();
        rec.studentPhone = String(infoForm.studentPhone || "").trim();
        rec.emergencyPhone = String(infoForm.emergencyPhone || "").trim();
        rec.mobile = cleanPhone;
        if (nextMobile) {
          rec.studentId = nextMobile;
          const u = (draftDb.users || []).find(
            (x) => x.profileId === rec.id && x.role === "student",
          );
          if (u) {
            if (nextMobile !== prevMobile) {
              u.studentId = nextMobile;
              u.loginId = nextMobile;
            }
            if (u.id && u.authEmail) {
              mobileSync = {
                uid: u.id,
                authEmail: String(u.authEmail).trim().toLowerCase(),
                oldMobile: prevMobile !== nextMobile ? prevMobile : "",
                newMobile: nextMobile,
              };
            }
          }
        }
        rec.admission = String(infoForm.admission || "").trim();
        const chosenCls = (draftDb.classes || []).find((c) => c.id === reqClassId);
        if (chosenCls) {
          rec.classId = chosenCls.id;
          rec.sectionId = chosenCls.sectionId || rec.sectionId || "";
        }
        rec.dob = String(infoForm.dob || "").trim();
        rec.gender = reqGender;
        rec.bloodGroup = String(infoForm.bloodGroup || "").trim();
        rec.fatherName = reqFather;
        rec.motherName = reqMother;
        rec.guardianName = String(infoForm.guardianName || "").trim();
        rec.email = String(infoForm.email || "").trim();
        rec.address = String(infoForm.address || "").trim();
        rec.transport = infoForm.transport === "Yes" ? "Yes" : "No";
        rec.feeCategory = String(infoForm.feeCategory || "Regular").trim();
        rec.category = String(infoForm.category || "").trim();
        rec.aadhaarNumber = String(infoForm.aadhaarNumber || "").trim();
        rec.updatedAt = new Date().toISOString();

        // Keep primary guardian link in sync if present
        const primaryGuardian = (draftDb.studentGuardians || []).find(
          (g) => g.studentId === rec.id,
        );
        if (primaryGuardian) {
          primaryGuardian.guardianName = rec.guardianName || rec.fatherName || primaryGuardian.guardianName;
          primaryGuardian.fatherName = rec.fatherName;
          primaryGuardian.motherName = rec.motherName;
          if (cleanPhone) primaryGuardian.phone = cleanPhone;
          primaryGuardian.updatedAt = rec.updatedAt;
        }

        audit(
          draftDb,
          actor,
          "Updated student profile",
          "students",
          rec.id,
          before,
          rec,
          "Updated personal & guardian info from Student Profile modal",
        );
      });
      if (mobileSync && isFirebaseConfigured()) {
        try {
          const firestore = getFirestoreDb();
          await setDoc(
            doc(firestore, "usernames", mobileSync.newMobile),
            {
              uid: mobileSync.uid,
              authEmail: mobileSync.authEmail,
              loginId: mobileSync.newMobile,
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          );
          if (mobileSync.oldMobile && mobileSync.oldMobile !== mobileSync.newMobile) {
            await deleteDoc(doc(firestore, "usernames", mobileSync.oldMobile)).catch(() => {});
          }
        } catch {
          // Keep edit saved even if lookup cleanup fails
        }
      }
      setEditingInfo(false);
      notify("Student details updated successfully");
    } catch (err) {
      console.error("saveInfoEdits failed:", err);
      notify(err.message || "Could not save student details", true);
    } finally {
      setInfoBusy(false);
    }
  }

  function startEditResults() {
    const drafts = {};
    for (const r of results) {
      drafts[r.id] = {
        totalObtained: r.totalObtained ?? "",
        totalMax: r.totalMax ?? "",
        percentage: r.percentage ?? "",
        grade: r.grade || "",
        resultStatus: r.resultStatus || (r.published ? "Published" : "Draft"),
      };
    }
    setResultDrafts(drafts);
    setEditingResults(true);
  }

  async function saveResultEdits() {
    setResultsBusy(true);
    try {
      await transaction((draftDb) => {
        const actor = requireAdmin(draftDb);
        for (const [id, patch] of Object.entries(resultDrafts)) {
          const rec = (draftDb.examinationResults || []).find((r) => r.id === id);
          if (!rec) continue;
          const before = { ...rec };
          rec.totalObtained =
            patch.totalObtained === "" ? null : Number(patch.totalObtained);
          rec.totalMax = patch.totalMax === "" ? null : Number(patch.totalMax);
          rec.percentage =
            patch.percentage === "" ? null : Number(patch.percentage);
          rec.grade = String(patch.grade || "").trim();
          rec.resultStatus = patch.resultStatus || rec.resultStatus;
          rec.published = patch.resultStatus === "Published";
          audit(
            draftDb,
            actor,
            "Updated student result",
            "examinationResults",
            rec.id,
            before,
            rec,
            "Edited from Student Profile modal",
          );
        }
      });
      setEditingResults(false);
      notify("Examination results updated successfully");
    } catch (err) {
      notify(err.message || "Could not update results", true);
    } finally {
      setResultsBusy(false);
    }
  }

  async function openStudentPortal() {
    try {
      await authService.openPlaceholder("student", student.id);
      onClose();
      navigate("/student/dashboard");
    } catch (err) {
      notify(err.message, true);
    }
  }

  return (
    <Modal
      title={`Student Profile · ${student.name}`}
      onClose={onClose}
      variant="wide"
      allowFullScreen
    >
      <div className="student-360-body" style={{ display: "grid", gap: 16 }}>
        {/* Header */}
        <div className="student-360-hero">
          <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
            <div className="student-360-avatar" style={{ position: "relative" }}>
              <StudentAvatar
                name={student.name}
                index={student.roll || 0}
                photo={student.photo}
                photoId={student.photoId}
              />
              {!readOnly && (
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
              )}
            </div>
            <div style={{ display: "grid", gap: 4 }}>
              <strong style={{ fontSize: 22 }}>{student.name}</strong>
              <small className="muted" style={{ fontSize: 13.5 }}>
                {clsText} · ID: <strong>{student.studentId || student.phone || "—"}</strong> · Adm:{" "}
                <strong>{student.admission || "—"}</strong>
              </small>
              <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                <StatusBadge status={student.status || "Active"} />
                {hasPendingFees ? (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 12,
                      fontWeight: 600,
                      padding: "2px 8px",
                      borderRadius: 99,
                      background: "#fef2f2",
                      color: "#b91c1c",
                      border: "1px solid #fecaca",
                    }}
                  >
                    <AlertTriangle size={12} /> Fees Pending: {formatINR(feeAccount.balancePaise)}
                  </span>
                ) : (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 12,
                      fontWeight: 600,
                      padding: "2px 8px",
                      borderRadius: 99,
                      background: "#f0fdf4",
                      color: "#15803d",
                      border: "1px solid #bbf7d0",
                    }}
                  >
                    <CheckCircle2 size={12} /> No Fee Dues
                  </span>
                )}
              </div>
            </div>
          </div>
          {!readOnly && (
          <div className="actions" style={{ gap: 8, flexWrap: "nowrap" }}>
            <Button
              icon={IdCard}
              title="Download ID Card"
              aria-label="Download ID Card"
              onClick={downloadIdCard}
            >
              ID Card
            </Button>
            {isLeftOrArchived ? (
              <Button
                disabled={leftBusy}
                onClick={() => handleUpdateStudentExitStatus("Active")}
              >
                Reactivate
              </Button>
            ) : (
              <Button
                icon={Archive}
                onClick={() => {
                  setLeftReason("");
                  setLeftDate(today());
                  setLeftModalOpen(true);
                }}
              >
                Left School
              </Button>
            )}
            <Button kind="primary" icon={ExternalLink} onClick={openStudentPortal}>
              Open Student Portal
            </Button>
          </div>
          )}
        </div>

        {/* Quick KPI Summary */}
        <div className="student-360-stats">
          <div className="student-360-stat">
            <small>Attendance</small>
            <strong style={{ color: "#2563eb" }}>{attendanceStats.pct}%</strong>
            <small>{attendanceStats.present}/{attendanceStats.total} days present</small>
          </div>
          <div className="student-360-stat">
            <small>Fees Paid</small>
            <strong style={{ color: "#15803d" }}>{formatINR(feeAccount.paidPaise || 0)}</strong>
            <small>of {formatINR(feeAccount.totalPaise || 0)}</small>
          </div>
          <div
            className="student-360-stat"
            style={{ borderLeftColor: "#dc2626" }}
          >
            <small>Pending Fees</small>
            <strong style={{ color: "#dc2626" }}>
              {formatINR(feeAccount.balancePaise || 0)}
            </strong>
            <small>{hasPendingFees ? "Clear before TC" : "All dues cleared"}</small>
          </div>
          <div className="student-360-stat">
            <small>Exam Results</small>
            <strong style={{ color: "#2563eb" }}>{results.length}</strong>
            <small>{marks.length} subject mark entries</small>
          </div>
        </div>

        {/* Tabs */}
        <div className="student-360-tabs" role="tablist">
          {TABS.filter((t) => !(readOnly && t === "Certificates & TC")).map((t) => (
            <Button
              key={t}
              kind={tab === t ? "primary" : undefined}
              onClick={() => setTab(t)}
            >
              {t}
            </Button>
          ))}
        </div>

        {/* Overview */}
        {tab === "Overview" && (
          <div style={{ display: "grid", gap: 12 }}>
            <Panel
              title="Personal & Guardian Information"
              icon={UserRound}
              action={
                readOnly ? null : !editingInfo ? (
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
                  <div><dt>Full Name <span style={{ color: "#dc2626" }}>*</span></dt><dd>{student.name || "—"}</dd></div>
                  <div>
                    <dt>Father's Mobile Number <span style={{ color: "#dc2626" }}>*</span></dt>
                    <dd style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span>{student.phone || student.studentId || "—"}</span>
                      {(() => {
                        const p = normalizeParentPhone(student.phone || "");
                        if (!p.telUrl && !p.whatsappUrl) return null;
                        return (
                          <span style={{ display: "inline-flex", gap: 6 }}>
                            {p.telUrl && (
                              <a href={p.telUrl} className="btn" style={{ padding: "2px 8px", minHeight: 26, fontSize: 12 }}>
                                <Phone size={12} /> Call
                              </a>
                            )}
                            {p.whatsappUrl && (
                              <a href={p.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn" style={{ padding: "2px 8px", minHeight: 26, fontSize: 12 }}>
                                <MessageSquare size={12} /> WhatsApp
                              </a>
                            )}
                          </span>
                        );
                      })()}
                    </dd>
                  </div>
                  <div><dt>Mother's Mobile Number</dt><dd>{student.motherPhone || "—"}</dd></div>
                  <div><dt>Student Mobile Number</dt><dd>{student.studentPhone || "—"}</dd></div>
                  <div><dt>Emergency / Additional Number</dt><dd>{student.emergencyPhone || "—"}</dd></div>
                  <div><dt>Admission No.</dt><dd>{student.admission || "—"}</dd></div>
                  <div><dt>Class & Section <span style={{ color: "#dc2626" }}>*</span></dt><dd>{clsText}</dd></div>
                  <div><dt>Date of Birth</dt><dd>{student.dob ? displayDate(student.dob) : "—"}</dd></div>
                  <div><dt>Gender <span style={{ color: "#dc2626" }}>*</span></dt><dd>{student.gender || "—"}</dd></div>
                  <div><dt>Blood Group</dt><dd>{student.bloodGroup || "—"}</dd></div>
                  <div><dt>Father&apos;s Name <span style={{ color: "#dc2626" }}>*</span></dt><dd>{student.fatherName || "—"}</dd></div>
                  <div><dt>Mother&apos;s Name <span style={{ color: "#dc2626" }}>*</span></dt><dd>{student.motherName || "—"}</dd></div>
                  <div><dt>Guardian</dt><dd>{student.guardianName || guardians[0]?.guardianName || "—"}</dd></div>
                  <div><dt>Email</dt><dd>{student.email || "—"}</dd></div>
                  <div><dt>Address</dt><dd>{student.address || "—"}</dd></div>
                  <div><dt>Transport</dt><dd>{student.transport || "No"}</dd></div>
                  <div><dt>Fee Category</dt><dd>{student.feeCategory || "Regular"}</dd></div>
                  <div><dt>Category</dt><dd>{student.category || "—"}</dd></div>
                  <div><dt>Aadhaar Number</dt><dd>{student.aadhaarNumber || "—"}</dd></div>
                </dl>
              ) : (
                <div className="admin-details padded" style={{ gap: 12 }}>
                  {[
                    ["Full Name", "name", "text", null, true],
                    ["Father's Mobile Number (Student ID)", "phone", "text", null, true],
                    ["Mother's Mobile Number", "motherPhone", "tel", null, false],
                    ["Student Mobile Number", "studentPhone", "tel", null, false],
                    ["Emergency / Additional Number", "emergencyPhone", "tel", null, false],
                    ["Admission No.", "admission", "text"],
                    [
                      "Class & Section",
                      "classId",
                      "class-select",
                      (db.classes || []).filter((c) => c.status !== "Archived"),
                      true,
                    ],
                    ["Date of Birth", "dob", "date"],
                    ["Gender", "gender", "select", ["", "Male", "Female", "Other"], true],
                    ["Blood Group", "bloodGroup", "text"],
                    ["Father's Name", "fatherName", "text", null, true],
                    ["Mother's Name", "motherName", "text", null, true],
                    ["Guardian", "guardianName", "text"],
                    ["Email", "email", "email"],
                    ["Address", "address", "text"],
                    ["Transport", "transport", "select", ["No", "Yes"]],
                    ["Fee Category", "feeCategory", "text"],
                    ["Category", "category", "select", ["", "General", "OBC", "SC", "ST", "EWS"]],
                    ["Aadhaar Number", "aadhaarNumber", "text"],
                  ].map(([label, key, type, opts, isRequired]) => (
                    <label key={key} style={{ display: "grid", gap: 4, fontSize: 12, fontWeight: 600 }}>
                      <span className="muted">
                        {label}
                        {isRequired && <span style={{ color: "#dc2626", marginLeft: 3 }}>*</span>}
                      </span>
                      {type === "class-select" ? (
                        <select
                          value={infoForm[key] ?? ""}
                          required={Boolean(isRequired)}
                          onChange={(e) =>
                            setInfoForm((prev) => ({ ...prev, [key]: e.target.value }))
                          }
                          style={{ minHeight: 36, padding: "6px 10px", fontSize: 13 }}
                        >
                          <option value="">Select class...</option>
                          {opts.map((c) => (
                            <option key={c.id} value={c.id}>
                              {classLabel(db, c.id)}
                            </option>
                          ))}
                        </select>
                      ) : type === "select" ? (
                        <select
                          value={infoForm[key] ?? ""}
                          required={Boolean(isRequired)}
                          onChange={(e) =>
                            setInfoForm((prev) => ({ ...prev, [key]: e.target.value }))
                          }
                          style={{ minHeight: 36, padding: "6px 10px", fontSize: 13 }}
                        >
                          {opts.map((o) => (
                            <option key={o} value={o}>
                              {o || "—"}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type={type}
                          required={Boolean(isRequired)}
                          value={infoForm[key] ?? ""}
                          onChange={(e) =>
                            setInfoForm((prev) => ({ ...prev, [key]: e.target.value }))
                          }
                          style={{ minHeight: 36, padding: "6px 10px", fontSize: 13 }}
                        />
                      )}
                    </label>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        )}

        {/* Marks & Results */}
        {tab === "Marks & Results" && (
          <Panel
            title="Examinations, Marks & Results"
            action={
              !readOnly && results.length > 0 && (
                !editingResults ? (
                  <button
                    type="button"
                    onClick={startEditResults}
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
                      disabled={resultsBusy}
                      onClick={() => setEditingResults(false)}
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
                      disabled={resultsBusy}
                      onClick={saveResultEdits}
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
                        cursor: resultsBusy ? "wait" : "pointer",
                      }}
                    >
                      <Save size={13} /> {resultsBusy ? "Saving..." : "Save"}
                    </button>
                  </div>
                )
              )
            }
          >
            <div className="padded" style={{ display: "grid", gap: 12 }}>
              {results.length > 0 && (
                <div>
                  <strong style={{ display: "block", marginBottom: 6 }}>Published / Computed Results</strong>
                  <div className="table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Examination</th>
                          <th>Total</th>
                          <th>Percentage</th>
                          <th>Grade</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {results.map((r) => {
                          const exam = (db.examinations || []).find((e) => e.id === r.examId);
                          const draft = resultDrafts[r.id];
                          return (
                            <tr key={r.id}>
                              <td>{exam?.name || r.examName || r.examId}</td>
                              <td>
                                {editingResults && draft ? (
                                  <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                    <input
                                      type="number"
                                      value={draft.totalObtained}
                                      onChange={(e) =>
                                        setResultDrafts((prev) => ({
                                          ...prev,
                                          [r.id]: { ...prev[r.id], totalObtained: e.target.value },
                                        }))
                                      }
                                      style={{ width: 64, minHeight: 30, padding: "2px 6px", fontSize: 12 }}
                                    />
                                    <span>/</span>
                                    <input
                                      type="number"
                                      value={draft.totalMax}
                                      onChange={(e) =>
                                        setResultDrafts((prev) => ({
                                          ...prev,
                                          [r.id]: { ...prev[r.id], totalMax: e.target.value },
                                        }))
                                      }
                                      style={{ width: 64, minHeight: 30, padding: "2px 6px", fontSize: 12 }}
                                    />
                                  </div>
                                ) : (
                                  `${r.totalObtained ?? "—"}/${r.totalMax ?? "—"}`
                                )}
                              </td>
                              <td>
                                {editingResults && draft ? (
                                  <input
                                    type="number"
                                    step="0.01"
                                    value={draft.percentage}
                                    onChange={(e) =>
                                      setResultDrafts((prev) => ({
                                        ...prev,
                                        [r.id]: { ...prev[r.id], percentage: e.target.value },
                                      }))
                                    }
                                    style={{ width: 72, minHeight: 30, padding: "2px 6px", fontSize: 12 }}
                                  />
                                ) : (
                                  r.percentage != null ? `${r.percentage}%` : "—"
                                )}
                              </td>
                              <td>
                                {editingResults && draft ? (
                                  <input
                                    type="text"
                                    value={draft.grade}
                                    onChange={(e) =>
                                      setResultDrafts((prev) => ({
                                        ...prev,
                                        [r.id]: { ...prev[r.id], grade: e.target.value },
                                      }))
                                    }
                                    style={{ width: 56, minHeight: 30, padding: "2px 6px", fontSize: 12 }}
                                  />
                                ) : (
                                  r.grade || "—"
                                )}
                              </td>
                              <td>
                                {editingResults && draft ? (
                                  <select
                                    value={draft.resultStatus}
                                    onChange={(e) =>
                                      setResultDrafts((prev) => ({
                                        ...prev,
                                        [r.id]: { ...prev[r.id], resultStatus: e.target.value },
                                      }))
                                    }
                                    style={{ minHeight: 30, padding: "2px 6px", fontSize: 12 }}
                                  >
                                    <option value="Draft">Draft</option>
                                    <option value="Published">Published</option>
                                  </select>
                                ) : (
                                  <StatusBadge status={r.resultStatus || (r.published ? "Published" : "Draft")} />
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {marks.length > 0 && (() => {
                const grouped = new Map();
                marks.forEach((m) => {
                  const exam = (db.examinations || []).find((e) => e.id === m.examId);
                  const cid = m.classId || exam?.classId || student.classId || "unknown";
                  const clsObj = (db.classes || []).find((c) => c.id === cid);
                  const secObj = clsObj ? (db.sections || []).find((s) => s.id === clsObj.sectionId) : null;
                  const label = clsObj
                    ? `${clsObj.name}${secObj?.name ? ` · ${secObj.name}` : ""}`
                    : "Unassigned Class";
                  if (!grouped.has(label)) grouped.set(label, []);
                  grouped.get(label).push({ m, exam });
                });
                return (
                  <div style={{ display: "grid", gap: 12 }}>
                    <strong style={{ display: "block" }}>Class-wise Subject Marks</strong>
                    {[...grouped.entries()].map(([clsTitle, rows]) => (
                      <div key={clsTitle} style={{ display: "grid", gap: 6 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "var(--brand, #1d4ed8)" }}>
                          {clsTitle}
                        </div>
                        <div className="table-wrap">
                          <table className="admin-table">
                            <thead>
                              <tr>
                                <th>Exam</th>
                                <th>Subject</th>
                                <th>Marks / Scores</th>
                                <th>Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {rows.map(({ m, exam }) => {
                                const subj = (db.subjects || []).find((s) => s.id === m.subjectId);
                                const scoreText =
                                  m.absent || m.examStatus === "Absent"
                                    ? "Absent"
                                    : m.totalMarks != null
                                      ? `${m.totalMarks}${m.maxMarks != null ? ` / ${m.maxMarks}` : ""}`
                                      : m.scores
                                        ? Object.values(m.scores).join(" / ")
                                        : "—";
                                return (
                                  <tr key={m.id}>
                                    <td>{exam?.name || m.examId}</td>
                                    <td>{subj?.name || m.subjectId}</td>
                                    <td>{scoreText}</td>
                                    <td><StatusBadge status={m.absent ? "Absent" : m.examStatus || "Present"} /></td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
              {!results.length && !marks.length && (
                <p className="muted" style={{ margin: 0 }}>No marks or examination results recorded yet.</p>
              )}
            </div>
          </Panel>
        )}

        {/* Fees */}
        {tab === "Fees" && (
          <div style={{ display: "grid", gap: 14 }}>
            <StudentFeeTrackerCard
              db={db}
              studentId={student.id}
              student={student}
              className={clsText}
            />
            <Panel title="Fees & Payment Summary" icon={IndianRupee}>
            <div className="padded" style={{ display: "grid", gap: 14 }}>
              {hasPendingFees && (
                <div
                  style={{
                    padding: "10px 14px",
                    borderRadius: 10,
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    color: "#991b1b",
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontWeight: 600,
                  }}
                >
                  <AlertTriangle size={18} />
                  Pending Fees: {formatINR(feeAccount.balancePaise)} — Please clear dues before issuing a Transfer Certificate.
                </div>
              )}
              <dl className="admin-details">
                <div><dt>Total Fees</dt><dd><strong>{formatINR(feeAccount.totalPaise || 0)}</strong></dd></div>
                <div><dt>Total Paid</dt><dd style={{ color: "#15803d", fontWeight: 700 }}>{formatINR(feeAccount.paidPaise || 0)}</dd></div>
                <div>
                  <dt>Pending Balance</dt>
                  <dd style={{ color: "#dc2626", fontWeight: 700 }}>
                    {formatINR(feeAccount.balancePaise || 0)}
                  </dd>
                </div>
              </dl>
              {(feeAccount.instalments || []).length > 0 && (
                <div>
                  <strong style={{ display: "block", marginBottom: 6 }}>Fee Structure & Instalments</strong>
                  <div className="table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Instalment</th>
                          <th>Due Date</th>
                          <th>Amount</th>
                          <th>Paid</th>
                          <th>Balance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {feeAccount.instalments.map((inst) => (
                          <tr key={inst.id}>
                            <td>{inst.title || inst.label || inst.name || "Instalment"}</td>
                            <td>{inst.dueDate ? displayDate(inst.dueDate) : "—"}</td>
                            <td>{formatINR(inst.amountPaise || 0)}</td>
                            <td>{formatINR(inst.paidPaise || 0)}</td>
                            <td style={{ color: inst.remainingPaise > 0 ? "#b91c1c" : "inherit", fontWeight: inst.remainingPaise > 0 ? 700 : 400 }}>
                              {formatINR(inst.remainingPaise || 0)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {(feeAccount.payments || []).length > 0 && (
                <div>
                  <strong style={{ display: "block", marginBottom: 6 }}>Payment History</strong>
                  <div className="table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Mode</th>
                          <th>Amount</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {feeAccount.payments.map((p) => (
                          <tr key={p.id}>
                            <td>{p.date ? displayDate(p.date) : "—"}</td>
                            <td>{p.mode || p.method || "—"}</td>
                            <td>{formatINR(p.amountPaise || 0)}</td>
                            <td><StatusBadge status={p.status || "Paid"} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {!(feeAccount.instalments || []).length && !(feeAccount.payments || []).length && (
                <p className="muted" style={{ margin: 0 }}>No fee assessments or payments recorded for this student yet.</p>
              )}
            </div>
          </Panel>
          </div>
        )}

        {/* Attendance */}
        {tab === "Attendance" && (
          <Panel title="Attendance Summary">
            <dl className="admin-details padded">
              <div><dt>Attendance Rate</dt><dd><strong>{attendanceStats.pct}%</strong></dd></div>
              <div><dt>Total Marked Days</dt><dd>{attendanceStats.total}</dd></div>
              <div><dt>Present</dt><dd style={{ color: "#15803d", fontWeight: 700 }}>{attendanceStats.present}</dd></div>
              <div><dt>Absent</dt><dd style={{ color: "#b91c1c", fontWeight: 700 }}>{attendanceStats.absent}</dd></div>
              <div><dt>Late</dt><dd>{attendanceStats.late}</dd></div>
            </dl>
          </Panel>
        )}

        {/* Certificates & TC */}
        {!readOnly && tab === "Certificates & TC" && (
          <Panel title="Certificates & ID Card Downloads" icon={Award}>
            <div className="padded" style={{ display: "grid", gap: 12 }}>
              {hasPendingFees ? (
                <div
                  style={{
                    padding: "12px 14px",
                    borderRadius: 10,
                    background: "#fef2f2",
                    border: "1px solid #dc2626",
                    color: "#991b1b",
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontWeight: 600,
                  }}
                >
                  <AlertTriangle size={18} />
                  Fees Pending ({formatINR(feeAccount.balancePaise)})! Downloading Transfer Certificate (TC) will show a confirmation warning.
                </div>
              ) : (
                <div
                  style={{
                    padding: "10px 14px",
                    borderRadius: 10,
                    background: "#f0fdf4",
                    border: "1px solid #86efac",
                    color: "#166534",
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontWeight: 600,
                  }}
                >
                  <CheckCircle2 size={18} />
                  All fees cleared — Transfer Certificate (TC) ready to download.
                </div>
              )}

              <div className="student-360-docs">
                <div className="student-360-doc-card">
                  <div style={{ display: "grid", gap: 4 }}>
                    <strong style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <IdCard size={17} /> Student ID Card
                    </strong>
                    <small className="muted">Printable identification card with photo and class details.</small>
                  </div>
                  <Button icon={Download} onClick={downloadIdCard}>
                    Download ID Card
                  </Button>
                </div>
                <div className={`student-360-doc-card${hasPendingFees ? " danger" : ""}`}>
                  <div style={{ display: "grid", gap: 4 }}>
                    <strong style={{ display: "flex", alignItems: "center", gap: 6, color: hasPendingFees ? "#991b1b" : "inherit" }}>
                      {hasPendingFees ? <AlertTriangle size={17} /> : <FileText size={17} />} Character Certificate
                    </strong>
                    <small style={{ color: hasPendingFees ? "#991b1b" : "var(--muted)" }}>
                      {hasPendingFees
                        ? `Fees pending (${formatINR(feeAccount.balancePaise)})! Warning shown before download.`
                        : "Official bonafide and character certificate PDF."}
                    </small>
                  </div>
                  <Button
                    icon={Download}
                    onClick={handleCharacterClick}
                    style={
                      hasPendingFees
                        ? { borderColor: "#dc2626", color: "#dc2626", background: "#fff" }
                        : undefined
                    }
                  >
                    {hasPendingFees ? "Download (Pending!)" : "Download Certificate"}
                  </Button>
                </div>
                <div className={`student-360-doc-card${hasPendingFees ? " danger" : ""}`}>
                  <div style={{ display: "grid", gap: 4 }}>
                    <strong style={{ display: "flex", alignItems: "center", gap: 6, color: hasPendingFees ? "#991b1b" : "inherit" }}>
                      {hasPendingFees ? <AlertTriangle size={17} /> : <Award size={17} />} Transfer Certificate (TC)
                    </strong>
                    <small style={{ color: hasPendingFees ? "#991b1b" : "var(--muted)" }}>
                      {hasPendingFees
                        ? `Fees pending (${formatINR(feeAccount.balancePaise)})! Warning shown before download.`
                        : "All dues cleared — ready to download."}
                    </small>
                  </div>
                  <Button
                    icon={Download}
                    onClick={handleTcClick}
                    style={
                      hasPendingFees
                        ? { borderColor: "#dc2626", color: "#dc2626", background: "#fff" }
                        : undefined
                    }
                  >
                    {hasPendingFees ? "Download TC (Pending!)" : "Download TC"}
                  </Button>
                </div>
              </div>
              <small className="muted">
                Note: Official TC and ID Card print templates can be customised later.
              </small>
            </div>
          </Panel>
        )}

        {/* History */}
        {tab === "History" && (
          <div style={{ display: "grid", gap: 12 }}>
            <Panel title="Enrollment History (Past & Current Classes)">
              <div className="padded" style={{ display: "grid", gap: 8 }}>
                {enrollments.map((en) => {
                  const ses = (db.academicSessions || []).find((s) => s.id === en.sessionId);
                  return (
                    <div
                      key={en.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        padding: "8px 10px",
                        border: "1px solid var(--border)",
                        borderRadius: 8,
                      }}
                    >
                      <span>
                        <strong>{classLabel(db, en.classId)}</strong> · Session {ses?.name || en.sessionId || "—"}
                      </span>
                      <StatusBadge status={en.status || "Active"} />
                    </div>
                  );
                })}
                {!enrollments.length && <p className="muted" style={{ margin: 0 }}>No enrollment history found.</p>}
              </div>
            </Panel>
            <Panel title="Activity & Record History">
              <div className="padded" style={{ display: "grid", gap: 6 }}>
                {historyLogs.slice(0, 25).map((log) => (
                  <div key={log.id} style={{ borderBottom: "1px solid var(--border)", paddingBottom: 6 }}>
                    <strong>{log.action}</strong>
                    {log.reason ? ` — ${log.reason}` : ""}
                    <div className="muted" style={{ fontSize: 12 }}>
                      {new Date(log.timestamp).toLocaleString("en-IN")}
                    </div>
                  </div>
                ))}
                {!historyLogs.length && <p className="muted" style={{ margin: 0 }}>No activity recorded yet.</p>}
              </div>
            </Panel>
          </div>
        )}
      </div>

      {!readOnly && (
        <PendingFeeCertModal
        open={Boolean(pendingDocConfirm)}
        studentName={student.name}
        documentLabel={
          pendingDocConfirm === "character"
            ? "Character Certificate"
            : "Transfer Certificate (TC)"
        }
        shortLabel={pendingDocConfirm === "character" ? "Certificate" : "TC"}
        feeAccount={feeAccount}
        onCancel={() => setPendingDocConfirm(null)}
        onConfirm={() => {
          if (pendingDocConfirm === "character") {
            downloadCharacterCertificate();
          } else {
            downloadTransferCertificate();
          }
        }}
      />
      )}
      {photoFile && (
        <ImageCropModal
          file={photoFile}
          title={`Update photo · ${student.name}`}
          busy={photoBusy}
          error={photoError}
          onCancel={() => {
            if (!photoBusy) {
              setPhotoFile(null);
              setPhotoError("");
            }
          }}
          onConfirm={async ({ blob, dataUrl }) => {
            setPhotoBusy(true);
            setPhotoError("");
            try {
              await updateOfficialStudentPhoto(student.id, {
                blob,
                dataUrl,
                reason: "Updated official student photograph from Admin Profile",
              });
              notify("Student profile picture updated across all portals");
              setPhotoFile(null);
            } catch (err) {
              setPhotoError(err.message || "Could not update photograph.");
            } finally {
              setPhotoBusy(false);
            }
          }}
        />
      )}
      {leftModalOpen && (
        <Modal
          title={`Mark ${student.name} as Left School`}
          onClose={() => {
            if (!leftBusy) setLeftModalOpen(false);
          }}
        >
          <form
            style={{ display: "grid", gap: 12 }}
            onSubmit={(e) => {
              e.preventDefault();
              handleUpdateStudentExitStatus("Left School");
            }}
          >
            <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
              This will move the student to <strong>Archived &amp; Left Students</strong> and disable their portal login. Their fee dues, documents, and TC remain accessible.
            </p>
            <label className="field">
              <span>Leaving date</span>
              <input
                type="date"
                value={leftDate}
                onChange={(e) => setLeftDate(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Reason</span>
              <input
                required
                placeholder="e.g. Transferred to another school / Session completed"
                value={leftReason}
                onChange={(e) => setLeftReason(e.target.value)}
              />
            </label>
            <div className="actions" style={{ justifyContent: "flex-end" }}>
              <Button type="button" disabled={leftBusy} onClick={() => setLeftModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" kind="primary" disabled={leftBusy}>
                {leftBusy ? "Saving…" : "Confirm Left School"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </Modal>
  );
}
