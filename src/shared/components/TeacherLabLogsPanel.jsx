import { useMemo, useState } from "react";
import { FlaskConical, Plus, Trash2 } from "lucide-react";
import {
  Button,
  EmptyState,
  Field,
  PageHeader,
  Panel,
  SearchBar,
  StatusBadge,
  Tabs,
} from "./ui/index.jsx";
import { displayDate, monthKey, today } from "../utils/dates.js";
import { transaction, uid } from "../database/database.js";
import { useToast } from "../context/ToastContext.jsx";

export const MONTHLY_LAB_TARGET = 3;

function classNameOf(db, classId) {
  const c = (db.classes || []).find((x) => x.id === classId);
  if (!c) return classId || "—";
  const sec = (db.sections || []).find((s) => s.id === c.sectionId)?.name;
  return sec ? `${c.name} · ${sec}` : c.name;
}

function subjectNameOf(db, subjectId) {
  return (db.subjects || []).find((s) => s.id === subjectId)?.name || subjectId || "—";
}

export default function TeacherLabLogsPanel({
  db,
  mode = "teacher",
  teacherId = "",
  sessionId = "",
  branchId = "",
}) {
  const { notify } = useToast();
  const isTeacher = mode === "teacher";
  const activeTeacherId = teacherId || (isTeacher ? db.teachers?.[0]?.id : "");
  const [selectedMonth, setSelectedMonth] = useState(() => monthKey(today()));
  const [statusFilter, setStatusFilter] = useState("all");
  const [teacherSearch, setTeacherSearch] = useState("");
  const [selectedTeacherId, setSelectedTeacherId] = useState("");
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    date: today(),
    classId: db.classes?.[0]?.id || "",
    subjectId: db.subjects?.[0]?.id || "",
    labName: "",
    activities: "",
  });

  const allLogs = useMemo(
    () =>
      (db.labLogs || [])
        .filter((l) => l.status !== "Archived")
        .filter((l) => !selectedMonth || String(l.date || "").startsWith(selectedMonth))
        .filter((l) => !isTeacher || l.teacherId === activeTeacherId)
        .sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))),
    [db.labLogs, selectedMonth, isTeacher, activeTeacherId],
  );

  const teacherProgress = useMemo(() => {
    const activeTeachers = (db.teachers || []).filter((t) => t.status !== "Archived");
    return activeTeachers
      .map((t) => {
        const count = allLogs.filter((l) => l.teacherId === t.id).length;
        return {
          teacher: t,
          count,
          remaining: Math.max(0, MONTHLY_LAB_TARGET - count),
          met: count >= MONTHLY_LAB_TARGET,
        };
      })
      .sort((a, b) => a.count - b.count || String(a.teacher.name || "").localeCompare(String(b.teacher.name || "")));
  }, [db.teachers, allLogs]);

  const summaryCounts = useMemo(() => {
    const completed = teacherProgress.filter((p) => p.met).length;
    const notStarted = teacherProgress.filter((p) => p.count === 0).length;
    const inProgress = teacherProgress.filter((p) => p.count > 0 && !p.met).length;
    return {
      total: teacherProgress.length,
      completed,
      inProgress,
      notStarted,
      pending: notStarted + inProgress,
    };
  }, [teacherProgress]);

  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    return teacherProgress
      .filter((p) => {
        if (statusFilter === "not_started") return p.count === 0;
        if (statusFilter === "pending") return !p.met;
        if (statusFilter === "completed") return p.met;
        return true;
      })
      .filter(
        (p) =>
          !q ||
          [p.teacher.name, p.teacher.employeeId, p.teacher.department]
            .join(" ")
            .toLowerCase()
            .includes(q),
      );
  }, [teacherProgress, statusFilter, teacherSearch]);

  const visibleLogs = useMemo(
    () =>
      !isTeacher && selectedTeacherId
        ? allLogs.filter((l) => l.teacherId === selectedTeacherId)
        : allLogs,
    [allLogs, isTeacher, selectedTeacherId],
  );

  const myCount = allLogs.length;
  const myPct = Math.min(100, Math.round((myCount / MONTHLY_LAB_TARGET) * 100));

  async function handleSubmit(e) {
    e.preventDefault();
    if (busy) return;
    const labName = String(form.labName || "").trim();
    const activities = String(form.activities || "").trim();
    if (!labName || !activities) {
      notify("Enter both lab topic/name and what was taught.", true);
      return;
    }
    setBusy(true);
    try {
      await transaction((draft) => {
        draft.labLogs ??= [];
        draft.labLogs.unshift({
          id: `lab-${uid().slice(0, 8)}`,
          teacherId: activeTeacherId,
          classId: form.classId,
          subjectId: form.subjectId,
          sessionId: sessionId || draft.sessionId,
          branchId: branchId || draft.teachers?.find((t) => t.id === activeTeacherId)?.branchId || "main",
          date: form.date || today(),
          labName,
          activities,
          status: "Active",
          createdAt: new Date().toISOString(),
        });
      });
      setForm((prev) => ({ ...prev, labName: "", activities: "" }));
      notify("Lab session logged successfully");
    } catch (err) {
      notify(err.message || "Could not save lab log.", true);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id) {
    try {
      await transaction((draft) => {
        draft.labLogs = (draft.labLogs || []).filter((l) => l.id !== id);
      });
      notify("Lab log removed");
    } catch (err) {
      notify(err.message || "Could not delete lab log.", true);
    }
  }

  return (
    <>
      <PageHeader
        title={isTeacher ? "Monthly Lab Logs" : "Teacher Lab Logs"}
        subtitle={
          isTeacher
            ? `Mandatory requirement: log at least ${MONTHLY_LAB_TARGET} lab sessions every month with details of what you taught.`
            : `Monitor mandatory monthly lab requirement (${MONTHLY_LAB_TARGET} labs/month per teacher).`
        }
      >
        <input
          type="month"
          aria-label="Filter month"
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
          style={{
            padding: "8px 10px",
            borderRadius: 8,
            border: "1px solid var(--border)",
            background: "var(--card)",
            color: "var(--text)",
          }}
        />
      </PageHeader>

      {isTeacher ? (
        <Panel title={`Progress for ${selectedMonth}`} icon={FlaskConical}>
          <div className="padded" style={{ display: "grid", gap: 10 }}>
            <div className="actions between" style={{ flexWrap: "wrap", gap: 8 }}>
              <strong style={{ fontSize: 18 }}>
                {myCount} / {MONTHLY_LAB_TARGET} labs completed
              </strong>
              <StatusBadge tone={myCount >= MONTHLY_LAB_TARGET ? "green" : "amber"}>
                {myCount >= MONTHLY_LAB_TARGET
                  ? "Target met"
                  : `${MONTHLY_LAB_TARGET - myCount} remaining`}
              </StatusBadge>
            </div>
            <div
              style={{
                height: 8,
                borderRadius: 99,
                background: "var(--border)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${myPct}%`,
                  height: "100%",
                  background: myCount >= MONTHLY_LAB_TARGET ? "#16a34a" : "#d97706",
                  transition: "width 0.2s ease",
                }}
              />
            </div>
          </div>
        </Panel>
      ) : (
        <>
          <section className="clerk-stats-grid" aria-label="Monthly lab summary">
            <div className="clerk-stat-card">
              <span className="muted" style={{ fontSize: 12 }}>Total Active Teachers</span>
              <strong>{summaryCounts.total}</strong>
              <small>Tracked for {selectedMonth}</small>
            </div>
            <div className="clerk-stat-card">
              <span className="muted" style={{ fontSize: 12 }}>Completed ({MONTHLY_LAB_TARGET}+)</span>
              <strong style={{ color: "#16a34a" }}>{summaryCounts.completed}</strong>
              <small>Met monthly lab target</small>
            </div>
            <div className="clerk-stat-card">
              <span className="muted" style={{ fontSize: 12 }}>In Progress (1–{MONTHLY_LAB_TARGET - 1})</span>
              <strong style={{ color: "#d97706" }}>{summaryCounts.inProgress}</strong>
              <small>More labs needed</small>
            </div>
            <div className="clerk-stat-card">
              <span className="muted" style={{ fontSize: 12 }}>Not Started (0)</span>
              <strong style={{ color: "#dc2626" }}>{summaryCounts.notStarted}</strong>
              <small>No labs logged this month</small>
            </div>
          </section>

          <Panel title={`All Teachers — Monthly Lab Status (${selectedMonth})`} icon={FlaskConical}>
            <div className="padded" style={{ display: "grid", gap: 12 }}>
              <div className="actions between" style={{ flexWrap: "wrap", gap: 10 }}>
                <Tabs
                  items={[
                    ["all", `All (${summaryCounts.total})`],
                    ["pending", `Pending (${summaryCounts.pending})`],
                    ["not_started", `Not Started (${summaryCounts.notStarted})`],
                    ["completed", `Completed (${summaryCounts.completed})`],
                  ]}
                  value={statusFilter}
                  onChange={setStatusFilter}
                />
                <div style={{ minWidth: 220 }}>
                  <SearchBar
                    value={teacherSearch}
                    onChange={setTeacherSearch}
                    placeholder="Search teacher or department"
                  />
                </div>
              </div>

              {selectedTeacherId && (
                <div className="actions" style={{ justifyContent: "space-between" }}>
                  <small className="muted">
                    Showing logged sessions for{" "}
                    <strong>
                      {(db.teachers || []).find((t) => t.id === selectedTeacherId)?.name || "selected teacher"}
                    </strong>
                  </small>
                  <Button type="button" onClick={() => setSelectedTeacherId("")}>
                    Show all logs
                  </Button>
                </div>
              )}

              {filteredTeachers.map(({ teacher, count, remaining, met }) => {
                const pct = Math.min(100, Math.round((count / MONTHLY_LAB_TARGET) * 100));
                const isSelected = selectedTeacherId === teacher.id;
                const tone = met ? "green" : count === 0 ? "red" : "amber";
                const barColor = met ? "#16a34a" : count === 0 ? "#dc2626" : "#d97706";
                return (
                  <button
                    key={teacher.id}
                    type="button"
                    onClick={() =>
                      setSelectedTeacherId((prev) =>
                        prev === teacher.id ? "" : teacher.id,
                      )
                    }
                    style={{
                      display: "grid",
                      gap: 8,
                      textAlign: "left",
                      width: "100%",
                      padding: "12px 14px",
                      border: isSelected
                        ? "1px solid var(--brand, #1d4ed8)"
                        : "1px solid var(--border)",
                      borderRadius: 10,
                      background: isSelected ? "rgba(29, 78, 216, 0.06)" : "var(--card)",
                      cursor: "pointer",
                      color: "inherit",
                    }}
                  >
                    <div className="actions between" style={{ flexWrap: "wrap", gap: 10 }}>
                      <div>
                        <strong>{teacher.name}</strong>
                        <div className="muted" style={{ fontSize: 12 }}>
                          {teacher.department || "Academics"} · {teacher.employeeId || "—"}
                        </div>
                      </div>
                      <div className="actions">
                        <strong>
                          {count} / {MONTHLY_LAB_TARGET}
                        </strong>
                        <StatusBadge tone={tone}>
                          {met
                            ? "Completed"
                            : count === 0
                              ? "Not started"
                              : `${remaining} left`}
                        </StatusBadge>
                      </div>
                    </div>
                    <div
                      style={{
                        height: 6,
                        borderRadius: 99,
                        background: "var(--border)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: "100%",
                          background: barColor,
                          transition: "width 0.2s ease",
                        }}
                      />
                    </div>
                  </button>
                );
              })}
              {!filteredTeachers.length && (
                <EmptyState
                  title="No teachers match this filter"
                  body="Try switching status tabs or clearing the search."
                />
              )}
            </div>
          </Panel>
        </>
      )}

      {isTeacher && (
        <Panel title="Log a Lab Session" icon={Plus}>
          <form
            className="padded form-grid"
            onSubmit={handleSubmit}
          >
            <Field label="Lab Date" required>
              <input
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
              />
            </Field>
            <Field label="Class" required>
              <select
                required
                value={form.classId}
                onChange={(e) => setForm((f) => ({ ...f, classId: e.target.value }))}
              >
                <option value="">Select class</option>
                {(db.classes || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {classNameOf(db, c.id)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Subject" required>
              <select
                required
                value={form.subjectId}
                onChange={(e) =>
                  setForm((f) => ({ ...f, subjectId: e.target.value }))
                }
              >
                <option value="">Select subject</option>
                {(db.subjects || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Lab Name / Topic" required>
              <input
                required
                placeholder="e.g. Computer Lab — HTML Forms"
                value={form.labName}
                onChange={(e) =>
                  setForm((f) => ({ ...f, labName: e.target.value }))
                }
              />
            </Field>
            <Field label="What was conducted / taught in this lab?" wide required>
              <textarea
                required
                rows={3}
                placeholder="Describe experiments, practicals, or exercises completed with students..."
                value={form.activities}
                onChange={(e) =>
                  setForm((f) => ({ ...f, activities: e.target.value }))
                }
              />
            </Field>
            <div className="span2">
              <Button type="submit" kind="primary" icon={Plus} disabled={busy}>
                {busy ? "Saving…" : "Log lab session"}
              </Button>
            </div>
          </form>
        </Panel>
      )}

      <Panel title={`Logged Lab Sessions (${visibleLogs.length})`}>
        <div className="padded" style={{ display: "grid", gap: 10 }}>
          {visibleLogs.map((l) => {
            const teacher = (db.teachers || []).find((t) => t.id === l.teacherId);
            return (
              <div
                key={l.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: 12,
                  display: "grid",
                  gap: 6,
                }}
              >
                <div className="actions between" style={{ flexWrap: "wrap", gap: 8 }}>
                  <div>
                    <strong>{l.labName}</strong>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {!isTeacher ? `${teacher?.name || "Teacher"} · ` : ""}
                      {classNameOf(db, l.classId)} · {subjectNameOf(db, l.subjectId)} ·{" "}
                      {displayDate(l.date)}
                    </div>
                  </div>
                  {isTeacher && (
                    <Button
                      icon={Trash2}
                      onClick={() => handleDelete(l.id)}
                    >
                      Remove
                    </Button>
                  )}
                </div>
                <p style={{ margin: 0, fontSize: 13.5, whiteSpace: "pre-wrap" }}>
                  {l.activities}
                </p>
              </div>
            );
          })}
          {!visibleLogs.length && (
            <EmptyState
              title="No lab sessions logged for this month"
              body={
                isTeacher
                  ? `Log your lab practicals above to meet the ${MONTHLY_LAB_TARGET}/month requirement.`
                  : "Teacher lab session records will appear here once submitted."
              }
            />
          )}
        </div>
      </Panel>
    </>
  );
}
