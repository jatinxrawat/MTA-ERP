import { useMemo, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Clock,
  Download,
  NotebookPen,
  Pencil,
  Plus,
  Save,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import {
  Button,
  EmptyState,
  Field,
  PageHeader,
  Panel,
  StatusBadge,
} from "./ui/index.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { displayDate, today } from "../utils/dates.js";
import {
  deleteLessonPlan,
  saveLessonPlan,
  saveMonthlyLessonPlans,
} from "../services/lessonPlannerService.js";
import { downloadLessonPlanPdf } from "../utils/lessonPlanPdfExport.js";

const PERIODS = ["1", "2", "3", "4", "5", "6", "7", "8"];

function classLabelText(db, classId) {
  const cls = (db?.classes || []).find((c) => c.id === classId);
  if (!cls) return "—";
  const sec = (db?.sections || []).find((s) => s.id === cls.sectionId)?.name;
  return sec ? `${cls.name} (${sec})` : cls.name;
}

function subjectName(db, subjectId) {
  return (db?.subjects || []).find((s) => s.id === subjectId)?.name || "—";
}

function teacherName(db, teacherId) {
  return (db?.teachers || []).find((t) => t.id === teacherId)?.name || "Unassigned";
}

function buildMonthWorkingDays(monthStr, defaultPeriod = "1") {
  if (!/^\d{4}-\d{2}$/.test(monthStr)) return [];
  const [y, m] = monthStr.split("-").map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const rows = [];
  for (let d = 1; d <= daysInMonth; d += 1) {
    const dt = new Date(y, m - 1, d);
    if (dt.getDay() === 0) continue; // skip Sundays
    const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const dayName = dt.toLocaleDateString("en-IN", { weekday: "short" });
    rows.push({
      date: iso,
      dayName,
      period: defaultPeriod,
      chapter: "",
      title: "",
      content: "",
      homeworkNote: "",
    });
  }
  return rows;
}

function findSuggestedTeacher(db, classId, subjectId) {
  const match = (db?.teacherAssignments || []).find(
    (a) =>
      a.status !== "Archived" &&
      a.classId === classId &&
      (!subjectId || a.subjectId === subjectId),
  );
  return match?.teacherId || "";
}

const kpiCardStyle = (accent) => ({
  background: "var(--card)",
  border: "1px solid var(--border)",
  borderLeft: `4px solid ${accent}`,
  borderRadius: 12,
  padding: "14px 16px",
  display: "grid",
  gap: 4,
});

export default function LessonPlanner({ db, roleLabel = "Administration" }) {
  const { notify } = useToast();
  const todayStr = today();
  const currentMonth = todayStr.slice(0, 7);

  const classes = useMemo(
    () => (db?.classes || []).filter((c) => c.status !== "Archived"),
    [db?.classes],
  );
  const subjects = useMemo(
    () => (db?.subjects || []).filter((s) => s.status !== "Archived"),
    [db?.subjects],
  );
  const teachers = useMemo(
    () => (db?.teachers || []).filter((t) => t.status !== "Archived"),
    [db?.teachers],
  );

  const [mode, setMode] = useState("list"); // "list" | "day" | "month"
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);

  // Filters for schedule list
  const [filterMonth, setFilterMonth] = useState(currentMonth);
  const [filterClass, setFilterClass] = useState("");
  const [filterTeacher, setFilterTeacher] = useState("");
  const [filterSubject, setFilterSubject] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  // Single day form
  const [dayForm, setDayForm] = useState({
    date: todayStr,
    period: "1",
    classId: "",
    subjectId: "",
    teacherId: "",
    chapter: "",
    title: "",
    content: "",
    homeworkNote: "",
  });

  // Monthly bulk planner state
  const [monthMeta, setMonthMeta] = useState({
    month: currentMonth,
    classId: "",
    subjectId: "",
    teacherId: "",
    defaultPeriod: "1",
  });
  const [monthRows, setMonthRows] = useState(() =>
    buildMonthWorkingDays(currentMonth, "1"),
  );

  const allPlans = useMemo(
    () =>
      [...(db?.lessonPlans || [])].sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return String(a.period || "1").localeCompare(String(b.period || "1"), undefined, {
          numeric: true,
        });
      }),
    [db?.lessonPlans],
  );

  const filteredPlans = useMemo(
    () =>
      allPlans.filter((p) => {
        if (filterMonth && !String(p.date || "").startsWith(filterMonth)) return false;
        if (filterClass && p.classId !== filterClass) return false;
        if (filterTeacher && p.teacherId !== filterTeacher) return false;
        if (filterSubject && p.subjectId !== filterSubject) return false;
        if (filterStatus && p.status !== filterStatus) return false;
        return true;
      }),
    [allPlans, filterMonth, filterClass, filterTeacher, filterSubject, filterStatus],
  );

  const stats = useMemo(() => {
    const todays = allPlans.filter((p) => p.date === todayStr).length;
    const thisMonth = allPlans.filter((p) =>
      String(p.date || "").startsWith(currentMonth),
    ).length;
    const conducted = allPlans.filter((p) => p.status === "Conducted").length;
    return { total: allPlans.length, todays, thisMonth, conducted };
  }, [allPlans, todayStr, currentMonth]);

  const groupedByDate = useMemo(() => {
    const map = new Map();
    for (const p of filteredPlans) {
      const k = p.date || "Unscheduled";
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(p);
    }
    return Array.from(map.entries());
  }, [filteredPlans]);

  function openNewDay() {
    setEditingId(null);
    setDayForm({
      date: todayStr,
      period: "1",
      classId: classes[0]?.id || "",
      subjectId: subjects[0]?.id || "",
      teacherId: findSuggestedTeacher(db, classes[0]?.id, subjects[0]?.id),
      chapter: "",
      title: "",
      content: "",
      homeworkNote: "",
    });
    setMode("day");
  }

  function openEditPlan(plan) {
    setEditingId(plan.id);
    setDayForm({
      date: plan.date || todayStr,
      period: String(plan.period || "1"),
      classId: plan.classId || "",
      subjectId: plan.subjectId || "",
      teacherId: plan.teacherId || "",
      chapter: plan.chapter || "",
      title: plan.title || "",
      content: plan.content || "",
      homeworkNote: plan.homeworkNote || "",
    });
    setMode("day");
  }

  function openMonthPlanner() {
    const clsId = monthMeta.classId || classes[0]?.id || "";
    const subId = monthMeta.subjectId || subjects[0]?.id || "";
    const tId = monthMeta.teacherId || findSuggestedTeacher(db, clsId, subId);
    setMonthMeta((prev) => ({
      ...prev,
      classId: clsId,
      subjectId: subId,
      teacherId: tId,
    }));
    setMonthRows((prev) =>
      prev.length ? prev : buildMonthWorkingDays(monthMeta.month, monthMeta.defaultPeriod),
    );
    setMode("month");
  }

  function loadExistingIntoMonthGrid(month, classId, subjectId, defaultPeriod) {
    const base = buildMonthWorkingDays(month, defaultPeriod);
    const existing = allPlans.filter(
      (p) =>
        String(p.date || "").startsWith(month) &&
        p.classId === classId &&
        p.subjectId === subjectId,
    );
    const byDate = new Map(existing.map((p) => [p.date, p]));
    setMonthRows(
      base.map((row) => {
        const match = byDate.get(row.date);
        if (!match) return row;
        return {
          ...row,
          period: String(match.period || defaultPeriod),
          chapter: match.chapter || "",
          title: match.title || "",
          content: match.content || "",
          homeworkNote: match.homeworkNote || "",
        };
      }),
    );
  }

  async function handleSaveDay(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await saveLessonPlan(dayForm, editingId);
      notify(editingId ? "Lesson plan updated" : "Lesson plan assigned to teacher");
      setEditingId(null);
      setMode("list");
    } catch (err) {
      notify(err.message || "Could not save lesson plan", true);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveMonth() {
    setBusy(true);
    try {
      const res = await saveMonthlyLessonPlans({
        ...monthMeta,
        entries: monthRows,
      });
      notify(
        `Saved ${res.total} lecture plan(s) for ${monthMeta.month} (${res.createdCount} new, ${res.updatedCount} updated)`,
      );
      setFilterMonth(monthMeta.month);
      setFilterClass(monthMeta.classId);
      setFilterSubject(monthMeta.subjectId);
      setMode("list");
    } catch (err) {
      notify(err.message || "Could not save monthly lesson plan", true);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(plan) {
    if (!window.confirm(`Delete lesson plan "${plan.title}" (${displayDate(plan.date)})?`)) {
      return;
    }
    try {
      await deleteLessonPlan(plan.id);
      notify("Lesson plan removed");
    } catch (err) {
      notify(err.message || "Could not delete lesson plan", true);
    }
  }

  async function handleExportListPdf() {
    try {
      await downloadLessonPlanPdf({
        db,
        plans: filteredPlans,
        month: filterMonth,
        classId: filterClass,
        subjectId: filterSubject,
        teacherId: filterTeacher,
        title: "Monthly Lesson Plan",
      });
      notify("Lesson Plan PDF downloaded");
    } catch (err) {
      notify(err.message || "Could not export PDF", true);
    }
  }

  async function handleExportMonthGridPdf() {
    const filled = monthRows
      .filter((r) => String(r.title || "").trim())
      .map((r) => ({
        date: r.date,
        period: r.period || monthMeta.defaultPeriod || "1",
        classId: monthMeta.classId,
        subjectId: monthMeta.subjectId,
        teacherId: monthMeta.teacherId,
        chapter: r.chapter,
        title: r.title.trim(),
        content: r.content || r.title.trim(),
        homeworkNote: r.homeworkNote,
        status: "Assigned",
      }));
    try {
      await downloadLessonPlanPdf({
        db,
        plans: filled,
        month: monthMeta.month,
        classId: monthMeta.classId,
        subjectId: monthMeta.subjectId,
        teacherId: monthMeta.teacherId,
        title: "Monthly Lesson Plan",
      });
      notify("Monthly Lesson Plan PDF downloaded");
    } catch (err) {
      notify(err.message || "Fill at least one topic row first", true);
    }
  }

  const filledMonthCount = monthRows.filter((r) => String(r.title || "").trim()).length;

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <PageHeader
        title="Lesson Planner"
        subtitle={`${roleLabel} · Assign daily or full-month lecture plans directly to teachers.`}
      >
        <div className="actions" style={{ gap: 8 }}>
          <Button
            kind={mode === "list" ? "primary" : undefined}
            icon={NotebookPen}
            onClick={() => setMode("list")}
          >
            Schedule
          </Button>
          <Button
            kind={mode === "day" && !editingId ? "primary" : undefined}
            icon={Plus}
            onClick={openNewDay}
          >
            Day Plan
          </Button>
          <Button
            kind={mode === "month" ? "primary" : undefined}
            icon={CalendarRange}
            onClick={openMonthPlanner}
          >
            Monthly Planner
          </Button>
          {mode === "list" && filteredPlans.length > 0 && (
            <Button icon={Download} onClick={handleExportListPdf}>
              Download PDF
            </Button>
          )}
        </div>
      </PageHeader>

      {/* KPI Strip */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
          gap: 12,
        }}
      >
        <div style={kpiCardStyle("#2563eb")}>
          <small className="muted" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <CalendarDays size={14} /> Today&apos;s Lectures
          </small>
          <strong style={{ fontSize: 24 }}>{stats.todays}</strong>
        </div>
        <div style={kpiCardStyle("#0d9488")}>
          <small className="muted" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <CalendarRange size={14} /> This Month
          </small>
          <strong style={{ fontSize: 24 }}>{stats.thisMonth}</strong>
        </div>
        <div style={kpiCardStyle("#16a34a")}>
          <small className="muted" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <CheckCircle2 size={14} /> Conducted
          </small>
          <strong style={{ fontSize: 24, color: "#15803d" }}>{stats.conducted}</strong>
        </div>
        <div style={kpiCardStyle("#6366f1")}>
          <small className="muted" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <BookOpen size={14} /> Total Planned
          </small>
          <strong style={{ fontSize: 24 }}>{stats.total}</strong>
        </div>
      </div>

      {/* SINGLE DAY PLAN FORM */}
      {mode === "day" && (
        <Panel
          title={editingId ? "Edit Lecture Plan" : "Assign Single-Day Lecture Plan"}
          icon={NotebookPen}
          action={
            <Button
              icon={X}
              onClick={() => {
                setEditingId(null);
                setMode("list");
              }}
            >
              Close
            </Button>
          }
        >
          <form className="padded" onSubmit={handleSaveDay} style={{ display: "grid", gap: 14 }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                gap: 12,
              }}
            >
              <Field label="Lecture Date *">
                <input
                  type="date"
                  required
                  value={dayForm.date}
                  onChange={(e) => setDayForm((p) => ({ ...p, date: e.target.value }))}
                />
              </Field>
              <Field label="Period / Lecture *">
                <select
                  value={dayForm.period}
                  onChange={(e) => setDayForm((p) => ({ ...p, period: e.target.value }))}
                >
                  {PERIODS.map((per) => (
                    <option key={per} value={per}>
                      Period {per}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Class & Section *">
                <select
                  required
                  value={dayForm.classId}
                  onChange={(e) => {
                    const classId = e.target.value;
                    const suggested = findSuggestedTeacher(db, classId, dayForm.subjectId);
                    setDayForm((p) => ({
                      ...p,
                      classId,
                      teacherId: suggested || p.teacherId,
                    }));
                  }}
                >
                  <option value="">Select class...</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {classLabelText(db, c.id)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Subject *">
                <select
                  required
                  value={dayForm.subjectId}
                  onChange={(e) => {
                    const subjectId = e.target.value;
                    const suggested = findSuggestedTeacher(db, dayForm.classId, subjectId);
                    setDayForm((p) => ({
                      ...p,
                      subjectId,
                      teacherId: suggested || p.teacherId,
                    }));
                  }}
                >
                  <option value="">Select subject...</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Assigned Teacher *">
                <select
                  required
                  value={dayForm.teacherId}
                  onChange={(e) => setDayForm((p) => ({ ...p, teacherId: e.target.value }))}
                >
                  <option value="">Select teacher...</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Chapter / Unit">
                <input
                  type="text"
                  placeholder="e.g. Ch 4 · Quadratic Equations"
                  value={dayForm.chapter}
                  onChange={(e) => setDayForm((p) => ({ ...p, chapter: e.target.value }))}
                />
              </Field>
            </div>

            <Field label="Topic / What to Teach *">
              <input
                type="text"
                required
                placeholder="e.g. Factorization method & practice examples"
                value={dayForm.title}
                onChange={(e) => setDayForm((p) => ({ ...p, title: e.target.value }))}
              />
            </Field>

            <Field label="Teaching Notes / Learning Objectives">
              <textarea
                rows={3}
                placeholder="Key points, board work, activities or subtopics to cover..."
                value={dayForm.content}
                onChange={(e) => setDayForm((p) => ({ ...p, content: e.target.value }))}
              />
            </Field>

            <Field label="Suggested Homework / Reference">
              <input
                type="text"
                placeholder="e.g. Exercise 4.2 Q1–Q6"
                value={dayForm.homeworkNote}
                onChange={(e) => setDayForm((p) => ({ ...p, homeworkNote: e.target.value }))}
              />
            </Field>

            <div className="actions end">
              <Button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setMode("list");
                }}
              >
                Cancel
              </Button>
              <Button type="submit" kind="primary" icon={Save} disabled={busy}>
                {busy ? "Saving..." : editingId ? "Update Plan" : "Assign Lesson Plan"}
              </Button>
            </div>
          </form>
        </Panel>
      )}

      {/* MONTHLY BULK PLANNER */}
      {mode === "month" && (
        <Panel
          title="Monthly Bulk Lesson Planner"
          icon={CalendarRange}
          action={
            <div className="actions" style={{ gap: 8 }}>
              <span style={{ fontSize: 12, color: "var(--muted)" }}>
                {filledMonthCount} row(s) filled
              </span>
              <Button
                icon={Download}
                disabled={filledMonthCount === 0}
                onClick={handleExportMonthGridPdf}
              >
                Download PDF
              </Button>
              <Button
                kind="primary"
                icon={Save}
                disabled={busy || filledMonthCount === 0}
                onClick={handleSaveMonth}
              >
                {busy ? "Saving..." : `Save Month (${filledMonthCount})`}
              </Button>
            </div>
          }
        >
          <div className="padded" style={{ display: "grid", gap: 14 }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(185px, 1fr))",
                gap: 12,
                paddingBottom: 12,
                borderBottom: "1px solid var(--border)",
              }}
            >
              <Field label="Month *">
                <input
                  type="month"
                  value={monthMeta.month}
                  onChange={(e) => {
                    const m = e.target.value;
                    setMonthMeta((p) => ({ ...p, month: m }));
                    loadExistingIntoMonthGrid(
                      m,
                      monthMeta.classId,
                      monthMeta.subjectId,
                      monthMeta.defaultPeriod,
                    );
                  }}
                />
              </Field>
              <Field label="Class & Section *">
                <select
                  value={monthMeta.classId}
                  onChange={(e) => {
                    const classId = e.target.value;
                    const teacherId = findSuggestedTeacher(db, classId, monthMeta.subjectId);
                    setMonthMeta((p) => ({
                      ...p,
                      classId,
                      teacherId: teacherId || p.teacherId,
                    }));
                    loadExistingIntoMonthGrid(
                      monthMeta.month,
                      classId,
                      monthMeta.subjectId,
                      monthMeta.defaultPeriod,
                    );
                  }}
                >
                  <option value="">Select class...</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {classLabelText(db, c.id)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Subject *">
                <select
                  value={monthMeta.subjectId}
                  onChange={(e) => {
                    const subjectId = e.target.value;
                    const teacherId = findSuggestedTeacher(db, monthMeta.classId, subjectId);
                    setMonthMeta((p) => ({
                      ...p,
                      subjectId,
                      teacherId: teacherId || p.teacherId,
                    }));
                    loadExistingIntoMonthGrid(
                      monthMeta.month,
                      monthMeta.classId,
                      subjectId,
                      monthMeta.defaultPeriod,
                    );
                  }}
                >
                  <option value="">Select subject...</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Teacher *">
                <select
                  value={monthMeta.teacherId}
                  onChange={(e) =>
                    setMonthMeta((p) => ({ ...p, teacherId: e.target.value }))
                  }
                >
                  <option value="">Select teacher...</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Default Period">
                <select
                  value={monthMeta.defaultPeriod}
                  onChange={(e) => {
                    const per = e.target.value;
                    setMonthMeta((p) => ({ ...p, defaultPeriod: per }));
                    setMonthRows((rows) => rows.map((r) => ({ ...r, period: per })));
                  }}
                >
                  {PERIODS.map((per) => (
                    <option key={per} value={per}>
                      Period {per}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <small className="muted">
                Sundays are automatically skipped. Fill only the days you want to assign — empty rows are ignored on save.
              </small>
              <div className="actions" style={{ gap: 8 }}>
                <Button
                  type="button"
                  onClick={() =>
                    loadExistingIntoMonthGrid(
                      monthMeta.month,
                      monthMeta.classId,
                      monthMeta.subjectId,
                      monthMeta.defaultPeriod,
                    )
                  }
                >
                  Load Existing
                </Button>
                <Button
                  type="button"
                  onClick={() =>
                    setMonthRows((rows) =>
                      rows.map((r) => ({
                        ...r,
                        chapter: "",
                        title: "",
                        content: "",
                        homeworkNote: "",
                      })),
                    )
                  }
                >
                  Clear All
                </Button>
              </div>
            </div>

            <div className="table-wrap" style={{ maxHeight: 460, overflow: "auto" }}>
              <table className="admin-table" style={{ minWidth: 780 }}>
                <thead>
                  <tr>
                    <th style={{ width: 120 }}>Date</th>
                    <th style={{ width: 96 }}>Period</th>
                    <th style={{ width: 180 }}>Chapter / Unit</th>
                    <th>Topic / What to Teach</th>
                    <th style={{ width: 190 }}>Homework / Note</th>
                  </tr>
                </thead>
                <tbody>
                  {monthRows.map((row, idx) => (
                    <tr key={row.date}>
                      <td>
                        <strong style={{ display: "block", fontSize: 12.5 }}>
                          {displayDate(row.date)}
                        </strong>
                        <small className="muted">{row.dayName}</small>
                      </td>
                      <td>
                        <select
                          value={row.period}
                          onChange={(e) => {
                            const val = e.target.value;
                            setMonthRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, period: val } : r)),
                            );
                          }}
                          style={{ minHeight: 34, padding: "4px 6px", fontSize: 12 }}
                        >
                          {PERIODS.map((per) => (
                            <option key={per} value={per}>
                              P{per}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          type="text"
                          placeholder="Chapter"
                          value={row.chapter}
                          onChange={(e) => {
                            const val = e.target.value;
                            setMonthRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, chapter: val } : r)),
                            );
                          }}
                          style={{ minHeight: 34, padding: "5px 8px", fontSize: 12.5 }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          placeholder="Enter topic for this lecture..."
                          value={row.title}
                          onChange={(e) => {
                            const val = e.target.value;
                            setMonthRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, title: val } : r)),
                            );
                          }}
                          style={{ minHeight: 34, padding: "5px 8px", fontSize: 12.5 }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          placeholder="Optional"
                          value={row.homeworkNote}
                          onChange={(e) => {
                            const val = e.target.value;
                            setMonthRows((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, homeworkNote: val } : r,
                              ),
                            );
                          }}
                          style={{ minHeight: 34, padding: "5px 8px", fontSize: 12.5 }}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Panel>
      )}

      {/* SCHEDULE & FILTERS LIST */}
      {mode === "list" && (
        <>
          <Panel title="Filter Assigned Lesson Plans" icon={CalendarDays}>
            <div
              className="padded"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))",
                gap: 10,
              }}
            >
              <Field label="Month">
                <input
                  type="month"
                  value={filterMonth}
                  onChange={(e) => setFilterMonth(e.target.value)}
                />
              </Field>
              <Field label="Class">
                <select value={filterClass} onChange={(e) => setFilterClass(e.target.value)}>
                  <option value="">All classes</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {classLabelText(db, c.id)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Subject">
                <select value={filterSubject} onChange={(e) => setFilterSubject(e.target.value)}>
                  <option value="">All subjects</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Teacher">
                <select value={filterTeacher} onChange={(e) => setFilterTeacher(e.target.value)}>
                  <option value="">All teachers</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Status">
                <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
                  <option value="">All statuses</option>
                  <option value="Assigned">Assigned</option>
                  <option value="Conducted">Conducted</option>
                  <option value="Approved">Approved</option>
                  <option value="Submitted">Submitted</option>
                </select>
              </Field>
            </div>
          </Panel>

          {!groupedByDate.length ? (
            <EmptyState
              title="No lesson plans scheduled"
              detail="Use Day Plan to assign a single lecture or Monthly Planner to schedule an entire month in one go."
            />
          ) : (
            groupedByDate.map(([dateKey, plans]) => (
              <Panel
                key={dateKey}
                title={
                  dateKey === todayStr
                    ? `Today · ${displayDate(dateKey)}`
                    : displayDate(dateKey)
                }
                icon={dateKey === todayStr ? Clock : CalendarDays}
                action={
                  <small style={{ color: "rgba(255,255,255,0.78)" }}>
                    {plans.length} lecture{plans.length === 1 ? "" : "s"}
                  </small>
                }
              >
                <div className="padded" style={{ display: "grid", gap: 10 }}>
                  {plans.map((p) => (
                    <div
                      key={p.id}
                      style={{
                        border: "1px solid var(--border)",
                        borderLeft:
                          p.status === "Conducted"
                            ? "4px solid #16a34a"
                            : "4px solid #2563eb",
                        borderRadius: 10,
                        padding: "12px 14px",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: 12,
                        flexWrap: "wrap",
                        background: "var(--card)",
                      }}
                    >
                      <div style={{ display: "grid", gap: 4, minWidth: 220, flex: 1 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: "2px 8px",
                              borderRadius: 99,
                              background: "var(--soft)",
                              color: "var(--link)",
                            }}
                          >
                            Period {p.period || "1"}
                          </span>
                          <strong>{p.title}</strong>
                          <StatusBadge status={p.status || "Assigned"} />
                        </div>
                        <small className="muted" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                          <span>{classLabelText(db, p.classId)}</span>
                          <span>· {subjectName(db, p.subjectId)}</span>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            · <UserCheck size={12} /> {teacherName(db, p.teacherId)}
                          </span>
                          {p.chapter && <span>· {p.chapter}</span>}
                        </small>
                        {p.content && p.content !== p.title && (
                          <p style={{ margin: "4px 0 0", fontSize: 13 }}>{p.content}</p>
                        )}
                        {p.homeworkNote && (
                          <small style={{ color: "var(--link)" }}>
                            Homework / Note: {p.homeworkNote}
                          </small>
                        )}
                        {p.assignedByName && (
                          <small className="muted" style={{ fontSize: 11.5 }}>
                            Assigned by {p.assignedByName}
                          </small>
                        )}
                      </div>
                      <div className="actions" style={{ gap: 6 }}>
                        <Button icon={Pencil} onClick={() => openEditPlan(p)}>
                          Edit
                        </Button>
                        <Button icon={Trash2} onClick={() => handleDelete(p)}>
                          Delete
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Panel>
            ))
          )}
        </>
      )}
    </div>
  );
}
