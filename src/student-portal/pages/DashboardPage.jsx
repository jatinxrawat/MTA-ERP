import { Link } from "react-router-dom";
import { Panel, StatusBadge, StudentAvatar } from "../../shared/components/ui/index.jsx";
import { WhatsAppJoinBanner } from "../../shared/components/WhatsAppJoinBanner.jsx";
import { formatINR } from "../../shared/utils/moneyUtils.js";
import { displayDate, today, weekday } from "../../shared/utils/dates.js";

export default function StudentDashboard({ workspace }) {
  const {
    student,
    studentClass,
    studentSection,
    activeSession,
    attendance,
    timetable,
    assignments,
    examinations,
    results,
    feeAccount,
    notices,
    calendarEvents,
    notifications,
  } = workspace;

  const refDate = today();
  const dow = weekday(refDate);
  const isHolidayToday = attendance.holidays.includes(refDate) || dow === 0;
  const todaysClasses = isHolidayToday
    ? []
    : timetable.filter((t) => Number(t.day) === dow && t.classId === student.classId);

  const nowTime = new Date().toTimeString().slice(0, 5);
  const nextClass =
    todaysClasses.find((t) => t.end > nowTime) || todaysClasses[0] || null;

  const pendingAssignments = assignments.filter((a) =>
    ["Not Started", "Draft", "Returned for Correction", "Overdue"].includes(
      a.effectiveStatus,
    ),
  );
  const recentEvaluations = assignments.filter((a) => a.evaluation?.feedback);
  const latestResult = results[0] || null;
  const nextDueInstalment =
    feeAccount?.instalments?.find((i) => i.remainingPaise > 0) || null;

  return (
    <>
      {/* Welcome Banner */}
      <section className="student-welcome">
        <div className="student-welcome-left">
          <StudentAvatar
            name={student.name}
            index={student.roll || 0}
            photo={student.photo}
            photoId={student.photoId}
          />
          <div>
            <h1 style={{ margin: 0, fontSize: "clamp(20px, 2.4vw, 28px)" }}>
              Hello, {student.name.split(" ")[0]}
            </h1>
            <div className="muted" style={{ fontSize: 13 }}>
              {studentClass?.name || "Class"}
              {studentSection?.name ? ` · Section ${studentSection.name}` : ""} ·
              Roll {student.roll || "—"} · Admission {student.admission}
            </div>
            <small className="muted">
              {/^session\b/i.test(activeSession?.name || "")
                ? activeSession.name
                : `Session ${activeSession?.name || "—"}`}{" "}
              · {displayDate(refDate, { weekday: "short", day: "numeric", month: "long", year: "numeric" })}
            </small>
          </div>
        </div>
        <StatusBadge status={student.status} />
      </section>

      <WhatsAppJoinBanner db={workspace} audience="student" />

      {/* Top Row: Notices (Admin/Clerk/Teacher + Class Announcements, up to 3) + Recent Alerts */}
      {(() => {
        const combinedNotices = [
          ...notices.map((n) => ({
            id: `n-${n.id}`,
            title: n.title,
            category: n.category || "Notice",
            priority: n.priority,
            date: n.date || n.publishedAt || "",
            sender: n.sender || "",
          })),
          ...(workspace.announcements || []).map((p) => ({
            id: `a-${p.id}`,
            title: p.title,
            category: "Class Post",
            priority: "Normal",
            date: p.publishedDate || "",
            sender: p.teacherName || "",
          })),
        ].sort((a, b) => String(b.date).localeCompare(String(a.date)));

        return (
          <div className="student-two-col student-top-grid">
            <Panel
              title="Notices"
              action={<Link className="text-btn" to="/student/notices">View all</Link>}
            >
              <div className="padded" style={{ display: "grid", gap: 10 }}>
                {combinedNotices.slice(0, 6).map((n) => (
                  <div
                    key={n.id}
                    style={{ borderBottom: "1px solid var(--border)", paddingBottom: 8 }}
                  >
                    <div className="actions between" style={{ gap: 8 }}>
                      <strong>{n.title}</strong>
                      {n.priority && n.priority !== "Normal" && (
                        <StatusBadge status={n.priority} />
                      )}
                    </div>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {n.category} · {displayDate(n.date)}
                      {n.sender ? ` · ${n.sender}` : ""}
                    </div>
                  </div>
                ))}
                {!combinedNotices.length && (
                  <p className="muted" style={{ margin: 0 }}>
                    No school notices yet.
                  </p>
                )}
              </div>
            </Panel>

            <div className="student-right-stack">
              <Panel
                title="Recent Alerts"
                action={<Link className="text-btn" to="/student/notifications">View all</Link>}
              >
                <div className="padded" style={{ display: "grid", gap: 8 }}>
                  {notifications.slice(0, 3).map((nf) => (
                    <Link
                      key={nf.id}
                      to={nf.link || "/student/notifications"}
                      style={{
                        borderBottom: "1px solid var(--border)",
                        paddingBottom: 8,
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ fontSize: 13 }}>{nf.title}</strong>
                        <div className="muted" style={{ fontSize: 12 }}>
                          {nf.category} · {displayDate(nf.date)}
                        </div>
                      </div>
                      {!nf.read && <StatusBadge status="Unread" />}
                    </Link>
                  ))}
                  {!notifications.length && (
                    <p className="muted" style={{ margin: 0 }}>
                      You are all caught up — no fee reminders or alerts.
                    </p>
                  )}
                </div>
              </Panel>

              {(() => {
                const total = attendance.workingDays || 0;
                const present = attendance.presentDays || 0;
                const absent = attendance.absentDays || 0;
                const other = Math.max(0, total - present - absent);
                const presentPct = total > 0 ? Math.round((present * 100) / total) : 0;
                const absentPct = total > 0 ? Math.round((absent * 100) / total) : 0;
                const otherPct = total > 0 ? Math.max(0, 100 - presentPct - absentPct) : 0;
                const radius = 29;
                const circumference = 2 * Math.PI * radius;
                const presentLen = total > 0 ? (present / total) * circumference : 0;
                const absentLen = total > 0 ? (absent / total) * circumference : 0;
                const otherLen = total > 0 ? (other / total) * circumference : 0;

                return (
                  <Link
                    to="/student/attendance"
                    className="student-attendance-donut-card is-compact"
                    aria-label={`Attendance breakdown: ${presentPct}% present, ${absentPct}% absent`}
                  >
                    <div className="student-donut-wrap is-compact">
                      <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden="true">
                        <circle
                          cx="36"
                          cy="36"
                          r={radius}
                          fill="none"
                          stroke="var(--border)"
                          strokeWidth="8"
                        />
                        {total > 0 && presentLen > 0 && (
                          <circle
                            cx="36"
                            cy="36"
                            r={radius}
                            fill="none"
                            stroke="#16a34a"
                            strokeWidth="8"
                            strokeDasharray={`${presentLen} ${circumference}`}
                            strokeDashoffset={0}
                            transform="rotate(-90 36 36)"
                          />
                        )}
                        {total > 0 && absentLen > 0 && (
                          <circle
                            cx="36"
                            cy="36"
                            r={radius}
                            fill="none"
                            stroke="#dc2626"
                            strokeWidth="8"
                            strokeDasharray={`${absentLen} ${circumference}`}
                            strokeDashoffset={-presentLen}
                            transform="rotate(-90 36 36)"
                          />
                        )}
                        {total > 0 && otherLen > 0 && (
                          <circle
                            cx="36"
                            cy="36"
                            r={radius}
                            fill="none"
                            stroke="#d97706"
                            strokeWidth="8"
                            strokeDasharray={`${otherLen} ${circumference}`}
                            strokeDashoffset={-(presentLen + absentLen)}
                            transform="rotate(-90 36 36)"
                          />
                        )}
                      </svg>
                      <div className="student-donut-center">
                        <strong>{total > 0 ? `${presentPct}%` : "—"}</strong>
                      </div>
                    </div>

                    <div className="student-donut-legend">
                      <strong className="student-donut-title">Attendance</strong>
                      <div className="student-donut-row">
                        <span>
                          <i style={{ background: "#16a34a" }} />
                          Present
                        </span>
                        <b>
                          {total > 0 ? `${presentPct}%` : "0%"} · {present}d
                        </b>
                      </div>
                      <div className="student-donut-row">
                        <span>
                          <i style={{ background: "#dc2626" }} />
                          Absent
                        </span>
                        <b>
                          {total > 0 ? `${absentPct}%` : "0%"} · {absent}d
                        </b>
                      </div>
                      {other > 0 && (
                        <div className="student-donut-row">
                          <span>
                            <i style={{ background: "#d97706" }} />
                            Late / Leave
                          </span>
                          <b>
                            {otherPct}% · {other}d
                          </b>
                        </div>
                      )}
                    </div>
                  </Link>
                );
              })()}
            </div>
          </div>
        );
      })()}

      {workspace.announcements.length > 0 && (
        <Panel title="Class announcements">
          <div className="padded" style={{ display: "grid", gap: 16, overflowWrap: "anywhere" }}>
            {workspace.announcements.map((post) => (
              <article key={post.id}>
                <strong>{post.title}</strong>
                <div className="muted">{post.teacherName} &middot; {displayDate(post.publishedDate)}</div>
                <p style={{ whiteSpace: "pre-wrap", marginBottom: 0 }}>{post.description}</p>
              </article>
            ))}
          </div>
        </Panel>
      )}

      {/* Next Class Card + Academic Overview Stats */}
      <div className="student-two-col">
        <Panel
          title="Next Class"
          action={<Link className="text-btn" to="/student/timetable">View Timetable</Link>}
        >
          <div className="padded" style={{ display: "grid", gap: 8 }}>
            {isHolidayToday ? (
              <p className="muted">School holiday / non-working day today — enjoy your break.</p>
            ) : nextClass ? (
              <>
                <div className="actions between">
                  <strong style={{ fontSize: 17 }}>{nextClass.subjectName}</strong>
                  <StatusBadge status={`Period ${nextClass.period || "—"}`} />
                </div>
                <div className="muted" style={{ fontSize: 13 }}>
                  Teacher: {nextClass.substituteName || nextClass.teacherName}
                  {nextClass.substituteName ? " (Substitute)" : ""} · Room{" "}
                  {nextClass.room || studentClass?.room || "Classroom"}
                </div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>
                  {nextClass.start} – {nextClass.end}
                </div>
              </>
            ) : (
              <p className="muted">No remaining classes scheduled for today.</p>
            )}
          </div>
        </Panel>

        <section className="student-metrics-stack" aria-label="Academic metrics">
          <div className="student-stats-grid student-stats-2x2">
            <Link to="/student/attendance" className="student-stat-card">
              <small>Attendance</small>
              <strong>{attendance.workingDays > 0 ? `${attendance.overallPct}%` : "—"}</strong>
              <small>{attendance.presentDays} present / {attendance.workingDays} days</small>
            </Link>
            <Link to="/student/assignments" className="student-stat-card">
              <small>Pending Work</small>
              <strong>{pendingAssignments.length}</strong>
              <small>{assignments.length} published total</small>
            </Link>
            <Link to="/student/results" className="student-stat-card">
              <small>Latest Result</small>
              <strong>{latestResult ? `${latestResult.percentage}%` : "—"}</strong>
              <small>{latestResult ? latestResult.examName : "No published results yet"}</small>
            </Link>
            <Link to="/student/fees" className="student-stat-card">
              <small>Fee Balance</small>
              <strong>{formatINR(feeAccount?.balancePaise || 0)}</strong>
              <small>
                {nextDueInstalment
                  ? `Next due ${displayDate(nextDueInstalment.dueDate)}`
                  : "All dues settled"}
              </small>
            </Link>
          </div>
        </section>
      </div>

      {/* Upcoming Deadlines, Feedback, Exams & Notices */}
      <div className="student-two-col">
        <Panel
          title="Upcoming Assignments"
          action={<Link className="text-btn" to="/student/assignments">All work</Link>}
        >
          <div className="padded" style={{ display: "grid", gap: 10 }}>
            {pendingAssignments.slice(0, 4).map((a) => (
              <Link
                key={a.id}
                to={`/student/assignments/${a.id}`}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: 10,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <div>
                  <strong>{a.title}</strong>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {a.subjectName} · Due {displayDate(a.due)}
                  </div>
                </div>
                <StatusBadge status={a.effectiveStatus} />
              </Link>
            ))}
            {!pendingAssignments.length && (
              <p className="muted">All assigned work is up to date.</p>
            )}
          </div>
        </Panel>

        <Panel
          title="Recent Teacher Feedback"
          action={<Link className="text-btn" to="/student/assignments">View</Link>}
        >
          <div className="padded" style={{ display: "grid", gap: 10 }}>
            {recentEvaluations.slice(0, 3).map((a) => (
              <Link
                key={a.id}
                to={`/student/assignments/${a.id}`}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: 10,
                  display: "grid",
                  gap: 4,
                }}
              >
                <div className="actions between">
                  <strong>{a.title}</strong>
                  {a.evaluation.marksObtained != null && (
                    <strong>
                      {a.evaluation.marksObtained}/{a.maxMarks || 100}
                    </strong>
                  )}
                </div>
                <small className="muted">{a.evaluation.feedback}</small>
              </Link>
            ))}
            {!recentEvaluations.length && (
              <p className="muted">Teacher evaluation feedback will appear here.</p>
            )}
          </div>
        </Panel>

        <Panel
          title="Upcoming Examinations & Events"
          action={<Link className="text-btn" to="/student/examinations">Schedule</Link>}
        >
          <div className="padded" style={{ display: "grid", gap: 10 }}>
            {examinations.slice(0, 2).map((ex) => (
              <div
                key={ex.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: 10,
                  display: "flex",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <strong>{ex.name}</strong>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {displayDate(ex.startDate)} – {displayDate(ex.endDate)}
                  </div>
                </div>
                <StatusBadge status={ex.status} />
              </div>
            ))}
            {calendarEvents.slice(0, 3).map((ev) => (
              <div
                key={ev.id}
                style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}
              >
                <span>{ev.title}</span>
                <small className="muted">{displayDate(ev.date)}</small>
              </div>
            ))}
            {examinations.slice(0, 3).length === 0 && calendarEvents.slice(0, 3).length === 0 && (
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                No upcoming examinations or calendar events published yet.
              </p>
            )}
          </div>
        </Panel>

      </div>
    </>
  );
}
