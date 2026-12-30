import { dayOffset, displayDate, isDate, today } from "../utils/dates.js";
import { formatINR } from "../utils/moneyUtils.js";
import { computeDailyFeeSummary } from "./clerkFeeService.js";

function requestedDay(q, now) {
  if (
    /\b(between|from|compare|versus|vs)\b.*\b(to|and|with|till|until)\b|yesterday and today|today and yesterday/.test(
      q,
    )
  )
    return "invalid";
  const iso = q.match(/\b\d{4}-\d\d-\d\d\b/);
  if (iso) return iso[0];
  const parts = q.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/);
  const named = q.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:,?\s+(\d{4}))?\b/,
  );
  if (named) {
    const month =
      1 +
      "jan feb mar apr may jun jul aug sep oct nov dec"
        .split(" ")
        .indexOf(named[2]);
    return [
      named[3] || now.slice(0, 4),
      String(month).padStart(2, "0"),
      named[1].padStart(2, "0"),
    ].join("-");
  }
  if (parts)
    return [
      parts[3],
      parts[2].padStart(2, "0"),
      parts[1].padStart(2, "0"),
    ].join("-");
  if (/\b(day before yesterday|parso)\b|परसों/.test(q))
    return dayOffset(-2, now);
  if (/\b(yesterday|kal)\b|कल/.test(q)) return dayOffset(-1, now);
  if (/\b(today|aaj)\b|आज/.test(q)) return now;
  if (
    /\b(week|month|year|tomorrow|days?|last|monday|tuesday|wednesday|thursday|friday|saturday|sunday|jan\w*|feb\w*|mar(ch)?|apr\w*|may|jun\w*|jul\w*|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*)\b|\d[/-]\d|महीने|सप्ताह/.test(
      q,
    )
  )
    return "invalid";
}
export function schoolQuery(question, now = today(), previous) {
  const q = question
    .toLowerCase()
    .trim()
    .replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 2406));
  const day = requestedDay(q, now);
  const cls = q.match(
    /(?:\b(?:class|grade|standard)|कक्षा)\s*[-:]?\s*(\d{1,2}|lkg|ukg|nursery)(?:st|nd|rd|th)?(?:\s*[- ]?\s*(?:section\s*)?([a-z])\b)?/,
  );
  const staff = /\b(teachers?|staff|clerks?)\b|शिक्षक|टीचर/.test(q);
  const students =
    /\b(students?|pupils?|children|kids|bach+e|bach+on)\b|छात्र|विद्यार्थ|बच्च/.test(
      q,
    );
  const count =
    /\b(how many|count|total|strength|number of|kitn[aei])\b|कितने|कितनी/.test(
      q,
    );
  let kind;
  if (
    !/\b(not|never|haven't|didn't|hasn't|unpaid)\b|नहीं/.test(q) &&
    /\b(collect|collected|collections?|received|paid)\b|जमा/.test(q) &&
    /\b(fees?|money|payments?|collections?|paise)\b|फीस/.test(q)
  )
    kind = "collections";
  else if (
    /\b(attendance|present|absent|absentees?|attended|showed up|came to school|hazir|hajir|unmarked)\b|उपस्थित|हाजिर|हाज़िर|अटेंडेंस/.test(
      q,
    ) ||
    (/\blate\b/.test(q) &&
      (students || staff) &&
      !/\b(fees?|syllabus|topics?)\b/.test(q))
  )
    kind = staff
      ? /\bclerks?\b/.test(q)
        ? "clerks"
        : /\bstaff\b/.test(q)
          ? "staff"
          : "teachers"
      : "attendance";
  else if (
    previous &&
    /^(and |what about |how about |aur |और )?(today|yesterday|aaj|kal|आज|कल|class\s*\d{1,2}[a-z]?)[?!. ]*$/.test(
      q,
    )
  )
    return {
      ...previous,
      day: day || previous.day,
      grade: cls?.[1] || previous.grade,
      section: cls ? cls[2] : previous.section,
    };
  else if (
    count &&
    !/\b(fees?|dues?|overdue|pending|behind|syllabus|approval|leave|admissions?|topics?|paid|paying|owe|failed|passed|late|unpaid|exam|marks|delayed)\b|फीस/.test(
      q,
    )
  ) {
    if (students) kind = "students";
    else if (staff && /teachers?|शिक्षक|टीचर/.test(q)) kind = "teacherCount";
    else if (/\bclasses\b/.test(q)) kind = "classCount";
  }
  if (!kind) return null;
  const follow =
    /^(and |what about |how about |aur |और )/.test(q) &&
    previous?.kind === kind;
  return {
    kind,
    day: day || (follow && previous.day) || now,
    grade: cls?.[1] ?? (follow ? previous.grade : undefined),
    section: cls ? cls[2] : follow ? previous.section : undefined,
  };
}
const denied = "Your account doesn’t have permission to view this information.";
function attendanceAnswer(db, scope, classes, query, label) {
  const registers = (db.attendance || []).filter(
    (r) =>
      scope(r) &&
      r.date === query.day &&
      r.status === "Submitted" &&
      (!query.grade || classes.has(r.classId)),
  );
  const submitted = new Set();
  const marks = new Map();
  for (const r of registers) {
    for (const [id, mark] of Object.entries(r.marks || {})) {
      if (!["Present", "Late", "Absent"].includes(mark)) continue;
      submitted.add(r.classId);
      if (!marks.has(id)) marks.set(id, mark);
      else if (marks.get(id) !== mark) marks.set(id, "Conflict");
    }
  }
  const missing = [...classes]
    .filter(([id]) => !submitted.has(id))
    .map(([, name]) => name);
  const gap = missing.length
    ? " Missing registers (" +
      missing.length +
      "): " +
      missing.slice(0, 6).join(", ") +
      (missing.length > 6 ? "…" : ".")
    : "";
  if (!marks.size)
    return (
      "No submitted student attendance with marks for " +
      label +
      ". The number present is unknown." +
      gap
    );
  const values = [...marks.values()];
  const n = (status) => values.filter((x) => x === status).length;
  const late = n("Late"),
    present = n("Present") + late,
    absent = n("Absent"),
    conflicts = n("Conflict");
  return (
    label +
    " · " +
    present +
    " present (including " +
    late +
    " late), " +
    absent +
    " absent." +
    (present + absent
      ? " Attendance: " +
        Math.round((100 * present) / (present + absent)) +
        "%."
      : "") +
    " Based on " +
    submitted.size +
    " submitted class register" +
    (submitted.size === 1 ? "" : "s") +
    "." +
    (conflicts
      ? " Excluded " + conflicts + " conflicting student records."
      : "") +
    gap
  );
}
export function schoolAnswer(
  query,
  { db, sessionId, admin = false, can = () => false, date = today() },
) {
  const { kind, day, grade, section } = query;
  const scope = (r) =>
    !sessionId ||
    (r.sessionId || r.academicSessionId || sessionId) === sessionId;
  const permission =
    {
      collections: "fees.view",
      students: "students.view",
      teacherCount: "teachers.view",
      classCount: "students.view",
    }[kind] || "attendance.view";
  if (!admin && !can(permission)) return denied;
  if (!isDate(day) || day > date)
    return "I can check one past or current day. Try yesterday or a date like 29/12/2026.";
  const classes = new Map();
  for (const c of db.classes || []) {
    if (!scope(c) || ["Archived", "Inactive"].includes(c.status)) continue;
    const sec =
      (db.sections || []).find((s) => s.id === c.sectionId)?.name || "";
    const name = [c.name, sec].filter(Boolean).join(" ");
    const normalized = name
      .toLowerCase()
      .replace(/class|grade|section|[\s.-]/g, "");
    if (
      grade &&
      normalized !== grade + (section || "") &&
      !(
        !section &&
        normalized.startsWith(grade) &&
        /^[a-z]$/.test(normalized.slice(grade.length))
      )
    )
      continue;
    classes.set(c.id, name);
  }
  if (grade && !classes.size)
    return "I couldn’t find that class in the selected session.";
  const label =
    displayDate(day, { day: "numeric", month: "short", year: "numeric" }) +
    (grade ? " · " + [...classes.values()].join(", ") : "");
  if (kind === "attendance")
    return attendanceAnswer(db, scope, classes, query, label);
  if (kind === "students") {
    const roster = (db.studentEnrollments || []).filter(
      (r) => scope(r) && r.status === "Active",
    );
    const ids = new Set(
      roster
        .filter((r) => !grade || classes.has(r.classId))
        .map((r) => r.studentId)
        .filter(Boolean),
    );
    if (!roster.length)
      for (const s of db.students || [])
        if (
          scope(s) &&
          s.status === "Active" &&
          (!grade || classes.has(s.classId))
        )
          ids.add(s.id);
    return (
      ids.size +
      " active students in " +
      (grade ? [...classes.values()].join(", ") : "the selected session") +
      "."
    );
  }
  if (kind === "classCount")
    return classes.size + " active classes in the selected session.";
  if (grade)
    return "I can filter student attendance and enrolment by class. Please ask for a school-wide total for this question.";
  if (kind === "teacherCount")
    return (
      (db.teachers || []).filter(
        (t) => !["Archived", "Inactive", "Disabled"].includes(t.status),
      ).length + " active teachers in the staff directory."
    );
  if (kind === "collections") {
    const summary = computeDailyFeeSummary(
      { feePayments: (db.feePayments || []).filter(scope) },
      day,
    );
    return (
      label +
      " · " +
      formatINR(summary.totalPaise, { showPaise: true }) +
      " collected across " +
      summary.transactionCount +
      " completed fee payments."
    );
  }
  const staff = new Map();
  for (const r of db.staffAttendance || []) {
    if (!scope(r) || r.date !== day || r.submitted === false || !r.status)
      continue;
    if (
      (kind === "teachers" && !r.teacherId) ||
      (kind === "clerks" && !r.clerkId)
    )
      continue;
    if (r.teacherId || r.clerkId)
      staff.set(r.teacherId ? "t" + r.teacherId : "c" + r.clerkId, r.status);
  }
  if (!staff.size)
    return "No " + kind + " attendance records for " + label + ".";
  const statuses = [...staff.values()];
  return (
    label +
    " · " +
    kind +
    " attendance: " +
    [...new Set(statuses)]
      .map(
        (s) => statuses.filter((v) => v === s).length + " " + s.toLowerCase(),
      )
      .join(", ") +
    "."
  );
}
