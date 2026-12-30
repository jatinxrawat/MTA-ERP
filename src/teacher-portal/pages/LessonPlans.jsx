import { useMemo, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Clock,
  Download,
  NotebookPen,
} from "lucide-react";
import { usePortal } from "../context/TeacherPortalContext.jsx";
import { useToast } from "../../shared/context/ToastContext.jsx";
import { downloadLessonPlanPdf } from "../../shared/utils/lessonPlanPdfExport.js";
import {
  Button,
  EmptyState,
  PageHeader,
  Panel,
  StatusBadge,
} from "../../shared/components/ui/index.jsx";
import { lessonPlanService } from "../services/lessonPlanService.js";
import { displayDate, today } from "../../shared/utils/dates.js";
import { classInfo } from "../utils/records.js";

const FILTER_TABS = ["Today", "This Month", "Upcoming", "Conducted", "All"];

const kpiStyle = (accent) => ({
  background: "var(--card)",
  border: "1px solid var(--border)",
  borderLeft: `4px solid ${accent}`,
  borderRadius: 12,
  padding: "14px 16px",
  display: "grid",
  gap: 4,
});

export default function LessonPlans() {
  const { db, run } = usePortal();
  const { notify } = useToast();
  const [tab, setTab] = useState("All");
  const [classFilter, setClassFilter] = useState("");
  const todayStr = today();
  const currentMonth = todayStr.slice(0, 7);

  const plans = useMemo(
    () =>
      [...(db.lessonPlans || [])].sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return String(a.period || "1").localeCompare(
          String(b.period || "1"),
          undefined,
          { numeric: true },
        );
      }),
    [db.lessonPlans],
  );

  const stats = useMemo(() => {
    const todays = plans.filter((p) => p.date === todayStr).length;
    const thisMonth = plans.filter((p) =>
      String(p.date || "").startsWith(currentMonth),
    ).length;
    const conducted = plans.filter((p) => p.status === "Conducted").length;
    const pct = plans.length ? Math.round((conducted * 100) / plans.length) : 0;
    return { todays, thisMonth, conducted, pct, total: plans.length };
  }, [plans, todayStr, currentMonth]);

  const filtered = useMemo(
    () =>
      plans.filter((p) => {
        if (classFilter && p.classId !== classFilter) return false;
        if (tab === "Today") return p.date === todayStr;
        if (tab === "This Month") return String(p.date || "").startsWith(currentMonth);
        if (tab === "Upcoming") return p.date > todayStr && p.status !== "Conducted";
        if (tab === "Conducted") return p.status === "Conducted";
        return true;
      }),
    [plans, tab, classFilter, todayStr, currentMonth],
  );

  const grouped = useMemo(() => {
    const map = new Map();
    for (const p of filtered) {
      const k = p.date || "Unscheduled";
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(p);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const myClasses = useMemo(() => {
    const ids = new Set(plans.map((p) => p.classId).filter(Boolean));
    return Array.from(ids);
  }, [plans]);

  const subjectName = (id) =>
    (db.subjects || []).find((s) => s.id === id)?.name || "Subject";

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <PageHeader
        title="Lesson plans"
        subtitle="Daily and monthly lecture plans assigned by Admin / Office Clerk."
      >
        {filtered.length > 0 && (
          <Button
            icon={Download}
            onClick={async () => {
              try {
                await downloadLessonPlanPdf({
                  db,
                  plans: filtered,
                  month: tab === "This Month" ? currentMonth : "",
                  classId: classFilter,
                  teacherId: db.teacherId || "",
                  title: "Teacher Lesson Plan",
                });
                notify("Lesson Plan PDF downloaded");
              } catch (err) {
                notify(err.message || "Could not export PDF", true);
              }
            }}
          >
            Download PDF
          </Button>
        )}
      </PageHeader>

      {/* KPI Summary */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
          gap: 12,
        }}
      >
        <div style={kpiStyle("#2563eb")}>
          <small className="muted" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Clock size={14} /> Today&apos;s Lectures
          </small>
          <strong style={{ fontSize: 24 }}>{stats.todays}</strong>
        </div>
        <div style={kpiStyle("#0d9488")}>
          <small className="muted" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <CalendarRange size={14} /> This Month
          </small>
          <strong style={{ fontSize: 24 }}>{stats.thisMonth}</strong>
        </div>
        <div style={kpiStyle("#16a34a")}>
          <small className="muted" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <CheckCircle2 size={14} /> Conducted
          </small>
          <strong style={{ fontSize: 24, color: "#15803d" }}>{stats.conducted}</strong>
        </div>
        <div style={kpiStyle("#6366f1")}>
          <small className="muted" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <BookOpen size={14} /> Completion
          </small>
          <strong style={{ fontSize: 24 }}>{stats.pct}%</strong>
        </div>
      </div>

      {/* Filter Tabs + Class Filter */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10,
        }}
      >
        <div className="actions" style={{ gap: 6, flexWrap: "wrap" }}>
          {FILTER_TABS.map((t) => (
            <Button
              key={t}
              kind={tab === t ? "primary" : undefined}
              onClick={() => setTab(t)}
            >
              {t}
            </Button>
          ))}
        </div>
        {myClasses.length > 0 && (
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            style={{ minHeight: 38, padding: "6px 10px", fontSize: 13 }}
          >
            <option value="">All classes</option>
            {myClasses.map((cid) => (
              <option key={cid} value={cid}>
                {classInfo(db, cid)?.label || cid}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Assigned Plans Grouped by Date */}
      {!grouped.length ? (
        <EmptyState
          title={tab === "Today" ? "No lectures scheduled for today" : "No lesson plans found"}
          detail={
            plans.length
              ? "Try switching to 'This Month' or 'All' to view upcoming assigned lectures."
              : "Once Admin or Clerk assigns daily or monthly lesson plans, they will appear here automatically."
          }
        />
      ) : (
        grouped.map(([dateKey, items]) => (
          <Panel
            key={dateKey}
            title={
              dateKey === todayStr
                ? `Today · ${displayDate(dateKey)}`
                : displayDate(dateKey)
            }
            icon={dateKey === todayStr ? NotebookPen : CalendarDays}
            action={
              <small style={{ color: "rgba(255,255,255,0.78)" }}>
                {items.length} lecture{items.length === 1 ? "" : "s"}
              </small>
            }
          >
            <div className="padded" style={{ display: "grid", gap: 12 }}>
              {items.map((r) => {
                const canConduct =
                  ["Assigned", "Approved"].includes(r.status) && r.date <= todayStr;
                return (
                  <article
                    key={r.id}
                    style={{
                      border: "1px solid var(--border)",
                      borderLeft:
                        r.status === "Conducted"
                          ? "4px solid #16a34a"
                          : "4px solid #2563eb",
                      borderRadius: 12,
                      padding: "14px 16px",
                      display: "grid",
                      gap: 8,
                      background: "var(--card)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: 10,
                        flexWrap: "wrap",
                      }}
                    >
                      <div style={{ display: "grid", gap: 4 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: "2px 9px",
                              borderRadius: 99,
                              background: "var(--soft)",
                              color: "var(--link)",
                            }}
                          >
                            Period {r.period || "1"}
                          </span>
                          <strong style={{ fontSize: 15.5 }}>{r.title}</strong>
                        </div>
                        <small className="muted">
                          {classInfo(db, r.classId)?.label || "Class"} ·{" "}
                          {subjectName(r.subjectId)}
                          {r.chapter ? ` · ${r.chapter}` : ""}
                        </small>
                      </div>
                      <StatusBadge status={r.status || "Assigned"} />
                    </div>

                    {r.content && r.content !== r.title && (
                      <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55 }}>
                        {r.content}
                      </p>
                    )}

                    {r.homeworkNote && (
                      <div
                        style={{
                          padding: "8px 10px",
                          borderRadius: 8,
                          background: "var(--soft)",
                          color: "var(--link)",
                          fontSize: 12.5,
                          fontWeight: 550,
                        }}
                      >
                        Homework / Note: {r.homeworkNote}
                      </div>
                    )}

                    {r.feedback && (
                      <small className="muted">Management feedback: {r.feedback}</small>
                    )}

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 8,
                        paddingTop: 4,
                        borderTop: "1px dashed var(--border)",
                      }}
                    >
                      <small className="muted" style={{ fontSize: 11.5 }}>
                        {r.assignedByName
                          ? `Assigned by ${r.assignedByName}`
                          : "Assigned by Management"}
                      </small>
                      {canConduct && (
                        <Button
                          kind="primary"
                          icon={CheckCircle2}
                          onClick={() =>
                            run(
                              lessonPlanService.conduct(r.id),
                              "Lesson marked as conducted",
                            )
                          }
                        >
                          Mark conducted
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </Panel>
        ))
      )}
    </div>
  );
}
