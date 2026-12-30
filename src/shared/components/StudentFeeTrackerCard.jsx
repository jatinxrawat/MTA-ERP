import { useMemo, useState } from "react";
import { CheckCircle2, Clock, Download, IndianRupee } from "lucide-react";
import { Button, Panel, StatusBadge } from "./ui/index.jsx";
import { ACADEMIC_MONTHS, currentAcademicYearKey } from "./StudentFeeTracker.jsx";
import { exportStudentFeeSlipPdf } from "../utils/studentFeeTrackerPdf.js";
import { displayDate } from "../utils/dates.js";

function inr(n) {
  return "₹" + Math.round(Number(n || 0)).toLocaleString("en-IN");
}

/**
 * Compact read-only 12-month fee tracker card with Fee Slip PDF download.
 * Used in Student Portal and inside Admin/Clerk Student Profile → Fees tab.
 */
export function StudentFeeTrackerCard({
  db,
  studentFeePlans,
  studentId,
  student,
  className = "—",
}) {
  const [yearKey, setYearKey] = useState(currentAcademicYearKey);

  const sourcePlans = studentFeePlans ?? db?.studentFeePlans ?? [];
  const plan = useMemo(() => {
    return (
      sourcePlans.find((p) => p.studentId === studentId && p.yearKey === yearKey) ||
      sourcePlans.find((p) => p.studentId === studentId) ||
      null
    );
  }, [sourcePlans, studentId, yearKey]);

  const resolvedStudent =
    student || (db?.students || []).find((s) => s.id === studentId) || null;
  const resolvedClass =
    className && className !== "—"
      ? className
      : (() => {
          const c = (db?.classes || []).find((x) => x.id === resolvedStudent?.classId);
          return c ? [c.name, c.section].filter(Boolean).join(" - ") : "—";
        })();

  if (!plan) return null;

  const monthlyFee = Number(plan.monthlyFee || 0);
  const paidMonths = Array.isArray(plan.paidMonths)
    ? [...new Set(plan.paidMonths.filter((m) => m >= 0 && m <= 11))].sort((a, b) => a - b)
    : [];
  const paidCount = paidMonths.length;
  const annualTotal = monthlyFee * 12;
  const paidAmount = paidCount * monthlyFee;
  const pendingAmount = Math.max(0, annualTotal - paidAmount);
  const status = paidCount >= 12 ? "Paid" : paidCount > 0 ? "Partial" : "Unpaid";
  const payments = Array.isArray(plan.payments) ? plan.payments : [];

  return (
    <Panel
      title={`Monthly Fee Tracker · ${plan.yearKey || yearKey}`}
      action={
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <StatusBadge tone={status === "Paid" ? "green" : status === "Partial" ? "amber" : "red"}>
            {paidCount}/12 Months Paid
          </StatusBadge>
          <select
            value={yearKey}
            onChange={(e) => setYearKey(e.target.value)}
            aria-label="Academic year"
            style={{ fontSize: 12, padding: "4px 8px" }}
          >
            <option value="2024-25">2024-25</option>
            <option value="2025-26">2025-26</option>
            <option value="2026-27">2026-27</option>
            <option value="2027-28">2027-28</option>
          </select>
          <Button
            icon={Download}
            onClick={() =>
              exportStudentFeeSlipPdf({
                student: resolvedStudent,
                className: resolvedClass,
                yearKey: plan.yearKey || yearKey,
                monthlyFee,
                paidMonths,
                payments,
              })
            }
          >
            Fee Slip PDF
          </Button>
        </div>
      }
    >
      <div className="padded" style={{ display: "grid", gap: 14 }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
            gap: 10,
          }}
        >
          <div style={{ padding: "10px 12px", borderRadius: 10, background: "var(--soft)", border: "1px solid var(--border)" }}>
            <small className="muted" style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <IndianRupee size={13} /> Monthly Fee
            </small>
            <strong style={{ fontSize: 17 }}>{inr(monthlyFee)}</strong>
          </div>
          <div style={{ padding: "10px 12px", borderRadius: 10, background: "rgba(22,163,74,0.08)", border: "1px solid rgba(22,163,74,0.28)" }}>
            <small style={{ display: "flex", alignItems: "center", gap: 5, color: "#15803d" }}>
              <CheckCircle2 size={13} /> Total Paid ({paidCount} mo)
            </small>
            <strong style={{ fontSize: 17, color: "#15803d" }}>{inr(paidAmount)}</strong>
          </div>
          <div style={{ padding: "10px 12px", borderRadius: 10, background: pendingAmount > 0 ? "rgba(220,38,38,0.08)" : "rgba(22,163,74,0.08)", border: `1px solid ${pendingAmount > 0 ? "rgba(220,38,38,0.28)" : "rgba(22,163,74,0.28)"}` }}>
            <small style={{ display: "flex", alignItems: "center", gap: 5, color: pendingAmount > 0 ? "#dc2626" : "#15803d" }}>
              <Clock size={13} /> Pending ({12 - paidCount} mo)
            </small>
            <strong style={{ fontSize: 17, color: pendingAmount > 0 ? "#dc2626" : "#15803d" }}>
              {inr(pendingAmount)}
            </strong>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(72px, 1fr))",
            gap: 8,
          }}
        >
          {ACADEMIC_MONTHS.map((m) => {
            const paid = paidMonths.includes(m.index);
            return (
              <div
                key={m.index}
                style={{
                  padding: "8px 6px",
                  borderRadius: 9,
                  textAlign: "center",
                  border: paid ? "1px solid #15803d" : "1px solid var(--border)",
                  background: paid ? "rgba(22, 163, 74, 0.14)" : "var(--soft)",
                  color: paid ? "#15803d" : "var(--muted)",
                  fontWeight: 700,
                  fontSize: 12,
                }}
              >
                <div>{m.short}</div>
                <small style={{ fontSize: 10.5, fontWeight: 600 }}>
                  {paid ? "Paid" : "Due"}
                </small>
              </div>
            );
          })}
        </div>

        {payments.length > 0 && (
          <div style={{ display: "grid", gap: 6 }}>
            <small className="muted" style={{ fontWeight: 700, textTransform: "uppercase" }}>
              Recent Payments
            </small>
            <div style={{ border: "1px solid var(--border)", borderRadius: 10, overflow: "hidden" }}>
              {payments.slice(0, 5).map((p, idx) => (
                <div
                  key={p.id || idx}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "8px 12px",
                    fontSize: 12.5,
                    borderBottom: idx < Math.min(payments.length, 5) - 1 ? "1px solid var(--border)" : "none",
                  }}
                >
                  <div>
                    <strong>{inr(p.amount)}</strong> · {p.mode || "Cash"}
                    <div className="muted" style={{ fontSize: 11.5 }}>
                      {displayDate(p.date)} · {(p.months || []).map((m) => ACADEMIC_MONTHS[m]?.short).filter(Boolean).join(", ")}
                    </div>
                  </div>
                  <StatusBadge tone="green">Paid</StatusBadge>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}

export default StudentFeeTrackerCard;
