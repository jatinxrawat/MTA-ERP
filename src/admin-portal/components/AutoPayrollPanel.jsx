import { useMemo, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  FileText,
  History,
  IndianRupee,
  Send,
  Users,
} from "lucide-react";
import { Button, Panel, StatusBadge } from "../../shared/components/ui/index.jsx";
import { useToast } from "../../shared/context/ToastContext.jsx";
import { audit, transaction, uid } from "../../shared/database/database.js";
import { requireAdmin } from "../../shared/services/authService.js";
import {
  calculateCyclePayroll,
  joiningDateCycle,
} from "../../shared/services/teacherPayroll.js";
import { dayOffset, displayDate, today } from "../../shared/utils/dates.js";
import { formatINR } from "../../shared/utils/moneyUtils.js";
import { exportPayrollPdf } from "../../shared/utils/payrollExport.js";

function toINR(rupees) {
  return formatINR(Math.round(Number(rupees || 0) * 100));
}

function initialsOf(name) {
  return String(name || "T")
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
  gap: 5,
  boxShadow: "var(--shadow)",
});

const pillBtn = {
  display: "inline-flex",
  alignItems: "center",
  gap: 5,
  padding: "6px 11px",
  fontSize: 12.5,
  fontWeight: 600,
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "var(--card)",
  color: "var(--text)",
  cursor: "pointer",
};

const thStyle = (align = "left") => ({
  padding: "11px 16px",
  textAlign: align,
  fontSize: 11.5,
  fontWeight: 700,
  letterSpacing: "0.05em",
  textTransform: "uppercase",
  color: "var(--muted)",
  background: "var(--soft)",
  borderBottom: "1px solid var(--border)",
  whiteSpace: "nowrap",
});

const tdStyle = (align = "left") => ({
  padding: "14px 16px",
  textAlign: align,
  borderBottom: "1px solid var(--border)",
  verticalAlign: "middle",
  whiteSpace: "nowrap",
});

export function AutoPayrollPanel({ db }) {
  const { notify } = useToast();
  const [busyId, setBusyId] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [historyMonth, setHistoryMonth] = useState("");
  const [historyTeacher, setHistoryTeacher] = useState("");

  const rows = useMemo(() => {
    const teachers = (db?.teachers || []).filter(
      (t) => t.status !== "Archived" && t.status !== "Inactive",
    );
    const settings = db?.teacherSalarySettings || [];
    const existing = db?.payrollRecords || [];
    const calendar = {
      sessionId: db?.sessionId,
      academicSessions: db?.academicSessions || [],
      academicEvents: db?.academicEvents || [],
    };
    const asOf = today();

    return teachers.map((t) => {
      const setting = settings.find((s) => s.teacherId === t.id);
      const baseSalary = Number(setting?.monthlySalary || t.salary || 0);
      const cycle = joiningDateCycle(t.joiningDate, asOf);
      const unlockDate = dayOffset(-2, cycle.nextAnchor);
      const isUnlocked = asOf >= unlockDate;
      const published = existing.find(
        (p) =>
          p.teacherId === t.id &&
          ((p.cycleStart && p.cycleStart === cycle.cycleStart) ||
            p.monthKey === cycle.monthKey),
      );

      let calc = null;
      if (baseSalary > 0) {
        const extraPaidLeave =
          (db?.teacherLeaveExceptions || []).find(
            (e) => e.teacherId === t.id && e.monthKey === cycle.monthKey,
          )?.extraPaidLeave ?? 0;
        try {
          calc = calculateCyclePayroll({
            attendance: db?.staffAttendance || [],
            leaveApplications: db?.leaveApplications || [],
            calendar,
            teacherId: t.id,
            cycleStart: cycle.cycleStart,
            cycleEnd: cycle.cycleEnd,
            salary: baseSalary,
            paidLeaveAllowance: setting?.paidLeaveAllowance ?? 0,
            extraPaidLeave,
            unpaidLeaveRate: setting?.unpaidLeaveRate ?? 0,
          });
        } catch {
          calc = null;
        }
      }

      return {
        teacher: t,
        setting,
        baseSalary,
        cycle,
        unlockDate,
        isUnlocked,
        calc,
        published,
      };
    });
  }, [db]);

  // All historical payroll records (previous months & published payouts)
  const allHistory = useMemo(() => {
    const tMap = new Map((db?.teachers || []).map((t) => [t.id, t]));
    return [...(db?.payrollRecords || [])]
      .sort((a, b) => {
        const dm = String(b.monthKey || "").localeCompare(String(a.monthKey || ""));
        if (dm !== 0) return dm;
        return String(b.paymentDate || b.publishedAt || "").localeCompare(
          String(a.paymentDate || a.publishedAt || ""),
        );
      })
      .map((p) => {
        const t = tMap.get(p.teacherId);
        return {
          id: p.id,
          teacherId: p.teacherId,
          teacherName: p.employeeName || t?.name || "Teacher",
          employeeId: p.employeeId || t?.employeeId || "—",
          joiningDate: p.joiningDate || t?.joiningDate || "",
          monthKey: p.monthKey || "—",
          cycleStart: p.cycleStart || "",
          cycleEnd: p.cycleEnd || "",
          baseSalary: Number(p.basic ?? p.earnings?.[0]?.amount ?? 0),
          leaveDeduction: Number(p.totalDeductions ?? p.unpaidLeaveDeduction ?? 0),
          unpaidLeaveDays: Number(p.unpaidLeaveDays ?? 0),
          netSalary: Number(p.netSalary ?? 0),
          paymentDate: p.paymentDate || (p.publishedAt ? String(p.publishedAt).slice(0, 10) : ""),
          status: p.status || "Draft",
          paymentStatus: p.paymentStatus || "Pending",
        };
      });
  }, [db]);

  const filteredHistory = useMemo(
    () =>
      allHistory.filter((h) => {
        if (historyMonth && h.monthKey !== historyMonth) return false;
        if (historyTeacher && h.teacherId !== historyTeacher) return false;
        return true;
      }),
    [allHistory, historyMonth, historyTeacher],
  );

  const historyMonths = useMemo(
    () => [...new Set(allHistory.map((h) => h.monthKey).filter(Boolean))],
    [allHistory],
  );

  const approvable = rows.filter(
    (r) => r.calc && r.isUnlocked && r.published?.status !== "Published",
  );

  const summary = useMemo(() => {
    let cycleTotal = 0;
    let pendingTotal = 0;
    let paidTotal = 0;
    let paidCount = 0;
    for (const item of rows) {
      const isPub = item.published?.status === "Published";
      const val = isPub
        ? Number(item.published.netSalary || 0)
        : Number(item.calc?.netSalary || 0);
      cycleTotal += val;
      if (isPub) {
        paidTotal += val;
        paidCount += 1;
      } else if (item.calc) {
        pendingTotal += val;
      }
    }
    return {
      staffCount: rows.length,
      configuredCount: rows.filter((r) => r.baseSalary > 0).length,
      cycleTotal,
      pendingTotal,
      pendingCount: approvable.length,
      paidTotal,
      paidCount,
    };
  }, [rows, approvable.length]);

  const exportableCurrent = useMemo(
    () =>
      rows.map((item) => ({
        teacherName: item.teacher.name,
        employeeId: item.teacher.employeeId || "",
        joiningDate: item.teacher.joiningDate || "",
        cycleStart: item.cycle.cycleStart,
        cycleEnd: item.cycle.cycleEnd,
        monthKey: item.cycle.monthKey,
        baseSalary: item.baseSalary,
        leaveDeduction: item.calc?.unpaidLeaveDeduction || 0,
        unpaidLeaveDays: item.calc?.unpaidLeaveDays || 0,
        netSalary:
          item.published?.status === "Published"
            ? Number(item.published.netSalary || 0)
            : Number(item.calc?.netSalary || 0),
        paymentDate: item.published?.paymentDate || "",
        status:
          item.published?.status === "Published"
            ? "Published"
            : item.calc
              ? "Pending"
              : "No Salary Set",
      })),
    [rows],
  );

  async function publishRows(targets) {
    if (!targets.length) return;
    await transaction((draftDb) => {
      const actor = requireAdmin(draftDb);
      const now = new Date().toISOString();
      const payDate = today();
      const list = (draftDb.payrollRecords ||= []);

      for (const item of targets) {
        const { teacher, cycle, calc, published } = item;
        if (!calc) continue;
        // Strict once-per-month/cycle approval guard (Admin or Clerk)
        const alreadyPublished = list.find(
          (p) =>
            p.teacherId === teacher.id &&
            p.status === "Published" &&
            ((p.cycleStart && p.cycleStart === cycle.cycleStart) ||
              p.monthKey === cycle.monthKey),
        );
        if (alreadyPublished) {
          if (targets.length === 1) {
            throw Error(
              `Salary for ${teacher.name} (${cycle.monthKey}) is already approved & published this cycle.`,
            );
          }
          continue;
        }
        const unlockDate = dayOffset(-2, cycle.nextAnchor);
        if (today() < unlockDate) {
          if (targets.length === 1) {
            throw Error(
              `Approval for ${teacher.name} opens on ${displayDate(unlockDate)} (2 days before joining date).`,
            );
          }
          continue;
        }
        const recordData = {
          sessionId: draftDb.sessionId,
          teacherId: teacher.id,
          employeeName: teacher.name,
          employeeId: teacher.employeeId || "",
          monthKey: cycle.monthKey,
          cycleStart: cycle.cycleStart,
          cycleEnd: cycle.cycleEnd,
          joiningDate: teacher.joiningDate || "",
          basic: calc.basic,
          earnings: [{ label: "Monthly salary", amount: calc.basic }],
          paidLeaveAllowance: calc.paidLeaveAllowance,
          leaveDays: calc.leaveDays,
          unpaidLeaveDays: calc.unpaidLeaveDays,
          unpaidLeaveRate: calc.unpaidLeaveRate,
          unpaidLeaveDeduction: calc.unpaidLeaveDeduction,
          leaveSummary: {
            workingDays: calc.workingDays,
            leaveDays: calc.leaveDays,
            paidLeaveAllowance: calc.paidLeaveAllowance,
            remainingPaidLeave: Math.max(
              0,
              Math.round((calc.paidLeaveAllowance - calc.leaveDays + Number.EPSILON) * 100) / 100,
            ),
            unpaidLeaveDays: calc.unpaidLeaveDays,
            unpaidLeaveRate: calc.unpaidLeaveRate,
            unpaidLeaveDeduction: calc.unpaidLeaveDeduction,
          },
          allowances: 0,
          totalAllowances: 0,
          deduction: 0,
          totalDeductions: calc.unpaidLeaveDeduction,
          workingDays: calc.workingDays,
          netSalary: calc.netSalary,
          paymentStatus: "Paid",
          paymentDate: payDate,
          status: "Published",
          autoCalculated: true,
          approvedAt: now,
          publishedAt: now,
          updatedAt: now,
        };

        if (published) {
          const existing = list.find((p) => p.id === published.id);
          if (existing) {
            const before = structuredClone(existing);
            Object.assign(existing, recordData);
            audit(
              draftDb,
              actor,
              "Approved & published auto-payroll",
              "payrollRecords",
              existing.id,
              before,
              existing,
              `${teacher.name} · ${cycle.cycleStart} to ${cycle.cycleEnd}`,
            );
            continue;
          }
        }
        const created = { id: uid(), createdAt: now, ...recordData };
        list.unshift(created);
        audit(
          draftDb,
          actor,
          "Approved & published auto-payroll",
          "payrollRecords",
          created.id,
          null,
          created,
          `${teacher.name} · ${cycle.cycleStart} to ${cycle.cycleEnd}`,
        );
      }
    });
  }

  async function approveOne(item) {
    setBusyId(item.teacher.id);
    try {
      await publishRows([item]);
      notify(`Salary published for ${item.teacher.name} — receipt & notification sent!`);
    } catch (err) {
      notify(err.message || "Could not publish salary", true);
    } finally {
      setBusyId("");
    }
  }

  async function approveAll() {
    setBulkBusy(true);
    try {
      await publishRows(approvable);
      notify(`Published ${approvable.length} salary receipt(s) — teachers notified!`);
    } catch (err) {
      notify(err.message || "Could not publish all salaries", true);
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleExportPdf() {
    try {
      await exportPayrollPdf({
        currentRows: exportableCurrent,
        historyRows: filteredHistory,
        summary,
      });
      notify("Payroll PDF report downloaded");
    } catch (err) {
      notify(err.message || "Could not export PDF", true);
    }
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {/* Executive KPI Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: 12,
        }}
      >
        <div style={cardStyle("#2563eb")}>
          <small className="muted" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Users size={14} /> Active Teachers
          </small>
          <strong style={{ fontSize: 24 }}>{summary.staffCount}</strong>
          <small className="muted">{summary.configuredCount} with salary set</small>
        </div>
        <div style={cardStyle("#0d9488")}>
          <small className="muted" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <IndianRupee size={14} /> Current Cycle Total
          </small>
          <strong style={{ fontSize: 24 }}>{toINR(summary.cycleTotal)}</strong>
          <small className="muted">Joining-date cycle</small>
        </div>
        <div style={cardStyle("#d97706")}>
          <small className="muted" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Clock size={14} /> Pending Approval
          </small>
          <strong style={{ fontSize: 24, color: "#b45309" }}>
            {toINR(summary.pendingTotal)}
          </strong>
          <small className="muted">{summary.pendingCount} teacher(s) awaiting</small>
        </div>
        <div style={cardStyle("#16a34a")}>
          <small className="muted" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <CheckCircle2 size={14} /> Paid / Published
          </small>
          <strong style={{ fontSize: 24, color: "#15803d" }}>
            {toINR(summary.paidTotal)}
          </strong>
          <small className="muted">{summary.paidCount} receipt(s) sent</small>
        </div>
      </div>

      {/* Current Cycle Auto-Payroll */}
      <Panel
        title="Current Cycle · Auto-Payroll"
        icon={CalendarDays}
        action={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button type="button" style={pillBtn} onClick={handleExportPdf}>
              <FileText size={14} style={{ color: "#dc2626" }} /> Export PDF
            </button>
            {approvable.length > 0 && (
              <Button
                kind="primary"
                icon={Send}
                disabled={bulkBusy}
                onClick={approveAll}
                style={{ minHeight: 34, padding: "5px 12px", fontSize: 12.5 }}
              >
                {bulkBusy
                  ? "Publishing..."
                  : `Approve All (${approvable.length})`}
              </Button>
            )}
          </div>
        }
      >
        <div className="padded" style={{ display: "grid", gap: 12 }}>
          <div className="table-wrap" style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", minWidth: 920, borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={thStyle("left")}>Teacher</th>
                  <th style={thStyle("left")}>Joining Date</th>
                  <th style={thStyle("left")}>Salary Cycle</th>
                  <th style={thStyle("right")}>Base</th>
                  <th style={thStyle("right")}>Leave Ded.</th>
                  <th style={thStyle("right")}>Net Payable</th>
                  <th style={thStyle("center")}>Status</th>
                  <th style={thStyle("right")}>Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => {
                  const { teacher, cycle, calc, published, baseSalary } = item;
                  const isPublished = published?.status === "Published";
                  return (
                    <tr key={teacher.id}>
                      <td style={tdStyle("left")}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <span
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: "50%",
                              background: "var(--soft)",
                              color: "var(--link)",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: 12,
                              fontWeight: 700,
                              flexShrink: 0,
                            }}
                          >
                            {initialsOf(teacher.name)}
                          </span>
                          <div>
                            <strong style={{ display: "block" }}>{teacher.name}</strong>
                            <small className="muted">
                              {teacher.employeeId || "No ID"}
                              {teacher.department ? ` · ${teacher.department}` : ""}
                            </small>
                          </div>
                        </div>
                      </td>
                      <td style={tdStyle("left")}>
                        <span
                          style={{
                            fontSize: 12,
                            padding: "4px 9px",
                            borderRadius: 6,
                            background: "var(--soft)",
                            color: "var(--text)",
                            fontWeight: 550,
                          }}
                        >
                          {teacher.joiningDate ? displayDate(teacher.joiningDate) : "1st (default)"}
                        </span>
                      </td>
                      <td style={tdStyle("left")}>
                        <small style={{ fontWeight: 550 }}>
                          {displayDate(cycle.cycleStart)} → {displayDate(cycle.cycleEnd)}
                        </small>
                      </td>
                      <td style={{ ...tdStyle("right"), fontVariantNumeric: "tabular-nums" }}>
                        {baseSalary > 0 ? toINR(baseSalary) : "—"}
                      </td>
                      <td style={{ ...tdStyle("right"), fontVariantNumeric: "tabular-nums" }}>
                        {calc ? (
                          calc.unpaidLeaveDeduction > 0 ? (
                            <span
                              style={{
                                display: "inline-block",
                                padding: "2px 7px",
                                borderRadius: 99,
                                background: "#fef2f2",
                                color: "#dc2626",
                                fontSize: 11.5,
                                fontWeight: 600,
                              }}
                            >
                              -{toINR(calc.unpaidLeaveDeduction)} ({calc.unpaidLeaveDays}d)
                            </span>
                          ) : (
                            <span className="muted">₹0</span>
                          )
                        ) : (
                          "—"
                        )}
                      </td>
                      <td style={{ ...tdStyle("right"), fontVariantNumeric: "tabular-nums" }}>
                        <strong style={{ fontSize: 14.5 }}>
                          {isPublished
                            ? toINR(published.netSalary)
                            : calc
                              ? toINR(calc.netSalary)
                              : "—"}
                        </strong>
                      </td>
                      <td style={tdStyle("center")}>
                        {isPublished ? (
                          <StatusBadge status="Published" />
                        ) : calc ? (
                          <StatusBadge status="Pending" />
                        ) : (
                          <small className="muted">Set salary above</small>
                        )}
                      </td>
                      <td style={tdStyle("right")}>
                        {isPublished ? (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              color: "#15803d",
                              fontSize: 12.5,
                              fontWeight: 650,
                              background: "#f0fdf4",
                              padding: "4px 10px",
                              borderRadius: 99,
                              border: "1px solid #bbf7d0",
                            }}
                          >
                            <CheckCircle2 size={13} /> Paid &amp; Sent
                          </span>
                        ) : calc && !item.isUnlocked ? (
                          <span
                            title={`Approval unlocks 2 days before joining date (${displayDate(item.unlockDate)})`}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              color: "var(--muted)",
                              fontSize: 12,
                              fontWeight: 600,
                              background: "var(--soft)",
                              padding: "4px 10px",
                              borderRadius: 99,
                              border: "1px solid var(--border)",
                            }}
                          >
                            <Clock size={12} /> Unlocks {displayDate(item.unlockDate)}
                          </span>
                        ) : calc ? (
                          <Button
                            kind="primary"
                            disabled={busyId === teacher.id || bulkBusy}
                            onClick={() => approveOne(item)}
                            style={{ minHeight: 32, padding: "4px 12px", fontSize: 12 }}
                          >
                            {busyId === teacher.id ? "Sending..." : "Approve & Pay"}
                          </Button>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!rows.length && (
                  <tr>
                    <td colSpan={8} style={{ textAlign: "center", padding: 24 }}>
                      <small className="muted">No active teachers found.</small>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </Panel>

      {/* Previous Months / Full Payment History */}
      <Panel
        title="Previous Months · Payment History"
        icon={History}
        action={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <select
              value={historyMonth}
              onChange={(e) => setHistoryMonth(e.target.value)}
              style={{ minHeight: 32, padding: "4px 8px", fontSize: 12.5 }}
            >
              <option value="">All months</option>
              {historyMonths.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <select
              value={historyTeacher}
              onChange={(e) => setHistoryTeacher(e.target.value)}
              style={{ minHeight: 32, padding: "4px 8px", fontSize: 12.5 }}
            >
              <option value="">All teachers</option>
              {(db?.teachers || []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        }
      >
        <div className="padded">
          {filteredHistory.length > 0 ? (
            <div className="table-wrap" style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", minWidth: 880, borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={thStyle("left")}>Month</th>
                    <th style={thStyle("left")}>Teacher</th>
                    <th style={thStyle("left")}>Cycle Period</th>
                    <th style={thStyle("right")}>Base</th>
                    <th style={thStyle("right")}>Deductions</th>
                    <th style={thStyle("right")}>Net Paid</th>
                    <th style={thStyle("left")}>Paid Date</th>
                    <th style={thStyle("center")}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredHistory.map((h) => (
                    <tr key={h.id}>
                      <td style={tdStyle("left")}><strong>{h.monthKey}</strong></td>
                      <td style={tdStyle("left")}>
                        <strong>{h.teacherName}</strong>
                        <div>
                          <small className="muted">{h.employeeId}</small>
                        </div>
                      </td>
                      <td style={tdStyle("left")}>
                        <small>
                          {h.cycleStart && h.cycleEnd
                            ? `${displayDate(h.cycleStart)} → ${displayDate(h.cycleEnd)}`
                            : h.monthKey}
                        </small>
                      </td>
                      <td style={{ ...tdStyle("right"), fontVariantNumeric: "tabular-nums" }}>
                        {toINR(h.baseSalary)}
                      </td>
                      <td style={{ ...tdStyle("right"), fontVariantNumeric: "tabular-nums" }}>
                        {h.leaveDeduction > 0 ? (
                          <span style={{ color: "#dc2626", fontWeight: 600 }}>
                            -{toINR(h.leaveDeduction)}
                          </span>
                        ) : (
                          <span className="muted">₹0</span>
                        )}
                      </td>
                      <td style={{ ...tdStyle("right"), fontVariantNumeric: "tabular-nums" }}>
                        <strong style={{ color: "#15803d" }}>{toINR(h.netSalary)}</strong>
                      </td>
                      <td style={tdStyle("left")}>
                        {h.paymentDate ? displayDate(h.paymentDate) : "—"}
                      </td>
                      <td style={tdStyle("center")}>
                        <StatusBadge status={h.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted" style={{ margin: 0, textAlign: "center", padding: 18 }}>
              No previous salary payment records found for the selected filter.
            </p>
          )}
        </div>
      </Panel>
    </div>
  );
}
