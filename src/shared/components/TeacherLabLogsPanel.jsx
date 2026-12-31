import { useMemo, useState } from "react";
import { FlaskConical, Plus, Trash2 } from "lucide-react";
import {
  Button,
  EmptyState,
  Field,
  PageHeader,
  Panel,
  StatusBadge,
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
    return activeTeachers.map((t) => {
      const count = allLogs.filter((l) => l.teacherId === t.id).length;
      return {
        teacher: t,
        count,
        met: count >= MONTHLY_LAB_TARGET,
      };
    });
  }, [db.teachers, allLogs]);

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
        <Panel title={`Monthly Teacher Summary (${selectedMonth})`} icon={FlaskConical}>
          <div className="padded" style={{ display: "grid", gap: 8 }}>
            {teacherProgress.map(({ teacher, count, met }) => (
              <div
                key={teacher.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  padding: "10px 12px",
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  flexWrap: "wrap",
                }}
              >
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
                  <StatusBadge tone={met ? "green" : "amber"}>
                    {met ? "Completed" : "Pending"}
                  </StatusBadge>
                </div>
              </div>
            ))}
            {!teacherProgress.length && (
              <EmptyState title="No active teachers found" />
            )}
          </div>
        </Panel>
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

      <Panel title={`Logged Lab Sessions (${allLogs.length})`}>
        <div className="padded" style={{ display: "grid", gap: 10 }}>
          {allLogs.map((l) => {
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
          {!allLogs.length && (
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
