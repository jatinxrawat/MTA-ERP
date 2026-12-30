import { dayOffset, displayDate, isDate, today } from "../utils/dates.js";
import { formatINR } from "../utils/moneyUtils.js";
import { topicIsDelayed } from "../../teacher-portal/utils/syllabusUtils.js";

const money = (n) => formatINR(n, { showPaise: n % 100 !== 0 });
const byDate = (a, b) => a.date.localeCompare(b.date);
export function insights({
  db,
  sessionId,
  admin = false,
  can = () => false,
  fees,
  pending = [],
  date = today(),
}) {
  const current = (r) =>
    !["Cancelled", "Archived"].includes(r.status) &&
    (!sessionId ||
      (r.sessionId || r.academicSessionId || sessionId) === sessionId);
  const groups = [];
  function add(id, label, rows, total = "", alert = true) {
    groups.push({ id, label, rows, total, alert: alert && rows.length > 0 });
  }
  if ((admin || can("fees.view")) && fees) {
    for (const overdue of [true, false]) {
      const amounts = fees.rows
        .map((a) => {
          const due = a.instalments
            .filter((i) => current(i) && isDate(i.dueDate) && i.dueDate < date)
            .reduce((s, i) => s + i.remainingPaise, 0);
          return {
            student: a.student,
            amount: overdue ? Math.min(due, a.balancePaise) : a.balancePaise,
          };
        })
        .filter((a) => a.amount > 0)
        .sort((a, b) => b.amount - a.amount);
      add(
        overdue ? "overdue" : "balance",
        overdue ? "Overdue fees" : "All outstanding fees",
        amounts.map(({ student, amount }) => [student.name, money(amount)]),
        money(amounts.reduce((s, a) => s + a.amount, 0)),
        overdue,
      );
    }
  }
  if (admin) {
    const teachers = new Map(db.teachers.map((t) => [t.id, t.name]));
    const syllabi = new Map(db.syllabi.filter(current).map((s) => [s.id, s]));
    const chapters = new Map(
      db.syllabusChapters.filter(current).map((c) => [c.id, c.syllabusId]),
    );
    const delays = [];
    for (const topic of db.syllabusTopics.filter(current)) {
      const syllabus = syllabi.get(
        topic.syllabusId || chapters.get(topic.chapterId),
      );
      if (
        !syllabus ||
        !isDate(topic.plannedCompletionDate) ||
        !topicIsDelayed(topic, date)
      )
        continue;
      delays.push({
        date: topic.plannedCompletionDate,
        name: teachers.get(syllabus.teacherId) || "Unassigned",
        topic: [syllabus.title, topic.title || topic.topic]
          .filter(Boolean)
          .join(" / "),
      });
    }
    add(
      "syllabus",
      "Late syllabus topics",
      delays
        .sort(byDate)
        .map((t) => [t.name, t.topic + " · due " + displayDate(t.date)]),
    );
    add(
      "approvals",
      "Awaiting approval",
      pending.filter(current).map((r) => [r.category, r.status]),
    );
    add(
      "events",
      "Events in the next 7 days",
      db.academicEvents
        .filter(
          (e) =>
            current(e) &&
            isDate(e.date) &&
            e.date >= date &&
            e.date < dayOffset(7, date),
        )
        .sort(byDate)
        .map((e) => [e.title, displayDate(e.date)]),
    );
  }
  if (admin || can("students.create")) {
    const enquiries = (db.admissionEnquiries || [])
      .filter(
        (e) =>
          current(e) && ["New", "Contacted", "Follow-up"].includes(e.status),
      )
      .map((e) => ({ ...e, date: e.followUpDate || "9999-01-01" }))
      .sort(byDate);
    add(
      "admissions",
      "Open admission enquiries",
      enquiries.map((e) => [
        e.applicantName,
        e.followUpDate ? "Follow up " + displayDate(e.date) : e.status,
      ]),
    );
  }
  return groups;
}
