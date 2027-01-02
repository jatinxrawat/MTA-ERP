import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  MapPin,
  Search,
  Users,
  XCircle,
} from "lucide-react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Button, Field, Panel, StatusBadge } from "./ui/index.jsx";
import { displayDate, today } from "../utils/dates.js";

function initialsOf(name) {
  return String(name || "T")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

function fmtHours(minutes) {
  if (!minutes || minutes <= 0) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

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

const cardStyle = (accent) => ({
  background: "var(--card)",
  border: "1px solid var(--border)",
  borderLeft: `4px solid ${accent}`,
  borderRadius: 12,
  padding: "13px 15px",
  display: "grid",
  gap: 3,
});

export function StaffAttendanceSummaryPanel({ db }) {
  const [month, setMonth] = useState(today().slice(0, 7));
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("");

  const classes = useMemo(
    () => (db?.classes || []).filter((c) => c.status !== "Archived"),
    [db?.classes],
  );

  const availableMonths = useMemo(() => {
    const set = new Set([today().slice(0, 7)]);
    for (const r of db?.staffAttendance || []) {
      if (r.date && r.date.length >= 7) set.add(r.date.slice(0, 7));
    }
    return [...set].sort().reverse();
  }, [db?.staffAttendance]);

  const rows = useMemo(() => {
    const teachers = (db?.teachers || []).filter((t) => t.status !== "Archived");
    const records = (db?.staffAttendance || []).filter(
      (r) => !month || (r.date && r.date.startsWith(month)),
    );

    return teachers
      .map((t) => {
        const own = records
          .filter((r) => r.teacherId === t.id)
          .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
        const present = own.filter((r) => r.status === "Present").length;
        const late = own.filter((r) => r.status === "Late" || r.isLate).length;
        const absent = own.filter((r) => r.status === "Absent").length;
        const halfDay = own.filter((r) => r.status === "Half Day").length;
        const onLeave = own.filter((r) => r.status === "On Leave").length;
        const workingDays = own.filter((r) => r.status !== "Holiday").length;
        const attended = own.filter((r) =>
          ["Present", "Late", "Half Day"].includes(r.status),
        ).length;
        const pct = workingDays > 0 ? Math.round((attended * 100) / workingDays) : null;
        const totalMinutes = own.reduce(
          (sum, r) => sum + Number(r.workingMinutes || 0),
          0,
        );
        const latest = own[0] || null;

        return {
          teacher: t,
          present,
          late,
          absent,
          halfDay,
          onLeave,
          workingDays,
          attended,
          pct,
          totalMinutes,
          latest,
        };
      })
      .filter((r) => {
        if (classFilter) {
          const teachesClass = (db?.teacherAssignments || []).some(
            (a) =>
              a.teacherId === r.teacher.id &&
              a.classId === classFilter &&
              a.status !== "Archived",
          );
          if (!teachesClass) return false;
        }
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return `${r.teacher.name} ${r.teacher.employeeId || ""} ${r.teacher.department || ""}`
          .toLowerCase()
          .includes(q);
      });
  }, [db?.teachers, db?.staffAttendance, db?.teacherAssignments, month, search, classFilter]);

  const totals = useMemo(() => {
    const presentSum = rows.reduce((s, r) => s + r.attended, 0);
    const absentSum = rows.reduce((s, r) => s + r.absent, 0);
    const lateSum = rows.reduce((s, r) => s + r.late, 0);
    const withPct = rows.filter((r) => r.pct != null);
    const avgPct = withPct.length
      ? Math.round(withPct.reduce((s, r) => s + r.pct, 0) / withPct.length)
      : 0;
    return { presentSum, absentSum, lateSum, avgPct, hasPct: withPct.length > 0 };
  }, [rows]);

  function exportPdf() {
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    doc.setFillColor(13, 29, 51);
    doc.rect(0, 0, pageW, 24, "F");
    doc.setFillColor(245, 197, 66);
    doc.rect(0, 24, pageW, 1.2, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text("MOTHER TERESA ACADEMY", 14, 11);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    const clsName = classFilter
      ? (() => {
          const c = classes.find((x) => x.id === classFilter);
          return c ? [c.name, c.section].filter(Boolean).join(" - ") : "Selected Class";
        })()
      : "All Classes";
    doc.text(
      `Teacher-wise Attendance Report · Month: ${month || "All Time"} · Filter: ${clsName} · Generated: ${displayDate(today())}`,
      14,
      18,
    );
    autoTable(doc, {
      startY: 31,
      margin: { left: 14, right: 14 },
      head: [["Teacher", "Emp ID", "Present", "Late", "Absent", "Half Day", "Leave", "Logged", "Attendance %", "Hours", "Last Check-in"]],
      body: rows.map((r) => [
        r.teacher.name,
        r.teacher.employeeId || "—",
        r.present,
        r.late,
        r.absent,
        r.halfDay,
        r.onLeave,
        r.workingDays,
        r.pct == null ? "—" : `${r.pct}%`,
        fmtHours(r.totalMinutes),
        r.latest ? `${displayDate(r.latest.date)}${r.latest.checkInTime ? ` ${r.latest.checkInTime}` : ""}` : "Never",
      ]),
      styles: { fontSize: 8, cellPadding: 2.5 },
      headStyles: { fillColor: [13, 29, 51], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });
    doc.save(`MTA_Teacher_Attendance_${month || "All"}.pdf`);
  }

  return (
    <Panel
      title="Teacher-wise Attendance Summary"
      icon={Users}
      action={
        <Button icon={Download} onClick={exportPdf}>
          Export PDF
        </Button>
      }
    >
      <div className="padded" style={{ display: "grid", gap: 14 }}>
        {/* KPI Strip */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: 10,
          }}
        >
          <div style={cardStyle("#2563eb")}>
            <small className="muted" style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 600 }}>
              <Users size={13} /> Teachers
            </small>
            <strong style={{ fontSize: 20 }}>{rows.length}</strong>
          </div>
          <div style={cardStyle("#16a34a")}>
            <small className="muted" style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 600 }}>
              <CheckCircle2 size={13} /> Total Present Days
            </small>
            <strong style={{ fontSize: 20, color: "#15803d" }}>{totals.presentSum}</strong>
          </div>
          <div style={cardStyle("#d97706")}>
            <small className="muted" style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 600 }}>
              <Clock size={13} /> Late Arrivals
            </small>
            <strong style={{ fontSize: 20, color: "#b45309" }}>{totals.lateSum}</strong>
          </div>
          <div style={cardStyle("#dc2626")}>
            <small className="muted" style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 600 }}>
              <XCircle size={13} /> Absent Days
            </small>
            <strong style={{ fontSize: 20, color: "#dc2626" }}>{totals.absentSum}</strong>
          </div>
        </div>

        {/* Filters */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 10,
            alignItems: "end",
          }}
        >
          <Field label="Search teacher">
            <div style={{ position: "relative" }}>
              <Search
                size={14}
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
                placeholder="Name or employee ID..."
                style={{ paddingLeft: 30, width: "100%" }}
              />
            </div>
          </Field>
          <Field label="Month">
            <select value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="">All Time</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Filter by Class">
            <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
              <option value="">All Classes</option>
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
        </div>
      </div>

      {/* Table */}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 860 }}>
          <thead>
            <tr>
              <th style={thStyle("left")}>Teacher</th>
              <th style={thStyle("center")}>Present</th>
              <th style={thStyle("center")}>Late</th>
              <th style={thStyle("center")}>Absent</th>
              <th style={thStyle("center")}>Half / Leave</th>
              <th style={thStyle("center")}>Logged</th>
              <th style={thStyle("left")}>Attendance %</th>
              <th style={thStyle("right")}>Hours</th>
              <th style={thStyle("left")}>Last Check-in</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9} style={{ padding: 24, textAlign: "center", color: "var(--muted)" }}>
                  No teachers found.
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const pctColor =
                  r.pct == null
                    ? "var(--muted)"
                    : r.pct >= 85
                      ? "#15803d"
                      : r.pct >= 70
                        ? "#b45309"
                        : "#dc2626";
                return (
                  <tr key={r.teacher.id}>
                    <td style={tdStyle("left")}>
                      <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                        <span
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: "50%",
                            background: "var(--soft)",
                            color: "var(--link)",
                            fontWeight: 700,
                            fontSize: 11.5,
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          {initialsOf(r.teacher.name)}
                        </span>
                        <div style={{ display: "grid", gap: 1 }}>
                          <strong style={{ fontSize: 13 }}>{r.teacher.name}</strong>
                          <small className="muted">{r.teacher.employeeId || "—"}</small>
                        </div>
                      </div>
                    </td>
                    <td style={tdStyle("center")}>
                      <StatusBadge tone="green">{r.present}</StatusBadge>
                    </td>
                    <td style={tdStyle("center")}>
                      <StatusBadge tone={r.late > 0 ? "amber" : "neutral"}>{r.late}</StatusBadge>
                    </td>
                    <td style={tdStyle("center")}>
                      <StatusBadge tone={r.absent > 0 ? "red" : "neutral"}>{r.absent}</StatusBadge>
                    </td>
                    <td style={tdStyle("center")}>
                      <small className="muted">
                        {r.halfDay} half · {r.onLeave} leave
                      </small>
                    </td>
                    <td style={tdStyle("center")}>
                      <strong>{r.workingDays}</strong>
                    </td>
                    <td style={tdStyle("left")}>
                      {r.pct == null ? (
                        <small className="muted">No data</small>
                      ) : (
                        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 110 }}>
                          <div
                            style={{
                              flex: 1,
                              height: 7,
                              borderRadius: 99,
                              background: "var(--soft)",
                              overflow: "hidden",
                            }}
                          >
                            <div
                              style={{
                                width: `${Math.min(100, r.pct)}%`,
                                height: "100%",
                                background: pctColor,
                              }}
                            />
                          </div>
                          <strong style={{ fontSize: 12.5, color: pctColor }}>{r.pct}%</strong>
                        </div>
                      )}
                    </td>
                    <td style={tdStyle("right")}>{fmtHours(r.totalMinutes)}</td>
                    <td style={tdStyle("left")}>
                      {r.latest ? (
                        <div style={{ display: "grid", gap: 1 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                            {displayDate(r.latest.date)}
                            {r.latest.checkInTime ? ` · ${r.latest.checkInTime}` : ""}
                          </span>
                          {r.latest.location?.distanceMeters != null && (
                            <small className="muted" style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11 }}>
                              <MapPin size={10} /> {r.latest.location.distanceMeters} m from school
                            </small>
                          )}
                        </div>
                      ) : (
                        <small className="muted">Never</small>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

export default StaffAttendanceSummaryPanel;
