import { useMemo, useState } from "react";
import { Award, Download, IdCard, Plus } from "lucide-react";
import {
  Button,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  Panel,
  SearchBar,
  StatusBadge,
  ThemeToggle,
} from "../../shared/components/ui/index.jsx";
import { PasswordForm } from "../../shared/components/PasswordForm.jsx";
import { PendingFeeCertModal } from "../../shared/components/PendingFeeCertModal.jsx";
import { WhatsAppLinksManager } from "../../shared/components/WhatsAppLinksManager.jsx";
import { WhatsAppAutomationPanel } from "../../shared/components/WhatsAppAutomationPanel.jsx";
import {
  generateCertificateViaClerk,
  publishNoticeViaClerk,
  recordClerkExport,
  recordIdCardGeneration,
  saveEventViaClerk,
} from "../../shared/services/clerkOperationsService.js";
import {
  computeOutstandingSummary,
  computeStudentFeeAccount,
} from "../../shared/services/clerkFeeService.js";
import {
  generateCertificatePdf,
  generateFeeReportPdf,
  generateIdCardsPdf,
} from "../../shared/utils/clerkPdfExport.js";
import { permissionLabel } from "../../shared/utils/clerkPermissions.js";
import {
  CLERK_NOTICE_AUDIENCES,
  isNoticeVisibleToClerk,
} from "../../shared/utils/noticeTargeting.js";
import { exportToCsv } from "../../shared/utils/exportUtils.js";
import { formatINR, formatINRAscii, paiseToRupeesNumber } from "../../shared/utils/moneyUtils.js";
import { displayDate, today } from "../../shared/utils/dates.js";
import { NOTICE_TYPES, noticeTypeMeta } from "../../shared/utils/noticeCategories.js";
import { useToast } from "../../shared/context/ToastContext.jsx";
import { classLabel, sessionLabel } from "../hooks/useClerkWorkspace.js";

const DEFAULT_CERTIFICATE_TEMPLATES = [
  { id: "tpl-bonafide", type: "Bonafide Certificate", requiresApproval: false },
  { id: "tpl-enrolment", type: "Student Enrolment Certificate", requiresApproval: false },
  { id: "tpl-character", type: "Character Certificate", requiresApproval: false },
  { id: "tpl-fee", type: "Fee Payment Certificate", requiresApproval: false },
  { id: "tpl-transfer", type: "Transfer Certificate", requiresApproval: true },
];

export function CertificatesPage({ workspace }) {
  const { db, sessionId, isPreview } = workspace;
  const { notify } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");
  const [pendingCertDownload, setPendingCertDownload] = useState(null);
  const certificateTemplates =
    (db.certificateTemplates || []).length > 0
      ? db.certificateTemplates
      : DEFAULT_CERTIFICATE_TEMPLATES;
  const [form, setForm] = useState({
    studentId: db.students?.[0]?.id || "",
    templateId: certificateTemplates[0]?.id || "",
    purpose: "",
  });

  const matchingStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return (db.students || [])
      .filter((s) => s.status !== "Archived")
      .filter(
        (s) =>
          !q ||
          [s.name, s.admission, s.studentId, s.phone]
            .join(" ")
            .toLowerCase()
            .includes(q),
      )
      .slice(0, q ? 20 : 8);
  }, [db.students, studentSearch]);

  function handleQuickStudentDownload(stu, typeLabel) {
    let feeAccount = null;
    try {
      feeAccount = computeStudentFeeAccount(db, stu.id);
    } catch {
      feeAccount = null;
    }
    const cert = {
      id: `quick-${stu.id}-${typeLabel.toLowerCase().replace(/\s+/g, "-")}`,
      studentId: stu.id,
      type: typeLabel,
      certificateNumber: `${typeLabel.slice(0, 2).toUpperCase()}-${stu.admission || stu.studentId || "DOC"}`,
      issuedDate: today(),
      purpose: "Issued from Clerk Certificates Desk",
      status: "Issued",
    };
    if ((feeAccount?.balancePaise || 0) > 0) {
      setPendingCertDownload({ cert, stu, tpl: null, feeAccount });
      return;
    }
    runCertificateDownload({ cert, stu, tpl: null });
  }

  async function runCertificateDownload({ cert, stu, tpl }) {
    await generateCertificatePdf({
      db,
      certificate: cert,
      student: stu,
      template: tpl,
      classLabelText: classLabel(db, stu.classId),
      sessionName: sessionLabel(db, cert.sessionId || sessionId),
    });
    setPendingCertDownload(null);
    notify("Certificate PDF downloaded");
  }

  function handleCertificateDownloadClick(cert, stu, tpl) {
    const isRestricted =
      /transfer/i.test(cert.type || "") || /character/i.test(cert.type || "");
    if (isRestricted && stu) {
      let feeAccount = null;
      try {
        feeAccount = computeStudentFeeAccount(db, stu.id);
      } catch {
        feeAccount = null;
      }
      if ((feeAccount?.balancePaise || 0) > 0) {
        setPendingCertDownload({ cert, stu, tpl, feeAccount });
        return;
      }
    }
    runCertificateDownload({ cert, stu, tpl });
  }

  return (
    <>
      <PageHeader
        title="School Certificates"
        subtitle="Generate Bonafide, Character and Fee certificates; Transfer Certificates route to Admin approval."
        action={
          !isPreview && (
            <Button kind="primary" icon={Award} onClick={() => setModalOpen(true)}>
              Generate Certificate
            </Button>
          )
        }
      />

      <Panel title="Quick Search & Download Student Certificates">
        <div className="padded" style={{ display: "grid", gap: 12 }}>
          <SearchBar
            value={studentSearch}
            onChange={setStudentSearch}
            placeholder="Search student name, admission no., student ID or phone"
          />
          {matchingStudents.map((stu) => {
            let feeAccount = null;
            try {
              feeAccount = computeStudentFeeAccount(db, stu.id);
            } catch {
              feeAccount = null;
            }
            const balance = feeAccount?.balancePaise || 0;
            const hasDue = balance > 0;
            return (
              <div
                key={stu.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: 12,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
                <div>
                  <strong>{stu.name}</strong>{" "}
                  <small className="muted">
                    ({stu.admission || stu.studentId || "—"}) · {classLabel(db, stu.classId)}
                  </small>
                  <div style={{ marginTop: 4 }}>
                    <StatusBadge tone={hasDue ? "red" : "green"}>
                      {hasDue ? `Fees Due: ${formatINR(balance)}` : "Fees Paid"}
                    </StatusBadge>
                  </div>
                </div>
                <div className="actions" style={{ flexWrap: "wrap", gap: 6 }}>
                  <Button
                    icon={Download}
                    onClick={() => handleQuickStudentDownload(stu, "Transfer Certificate")}
                  >
                    TC
                  </Button>
                  <Button
                    icon={Download}
                    onClick={() => handleQuickStudentDownload(stu, "Character Certificate")}
                  >
                    Character
                  </Button>
                  <Button
                    icon={Download}
                    onClick={() => handleQuickStudentDownload(stu, "Bonafide Certificate")}
                  >
                    Bonafide
                  </Button>
                </div>
              </div>
            );
          })}
          {!matchingStudents.length && (
            <EmptyState
              title="No matching students"
              body="Try another name, admission number, or phone."
            />
          )}
        </div>
      </Panel>

      <Panel title="Issued & Pending Certificates">
        <div className="padded" style={{ display: "grid", gap: 10 }}>
          {(db.certificateRecords || []).map((cert) => {
            const stu = db.students.find((s) => s.id === cert.studentId);
            const tpl = (db.certificateTemplates || []).find(
              (t) => t.id === cert.templateId,
            );
            return (
              <div
                key={cert.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: 12,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
                <div>
                  <strong>
                    {cert.type} · {stu?.name || "Student"} ({cert.certificateNumber || "Awaiting Approval"})
                  </strong>
                  <div className="muted" style={{ fontSize: 12 }}>
                    Purpose: {cert.purpose} · {cert.issuedDate ? displayDate(cert.issuedDate) : "Pending Admin Review"}
                  </div>
                </div>
                <div className="actions">
                  <StatusBadge status={cert.status} />
                  {cert.status === "Issued" && stu && (
                    <Button
                      icon={Download}
                      onClick={() => handleCertificateDownloadClick(cert, stu, tpl)}
                    >
                      Download PDF
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
          {(db.certificateRecords || []).length === 0 && (
            <EmptyState
              title="No certificates issued yet"
              body="Click Generate Certificate above to create a Bonafide, Character, Fee, or Transfer Certificate."
            />
          )}
        </div>
      </Panel>

      <PendingFeeCertModal
        open={Boolean(pendingCertDownload)}
        studentName={pendingCertDownload?.stu?.name}
        documentLabel={pendingCertDownload?.cert?.type || "Certificate"}
        shortLabel={
          /transfer/i.test(pendingCertDownload?.cert?.type || "") ? "TC" : "Certificate"
        }
        feeAccount={pendingCertDownload?.feeAccount}
        onCancel={() => setPendingCertDownload(null)}
        onConfirm={() => {
          if (pendingCertDownload) {
            runCertificateDownload(pendingCertDownload);
          }
        }}
      />

      {modalOpen && (
        <Modal title="Generate Certificate" onClose={() => setModalOpen(false)}>
          <form
            style={{ display: "grid", gap: 10 }}
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const rec = await generateCertificateViaClerk(form.studentId, form);
                notify(
                  rec.status === "Pending"
                    ? "Transfer Certificate queued for Super Admin approval"
                    : `Certificate issued (${rec.certificateNumber})`,
                );
                setModalOpen(false);
              } catch (err) {
                notify(err.message, true);
              }
            }}
          >
            <Field label="Student">
              <select
                value={form.studentId}
                onChange={(e) => setForm({ ...form, studentId: e.target.value })}
              >
                {(db.students || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.admission}) · {classLabel(db, s.classId)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Certificate Type">
              <select
                value={form.templateId}
                onChange={(e) => setForm({ ...form, templateId: e.target.value })}
              >
                {certificateTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.type} {t.requiresApproval ? "(Requires Admin Approval)" : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Purpose / Remarks *">
              <input
                required
                value={form.purpose}
                onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                placeholder="e.g. Scholarship / Passport application"
              />
            </Field>
            <Button type="submit" kind="primary">Issue Certificate</Button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function IdCardsPage({ workspace }) {
  const { db, sessionId, isPreview } = workspace;
  const { notify } = useToast();
  const [classId, setClassId] = useState("");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [downloading, setDownloading] = useState(false);

  const candidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (db.students || []).filter(
      (s) => s.status !== "Archived" && (!classId || s.classId === classId),
    );
    if (!q) return list;
    return list.filter((c) =>
      [c.name, c.admission, c.studentId, c.phone]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [db.students, classId, search]);

  const targetList = selectedIds.length
    ? candidates.filter((c) => selectedIds.includes(c.id))
    : candidates;

  const allVisibleSelected =
    candidates.length > 0 && candidates.every((c) => selectedIds.includes(c.id));

  async function handleDownload() {
    if (!targetList.length || downloading) return;
    setDownloading(true);
    try {
      await generateIdCardsPdf({
        db,
        entities: targetList,
        kind: "Student",
        sessionName: sessionLabel(db, sessionId),
      });
      if (!isPreview) {
        recordIdCardGeneration({
          kind: "Student",
          classId,
          count: targetList.length,
        }).catch(() => {});
      }
      notify(`Generated ${targetList.length} Student ID card(s) PDF`);
    } catch (err) {
      notify(err?.message || "Could not generate ID cards PDF.", true);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Printable Student ID Cards"
        subtitle="Generate single or class-wide multi-card A4 PDFs (8 student cards per sheet)."
        action={
          <Button
            kind="primary"
            icon={IdCard}
            disabled={!targetList.length || downloading}
            onClick={handleDownload}
          >
            {downloading
              ? "Generating PDF…"
              : `Download Student ID Cards PDF (${targetList.length})`}
          </Button>
        }
      />

      <Panel title="Select Students">
        <div className="padded" style={{ display: "grid", gap: 14 }}>
          <div className="clerk-form-grid">
            <Field label="Class Filter">
              <select
                value={classId}
                onChange={(e) => {
                  setClassId(e.target.value);
                  setSelectedIds([]);
                }}
              >
                <option value="">All classes</option>
                {(db.classes || []).map((c) => (
                  <option key={c.id} value={c.id}>{classLabel(db, c.id)}</option>
                ))}
              </select>
            </Field>
            <Field label="Search Student">
              <SearchBar
                value={search}
                onChange={setSearch}
                placeholder="Search student name, admission no. or phone"
              />
            </Field>
          </div>

          <div className="actions between" style={{ flexWrap: "wrap", gap: 8 }}>
            <small className="muted">
              {selectedIds.length
                ? `${selectedIds.length} selected for export`
                : `All ${candidates.length} listed profile(s) will be exported`}
            </small>
            <div className="actions">
              <Button
                type="button"
                disabled={!candidates.length || allVisibleSelected}
                onClick={() =>
                  setSelectedIds(candidates.map((c) => c.id))
                }
              >
                Select all ({candidates.length})
              </Button>
              <Button
                type="button"
                disabled={!selectedIds.length}
                onClick={() => setSelectedIds([])}
              >
                Clear
              </Button>
            </div>
          </div>

          {candidates.length ? (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",
                gap: 10,
              }}
            >
              {candidates.map((c) => {
                const checked = selectedIds.includes(c.id);
                const initials = String(c.name || "MT")
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w[0])
                  .join("")
                  .toUpperCase();
                return (
                  <label
                    key={c.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "10px 12px",
                      borderRadius: 10,
                      border: checked
                        ? "1px solid var(--brand, #1d4ed8)"
                        : "1px solid var(--border)",
                      background: checked ? "rgba(29, 78, 216, 0.06)" : "var(--card)",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setSelectedIds((prev) =>
                          e.target.checked
                            ? [...prev, c.id]
                            : prev.filter((x) => x !== c.id),
                        )
                      }
                    />
                    {c.photo ? (
                      <img
                        src={c.photo}
                        alt=""
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: "50%",
                          objectFit: "cover",
                          flexShrink: 0,
                        }}
                      />
                    ) : (
                      <span
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: "50%",
                          background: "var(--page)",
                          display: "grid",
                          placeItems: "center",
                          fontSize: 11,
                          fontWeight: 700,
                          flexShrink: 0,
                        }}
                      >
                        {initials}
                      </span>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: 13,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {c.name}
                      </div>
                      <small className="muted" style={{ display: "block", fontSize: 11.5 }}>
                        {c.admission || c.studentId || "—"}
                        {c.classId ? ` · ${classLabel(db, c.classId)}` : ""}
                      </small>
                    </div>
                  </label>
                );
              })}
            </div>
          ) : (
            <EmptyState
              title="No matching profiles"
              body="Try clearing the search or choosing another class."
            />
          )}
        </div>
      </Panel>
    </>
  );
}

export function NoticesPage({ workspace }) {
  const { db, sessionId, can, isPreview } = workspace;
  const { notify } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: "",
    category: "General Notice",
    audience: "All",
    targetClassId: "",
    priority: "Normal",
    body: "",
  });
  const visibleNotices = (db.notices || []).filter(isNoticeVisibleToClerk);
  const audienceIncludesStudents = ["All", "Students & Teachers", "Student"].includes(
    form.audience,
  );

  return (
    <>
      <PageHeader
        title="School Notices & Circulars"
        subtitle="Publish office notices synchronized immediately to Admin and Teacher dashboards."
        action={
          can("notices.publish") &&
          !isPreview && (
            <Button kind="primary" icon={Plus} onClick={() => setModalOpen(true)}>
              Publish Notice
            </Button>
          )
        }
      />

      <Panel title="Published Notices">
        <div className="padded" style={{ display: "grid", gap: 10 }}>
          {visibleNotices.map((n) => {
            const meta = noticeTypeMeta(n.category);
            const MetaIcon = meta.icon;
            return (
              <div
                key={n.id}
                style={{
                  border: "1px solid var(--border)",
                  borderLeft: `4px solid ${meta.color}`,
                  borderRadius: 10,
                  padding: 12,
                  display: "grid",
                  gap: 6,
                }}
              >
                <div className="actions between" style={{ flexWrap: "wrap", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "3px 9px",
                        borderRadius: 99,
                        fontSize: 11.5,
                        fontWeight: 700,
                        background: meta.bg,
                        color: meta.color,
                        border: `1px solid ${meta.border}`,
                      }}
                    >
                      <MetaIcon size={13} />
                      {n.category || meta.label}
                    </span>
                    <strong>{n.title}</strong>
                  </div>
                  <StatusBadge status={n.priority || "Normal"} />
                </div>
                <p style={{ margin: 0, fontSize: 13 }}>{n.body || n.description}</p>
                <small className="muted">
                  {displayDate(n.date || n.publishedDate)} · {n.sender || n.publishedBy || "School Office"} ·{" "}
                  {n.targetRole || n.audience || "All"}
                </small>
              </div>
            );
          })}
        </div>
      </Panel>

      {modalOpen && (
        <Modal title="Publish School Notice" onClose={() => setModalOpen(false)}>
          <form
            style={{ display: "grid", gap: 16 }}
            onSubmit={async (e) => {
              e.preventDefault();
              await publishNoticeViaClerk({
                ...form,
                targetRole: form.audience,
                targetClassId: audienceIncludesStudents ? form.targetClassId : "",
                sessionId,
              });
              notify("Notice published across selected portals");
              setForm({
                title: "",
                category: "General Notice",
                audience: "All",
                targetClassId: "",
                priority: "Normal",
                body: "",
              });
              setModalOpen(false);
            }}
          >
            <div style={{ display: "grid", gap: 8 }}>
              <small
                className="muted"
                style={{
                  fontWeight: 700,
                  fontSize: 11.2,
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                }}
              >
                Notice Type *
              </small>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
                  gap: 9,
                }}
              >
                {NOTICE_TYPES.map((nt) => {
                  const Icon = nt.icon;
                  const active = form.category === nt.key;
                  return (
                    <button
                      key={nt.key}
                      type="button"
                      onClick={() => setForm({ ...form, category: nt.key })}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 9,
                        padding: "9px 11px",
                        borderRadius: 10,
                        border: active ? `1.5px solid ${nt.color}` : "1px solid var(--border)",
                        background: active ? nt.bg : "var(--card)",
                        color: active ? nt.color : "var(--text)",
                        fontWeight: active ? 700 : 600,
                        fontSize: 12.5,
                        cursor: "pointer",
                        transition: "all 140ms ease",
                        boxShadow: active ? "0 2px 6px rgba(15, 23, 42, 0.08)" : "none",
                      }}
                    >
                      <span
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 8,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          background: active ? nt.color : "var(--soft)",
                          color: active ? "#ffffff" : nt.color,
                          flexShrink: 0,
                        }}
                      >
                        <Icon size={14} />
                      </span>
                      <span>{nt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <Field label="Notice Title *">
              <input
                required
                placeholder="e.g. Winter Vacation Holiday Announcement"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </Field>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                gap: 12,
              }}
            >
              <Field label="Audience *">
                <select
                  value={form.audience}
                  onChange={(e) => setForm({ ...form, audience: e.target.value })}
                >
                  {CLERK_NOTICE_AUDIENCES.map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              {audienceIncludesStudents && (
                <Field label="Target Class">
                  <select
                    value={form.targetClassId}
                    onChange={(e) =>
                      setForm({ ...form, targetClassId: e.target.value })
                    }
                  >
                    <option value="">All Classes</option>
                    {(db.classes || [])
                      .filter((c) => c.status !== "Archived")
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {classLabel(db, c.id)}
                        </option>
                      ))}
                  </select>
                </Field>
              )}
              <Field label="Priority">
                <select
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}
                >
                  <option>Normal</option>
                  <option>High</option>
                  <option>Urgent</option>
                </select>
              </Field>
            </div>
            <Field label="Notice Content *">
              <textarea
                required
                rows={4}
                placeholder="Write the complete notice message clearly..."
                value={form.body}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
              />
            </Field>
            <div
              className="actions between"
              style={{
                paddingTop: 12,
                borderTop: "1px solid var(--border)",
              }}
            >
              <Button type="button" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" kind="primary">
                Publish Notice
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

export function CalendarPage({ workspace }) {
  const { db, sessionId, can, isPreview } = workspace;
  const { notify } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    title: "",
    category: "School events",
    date: today(),
    startTime: "09:00",
    endTime: "12:00",
    location: "Mother Teresa Academy",
    description: "",
  });

  const events = useMemo(
    () =>
      [...(db.academicEvents || [])]
        .filter((e) => e.status !== "Archived")
        .sort((a, b) => String(a.date).localeCompare(String(b.date))),
    [db.academicEvents],
  );

  return (
    <>
      <PageHeader
        title="Academic Calendar & Events"
        subtitle="Manage school holidays, PTM dates, examinations and administrative events."
        action={
          can("notices.publish") &&
          !isPreview && (
            <Button kind="primary" icon={Plus} onClick={() => setModalOpen(true)}>
              Schedule Event
            </Button>
          )
        }
      />

      <Panel title="Scheduled Academic Events">
        <div className="padded" style={{ display: "grid", gap: 10 }}>
          {events.map((ev) => (
            <div
              key={ev.id}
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
                <strong>{ev.title}</strong> ({ev.category})
                <div className="muted" style={{ fontSize: 12 }}>
                  {displayDate(ev.date)} · {ev.startTime || "—"}–{ev.endTime || "—"} ·{" "}
                  {ev.location || "Campus"}
                </div>
              </div>
              <StatusBadge status={ev.status || "Published"} />
            </div>
          ))}
        </div>
      </Panel>

      {modalOpen && (
        <Modal title="Schedule Academic Event" onClose={() => setModalOpen(false)}>
          <form
            style={{ display: "grid", gap: 10 }}
            onSubmit={async (e) => {
              e.preventDefault();
              await saveEventViaClerk({ ...form, sessionId });
              notify("Academic event saved");
              setModalOpen(false);
            }}
          >
            <Field label="Event Title *">
              <input
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </Field>
            <Field label="Category">
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                <option>School events</option>
                <option>Holidays</option>
                <option>Examinations</option>
                <option>Parent-teacher meetings</option>
                <option>Academic activities</option>
              </select>
            </Field>
            <Field label="Event Date *">
              <input
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </Field>
            <Field label="Location">
              <input
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </Field>
            <Button type="submit" kind="primary">Save Event</Button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function ReportsPage({ workspace }) {
  const { db, sessionId } = workspace;
  const { notify } = useToast();
  const feeSummary = useMemo(
    () => computeOutstandingSummary(db, { sessionId }),
    [db, sessionId],
  );

  async function runExport(name, fmt) {
    await recordClerkExport(name, fmt);
    if (name === "Students") {
      const headers = ["Adm No", "Name", "Class", "Gender", "Guardian", "Phone", "Status"];
      const rows = (db.students || []).map((s) => [
        s.admission,
        s.name,
        classLabel(db, s.classId),
        s.gender || "—",
        s.guardianName || s.fatherName || "—",
        s.phone || "—",
        s.status,
      ]);
      if (fmt === "CSV") exportToCsv("students-strength-report", headers, rows);
      else await generateFeeReportPdf({ db, title: "STUDENT ENROLMENT REGISTER", headers, rows });
    } else if (name === "Fees") {
      const headers = ["Adm No", "Student", "Class", "Assessed INR", "Collected INR", "Balance INR"];
      const rows = feeSummary.rows.map((r) => [
        r.student.admission,
        r.student.name,
        classLabel(db, r.student.classId),
        paiseToRupeesNumber(r.totalAssessedPaise),
        paiseToRupeesNumber(r.netCollectedPaise),
        paiseToRupeesNumber(r.balancePaise),
      ]);
      if (fmt === "CSV") exportToCsv("fee-collection-summary", headers, rows);
      else
        await generateFeeReportPdf({
          db,
          title: "CONSOLIDATED FEE COLLECTION REPORT",
          subtitle: `Net Collected: ${formatINRAscii(feeSummary.totalCollectedPaise)}`,
          headers,
          rows: feeSummary.rows.map((r) => [
            r.student.admission,
            r.student.name,
            classLabel(db, r.student.classId),
            formatINRAscii(r.totalAssessedPaise),
            formatINRAscii(r.netCollectedPaise),
            formatINRAscii(r.balancePaise),
          ]),
        });
    } else if (name === "Admissions") {
      const headers = ["App No", "Applicant", "Target Class", "Guardian", "Phone", "Status"];
      const rows = (db.admissionApplications || []).map((a) => [
        a.applicationNo,
        a.applicantName,
        classLabel(db, a.targetClassId),
        a.guardianName,
        a.phone || "—",
        a.status,
      ]);
      if (fmt === "CSV") exportToCsv("admissions-report", headers, rows);
      else await generateFeeReportPdf({ db, title: "ADMISSIONS FUNNEL REPORT", headers, rows });
    } else if (name === "Certificates") {
      const headers = ["Cert No", "Type", "Student", "Purpose", "Issued Date", "Status"];
      const rows = (db.certificateRecords || []).map((c) => {
        const s = db.students.find((x) => x.id === c.studentId);
        return [
          c.certificateNumber || "Pending",
          c.type,
          s?.name || "—",
          c.purpose,
          c.issuedDate || "—",
          c.status,
        ];
      });
      if (fmt === "CSV") exportToCsv("certificates-register", headers, rows);
      else await generateFeeReportPdf({ db, title: "CERTIFICATE ISSUANCE REGISTER", headers, rows });
    }
    notify(`Exported ${name} (${fmt})`);
  }

  return (
    <>
      <PageHeader
        title="Administrative Reports Hub"
        subtitle="Export live student, admission, fee, and certificate reports in CSV or PDF format."
      />
      <div className="clerk-two-col">
        {[
          ["Students", "Student Strength & Enrolment Register", `${(db.students || []).length} record(s)`],
          ["Fees", "Fee Collection & Outstanding Balances", `${formatINRAscii(feeSummary.totalCollectedPaise)} collected`],
          ["Admissions", "Admissions Funnel & Applications", `${(db.admissionApplications || []).length} application(s)`],
          ["Certificates", "Issued & Pending Certificates Register", `${(db.certificateRecords || []).length} record(s)`],
        ].map(([key, title, meta]) => (
          <Panel key={key} title={title}>
            <div className="padded" style={{ display: "grid", gap: 10 }}>
              <span className="muted">{meta}</span>
              <div className="actions">
                <Button icon={Download} onClick={() => runExport(key, "CSV")}>
                  Export CSV
                </Button>
                <Button kind="primary" icon={Download} onClick={() => runExport(key, "PDF")}>
                  Download PDF
                </Button>
              </div>
            </div>
          </Panel>
        ))}
      </div>
    </>
  );
}

export function MyRequestsPage({ workspace }) {
  const { db } = workspace;
  const rows = useMemo(() => {
    const mapList = (arr, category) =>
      (arr || []).map((r) => ({
        id: `${category}-${r.id}`,
        category,
        title: r.name || r.receiptNumber || r.type || r.applicantName || r.id,
        date: r.submittedAt || r.submittedDate || r.createdAt?.slice(0, 10) || "—",
        reason: r.reason || r.purpose || r.remarks || "—",
        status: r.status || "Pending",
        reviewRemarks: r.reviewRemarks || "",
      }));

    return [
      ...mapList(db.feeConcessionRequests, "Fee Concession"),
      ...mapList(db.feeReceiptCancellationRequests, "Receipt Cancellation"),
      ...mapList(db.feeRefundRequests, "Fee Refund"),
      ...mapList(
        (db.certificateRecords || []).filter(
          (c) => c.type === "Transfer Certificate" || c.status === "Pending",
        ),
        "Certificate Approval",
      ),
      ...mapList(db.admissionApplications, "Admission Application"),
    ];
  }, [db]);

  return (
    <>
      <PageHeader
        title="My Requests & Admin Decisions"
        subtitle="Track financial concessions, receipt cancellations, refunds, certificates and admissions reviewed by Super Admin."
      />
      <Panel title="Submitted Approval Queue">
        <div className="padded" style={{ display: "grid", gap: 10 }}>
          {rows.map((r) => (
            <div
              key={r.id}
              style={{
                border: "1px solid var(--border)",
                borderRadius: 10,
                padding: 12,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 10,
              }}
            >
              <div>
                <strong>
                  [{r.category}] {r.title}
                </strong>
                <div className="muted" style={{ fontSize: 12 }}>
                  Submitted: {r.date} · {r.reason}
                </div>
                {r.reviewRemarks && (
                  <div style={{ fontSize: 12, marginTop: 3 }}>
                    <strong>Admin Note:</strong> {r.reviewRemarks}
                  </div>
                )}
              </div>
              <StatusBadge status={r.status} />
            </div>
          ))}
        </div>
      </Panel>
    </>
  );
}

export function MyActivityPage({ workspace }) {
  const { db, clerkProfile, session } = workspace;
  const logs = useMemo(
    () =>
      (db.auditLogs || [])
        .filter(
          (a) =>
            a.actorId === session?.userId ||
            a.actingProfileId === clerkProfile?.id ||
            String(a.action || "").toLowerCase().includes("clerk") ||
            a.entityType?.startsWith("fee") ||
            a.entityType === "certificateRecords",
        )
        .slice(0, 60),
    [db.auditLogs, session?.userId, clerkProfile?.id],
  );

  return (
    <>
      <PageHeader
        title="My Activity & Immutable Audit Trail"
        subtitle="Read-only record of transactions, student edits, fees and operational updates."
      />
      <Panel title="Audit Trail">
        <div className="padded" style={{ display: "grid", gap: 8 }}>
          {logs.map((l) => (
            <div
              key={l.id}
              style={{
                borderBottom: "1px solid var(--border)",
                paddingBottom: 8,
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div>
                <strong>{l.action}</strong> ({l.entityType})
                <div className="muted" style={{ fontSize: 12 }}>
                  {l.reason || l.entityId}
                </div>
              </div>
              <small className="muted">
                {new Date(l.timestamp).toLocaleString("en-IN")}
              </small>
            </div>
          ))}
          {!logs.length && <p className="muted">No recorded audit events yet.</p>}
        </div>
      </Panel>
    </>
  );
}

export function ClerkProfilePage({ workspace }) {
  const { clerkProfile, permissions } = workspace;
  return (
    <>
      <PageHeader
        title="Clerk Profile & Granted Permissions"
        subtitle="Permissions below are centrally managed by the Super Admin."
      />
      <div className="clerk-two-col">
        <Panel title="Profile Information">
          <div className="padded">
            <dl className="admin-details">
              <div><dt>Full Name</dt><dd>{clerkProfile?.name || "—"}</dd></div>
              <div><dt>Employee ID</dt><dd>{clerkProfile?.employeeId || "—"}</dd></div>
              <div><dt>Designation</dt><dd>{clerkProfile?.designation || "Office Clerk"}</dd></div>
              <div><dt>Department</dt><dd>{clerkProfile?.department || "Administration"}</dd></div>
              <div><dt>Email</dt><dd>{clerkProfile?.email || "—"}</dd></div>
              <div><dt>Phone</dt><dd>{clerkProfile?.phone || "—"}</dd></div>
              <div><dt>Joined</dt><dd>{clerkProfile?.joined ? displayDate(clerkProfile.joined) : "—"}</dd></div>
              <div><dt>Status</dt><dd><StatusBadge status={clerkProfile?.status || "Active"} /></dd></div>
            </dl>
          </div>
        </Panel>

        <Panel title={`Granted Permissions (${permissions.length})`}>
          <div className="padded" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {permissions.map((p) => (
              <span
                key={p}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 99,
                  padding: "5px 10px",
                  fontSize: 12,
                }}
                title={p}
              >
                {permissionLabel(p)}
              </span>
            ))}
            {!permissions.length && (
              <p className="muted">No specific permissions assigned yet.</p>
            )}
          </div>
        </Panel>
      </div>
    </>
  );
}

export function ClerkSettingsPage({ workspace }) {
  const canManageLinks =
    !workspace?.isPreview && workspace?.can?.("notices.publish");
  return (
    <>
      <PageHeader
        title="Account Preferences & Security"
        subtitle="Customize theme, manage school WhatsApp group links, or change your account password."
      />
      <div className="clerk-two-col">
        <Panel title="Appearance">
          <div className="padded actions between">
            <span>Switch light / dark theme</span>
            <ThemeToggle />
          </div>
        </Panel>
        <Panel title="Change Password">
          <div className="padded">
            <PasswordForm />
          </div>
        </Panel>
      </div>
      {workspace && (
        <>
          <WhatsAppAutomationPanel
            db={workspace.db}
            sessionId={workspace.sessionId}
            readOnly={Boolean(workspace.isPreview)}
          />
          <WhatsAppLinksManager db={workspace.db} readOnly={!canManageLinks} />
        </>
      )}
    </>
  );
}
