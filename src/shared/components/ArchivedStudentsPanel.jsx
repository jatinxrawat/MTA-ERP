import { useMemo, useState } from "react";
import { Archive, Download, Eye } from "lucide-react";
import {
  Button,
  EmptyState,
  PageHeader,
  Panel,
  SearchBar,
  StatusBadge,
} from "./ui/index.jsx";
import { PendingFeeCertModal } from "./PendingFeeCertModal.jsx";
import { StudentOverviewModal } from "../../admin-portal/components/StudentOverviewModal.jsx";
import { computeStudentFeeAccount } from "../services/clerkFeeService.js";
import { generateCertificatePdf } from "../utils/clerkPdfExport.js";
import { formatINR } from "../utils/moneyUtils.js";
import { displayDate, today } from "../utils/dates.js";
import { useToast } from "../context/ToastContext.jsx";

const LEFT_STATUSES = new Set([
  "Left School",
  "Archived",
  "Withdrawn",
  "Inactive",
  "TC Issued",
]);

function classTextFor(db, classId) {
  const c = (db?.classes || []).find((x) => x.id === classId);
  if (!c) return "—";
  const sec = (db?.sections || []).find((s) => s.id === c.sectionId)?.name;
  return sec ? `${c.name} · ${sec}` : c.name;
}

export default function ArchivedStudentsPanel({ db, sessionId = "" }) {
  const { notify } = useToast();
  const [search, setSearch] = useState("");
  const [viewStudent, setViewStudent] = useState(null);
  const [pendingDownload, setPendingDownload] = useState(null);

  const archived = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (db?.students || [])
      .filter((s) => LEFT_STATUSES.has(s.status))
      .filter(
        (s) =>
          !q ||
          [
            s.name,
            s.admission,
            s.studentId,
            s.phone,
            s.guardianName,
            s.fatherName,
            s.leftReason,
          ]
            .join(" ")
            .toLowerCase()
            .includes(q),
      )
      .map((s) => {
        let feeAccount = null;
        try {
          feeAccount = computeStudentFeeAccount(db, s.id, { sessionId });
        } catch {
          feeAccount = null;
        }
        const overdueCount = (feeAccount?.instalments || []).filter(
          (i) => (i.balancePaise || 0) > 0 && i.dueDate && i.dueDate < today(),
        ).length;
        return { student: s, feeAccount, overdueCount };
      });
  }, [db, search, sessionId]);

  async function runDownload({ student, typeLabel }) {
    const cert = {
      id: `arch-${student.id}-${typeLabel.toLowerCase().replace(/\s+/g, "-")}`,
      studentId: student.id,
      type: typeLabel,
      certificateNumber: `${typeLabel.slice(0, 2).toUpperCase()}-${student.admission || student.studentId || "DOC"}`,
      issuedDate: today(),
      purpose: "Archived student document download",
      status: "Issued",
    };
    const activeSession = (db?.academicSessions || []).find(
      (s) => s.id === (sessionId || db.sessionId),
    );
    await generateCertificatePdf({
      db,
      certificate: cert,
      student,
      classLabelText: classTextFor(db, student.classId),
      sessionName: activeSession?.name || "",
    });
    setPendingDownload(null);
    notify(`${typeLabel} downloaded`);
  }

  function requestDownload(student, feeAccount, typeLabel) {
    if ((feeAccount?.balancePaise || 0) > 0) {
      setPendingDownload({ student, feeAccount, typeLabel });
      return;
    }
    runDownload({ student, typeLabel });
  }

  return (
    <>
      <PageHeader
        title="Archived & Left Students"
        subtitle="Search former students, check pending fee dues, inspect full profiles, and download TC or certificates."
      />

      <Panel title={`Archived / Left School (${archived.length})`} icon={Archive}>
        <div className="padded" style={{ display: "grid", gap: 12 }}>
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search name, admission no., student ID, phone or reason"
          />

          {archived.map(({ student, feeAccount, overdueCount }) => {
            const balance = feeAccount?.balancePaise || 0;
            const hasDue = balance > 0;
            return (
              <div
                key={student.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: 12,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <div style={{ display: "grid", gap: 4 }}>
                  <strong>
                    {student.name}{" "}
                    <small className="muted">
                      ({student.admission || student.studentId || "—"}) ·{" "}
                      {classTextFor(db, student.classId)}
                    </small>
                  </strong>
                  <div className="muted" style={{ fontSize: 12.5 }}>
                    {student.leftDate ? `Left: ${displayDate(student.leftDate)} · ` : ""}
                    {student.leftReason ? `Reason: ${student.leftReason}` : "No exit reason recorded"}
                  </div>
                  <div className="actions" style={{ flexWrap: "wrap", gap: 6, marginTop: 2 }}>
                    <StatusBadge status={student.status} />
                    <StatusBadge tone={hasDue ? "red" : "green"}>
                      {hasDue
                        ? `Fees Due: ${formatINR(balance)}${overdueCount ? ` (${overdueCount} overdue)` : ""}`
                        : "Fees Paid"}
                    </StatusBadge>
                  </div>
                </div>

                <div className="actions" style={{ flexWrap: "wrap", gap: 6 }}>
                  <Button icon={Eye} onClick={() => setViewStudent(student)}>
                    View Profile
                  </Button>
                  <Button
                    icon={Download}
                    onClick={() =>
                      requestDownload(student, feeAccount, "Transfer Certificate")
                    }
                  >
                    TC
                  </Button>
                  <Button
                    icon={Download}
                    onClick={() =>
                      requestDownload(student, feeAccount, "Character Certificate")
                    }
                  >
                    Character
                  </Button>
                  <Button
                    icon={Download}
                    onClick={() =>
                      requestDownload(student, feeAccount, "Bonafide Certificate")
                    }
                  >
                    Bonafide
                  </Button>
                </div>
              </div>
            );
          })}

          {!archived.length && (
            <EmptyState
              title="No archived or left students"
              body="Students marked as Left School or Archived will appear here with their fee dues and documents."
            />
          )}
        </div>
      </Panel>

      <PendingFeeCertModal
        open={Boolean(pendingDownload)}
        studentName={pendingDownload?.student?.name}
        documentLabel={pendingDownload?.typeLabel || "Certificate"}
        shortLabel={
          /transfer/i.test(pendingDownload?.typeLabel || "") ? "TC" : "Certificate"
        }
        feeAccount={pendingDownload?.feeAccount}
        onCancel={() => setPendingDownload(null)}
        onConfirm={() => {
          if (pendingDownload) runDownload(pendingDownload);
        }}
      />

      {viewStudent && (
        <StudentOverviewModal
          db={db}
          student={viewStudent}
          onClose={() => setViewStudent(null)}
        />
      )}
    </>
  );
}
