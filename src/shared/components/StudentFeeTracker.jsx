import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  IndianRupee,
  Layers,
  Pencil,
  Save,
  Search,
  Users,
  Wallet,
} from "lucide-react";
import { Button, Field, Modal, PageHeader, Panel, StatusBadge } from "./ui/index.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { audit, transaction, uid } from "../database/database.js";
import { sessionFor } from "../services/authService.js";
import { displayDate, today } from "../utils/dates.js";
import {
  exportStudentFeeSlipPdf,
  exportStudentFeeTrackerPdf,
} from "../utils/studentFeeTrackerPdf.js";

export const ACADEMIC_MONTHS = [
  { index: 0, short: "Apr", full: "April" },
  { index: 1, short: "May", full: "May" },
  { index: 2, short: "Jun", full: "June" },
  { index: 3, short: "Jul", full: "July" },
  { index: 4, short: "Aug", full: "August" },
  { index: 5, short: "Sep", full: "September" },
  { index: 6, short: "Oct", full: "October" },
  { index: 7, short: "Nov", full: "November" },
  { index: 8, short: "Dec", full: "December" },
  { index: 9, short: "Jan", full: "January" },
  { index: 10, short: "Feb", full: "February" },
  { index: 11, short: "Mar", full: "March" },
];

export function currentAcademicYearKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1; // 1-12
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String(start + 1).slice(-2)}`;
}

function inr(n) {
  return "₹" + Math.round(Number(n || 0)).toLocaleString("en-IN");
}

function classNameOf(db, classId) {
  const c = (db?.classes || []).find((x) => x.id === classId);
  if (!c) return "Unassigned";
  return [c.name, c.section].filter(Boolean).join(" - ") || c.id;
}

function initialsOf(name) {
  return String(name || "S")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

const cardStyle = (accent) => ({
  background: "var(--card)",
  border: "1px solid var(--border)",
  borderLeft: `4px solid ${accent}`,
  borderRadius: 12,
  padding: "14px 16px",
  display: "grid",
  gap: 4,
  boxShadow: "var(--shadow)",
});

const thStyle = (align = "left") => ({
  padding: "11px 14px",
  textAlign: align,
  fontSize: 11.2,
  fontWeight: 700,
  letterSpacing: "0.05em",
  textTransform: "uppercase",
  color: "var(--muted)",
  background: "var(--soft)",
  borderBottom: "1px solid var(--border)",
  whiteSpace: "nowrap",
});

const tdStyle = (align = "left") => ({
  padding: "12px 14px",
  textAlign: align,
  borderBottom: "1px solid var(--border)",
  verticalAlign: "middle",
  whiteSpace: "nowrap",
});

export function StudentFeeTracker({
  db,
  canEdit = false,
  roleLabel = "Admin",
  restrictClassIds = null,
}) {
  const { notify } = useToast();
  const [viewTab, setViewTab] = useState("tracker"); // "tracker" | "history"
  const [yearKey, setYearKey] = useState(currentAcademicYearKey);
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [monthsFilter, setMonthsFilter] = useState("ALL");
  const [selectedRow, setSelectedRow] = useState(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkClassIds, setBulkClassIds] = useState([]);
  const [bulkFee, setBulkFee] = useState("");
  const [bulkExamFee, setBulkExamFee] = useState("");
  const [bulkLibraryFee, setBulkLibraryFee] = useState("");
  const [busy, setBusy] = useState(false);

  // Manage modal local state
  const [draftMonthlyFee, setDraftMonthlyFee] = useState("");
  const [draftConcession, setDraftConcession] = useState("");
  const [draftConcessionReason, setDraftConcessionReason] = useState("");
  const [draftMonths, setDraftMonths] = useState([]);
  const [draftMode, setDraftMode] = useState("Offline (Cash)");
  const [draftRefNumber, setDraftRefNumber] = useState("");
  const [draftDate, setDraftDate] = useState(today());
  const [draftNote, setDraftNote] = useState("");

  const classes = useMemo(() => {
    const all = db?.classes || [];
    if (Array.isArray(restrictClassIds)) {
      const set = new Set(restrictClassIds);
      return all.filter((c) => set.has(c.id));
    }
    return all;
  }, [db?.classes, restrictClassIds]);

  const rows = useMemo(() => {
    const allowedClasses = Array.isArray(restrictClassIds)
      ? new Set(restrictClassIds)
      : null;
    const plans = db?.studentFeePlans || [];
    return (db?.students || [])
      .filter((s) => s.status !== "Archived")
      .filter((s) => !allowedClasses || allowedClasses.has(s.classId))
      .map((stu) => {
        const plan = plans.find(
          (p) => p.studentId === stu.id && p.yearKey === yearKey,
        );
        const monthlyFee = Number(plan?.monthlyFee || 0);
        const paidMonths = Array.isArray(plan?.paidMonths)
          ? [...new Set(plan.paidMonths.filter((m) => m >= 0 && m <= 11))].sort(
              (a, b) => a - b,
            )
          : [];
        const paidCount = paidMonths.length;
        const annualTotal = monthlyFee * 12;
        const concessionAmount = Math.max(0, Number(plan?.concessionAmount || 0));
        const concessionReason = String(plan?.concessionReason || "").trim();
        const paidAmount = paidCount * monthlyFee;
        const pendingAmount = Math.max(0, annualTotal - concessionAmount - paidAmount);
        const status =
          pendingAmount <= 0 && annualTotal > 0
            ? "Paid"
            : paidCount >= 12
              ? "Paid"
              : paidCount > 0 || concessionAmount > 0
                ? "Partial"
                : "Unpaid";
        return {
          student: stu,
          plan,
          studentId: stu.id,
          studentName: stu.name || "Student",
          studentIdLabel: stu.phone || stu.studentId || stu.admission || "—",
          classId: stu.classId,
          className: classNameOf(db, stu.classId),
          monthlyFee,
          concessionAmount,
          concessionReason,
          paidMonths,
          paidCount,
          annualTotal,
          paidAmount,
          pendingAmount,
          status,
          payments: Array.isArray(plan?.payments) ? plan.payments : [],
        };
      });
  }, [db, yearKey, restrictClassIds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (classFilter !== "ALL" && r.classId !== classFilter) return false;
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (monthsFilter !== "ALL") {
        const target = Number(monthsFilter);
        if (target === 0 && r.paidCount !== 0) return false;
        if (target === 1 && r.paidCount < 1) return false;
        if (target === 3 && r.paidCount < 3) return false;
        if (target === 6 && r.paidCount < 6) return false;
        if (target === 12 && r.paidCount < 12) return false;
      }
      if (q) {
        const hay = `${r.studentName} ${r.studentIdLabel} ${r.className}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, classFilter, statusFilter, monthsFilter]);

  const kpis = useMemo(() => {
    const totalStudents = filtered.length;
    const totalExpected = filtered.reduce((s, r) => s + r.annualTotal, 0);
    const totalCollected = filtered.reduce((s, r) => s + r.paidAmount, 0);
    const totalPending = filtered.reduce((s, r) => s + r.pendingAmount, 0);
    const fullyPaid = filtered.filter((r) => r.paidCount >= 12).length;
    return { totalStudents, totalExpected, totalCollected, totalPending, fullyPaid };
  }, [filtered]);

  function openManage(row) {
    setSelectedRow(row);
    setDraftMonthlyFee(String(row.monthlyFee || ""));
    setDraftConcession(row.concessionAmount ? String(row.concessionAmount) : "");
    setDraftConcessionReason(row.concessionReason || "");
    setDraftMonths(row.paidMonths.slice());
    setDraftMode("Offline (Cash)");
    setDraftRefNumber("");
    setDraftDate(today());
    setDraftNote("");
  }

  function applyPreset(count) {
    if (count === 0) {
      setDraftMonths([]);
      return;
    }
    setDraftMonths(Array.from({ length: count }, (_, i) => i));
  }

  function toggleMonth(idx) {
    setDraftMonths((prev) =>
      prev.includes(idx)
        ? prev.filter((m) => m !== idx)
        : [...prev, idx].sort((a, b) => a - b),
    );
  }

  async function saveStudentFee() {
    if (!selectedRow || !canEdit) return;
    const feeVal = Math.max(0, Number(draftMonthlyFee || 0));
    if (!Number.isFinite(feeVal)) {
      notify("Enter a valid monthly fee amount", true);
      return;
    }
    const prevSet = new Set(selectedRow.paidMonths || []);
    const hasNewMonths = draftMonths.some((m) => !prevSet.has(m));
    const isOnlineMode = /online|upi|bank/i.test(draftMode);
    if (hasNewMonths && isOnlineMode && !draftRefNumber.trim()) {
      notify("Enter IRN / UTR / Transaction number for online payment.", true);
      return;
    }
    setBusy(true);
    try {
      await transaction((draftDb) => {
        const now = new Date().toISOString();
        const actor = sessionFor(draftDb) || {
          userId: draftDb.currentUserId || "system",
          name: roleLabel,
          role: roleLabel.toLowerCase(),
        };
        const list = (draftDb.studentFeePlans ||= []);
        const docId = `${selectedRow.studentId}_${yearKey}`;
        const existing = list.find(
          (p) =>
            p.id === docId ||
            (p.studentId === selectedRow.studentId && p.yearKey === yearKey),
        );
        const prevMonths = new Set(existing?.paidMonths || []);
        const newlyPaid = draftMonths.filter((m) => !prevMonths.has(m));
        const payments = Array.isArray(existing?.payments)
          ? [...existing.payments]
          : [];
        if (newlyPaid.length > 0 && feeVal > 0) {
          payments.unshift({
            id: uid(),
            months: newlyPaid,
            amount: newlyPaid.length * feeVal,
            date: draftDate || today(),
            mode: draftMode,
            referenceNumber: isOnlineMode ? draftRefNumber.trim() : "",
            note: draftNote.trim(),
            recordedBy: roleLabel,
            createdAt: now,
          });
        }
        const concessionVal = Math.max(0, Number(draftConcession || 0));
        const concessionReasonText = String(draftConcessionReason || "").trim();
        const annualTotalVal = feeVal * 12;
        const paidAmountVal = draftMonths.length * feeVal;
        const payload = {
          id: existing?.id || docId,
          studentId: selectedRow.studentId,
          classId: selectedRow.classId || "",
          sessionId: draftDb.sessionId || "",
          yearKey,
          monthlyFee: feeVal,
          concessionAmount: concessionVal,
          concessionReason: concessionVal > 0 ? concessionReasonText : "",
          paidMonths: draftMonths.slice().sort((a, b) => a - b),
          paidCount: draftMonths.length,
          annualTotal: annualTotalVal,
          paidAmount: paidAmountVal,
          pendingAmount: Math.max(0, annualTotalVal - concessionVal - paidAmountVal),
          payments,
          updatedAt: now,
          updatedBy: roleLabel,
        };
        if (existing) {
          const before = structuredClone(existing);
          Object.assign(existing, payload);
          audit(
            draftDb,
            actor,
            "Updated student monthly fee tracker",
            "studentFeePlans",
            existing.id,
            before,
            existing,
            `${selectedRow.studentName} · ${draftMonths.length}/12 months`,
          );
        } else {
          const created = { createdAt: now, ...payload };
          list.unshift(created);
          audit(
            draftDb,
            actor,
            "Updated student monthly fee tracker",
            "studentFeePlans",
            created.id,
            null,
            created,
            `${selectedRow.studentName} · ${draftMonths.length}/12 months`,
          );
        }
      });
      notify(`Saved fee status for ${selectedRow.studentName}`);
      setDraftRefNumber("");
      setSelectedRow(null);
    } catch (err) {
      notify(err.message || "Could not save fee status", true);
    } finally {
      setBusy(false);
    }
  }

  async function applyBulkFee() {
    if (!canEdit) return;
    const feeVal = Math.max(0, Number(bulkFee || 0));
    if (!feeVal) {
      notify("Enter a positive monthly fee amount", true);
      return;
    }
    const examVal = Math.max(0, Number(bulkExamFee || 0));
    const libVal = Math.max(0, Number(bulkLibraryFee || 0));
    const selectedSet = new Set(bulkClassIds);
    const applyAll = selectedSet.size === 0;
    const feeBreakdown = {
      monthlyTuition: feeVal,
      examFee: examVal,
      libraryFee: libVal,
    };
    const annualTotal = feeVal * 12 + examVal + libVal;
    setBusy(true);
    try {
      await transaction((draftDb) => {
        const now = new Date().toISOString();
        const list = (draftDb.studentFeePlans ||= []);
        const targets = (draftDb.students || []).filter(
          (s) =>
            s.status !== "Archived" &&
            (applyAll || selectedSet.has(s.classId)),
        );
        for (const stu of targets) {
          const docId = `${stu.id}_${yearKey}`;
          const existing = list.find(
            (p) => p.id === docId || (p.studentId === stu.id && p.yearKey === yearKey),
          );
          if (existing) {
            const paidMonths = Array.isArray(existing.paidMonths)
              ? existing.paidMonths
              : [];
            existing.monthlyFee = feeVal;
            existing.examFee = examVal;
            existing.libraryFee = libVal;
            existing.feeBreakdown = feeBreakdown;
            existing.annualTotal = annualTotal;
            existing.paidAmount = paidMonths.length * feeVal;
            existing.pendingAmount = Math.max(0, annualTotal - existing.paidAmount);
            existing.updatedAt = now;
            existing.updatedBy = roleLabel;
          } else {
            list.push({
              id: docId,
              studentId: stu.id,
              classId: stu.classId || "",
              sessionId: draftDb.sessionId || "",
              yearKey,
              monthlyFee: feeVal,
              examFee: examVal,
              libraryFee: libVal,
              feeBreakdown,
              paidMonths: [],
              paidCount: 0,
              annualTotal,
              paidAmount: 0,
              pendingAmount: annualTotal,
              payments: [],
              createdAt: now,
              updatedAt: now,
              updatedBy: roleLabel,
            });
          }
        }
      });
      notify(
        applyAll
          ? "Class fee structure applied to all classes"
          : `Class fee structure applied to ${selectedSet.size} class(es)`,
      );
      setBulkOpen(false);
      setBulkFee("");
      setBulkExamFee("");
      setBulkLibraryFee("");
      setBulkClassIds([]);
    } catch (err) {
      notify(err.message || "Could not apply bulk fee", true);
    } finally {
      setBusy(false);
    }
  }

  async function handleExportPdf() {
    const clsName =
      classFilter === "ALL"
        ? "All Classes"
        : classNameOf(db, classFilter);
    const stLabel = statusFilter === "ALL" ? "All Statuses" : statusFilter;
    await exportStudentFeeTrackerPdf({
      rows: filtered,
      title: "Student Fee Status Report",
      filterSummary: `${clsName} · ${stLabel}`,
      yearKey,
    });
    notify("Student Fee Report PDF downloaded");
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <PageHeader
        title="Student Fees Tracker"
        subtitle={
          canEdit
            ? `Track & update monthly fees (1, 3, 6, or 12 months) for Academic Year ${yearKey}. Synced across all portals.`
            : `Read-only monthly fee status view for Academic Year ${yearKey}.`
        }
      >
        {canEdit && (
          <Button icon={Layers} onClick={() => setBulkOpen(true)}>
            Set Class Fee
          </Button>
        )}
        <Button kind="primary" icon={Download} onClick={handleExportPdf}>
          Export PDF
        </Button>
      </PageHeader>

      {/* KPI Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
          gap: 12,
        }}
      >
        <div style={cardStyle("#2563eb")}>
          <small className="muted" style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
            <Users size={14} /> Students Listed
          </small>
          <strong style={{ fontSize: 22 }}>{kpis.totalStudents}</strong>
          <small className="muted">{kpis.fullyPaid} fully paid (12/12 mo)</small>
        </div>

        <div style={cardStyle("#0f172a")}>
          <small className="muted" style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
            <Wallet size={14} /> Annual Expected
          </small>
          <strong style={{ fontSize: 22 }}>{inr(kpis.totalExpected)}</strong>
          <small className="muted">Academic Year {yearKey}</small>
        </div>

        <div style={cardStyle("#16a34a")}>
          <small className="muted" style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
            <CheckCircle2 size={14} /> Total Collected
          </small>
          <strong style={{ fontSize: 22, color: "#15803d" }}>{inr(kpis.totalCollected)}</strong>
          <small className="muted">
            {kpis.totalExpected
              ? `${Math.round((kpis.totalCollected * 100) / kpis.totalExpected)}% collected`
              : "Set monthly fees to track"}
          </small>
        </div>

        <div style={cardStyle("#dc2626")}>
          <small className="muted" style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
            <Clock size={14} /> Total Pending
          </small>
          <strong style={{ fontSize: 22, color: kpis.totalPending > 0 ? "#dc2626" : "#15803d" }}>
            {inr(kpis.totalPending)}
          </strong>
          <small className="muted">Remaining for {yearKey}</small>
        </div>
      </div>

      {/* View Tabs */}
      <div className="actions" style={{ gap: 8, flexWrap: "wrap" }}>
        <Button
          kind={viewTab === "tracker" ? "primary" : undefined}
          onClick={() => setViewTab("tracker")}
        >
          Monthly Tracker
        </Button>
        <Button
          kind={viewTab === "history" ? "primary" : undefined}
          onClick={() => setViewTab("history")}
        >
          Payment History &amp; Receipts
        </Button>
      </div>

      {/* Filters */}
      <Panel title="Filters & Report Scope">
        <div
          className="padded"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
            gap: 10,
            alignItems: "end",
          }}
        >
          <Field label="Search student">
            <div style={{ position: "relative" }}>
              <Search
                size={15}
                style={{
                  position: "absolute",
                  left: 10,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--muted)",
                }}
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name, ID or class..."
                style={{ paddingLeft: 32, width: "100%" }}
              />
            </div>
          </Field>

          <Field label="Class">
            <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
              <option value="ALL">All Classes</option>
              {classes.map((c) => {
                const secName =
                  c.section ||
                  (db?.sections || []).find((s) => s.id === c.sectionId)?.name ||
                  "";
                return (
                  <option key={c.id} value={c.id}>
                    {[c.name, secName].filter(Boolean).join(" · ")}
                  </option>
                );
              })}
            </select>
          </Field>

          <Field label="Fee Status">
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="ALL">All Statuses</option>
              <option value="Paid">Fully Paid (12/12)</option>
              <option value="Partial">Partial (1–11 mo)</option>
              <option value="Unpaid">Unpaid (0 mo)</option>
            </select>
          </Field>

          <Field label="Months Paid Filter">
            <select value={monthsFilter} onChange={(e) => setMonthsFilter(e.target.value)}>
              <option value="ALL">Any</option>
              <option value="0">0 Months (Unpaid)</option>
              <option value="1">1+ Month Paid</option>
              <option value="3">3+ Months Paid</option>
              <option value="6">6+ Months Paid</option>
              <option value="12">12 Months Paid (Full)</option>
            </select>
          </Field>

          <Field label="Academic Year">
            <select value={yearKey} onChange={(e) => setYearKey(e.target.value)}>
              <option value="2024-25">2024-25</option>
              <option value="2025-26">2025-26</option>
              <option value="2026-27">2026-27</option>
              <option value="2027-28">2027-28</option>
            </select>
          </Field>
        </div>
      </Panel>

      {/* Main Table */}
      {viewTab === "history" ? (
        <Panel title="Payment History & Fee Receipts">
          <div className="padded" style={{ display: "grid", gap: 10 }}>
            {(() => {
              const allPayments = filtered
                .flatMap((row) =>
                  (row.payments || []).map((p, idx) => ({
                    row,
                    p,
                    key: p.id || `${row.studentId}-${idx}`,
                  })),
                )
                .sort((a, b) =>
                  String(b.p.createdAt || b.p.date || "").localeCompare(
                    String(a.p.createdAt || a.p.date || ""),
                  ),
                );
              if (!allPayments.length) {
                return (
                  <p className="muted" style={{ margin: 0 }}>
                    No payments recorded yet for the selected filters.
                  </p>
                );
              }
              return allPayments.map(({ row, p, key }) => (
                <div
                  key={key}
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    padding: "10px 14px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "grid", gap: 2 }}>
                    <strong>
                      {row.studentName}{" "}
                      <small className="muted">
                        ({row.className} · ID: {row.studentIdLabel})
                      </small>
                    </strong>
                    <div className="muted" style={{ fontSize: 12.5 }}>
                      {displayDate(p.date)} · {p.mode || "Offline (Cash)"}
                      {p.referenceNumber ? ` · Ref: ${p.referenceNumber}` : ""}
                      {" · "}
                      {(p.months || [])
                        .map((m) => ACADEMIC_MONTHS[m]?.short)
                        .filter(Boolean)
                        .join(", ") || "—"}
                      {p.note ? ` · ${p.note}` : ""}
                    </div>
                  </div>
                  <div className="actions" style={{ gap: 10 }}>
                    <strong style={{ color: "#15803d" }}>{inr(p.amount)}</strong>
                    <Button
                      icon={Download}
                      onClick={() =>
                        exportStudentFeeSlipPdf({
                          student: row.student,
                          className: row.className,
                          yearKey,
                          monthlyFee: Number(row.monthlyFee || 0),
                          concessionAmount: Number(row.concessionAmount || 0),
                          concessionReason: row.concessionReason || "",
                          paidMonths: row.paidMonths || [],
                          payments: row.payments || [],
                        })
                      }
                    >
                      Receipt PDF
                    </Button>
                  </div>
                </div>
              ));
            })()}
          </div>
        </Panel>
      ) : (
      <Panel title={`Student Fee Status (${filtered.length} students)`}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 960 }}>
            <thead>
              <tr>
                <th style={thStyle("left")}>Student</th>
                <th style={thStyle("left")}>Class</th>
                <th style={thStyle("right")}>Monthly Fee</th>
                <th style={thStyle("left")}>Months Paid (Apr → Mar)</th>
                <th style={thStyle("right")}>Collected</th>
                <th style={thStyle("right")}>Pending</th>
                <th style={thStyle("center")}>Status</th>
                <th style={thStyle("right")}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: 28, textAlign: "center", color: "var(--muted)" }}>
                    No students match the selected filters.
                  </td>
                </tr>
              ) : (
                filtered.map((row) => (
                  <tr key={row.studentId}>
                    <td style={tdStyle("left")}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: "50%",
                            background: "var(--soft)",
                            color: "var(--link)",
                            fontWeight: 700,
                            fontSize: 12,
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          {initialsOf(row.studentName)}
                        </span>
                        <div style={{ display: "grid", gap: 2 }}>
                          <strong style={{ fontSize: 13.5 }}>{row.studentName}</strong>
                          <small className="muted">{row.studentIdLabel}</small>
                          {row.concessionAmount > 0 && (
                            <small style={{ color: "#2563eb", fontWeight: 600 }}>
                              Concession: −{inr(row.concessionAmount)}
                              {row.concessionReason ? ` (${row.concessionReason})` : ""}
                            </small>
                          )}
                        </div>
                      </div>
                    </td>
                    <td style={tdStyle("left")}>{row.className}</td>
                    <td style={tdStyle("right")}>
                      <strong>{row.monthlyFee > 0 ? inr(row.monthlyFee) : "Not set"}</strong>
                    </td>
                    <td style={tdStyle("left")}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <div style={{ display: "flex", gap: 3 }}>
                          {ACADEMIC_MONTHS.map((m) => {
                            const paid = row.paidMonths.includes(m.index);
                            return (
                              <span
                                key={m.index}
                                title={`${m.full}: ${paid ? "Paid" : "Pending"}`}
                                style={{
                                  width: 17,
                                  height: 17,
                                  borderRadius: 4,
                                  fontSize: 9,
                                  fontWeight: 700,
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  background: paid ? "#16a34a" : "var(--soft)",
                                  color: paid ? "#ffffff" : "var(--muted)",
                                  border: paid ? "1px solid #15803d" : "1px solid var(--border)",
                                }}
                              >
                                {m.short[0]}
                              </span>
                            );
                          })}
                        </div>
                        <small style={{ fontWeight: 700, color: "var(--text)" }}>
                          {row.paidCount}/12
                        </small>
                      </div>
                    </td>
                    <td style={{ ...tdStyle("right"), color: "#15803d", fontWeight: 600 }}>
                      {inr(row.paidAmount)}
                    </td>
                    <td
                      style={{
                        ...tdStyle("right"),
                        color: row.pendingAmount > 0 ? "#dc2626" : "#15803d",
                        fontWeight: 700,
                      }}
                    >
                      {inr(row.pendingAmount)}
                    </td>
                    <td style={tdStyle("center")}>
                      <StatusBadge
                        tone={
                          row.status === "Paid"
                            ? "green"
                            : row.status === "Partial"
                              ? "amber"
                              : "red"
                        }
                      >
                        {row.status}
                      </StatusBadge>
                    </td>
                    <td style={tdStyle("right")}>
                      <Button
                        icon={canEdit ? Pencil : IndianRupee}
                        onClick={() => openManage(row)}
                      >
                        {canEdit ? "Manage" : "Details"}
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>
      )}

      {/* Manage / Details Modal */}
      {selectedRow && (
        <Modal
          title={`${canEdit ? "Manage Fees" : "Fee Details"} · ${selectedRow.studentName}`}
          onClose={() => setSelectedRow(null)}
        >
          <div style={{ display: "grid", gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <div>
                <strong>{selectedRow.studentName}</strong>
                <div className="muted" style={{ fontSize: 12.5 }}>
                  {selectedRow.className} · ID: {selectedRow.studentIdLabel} · Year {yearKey}
                </div>
              </div>
              <StatusBadge
                tone={
                  draftMonths.length >= 12
                    ? "green"
                    : draftMonths.length > 0
                      ? "amber"
                      : "red"
                }
              >
                {draftMonths.length}/12 months paid
              </StatusBadge>
            </div>

            {canEdit && (
              <Field label="Monthly Fee (₹)">
                <input
                  type="number"
                  min="0"
                  value={draftMonthlyFee}
                  onChange={(e) => setDraftMonthlyFee(e.target.value)}
                  placeholder="e.g. 2500"
                />
              </Field>
            )}

            {canEdit && (
              <div style={{ display: "grid", gap: 6 }}>
                <small className="muted" style={{ fontWeight: 700, textTransform: "uppercase" }}>
                  Quick Select Plan
                </small>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {[
                    [1, "1 Month"],
                    [3, "3 Months"],
                    [6, "6 Months"],
                    [12, "12 Months (Full)"],
                    [0, "Clear All"],
                  ].map(([cnt, lbl]) => (
                    <Button key={cnt} onClick={() => applyPreset(cnt)}>
                      {lbl}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: "grid", gap: 6 }}>
              <small className="muted" style={{ fontWeight: 700, textTransform: "uppercase" }}>
                Months ({yearKey})
              </small>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                  gap: 8,
                }}
              >
                {ACADEMIC_MONTHS.map((m) => {
                  const isPaid = draftMonths.includes(m.index);
                  return (
                    <button
                      key={m.index}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => toggleMonth(m.index)}
                      style={{
                        padding: "9px 8px",
                        borderRadius: 9,
                        border: isPaid ? "1px solid #15803d" : "1px solid var(--border)",
                        background: isPaid ? "rgba(22, 163, 74, 0.14)" : "var(--soft)",
                        color: isPaid ? "#15803d" : "var(--text)",
                        fontWeight: 700,
                        fontSize: 12.5,
                        cursor: canEdit ? "pointer" : "default",
                        display: "grid",
                        gap: 2,
                        textAlign: "center",
                      }}
                    >
                      <span>{m.short}</span>
                      <small style={{ fontSize: 10.5, fontWeight: 600 }}>
                        {isPaid ? "Paid" : "Pending"}
                      </small>
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(4, 1fr)",
                gap: 8,
                padding: 12,
                borderRadius: 10,
                background: "var(--soft)",
                border: "1px solid var(--border)",
                textAlign: "center",
              }}
            >
              <div>
                <small className="muted">Annual Total</small>
                <div><strong>{inr(Number(draftMonthlyFee || 0) * 12)}</strong></div>
              </div>
              <div>
                <small className="muted">Concession</small>
                <div style={{ color: "#2563eb" }}>
                  <strong>−{inr(Math.max(0, Number(draftConcession || 0)))}</strong>
                </div>
              </div>
              <div>
                <small className="muted">Collected</small>
                <div style={{ color: "#15803d" }}>
                  <strong>{inr(Number(draftMonthlyFee || 0) * draftMonths.length)}</strong>
                </div>
              </div>
              <div>
                <small className="muted">Pending</small>
                <div style={{ color: "#dc2626" }}>
                  <strong>
                    {inr(
                      Math.max(
                        0,
                        Number(draftMonthlyFee || 0) * 12 -
                          Math.max(0, Number(draftConcession || 0)) -
                          Number(draftMonthlyFee || 0) * draftMonths.length,
                      ),
                    )}
                  </strong>
                </div>
              </div>
            </div>

            {canEdit && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                  gap: 10,
                }}
              >
                <Field label="Direct Concession / Discount (₹)">
                  <input
                    type="number"
                    min="0"
                    value={draftConcession}
                    onChange={(e) => setDraftConcession(e.target.value)}
                    placeholder="e.g. 2000"
                  />
                </Field>
                <Field label="Concession Reason">
                  <input
                    value={draftConcessionReason}
                    onChange={(e) => setDraftConcessionReason(e.target.value)}
                    placeholder="e.g. Sibling discount / Merit / Staff child"
                  />
                </Field>
              </div>
            )}

            {canEdit && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                  gap: 10,
                }}
              >
                <Field label="Payment Mode">
                  <select
                    value={draftMode}
                    onChange={(e) => {
                      setDraftMode(e.target.value);
                      if (!/online|upi|bank/i.test(e.target.value)) {
                        setDraftRefNumber("");
                      }
                    }}
                  >
                    <option value="Offline (Cash)">Offline (Cash)</option>
                    <option value="Online (UPI / Bank)">Online (UPI / Bank)</option>
                  </select>
                </Field>
                {/online|upi|bank/i.test(draftMode) && (
                  <Field label="IRN / UTR / Transaction No." required>
                    <input
                      required
                      value={draftRefNumber}
                      onChange={(e) => setDraftRefNumber(e.target.value)}
                      placeholder="Enter online transaction / IRN number"
                    />
                  </Field>
                )}
                <Field label="Payment Date">
                  <input
                    type="date"
                    value={draftDate}
                    onChange={(e) => setDraftDate(e.target.value)}
                  />
                </Field>
                <Field label="Note (optional)">
                  <input
                    value={draftNote}
                    onChange={(e) => setDraftNote(e.target.value)}
                    placeholder="e.g. Q1 paid"
                  />
                </Field>
              </div>
            )}

            {selectedRow.payments.length > 0 && (
              <div style={{ display: "grid", gap: 6 }}>
                <small className="muted" style={{ fontWeight: 700, textTransform: "uppercase" }}>
                  Payment History
                </small>
                <div style={{ maxHeight: 140, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 10 }}>
                  {selectedRow.payments.map((p, i) => (
                    <div
                      key={p.id || i}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        padding: "8px 12px",
                        borderBottom: i < selectedRow.payments.length - 1 ? "1px solid var(--border)" : "none",
                        fontSize: 12.5,
                      }}
                    >
                      <div>
                        <strong>{inr(p.amount)}</strong> · {p.mode || "Offline (Cash)"}
                        {p.referenceNumber ? ` · Ref: ${p.referenceNumber}` : ""}
                        <div className="muted" style={{ fontSize: 11.5 }}>
                          {displayDate(p.date)} · {(p.months || []).map((m) => ACADEMIC_MONTHS[m]?.short).filter(Boolean).join(", ")}
                          {p.note ? ` · ${p.note}` : ""}
                        </div>
                      </div>
                      <small className="muted">{p.recordedBy || "Staff"}</small>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="actions between">
              <div style={{ display: "flex", gap: 8 }}>
                <Button onClick={() => setSelectedRow(null)}>Close</Button>
                <Button
                  icon={Download}
                  onClick={() =>
                    exportStudentFeeSlipPdf({
                      student: selectedRow.student,
                      className: selectedRow.className,
                      yearKey,
                      monthlyFee: Number(draftMonthlyFee || 0),
                      concessionAmount: Math.max(0, Number(draftConcession || 0)),
                      concessionReason: draftConcessionReason.trim(),
                      paidMonths: draftMonths,
                      payments: selectedRow.payments,
                    })
                  }
                >
                  Download Fee Slip PDF
                </Button>
              </div>
              {canEdit && (
                <Button kind="primary" icon={Save} disabled={busy} onClick={saveStudentFee}>
                  {busy ? "Saving..." : "Save Fee Status"}
                </Button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Bulk Set Class Fee Structure Modal */}
      {bulkOpen && canEdit && (
        <Modal title="Set Class Fee Structure" onClose={() => setBulkOpen(false)}>
          <div style={{ display: "grid", gap: 12 }}>
            <div style={{ display: "grid", gap: 6 }}>
              <div className="actions between">
                <small style={{ fontWeight: 700 }}>
                  Select Class(es){" "}
                  <span className="muted" style={{ fontWeight: 400 }}>
                    ({bulkClassIds.length ? `${bulkClassIds.length} selected` : "All classes if none checked"})
                  </span>
                </small>
                <div className="actions" style={{ gap: 6 }}>
                  <Button
                    type="button"
                    onClick={() => setBulkClassIds(classes.map((c) => c.id))}
                  >
                    Select all
                  </Button>
                  <Button
                    type="button"
                    disabled={!bulkClassIds.length}
                    onClick={() => setBulkClassIds([])}
                  >
                    Clear
                  </Button>
                </div>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
                  gap: 6,
                  maxHeight: 160,
                  overflowY: "auto",
                  padding: 8,
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                }}
              >
                {classes.map((c) => {
                  const checked = bulkClassIds.includes(c.id);
                  const lbl = [c.name, c.section].filter(Boolean).join(" · ");
                  return (
                    <label
                      key={c.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "5px 8px",
                        borderRadius: 8,
                        fontSize: 12.5,
                        cursor: "pointer",
                        background: checked ? "rgba(29, 78, 216, 0.08)" : "transparent",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setBulkClassIds((prev) =>
                            e.target.checked
                              ? [...prev, c.id]
                              : prev.filter((id) => id !== c.id),
                          )
                        }
                      />
                      <span>{lbl}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="clerk-form-grid">
              <Field label="Monthly Tuition Fee (₹)">
                <input
                  type="number"
                  min="0"
                  value={bulkFee}
                  onChange={(e) => setBulkFee(e.target.value)}
                  placeholder="e.g. 2500"
                />
              </Field>
              <Field label="Exam Fee / Year (₹, optional)">
                <input
                  type="number"
                  min="0"
                  value={bulkExamFee}
                  onChange={(e) => setBulkExamFee(e.target.value)}
                  placeholder="e.g. 1200"
                />
              </Field>
              <Field label="Library / Lab Fee / Year (₹, optional)">
                <input
                  type="number"
                  min="0"
                  value={bulkLibraryFee}
                  onChange={(e) => setBulkLibraryFee(e.target.value)}
                  placeholder="e.g. 800"
                />
              </Field>
            </div>

            <div
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: "var(--soft)",
                border: "1px solid var(--border)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                fontSize: 13,
              }}
            >
              <span>Annual Total (12 months + extras)</span>
              <strong>
                {inr(
                  Math.max(0, Number(bulkFee || 0)) * 12 +
                    Math.max(0, Number(bulkExamFee || 0)) +
                    Math.max(0, Number(bulkLibraryFee || 0)),
                )}
              </strong>
            </div>

            <small className="muted">
              Same fee structure applies to all selected classes while keeping
              every student&apos;s already-paid months intact. Synced to Admin,
              Clerk, and Student portals.
            </small>
            <div className="actions between">
              <Button onClick={() => setBulkOpen(false)}>Cancel</Button>
              <Button kind="primary" disabled={busy} onClick={applyBulkFee}>
                {busy
                  ? "Applying..."
                  : bulkClassIds.length
                    ? `Apply to ${bulkClassIds.length} Class(es)`
                    : "Apply to All Classes"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default StudentFeeTracker;
