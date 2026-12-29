import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  IdCard,
  IndianRupee,
  UserRound,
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
import { computeStudentFeeAccount } from "../../shared/services/clerkFeeService.js";
import { downloadPdfDocument } from "../../shared/utils/exportUtils.js";
import { formatINR } from "../../shared/utils/moneyUtils.js";
import { displayDate } from "../../shared/utils/dates.js";
import { useToast } from "../../shared/context/ToastContext.jsx";

const TABS = [
  "Overview",
  "Marks & Results",
  "Fees",
  "Attendance",
  "Certificates & TC",
  "History",
];

export function StudentOverviewModal({ db, student, onClose }) {
  const [tab, setTab] = useState("Overview");
  const [tcConfirmOpen, setTcConfirmOpen] = useState(false);
  const { notify } = useToast();
  const navigate = useNavigate();

  const schoolName = db.settings?.schoolName || "Mother Teresa Academy";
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
    await recordExport("students", 1, "ID card");
    downloadPdfDocument(`id-card-${student.admission || student.id}.pdf`, {
      title: schoolName,
      subtitle: "Student Identification Card",
      watermark: schoolName.toUpperCase(),
      lines: [
        `Name: ${student.name}`,
        `Student ID: ${student.studentId || student.phone || "—"}`,
        `Admission No.: ${student.admission || "—"}`,
        `Class & Section: ${clsText}`,
        `Date of Birth: ${student.dob ? displayDate(student.dob) : "—"}`,
        `Father / Guardian: ${student.fatherName || student.guardianName || "—"}`,
        `Phone: ${student.phone || "—"}`,
        `Address: ${student.address || "—"}`,
      ],
    });
    notify("ID Card PDF downloaded");
  }

  async function downloadCharacterCertificate() {
    await recordExport("students", 1, "Character Certificate");
    downloadPdfDocument(`character-cert-${student.admission || student.id}.pdf`, {
      title: schoolName,
      subtitle: "Character Certificate",
      watermark: schoolName.toUpperCase(),
      lines: [
        `This is to certify that ${student.name},`,
        `Son/Daughter of ${student.fatherName || student.guardianName || "—"},`,
        `Admission No. ${student.admission || "—"}, Class ${clsText},`,
        `has been a bonafide student of ${schoolName}.`,
        `To the best of our knowledge, the student bears a good moral character.`,
        `Date of Issue: ${displayDate(new Date().toISOString().slice(0, 10))}`,
      ],
    });
    notify("Character Certificate PDF downloaded");
  }

  async function downloadTransferCertificate() {
    await recordExport("students", 1, "Transfer Certificate");
    downloadPdfDocument(`tc-${student.admission || student.id}.pdf`, {
      title: schoolName,
      subtitle: "Transfer Certificate (TC)",
      watermark: schoolName.toUpperCase(),
      lines: [
        `Student Name: ${student.name}`,
        `Father / Guardian: ${student.fatherName || student.guardianName || "—"}`,
        `Mother's Name: ${student.motherName || "—"}`,
        `Admission No.: ${student.admission || "—"}`,
        `Student ID: ${student.studentId || student.phone || "—"}`,
        `Class & Section: ${clsText}`,
        `Date of Birth: ${student.dob ? displayDate(student.dob) : "—"}`,
        `Fee Clearance Status: ${hasPendingFees ? `PENDING (${formatINR(feeAccount.balancePaise)})` : "Cleared (No Dues)"}`,
        `Date of Issue: ${displayDate(new Date().toISOString().slice(0, 10))}`,
      ],
    });
    setTcConfirmOpen(false);
    notify("Transfer Certificate PDF downloaded");
  }

  function handleTcClick() {
    if (hasPendingFees) {
      setTcConfirmOpen(true);
    } else {
      downloadTransferCertificate();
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
    <Modal title={`Student Profile · ${student.name}`} onClose={onClose} variant="wide">
      <div className="student-360-body" style={{ display: "grid", gap: 16 }}>
        {/* Header */}
        <div className="student-360-hero">
          <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
            <div className="student-360-avatar">
              <StudentAvatar
                name={student.name}
                index={student.roll || 0}
                photo={student.photo}
                photoId={student.photoId}
              />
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
          <div className="actions" style={{ gap: 8, flexWrap: "nowrap" }}>
            <Button
              icon={IdCard}
              title="Download ID Card"
              aria-label="Download ID Card"
              onClick={downloadIdCard}
            >
              ID Card
            </Button>
            <Button kind="primary" icon={ExternalLink} onClick={openStudentPortal}>
              Open Student Portal
            </Button>
          </div>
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

        {/* Overview */}
        {tab === "Overview" && (
          <div style={{ display: "grid", gap: 12 }}>
            <Panel title="Personal & Guardian Information" icon={UserRound}>
              <dl className="admin-details padded">
                <div><dt>Full Name</dt><dd>{student.name || "—"}</dd></div>
                <div><dt>Student ID (Mobile)</dt><dd>{student.studentId || student.phone || "—"}</dd></div>
                <div><dt>Admission No.</dt><dd>{student.admission || "—"}</dd></div>
                <div><dt>Class & Section</dt><dd>{clsText}</dd></div>
                <div><dt>Date of Birth</dt><dd>{student.dob ? displayDate(student.dob) : "—"}</dd></div>
                <div><dt>Gender</dt><dd>{student.gender || "—"}</dd></div>
                <div><dt>Blood Group</dt><dd>{student.bloodGroup || "—"}</dd></div>
                <div><dt>Father&apos;s Name</dt><dd>{student.fatherName || "—"}</dd></div>
                <div><dt>Mother&apos;s Name</dt><dd>{student.motherName || "—"}</dd></div>
                <div><dt>Guardian</dt><dd>{student.guardianName || guardians[0]?.guardianName || "—"}</dd></div>
                <div><dt>Email</dt><dd>{student.email || "—"}</dd></div>
                <div><dt>Address</dt><dd>{student.address || "—"}</dd></div>
                <div><dt>Transport</dt><dd>{student.transport || "No"}</dd></div>
                <div><dt>Fee Category</dt><dd>{student.feeCategory || "Regular"}</dd></div>
              </dl>
            </Panel>
          </div>
        )}

        {/* Marks & Results */}
        {tab === "Marks & Results" && (
          <Panel title="Examinations, Marks & Results">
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
                          return (
                            <tr key={r.id}>
                              <td>{exam?.name || r.examName || r.examId}</td>
                              <td>{r.totalObtained ?? "—"}/{r.totalMax ?? "—"}</td>
                              <td>{r.percentage != null ? `${r.percentage}%` : "—"}</td>
                              <td>{r.grade || "—"}</td>
                              <td><StatusBadge status={r.resultStatus || (r.published ? "Published" : "Draft")} /></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {marks.length > 0 && (
                <div>
                  <strong style={{ display: "block", marginBottom: 6 }}>Subject-wise Marks</strong>
                  <div className="table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Exam</th>
                          <th>Subject</th>
                          <th>Scores</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {marks.map((m) => {
                          const exam = (db.examinations || []).find((e) => e.id === m.examId);
                          const subj = (db.subjects || []).find((s) => s.id === m.subjectId);
                          return (
                            <tr key={m.id}>
                              <td>{exam?.name || m.examId}</td>
                              <td>{subj?.name || m.subjectId}</td>
                              <td>{m.scores ? Object.values(m.scores).join(" / ") : "—"}</td>
                              <td><StatusBadge status={m.examStatus || "Present"} /></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {!results.length && !marks.length && (
                <p className="muted" style={{ margin: 0 }}>No marks or examination results recorded yet.</p>
              )}
            </div>
          </Panel>
        )}

        {/* Fees */}
        {tab === "Fees" && (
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
        {tab === "Certificates & TC" && (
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
                <div className="student-360-doc-card">
                  <div style={{ display: "grid", gap: 4 }}>
                    <strong style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <FileText size={17} /> Character Certificate
                    </strong>
                    <small className="muted">Official bonafide and character certificate PDF.</small>
                  </div>
                  <Button icon={Download} onClick={downloadCharacterCertificate}>
                    Download Certificate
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

      {tcConfirmOpen && (
        <Modal
          title="Fees Pending Warning"
          onClose={() => setTcConfirmOpen(false)}
        >
          <div style={{ display: "grid", gap: 12 }}>
            <div
              style={{
                padding: 12,
                borderRadius: 10,
                background: "#fef2f2",
                border: "1px solid #dc2626",
                color: "#991b1b",
                display: "flex",
                gap: 8,
                alignItems: "flex-start",
                fontWeight: 600,
              }}
            >
              <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                {student.name} has pending fees of{" "}
                <strong>{formatINR(feeAccount.balancePaise)}</strong>!
                Are you sure you want to download the Transfer Certificate (TC) before clearing dues?
              </span>
            </div>
            <div className="actions between">
              <Button onClick={() => setTcConfirmOpen(false)}>Cancel</Button>
              <Button
                onClick={downloadTransferCertificate}
                style={{
                  background: "#dc2626",
                  color: "#ffffff",
                  borderColor: "#dc2626",
                }}
              >
                Download TC Anyway
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </Modal>
  );
}
