import { useMemo, useState } from "react";
import { GraduationCap } from "lucide-react";
import {
  Button,
  EmptyState,
  Field,
  Modal,
  SearchBar,
} from "./ui/index.jsx";
import {
  autoPromoteSessionStudents,
  previewSessionAutoPromotion,
  promoteOrMoveStudents,
} from "../services/clerkAdmissionsService.js";
import { useToast } from "../context/ToastContext.jsx";

function classText(db, classId) {
  const c = (db?.classes || []).find((x) => x.id === classId);
  if (!c) return "—";
  const sec = (db?.sections || []).find((s) => s.id === c.sectionId)?.name;
  return sec ? `${c.name} · ${sec}` : c.name;
}

export default function BulkClassPromoteModal({
  db,
  initialStudentIds = [],
  onClose,
}) {
  const { notify } = useToast();
  const activeClasses = useMemo(
    () => (db?.classes || []).filter((c) => c.status !== "Archived"),
    [db?.classes],
  );
  const sessions = useMemo(
    () => (db?.academicSessions || []).filter((s) => s.status !== "Archived"),
    [db?.academicSessions],
  );
  const sessionNameFor = (sid) =>
    sessions.find((s) => s.id === sid)?.name || "";

  const [mode, setMode] = useState("manual"); // "manual" | "auto"
  const [sourceClassId, setSourceClassId] = useState(
    () =>
      (initialStudentIds.length
        ? (db?.students || []).find((s) => s.id === initialStudentIds[0])?.classId
        : activeClasses[0]?.id) || "",
  );
  const [targetClassId, setTargetClassId] = useState("");
  const [targetSessionId, setTargetSessionId] = useState(
    () => db?.sessionId || sessions[0]?.id || "",
  );
  const [search, setSearch] = useState("");
  const [reason, setReason] = useState("Class promotion / reassignment");
  const [busy, setBusy] = useState(false);

  const classStudents = useMemo(
    () =>
      (db?.students || []).filter(
        (s) =>
          s.status === "Active" &&
          (!sourceClassId || s.classId === sourceClassId),
      ),
    [db?.students, sourceClassId],
  );

  const [selectedIds, setSelectedIds] = useState(() =>
    initialStudentIds.length
      ? initialStudentIds
      : classStudents.map((s) => s.id),
  );

  const visibleStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return classStudents;
    return classStudents.filter((s) =>
      [s.name, s.admission, s.studentId, s.roll]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [classStudents, search]);

  function handleSourceChange(nextClassId) {
    setSourceClassId(nextClassId);
    const nextList = (db?.students || [])
      .filter(
        (s) =>
          s.status === "Active" && (!nextClassId || s.classId === nextClassId),
      )
      .map((s) => s.id);
    setSelectedIds(nextList);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (busy) return;
    if (!selectedIds.length) {
      notify("Select at least one student.", true);
      return;
    }
    if (!targetClassId) {
      notify("Select a target class.", true);
      return;
    }
    if (sourceClassId && sourceClassId === targetClassId) {
      notify("Choose a different target class.", true);
      return;
    }
    setBusy(true);
    try {
      const moved = await promoteOrMoveStudents(selectedIds, {
        targetClassId,
        targetSessionId: targetSessionId || undefined,
        reason,
      });
      notify(
        `Moved ${moved.length} student(s) to ${classText(db, targetClassId)}`,
      );
      onClose();
    } catch (err) {
      notify(err?.message || "Could not move students.", true);
    } finally {
      setBusy(false);
    }
  }

  const autoPreview = useMemo(
    () => (mode === "auto" ? previewSessionAutoPromotion(db, "") : []),
    [db, mode],
  );

  async function handleAutoPromote() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await autoPromoteSessionStudents({
        sourceSessionId: db.sessionId || "",
        targetSessionId: targetSessionId || db.sessionId || "",
        reason: "Automatic end-of-session promotion",
      });
      notify(
        `Auto-promoted ${res.promotedCount} student(s)${res.graduatedCount ? `, graduated ${res.graduatedCount}` : ""}`,
      );
      onClose();
    } catch (err) {
      notify(err?.message || "Could not run auto-promotion.", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Promote / Move Class (Bulk)" onClose={() => !busy && onClose()}>
      <div style={{ display: "grid", gap: 12 }}>
        <div className="actions" style={{ gap: 8 }}>
          <Button
            type="button"
            kind={mode === "manual" ? "primary" : undefined}
            onClick={() => setMode("manual")}
          >
            Move Selected / Class
          </Button>
          <Button
            type="button"
            kind={mode === "auto" ? "primary" : undefined}
            onClick={() => setMode("auto")}
          >
            Auto-Promote All (Session End)
          </Button>
        </div>

        {mode === "auto" ? (
          <div style={{ display: "grid", gap: 10 }}>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Automatically promotes every active class to the next class (e.g.
              Nursery → LKG → UKG → 1 → 2 → … → 12). Review the mapping below
              before running.
            </p>
            {sessions.length > 0 && (
              <Field label="Target Academic Session">
                <select
                  value={targetSessionId}
                  onChange={(e) => setTargetSessionId(e.target.value)}
                >
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <div
              style={{
                maxHeight: 260,
                overflowY: "auto",
                border: "1px solid var(--border)",
                borderRadius: 10,
                padding: 8,
                display: "grid",
                gap: 6,
              }}
            >
              {autoPreview
                .filter((r) => r.studentCount > 0)
                .map((r) => (
                  <div
                    key={r.fromClass.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      padding: "6px 8px",
                      borderBottom: "1px solid var(--border)",
                      fontSize: 13,
                    }}
                  >
                    <span>
                      <strong>{classText(db, r.fromClass.id)}</strong> ({r.studentCount})
                    </span>
                    <span className="muted">→</span>
                    <strong>
                      {r.toClass
                        ? classText(db, r.toClass.id)
                        : r.isGraduating
                          ? "Graduated / Left School"
                          : "No next class found"}
                    </strong>
                  </div>
                ))}
              {!autoPreview.some((r) => r.studentCount > 0) && (
                <EmptyState title="No active students found" />
              )}
            </div>
            <div className="actions" style={{ justifyContent: "flex-end" }}>
              <Button type="button" disabled={busy} onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="button"
                kind="primary"
                icon={GraduationCap}
                disabled={busy || !autoPreview.some((r) => r.studentCount > 0 && (r.toClass || r.isGraduating))}
                onClick={handleAutoPromote}
              >
                {busy ? "Promoting…" : "Run Session Auto-Promote"}
              </Button>
            </div>
          </div>
        ) : (
      <form onSubmit={handleSubmit} style={{ display: "grid", gap: 12 }}>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>
          Select a whole class (or specific students) and move them to any higher
          or lower class in one step.
        </p>

        <div className="clerk-form-grid">
          <Field label="From Class">
            <select
              value={sourceClassId}
              onChange={(e) => handleSourceChange(e.target.value)}
            >
              <option value="">All active classes</option>
              {activeClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {classText(db, c.id)}
                </option>
              ))}
            </select>
          </Field>

          <Field label="To Class (Target)" required>
            <select
              required
              value={targetClassId}
              onChange={(e) => setTargetClassId(e.target.value)}
            >
              <option value="">Select target class</option>
              {activeClasses
                .filter((c) => c.id !== sourceClassId)
                .map((c) => {
                  const sName = sessionNameFor(c.sessionId);
                  return (
                    <option key={c.id} value={c.id}>
                      {classText(db, c.id)}{sName ? ` (${sName})` : ""}
                    </option>
                  );
                })}
            </select>
          </Field>
        </div>

        {sessions.length > 0 && (
          <Field label="Target Academic Session">
            <select
              value={targetSessionId}
              onChange={(e) => setTargetSessionId(e.target.value)}
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        )}

        <div className="actions between" style={{ flexWrap: "wrap", gap: 8 }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder="Filter students in this class"
            />
          </div>
          <div className="actions" style={{ gap: 6 }}>
            <Button
              type="button"
              onClick={() => setSelectedIds(visibleStudents.map((s) => s.id))}
              disabled={!visibleStudents.length}
            >
              Select all ({visibleStudents.length})
            </Button>
            <Button
              type="button"
              onClick={() => setSelectedIds([])}
              disabled={!selectedIds.length}
            >
              Clear
            </Button>
          </div>
        </div>

        <div
          style={{
            maxHeight: 240,
            overflowY: "auto",
            border: "1px solid var(--border)",
            borderRadius: 10,
            padding: 8,
            display: "grid",
            gap: 4,
          }}
        >
          {visibleStudents.map((s) => {
            const checked = selectedIds.includes(s.id);
            return (
              <label
                key={s.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "6px 8px",
                  borderRadius: 8,
                  background: checked ? "rgba(29, 78, 216, 0.06)" : "transparent",
                  cursor: "pointer",
                  fontSize: 13,
                }}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    setSelectedIds((prev) =>
                      e.target.checked
                        ? [...prev, s.id]
                        : prev.filter((id) => id !== s.id),
                    )
                  }
                />
                <span style={{ fontWeight: 600 }}>{s.name}</span>
                <small className="muted">
                  ({s.admission || s.studentId || "—"}) · Roll {s.roll || "—"}
                  {!sourceClassId ? ` · ${classText(db, s.classId)}` : ""}
                </small>
              </label>
            );
          })}
          {!visibleStudents.length && (
            <EmptyState
              title="No active students found"
              body="Choose another class or clear your search filter."
            />
          )}
        </div>

        <Field label="Promotion / Transfer Reason" required>
          <input
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Annual promotion 2026-27"
          />
        </Field>

        <div className="actions between">
          <small className="muted">
            <strong>{selectedIds.length}</strong> student(s) selected
          </small>
          <div className="actions">
            <Button type="button" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              kind="primary"
              icon={GraduationCap}
              disabled={busy || !selectedIds.length || !targetClassId}
            >
              {busy
                ? "Moving…"
                : `Move ${selectedIds.length} Student(s)`}
            </Button>
          </div>
        </div>
      </form>
        )}
      </div>
    </Modal>
  );
}
