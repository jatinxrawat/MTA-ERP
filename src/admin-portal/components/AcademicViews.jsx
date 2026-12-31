import { useState } from "react";
import {
  Button,
  Field,
  Panel,
  Modal,
  StatusBadge,
} from "../../shared/components/ui/index.jsx";
import { today, days } from "../../shared/utils/dates.js";
import { classLabel } from "../catalog.js";
import {
  endAllocations,
  recordExport,
} from "../../shared/services/adminService.js";
import {
  evaluateStudentExamMark,
  resolveGradingScheme,
} from "../../teacher-portal/utils/gradingUtils.js";
import { downloadPdfDocument } from "../../shared/utils/exportUtils.js";
import { useToast } from "../../shared/context/ToastContext.jsx";
import { effective } from "../../shared/database/teacherWorkspace.js";
export function WeekGrid({ db, rows, onPick }) {
  const [day, setDay] = useState(
    new Date(today() + "T12:00:00Z").getUTCDay() || 1,
  );
  const active = rows.filter((r) => r.status !== "Archived");
  const periods = [...new Set(active.map((r) => r.start))].sort(),
    key = (r) => (r.classId ? classLabel(db, r.classId) : r.label || r.kind);
  return (
    <Panel title="Weekly timetable">
      <div className="admin-week-grid">
        {periods.length ? (
          <table>
            <thead>
              <tr>
                <th>Start</th>
                {days.slice(1).map((d) => (
                  <th key={d}>{d.slice(0, 3)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {periods.map((time) => (
                <tr key={time}>
                  <th>{time}</th>
                  {days.slice(1).map((d, i) => (
                    <td key={d}>
                      {active
                        .filter((r) => r.start === time && r.day === i + 1)
                        .map((r) => (
                          <button key={r.id} onClick={() => onPick(r)}>
                            <strong>{key(r)}</strong>
                            <small>
                              {r.start}–{r.end}
                            </small>
                          </button>
                        ))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="padded">No periods match this view.</p>
        )}
      </div>
      <div className="week-mobile padded">
        <Field label="Schedule day">
          <select value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {days.slice(1).map((d, i) => (
              <option key={d} value={i + 1}>
                {d}
              </option>
            ))}
          </select>
        </Field>
        {active
          .filter((r) => r.day === day)
          .sort((a, b) => a.start.localeCompare(b.start))
          .map((r) => (
            <button className="admin-line" key={r.id} onClick={() => onPick(r)}>
              {key(r)}{" "}
              <b>
                {r.start}–{r.end}
              </b>
            </button>
          ))}
        {!active.some((r) => r.day === day) && <p>No periods scheduled.</p>}
      </div>
    </Panel>
  );
}
export function AllocationCoverage({ db, sessionId }) {
  const [show, setShow] = useState(false),
    [ids, setIds] = useState([]),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    { notify } = useToast();

  const rows = (db.teacherAssignments || []).filter(
    (r) => r.sessionId === sessionId && effective(r),
  );
  const classes = (db.classes || []).filter(
    (c) => c.sessionId === sessionId && c.status !== "Archived",
  );
  const activeSubjects = (db.subjects || []).filter(
    (s) => s.status !== "Archived",
  );
  const teachers = (db.teachers || []).filter((t) => t.status !== "Archived");

  const missingClasses = classes.filter(
    (c) => !rows.some((a) => a.classId === c.id),
  );
  const missingSubjects = activeSubjects.filter(
    (s) => !rows.some((a) => a.subjectId === s.id),
  );

  const teacherStats = teachers
    .map((t) => {
      const assigned = rows.filter((r) => r.teacherId === t.id);
      const summary = assigned.map((r) => {
        const cls = classLabel(db, r.classId);
        const sub = (db.subjects || []).find((s) => s.id === r.subjectId)?.name;
        return [cls, sub].filter(Boolean).join(" · ");
      });
      return {
        teacher: t,
        count: assigned.length,
        summary,
      };
    })
    .sort((a, b) => b.count - a.count || (a.teacher.name || "").localeCompare(b.teacher.name || ""));

  const filteredTeachers = teacherStats.filter((item) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (item.teacher.name || "").toLowerCase().includes(q) ||
      item.summary.some((s) => s.toLowerCase().includes(q))
    );
  });

  const maxCount = Math.max(1, ...teacherStats.map((t) => t.count));
  const teachersWithWork = teacherStats.filter((t) => t.count > 0).length;
  const coveredClasses = classes.length - missingClasses.length;
  const coveredSubjects = activeSubjects.length - missingSubjects.length;

  return (
    <Panel
      title="Teacher Assignment Summary"
      subtitle="See which classes or subjects still need a teacher and how many classes each teacher handles."
      action={
        <Button
          onClick={() => setShow(true)}
          disabled={!rows.length}
        >
          Remove Multiple
        </Button>
      }
    >
      <div className="padded" style={{ display: "grid", gap: 16 }}>
        <div className="clerk-stats-grid">
          <div className="clerk-stat-card">
            <small>Classes Assigned</small>
            <strong>
              {coveredClasses} / {classes.length}
            </strong>
            <small>
              {missingClasses.length
                ? `${missingClasses.length} class(es) still need a teacher`
                : "All classes have a teacher"}
            </small>
          </div>
          <div className="clerk-stat-card">
            <small>Subjects Assigned</small>
            <strong>
              {coveredSubjects} / {activeSubjects.length}
            </strong>
            <small>
              {missingSubjects.length
                ? `${missingSubjects.length} subject(s) unassigned`
                : "All subjects are covered"}
            </small>
          </div>
          <div className="clerk-stat-card">
            <small>Teachers Assigned</small>
            <strong>
              {teachersWithWork} / {teachers.length}
            </strong>
            <small>
              {teachers.length - teachersWithWork > 0
                ? `${teachers.length - teachersWithWork} teacher(s) have no class yet`
                : "Every teacher is assigned"}
            </small>
          </div>
          <div className="clerk-stat-card">
            <small>Total Active Assignments</small>
            <strong>{rows.length}</strong>
            <small>Class &amp; subject pairs in this session</small>
          </div>
        </div>

        {(missingClasses.length > 0 || missingSubjects.length > 0) && (
          <div className="clerk-two-col">
            <div
              style={{
                border: "1px solid var(--border)",
                borderRadius: 10,
                padding: 12,
                display: "grid",
                gap: 8,
                background: "var(--page)",
              }}
            >
              <strong style={{ fontSize: 13 }}>
                Classes needing a teacher ({missingClasses.length})
              </strong>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {missingClasses.length ? (
                  missingClasses.map((c) => (
                    <StatusBadge key={c.id} tone="amber">
                      {classLabel(db, c.id)}
                    </StatusBadge>
                  ))
                ) : (
                  <StatusBadge tone="green">All classes covered</StatusBadge>
                )}
              </div>
            </div>

            <div
              style={{
                border: "1px solid var(--border)",
                borderRadius: 10,
                padding: 12,
                display: "grid",
                gap: 8,
                background: "var(--page)",
              }}
            >
              <strong style={{ fontSize: 13 }}>
                Subjects needing a teacher ({missingSubjects.length})
              </strong>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {missingSubjects.length ? (
                  missingSubjects.map((s) => (
                    <StatusBadge key={s.id} tone="amber">
                      {s.name}
                    </StatusBadge>
                  ))
                ) : (
                  <StatusBadge tone="green">All subjects covered</StatusBadge>
                )}
              </div>
            </div>
          </div>
        )}

        <div style={{ display: "grid", gap: 10 }}>
          <div
            className="actions between"
            style={{ flexWrap: "wrap", gap: 8, alignItems: "center" }}
          >
            <strong style={{ fontSize: 14 }}>Workload by Teacher</strong>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search teacher, class or subject..."
              style={{
                maxWidth: 260,
                width: "100%",
                padding: "7px 10px",
                borderRadius: 8,
                border: "1px solid var(--border)",
                background: "var(--card)",
                color: "var(--text)",
                fontSize: 13,
              }}
            />
          </div>

          <div style={{ display: "grid", gap: 8 }}>
            {filteredTeachers.map(({ teacher, count, summary }) => {
              const pct = Math.round((count / maxCount) * 100);
              const initial = (teacher.name || "T")
                .trim()
                .charAt(0)
                .toUpperCase();
              return (
                <div
                  key={teacher.id}
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    padding: "12px 14px",
                    display: "grid",
                    gap: 8,
                    background: "var(--card)",
                  }}
                >
                  <div
                    className="actions between"
                    style={{ gap: 10, flexWrap: "wrap" }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: "50%",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontWeight: 700,
                          fontSize: 13,
                          background: count
                            ? "color-mix(in srgb, var(--accent) 14%, transparent)"
                            : "var(--hover)",
                          color: count ? "var(--accent)" : "var(--muted)",
                        }}
                      >
                        {initial}
                      </span>
                      <div>
                        <strong style={{ fontSize: 14 }}>{teacher.name}</strong>
                        {teacher.employeeId && (
                          <div className="muted" style={{ fontSize: 11.5 }}>
                            ID: {teacher.employeeId}
                          </div>
                        )}
                      </div>
                    </div>
                    <StatusBadge tone={count ? "blue" : "amber"}>
                      {count === 0
                        ? "No classes yet"
                        : `${count} ${count === 1 ? "assignment" : "assignments"}`}
                    </StatusBadge>
                  </div>

                  <div
                    style={{
                      height: 6,
                      borderRadius: 999,
                      background: "var(--hover)",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${count ? Math.max(8, pct) : 0}%`,
                        height: "100%",
                        borderRadius: 999,
                        background: "var(--accent)",
                        transition: "width 0.25s ease",
                      }}
                    />
                  </div>

                  {summary.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {summary.map((label, idx) => (
                        <span
                          key={idx}
                          style={{
                            fontSize: 12,
                            padding: "3px 8px",
                            borderRadius: 6,
                            background: "var(--page)",
                            border: "1px solid var(--border)",
                            color: "var(--text)",
                          }}
                        >
                          {label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {!filteredTeachers.length && (
              <p className="muted" style={{ fontSize: 13 }}>
                No matching teachers found.
              </p>
            )}
          </div>
        </div>
      </div>

      {show && (
        <Modal
          title="Remove multiple assignments"
          onClose={() => {
            setShow(false);
            setError("");
          }}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await endAllocations(ids, reason);
                notify("Assignments removed");
                setShow(false);
                setIds([]);
                setReason("");
              } catch (err) {
                setError(err.message);
              }
            }}
          >
            <p className="muted" style={{ fontSize: 13, margin: 0 }}>
              Select the class/subject assignments you want to remove:
            </p>
            <div style={{ display: "grid", gap: 6, maxHeight: 260, overflowY: "auto" }}>
              {rows.map((r) => (
                <label
                  key={r.id}
                  className="check-label"
                  style={{
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    padding: "8px 10px",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={ids.includes(r.id)}
                    onChange={(e) =>
                      setIds(
                        e.target.checked
                          ? [...ids, r.id]
                          : ids.filter((id) => id !== r.id),
                      )
                    }
                  />
                  <span>
                    <strong>
                      {db.teachers.find((t) => t.id === r.teacherId)?.name || "Teacher"}
                    </strong>{" "}
                    · {classLabel(db, r.classId)} ·{" "}
                    {db.subjects.find((s) => s.id === r.subjectId)?.name || "Subject"}
                  </span>
                </label>
              ))}
            </div>
            <Field label="Reason for removing assignments">
              <textarea
                value={reason}
                required
                placeholder="e.g., Timetable reshuffle or teacher left"
                onChange={(e) => setReason(e.target.value)}
              />
            </Field>
            {error && <p className="error">{error}</p>}
            <Button type="submit" kind="primary" disabled={!ids.length}>
              Remove {ids.length ? `${ids.length} selected` : "selected"}
            </Button>
          </form>
        </Modal>
      )}
    </Panel>
  );
}
export function AttendanceSummary({ db, sessionId }) {
  const [date, setDate] = useState(today()),
    [classId, setClassId] = useState("");
  const classes = db.classes.filter(
    (c) =>
      c.sessionId === sessionId &&
      c.status !== "Archived" &&
      (!classId || c.id === classId),
  );
  const rows = db.attendance.filter(
      (r) =>
        r.date === date &&
        r.status === "Submitted" &&
        classes.some((c) => c.id === r.classId),
    ),
    absent = rows.flatMap((r) =>
      Object.entries(r.marks)
        .filter(([, v]) => v === "Absent")
        .map(([id]) => db.students.find((s) => s.id === id)?.name || id),
    ),
    pending = classes.filter((c) => !rows.some((r) => r.classId === c.id)),
    marks = rows.flatMap((r) => Object.values(r.marks));
  return (
    <details className="panel admin-expand">
      <summary>Daily attendance summary</summary>
      <div className="padded form-grid">
        <Field label="Register date">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        <Field label="Summary class">
          <select value={classId} onChange={(e) => setClassId(e.target.value)}>
            <option value="">All classes</option>
            {db.classes
              .filter((c) => c.sessionId === sessionId)
              .map((c) => (
                <option value={c.id} key={c.id}>
                  {classLabel(db, c.id)}
                </option>
              ))}
          </select>
        </Field>
        <p>
          Attendance ·{" "}
          {marks.length
            ? Math.round(
                (100 * marks.filter((m) => m !== "Absent").length) /
                  marks.length,
              ) + "%"
            : "Awaiting registers"}
        </p>
        <p>
          Pending registers ·{" "}
          {pending.map((c) => classLabel(db, c.id)).join(", ") || "None"}
        </p>
        <p className="span2">
          Absent students · {absent.join(", ") || "None recorded"}
        </p>
      </div>
    </details>
  );
}
export function Results({ db, exam, student }) {
  const rows = db.studentMarks
    .filter(
      (m) =>
        (!exam || m.examId === exam.id) &&
        (!student || m.studentId === student.id),
    )
    .map((m) => {
      const e = db.examinations.find((r) => r.id === m.examId),
        s = db.students.find((r) => r.id === m.studentId);
      if (!e) return null;
      const state =
        db.marksSubmissions.find((r) => r.examId === e.id)?.status || "Draft";
      const result = evaluateStudentExamMark({
        exam: e,
        markRecord: m,
        components: db.assessmentComponents.filter((c) => c.examId === e.id),
        scheme: resolveGradingScheme(db, e.gradingSchemeId),
      });
      return {
        record: m.id,
        name: student ? e.name : s?.name || m.studentId,
        state,
        result,
        exam: e.name,
      };
    })
    .filter(Boolean);
  const [selected, setSelected] = useState(""),
    view = rows.filter((r) => !selected || r.record === selected),
    { notify } = useToast();
  return (
    <details className="record-fold">
      <summary>
        {student ? "Student report card" : "Class results and report cards"}
      </summary>
      {!rows.length ? (
        <p>No marks recorded.</p>
      ) : (
        <div className="padded">
          <Field label="Result selection">
            <select
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="">All results</option>
              {rows.map((r) => (
                <option value={r.record} key={r.record}>
                  {r.name}
                </option>
              ))}
            </select>
          </Field>
          {view.map((r) => (
            <div key={r.record} className="admin-line">
              <span>
                {r.name}
                <small>
                  {r.result.total ?? "—"} / {r.result.maxMarks} ·{" "}
                  {r.result.grade}
                </small>
              </span>
              <StatusBadge>{r.state}</StatusBadge>
            </div>
          ))}
          <Button
            onClick={async () => {
              try {
                const approved = view.filter((r) => r.state === "Approved");
                if (!approved.length)
                  throw Error(
                    "Approve the marks before generating report cards.",
                  );
                await recordExport(
                  "studentMarks",
                  approved.length,
                  "Report card PDF",
                );
                downloadPdfDocument("report-card.pdf", {
                  title: "School report card",
                  subtitle:
                    (student?.name || exam?.name) + " · Mother Teresa Academy",
                  watermark: "OFFICIAL REPORT CARD",
                  lines: approved.flatMap((r) => [
                    r.name,
                    r.exam,
                    "Result: " +
                      (r.result.total ?? r.result.examStatus) +
                      " / " +
                      r.result.maxMarks +
                      "    Grade: " +
                      r.result.grade,
                    " ",
                  ]),
                });
              } catch (e) {
                notify(e.message, true);
              }
            }}
          >
            Download approved report card
          </Button>
        </div>
      )}
    </details>
  );
}
