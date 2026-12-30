import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coffee,
  Minus,
  Plus,
  Printer,
  Send,
  Trash2,
} from "lucide-react";
import {
  Button,
  Field,
  Modal,
  PageHeader,
  Panel,
  StatusBadge,
} from "./ui/index.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { audit, transaction, uid } from "../database/database.js";
import { sessionFor } from "../services/authService.js";

const SCHOOL_DAYS = [
  { day: 1, short: "Mon", label: "Monday" },
  { day: 2, short: "Tue", label: "Tuesday" },
  { day: 3, short: "Wed", label: "Wednesday" },
  { day: 4, short: "Thu", label: "Thursday" },
  { day: 5, short: "Fri", label: "Friday" },
  { day: 6, short: "Sat", label: "Saturday" },
];

const DEFAULT_TIMES = [
  ["08:00", "08:40"],
  ["08:40", "09:20"],
  ["09:20", "10:00"],
  ["10:00", "10:40"],
  ["10:40", "11:10"],
  ["11:10", "11:50"],
  ["11:50", "12:30"],
  ["12:30", "13:10"],
  ["13:10", "13:50"],
  ["13:50", "14:30"],
];

function classNameOf(db, classId) {
  const c = (db?.classes || []).find((x) => x.id === classId);
  if (!c) return "Class";
  const sec = (db?.sections || []).find((s) => s.id === c.sectionId)?.name || c.section || "";
  return [c.name, sec].filter(Boolean).join(" · ");
}

const thStyle = {
  padding: "10px 10px",
  fontSize: 11.5,
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  color: "var(--muted)",
  background: "var(--soft)",
  borderBottom: "1px solid var(--border)",
  borderRight: "1px solid var(--border)",
  textAlign: "center",
  whiteSpace: "nowrap",
};

const tdStyle = {
  padding: 6,
  borderBottom: "1px solid var(--border)",
  borderRight: "1px solid var(--border)",
  verticalAlign: "top",
  minWidth: 132,
};

export function ClassTimetableBuilder({ db, roleLabel = "Admin" }) {
  const { notify } = useToast();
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

  const [classId, setClassId] = useState(classes[0]?.id || "");
  const [periodCount, setPeriodCount] = useState(8);
  const [editingCell, setEditingCell] = useState(null); // { day, period, slot }
  const [form, setForm] = useState({
    kind: "Lesson",
    subjectId: "",
    teacherId: "",
    start: "08:00",
    end: "08:40",
    room: "",
    label: "Lunch Break",
  });
  const [busy, setBusy] = useState(false);

  const activeClassId = classId && classes.some((c) => c.id === classId)
    ? classId
    : classes[0]?.id || "";

  const allActiveSlots = useMemo(
    () =>
      (db?.timetables || []).filter(
        (t) =>
          t.status !== "Archived" &&
          (!db?.sessionId || !t.sessionId || t.sessionId === db.sessionId),
      ),
    [db?.timetables, db?.sessionId],
  );

  const classSlots = useMemo(
    () => allActiveSlots.filter((t) => t.classId === activeClassId),
    [allActiveSlots, activeClassId],
  );

  // Automatically expand period rows if the class already has higher period numbers
  const maxExistingPeriod = useMemo(
    () => classSlots.reduce((m, s) => Math.max(m, Number(s.period || 0)), 0),
    [classSlots],
  );
  const totalPeriods = Math.max(periodCount, maxExistingPeriod);

  const slotMap = useMemo(() => {
    const map = new Map();
    for (const s of classSlots) {
      map.set(`${Number(s.day)}_${Number(s.period)}`, s);
    }
    return map;
  }, [classSlots]);

  // Detect teacher clashes across ALL classes
  const clashIds = useMemo(() => {
    const bySlotTeacher = new Map();
    const clashes = new Set();
    for (const s of allActiveSlots) {
      if (s.kind === "Break" || !s.teacherId) continue;
      const key = `${Number(s.day)}_${Number(s.period)}_${s.teacherId}`;
      if (bySlotTeacher.has(key)) {
        clashes.add(s.id);
        clashes.add(bySlotTeacher.get(key));
      } else {
        bySlotTeacher.set(key, s.id);
      }
    }
    return clashes;
  }, [allActiveSlots]);

  const classClashes = classSlots.filter((s) => clashIds.has(s.id)).length;
  const draftCount = classSlots.filter((s) => s.status === "Draft").length;
  const publishedCount = classSlots.filter((s) => !s.status || s.status === "Published").length;

  // Live clash check inside modal
  const modalClash = useMemo(() => {
    if (!editingCell || form.kind === "Break" || !form.teacherId) return null;
    return allActiveSlots.find(
      (s) =>
        s.classId !== activeClassId &&
        Number(s.day) === Number(editingCell.day) &&
        Number(s.period) === Number(editingCell.period) &&
        s.teacherId === form.teacherId &&
        s.kind !== "Break",
    );
  }, [editingCell, form.kind, form.teacherId, allActiveSlots, activeClassId]);

  function openCell(day, period) {
    const existing = slotMap.get(`${day}_${period}`) || null;
    const def = DEFAULT_TIMES[period - 1] || ["08:00", "08:40"];
    setForm({
      kind: existing?.kind || "Lesson",
      subjectId: existing?.subjectId || subjects[0]?.id || "",
      teacherId: existing?.teacherId || teachers[0]?.id || "",
      start: existing?.start || def[0],
      end: existing?.end || def[1],
      room: existing?.room || "",
      label: existing?.label || "Lunch Break",
    });
    setEditingCell({ day, period, slot: existing });
  }

  async function saveCell(e) {
    e.preventDefault();
    if (!editingCell || !activeClassId) return;
    setBusy(true);
    try {
      await transaction((draftDb) => {
        const now = new Date().toISOString();
        const actor = sessionFor(draftDb) || {
          userId: draftDb.currentUserId || "system",
          name: roleLabel,
          role: roleLabel.toLowerCase(),
        };
        const list = (draftDb.timetables ||= []);
        const isBreak = form.kind === "Break";
        const payload = {
          sessionId: draftDb.sessionId || "",
          classId: activeClassId,
          day: Number(editingCell.day),
          period: Number(editingCell.period),
          start: form.start || "08:00",
          end: form.end || "08:40",
          kind: isBreak ? "Break" : "Lesson",
          subjectId: isBreak ? "" : form.subjectId,
          teacherId: isBreak ? "" : form.teacherId,
          room: isBreak ? "" : form.room.trim(),
          label: isBreak ? form.label.trim() || "Break" : "",
          status: editingCell.slot?.status || "Published",
          updatedAt: now,
        };
        if (editingCell.slot) {
          const target = list.find((x) => x.id === editingCell.slot.id);
          if (target) {
            const before = structuredClone(target);
            Object.assign(target, payload);
            audit(draftDb, actor, "Updated timetable period", "timetables", target.id, before, target, classNameOf(draftDb, activeClassId));
          }
        } else {
          const created = { id: uid(), createdAt: now, ...payload };
          list.push(created);
          audit(draftDb, actor, "Assigned timetable period", "timetables", created.id, null, created, classNameOf(draftDb, activeClassId));
        }
      });
      notify(`Period ${editingCell.period} saved & synced`);
      setEditingCell(null);
    } catch (err) {
      notify(err.message || "Could not save period", true);
    } finally {
      setBusy(false);
    }
  }

  async function deleteCell() {
    if (!editingCell?.slot) return;
    setBusy(true);
    try {
      await transaction((draftDb) => {
        draftDb.timetables = (draftDb.timetables || []).filter(
          (x) => x.id !== editingCell.slot.id,
        );
      });
      notify(`Period ${editingCell.period} cleared`);
      setEditingCell(null);
    } catch (err) {
      notify(err.message || "Could not remove period", true);
    } finally {
      setBusy(false);
    }
  }

  async function publishAllForClass() {
    if (!activeClassId || !classSlots.length) return;
    setBusy(true);
    try {
      await transaction((draftDb) => {
        const now = new Date().toISOString();
        for (const s of draftDb.timetables || []) {
          if (s.classId === activeClassId && s.status !== "Archived") {
            s.status = "Published";
            s.updatedAt = now;
          }
        }
      });
      notify(`Published timetable for ${classNameOf(db, activeClassId)} to Teacher & Student portals`);
    } catch (err) {
      notify(err.message || "Could not publish timetable", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <PageHeader
        title="Class Timetable Manager"
        subtitle="Create a separate period-wise timetable for every class. Published schedules sync live to both Teacher and Student portals."
      >
        <Button icon={Printer} onClick={() => window.print()}>
          Print
        </Button>
        {classSlots.length > 0 && (
          <Button
            kind="primary"
            icon={Send}
            disabled={busy}
            onClick={publishAllForClass}
          >
            {draftCount > 0 ? `Publish All (${draftCount} draft)` : "Sync / Publish"}
          </Button>
        )}
      </PageHeader>

      {/* Class Selector + Period Controls + Status */}
      <Panel title="Select Class & Periods">
        <div
          className="padded"
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 14,
            alignItems: "end",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "end" }}>
            <Field label="Class & Section">
              <select
                value={activeClassId}
                onChange={(e) => setClassId(e.target.value)}
                style={{ minWidth: 200 }}
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {classNameOf(db, c.id)}
                  </option>
                ))}
              </select>
            </Field>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Button
                icon={Minus}
                disabled={totalPeriods <= 1}
                onClick={() => setPeriodCount(Math.max(1, totalPeriods - 1))}
              >
                Period
              </Button>
              <span
                style={{
                  padding: "6px 12px",
                  borderRadius: 8,
                  background: "var(--soft)",
                  border: "1px solid var(--border)",
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                {totalPeriods} Periods
              </span>
              <Button
                icon={Plus}
                disabled={totalPeriods >= 12}
                onClick={() => setPeriodCount(Math.min(12, totalPeriods + 1))}
              >
                Add Period
              </Button>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <StatusBadge tone="green">
              <CheckCircle2 size={13} /> {publishedCount} published
            </StatusBadge>
            {draftCount > 0 && (
              <StatusBadge tone="amber">{draftCount} draft</StatusBadge>
            )}
            {classClashes > 0 && (
              <StatusBadge tone="red">
                <AlertTriangle size={13} /> {classClashes} clash(es)
              </StatusBadge>
            )}
          </div>
        </div>
      </Panel>

      {/* Weekly Period Grid */}
      <Panel title={`${classNameOf(db, activeClassId)} · Weekly Period Timetable`}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 880 }}>
            <thead>
              <tr>
                <th style={{ ...thStyle, width: 112 }}>Period / Time</th>
                {SCHOOL_DAYS.map((d) => (
                  <th key={d.day} style={thStyle}>
                    {d.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: totalPeriods }, (_, idx) => {
                const pNum = idx + 1;
                const def = DEFAULT_TIMES[idx] || ["08:00", "08:40"];
                return (
                  <tr key={pNum}>
                    <td
                      style={{
                        ...tdStyle,
                        background: "var(--soft)",
                        textAlign: "center",
                        verticalAlign: "middle",
                        padding: "10px 8px",
                        minWidth: 105,
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: 13 }}>Period {pNum}</div>
                      <small className="muted" style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11 }}>
                        <Clock size={11} /> {def[0]}–{def[1]}
                      </small>
                    </td>
                    {SCHOOL_DAYS.map((d) => {
                      const slot = slotMap.get(`${d.day}_${pNum}`);
                      const isBreak = slot?.kind === "Break";
                      const isClash = slot && clashIds.has(slot.id);
                      const subj = slot?.subjectId
                        ? subjects.find((s) => s.id === slot.subjectId)
                        : null;
                      const tchr = slot?.teacherId
                        ? teachers.find((t) => t.id === slot.teacherId)
                        : null;
                      return (
                        <td key={d.day} style={tdStyle}>
                          <button
                            type="button"
                            onClick={() => openCell(d.day, pNum)}
                            style={{
                              width: "100%",
                              minHeight: 62,
                              textAlign: "left",
                              padding: "8px 9px",
                              borderRadius: 9,
                              border: isClash
                                ? "1.5px solid #dc2626"
                                : isBreak
                                  ? "1px dashed #d97706"
                                  : slot
                                    ? "1px solid var(--border)"
                                    : "1px dashed var(--border)",
                              background: isClash
                                ? "rgba(220, 38, 38, 0.08)"
                                : isBreak
                                  ? "rgba(245, 197, 66, 0.14)"
                                  : slot
                                    ? "var(--card)"
                                    : "transparent",
                              cursor: "pointer",
                              display: "grid",
                              gap: 3,
                              alignContent: "center",
                            }}
                          >
                            {!slot ? (
                              <span
                                className="muted"
                                style={{
                                  fontSize: 12,
                                  textAlign: "center",
                                  width: "100%",
                                }}
                              >
                                + Assign
                              </span>
                            ) : isBreak ? (
                              <span
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  gap: 5,
                                  fontSize: 12,
                                  fontWeight: 700,
                                  color: "#b45309",
                                }}
                              >
                                <Coffee size={13} /> {slot.label || "Break"}
                              </span>
                            ) : (
                              <>
                                <strong style={{ fontSize: 12.5, lineHeight: 1.25 }}>
                                  {subj?.name || "Subject"}
                                </strong>
                                <small className="muted" style={{ fontSize: 11.2, lineHeight: 1.25 }}>
                                  {tchr?.name || "No teacher"}
                                </small>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
                                  <small className="muted" style={{ fontSize: 10.5 }}>
                                    {slot.start}–{slot.end}
                                    {slot.room ? ` · ${slot.room}` : ""}
                                  </small>
                                  {isClash && (
                                    <AlertTriangle size={12} style={{ color: "#dc2626" }} />
                                  )}
                                </div>
                              </>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Edit / Assign Period Modal */}
      {editingCell && (
        <Modal
          title={`${classNameOf(db, activeClassId)} · ${SCHOOL_DAYS.find((d) => d.day === editingCell.day)?.label} · Period ${editingCell.period}`}
          onClose={() => setEditingCell(null)}
        >
          <form onSubmit={saveCell} style={{ display: "grid", gap: 14 }}>
            <div style={{ display: "flex", gap: 8 }}>
              {["Lesson", "Break"].map((k) => (
                <Button
                  key={k}
                  type="button"
                  kind={form.kind === k ? "primary" : undefined}
                  onClick={() => setForm({ ...form, kind: k })}
                >
                  {k === "Break" ? "Break / Lunch" : "Class Period"}
                </Button>
              ))}
            </div>

            {form.kind === "Break" ? (
              <Field label="Break Label">
                <input
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                  placeholder="e.g. Lunch Break"
                />
              </Field>
            ) : (
              <>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                    gap: 12,
                  }}
                >
                  <Field label="Subject *">
                    <select
                      required
                      value={form.subjectId}
                      onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
                    >
                      <option value="">Select subject</option>
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Teacher *">
                    <select
                      required
                      value={form.teacherId}
                      onChange={(e) => setForm({ ...form, teacherId: e.target.value })}
                    >
                      <option value="">Select teacher</option>
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>

                {modalClash && (
                  <div
                    style={{
                      padding: "9px 12px",
                      borderRadius: 9,
                      background: "rgba(220, 38, 38, 0.08)",
                      border: "1px solid rgba(220, 38, 38, 0.35)",
                      color: "#991b1b",
                      fontSize: 12.5,
                      display: "flex",
                      alignItems: "center",
                      gap: 7,
                    }}
                  >
                    <AlertTriangle size={15} />
                    <span>
                      <strong>Teacher Clash:</strong> Already assigned in{" "}
                      <strong>{classNameOf(db, modalClash.classId)}</strong> at this period!
                    </span>
                  </div>
                )}
              </>
            )}

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
                gap: 12,
              }}
            >
              <Field label="Start Time">
                <input
                  type="time"
                  value={form.start}
                  onChange={(e) => setForm({ ...form, start: e.target.value })}
                />
              </Field>
              <Field label="End Time">
                <input
                  type="time"
                  value={form.end}
                  onChange={(e) => setForm({ ...form, end: e.target.value })}
                />
              </Field>
              {form.kind !== "Break" && (
                <Field label="Room (optional)">
                  <input
                    value={form.room}
                    onChange={(e) => setForm({ ...form, room: e.target.value })}
                    placeholder="e.g. 102"
                  />
                </Field>
              )}
            </div>

            <div
              className="actions between"
              style={{ paddingTop: 10, borderTop: "1px solid var(--border)" }}
            >
              <div>
                {editingCell.slot && (
                  <Button
                    type="button"
                    icon={Trash2}
                    disabled={busy}
                    onClick={deleteCell}
                    style={{ color: "#dc2626", borderColor: "#dc2626" }}
                  >
                    Clear Period
                  </Button>
                )}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <Button type="button" onClick={() => setEditingCell(null)}>
                  Cancel
                </Button>
                <Button type="submit" kind="primary" disabled={busy}>
                  {busy ? "Saving…" : "Save Period"}
                </Button>
              </div>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export default ClassTimetableBuilder;
