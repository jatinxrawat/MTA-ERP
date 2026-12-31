import { useMemo, useState } from "react";
import { CheckCircle2, Download, Edit3, MessageSquare, Phone, Plus } from "lucide-react";
import {
  Button,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  Panel,
  SearchBar,
  StatusBadge,
} from "../../shared/components/ui/index.jsx";
import { updateGuardianViaClerk } from "../../shared/services/clerkAdmissionsService.js";
import {
  saveStudentDocument,
  verifyStudentDocument,
} from "../../shared/services/clerkOperationsService.js";
import { downloadStoredFile, uploadFile } from "../../shared/services/fileService.js";
import { normalizeParentPhone } from "../../shared/utils/phoneUtils.js";
import { useToast } from "../../shared/context/ToastContext.jsx";
import { classLabel } from "../hooks/useClerkWorkspace.js";

export function ParentDirectoryPage({ workspace }) {
  const { db, can, isPreview } = workspace;
  const { notify } = useToast();
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [editTarget, setEditTarget] = useState(null);
  const [form, setForm] = useState({
    guardianName: "",
    relationship: "Father",
    phone: "",
    email: "",
  });

  const contacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (db.students || [])
      .filter((s) => s.status !== "Archived")
      .filter((s) => !classFilter || s.classId === classFilter)
      .map((s) => {
        const rel = (db.guardianRelationships || []).find(
          (g) => g.studentId === s.id && g.isPrimary,
        );
        const guardianName =
          rel?.guardianName || s.guardianName || s.fatherName || s.motherName || "Guardian";
        const relationship = rel?.relationship || s.relationship || "Guardian";
        const phoneInfo = normalizeParentPhone(rel?.phone || s.phone);
        return {
          student: s,
          guardianId: rel?.id || "",
          guardianName,
          relationship,
          phoneInfo,
          email: rel?.email || s.email || "",
          className: classLabel(db, s.classId),
        };
      })
      .filter((item) => {
        if (!q) return true;
        return [
          item.student.name,
          item.student.admission,
          item.guardianName,
          item.phoneInfo.raw,
        ]
          .join(" ")
          .toLowerCase()
          .includes(q);
      });
  }, [db, classFilter, search]);

  return (
    <>
      <PageHeader
        title="Parent & Guardian Directory"
        subtitle="Cross-class verified parent contacts synchronized live with Student and Teacher portals."
      />

      <Panel title="Guardian Contacts">
        <div className="padded" style={{ display: "grid", gap: 12 }}>
          <div className="clerk-form-grid">
            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder="Search student, guardian name or phone"
            />
            <select
              aria-label="Filter by class"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
            >
              <option value="">All classes</option>
              {(db.classes || [])
                .filter((c) => c.status !== "Archived")
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {classLabel(db, c.id)}
                  </option>
                ))}
            </select>
          </div>

          {!contacts.length ? (
            <EmptyState title="No contacts found" body="Adjust class or search filter." />
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              {contacts.map((c) => (
                <div
                  key={c.student.id}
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
                      {c.guardianName} ({c.relationship})
                    </strong>
                    <div className="muted" style={{ fontSize: 13 }}>
                      Student: {c.student.name} ({c.student.admission}) · {c.className}
                    </div>
                    <div style={{ fontSize: 13, marginTop: 2 }}>
                      Phone: <strong>{c.phoneInfo.display}</strong>
                      {c.phoneInfo.warning && (
                        <small className="muted"> · {c.phoneInfo.warning}</small>
                      )}
                    </div>
                  </div>
                  <div className="actions">
                    {!isPreview && c.phoneInfo.telHref && (
                      <a
                        href={c.phoneInfo.telHref}
                        className="btn"
                        style={{
                          background: "#eff6ff",
                          color: "#1d4ed8",
                          borderColor: "#bfdbfe",
                          fontWeight: 600,
                        }}
                      >
                        <Phone size={15} /> Call
                      </a>
                    )}
                    {!isPreview && c.phoneInfo.whatsappUrl && (
                      <a
                        href={c.phoneInfo.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn"
                        style={{
                          background: "#f0fdf4",
                          color: "#15803d",
                          borderColor: "#bbf7d0",
                          fontWeight: 600,
                        }}
                      >
                        <MessageSquare size={15} /> WhatsApp
                      </a>
                    )}
                    {can("guardians.edit") && !isPreview && (
                      <Button
                        icon={Edit3}
                        onClick={() => {
                          setEditTarget(c);
                          setForm({
                            guardianId: c.guardianId,
                            guardianName: c.guardianName,
                            relationship: c.relationship,
                            phone: c.phoneInfo.raw,
                            email: c.email,
                          });
                        }}
                      >
                        Edit
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Panel>

      {editTarget && (
        <Modal
          title={`Edit Guardian · ${editTarget.student.name}`}
          onClose={() => setEditTarget(null)}
        >
          <form
            style={{ display: "grid", gap: 10 }}
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await updateGuardianViaClerk(editTarget.student.id, form);
                notify("Guardian contact updated across portals");
                setEditTarget(null);
              } catch (err) {
                notify(err.message, true);
              }
            }}
          >
            <Field label="Guardian Name">
              <input
                required
                value={form.guardianName}
                onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
              />
            </Field>
            <Field label="Relationship">
              <select
                value={form.relationship}
                onChange={(e) => setForm({ ...form, relationship: e.target.value })}
              >
                <option>Father</option>
                <option>Mother</option>
                <option>Guardian</option>
              </select>
            </Field>
            <Field label="Phone">
              <input
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </Field>
            <Field label="Email">
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </Field>
            <Button type="submit" kind="primary">
              Save Contact
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function DocumentsPage({ workspace }) {
  const { db, isPreview } = workspace;
  const { notify } = useToast();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [studentQuery, setStudentQuery] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({
    studentId: db.students?.[0]?.id || "",
    docName: "",
    documentType: "Other",
    fileName: "",
    status: "Pending",
    notes: "",
  });

  const matchingStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return (db.students || [])
      .filter((s) => s.status !== "Archived")
      .filter(
        (s) =>
          !q ||
          [s.name, s.admission, s.studentId, s.phone]
            .join(" ")
            .toLowerCase()
            .includes(q),
      );
  }, [db.students, studentQuery]);

  const docs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (db.studentDocuments || []).filter((d) => {
      if (statusFilter && d.status !== statusFilter) return false;
      if (q) {
        const stu = db.students.find((s) => s.id === d.studentId);
        const hay = [stu?.name, stu?.admission, d.docName, d.documentType, d.fileName]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [db, search, statusFilter]);

  return (
    <>
      <PageHeader
        title="Student Documents & Verification"
        subtitle="Upload any student document with a custom name, verify it, and share it directly on the student profile."
        action={
          !isPreview && (
            <Button
              kind="primary"
              icon={Plus}
              onClick={() => {
                setSelectedFile(null);
                setStudentQuery("");
                setForm({
                  studentId: db.students?.[0]?.id || "",
                  docName: "",
                  documentType: "Other",
                  fileName: "",
                  status: "Pending",
                  notes: "",
                });
                setModalOpen(true);
              }}
            >
              Upload Document
            </Button>
          )
        }
      />
      <Panel title="Document Verification Checklist">
        <div className="padded" style={{ display: "grid", gap: 12 }}>
          <div className="clerk-form-grid">
            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder="Search student or document name"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="Verified">Verified</option>
              <option value="Pending">Pending</option>
              <option value="Incomplete">Incomplete</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>
          {docs.map((d) => {
            const stu = db.students.find((s) => s.id === d.studentId);
            return (
              <div
                key={d.id}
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
                    {stu?.name || "Student"} ({stu?.admission || "—"}) ·{" "}
                    {d.docName || d.documentType}
                  </strong>
                  <div className="muted" style={{ fontSize: 13 }}>
                    {d.documentType && d.docName && d.documentType !== d.docName
                      ? `${d.documentType} · `
                      : ""}
                    File: {d.fileName} · {d.notes || "No remarks"}
                  </div>
                </div>
                <div className="actions">
                  <StatusBadge status={d.status} />
                  {(d.fileUrl || d.url || d.storageKey) && (
                    <Button icon={Download} onClick={async () => {
                      try {
                        await downloadStoredFile({ ...d, url: d.fileUrl || d.url, name: d.fileName });
                      } catch (error) {
                        notify(error.message || "Document download failed.", true);
                      }
                    }}>Download</Button>
                  )}
                  {!isPreview && d.status !== "Verified" && (
                    <Button
                      icon={CheckCircle2}
                      kind="primary"
                      onClick={async () => {
                        await verifyStudentDocument(d.id, "Verified", "Verified at office");
                        notify("Document approved / verified");
                      }}
                    >
                      Approve
                    </Button>
                  )}
                  {!isPreview && d.status !== "Rejected" && d.status !== "Verified" && (
                    <Button
                      onClick={async () => {
                        await verifyStudentDocument(d.id, "Rejected", "Needs re-upload");
                        notify("Document marked rejected");
                      }}
                    >
                      Reject
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
          {!docs.length && (
            <EmptyState
              title="No student documents uploaded yet"
              body="Click Upload Document above to attach any file with a custom document name."
            />
          )}
        </div>
      </Panel>

      {modalOpen && (
        <Modal
          title="Upload Student Document"
          onClose={() => {
            if (!uploading) setModalOpen(false);
          }}
        >
          <form
            style={{ display: "grid", gap: 10 }}
            onSubmit={async (e) => {
              e.preventDefault();
              if (uploading) return;
              setUploading(true);
              try {
                let uploadedMeta = {};
                if (selectedFile) {
                  const uploaded = await uploadFile(selectedFile, {
                    kind: "studentDocument",
                    recordId: form.studentId,
                  });
                  uploadedMeta = {
                    fileUrl: uploaded?.secureUrl || uploaded?.url || "",
                    url: uploaded?.secureUrl || uploaded?.url || "",
                    mimeType: uploaded?.mimeType || selectedFile.type || "",
                    size: uploaded?.size || selectedFile.size || 0,
                    storageKey: uploaded?.storageKey || "",
                    fileName: form.fileName || selectedFile.name,
                  };
                }
                await saveStudentDocument(form.studentId, {
                  ...form,
                  ...uploadedMeta,
                  fileName: uploadedMeta.fileName || form.fileName || form.docName,
                });
                notify("Document uploaded and synced to student profile");
                setSelectedFile(null);
                setModalOpen(false);
              } catch (err) {
                notify(err?.message || "Could not upload document.", true);
              } finally {
                setUploading(false);
              }
            }}
          >
            <Field label="Search Student">
              <SearchBar
                value={studentQuery}
                onChange={(val) => {
                  setStudentQuery(val);
                  const q = val.trim().toLowerCase();
                  const first = (db.students || []).find(
                    (s) =>
                      s.status !== "Archived" &&
                      (!q ||
                        [s.name, s.admission, s.studentId, s.phone]
                          .join(" ")
                          .toLowerCase()
                          .includes(q)),
                  );
                  if (first) setForm((prev) => ({ ...prev, studentId: first.id }));
                }}
                placeholder="Search name, admission no. or phone"
              />
            </Field>
            <Field label="Student" required>
              <select
                required
                value={form.studentId}
                onChange={(e) => setForm({ ...form, studentId: e.target.value })}
              >
                {matchingStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.admission || s.studentId || "—"}) · {classLabel(db, s.classId)}
                  </option>
                ))}
                {!matchingStudents.length && (
                  <option value="">No matching students</option>
                )}
              </select>
            </Field>
            <Field label="Document Name" required>
              <input
                required
                value={form.docName}
                onChange={(e) => setForm({ ...form, docName: e.target.value })}
                placeholder="e.g. Aadhaar Card, Medical Certificate, TC"
              />
            </Field>
            <Field label="Document Category">
              <select
                value={form.documentType}
                onChange={(e) => setForm({ ...form, documentType: e.target.value })}
              >
                <option>Other</option>
                <option>Birth Certificate</option>
                <option>Aadhaar Card</option>
                <option>Transfer Certificate</option>
                <option>Passport Photograph</option>
                <option>Address Proof</option>
                <option>Previous Academic Marksheet</option>
                <option>Medical Certificate</option>
                <option>Caste / Category Certificate</option>
              </select>
            </Field>
            <Field label="Upload File (PDF, Image, DOC)">
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setSelectedFile(file);
                  if (file) {
                    setForm((prev) => ({
                      ...prev,
                      fileName: prev.fileName || file.name,
                      docName: prev.docName || file.name.replace(/\.[^.]+$/, ""),
                    }));
                  }
                }}
              />
            </Field>
            <Field label="Notes / Remarks (optional)">
              <input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Any verification notes"
              />
            </Field>
            <Field label="Status">
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                <option>Pending</option>
                <option>Verified</option>
                <option>Incomplete</option>
              </select>
            </Field>
            <Button type="submit" kind="primary" disabled={uploading}>
              {uploading ? "Uploading…" : "Upload & Save Document"}
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}
